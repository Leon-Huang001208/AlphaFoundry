"""Business tools translate fixed contracts, never caller-selected providers."""

import json
import re
from dataclasses import dataclass
from datetime import date
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from core.observability import get_logger

from ..datahub.contracts import BusinessQuery, stock_kline_query, stock_quote_query
from ..datahub.providers import ProviderError, cn_stock_identity
from ..datahub.stock_capabilities import (
    FINANCIALS,
    HK_DAILY,
    OVERSEAS_QUOTE,
    SINA_US_DAILY,
    US_SYMBOL_PATTERN,
    quote_symbol,
    validate_daily_window,
)
from .backend import public_data_query
from .domains import DOMAINS, domain, domain_of, validate_domains

log = get_logger(__name__)

# Declarative macro series routing registry (Phase 2): CN AKShare + US official FRED.
CN_MACRO_SERIES: dict[str, str] = {
    "cn_cpi": "cpi",
    "cn_gdp": "gdp",
    "cn_pmi": "pmi",
    "cn_m2": "m2",
}
US_FRED_MACRO_SERIES: dict[str, str] = {
    "us_dff": "DFF",
    "us_dgs10": "DGS10",
    "us_cpi": "CPIAUCSL",
    "us_unrate": "UNRATE",
}
OFFICIAL_EXTERNAL_MACRO_SERIES: frozenset[str] = frozenset({"us_sofr", "us_tga", "world_cpi"})
_US_STOCK_ASSET = re.compile(rf"({US_SYMBOL_PATTERN})\.{SINA_US_DAILY['market']}")


def us_stock_symbol(value: str) -> str | None:
    """Return bare US ticker when asset uses explicit ``.US`` suffix, else None."""
    if not isinstance(value, str):
        return None
    match = _US_STOCK_ASSET.fullmatch(value)
    return match.group(1) if match else None


def stock_identity(value):
    try:
        if cn_stock_identity(value) != value:
            raise ValueError("invalid_asset")
    except ProviderError:
        raise ValueError("invalid_asset") from None


class TaskArguments(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    request_id: str = Field(pattern=r"^[A-Za-z0-9_.:-]{1,64}$")


class StockKline(TaskArguments):
    asset: str
    view: Literal["history", "sina_recent", "tencent_qfq_recent"] = Field(
        default="history",
        description="history=标准日期区间日线；sina_recent=新浪近端原生样本；tencent_qfq_recent=腾讯近端前复权原生样本。",
    )
    start_date: str | None = Field(default=None, description="history 必填，YYYY-MM-DD。")
    end_date: str | None = Field(default=None, description="history 必填，YYYY-MM-DD。")
    frequency: Literal["daily"] = "daily"
    adjustment: Literal["none", "qfq", "hfq"] = Field(
        default="none", description="仅 history 使用。"
    )
    count: int | None = Field(
        default=None, ge=1, le=999, description="仅 sina_recent 可传，默认 20。"
    )


class StockQuote(TaskArguments):
    assets: list[str] = Field(
        min_length=1, max_length=20, description="sina_source 恰好传一只沪深股票。"
    )
    fields: list[
        Literal["price", "change_pct", "volume", "turnover", "pe_ttm", "pb", "total_shares"]
    ] = Field(default_factory=lambda: ["price"], description="仅 snapshot 可传，默认仅 price。")
    view: Literal["snapshot", "sina_source"] = Field(
        default="snapshot",
        description="snapshot=标准字段，默认仅价格；sina_source=单股新浪原生文本，不接收 fields。",
    )


class StockFinancials(TaskArguments):
    asset: str
    dataset: (
        Literal[
            "summary",
            "income_statement",
            "balance_sheet",
            "profitability",
            "cash_flow",
            "ratios",
            "financial_highlights",
        ]
        | None
    ) = Field(default=None, description="兼容旧调用，新增调用使用 statement。")
    statement: (
        Literal[
            "summary",
            "income_statement",
            "balance_sheet",
            "profitability",
            "cash_flow_statement",
            "cash_flow_ratios",
            "ratios",
        ]
        | None
    ) = None
    periods: list[str] | int | None = Field(default=None, description="financial_highlights 禁传。")
    period: Literal["annual", "quarter"] = Field(
        default="annual", description="financial_highlights 禁传；美股默认 annual。"
    )
    page: int | None = Field(
        default=None, ge=1, le=9999, description="仅 financial_highlights 可传，默认 1。"
    )


class StockMarketSnapshot(TaskArguments):
    page: int = Field(default=1, ge=1, le=9999)


class StockLimitUpPool(TaskArguments):
    date: str = Field(description="交易日，格式 YYYY-MM-DD。")


class StockAssetPage(TaskArguments):
    asset: str
    page: int = Field(default=1, ge=1, le=9999)


class StockCompanyProfile(TaskArguments):
    asset: str
    dataset: Literal["profile", "operations"]


class StockEquityHolders(TaskArguments):
    asset: str
    dataset: Literal[
        "latest_count",
        "count_history",
        "latest_top10_summary",
        "latest_top10_details",
        "historical_top10_free_float",
    ]
    page: int | None = Field(default=None, ge=1, le=9999)


class StockActivityWindow(TaskArguments):
    asset: str
    start_date: str
    end_date: str


class StockDisclosure(TaskArguments):
    dataset: Literal["list", "body"]
    asset: str | None = None
    page: int | None = Field(default=None, ge=1, le=9999)
    article_id: str | None = Field(default=None, pattern=r"^[A-Z]{1,4}[0-9]{8,30}$")


class FundDetail(TaskArguments):
    code: str = Field(pattern=r"^[0-9]{6}$")
    dataset: Literal["nav", "profile", "distributions", "holdings"]
    start_date: str | None = None
    end_date: str | None = None
    year: int | None = Field(default=None, ge=1990)
    limit: int = Field(default=30, ge=1, le=100)


class IndexQuote(TaskArguments):
    index: str = Field(
        pattern=r"^(?:000[0-9]{3}\.SH|93[0-9]{4}\.SH|399[0-9]{3}\.SZ)$",
        description="当前沪深指数范围：000/93开头的.SH、399开头的.SZ；只取最新快照，不接受历史日期。",
    )


class IndexKline(TaskArguments):
    index: str = Field(
        pattern=r"^(?:000[0-9]{3}\.SH|93[0-9]{4}\.SH|399[0-9]{3}\.SZ)$",
        description="沪深指数代码：000/93开头的.SH或399开头的.SZ。",
    )
    start_date: str
    end_date: str
    frequency: Literal["daily"] = "daily"
    adjustment: Literal["none"] = "none"


class EconomicSeries(TaskArguments):
    series: Literal[
        "cn_cpi",
        "cn_gdp",
        "cn_pmi",
        "cn_m2",
        "us_dff",
        "us_dgs10",
        "us_cpi",
        "us_unrate",
        "us_sofr",
        "us_tga",
        "world_cpi",
    ] = Field(
        description=(
            "中国宏观（CPI当月同比NATIONAL_SAME/GDP累计同比SUM_SAME/制造业PMI MAKE_INDEX/"
            "M2同比BASIC_CURRENCY_SAME）、美国官方FRED（us_dff/us_dgs10/us_cpi/us_unrate）、"
            "纽约联储SOFR（us_sofr）、美国财政部TGA（us_tga）或世界银行全球CPI（world_cpi）；"
            "返回原生列及字段字典。"
        )
    )
    start_date: str
    end_date: str


class FinancialNews(TaskArguments):
    limit: int = Field(
        default=30,
        ge=1,
        le=100,
        description="返回最近电报条数（1–100）；当前财联社公开快讯不支持关键词或日期区间过滤。",
    )


class StockDocuments(TaskArguments):
    asset: str = Field(description="带 .SH 或 .SZ 后缀的沪深 A 股代码")
    start_date: str
    end_date: str
    offset: int = Field(default=0, ge=0)
    limit: int = Field(default=10, ge=1, le=50)


class StockNews(TaskArguments):
    asset: str = Field(description="带 .SH 或 .SZ 后缀的沪深 A 股代码")
    limit: int = Field(default=10, ge=1, le=50)


class EconomicCalendar(TaskArguments):
    start_date: str
    end_date: str


class SearchAssets(TaskArguments):
    query: str = Field(min_length=1, max_length=128)
    asset_type: Literal["stock"] = "stock"
    market: Literal["CN"] = "CN"


class TradingCalendar(TaskArguments):
    market: Literal["CN"] = "CN"
    start_date: str
    end_date: str


@dataclass(frozen=True)
class TaskContract:
    """A registered business tool; the catalog domain is derived from ``domains.py``."""

    name: str
    capability: str
    schema: type[TaskArguments]
    description: str
    legacy_domain: str

    @property
    def domain(self) -> str:
        return domain_of(self.name)

    def __iter__(self):
        # Preserve the historical 4-tuple values, including the legacy "shared"
        # catalog prefix, for the existing registration and unpacking callers.
        # ``for name, (domain, _, schema, description) in TASKS.items()``.
        yield self.legacy_domain
        yield self.capability
        yield self.schema
        yield self.description

    def __getitem__(self, index):
        return tuple(self)[index]

    def __len__(self):
        return 4


def _contract(name: str, capability: str, schema: type[TaskArguments], description: str):
    return TaskContract(
        name=name,
        capability=capability,
        schema=schema,
        description=description,
        legacy_domain=(
            "shared" if name in {"search_assets", "get_trading_calendar"} else domain_of(name)
        ),
    )


TASKS = {
    name: _contract(name, capability, schema, description)
    for name, capability, schema, description in (
        (
            "get_stock_kline",
            "market_bars",
            StockKline,
            "默认 history 取沪深不复权、港股腾讯 none／qfq／hfq 或美股新浪 none／qfq 日 K，必填起止日期。sina_recent 取新浪原生近端日线，复权口径未认证，仅此视图可传 count。tencent_qfq_recent 取腾讯原生近端前复权日线。两种近端视图走 external_data，禁传日期及 adjustment。",
        ),
        (
            "get_stock_quote",
            "market_snapshot",
            StockQuote,
            "默认 snapshot 取最多 20 只股票的标准行情，沪深与港美分开查询，港美支持价格、涨跌幅和供应商原始时间。sina_source 通过 external_data 取新浪原生报价文本，assets 仅一只，禁传 fields。",
        ),
        (
            "get_stock_financials",
            "financials",
            StockFinancials,
            "使用 statement 或兼容参数 dataset 获取沪深 A 股或美股财务数据。financial_highlights 通过 external_data 取东财沪深 A 股主要指标原生分页，接受 page，禁传 period 或 periods；其他财务数据集使用期间参数。",
        ),
        (
            "get_stock_market_snapshot",
            "external_data",
            StockMarketSnapshot,
            "分页获取新浪沪深 A 股全市场行情快照的原生字段。",
        ),
        (
            "get_stock_limit_up_pool",
            "external_data",
            StockLimitUpPool,
            "获取指定交易日的东财沪深 A 股涨停池。",
        ),
        (
            "get_stock_billboard",
            "external_data",
            StockAssetPage,
            "按证券分页获取东财个股龙虎榜的上榜日期、原因和交易金额。",
        ),
        (
            "get_stock_company_profile",
            "external_data",
            StockCompanyProfile,
            "获取东财 F10 公司概况或东财归纳的经营要点。",
        ),
        (
            "get_stock_equity_holders",
            "market_activity",
            StockEquityHolders,
            "获取股东户数、最新前十名股东或历史前十大流通股东。count_history 和 historical_top10_free_float 通过 external_data 查询并支持分页。",
        ),
        (
            "get_stock_fund_flow",
            "market_activity",
            StockActivityWindow,
            "获取沪深个股资金流；起止相差少于 60 天。",
        ),
        (
            "get_stock_margin_trading",
            "market_activity",
            StockActivityWindow,
            "获取沪深个股融资融券；起止相差少于 60 天。",
        ),
        (
            "get_industry_classification_snapshot",
            "external_data",
            TaskArguments,
            "读取采用新浪分类的沪深行业分组原生列表。",
        ),
        (
            "get_stock_disclosure",
            "external_data",
            StockDisclosure,
            "按沪深 A 股代码分页读取东财公告列表，或按列表中的公告编号读取正文首页 HTML。",
        ),
        (
            "get_fund_detail",
            "fund_data",
            FundDetail,
            "获取基金净值、档案、分红或已披露持仓。",
        ),
        (
            "get_index_quote",
            "index_data",
            IndexQuote,
            "获取单个沪深指数最新可得快照；不接受历史日期或区间 K 线。",
        ),
        (
            "get_index_kline",
            "market_bars",
            IndexKline,
            "获取单个沪深指数不复权历史日 K 线（经 akshare）；最新点位走 get_index_quote。",
        ),
        (
            "get_financial_news",
            "search_news",
            FinancialNews,
            "获取最近 1–100 条财经电报快讯快照，附原始链接与发布时间；不含关键词检索或完整历史。",
        ),
        (
            "get_economic_series",
            "factor_macro",
            EconomicSeries,
            "获取中国 CPI/GDP/PMI/M2，美国 FRED/NYFed SOFR/财政部 TGA 或世界银行全球 CPI 序列；必填起止日期。",
        ),
        (
            "search_announcements",
            "external_data",
            StockDocuments,
            "按沪深 A 股与北京时间发布日查询岗底斯公告列表，范围最多31天，含公告日与发布方。",
        ),
        (
            "search_research_reports",
            "external_data",
            StockDocuments,
            "按沪深 A 股与北京时间发布日查询岗底斯内资研报，范围最多31天，含机构及来源摘要。",
        ),
        (
            "get_stock_news",
            "external_data",
            StockNews,
            "按沪深 A 股代码读取 Golddata 当前关联资讯快照，可能包含提及该股票的行业或市场报道。",
        ),
        (
            "get_economic_calendar",
            "external_data",
            EconomicCalendar,
            "按来源当地日期筛选 Forex Factory 本周跨市场经济事件，最多31天，仅有本周来源，含预期值与前值。",
        ),
        (
            "search_assets",
            "search_assets",
            SearchAssets,
            "按名称或代码查A股身份；当前不支持基金或指数身份检索，不是条件选股。",
        ),
        (
            "get_trading_calendar",
            "trading_calendar",
            TradingCalendar,
            "查询权威已发布的开市与休市日期，未知日历不能推断。",
        ),
    )
}

validate_domains(tuple(TASKS))


def _schema_document(schema: type[TaskArguments]) -> dict:
    document = schema.model_json_schema()
    document.setdefault("properties", {})
    document["additionalProperties"] = False
    return document


def business_directory(
    tool_names: tuple[str, ...] | list[str] | None = None,
    registered_tools: dict | None = None,
) -> dict:
    """Return the seven-domain catalog with every registered tool and its metadata."""

    selected = tuple(TASKS) if tool_names is None else tuple(tool_names)
    unknown = sorted(set(selected) - set(TASKS))
    if unknown:
        log.error("business_directory_tool_unknown", tools=",".join(unknown))
        raise ValueError("unknown_business_tool")
    if len(set(selected)) != len(selected):
        raise ValueError("duplicate_business_tool")
    by_domain = {item.id: [] for item in DOMAINS}
    for name in selected:
        task = TASKS[name]
        registered = (registered_tools or {}).get(name)
        metadata = (
            {
                "name": registered.name,
                "capability": task.capability,
                "description": registered.description,
                "input_schema": registered.input_schema,
            }
            if registered is not None
            else {
                "name": name,
                "capability": task.capability,
                "description": task.description,
                "input_schema": _schema_document(task.schema),
            }
        )
        by_domain[domain_of(name)].append(metadata)
    return {
        "format": "rwb.business_directory.v1",
        "domains": [
            {
                "id": item.id,
                "name": item.name,
                "description": item.description,
                "status": item.status,
                "tools": by_domain[item.id],
            }
            for item in DOMAINS
        ],
    }


def domain_metadata(tool: str) -> dict:
    """Per-tool discovery metadata without changing the tool's input JSON Schema."""

    owner = domain(domain_of(tool))
    return {
        "rwb.business": {
            "domain": owner.id,
            "domain_name": owner.name,
            "domain_status": owner.status,
        }
    }


_STOCK_SAMPLE_ROUTES = {
    "market_page": ("ext_sina", "cn-stock-market-page", {"page"}, set()),
    "daily_sample": ("ext_sina", "cn-stock-daily-sample", {"asset", "count"}, {"asset"}),
    "tencent_daily": ("ext_tencent", "cn-stock-qfq-daily", {"asset"}, {"asset"}),
    "sina_quote": ("ext_sina", "cn-stock-quote", {"asset"}, {"asset"}),
    "limit_up": ("ext_eastmoney", "stock-limit-up-pool", {"date"}, {"date"}),
}
_STOCK_RESEARCH_DATASETS = {
    "financial_highlights": "stock-financial-highlights",
    "billboard": "stock-billboard",
    "free_float_holders": "stock-free-float-holders",
    "profile": "stock-company-profile",
    "operations": "stock-company-operations",
}


def _stock_external_query(name: str, selected: str, values: dict) -> BusinessQuery:
    params: dict[str, str | int]

    def params_match(allowed: set[str], required: set[str]) -> None:
        if values.keys() - allowed or required - values.keys():
            raise ValueError("stock_tool_parameter_mismatch")

    def stock_code() -> tuple[str, str]:
        asset = values["asset"]
        stock_identity(asset)
        code, exchange = asset.split(".")
        return code, exchange

    if selected == "industry_classification":
        source, dataset, params = "ext_sina", "cn-stock-industry-raw", {}
    else:
        if selected in _STOCK_SAMPLE_ROUTES:
            source, dataset, allowed, required = _STOCK_SAMPLE_ROUTES[selected]
            params_match(allowed, required)
            if selected == "market_page":
                params = {"page": values.get("page", 1)}
            elif selected == "limit_up":
                day = values["date"]
                if date.fromisoformat(day).isoformat() != day:
                    raise ValueError("invalid_date_range")
                params = {"date": day.replace("-", "")}
            else:
                code, exchange = stock_code()
                symbol = exchange.lower() + code
                params = {"symbol": symbol}
                if selected == "daily_sample":
                    params["count"] = values.get("count", 20)
        elif selected in _STOCK_RESEARCH_DATASETS:
            source, dataset = "ext_eastmoney", _STOCK_RESEARCH_DATASETS[selected]
            code, exchange = stock_code()
            if selected in {"profile", "operations"}:
                params_match({"asset"}, {"asset"})
                params = {"symbol": exchange + code}
            else:
                params = {"code": code, "page": values.get("page", 1)}
        elif selected == "list":
            params_match({"asset", "page"}, {"asset"})
            code, _ = stock_code()
            source, dataset = "ext_eastmoney", "stock-announcement-list"
            params = {"code": code, "page": values.get("page", 1)}
        else:
            params_match({"article_id"}, {"article_id"})
            source, dataset = "ext_eastmoney", "stock-announcement-body"
            params = {"article_id": values["article_id"]}

    log.info("mcp_business_query_validated", tool=name, capability="external_data", source=source)
    return BusinessQuery(
        capability="external_data",
        source=source,
        allow_fallback=False,
        parameters={"dataset": dataset, "arguments_json": json.dumps({"params": params})},
    )


def business_query(name: str, arguments: dict) -> tuple[str, BusinessQuery]:
    task = TASKS.get(name)
    if task is None:
        raise ValueError("unknown_business_tool")
    _, capability, schema, _ = task
    values = schema.model_validate(arguments).model_dump(exclude_none=True)
    request_id = values.pop("request_id")
    if name == "get_stock_market_snapshot":
        return request_id, _stock_external_query(name, "market_page", values)
    if name == "get_stock_limit_up_pool":
        return request_id, _stock_external_query(name, "limit_up", values)
    if name == "get_stock_billboard":
        return request_id, _stock_external_query(name, "billboard", values)
    if name == "get_stock_company_profile":
        return request_id, _stock_external_query(name, values.pop("dataset"), values)
    if name == "get_industry_classification_snapshot":
        return request_id, _stock_external_query(name, "industry_classification", values)
    if name == "get_stock_equity_holders":
        selected = values.pop("dataset")
        if selected == "historical_top10_free_float":
            return request_id, _stock_external_query(name, "free_float_holders", values)
        values["dataset"] = {
            "latest_count": "holder_count",
            "count_history": "holder_count_history",
            "latest_top10_summary": "holder_data",
            "latest_top10_details": "holder_details",
        }[selected]
    if name in {"get_stock_fund_flow", "get_stock_margin_trading"}:
        values = {
            "asset": values.pop("asset"),
            "dataset": name.removeprefix("get_stock_"),
            **values,
        }
    if name == "get_stock_disclosure":
        return request_id, _stock_external_query(name, values.pop("dataset"), values)
    if name == "get_index_kline":
        for key in ("start_date", "end_date"):
            if date.fromisoformat(values[key]).isoformat() != values[key]:
                raise ValueError("invalid_date_range")
        if values["start_date"] > values["end_date"]:
            raise ValueError("invalid_date_range")
        query = BusinessQuery(
            capability="market_bars",
            source="auto",
            parameters={
                "asset": values["index"],
                "asset_type": "index",
                "start_date": values["start_date"],
                "end_date": values["end_date"],
                "frequency": "daily",
                "adjustment": "none",
            },
        )
        log.info("mcp_business_query_validated", tool=name, capability=query.capability)
        return request_id, query
    if capability == "market_bars":
        view = values.pop("view")
        if view != "history":
            if "adjustment" in arguments or {"start_date", "end_date"} & values.keys():
                raise ValueError("stock_tool_parameter_mismatch")
            values.pop("frequency")
            values.pop("adjustment")
            selected = "daily_sample" if view == "sina_recent" else "tencent_daily"
            return request_id, _stock_external_query(name, selected, values)
        if "count" in values or not {"start_date", "end_date"} <= values.keys():
            raise ValueError("stock_tool_parameter_mismatch")
        if values["asset"].endswith(".HK"):
            symbol = quote_symbol(values["asset"])
            start, end = values["start_date"], values["end_date"]
            validate_daily_window(start, end, HK_DAILY["max_calendar_days"])
            query = BusinessQuery(
                capability="external_data",
                source=HK_DAILY["source"],
                allow_fallback=False,
                parameters={
                    "dataset": HK_DAILY["adjustments"][values["adjustment"]]["dataset"],
                    "arguments_json": json.dumps(
                        {"params": {"symbol": symbol, "start_date": start, "end_date": end}}
                    ),
                },
                purpose="research",
                quality="strict",
            )
            log.info("mcp_business_query_validated", tool=name, source=query.source)
            return request_id, query
        us_ticker = us_stock_symbol(values["asset"])
        if us_ticker is not None:
            route = SINA_US_DAILY["adjustments"].get(values["adjustment"])
            if route is None:
                raise ValueError("invalid_adjustment")
            start, end = values["start_date"], values["end_date"]
            validate_daily_window(start, end)
            query = BusinessQuery(
                capability="external_data",
                source=SINA_US_DAILY["source"],
                allow_fallback=False,
                parameters={
                    "dataset": route["dataset"],
                    "arguments_json": json.dumps(
                        {
                            "params": {"symbol": us_ticker},
                            "query": {"start_date": start, "end_date": end},
                        }
                    ),
                },
                purpose="research",
                quality="strict",
            )
            log.info("mcp_business_query_validated", tool=name, source=query.source)
            return request_id, query
        if values["adjustment"] != "none":
            raise ValueError("invalid_adjustment")
        return request_id, stock_kline_query(
            values["asset"], values["start_date"], values["end_date"]
        )
    if capability == "market_snapshot":
        if values["view"] == "sina_source":
            if len(values["assets"]) != 1 or "fields" in arguments:
                raise ValueError("stock_tool_parameter_mismatch")
            return request_id, _stock_external_query(
                name, "sina_quote", {"asset": values["assets"][0]}
            )
        assets = values["assets"]
        if any(asset.rpartition(".")[2] in OVERSEAS_QUOTE["markets"] for asset in assets):
            try:
                symbols = [quote_symbol(asset) for asset in assets]
                fields = values["fields"]
                if len(set(symbols)) != len(symbols):
                    raise ValueError("invalid_asset")
                if (
                    not fields
                    or len(set(fields)) != len(fields)
                    or any(field not in OVERSEAS_QUOTE["fields"] for field in fields)
                ):
                    raise ValueError("invalid_quote_field")
            except ValueError as exc:
                log.warning("mcp_stock_quote_rejected", reason=str(exc))
                raise
            log.info("mcp_business_query_validated", tool=name, source=OVERSEAS_QUOTE["source"])
            return request_id, BusinessQuery(
                capability="external_data",
                source=OVERSEAS_QUOTE["source"],
                allow_fallback=False,
                parameters={
                    "dataset": OVERSEAS_QUOTE["dataset"],
                    "arguments_json": json.dumps(
                        {
                            "params": {"symbols": ",".join(symbols)},
                            "query": {"fields": ",".join(fields)},
                        }
                    ),
                },
            )
        return request_id, stock_quote_query(assets, values.get("fields"))
    for key in ("start_date", "end_date", "date"):
        if key in values and date.fromisoformat(values[key]).isoformat() != values[key]:
            raise ValueError("invalid_date_range")
    start, end = values.get("start_date"), values.get("end_date")
    if start and end and start > end:
        raise ValueError("invalid_date_range")
    if name in {
        "search_announcements",
        "search_research_reports",
        "get_stock_news",
        "get_economic_calendar",
    }:
        if start and end and (date.fromisoformat(end) - date.fromisoformat(start)).days >= 31:
            raise ValueError("workload_too_large")
        if "asset" in values:
            stock_identity(values["asset"])
        limit = values.get("limit", 500)
        if name == "get_stock_news":
            source, dataset = "ext_golddata", "stock-news"
            arguments_obj = {"params": {"code": values["asset"].split(".")[0]}}
        elif name == "get_economic_calendar":
            source, dataset = "ext_forexfactory", "economic-calendar"
            arguments_obj = {"query": {"start_date": start, "end_date": end}}
        else:
            source, dataset = "ext_finance_mcp", "gangtise_documents"
            arguments_obj = {
                "operation": (
                    "查询A股公告列表" if name == "search_announcements" else "查询内资研报列表"
                ),
                "arguments": {
                    "securityList": [values["asset"]],
                    "startTime": f"{start} 00:00:00",
                    "endTime": f"{end} 23:59:59",
                    "from": values["offset"],
                    "size": limit,
                },
            }
        log.info("mcp_business_query_validated", tool=name, capability=capability, source=source)
        return request_id, BusinessQuery(
            capability=capability,
            source=source,
            allow_fallback=False,
            parameters={
                "dataset": dataset,
                "arguments_json": json.dumps(arguments_obj),
                "limit": limit,
            },
        )
    if capability == "financials":
        if values.get("dataset") == "financial_highlights":
            if "statement" in values:
                raise ValueError("financial_statement_conflict")
            if "period" in arguments or "periods" in values:
                raise ValueError("stock_tool_parameter_mismatch")
            values.pop("period")
            return request_id, _stock_external_query(name, values.pop("dataset"), values)
        if "page" in values:
            raise ValueError("stock_tool_parameter_mismatch")
        us_ticker = us_stock_symbol(values["asset"])
        legacy = values.pop("dataset", None)
        statement = values.pop("statement", None)
        cash_flow = "cash_flow_statement" if us_ticker is not None else "cash_flow_ratios"
        if legacy == "cash_flow":
            legacy = cash_flow
        if legacy is not None and statement is not None and legacy != statement:
            raise ValueError("financial_statement_conflict")
        statement = statement or legacy
        if statement is None:
            raise ValueError("financial_statement_required")
        if us_ticker is not None:
            financial_route = FINANCIALS["US"]
            openbb_dataset = financial_route["statements"].get(statement)
            if openbb_dataset is None:
                raise ValueError("unsupported_us_financial_dataset")
            periods = values.get("periods")
            limit = 4 if periods is None else periods
            if type(limit) is not int or not 1 <= limit <= 20:
                raise ValueError("financial_period_limit")
            period = values.get("period", "annual")
            query = BusinessQuery(
                capability="external_data",
                source=financial_route["source"],
                allow_fallback=False,
                parameters={
                    "dataset": openbb_dataset,
                    "arguments_json": json.dumps(
                        {
                            "params": {
                                "symbol": us_ticker,
                                "provider": financial_route["provider"],
                                "period": period,
                                "limit": limit,
                            }
                        }
                    ),
                },
                purpose="research",
                quality="strict",
            )
            log.info(
                "mcp_business_query_validated",
                tool=name,
                capability=query.capability,
                source=query.source,
            )
            return request_id, query
        stock_identity(values["asset"])
        values.pop("period", None)
        if statement not in FINANCIALS["CN"]:
            raise ValueError("unsupported_cn_financial_dataset")
        dataset = "cash_flow" if statement == "cash_flow_ratios" else statement
        if dataset != "summary":
            values["statements"] = [dataset]
        periods = values.get("periods")
        if dataset in {"profitability", "cash_flow"} and (
            not isinstance(periods, list) or len(periods) != 1
        ):
            raise ValueError("financial_period_required")
        if dataset == "income_statement" and (
            (type(periods) is int and not 1 <= periods <= 8)
            or (isinstance(periods, list) and len(periods) > 8)
        ):
            raise ValueError("financial_period_limit")
    elif capability in {"market_bars", "market_activity"}:
        stock_identity(values["asset"])
    if capability == "index_data":
        values["dataset"] = "quotes"
    if capability == "factor_macro":
        series_key = values["series"]
        if series_key in US_FRED_MACRO_SERIES:
            query = public_data_query(
                "ext_fred",
                US_FRED_MACRO_SERIES[series_key],
                values["start_date"],
                values["end_date"],
            )
            log.info(
                "mcp_business_query_validated",
                tool=name,
                capability=query.capability,
                source=query.source,
            )
            return request_id, query
        if series_key in OFFICIAL_EXTERNAL_MACRO_SERIES:
            start_day = date.fromisoformat(values["start_date"])
            end_day = date.fromisoformat(values["end_date"])
            if series_key in {"us_sofr", "us_tga"} and (end_day - start_day).days > 366:
                raise ValueError("workload_too_large")
            if series_key == "us_sofr":
                ext_source, dataset, arguments_obj = (
                    "ext_nyfed",
                    "rates",
                    {"params": {"start": values["start_date"], "end": values["end_date"]}},
                )
            elif series_key == "us_tga":
                ext_source, dataset, arguments_obj = (
                    "ext_treasury",
                    "cash",
                    {
                        "query": {
                            "filter": (
                                f"record_date:gte:{values['start_date']},"
                                f"record_date:lte:{values['end_date']}"
                            ),
                            "page[size]": 100,
                        }
                    },
                )
            else:
                ext_source, dataset, arguments_obj = (
                    "ext_worldbank",
                    "inflation",
                    {
                        "query": {
                            "date": f"{start_day.year}:{end_day.year}",
                            "per_page": 100,
                        }
                    },
                )
            query = BusinessQuery(
                capability="external_data",
                source=ext_source,
                allow_fallback=False,
                parameters={
                    "dataset": dataset,
                    "arguments_json": json.dumps(arguments_obj),
                },
                purpose="research",
                quality="strict",
            )
            log.info(
                "mcp_business_query_validated",
                tool=name,
                capability=query.capability,
                source=query.source,
            )
            return request_id, query
        values["series"] = CN_MACRO_SERIES[series_key]
    source = "auto"
    if capability == "market_activity":
        page = values.pop("page", None)
        if values["dataset"] == "holder_count_history":
            stock_identity(values["asset"])
            if start or end:
                raise ValueError("holder_history_page_only")
            query = BusinessQuery(
                capability="external_data",
                source="ext_eastmoney",
                allow_fallback=False,
                parameters={
                    "dataset": "stock-holder-count-history",
                    "arguments_json": json.dumps(
                        {"params": {"code": values["asset"].split(".")[0], "page": page or 1}}
                    ),
                },
            )
            log.info("mcp_business_query_validated", tool=name, capability=query.capability)
            return request_id, query
        if page is not None:
            raise ValueError("activity_page_unsupported")
        if values["dataset"] in {"fund_flow", "margin_trading"}:
            if not start or not end:
                raise ValueError("activity_window_required")
            if (date.fromisoformat(end) - date.fromisoformat(start)).days >= 60:
                raise ValueError("workload_too_large")
        elif start or end:
            raise ValueError("holder_history_not_supported")
        if values["dataset"] == "holder_count":
            values["dataset"], source = "holder_data", "wind"
        elif values["dataset"] in {"holder_data", "holder_details"}:
            source = "tinysoft"
    log.info("mcp_business_query_validated", tool=name, capability=capability)
    return request_id, BusinessQuery(
        capability=capability,
        source=source,
        parameters=values,
    )
