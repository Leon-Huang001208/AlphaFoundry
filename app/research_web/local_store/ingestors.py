"""Multi-category DataHub ingestors and strictly read-only local cache/archive importers."""

from __future__ import annotations

import asyncio
import importlib.util
import json
import math
import os
import re
import sqlite3
from collections.abc import Callable, Sequence
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, timedelta, tzinfo
from email.utils import parsedate_to_datetime
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

import httpx

from core.observability import get_logger

from ..aihot_content import reading_tree
from ..datahub.catalog import DISABLED, build_catalog
from ..datahub.connections import CredentialStoreError
from ..datahub.contracts import BusinessQuery
from ..datahub.providers import MAX_ROWS, ProviderError, Result
from ..datahub.providers import fetch as datahub_fetch
from ..datahub.providers_bea_archive import CATALOG as BEA_CATALOG
from ..datahub.providers_bea_archive import parse_release as parse_bea_release
from ..datahub.providers_market import MarketProvider, MarketProviderError
from ..discovery.fed import published as parse_fed_published
from .models import (
    BEA_ARCHIVE_SERIES,
    VALID_DATASET_STATUSES,
    DatasetSyncSpec,
    LocalRecord,
    LocalStoreError,
    canonical_json_bytes,
    normalize_date_str,
    normalize_utc_iso,
    sha256_hex,
)

log = get_logger(__name__)

_SHANGHAI_TZ = ZoneInfo("Asia/Shanghai")
DEFAULT_DATA_HOME = Path.home() / ".research-workbench" / "research-web"
DEFAULT_ZQ_ARCHIVE_ROOT = Path("/Volumes/WorkDisk/Data/RWB/crawlers-zq-archive-20261127")

# Bounded default universes so sync_all never launches an unbounded 5,580-stock scrape.
DEFAULT_BOUNDED_SYMBOLS: tuple[str, ...] = ("600519.SH", "000001.SZ", "300750.SZ")
DEFAULT_BOUNDED_ETFS: tuple[str, ...] = ("510300.SH", "510050.SH", "159915.SZ")
DEFAULT_BOUNDED_FUNDS: tuple[str, ...] = ("510300", "000001", "110022")
DEFAULT_BOUNDED_INDICES: tuple[str, ...] = ("000001.SH", "000300.SH", "399006.SZ")
DEFAULT_BOUNDED_CN_MACRO: tuple[str, ...] = ("cpi", "gdp", "pmi", "m2")
DEFAULT_BOUNDED_MACRO_SERIES: tuple[str, ...] = (
    "ext_fred:DFF",
    "ext_fred:DGS10",
    "ext_fred:CPIAUCSL",
    "ext_nyfed:rates",
    "ext_treasury:cash",
    "ext_worldbank:inflation",
    "ext_wgc:etf-holdings",
    "ext_wgc:etf-flows",
    "ext_spdr:gld",
    "ext_kapsarc:production",
    "ext_bls:series",
)
DEFAULT_BOUNDED_NEWS_SOURCES: tuple[str, ...] = (
    "cls",
    "ext_wallstreetcn",
    "ext_jin10",
    "ext_fed",
    "ext_eastmoney",
    "ext_aihot",
)
DEFAULT_OVERVIEW_SECTIONS: tuple[str, ...] = (
    "quotes",
    "indices",
    "indices:terminal-v2",
    "indices:global-v1",
    "industry",
    "concept",
    "flows:industry:today",
)

_CNY_STOCK_UNITS = (
    '{"amount":"CNY","close":"CNY","high":"CNY","low":"CNY","open":"CNY",'
    '"price":"CNY","volume":"share"}'
)
_TINYSOFT_UNVERIFIED_UNITS = '{"amount":"CNY","price":"unverified","volume":"share"}'


@dataclass
class IngestOutcome:
    """Normalized ingestion batch outcome before partition splitting and commit."""

    status: str
    records: list[LocalRecord] = field(default_factory=list)
    raw_payloads: dict[str, bytes] = field(default_factory=dict)
    scope_key: str = "*"
    error_code: str | None = None
    error_message: str | None = None
    next_cursor: dict[str, Any] | None = None
    is_partial: bool = False

    def __post_init__(self) -> None:
        if self.status not in VALID_DATASET_STATUSES:
            raise LocalStoreError("invalid_record", f"invalid_ingest_status:{self.status}")


DATASET_REGISTRY: dict[str, DatasetSyncSpec] = {
    # Category 1: market_quotes_indices
    "market_quotes_indices.stock_daily.none": DatasetSyncSpec(
        dataset_id="market_quotes_indices.stock_daily.none",
        category="market_quotes_indices",
        cadence="daily",
        default_source="akshare",
        adjustment="none",
        frequency="daily",
        units_json=_CNY_STOCK_UNITS,
        basis="vendor_native",
        partition_strategy="bars_daily:stock:year",
        table_name="bars_daily",
        description="A股不复权日线（raw）",
        bounded_symbols=DEFAULT_BOUNDED_SYMBOLS,
    ),
    "market_quotes_indices.stock_daily.qfq": DatasetSyncSpec(
        dataset_id="market_quotes_indices.stock_daily.qfq",
        category="market_quotes_indices",
        cadence="daily",
        default_source="akshare",
        adjustment="qfq",
        frequency="daily",
        units_json=_CNY_STOCK_UNITS,
        basis="vendor_native",
        partition_strategy="bars_daily:stock_qfq:year",
        table_name="bars_daily",
        description="A股前复权日线（独立数据集，不与 raw 混写）",
        bounded_symbols=DEFAULT_BOUNDED_SYMBOLS,
    ),
    "market_quotes_indices.stock_daily.hfq": DatasetSyncSpec(
        dataset_id="market_quotes_indices.stock_daily.hfq",
        category="market_quotes_indices",
        cadence="daily",
        default_source="akshare",
        adjustment="hfq",
        frequency="daily",
        units_json=_CNY_STOCK_UNITS,
        basis="vendor_native",
        partition_strategy="bars_daily:stock_hfq:year",
        table_name="bars_daily",
        description="A股后复权日线（独立数据集，不与 raw 混写）",
        bounded_symbols=DEFAULT_BOUNDED_SYMBOLS,
    ),
    "market_quotes_indices.adjustment_factors": DatasetSyncSpec(
        dataset_id="market_quotes_indices.adjustment_factors",
        category="market_quotes_indices",
        cadence="daily",
        default_source="tinysoft",
        adjustment="na",
        frequency="daily",
        units_json='{"factor":"ratio"}',
        basis="derived_reference",
        partition_strategy="adjustment_factors:year",
        table_name="adjustment_factors",
        description="A股复权因子与上市日期对照",
        bounded_symbols=DEFAULT_BOUNDED_SYMBOLS,
    ),
    "market_quotes_indices.stock_minute.1m.none": DatasetSyncSpec(
        dataset_id="market_quotes_indices.stock_minute.1m.none",
        category="market_quotes_indices",
        cadence="minute",
        default_source="akshare_minute",
        adjustment="none",
        frequency="1m",
        units_json='{"amount":"CNY","price":"CNY","volume":"provider_defined"}',
        basis="vendor_native",
        partition_strategy="bars_minute:1m:month",
        table_name="bars_minute",
        description="A股 1 分钟 K 线（不复权）",
        bounded_symbols=DEFAULT_BOUNDED_SYMBOLS,
    ),
    "market_quotes_indices.stock_minute.5m.none": DatasetSyncSpec(
        dataset_id="market_quotes_indices.stock_minute.5m.none",
        category="market_quotes_indices",
        cadence="minute",
        default_source="akshare_minute",
        adjustment="none",
        frequency="5m",
        units_json='{"amount":"CNY","price":"CNY","volume":"provider_defined"}',
        basis="vendor_native",
        partition_strategy="bars_minute:5m:month",
        table_name="bars_minute",
        description="A股 5 分钟 K 线（不复权）",
        bounded_symbols=DEFAULT_BOUNDED_SYMBOLS,
    ),
    "market_quotes_indices.etf_daily.none": DatasetSyncSpec(
        dataset_id="market_quotes_indices.etf_daily.none",
        category="market_quotes_indices",
        cadence="daily",
        default_source="akshare",
        adjustment="none",
        frequency="daily",
        units_json='{"price":"CNY","volume":"provider_defined"}',
        basis="vendor_native",
        partition_strategy="bars_daily:etf:year",
        table_name="bars_daily",
        description="ETF 不复权日线",
        bounded_symbols=DEFAULT_BOUNDED_ETFS,
    ),
    "market_quotes_indices.etf_minute.1m.none": DatasetSyncSpec(
        dataset_id="market_quotes_indices.etf_minute.1m.none",
        category="market_quotes_indices",
        cadence="minute",
        default_source="akshare_minute",
        adjustment="none",
        frequency="1m",
        units_json='{"price":"CNY","volume":"provider_defined"}',
        basis="vendor_native",
        partition_strategy="bars_minute:etf_1m:month",
        table_name="bars_minute",
        description="ETF 1 分钟 K 线（不复权）",
        bounded_symbols=DEFAULT_BOUNDED_ETFS,
    ),
    "market_quotes_indices.index_daily.none": DatasetSyncSpec(
        dataset_id="market_quotes_indices.index_daily.none",
        category="market_quotes_indices",
        cadence="daily",
        default_source="akshare",
        adjustment="none",
        frequency="daily",
        units_json='{"price":"points","volume":"provider_defined"}',
        basis="vendor_native",
        partition_strategy="bars_daily:index:year",
        table_name="bars_daily",
        description="指数不复权日线",
        bounded_symbols=DEFAULT_BOUNDED_INDICES,
    ),
    "market_quotes_indices.market_overview": DatasetSyncSpec(
        dataset_id="market_quotes_indices.market_overview",
        category="market_quotes_indices",
        cadence="daily",
        default_source="eastmoney",
        adjustment="na",
        frequency="daily",
        units_json="{}",
        basis="first_observed",
        partition_strategy="market_snapshots:year",
        table_name="market_snapshots",
        description="全市场行情快照、指数、行业/概念板块、资金流及证券目录",
        bounded_symbols=DEFAULT_OVERVIEW_SECTIONS,
    ),
    "market_quotes_indices.trading_calendar": DatasetSyncSpec(
        dataset_id="market_quotes_indices.trading_calendar",
        category="market_quotes_indices",
        cadence="weekly",
        default_source="akshare",
        adjustment="na",
        frequency="daily",
        units_json="{}",
        basis="official_release",
        partition_strategy="trading_calendar:year",
        table_name="trading_calendar",
        description="A股交易日历",
        bounded_symbols=("CN",),
    ),
    # Category 2: financials_fundamentals
    "financials_fundamentals.financial_statements": DatasetSyncSpec(
        dataset_id="financials_fundamentals.financial_statements",
        category="financials_fundamentals",
        cadence="quarterly",
        default_source="akshare",
        adjustment="na",
        frequency="quarterly",
        units_json='{"net_profit":"CNY","revenue":"CNY"}',
        basis="first_observed",
        partition_strategy="financial_records:year",
        table_name="financial_records",
        description="A股财务摘要、利润表、盈利能力与现金流比率",
        bounded_symbols=DEFAULT_BOUNDED_SYMBOLS,
    ),
    "financials_fundamentals.fund_nav": DatasetSyncSpec(
        dataset_id="financials_fundamentals.fund_nav",
        category="financials_fundamentals",
        cadence="daily",
        default_source="eastmoney_fund",
        adjustment="na",
        frequency="daily",
        units_json='{"cumulative_nav":"CNY/share","unit_nav":"CNY/share"}',
        basis="vendor_native",
        partition_strategy="fund_records:year",
        table_name="fund_records",
        description="公募基金净值、基本资料与披露持仓",
        bounded_symbols=DEFAULT_BOUNDED_FUNDS,
    ),
    # Category 3: macro_edb
    "macro_edb.cn_macro": DatasetSyncSpec(
        dataset_id="macro_edb.cn_macro",
        category="macro_edb",
        cadence="monthly",
        default_source="akshare",
        adjustment="na",
        frequency="monthly",
        units_json='{"value":"provider_native"}',
        basis="first_observed",
        partition_strategy="macro_series:single",
        table_name="macro_series",
        description="中国宏观统计序列（CPI/GDP/PMI/M2）",
        bounded_symbols=DEFAULT_BOUNDED_CN_MACRO,
    ),
    "macro_edb.global_edb": DatasetSyncSpec(
        dataset_id="macro_edb.global_edb",
        category="macro_edb",
        cadence="daily",
        default_source="ext_fred",
        adjustment="na",
        frequency="daily",
        units_json='{"value":"provider_native"}',
        basis="first_observed",
        partition_strategy="macro_series:single",
        table_name="macro_series",
        description="全球官方与大宗 EDB 序列（FRED/NYFed/Treasury/WorldBank/WGC/SPDR/KAPSARC/BLS）",
        bounded_symbols=DEFAULT_BOUNDED_MACRO_SERIES,
    ),
    "macro_edb.bea_archive": DatasetSyncSpec(
        dataset_id="macro_edb.bea_archive",
        category="macro_edb",
        cadence="on_demand",
        default_source="bea_archive",
        adjustment="na",
        frequency="quarterly",
        units_json='{"value":"percent_qoq_saar"}',
        basis="official_archived_release",
        partition_strategy="macro_series:single",
        table_name="macro_series",
        description="BEA 2024Q2 GDP 官方归档发布（含已验证 available_at 与 PIT 标识）",
        bounded_symbols=(BEA_ARCHIVE_SERIES,),
    ),
    # Category 4: news_text_kb
    "news_text_kb.news_telegraph": DatasetSyncSpec(
        dataset_id="news_text_kb.news_telegraph",
        category="news_text_kb",
        cadence="minute",
        default_source="cls",
        adjustment="na",
        frequency="irregular",
        units_json="{}",
        basis="first_observed",
        partition_strategy="text_items:year",
        table_name="text_items",
        description="财联社电报、华尔街见闻、金十、美联储 RSS、东财快讯与 AIHOT",
        bounded_symbols=DEFAULT_BOUNDED_NEWS_SOURCES,
    ),
    "news_text_kb.knowledge_archive": DatasetSyncSpec(
        dataset_id="news_text_kb.knowledge_archive",
        category="news_text_kb",
        cadence="on_demand",
        default_source="local_archive",
        adjustment="na",
        frequency="irregular",
        units_json="{}",
        basis="first_observed",
        partition_strategy="text_items:year",
        table_name="text_items",
        description="本地只读知识同步索引、事件时间线及知丘文本档案（不复制 pdfs 原件）",
        bounded_symbols=("knowledge_sync", "event_timeline", "zq_archive"),
    ),
}

DATASET_SUPPORTED_SOURCES: dict[str, tuple[str, ...]] = {
    "market_quotes_indices.stock_daily.none": (
        "akshare",
        "baostock",
        "wind",
        "ext_finance_mcp",
        "tinysoft",
    ),
    "market_quotes_indices.stock_daily.qfq": ("akshare", "wind", "tinysoft"),
    "market_quotes_indices.stock_daily.hfq": ("akshare", "wind", "tinysoft"),
    "market_quotes_indices.adjustment_factors": ("tinysoft",),
    "market_quotes_indices.stock_minute.1m.none": ("akshare_minute", "tinysoft"),
    "market_quotes_indices.stock_minute.5m.none": ("akshare_minute", "tinysoft"),
    "market_quotes_indices.etf_daily.none": ("akshare",),
    "market_quotes_indices.etf_minute.1m.none": ("akshare_minute",),
    "market_quotes_indices.index_daily.none": ("akshare",),
    "market_quotes_indices.market_overview": ("eastmoney", "akshare", "local_cache"),
    "market_quotes_indices.trading_calendar": ("akshare", "baostock", "tinysoft"),
    "financials_fundamentals.financial_statements": ("akshare", "baostock", "tinysoft", "wind"),
    "financials_fundamentals.fund_nav": ("eastmoney_fund",),
    "macro_edb.cn_macro": ("akshare",),
    "macro_edb.global_edb": (
        "ext_fred",
        "ext_nyfed",
        "ext_treasury",
        "ext_worldbank",
        "ext_wgc",
        "ext_spdr",
        "ext_kapsarc",
        "ext_bls",
    ),
    "macro_edb.bea_archive": ("bea_archive",),
    "news_text_kb.news_telegraph": (
        "cls",
        "ext_wallstreetcn",
        "ext_jin10",
        "ext_fed",
        "ext_eastmoney",
        "ext_aihot",
        "aihot",
    ),
    "news_text_kb.knowledge_archive": ("local_archive",),
}


def get_dataset_spec(dataset_id: str) -> DatasetSyncSpec:
    spec = DATASET_REGISTRY.get(dataset_id)
    if spec is None:
        raise LocalStoreError("unknown_dataset", f"unknown_dataset:{dataset_id}")
    return spec


def _utc_now(clock: Callable[[], datetime] | None = None) -> datetime:
    dt = clock() if clock is not None else datetime.now(UTC)
    if dt.tzinfo is None:
        return dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC)


def _make_raw_payload(obj: Any) -> tuple[str, dict[str, bytes]]:
    raw = canonical_json_bytes(obj) if not isinstance(obj, (bytes, bytearray)) else bytes(obj)
    digest = sha256_hex(raw)
    return digest, {digest: raw}


def _safe_float(value: Any) -> float | None:
    if value is None or isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        num = float(value)
        return num if math.isfinite(num) else None
    text = str(value).strip().replace(",", "")
    if not text or text in {"-", "--", "---", "null", "None", "nan", "NaN"}:
        return None
    if text.endswith("%"):
        text = text[:-1].strip()
    try:
        num = float(text)
    except ValueError:
        return None
    return num if math.isfinite(num) else None


def _safe_date_str(value: Any, *, fallback: str | None = None) -> str:
    if isinstance(value, date) and not isinstance(value, datetime):
        return value.isoformat()
    if isinstance(value, datetime):
        dt = value.astimezone(_SHANGHAI_TZ) if value.tzinfo else value.replace(tzinfo=_SHANGHAI_TZ)
        return dt.date().isoformat()
    if isinstance(value, str):
        text = value.strip()
        if re.fullmatch(r"\d{4}-\d{2}-\d{2}", text):
            try:
                return date.fromisoformat(text).isoformat()
            except ValueError:
                pass
        if re.fullmatch(r"\d{8}", text):
            try:
                return date(int(text[:4]), int(text[4:6]), int(text[6:8])).isoformat()
            except ValueError:
                pass
        if len(text) >= 10 and re.fullmatch(r"\d{4}-\d{2}-\d{2}", text[:10]):
            try:
                return date.fromisoformat(text[:10]).isoformat()
            except ValueError:
                pass
        try:
            parsed = datetime.fromisoformat(text)
            return parsed.date().isoformat()
        except ValueError:
            pass
    if fallback is not None:
        return fallback
    return datetime.now(_SHANGHAI_TZ).date().isoformat()


def _safe_utc_iso(value: Any, *, assume_tz: tzinfo = _SHANGHAI_TZ) -> str | None:
    if value is None:
        return None
    if isinstance(value, datetime):
        dt = value.replace(tzinfo=assume_tz) if value.tzinfo is None else value
        return dt.astimezone(UTC).isoformat()
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        try:
            ts = float(value)
            if ts > 1e12:
                ts /= 1000.0
            return datetime.fromtimestamp(ts, UTC).isoformat()
        except (ValueError, OverflowError, OSError):
            return None
    if not isinstance(value, str):
        return None
    text = value.strip()
    if not text:
        return None
    if re.fullmatch(r"\d{10,13}", text):
        try:
            ts = float(text)
            if len(text) == 13:
                ts /= 1000.0
            return datetime.fromtimestamp(ts, UTC).isoformat()
        except (ValueError, OverflowError, OSError):
            return None
    # Try RFC 2822 (RSS pubDate)
    fed_ts = parse_fed_published(text)
    if fed_ts is not None:
        return fed_ts
    try:
        dt = datetime.fromisoformat(text)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=assume_tz)
        return dt.astimezone(UTC).isoformat()
    except ValueError:
        pass
    for fmt in ("%Y-%m-%d %H:%M:%S", "%Y-%m-%d %H:%M", "%Y/%m/%d %H:%M:%S", "%Y-%m-%d"):
        try:
            dt = datetime.strptime(text, fmt).replace(tzinfo=assume_tz)
            return dt.astimezone(UTC).isoformat()
        except ValueError:
            continue
    try:
        parsed_dt = parsedate_to_datetime(text)
        if parsed_dt.tzinfo is None:
            parsed_dt = parsed_dt.replace(tzinfo=UTC)
        return parsed_dt.astimezone(UTC).isoformat()
    except (TypeError, ValueError, OverflowError):
        return None


def _sanitize_error_message(message: str) -> str:
    cleaned = re.sub(
        r"(?i)(token|api_?key|secret|password|authorization)\s*[:=]\s*"
        r"(?:(?:Bearer|Basic|Token)\s+)?\S+",
        r"\1=[REDACTED]",
        str(message),
    )
    cleaned = re.sub(r"(?i)\bBearer\s+\S+", "Bearer [REDACTED]", cleaned)
    return cleaned[:240]


def classify_failure(
    source: str,
    exc_or_code: Exception | str | None,
    *,
    limitations: Sequence[str] = (),
) -> tuple[str, str, str]:
    """Classify provider/transport failures into explicit non-secret LocalDataStore statuses."""
    codes: list[str] = [str(item) for item in limitations if item]
    raw_msg = ""
    if isinstance(exc_or_code, Exception):
        raw_msg = str(exc_or_code)
        if isinstance(exc_or_code, LocalStoreError):
            if exc_or_code.code == "aborted_workdisk":
                return ("aborted_workdisk", exc_or_code.code, _sanitize_error_message(raw_msg))
            codes.append(exc_or_code.code)
        elif isinstance(exc_or_code, CredentialStoreError):
            codes.append(str(exc_or_code) or "blocked_config")
        elif isinstance(exc_or_code, ProviderError):
            codes.append(str(exc_or_code))
        elif isinstance(exc_or_code, MarketProviderError):
            codes.append(exc_or_code.code)
        elif isinstance(exc_or_code, TimeoutError):
            codes.append("deadline")
        elif isinstance(exc_or_code, httpx.HTTPStatusError):
            codes.append(f"http_{exc_or_code.response.status_code}")
        elif isinstance(exc_or_code, httpx.HTTPError):
            codes.append("transport_error")
        else:
            codes.append(type(exc_or_code).__name__.lower())
    elif isinstance(exc_or_code, str) and exc_or_code:
        codes.append(exc_or_code)
        raw_msg = exc_or_code

    joined = " ".join([*codes, raw_msg]).lower()

    if source in DISABLED:
        return ("skipped_disabled", "source_disabled", f"{source} is disabled in catalog")

    if any(
        tok in joined
        for tok in (
            "429",
            "rate_limit",
            "rate-limit",
            "ratelimit",
            "too many requests",
            "vendor_rate_limited",
        )
    ):
        return (
            "rate_limited",
            "rate_limited",
            _sanitize_error_message(raw_msg or "upstream rate limited"),
        )

    if any(
        tok in joined
        for tok in (
            "blocked_dependency",
            "missing_dependency",
            "cjpy",
        )
    ):
        return (
            "skipped_unconfigured",
            "blocked_dependency",
            _sanitize_error_message(raw_msg or f"{source} missing required dependency"),
        )

    if any(
        tok in joined
        for tok in (
            "blocked_config",
            "credential_missing",
            "finance_mcp_credential_missing",
            "not_configured",
            "wind_not_logged_in",
            "credential_transport_blocked",
            "mysql_configuration_unavailable",
            "credential_store_unavailable",
        )
    ):
        return (
            "skipped_unconfigured",
            codes[-1] if codes else "blocked_config",
            _sanitize_error_message(raw_msg or f"{source} not configured"),
        )

    if "disabled" in joined:
        return (
            "skipped_disabled",
            "source_disabled",
            _sanitize_error_message(raw_msg or f"{source} disabled"),
        )

    code = codes[0] if codes else "degraded_unavailable"
    return (
        "degraded_unavailable",
        code[:64],
        _sanitize_error_message(raw_msg or f"{source} unavailable ({code})"),
    )


def _check_source_readiness(source: str, connections: Any = None) -> tuple[str, str, str] | None:
    """Return a failure tuple (status, error_code, msg) if source is statically blocked."""
    if source in {"akshare_minute", "local_archive", "local_cache", "eastmoney"}:
        if source == "akshare_minute" and importlib.util.find_spec("akshare") is None:
            return ("skipped_unconfigured", "blocked_dependency", "akshare package missing")
        return None
    if source == "aihot":
        source = "ext_aihot"
    if source in DISABLED:
        return ("skipped_disabled", "source_disabled", f"{source} is disabled")
    if source == "tinysoft":
        if importlib.util.find_spec("cjpy") is None:
            return ("skipped_unconfigured", "blocked_dependency", "cjpy dependency missing")
        has_env = bool(os.environ.get("CJ_KEY", "").strip())
        has_conn = False
        if connections is not None:
            try:
                has_conn = bool(connections.read_source_secret("tinysoft"))
            except (CredentialStoreError, KeyError, ValueError, OSError, RuntimeError):
                has_conn = False
        if not has_env and not has_conn:
            return ("skipped_unconfigured", "blocked_config", "tinysoft token not configured")
        return None
    if source == "wind":
        if importlib.util.find_spec("xlwings") is None:
            return ("skipped_unconfigured", "blocked_dependency", "xlwings dependency missing")
        if connections is None:
            return ("skipped_unconfigured", "blocked_config", "wind connection not configured")
        try:
            status = connections.source_status("wind")
        except (CredentialStoreError, KeyError, ValueError, OSError, RuntimeError):
            return ("skipped_unconfigured", "blocked_config", "wind connection unavailable")
        if not status.get("configured"):
            return ("skipped_unconfigured", "blocked_config", "wind not configured")
        return None
    if source == "ext_finance_mcp":
        if connections is None:
            return ("skipped_unconfigured", "blocked_config", "ext_finance_mcp not configured")
        try:
            connections.read_source_secret("ext_finance_mcp")
        except (CredentialStoreError, KeyError, ValueError, OSError, RuntimeError):
            return ("skipped_unconfigured", "blocked_config", "ext_finance_mcp secret missing")
        return None
    if source in {"baostock", "akshare"}:
        if importlib.util.find_spec(source) is None:
            return ("skipped_unconfigured", "blocked_dependency", f"{source} package missing")
        return None

    # Consult DataHub catalog for remaining sources
    try:
        conn_statuses = connections.statuses() if connections is not None else None
        catalog = build_catalog(connection_statuses=conn_statuses)
        entry = next((item for item in catalog["sources"] if item["id"] == source), None)
        if entry is not None:
            state = entry["readiness"]["integration_state"]
            if state == "disabled":
                return ("skipped_disabled", "source_disabled", f"{source} is disabled")
            if state == "blocked_dependency":
                return (
                    "skipped_unconfigured",
                    "blocked_dependency",
                    f"{source} missing dependency",
                )
            if state in {"blocked_config", "credential_transport_blocked"}:
                return ("skipped_unconfigured", state, f"{source} is {state}")
    except (CredentialStoreError, KeyError, ValueError, OSError, RuntimeError) as exc:
        log.debug("local_store_catalog_readiness_fallback", source=source, error=type(exc).__name__)
    return None


def _default_date_window(
    start_date: date | str | None,
    end_date: date | str | None,
    *,
    lookback_days: int = 14,
    clock: Callable[[], datetime] | None = None,
) -> tuple[str, str]:
    now_sh = _utc_now(clock).astimezone(_SHANGHAI_TZ).date()
    end_dt = date.fromisoformat(normalize_date_str(end_date)) if end_date is not None else now_sh
    start_dt = (
        date.fromisoformat(normalize_date_str(start_date))
        if start_date is not None
        else (end_dt - timedelta(days=lookback_days))
    )
    start_dt = min(start_dt, end_dt)
    return start_dt.isoformat(), end_dt.isoformat()


def _result_raw_bytes(result: Result, fallback_obj: Any) -> bytes:
    if result.raw:
        if len(result.raw) == 1:
            return bytes(result.raw[0])
        return b"\n".join(bytes(part) for part in result.raw)
    return canonical_json_bytes(fallback_obj)


def _strip_exchange_code(symbol: str) -> str:
    match = re.fullmatch(r"([0-9]{6})(?:\.(?:SH|SZ|BJ|OF))?", symbol.strip().upper())
    return match.group(1) if match else symbol.strip()


def _sina_exchange_symbol(symbol: str) -> str:
    match = re.fullmatch(r"([0-9]{6})(?:\.(SH|SZ|BJ))?", symbol.strip().upper())
    if not match:
        return symbol.strip().lower()
    code, suffix = match.groups()
    if suffix:
        return f"{suffix.lower()}{code}"
    prefix = (
        "sh" if code.startswith(("5", "6", "9")) else "bj" if code.startswith(("4", "8")) else "sz"
    )
    return f"{prefix}{code}"


def _read_bytes_ro(path: Path, *, max_bytes: int = 32 * 1024 * 1024) -> bytes:
    """Strictly read-only non-symlink file read via os.O_RDONLY | os.O_NOFOLLOW."""
    if path.is_symlink():
        raise LocalStoreError("invalid_record", f"symlink_not_allowed:{path}")
    flags = os.O_RDONLY | getattr(os, "O_NOFOLLOW", 0)
    fd = os.open(path, flags)
    try:
        chunks = bytearray()
        while True:
            chunk = os.read(fd, 65536)
            if not chunk:
                break
            chunks.extend(chunk)
            if len(chunks) > max_bytes:
                raise LocalStoreError("invalid_record", f"local_file_too_large:{path.name}")
        return bytes(chunks)
    finally:
        os.close(fd)


def _open_ro_sqlite_external(path: Path) -> sqlite3.Connection:
    if path.is_symlink():
        raise LocalStoreError("invalid_record", f"symlink_not_allowed:{path}")
    conn = sqlite3.connect(f"file:{path}?mode=ro", uri=True, timeout=5.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA busy_timeout=5000")
    return conn


# ---------------------------------------------------------------------------
# Category 1 Adapters: market_quotes_indices
# ---------------------------------------------------------------------------


def _bars_units_for_source(spec: DatasetSyncSpec, source: str) -> str:
    if source == "tinysoft":
        return _TINYSOFT_UNVERIFIED_UNITS
    return spec.units_json


def _bars_daily_records_from_result(
    spec: DatasetSyncSpec,
    *,
    source: str,
    symbol: str,
    asset_type: str,
    result: Result,
    ingested_iso: str,
) -> tuple[list[LocalRecord], dict[str, bytes]]:
    raw_bytes = _result_raw_bytes(result, result.rows)
    raw_hash = sha256_hex(raw_bytes)
    payloads = {raw_hash: raw_bytes}
    units_json = _bars_units_for_source(spec, source)
    upstream_id = str((result.metadata or {}).get("upstream_id") or source)
    records: list[LocalRecord] = []
    for row in result.rows:
        day = _safe_date_str(row.get("date") or row.get("trade_date") or row.get("时间"))
        close_val = _safe_float(row.get("close"))
        if close_val is None and row.get("open") is None:
            continue
        extra = {
            k: v
            for k, v in row.items()
            if k
            not in {
                "asset",
                "code",
                "symbol",
                "date",
                "trade_date",
                "open",
                "high",
                "low",
                "close",
                "volume",
                "vol",
                "turnover",
                "amount",
                "turnover_rate_pct",
                "adjustment",
            }
        }
        records.append(
            LocalRecord(
                dataset_id=spec.dataset_id,
                table_name="bars_daily",
                source=source,
                upstream_id=upstream_id,
                raw_hash=raw_hash,
                ingested_at=ingested_iso,
                units_json=units_json,
                basis="vendor_native",
                available_at=None,
                historical_pit_verified=0,
                fields={
                    "symbol": symbol,
                    "trade_date": day,
                    "adjustment": spec.adjustment,
                    "asset_type": asset_type,
                    "open": _safe_float(row.get("open")),
                    "high": _safe_float(row.get("high")),
                    "low": _safe_float(row.get("low")),
                    "close": close_val,
                    "volume": _safe_float(row.get("volume") if "volume" in row else row.get("vol")),
                    "amount": _safe_float(
                        row.get("turnover") if "turnover" in row else row.get("amount")
                    ),
                    "turnover_rate_pct": _safe_float(row.get("turnover_rate_pct")),
                    "extra_json": extra,
                },
            )
        )
    return records, payloads


def _json_safe_df_value(value: Any) -> Any:
    """Normalize pandas/numpy scalars, NaN/Inf, and naive Timestamps before JSON/LocalRecord."""
    if value is None:
        return None
    if type(value).__name__ == "NaTType":
        return None
    if hasattr(value, "to_pydatetime") and callable(value.to_pydatetime):
        value = value.to_pydatetime()
    if isinstance(value, datetime):
        dt = value.replace(tzinfo=_SHANGHAI_TZ) if value.tzinfo is None else value
        return dt.astimezone(UTC).isoformat()
    if isinstance(value, date):
        return value.isoformat()
    if hasattr(value, "item") and callable(value.item):
        value = value.item()
    if isinstance(value, bool):
        return value
    if isinstance(value, float):
        return value if math.isfinite(value) else None
    if isinstance(value, int):
        return value
    if isinstance(value, str):
        return value
    return str(value)


def _fetch_akshare_minute_sync(
    *,
    symbol: str,
    asset_type: str,
    cycle: str,
    adjustment: str,
    start_date: str,
    end_date: str,
    ak_sdk: Any = None,
) -> tuple[list[dict[str, Any]], bytes, str]:
    if ak_sdk is None:
        import akshare as ak_sdk  # type: ignore[no-redef]

    period = cycle.removesuffix("m")
    code = _strip_exchange_code(symbol)
    start_dt = f"{start_date} 09:30:00"
    end_dt = f"{end_date} 15:00:00"
    adj = "" if adjustment == "none" else adjustment
    upstream = "akshare:stock_zh_a_hist_min_em"

    frame = None
    if asset_type == "etf":
        upstream = "akshare:fund_etf_hist_min_em"
        frame = ak_sdk.fund_etf_hist_min_em(
            symbol=code,
            start_date=start_dt,
            end_date=end_dt,
            period=period,
            adjust=adj,
        )
    else:
        try:
            frame = ak_sdk.stock_zh_a_hist_min_em(
                symbol=code,
                start_date=start_dt,
                end_date=end_dt,
                period=period,
                adjust=adj,
            )
        except Exception:  # noqa: BLE001 - AKShare SDK raises varied HTTP/JSON errors across feeds
            upstream = "akshare:stock_zh_a_minute"
            frame = ak_sdk.stock_zh_a_minute(
                symbol=_sina_exchange_symbol(symbol),
                period=period,
                adjust=adj,
            )

    raw_rows = frame.to_dict(orient="records") if hasattr(frame, "to_dict") else list(frame or [])
    if len(raw_rows) > MAX_ROWS:
        raw_rows = raw_rows[-MAX_ROWS:]
    rows = [
        {str(key): _json_safe_df_value(val) for key, val in row.items()}
        for row in raw_rows
        if isinstance(row, dict)
    ]
    raw_bytes = canonical_json_bytes({"upstream": upstream, "rows": rows})
    return rows, raw_bytes, upstream


async def _ingest_bars_minute(
    spec: DatasetSyncSpec,
    *,
    source: str,
    items: Sequence[str],
    start_date: str,
    end_date: str,
    connections: Any = None,
    ak_sdk: Any = None,
    clock: Callable[[], datetime] | None = None,
) -> IngestOutcome:
    blocked = _check_source_readiness(source, connections)
    if blocked is not None:
        status, code, msg = blocked
        return IngestOutcome(
            status=status, scope_key=",".join(items) or "*", error_code=code, error_message=msg
        )

    asset_type = "etf" if "etf_" in spec.dataset_id else "stock"
    cycle = spec.frequency
    ingested_iso = _utc_now(clock).isoformat()
    all_records: list[LocalRecord] = []
    all_payloads: dict[str, bytes] = {}
    partial = False
    last_err: tuple[str, str, str] | None = None

    for symbol in items:
        if source == "tinysoft":
            q = BusinessQuery(
                capability="market_bars",
                source="tinysoft",
                parameters={
                    "asset": symbol,
                    "asset_type": asset_type,
                    "start_date": start_date,
                    "end_date": end_date,
                    "frequency": cycle,
                    "adjustment": spec.adjustment,
                },
            )
            res = await datahub_fetch(q, connections=connections)
            if res.status == "failed":
                last_err = classify_failure("tinysoft", None, limitations=res.limitations)
                if len(items) == 1:
                    return IngestOutcome(
                        status=last_err[0],
                        scope_key=symbol,
                        error_code=last_err[1],
                        error_message=last_err[2],
                    )
                partial = True
                continue
            raw_bytes = _result_raw_bytes(res, res.rows)
            raw_hash = sha256_hex(raw_bytes)
            all_payloads[raw_hash] = raw_bytes
            units_json = _TINYSOFT_UNVERIFIED_UNITS
            upstream = "tinysoft:get_market_data"
            rows = res.rows
        else:
            try:
                rows, raw_bytes, upstream = await asyncio.to_thread(
                    _fetch_akshare_minute_sync,
                    symbol=symbol,
                    asset_type=asset_type,
                    cycle=cycle,
                    adjustment=spec.adjustment,
                    start_date=start_date,
                    end_date=end_date,
                    ak_sdk=ak_sdk,
                )
            except Exception as exc:  # noqa: BLE001 - AKShare SDK boundary
                last_err = classify_failure("akshare_minute", exc)
                if len(items) == 1:
                    return IngestOutcome(
                        status=last_err[0],
                        scope_key=symbol,
                        error_code=last_err[1],
                        error_message=last_err[2],
                    )
                partial = True
                continue
            raw_hash = sha256_hex(raw_bytes)
            all_payloads[raw_hash] = raw_bytes
            units_json = spec.units_json

        for row in rows:
            ts_raw = row.get("bar_ts") or row.get("时间") or row.get("day") or row.get("date")
            bar_ts = _safe_utc_iso(ts_raw, assume_tz=_SHANGHAI_TZ)
            if bar_ts is None:
                continue
            bar_day = datetime.fromisoformat(bar_ts).astimezone(_SHANGHAI_TZ).date().isoformat()
            if bar_day < start_date or bar_day > end_date:
                continue
            close_val = _safe_float(row.get("close") if "close" in row else row.get("收盘"))
            if close_val is None:
                continue
            all_records.append(
                LocalRecord(
                    dataset_id=spec.dataset_id,
                    table_name="bars_minute",
                    source=source,
                    upstream_id=upstream,
                    raw_hash=raw_hash,
                    ingested_at=ingested_iso,
                    units_json=units_json,
                    basis="vendor_native",
                    available_at=None,
                    historical_pit_verified=0,
                    fields={
                        "symbol": symbol,
                        "bar_ts": bar_ts,
                        "cycle": cycle,
                        "adjustment": spec.adjustment,
                        "trade_date": bar_day,
                        "open": _safe_float(row.get("open") if "open" in row else row.get("开盘")),
                        "high": _safe_float(row.get("high") if "high" in row else row.get("最高")),
                        "low": _safe_float(row.get("low") if "low" in row else row.get("最低")),
                        "close": close_val,
                        "volume": _safe_float(
                            row.get("volume")
                            if "volume" in row
                            else row.get("vol", row.get("成交量"))
                        ),
                        "amount": _safe_float(
                            row.get("amount") if "amount" in row else row.get("成交额")
                        ),
                        "vwap": _safe_float(row.get("vwap") if "vwap" in row else row.get("均价")),
                        "quality_flags_json": {"source_upstream": upstream},
                    },
                )
            )

    scope_key = items[0] if len(items) == 1 else "*"
    if not all_records and last_err is not None:
        return IngestOutcome(
            status=last_err[0],
            scope_key=scope_key,
            error_code=last_err[1],
            error_message=last_err[2],
        )
    status = "partial" if partial else ("succeeded" if all_records else "unchanged")
    return IngestOutcome(
        status=status,
        records=all_records,
        raw_payloads=all_payloads,
        scope_key=scope_key,
        error_code=last_err[1] if partial and last_err else None,
        error_message=last_err[2] if partial and last_err else None,
        is_partial=partial,
    )


async def _ingest_bars_daily(
    spec: DatasetSyncSpec,
    *,
    source: str,
    items: Sequence[str],
    start_date: str,
    end_date: str,
    transport: httpx.AsyncBaseTransport | None = None,
    connections: Any = None,
    clock: Callable[[], datetime] | None = None,
) -> IngestOutcome:
    blocked = _check_source_readiness(source, connections)
    if blocked is not None:
        return IngestOutcome(
            status=blocked[0],
            scope_key=items[0] if len(items) == 1 else "*",
            error_code=blocked[1],
            error_message=blocked[2],
        )

    asset_type = (
        "etf"
        if "etf_" in spec.dataset_id
        else ("index" if "index_" in spec.dataset_id else "stock")
    )
    ingested_iso = _utc_now(clock).isoformat()
    all_records: list[LocalRecord] = []
    all_payloads: dict[str, bytes] = {}
    partial = False
    last_err: tuple[str, str, str] | None = None

    # Wind enforces a 60-day history window; baostock/ext_finance_mcp only support adjustment="none".
    eff_start = start_date
    if source == "wind":
        end_dt = date.fromisoformat(end_date)
        min_start = (end_dt - timedelta(days=59)).isoformat()
        eff_start = max(eff_start, min_start)

    for symbol in items:
        try:
            q = BusinessQuery(
                capability="market_bars",
                source=source,
                parameters={
                    "asset": symbol,
                    "asset_type": asset_type,
                    "start_date": eff_start,
                    "end_date": end_date,
                    "frequency": "daily",
                    "adjustment": spec.adjustment,
                },
            )
            res = await datahub_fetch(q, transport=transport, connections=connections)
        except (
            ProviderError,
            CredentialStoreError,
            httpx.HTTPError,
            TimeoutError,
            ValueError,
        ) as exc:
            last_err = classify_failure(source, exc)
            if len(items) == 1:
                return IngestOutcome(
                    status=last_err[0],
                    scope_key=symbol,
                    error_code=last_err[1],
                    error_message=last_err[2],
                )
            partial = True
            continue

        if res.status == "failed":
            last_err = classify_failure(source, None, limitations=res.limitations)
            if len(items) == 1:
                return IngestOutcome(
                    status=last_err[0],
                    scope_key=symbol,
                    error_code=last_err[1],
                    error_message=last_err[2],
                )
            partial = True
            continue

        recs, payloads = _bars_daily_records_from_result(
            spec,
            source=source,
            symbol=symbol,
            asset_type=asset_type,
            result=res,
            ingested_iso=ingested_iso,
        )
        all_records.extend(recs)
        all_payloads.update(payloads)
        if res.status == "partial":
            partial = True

    scope_key = items[0] if len(items) == 1 else "*"
    if not all_records and last_err is not None:
        return IngestOutcome(
            status=last_err[0],
            scope_key=scope_key,
            error_code=last_err[1],
            error_message=last_err[2],
        )
    status = "partial" if partial else ("succeeded" if all_records else "unchanged")
    return IngestOutcome(
        status=status,
        records=all_records,
        raw_payloads=all_payloads,
        scope_key=scope_key,
        error_code=last_err[1] if partial and last_err else None,
        error_message=last_err[2] if partial and last_err else None,
        is_partial=partial,
    )


async def _ingest_adjustment_factors(
    spec: DatasetSyncSpec,
    *,
    source: str,
    items: Sequence[str],
    start_date: str,
    end_date: str,
    connections: Any = None,
    clock: Callable[[], datetime] | None = None,
) -> IngestOutcome:
    blocked = _check_source_readiness(source, connections)
    if blocked is not None:
        return IngestOutcome(
            status=blocked[0],
            scope_key=items[0] if len(items) == 1 else "*",
            error_code=blocked[1],
            error_message=blocked[2],
        )

    ingested_iso = _utc_now(clock).isoformat()
    all_records: list[LocalRecord] = []
    all_payloads: dict[str, bytes] = {}
    dates = [end_date] if start_date == end_date else [start_date, end_date]
    def_sha = sha256_hex(b"tinysoft:adjustment_factors:v1")

    for symbol in items:
        q = BusinessQuery(
            capability="factor_macro",
            source=source,
            parameters={"series": "adjustment_factors", "assets": [symbol], "dates": dates},
        )
        res = await datahub_fetch(q, connections=connections)
        if res.status == "failed":
            err = classify_failure(source, None, limitations=res.limitations)
            return IngestOutcome(
                status=err[0],
                scope_key=symbol,
                error_code=err[1],
                error_message=err[2],
            )
        raw_bytes = _result_raw_bytes(res, res.rows)
        raw_hash = sha256_hex(raw_bytes)
        all_payloads[raw_hash] = raw_bytes
        for row in res.rows:
            factor_val = _safe_float(row.get("factor"))
            if factor_val is None:
                continue
            all_records.append(
                LocalRecord(
                    dataset_id=spec.dataset_id,
                    table_name="adjustment_factors",
                    source=source,
                    upstream_id=f"{source}:adjustment_factors",
                    raw_hash=raw_hash,
                    ingested_at=ingested_iso,
                    units_json=spec.units_json,
                    basis="derived_reference",
                    available_at=None,
                    historical_pit_verified=0,
                    fields={
                        "symbol": symbol,
                        "trade_date": _safe_date_str(row.get("date"), fallback=end_date),
                        "factor_contract": str(
                            (res.metadata or {}).get("adjustment_contract", {}).get("version")
                            or "tinysoft_hfq_v1"
                        ),
                        "listing_date": row.get("listing_date"),
                        "factor": factor_val,
                        "definition_sha256": def_sha,
                        "extra_json": row,
                    },
                )
            )
    return IngestOutcome(
        status="succeeded" if all_records else "unchanged",
        records=all_records,
        raw_payloads=all_payloads,
        scope_key=items[0] if len(items) == 1 else "*",
    )


async def _ingest_market_overview(
    spec: DatasetSyncSpec,
    *,
    source: str,
    items: Sequence[str],
    transport: httpx.AsyncBaseTransport | None = None,
    connections: Any = None,
    clock: Callable[[], datetime] | None = None,
) -> IngestOutcome:
    if source == "akshare":
        q = BusinessQuery(
            capability="market_snapshot",
            source="akshare",
            parameters={"assets": list(DEFAULT_BOUNDED_SYMBOLS), "asset_type": "stock"},
        )
        res = await datahub_fetch(q, transport=transport, connections=connections)
        if res.status == "failed":
            err = classify_failure("akshare", None, limitations=res.limitations)
            return IngestOutcome(
                status=err[0], scope_key="*", error_code=err[1], error_message=err[2]
            )
        ingested_iso = _utc_now(clock).isoformat()
        raw_bytes = _result_raw_bytes(res, res.rows)
        raw_hash = sha256_hex(raw_bytes)
        b_date = _safe_date_str(res.as_of, fallback=ingested_iso[:10])
        recs = [
            LocalRecord(
                dataset_id=spec.dataset_id,
                table_name="market_snapshots",
                source="akshare",
                upstream_id="akshare:market_snapshot",
                raw_hash=raw_hash,
                ingested_at=ingested_iso,
                units_json=spec.units_json,
                basis="first_observed",
                available_at=None,
                historical_pit_verified=0,
                fields={
                    "snapshot_key": "akshare_spot",
                    "business_date": _safe_date_str(row.get("as_of"), fallback=b_date),
                    "item_key": str(row.get("asset") or idx),
                    "snapshot_id": raw_hash[:16],
                    "payload_json": row,
                },
            )
            for idx, row in enumerate(res.rows)
        ]
        return IngestOutcome(
            status="succeeded" if recs else "unchanged",
            records=recs,
            raw_payloads={raw_hash: raw_bytes},
            scope_key="*",
        )

    ingested_iso = _utc_now(clock).isoformat()
    all_records: list[LocalRecord] = []
    all_payloads: dict[str, bytes] = {}
    partial = False
    last_err: tuple[str, str, str] | None = None

    async with MarketProvider(transport=transport) as provider:
        for item in items:
            if item.startswith("indices:"):
                section, index_set = "indices", item.split(":", 1)[1]
                kind, period = "industry", "today"
            elif item.startswith("flows:"):
                parts = item.split(":")
                section = "flows"
                kind = parts[1] if len(parts) > 1 else "industry"
                period = parts[2] if len(parts) > 2 else "today"
                index_set = "core-v1"
            else:
                section, index_set, kind, period = item, "core-v1", "industry", "today"

            try:
                snap = await provider.fetch(section, kind=kind, period=period, index_set=index_set)
            except (MarketProviderError, httpx.HTTPError, TimeoutError, ValueError) as exc:
                last_err = classify_failure("eastmoney", exc)
                partial = True
                continue

            raw_bytes = canonical_json_bytes(snap)
            raw_hash = sha256_hex(raw_bytes)
            all_payloads[raw_hash] = raw_bytes
            snap_id = str(snap.get("snapshot_id") or raw_hash[:16])
            b_date = _safe_date_str(
                snap.get("quote_trade_date") or snap.get("as_of") or snap.get("retrieved_at"),
                fallback=ingested_iso[:10],
            )
            rows = snap.get("rows") or []
            if not rows and snap.get("summary"):
                rows = [{"summary": snap["summary"]}]
            for idx, row in enumerate(rows):
                item_key = str(
                    row.get("asset")
                    or row.get("board_id")
                    or row.get("index_id")
                    or row.get("code")
                    or f"row_{idx}"
                )
                row_date = _safe_date_str(row.get("as_of"), fallback=b_date)
                all_records.append(
                    LocalRecord(
                        dataset_id=spec.dataset_id,
                        table_name="market_snapshots",
                        source=source,
                        upstream_id=f"eastmoney:{item}",
                        raw_hash=raw_hash,
                        ingested_at=ingested_iso,
                        units_json=spec.units_json,
                        basis="first_observed",
                        available_at=None,
                        historical_pit_verified=0,
                        fields={
                            "snapshot_key": item,
                            "business_date": row_date,
                            "item_key": item_key,
                            "snapshot_id": snap_id,
                            "payload_json": row,
                        },
                    )
                )

    if not all_records and last_err is not None:
        return IngestOutcome(
            status=last_err[0],
            scope_key="*",
            error_code=last_err[1],
            error_message=last_err[2],
        )
    return IngestOutcome(
        status="partial" if partial else ("succeeded" if all_records else "unchanged"),
        records=all_records,
        raw_payloads=all_payloads,
        scope_key="*",
        error_code=last_err[1] if partial and last_err else None,
        error_message=last_err[2] if partial and last_err else None,
        is_partial=partial,
    )


async def _ingest_trading_calendar(
    spec: DatasetSyncSpec,
    *,
    source: str,
    start_date: str,
    end_date: str,
    transport: httpx.AsyncBaseTransport | None = None,
    connections: Any = None,
    clock: Callable[[], datetime] | None = None,
) -> IngestOutcome:
    blocked = _check_source_readiness(source, connections)
    if blocked is not None:
        return IngestOutcome(
            status=blocked[0], scope_key="CN", error_code=blocked[1], error_message=blocked[2]
        )

    q = BusinessQuery(
        capability="trading_calendar",
        source=source,
        parameters={"market": "CN", "start_date": start_date, "end_date": end_date},
    )
    res = await datahub_fetch(q, transport=transport, connections=connections)
    if res.status == "failed":
        err = classify_failure(source, None, limitations=res.limitations)
        return IngestOutcome(status=err[0], scope_key="CN", error_code=err[1], error_message=err[2])

    ingested_iso = _utc_now(clock).isoformat()
    raw_bytes = _result_raw_bytes(res, res.rows)
    raw_hash = sha256_hex(raw_bytes)
    records: list[LocalRecord] = []
    for row in res.rows:
        day_raw = row.get("date") or row.get("calendar_date") or row.get("trade_date")
        if day_raw is None:
            continue
        day = _safe_date_str(day_raw)
        is_open = row.get("is_trading_day")
        if is_open is None:
            is_open = row.get("is_open", 1)
        is_open_int = 1 if bool(is_open) and str(is_open) not in {"0", "false", "False"} else 0
        records.append(
            LocalRecord(
                dataset_id=spec.dataset_id,
                table_name="trading_calendar",
                source=source,
                upstream_id=f"{source}:trading_calendar",
                raw_hash=raw_hash,
                ingested_at=ingested_iso,
                units_json=spec.units_json,
                basis="official_release",
                available_at=None,
                historical_pit_verified=0,
                fields={"market": "CN", "trade_date": day, "is_trading_day": is_open_int},
            )
        )
    return IngestOutcome(
        status="succeeded" if records else "unchanged",
        records=records,
        raw_payloads={raw_hash: raw_bytes},
        scope_key="CN",
    )


# ---------------------------------------------------------------------------
# Category 2 Adapters: financials_fundamentals
# ---------------------------------------------------------------------------


def _latest_quarter_periods(ref_date: date, count: int = 2) -> list[str]:
    quarters: list[date] = []
    year = ref_date.year
    for _ in range(8):
        for month, day in ((12, 31), (9, 30), (6, 30), (3, 31)):
            q_end = date(year, month, day)
            if q_end <= ref_date:
                quarters.append(q_end)
        year -= 1
    return [q.isoformat() for q in quarters[:count]]


async def _ingest_financials(
    spec: DatasetSyncSpec,
    *,
    source: str,
    items: Sequence[str],
    end_date: str,
    transport: httpx.AsyncBaseTransport | None = None,
    connections: Any = None,
    clock: Callable[[], datetime] | None = None,
) -> IngestOutcome:
    blocked = _check_source_readiness(source, connections)
    if blocked is not None:
        return IngestOutcome(
            status=blocked[0],
            scope_key=items[0] if len(items) == 1 else "*",
            error_code=blocked[1],
            error_message=blocked[2],
        )

    ingested_iso = _utc_now(clock).isoformat()
    all_records: list[LocalRecord] = []
    all_payloads: dict[str, bytes] = {}
    partial = False
    last_err: tuple[str, str, str] | None = None
    periods = _latest_quarter_periods(date.fromisoformat(end_date), count=2)

    for symbol in items:
        try:
            if source == "baostock":
                queries = [
                    BusinessQuery(
                        capability="financials",
                        source="baostock",
                        parameters={
                            "asset": symbol,
                            "statements": ["profitability"],
                            "periods": [periods[0]],
                        },
                    ),
                    BusinessQuery(
                        capability="financials",
                        source="baostock",
                        parameters={
                            "asset": symbol,
                            "statements": ["cash_flow"],
                            "periods": [periods[0]],
                        },
                    ),
                ]
            elif source == "akshare":
                queries = [
                    BusinessQuery(
                        capability="financials",
                        source="akshare",
                        parameters={
                            "asset": symbol,
                            "statements": ["metrics"],
                            "periods": 4,
                        },
                    )
                ]
            else:
                queries = [
                    BusinessQuery(
                        capability="financials",
                        source=source,
                        parameters={
                            "asset": symbol,
                            "statements": ["metrics"],
                            "periods": [periods[0]],
                        },
                    )
                ]
        except (ProviderError, ValueError, TypeError) as exc:
            last_err = classify_failure(source, exc)
            partial = True
            continue

        symbol_had_success = False
        for q in queries:
            try:
                res = await datahub_fetch(q, transport=transport, connections=connections)
            except (
                ProviderError,
                CredentialStoreError,
                httpx.HTTPError,
                TimeoutError,
                ValueError,
            ) as exc:
                last_err = classify_failure(source, exc)
                partial = True
                continue
            if res.status == "failed":
                last_err = classify_failure(source, None, limitations=res.limitations)
                partial = True
                continue
            symbol_had_success = True
            raw_bytes = _result_raw_bytes(res, res.rows)
            raw_hash = sha256_hex(raw_bytes)
            all_payloads[raw_hash] = raw_bytes
            stmt = str(q.parameters.get("statements", ["metrics"])[0])
            upstream = str((res.metadata or {}).get("upstream_id") or f"{source}:{stmt}")

            for row in res.rows:
                r_period = _safe_date_str(
                    row.get("report_period") or row.get("statDate") or row.get("报告期"),
                    fallback=periods[0],
                )
                pub_raw = row.get("pubDate") or row.get("publication_date") or row.get("pub_date")
                pub_date = _safe_date_str(pub_raw) if pub_raw else None
                for key, val in row.items():
                    if key in {
                        "asset",
                        "symbol",
                        "code",
                        "report_period",
                        "statDate",
                        "pubDate",
                        "publication_date",
                        "pub_date",
                        "报告期",
                    }:
                        continue
                    num_val = _safe_float(val)
                    txt_val = (
                        None if num_val is not None else (str(val) if val is not None else None)
                    )
                    if num_val is None and txt_val is None:
                        continue
                    all_records.append(
                        LocalRecord(
                            dataset_id=spec.dataset_id,
                            table_name="financial_records",
                            source=source,
                            upstream_id=upstream,
                            raw_hash=raw_hash,
                            ingested_at=ingested_iso,
                            units_json=spec.units_json,
                            basis="first_observed",
                            available_at=None,
                            historical_pit_verified=0,
                            fields={
                                "symbol": symbol,
                                "report_period": r_period,
                                "statement": stmt,
                                "metric": str(key),
                                "business_date": r_period,
                                "value_num": num_val,
                                "value_text": txt_val,
                                "currency": "CNY",
                                "scale": None,
                                "accounting_standard": None,
                                "consolidation": None,
                                "pub_date": pub_date,
                                "payload_json": {"raw_value": val},
                            },
                        )
                    )
        if not symbol_had_success and len(items) == 1 and last_err is not None:
            return IngestOutcome(
                status=last_err[0],
                scope_key=symbol,
                error_code=last_err[1],
                error_message=last_err[2],
            )

    scope_key = items[0] if len(items) == 1 else "*"
    if not all_records and last_err is not None:
        return IngestOutcome(
            status=last_err[0],
            scope_key=scope_key,
            error_code=last_err[1],
            error_message=last_err[2],
        )
    return IngestOutcome(
        status="partial" if partial else ("succeeded" if all_records else "unchanged"),
        records=all_records,
        raw_payloads=all_payloads,
        scope_key=scope_key,
        error_code=last_err[1] if partial and last_err else None,
        error_message=last_err[2] if partial and last_err else None,
        is_partial=partial,
    )


async def _ingest_fund_nav(
    spec: DatasetSyncSpec,
    *,
    source: str,
    items: Sequence[str],
    start_date: str | None,
    end_date: str | None,
    transport: httpx.AsyncBaseTransport | None = None,
    clock: Callable[[], datetime] | None = None,
) -> IngestOutcome:
    ingested_iso = _utc_now(clock).isoformat()
    all_records: list[LocalRecord] = []
    all_payloads: dict[str, bytes] = {}
    partial = False
    last_err: tuple[str, str, str] | None = None

    for raw_code in items:
        code = _strip_exchange_code(raw_code)
        try:
            if start_date and end_date:
                q_nav = BusinessQuery(
                    capability="fund_data",
                    source="eastmoney_fund",
                    parameters={
                        "dataset": "fund_nav",
                        "code": code,
                        "start_date": start_date,
                        "end_date": end_date,
                        "limit": 100,
                    },
                )
            else:
                q_nav = BusinessQuery(
                    capability="fund_data",
                    source="eastmoney_fund",
                    parameters={"dataset": "fund_nav", "code": code, "limit": 30},
                )
            res = await datahub_fetch(q_nav, transport=transport)
        except (ProviderError, httpx.HTTPError, TimeoutError, ValueError) as exc:
            last_err = classify_failure(source, exc)
            if len(items) == 1:
                return IngestOutcome(
                    status=last_err[0],
                    scope_key=code,
                    error_code=last_err[1],
                    error_message=last_err[2],
                )
            partial = True
            continue

        if res.status == "failed":
            last_err = classify_failure(source, None, limitations=res.limitations)
            if len(items) == 1:
                return IngestOutcome(
                    status=last_err[0],
                    scope_key=code,
                    error_code=last_err[1],
                    error_message=last_err[2],
                )
            partial = True
            continue

        raw_bytes = _result_raw_bytes(res, res.rows)
        raw_hash = sha256_hex(raw_bytes)
        all_payloads[raw_hash] = raw_bytes
        for row in res.rows:
            day = _safe_date_str(row.get("date"))
            all_records.append(
                LocalRecord(
                    dataset_id=spec.dataset_id,
                    table_name="fund_records",
                    source=source,
                    upstream_id=res.source_url or "eastmoney_fund:fund_nav",
                    raw_hash=raw_hash,
                    ingested_at=ingested_iso,
                    units_json=spec.units_json,
                    basis="vendor_native",
                    available_at=None,
                    historical_pit_verified=0,
                    fields={
                        "fund_code": code,
                        "record_type": "nav",
                        "business_date": day,
                        "item_key": f"{code}:{day}",
                        "payload_json": row,
                    },
                )
            )

    scope_key = _strip_exchange_code(items[0]) if len(items) == 1 else "*"
    if not all_records and last_err is not None:
        return IngestOutcome(
            status=last_err[0],
            scope_key=scope_key,
            error_code=last_err[1],
            error_message=last_err[2],
        )
    return IngestOutcome(
        status="partial" if partial else ("succeeded" if all_records else "unchanged"),
        records=all_records,
        raw_payloads=all_payloads,
        scope_key=scope_key,
        error_code=last_err[1] if partial and last_err else None,
        error_message=last_err[2] if partial and last_err else None,
        is_partial=partial,
    )


# ---------------------------------------------------------------------------
# Category 3 Adapters: macro_edb
# ---------------------------------------------------------------------------


async def _ingest_cn_macro(
    spec: DatasetSyncSpec,
    *,
    source: str,
    items: Sequence[str],
    start_date: str,
    end_date: str,
    transport: httpx.AsyncBaseTransport | None = None,
    clock: Callable[[], datetime] | None = None,
) -> IngestOutcome:
    ingested_iso = _utc_now(clock).isoformat()
    all_records: list[LocalRecord] = []
    all_payloads: dict[str, bytes] = {}
    partial = False
    last_err: tuple[str, str, str] | None = None

    for series in items:
        try:
            q = BusinessQuery(
                capability="factor_macro",
                source=source,
                parameters={"series": series, "start_date": start_date, "end_date": end_date},
            )
            res = await datahub_fetch(q, transport=transport)
        except (ProviderError, httpx.HTTPError, TimeoutError, ValueError) as exc:
            last_err = classify_failure(source, exc)
            partial = True
            continue
        if res.status == "failed":
            last_err = classify_failure(source, None, limitations=res.limitations)
            partial = True
            continue

        raw_bytes = _result_raw_bytes(res, res.rows)
        raw_hash = sha256_hex(raw_bytes)
        all_payloads[raw_hash] = raw_bytes
        for row in res.rows:
            day = _safe_date_str(row.get("date"))
            ref_period = str(row.get("reference_period") or day)
            # Pick representative primary numeric value
            primary_val: float | None = None
            for candidate in (
                "NATIONAL_SAME",
                "DOMESTICL_PRODUCT_BASE",
                "SUM_SAME",
                "MAKE_INDEX",
                "CURRENCY",
                "CURRENCY_SAME",
            ):
                if candidate in row:
                    primary_val = _safe_float(row.get(candidate))
                    if primary_val is not None:
                        break
            all_records.append(
                LocalRecord(
                    dataset_id=spec.dataset_id,
                    table_name="macro_series",
                    source=source,
                    upstream_id=f"{source}:{series}",
                    raw_hash=raw_hash,
                    ingested_at=ingested_iso,
                    units_json=spec.units_json,
                    basis="first_observed",
                    available_at=None,
                    historical_pit_verified=0,
                    fields={
                        "series_key": series,
                        "reference_period": ref_period,
                        "release_version": "v1",
                        "business_date": day,
                        "value_num": primary_val,
                        "frequency": "quarterly" if series == "gdp" else "monthly",
                        "aggregation": str(row.get("aggregation") or "period"),
                        "payload_json": row,
                    },
                )
            )

    scope_key = items[0] if len(items) == 1 else "*"
    if not all_records and last_err is not None:
        return IngestOutcome(
            status=last_err[0],
            scope_key=scope_key,
            error_code=last_err[1],
            error_message=last_err[2],
        )
    return IngestOutcome(
        status="partial" if partial else ("succeeded" if all_records else "unchanged"),
        records=all_records,
        raw_payloads=all_payloads,
        scope_key=scope_key,
        error_code=last_err[1] if partial and last_err else None,
        error_message=last_err[2] if partial and last_err else None,
        is_partial=partial,
    )


async def _ingest_bea_archive(
    spec: DatasetSyncSpec,
    *,
    transport: httpx.AsyncBaseTransport | None = None,
    clock: Callable[[], datetime] | None = None,
) -> IngestOutcome:
    q = BusinessQuery(
        capability="factor_macro",
        source="bea_archive",
        parameters={
            "series": BEA_ARCHIVE_SERIES,
            "start_date": "2024-06-30",
            "end_date": "2024-06-30",
        },
    )
    try:
        res = await datahub_fetch(q, transport=transport)
    except (ProviderError, httpx.HTTPError, TimeoutError, ValueError) as exc:
        err = classify_failure("bea_archive", exc)
        return IngestOutcome(
            status=err[0],
            scope_key=BEA_ARCHIVE_SERIES,
            error_code=err[1],
            error_message=err[2],
        )

    if res.status == "failed":
        err = classify_failure("bea_archive", None, limitations=res.limitations)
        return IngestOutcome(
            status=err[0],
            scope_key=BEA_ARCHIVE_SERIES,
            error_code=err[1],
            error_message=err[2],
        )

    ingested_iso = _utc_now(clock).isoformat()
    records: list[LocalRecord] = []
    raw_payloads: dict[str, bytes] = {}

    if len(res.raw) == len(BEA_CATALOG):
        pairs = [
            (bytes(raw_bytes), parse_bea_release(bytes(raw_bytes), release))
            for raw_bytes, release in zip(res.raw, BEA_CATALOG, strict=True)
        ]
    else:
        raw_bytes = _result_raw_bytes(res, res.rows)
        pairs = [(raw_bytes, row) for row in res.rows]

    for raw_bytes, row in pairs:
        raw_hash = sha256_hex(raw_bytes)
        raw_payloads[raw_hash] = raw_bytes
        pub_at = normalize_utc_iso(row.get("published_at"))
        records.append(
            LocalRecord(
                dataset_id=spec.dataset_id,
                table_name="macro_series",
                source="bea_archive",
                upstream_id="bea_official_release_archive",
                raw_hash=raw_hash,
                ingested_at=ingested_iso,
                units_json='{"value":"percent_qoq_saar"}',
                basis="official_archived_release",
                available_at=pub_at,
                historical_pit_verified=1 if pub_at is not None else 0,
                fields={
                    "series_key": str(row.get("series") or BEA_ARCHIVE_SERIES),
                    "reference_period": str(row.get("report_period") or "2024-06-30"),
                    "release_version": str(row.get("release_id") or "v1"),
                    "business_date": _safe_date_str(
                        row.get("report_period"), fallback="2024-06-30"
                    ),
                    "value_num": _safe_float(row.get("value")),
                    "frequency": "quarterly",
                    "aggregation": "saar",
                    "payload_json": row,
                },
            )
        )

    return IngestOutcome(
        status="succeeded" if records else "unchanged",
        records=records,
        raw_payloads=raw_payloads,
        scope_key=BEA_ARCHIVE_SERIES,
    )


def _parse_global_edb_target(item: str, default_source: str) -> tuple[str, str, str]:
    """Parse item specs like 'ext_fred:DFF' or 'DFF' or 'ext_nyfed:rates'."""
    if ":" in item:
        left, right = item.split(":", 1)
        if left.startswith("ext_"):
            if left == "ext_fred":
                return ("ext_fred", "series", right)
            return (left, right, right)
    if default_source == "ext_fred":
        return ("ext_fred", "series", item)
    return (default_source, item, item)


async def _ingest_global_edb(
    spec: DatasetSyncSpec,
    *,
    source: str,
    items: Sequence[str],
    start_date: str,
    end_date: str,
    transport: httpx.AsyncBaseTransport | None = None,
    connections: Any = None,
    clock: Callable[[], datetime] | None = None,
    explicit_source: bool = False,
) -> IngestOutcome:
    ingested_iso = _utc_now(clock).isoformat()
    all_records: list[LocalRecord] = []
    all_payloads: dict[str, bytes] = {}
    partial = False
    last_err: tuple[str, str, str] | None = None

    effective_items = list(items)
    if explicit_source:
        filtered = [
            item for item in effective_items if _parse_global_edb_target(item, source)[0] == source
        ]
        if filtered:
            effective_items = filtered
        else:
            effective_items = [source]

    for item in effective_items:
        ext_source, dataset, series_label = _parse_global_edb_target(item, source)
        blocked = _check_source_readiness(ext_source, connections)
        if blocked is not None:
            last_err = blocked
            partial = True
            continue

        args: dict[str, Any] = {}
        if ext_source == "ext_fred":
            args = {"params": {"series": series_label}}
        elif ext_source == "ext_nyfed":
            args = {"params": {"start": start_date, "end": end_date}}
        elif ext_source == "ext_bls":
            args = {
                "body": {
                    "seriesid": [series_label if series_label != "series" else "CUSR0000SA0"],
                    "startyear": start_date[:4],
                    "endyear": end_date[:4],
                }
            }

        q = BusinessQuery(
            capability="external_data",
            source=ext_source,
            parameters={"dataset": dataset, "arguments_json": json.dumps(args), "limit": 500},
        )
        try:
            res = await datahub_fetch(q, transport=transport, connections=connections)
        except (
            ProviderError,
            CredentialStoreError,
            httpx.HTTPError,
            TimeoutError,
            ValueError,
        ) as exc:
            last_err = classify_failure(ext_source, exc)
            partial = True
            continue
        if res.status == "failed":
            last_err = classify_failure(ext_source, None, limitations=res.limitations)
            if len(effective_items) == 1:
                return IngestOutcome(
                    status=last_err[0],
                    scope_key=item,
                    error_code=last_err[1],
                    error_message=last_err[2],
                )
            partial = True
            continue

        raw_bytes = _result_raw_bytes(res, res.rows)
        raw_hash = sha256_hex(raw_bytes)
        all_payloads[raw_hash] = raw_bytes
        upstream_id = str((res.metadata or {}).get("upstream_id") or f"{ext_source}:{dataset}")
        units_val = (res.metadata or {}).get("units") or spec.units_json

        for idx, row in enumerate(res.rows):
            day_raw = (
                row.get("DATE")
                or row.get("observation_date")
                or row.get("effectiveDate")
                or row.get("record_date")
                or row.get("reference_date")
                or row.get("date")
                or row.get("year")
            )
            if isinstance(day_raw, str) and re.fullmatch(r"\d{4}", day_raw.strip()):
                day = f"{day_raw.strip()}-12-31"
            else:
                day = _safe_date_str(day_raw, fallback=end_date)

            s_key = str(
                row.get("series_id")
                or row.get("metric")
                or row.get("type")
                or row.get("account_type")
                or row.get("country")
                or (series_label if ext_source == "ext_fred" else f"{ext_source}:{dataset}")
            )
            ref_period = str(row.get("period") or row.get("year") or day)
            if ext_source == "ext_bls" and row.get("year") and row.get("period"):
                ref_period = f"{row['year']}-{row['period']}"
            elif ext_source == "ext_treasury" and row.get("src_line_nbr") is not None:
                ref_period = f"{day}:{row['src_line_nbr']}"

            val_num: float | None = None
            val_txt: str | None = None
            for key in (
                series_label,
                "value",
                "percentRate",
                "close_today_bal",
                "production",
                "tonnes",
                "flows",
                "holdings",
            ):
                if key in row:
                    val_num = _safe_float(row.get(key))
                    if val_num is not None:
                        break
            if val_num is None:
                # Fallback: pick first finite numeric field excluding year/index
                for k, v in row.items():
                    if k not in {"year", "date", "DATE", "observation_date"}:
                        candidate = _safe_float(v)
                        if candidate is not None:
                            val_num = candidate
                            break
            if val_num is None and row.get("value") is not None:
                val_txt = str(row.get("value"))

            all_records.append(
                LocalRecord(
                    dataset_id=spec.dataset_id,
                    table_name="macro_series",
                    source=ext_source,
                    upstream_id=upstream_id,
                    raw_hash=raw_hash,
                    ingested_at=ingested_iso,
                    units_json=units_val,
                    basis="first_observed",
                    available_at=None,
                    historical_pit_verified=0,
                    fields={
                        "series_key": s_key,
                        "reference_period": (
                            f"{ref_period}#{idx}"
                            if ext_source in {"ext_wgc", "ext_kapsarc"}
                            else ref_period
                        ),
                        "release_version": "v1",
                        "business_date": day,
                        "value_num": val_num,
                        "value_text": val_txt,
                        "frequency": spec.frequency,
                        "payload_json": row,
                    },
                )
            )

    scope_key = items[0] if len(items) == 1 else "*"
    if not all_records and last_err is not None:
        return IngestOutcome(
            status=last_err[0],
            scope_key=scope_key,
            error_code=last_err[1],
            error_message=last_err[2],
        )
    return IngestOutcome(
        status="partial" if partial else ("succeeded" if all_records else "unchanged"),
        records=all_records,
        raw_payloads=all_payloads,
        scope_key=scope_key,
        error_code=last_err[1] if partial and last_err else None,
        error_message=last_err[2] if partial and last_err else None,
        is_partial=partial,
    )


# ---------------------------------------------------------------------------
# Category 4 Adapters: news_text_kb
# ---------------------------------------------------------------------------


def _extract_aihot_plain_text(html_body: str) -> str:
    try:
        tree = reading_tree(html_body, lambda _src: None)
    except (ValueError, RecursionError):
        return re.sub(r"<[^>]+>", " ", html_body).strip()
    parts: list[str] = []

    def walk(nodes: list[dict[str, Any]]) -> None:
        for node in nodes:
            if "text" in node:
                parts.append(str(node["text"]))
            elif "children" in node:
                walk(node["children"])

    walk(tree)
    return " ".join(" ".join(parts).split())


async def _ingest_news_telegraph(
    spec: DatasetSyncSpec,
    *,
    source: str,
    items: Sequence[str],
    transport: httpx.AsyncBaseTransport | None = None,
    connections: Any = None,
    clock: Callable[[], datetime] | None = None,
    explicit_source: bool = False,
) -> IngestOutcome:
    if explicit_source:
        canonical = "ext_aihot" if source == "aihot" else source
        targets = [canonical]
    else:
        targets = list(items) if items else [source]

    ingested_iso = _utc_now(clock).isoformat()
    all_records: list[LocalRecord] = []
    all_payloads: dict[str, bytes] = {}
    partial = False
    last_err: tuple[str, str, str] | None = None

    dataset_map = {
        "cls": ("cls", "cls_telegraph"),
        "ext_wallstreetcn": ("ext_wallstreetcn", "lives"),
        "ext_jin10": ("ext_jin10", "hot"),
        "ext_fed": ("ext_fed", "news"),
        "ext_eastmoney": ("ext_eastmoney", "news"),
        "ext_aihot": ("ext_aihot", "items"),
        "aihot": ("ext_aihot", "items"),
    }

    for target in targets:
        ext_source, ds = dataset_map.get(target, (target, "news"))
        blocked = _check_source_readiness(ext_source, connections)
        if blocked is not None:
            last_err = blocked
            partial = True
            continue

        try:
            if ext_source == "cls":
                res = await datahub_fetch(
                    BusinessQuery(
                        capability="search_news",
                        source="cls",
                        parameters={"limit": 50},
                    ),
                    transport=transport,
                )
            else:
                q = BusinessQuery(
                    capability="external_data",
                    source=ext_source,
                    parameters={"dataset": ds, "limit": 50},
                )
                res = await datahub_fetch(q, transport=transport, connections=connections)
        except (
            ProviderError,
            CredentialStoreError,
            httpx.HTTPError,
            TimeoutError,
            ValueError,
        ) as exc:
            last_err = classify_failure(ext_source, exc)
            partial = True
            continue

        if res.status == "failed":
            last_err = classify_failure(ext_source, None, limitations=res.limitations)
            if len(targets) == 1:
                return IngestOutcome(
                    status=last_err[0],
                    scope_key=ext_source,
                    error_code=last_err[1],
                    error_message=last_err[2],
                )
            partial = True
            continue

        raw_bytes = _result_raw_bytes(res, res.rows)
        raw_hash = sha256_hex(raw_bytes)
        all_payloads[raw_hash] = raw_bytes

        for idx, row in enumerate(res.rows):
            raw_id = (
                row.get("id")
                or row.get("guid")
                or row.get("url")
                or row.get("link")
                or f"{ext_source}-{raw_hash[:12]}-{idx}"
            )
            item_id = f"{ext_source}:{raw_id}"
            title_raw = (
                row.get("title")
                or row.get("content")
                or row.get("brief")
                or row.get("description")
                or row.get("text")
                or item_id
            )
            title = " ".join(str(title_raw).splitlines()).strip()[:200] or item_id
            body_raw = (
                row.get("content")
                or row.get("description")
                or row.get("text")
                or row.get("summary")
                or title
            )
            body_text = (
                _extract_aihot_plain_text(str(body_raw))
                if ext_source == "ext_aihot" and "<" in str(body_raw)
                else str(body_raw)
            )
            pub_iso = _safe_utc_iso(
                row.get("published_at")
                or row.get("pubDate")
                or row.get("display_time")
                or row.get("time"),
                assume_tz=UTC if ext_source == "ext_fed" else _SHANGHAI_TZ,
            )
            b_date = _safe_date_str(pub_iso, fallback=ingested_iso[:10])
            all_records.append(
                LocalRecord(
                    dataset_id=spec.dataset_id,
                    table_name="text_items",
                    source=ext_source,
                    upstream_id=res.source_url or f"{ext_source}:{ds}",
                    raw_hash=raw_hash,
                    ingested_at=ingested_iso,
                    units_json="{}",
                    basis="first_observed",
                    available_at=None,
                    historical_pit_verified=0,
                    fields={
                        "item_id": item_id,
                        "category": "news",
                        "symbol": row.get("symbol"),
                        "title": title,
                        "publisher": str(
                            row.get("publisher")
                            or ("Federal Reserve Board" if ext_source == "ext_fed" else ext_source)
                        ),
                        "url": row.get("source_url") or row.get("url") or row.get("link"),
                        "business_date": b_date,
                        "published_at": pub_iso,
                        "summary": body_text[:400],
                        "body_text": body_text,
                        "metadata_json": row,
                    },
                )
            )

    scope_key = targets[0] if len(targets) == 1 else "*"
    if not all_records and last_err is not None:
        return IngestOutcome(
            status=last_err[0],
            scope_key=scope_key,
            error_code=last_err[1],
            error_message=last_err[2],
        )
    return IngestOutcome(
        status="partial" if partial else ("succeeded" if all_records else "unchanged"),
        records=all_records,
        raw_payloads=all_payloads,
        scope_key=scope_key,
        error_code=last_err[1] if partial and last_err else None,
        error_message=last_err[2] if partial and last_err else None,
        is_partial=partial,
    )


# ---------------------------------------------------------------------------
# Strictly Read-Only Local Cache / SQLite / ZQ Archive Importers
# ---------------------------------------------------------------------------


def import_local_market_cache(
    data_home: Path | None = None,
    *,
    ingested_at: datetime | None = None,
) -> IngestOutcome:
    """Read-only import of `<data_home>/market-cache/*.json` via O_RDONLY."""
    base = Path(data_home) if data_home is not None else DEFAULT_DATA_HOME
    cache_dir = base / "market-cache"
    if not cache_dir.exists() or cache_dir.is_symlink() or not cache_dir.is_dir():
        return IngestOutcome(
            status="skipped_unconfigured",
            scope_key="market-cache",
            error_code="local_source_missing",
            error_message="market-cache directory not found",
        )

    ingested_iso = _utc_now((lambda: ingested_at) if ingested_at else None).isoformat()
    spec = DATASET_REGISTRY["market_quotes_indices.market_overview"]
    records: list[LocalRecord] = []
    raw_payloads: dict[str, bytes] = {}
    seen_pks: set[tuple[str, ...]] = set()

    for json_path in sorted(cache_dir.glob("*.json")):
        if json_path.is_symlink() or not json_path.is_file():
            continue
        try:
            raw_bytes = _read_bytes_ro(json_path)
            payload = json.loads(raw_bytes.decode("utf-8"))
        except (OSError, ValueError, UnicodeError, LocalStoreError) as exc:
            log.warning(
                "local_market_cache_file_skipped", file=json_path.name, error=type(exc).__name__
            )
            continue
        if not isinstance(payload, dict):
            continue
        snapshot_key = str(payload.get("key") or json_path.stem)
        current = payload.get("current")
        if not isinstance(current, dict):
            continue

        raw_hash = sha256_hex(raw_bytes)
        raw_payloads[raw_hash] = raw_bytes
        snap_id = str(current.get("snapshot_id") or raw_hash[:16])
        default_date = _safe_date_str(
            (current.get("summary") or {}).get("quote_trade_date")
            or current.get("as_of")
            or current.get("retrieved_at"),
            fallback=ingested_iso[:10],
        )
        rows = current.get("rows")
        if not isinstance(rows, list) or not rows:
            rows = [{"summary": current.get("summary") or {}}]

        for idx, row in enumerate(rows):
            if not isinstance(row, dict):
                continue
            item_key = str(
                row.get("asset")
                or row.get("board_id")
                or row.get("index_id")
                or row.get("code")
                or ("summary" if "summary" in row else f"row_{idx}")
            )
            b_date = _safe_date_str(row.get("as_of"), fallback=default_date)
            rec = LocalRecord(
                dataset_id=spec.dataset_id,
                table_name="market_snapshots",
                source="local_cache",
                upstream_id=f"market-cache:{snapshot_key}",
                raw_hash=raw_hash,
                ingested_at=ingested_iso,
                units_json=spec.units_json,
                basis="first_observed",
                available_at=None,
                historical_pit_verified=0,
                fields={
                    "snapshot_key": snapshot_key,
                    "business_date": b_date,
                    "item_key": item_key,
                    "snapshot_id": snap_id,
                    "payload_json": row,
                },
            )
            pk = rec.primary_key_tuple()
            if pk not in seen_pks:
                seen_pks.add(pk)
                records.append(rec)

    return IngestOutcome(
        status="succeeded" if records else "unchanged",
        records=records,
        raw_payloads=raw_payloads,
        scope_key="market-cache",
    )


def import_local_asset_directory(
    data_home: Path | None = None,
    *,
    ingested_at: datetime | None = None,
) -> IngestOutcome:
    """Read-only import of `<data_home>/asset-directory/index.json` via O_RDONLY."""
    base = Path(data_home) if data_home is not None else DEFAULT_DATA_HOME
    index_path = base / "asset-directory" / "index.json"
    if not index_path.exists() or index_path.is_symlink() or not index_path.is_file():
        return IngestOutcome(
            status="skipped_unconfigured",
            scope_key="asset-directory",
            error_code="local_source_missing",
            error_message="asset-directory/index.json not found",
        )

    raw_bytes = _read_bytes_ro(index_path)
    payload = json.loads(raw_bytes.decode("utf-8"))
    if not isinstance(payload, dict):
        return IngestOutcome(
            status="degraded_unavailable",
            scope_key="asset-directory",
            error_code="invalid_asset_directory",
            error_message="asset-directory/index.json is not a JSON object",
        )

    items = payload.get("items") or []
    if not isinstance(items, list):
        items = []

    ingested_iso = _utc_now((lambda: ingested_at) if ingested_at else None).isoformat()
    spec = DATASET_REGISTRY["market_quotes_indices.market_overview"]
    raw_hash = sha256_hex(raw_bytes)
    b_date = _safe_date_str(
        payload.get("as_of") or payload.get("retrieved_at"), fallback=ingested_iso[:10]
    )
    snap_id = str(payload.get("fingerprint") or raw_hash)[:32]

    records: list[LocalRecord] = []
    seen_pks: set[tuple[str, ...]] = set()
    for idx, row in enumerate(items):
        if not isinstance(row, dict):
            continue
        item_key = str(row.get("asset") or row.get("code") or f"asset_{idx}")
        rec = LocalRecord(
            dataset_id=spec.dataset_id,
            table_name="market_snapshots",
            source="local_cache",
            upstream_id=f"asset-directory:{payload.get('provider', 'unknown')}",
            raw_hash=raw_hash,
            ingested_at=ingested_iso,
            units_json=spec.units_json,
            basis="first_observed",
            available_at=None,
            historical_pit_verified=0,
            fields={
                "snapshot_key": "asset_directory",
                "business_date": b_date,
                "item_key": item_key,
                "snapshot_id": snap_id,
                "payload_json": row,
            },
        )
        pk = rec.primary_key_tuple()
        if pk not in seen_pks:
            seen_pks.add(pk)
            records.append(rec)

    return IngestOutcome(
        status="succeeded" if records else "unchanged",
        records=records,
        raw_payloads={raw_hash: raw_bytes} if records else {},
        scope_key="asset-directory",
    )


def import_local_knowledge_sync(
    data_home: Path | None = None,
    *,
    ingested_at: datetime | None = None,
) -> IngestOutcome:
    """Read-only metadata & file-index import of `<data_home>/knowledge-sync/state.sqlite3`."""
    base = Path(data_home) if data_home is not None else DEFAULT_DATA_HOME
    db_path = base / "knowledge-sync" / "state.sqlite3"
    if not db_path.exists() or db_path.is_symlink() or not db_path.is_file():
        return IngestOutcome(
            status="skipped_unconfigured",
            scope_key="knowledge-sync",
            error_code="local_source_missing",
            error_message="knowledge-sync/state.sqlite3 not found",
        )

    ingested_iso = _utc_now((lambda: ingested_at) if ingested_at else None).isoformat()
    spec = DATASET_REGISTRY["news_text_kb.knowledge_archive"]
    records: list[LocalRecord] = []
    raw_payloads: dict[str, bytes] = {}

    conn = _open_ro_sqlite_external(db_path)
    try:
        files_rows = [
            dict(r) for r in conn.execute("SELECT * FROM files ORDER BY path ASC").fetchall()
        ]
        versions_rows = [
            dict(r)
            for r in conn.execute(
                "SELECT path, version, sha256, md5, size, document_id, state, error "
                "FROM versions ORDER BY path ASC, version ASC"
            ).fetchall()
        ]
        snapshot_meta = [
            dict(r)
            for r in conn.execute(
                "SELECT sha256, length(content) AS content_bytes FROM snapshots ORDER BY sha256 ASC"
            ).fetchall()
        ]
    finally:
        conn.close()

    versions_by_path: dict[str, list[dict[str, Any]]] = {}
    for v in versions_rows:
        versions_by_path.setdefault(str(v["path"]), []).append(v)

    fallback_date = datetime.fromtimestamp(db_path.stat().st_mtime, UTC).date().isoformat()
    for f_row in files_rows:
        fpath = str(f_row["path"])
        f_versions = versions_by_path.get(fpath, [])
        meta = {
            "file": f_row,
            "versions": f_versions,
            "snapshot_count": len(snapshot_meta),
        }
        raw_bytes = canonical_json_bytes(meta)
        raw_hash = sha256_hex(raw_bytes)
        raw_payloads[raw_hash] = raw_bytes
        latest_ver = f_versions[-1] if f_versions else {}
        summary = (
            f"knowledge-sync file={fpath} desired_v={f_row.get('desired_version')} "
            f"current_v={f_row.get('current_version')} state={latest_ver.get('state', 'unknown')} "
            f"size={latest_ver.get('size', 0)}"
        )
        records.append(
            LocalRecord(
                dataset_id=spec.dataset_id,
                table_name="text_items",
                source="local_archive",
                upstream_id="knowledge-sync:state.sqlite3",
                raw_hash=raw_hash,
                ingested_at=ingested_iso,
                units_json="{}",
                basis="first_observed",
                available_at=None,
                historical_pit_verified=0,
                fields={
                    "item_id": f"knowledge_sync:{fpath}",
                    "category": "knowledge_sync",
                    "symbol": None,
                    "title": fpath,
                    "publisher": "knowledge-sync",
                    "url": None,
                    "business_date": fallback_date,
                    "published_at": None,
                    "summary": summary,
                    "body_text": summary,
                    "metadata_json": meta,
                },
            )
        )

    return IngestOutcome(
        status="succeeded" if records else "unchanged",
        records=records,
        raw_payloads=raw_payloads,
        scope_key="knowledge-sync",
    )


def import_local_event_timeline(
    data_home: Path | None = None,
    *,
    ingested_at: datetime | None = None,
) -> IngestOutcome:
    """Read-only import of `<data_home>/event_timeline/metadata.sqlite3` via ?mode=ro."""
    base = Path(data_home) if data_home is not None else DEFAULT_DATA_HOME
    db_path = base / "event_timeline" / "metadata.sqlite3"
    if not db_path.exists() or db_path.is_symlink() or not db_path.is_file():
        return IngestOutcome(
            status="skipped_unconfigured",
            scope_key="event_timeline",
            error_code="local_source_missing",
            error_message="event_timeline/metadata.sqlite3 not found",
        )

    ingested_iso = _utc_now((lambda: ingested_at) if ingested_at else None).isoformat()
    spec = DATASET_REGISTRY["news_text_kb.knowledge_archive"]
    records: list[LocalRecord] = []
    raw_payloads: dict[str, bytes] = {}

    conn = _open_ro_sqlite_external(db_path)
    try:
        rows = [
            dict(r)
            for r in conn.execute(
                "SELECT kind, id, revision, payload, created_at FROM records "
                "ORDER BY created_at ASC, kind ASC, id ASC, revision ASC"
            ).fetchall()
        ]
    finally:
        conn.close()

    for row in rows:
        kind = str(row["kind"])
        rec_id = str(row["id"])
        rev = int(row["revision"])
        payload_str = str(row["payload"])
        raw_bytes = payload_str.encode("utf-8")
        raw_hash = sha256_hex(raw_bytes)
        raw_payloads[raw_hash] = raw_bytes

        try:
            parsed = json.loads(payload_str)
        except ValueError:
            parsed = {"raw_text": payload_str}
        if not isinstance(parsed, dict):
            parsed = {"value": parsed}

        raw_candidate = parsed.get("candidate")
        candidate: dict[str, Any] = raw_candidate if isinstance(raw_candidate, dict) else parsed
        title = (
            str(
                candidate.get("title")
                or candidate.get("description")
                or candidate.get("source")
                or f"{kind}:{rec_id}"
            ).strip()[:200]
            or f"{kind}:{rec_id}"
        )
        desc = str(candidate.get("description") or candidate.get("summary") or payload_str[:400])
        created_utc = _safe_utc_iso(row.get("created_at"), assume_tz=UTC)
        b_date = _safe_date_str(
            candidate.get("date") or candidate.get("event_date") or row.get("created_at"),
            fallback=ingested_iso[:10],
        )
        records.append(
            LocalRecord(
                dataset_id=spec.dataset_id,
                table_name="text_items",
                source="local_archive",
                upstream_id="event_timeline:metadata.sqlite3",
                raw_hash=raw_hash,
                ingested_at=ingested_iso,
                units_json="{}",
                basis="first_observed",
                available_at=None,
                historical_pit_verified=0,
                fields={
                    "item_id": f"event_timeline:{kind}:{rec_id}:r{rev}",
                    "category": f"event_timeline:{kind}",
                    "symbol": candidate.get("asset") or candidate.get("symbol"),
                    "title": title,
                    "publisher": "event_timeline",
                    "url": candidate.get("url"),
                    "business_date": b_date,
                    "published_at": created_utc,
                    "summary": desc[:400],
                    "body_text": payload_str,
                    "metadata_json": {
                        "kind": kind,
                        "id": rec_id,
                        "revision": rev,
                        "payload": parsed,
                    },
                },
            )
        )

    return IngestOutcome(
        status="succeeded" if records else "unchanged",
        records=records,
        raw_payloads=raw_payloads,
        scope_key="event_timeline",
    )


def import_zq_archive(
    archive_root: Path | None = None,
    *,
    ingested_at: datetime | None = None,
) -> IngestOutcome:
    """Read-only import of `{meeting,news,report}_*.json` metadata/text without copying `pdfs/`."""
    root = Path(archive_root) if archive_root is not None else DEFAULT_ZQ_ARCHIVE_ROOT
    if not root.exists() or root.is_symlink() or not root.is_dir():
        return IngestOutcome(
            status="skipped_unconfigured",
            scope_key="zq_archive",
            error_code="local_source_missing",
            error_message="zq archive root not found",
        )

    ingested_iso = _utc_now((lambda: ingested_at) if ingested_at else None).isoformat()
    spec = DATASET_REGISTRY["news_text_kb.knowledge_archive"]
    records: list[LocalRecord] = []
    raw_payloads: dict[str, bytes] = {}
    seen_pks: set[tuple[str, ...]] = set()

    json_files: list[tuple[str, Path]] = []
    for kind in ("meeting", "news", "report"):
        for p in sorted(root.glob(f"{kind}_*.json")):
            if not p.is_symlink() and p.is_file():
                json_files.append((kind, p))

    for kind, json_path in json_files:
        try:
            raw_bytes = _read_bytes_ro(json_path, max_bytes=64 * 1024 * 1024)
            rows = json.loads(raw_bytes.decode("utf-8"))
        except (OSError, ValueError, UnicodeError, LocalStoreError) as exc:
            log.warning("zq_archive_file_skipped", file=json_path.name, error=type(exc).__name__)
            continue
        if not isinstance(rows, list):
            continue

        raw_hash = sha256_hex(raw_bytes)
        raw_payloads[raw_hash] = raw_bytes
        file_date_match = re.search(r"(\d{4}-\d{2}-\d{2})", json_path.stem)
        fallback_date = file_date_match.group(1) if file_date_match else ingested_iso[:10]

        for idx, row in enumerate(rows):
            if not isinstance(row, dict):
                continue
            obj_id = str(row.get("OBJID") or row.get("DOCID") or f"{json_path.stem}-{idx}")
            item_id = f"zq:{kind}:{obj_id}"
            title = (
                " ".join(
                    str(row.get("title") or row.get("pdfNAME") or item_id).splitlines()
                ).strip()[:240]
                or item_id
            )
            pub_iso = _safe_utc_iso(row.get("date"), assume_tz=_SHANGHAI_TZ)
            b_date = _safe_date_str(row.get("date"), fallback=fallback_date)

            text_parts = []
            for field_name in (
                "summary",
                "qa",
                "argument",
                "content",
                "viewpoint",
                "coreViewpoint",
                "core",
            ):
                val = row.get(field_name)
                if val:
                    text_parts.append(
                        val if isinstance(val, str) else json.dumps(val, ensure_ascii=False)
                    )
            body_text = "\n\n".join(text_parts) if text_parts else title
            summary = body_text[:400]

            # Store metadata only (including pdfPath/pdfHash references); NEVER copy pdfs/.
            metadata = {k: v for k, v in row.items() if k not in {"qa", "content", "extraQa"}}
            rec = LocalRecord(
                dataset_id=spec.dataset_id,
                table_name="text_items",
                source="local_archive",
                upstream_id=f"zq_archive:{json_path.name}",
                raw_hash=raw_hash,
                ingested_at=ingested_iso,
                units_json="{}",
                basis="first_observed",
                available_at=None,
                historical_pit_verified=0,
                fields={
                    "item_id": item_id,
                    "category": f"zq_{kind}",
                    "symbol": str(row["stockCode"]).strip() if row.get("stockCode") else None,
                    "title": title,
                    "publisher": str(
                        row.get("brokerName")
                        or row.get("openName")
                        or row.get("docTypeName")
                        or "zq"
                    ),
                    "url": row.get("url") or row.get("externalUrl"),
                    "business_date": b_date,
                    "published_at": pub_iso,
                    "summary": summary,
                    "body_text": body_text,
                    "metadata_json": metadata,
                },
            )
            pk = rec.primary_key_tuple()
            if pk not in seen_pks:
                seen_pks.add(pk)
                records.append(rec)

    return IngestOutcome(
        status="succeeded" if records else "unchanged",
        records=records,
        raw_payloads=raw_payloads,
        scope_key="zq_archive",
    )


async def _ingest_knowledge_archive(
    *,
    items: Sequence[str],
    data_home: Path | None = None,
    zq_archive: Path | None = None,
    clock: Callable[[], datetime] | None = None,
) -> IngestOutcome:
    ingested_dt = _utc_now(clock)
    targets = list(items) if items else ["knowledge_sync", "event_timeline", "zq_archive"]
    records: list[LocalRecord] = []
    raw_payloads: dict[str, bytes] = {}
    statuses: list[str] = []
    seen_pks: set[tuple[str, ...]] = set()

    for target in targets:
        if target == "knowledge_sync":
            out = await asyncio.to_thread(
                import_local_knowledge_sync, data_home, ingested_at=ingested_dt
            )
        elif target == "event_timeline":
            out = await asyncio.to_thread(
                import_local_event_timeline, data_home, ingested_at=ingested_dt
            )
        elif target == "zq_archive":
            out = await asyncio.to_thread(import_zq_archive, zq_archive, ingested_at=ingested_dt)
        else:
            continue
        statuses.append(out.status)
        for rec in out.records:
            pk = rec.primary_key_tuple()
            if pk not in seen_pks:
                seen_pks.add(pk)
                records.append(rec)
        raw_payloads.update(out.raw_payloads)

    if not records and all(s == "skipped_unconfigured" for s in statuses):
        return IngestOutcome(
            status="skipped_unconfigured",
            scope_key="local_archive",
            error_code="local_source_missing",
            error_message="no local knowledge archive directories found",
        )
    return IngestOutcome(
        status="succeeded" if records else "unchanged",
        records=records,
        raw_payloads=raw_payloads,
        scope_key=targets[0] if len(targets) == 1 else "*",
    )


# ---------------------------------------------------------------------------
# Unified Dispatcher
# ---------------------------------------------------------------------------


def _validate_dataset_source(
    spec: DatasetSyncSpec, requested_source: str | None
) -> tuple[str, bool]:
    """Resolve and validate source against DATASET_SUPPORTED_SOURCES; return (source, explicit)."""
    if requested_source is None or requested_source.strip() in {"", "auto"}:
        return spec.default_source, False
    cleaned = requested_source.strip()
    if cleaned == "all" and spec.dataset_id in {
        "news_text_kb.news_telegraph",
        "macro_edb.global_edb",
    }:
        return spec.default_source, False
    supported = DATASET_SUPPORTED_SOURCES.get(spec.dataset_id, (spec.default_source,))
    if cleaned not in supported:
        if cleaned in DISABLED:
            raise LocalStoreError("source_disabled", f"source '{cleaned}' is disabled in catalog")
        raise LocalStoreError(
            "unsupported_source",
            f"source '{cleaned}' is not supported for {spec.dataset_id}",
        )
    return cleaned, True


async def ingest_dataset(
    spec: DatasetSyncSpec,
    *,
    source: str | None = None,
    items: Sequence[str] | None = None,
    start_date: date | str | None = None,
    end_date: date | str | None = None,
    transport: httpx.AsyncBaseTransport | None = None,
    connections: Any = None,
    data_home: Path | None = None,
    zq_archive: Path | None = None,
    ak_sdk: Any = None,
    clock: Callable[[], datetime] | None = None,
) -> IngestOutcome:
    """Dispatch ingestion for a single DatasetSyncSpec and bounded item batch."""
    try:
        effective_source, explicit_source = _validate_dataset_source(spec, source)
    except LocalStoreError as exc:
        status = "skipped_disabled" if exc.code == "source_disabled" else "skipped_unconfigured"
        return IngestOutcome(
            status=status,
            scope_key=items[0] if items and len(items) == 1 else "*",
            error_code=exc.code,
            error_message=exc.message,
        )

    target_items = tuple(items) if items is not None else spec.bounded_symbols
    start_str, end_str = _default_date_window(start_date, end_date, clock=clock)

    if spec.dataset_id in {
        "market_quotes_indices.stock_daily.none",
        "market_quotes_indices.stock_daily.qfq",
        "market_quotes_indices.stock_daily.hfq",
        "market_quotes_indices.etf_daily.none",
        "market_quotes_indices.index_daily.none",
    }:
        return await _ingest_bars_daily(
            spec,
            source=effective_source,
            items=target_items,
            start_date=start_str,
            end_date=end_str,
            transport=transport,
            connections=connections,
            clock=clock,
        )

    if spec.dataset_id == "market_quotes_indices.adjustment_factors":
        return await _ingest_adjustment_factors(
            spec,
            source=effective_source,
            items=target_items,
            start_date=start_str,
            end_date=end_str,
            connections=connections,
            clock=clock,
        )

    if spec.dataset_id in {
        "market_quotes_indices.stock_minute.1m.none",
        "market_quotes_indices.stock_minute.5m.none",
        "market_quotes_indices.etf_minute.1m.none",
    }:
        return await _ingest_bars_minute(
            spec,
            source=effective_source,
            items=target_items,
            start_date=start_str,
            end_date=end_str,
            connections=connections,
            ak_sdk=ak_sdk,
            clock=clock,
        )

    if spec.dataset_id == "market_quotes_indices.market_overview":
        if effective_source == "local_cache":
            return await asyncio.to_thread(
                import_local_market_cache, data_home, ingested_at=_utc_now(clock)
            )
        return await _ingest_market_overview(
            spec,
            source=effective_source,
            items=target_items,
            transport=transport,
            connections=connections,
            clock=clock,
        )

    if spec.dataset_id == "market_quotes_indices.trading_calendar":
        return await _ingest_trading_calendar(
            spec,
            source=effective_source,
            start_date=start_str,
            end_date=end_str,
            transport=transport,
            connections=connections,
            clock=clock,
        )

    if spec.dataset_id == "financials_fundamentals.financial_statements":
        return await _ingest_financials(
            spec,
            source=effective_source,
            items=target_items,
            end_date=end_str,
            transport=transport,
            connections=connections,
            clock=clock,
        )

    if spec.dataset_id == "financials_fundamentals.fund_nav":
        return await _ingest_fund_nav(
            spec,
            source=effective_source,
            items=target_items,
            start_date=normalize_date_str(start_date) if start_date is not None else None,
            end_date=normalize_date_str(end_date) if end_date is not None else None,
            transport=transport,
            clock=clock,
        )

    if spec.dataset_id == "macro_edb.cn_macro":
        return await _ingest_cn_macro(
            spec,
            source=effective_source,
            items=target_items,
            start_date=start_str,
            end_date=end_str,
            transport=transport,
            clock=clock,
        )

    if spec.dataset_id == "macro_edb.global_edb":
        return await _ingest_global_edb(
            spec,
            source=effective_source,
            items=target_items,
            start_date=start_str,
            end_date=end_str,
            transport=transport,
            connections=connections,
            clock=clock,
            explicit_source=explicit_source,
        )

    if spec.dataset_id == "macro_edb.bea_archive":
        return await _ingest_bea_archive(spec, transport=transport, clock=clock)

    if spec.dataset_id == "news_text_kb.news_telegraph":
        return await _ingest_news_telegraph(
            spec,
            source=effective_source,
            items=target_items,
            transport=transport,
            connections=connections,
            clock=clock,
            explicit_source=explicit_source,
        )

    if spec.dataset_id == "news_text_kb.knowledge_archive":
        return await _ingest_knowledge_archive(
            items=target_items,
            data_home=data_home,
            zq_archive=zq_archive,
            clock=clock,
        )

    raise LocalStoreError("unknown_dataset", f"unsupported_dataset:{spec.dataset_id}")
