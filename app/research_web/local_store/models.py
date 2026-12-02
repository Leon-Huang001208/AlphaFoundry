"""Core data contracts, validation, canonical hashing, and storage footprint estimation."""

from __future__ import annotations

import base64
import hashlib
import json
import math
import re
import zlib
from dataclasses import asdict, dataclass, field
from datetime import UTC, date, datetime
from typing import Any
from zoneinfo import ZoneInfo

_SHANGHAI_TZ = ZoneInfo("Asia/Shanghai")
_HASH_RE = re.compile(r"^[a-f0-9]{64}$")
_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
_CYCLE_RE = re.compile(r"^[A-Za-z0-9_-]+$")

VALID_CATEGORIES = frozenset(
    {
        "market_quotes_indices",
        "financials_fundamentals",
        "macro_edb",
        "news_text_kb",
    }
)

VALID_CADENCES = frozenset(
    {
        "minute",
        "daily",
        "weekly",
        "monthly",
        "quarterly",
        "on_demand",
    }
)

VALID_ADJUSTMENTS = frozenset({"none", "qfq", "hfq", "na"})

VALID_BASES = frozenset(
    {
        "first_observed",
        "official_release",
        "official_archived_release",
        "vendor_native",
        "derived_reference",
    }
)

VALID_RUN_STATUSES = frozenset({"running", "succeeded", "partial", "failed", "aborted"})

VALID_DATASET_STATUSES = frozenset(
    {
        "succeeded",
        "unchanged",
        "partial",
        "degraded_unavailable",
        "skipped_unconfigured",
        "skipped_disabled",
        "rate_limited",
        "aborted_workdisk",
    }
)

VALID_TABLE_NAMES = frozenset(
    {
        "bars_daily",
        "adjustment_factors",
        "bars_minute",
        "market_snapshots",
        "trading_calendar",
        "financial_records",
        "fund_records",
        "macro_series",
        "text_items",
    }
)

TABLE_TO_CATEGORY: dict[str, str] = {
    "bars_daily": "market_quotes_indices",
    "adjustment_factors": "market_quotes_indices",
    "bars_minute": "market_quotes_indices",
    "market_snapshots": "market_quotes_indices",
    "trading_calendar": "market_quotes_indices",
    "financial_records": "financials_fundamentals",
    "fund_records": "financials_fundamentals",
    "macro_series": "macro_edb",
    "text_items": "news_text_kb",
}

BEA_ARCHIVE_SERIES = "us_real_gdp_qoq_saar"
BEA_ARCHIVE_START_UTC = datetime(2024, 7, 25, 12, 30, tzinfo=UTC)
BEA_ARCHIVE_END_EXCLUSIVE_UTC = datetime(2024, 9, 26, 4, 0, tzinfo=UTC)


class LocalStoreError(RuntimeError):
    """Structured fail-closed error for WorkDisk and LocalDataStore operations."""

    def __init__(
        self,
        code: str,
        message: str | None = None,
        *,
        status_code: int | None = None,
        details: dict[str, Any] | None = None,
    ) -> None:
        self.code = code
        self.message = message or code
        if status_code is None:
            status_code = 503 if code == "aborted_workdisk" else 422
        self.status_code = status_code
        self.details = dict(details or {})
        super().__init__(f"{self.code}: {self.message}")

    def to_dict(self) -> dict[str, Any]:
        payload: dict[str, Any] = {
            "code": self.code,
            "message": self.message,
            "status_code": self.status_code,
        }
        if self.details:
            payload["details"] = self.details
        return payload


def _json_safe(value: Any) -> Any:
    if isinstance(value, bytes):
        return {"__bytes_b64__": base64.b64encode(value).decode("ascii")}
    if isinstance(value, datetime):
        return normalize_utc_iso(value)
    if isinstance(value, date):
        return value.isoformat()
    if isinstance(value, float) and not math.isfinite(value):
        raise LocalStoreError("invalid_record", "non_finite_float_not_allowed")
    if isinstance(value, dict):
        return {str(k): _json_safe(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [_json_safe(v) for v in value]
    return value


def canonical_json_bytes(value: Any) -> bytes:
    """Serialize any JSON-compatible value canonically, rejecting NaN/Inf."""
    try:
        safe = _json_safe(value)
        return json.dumps(
            safe,
            sort_keys=True,
            separators=(",", ":"),
            ensure_ascii=False,
            allow_nan=False,
        ).encode("utf-8")
    except LocalStoreError:
        raise
    except (TypeError, ValueError, UnicodeError, RecursionError) as exc:
        raise LocalStoreError("invalid_record", f"invalid_json_value: {exc}") from exc


def canonical_json(value: Any) -> str:
    """Canonical UTF-8 JSON string with sorted keys and finite numbers only."""
    return canonical_json_bytes(value).decode("utf-8")


def sha256_hex(data: bytes) -> str:
    """Return lowercase 64-char SHA-256 hex digest."""
    if not isinstance(data, (bytes, bytearray)):
        raise LocalStoreError("invalid_record", "sha256_requires_bytes")
    return hashlib.sha256(bytes(data)).hexdigest()


def parse_utc_datetime(value: datetime | str | None) -> datetime | None:
    """Parse an aware datetime or ISO-8601 string and convert to UTC."""
    if value is None:
        return None
    if isinstance(value, datetime):
        dt = value
    elif isinstance(value, str):
        text = value.strip()
        if not text:
            return None
        if text.endswith("Z"):
            text = f"{text[:-1]}+00:00"
        try:
            dt = datetime.fromisoformat(text)
        except ValueError as exc:
            raise LocalStoreError("invalid_record", f"invalid_iso_datetime: {value}") from exc
    else:
        raise LocalStoreError("invalid_record", "datetime_or_iso_string_required")
    if dt.tzinfo is None or dt.utcoffset() is None:
        raise LocalStoreError("invalid_record", f"timezone_required: {value}")
    return dt.astimezone(UTC)


def normalize_utc_iso(value: datetime | str | None) -> str | None:
    """Normalize an aware datetime or ISO-8601 timestamp to canonical UTC ISO string."""
    dt = parse_utc_datetime(value)
    return dt.isoformat() if dt is not None else None


def normalize_date_str(value: date | datetime | str | None, *, field_name: str = "date") -> str:
    """Validate and normalize a calendar date into YYYY-MM-DD."""
    if isinstance(value, datetime):
        raise LocalStoreError("invalid_record", f"{field_name}_must_be_date_not_datetime")
    if isinstance(value, date):
        return value.isoformat()
    if isinstance(value, str):
        text = value.strip()
        if _DATE_RE.fullmatch(text):
            try:
                return date.fromisoformat(text).isoformat()
            except ValueError as exc:
                raise LocalStoreError("invalid_record", f"invalid_{field_name}: {value}") from exc
    raise LocalStoreError("invalid_record", f"invalid_{field_name}: {value!r}")


def _validate_non_empty_id(value: str, field_name: str) -> str:
    if not isinstance(value, str):
        raise LocalStoreError("invalid_record", f"{field_name}_must_be_str")
    cleaned = value.strip()
    if not cleaned or any(ord(ch) < 32 for ch in cleaned):
        raise LocalStoreError("invalid_record", f"invalid_{field_name}")
    return cleaned


def _validate_sha256(value: str, field_name: str) -> str:
    if not isinstance(value, str) or not _HASH_RE.fullmatch(value.strip().lower()):
        raise LocalStoreError("invalid_record", f"invalid_{field_name}")
    return value.strip().lower()


def _normalize_json_column(value: Any, *, default: str = "{}") -> str:
    if value is None:
        return default
    if isinstance(value, str):
        stripped = value.strip()
        if not stripped:
            return default
        try:
            parsed = json.loads(stripped)
        except ValueError as exc:
            raise LocalStoreError("invalid_record", f"invalid_json_column: {exc}") from exc
        return canonical_json(parsed)
    return canonical_json(value)


def _normalize_finite_float(value: Any, field_name: str) -> float | None:
    if value is None:
        return None
    if isinstance(value, bool):
        raise LocalStoreError("invalid_record", f"{field_name}_cannot_be_bool")
    try:
        num = float(value)
    except (TypeError, ValueError) as exc:
        raise LocalStoreError("invalid_record", f"invalid_float_{field_name}: {value!r}") from exc
    if not math.isfinite(num):
        raise LocalStoreError("invalid_record", f"non_finite_{field_name}")
    return num


def compute_record_hash(
    *,
    table_name: str,
    dataset_id: str,
    source: str,
    upstream_id: str,
    units_json: str,
    basis: str,
    available_at: str | None,
    historical_pit_verified: int,
    fields: dict[str, Any],
) -> str:
    """Compute a deterministic content hash independent of volatile ingestion timestamps."""
    normalized_fields: dict[str, Any] = {}
    for key, val in sorted(fields.items()):
        if key == "body_zlib" and isinstance(val, (bytes, bytearray)):
            normalized_fields["body_zlib_sha256"] = sha256_hex(bytes(val))
        else:
            normalized_fields[key] = val
    payload = {
        "table_name": table_name,
        "dataset_id": dataset_id,
        "source": source,
        "upstream_id": upstream_id,
        "units_json": units_json,
        "basis": basis,
        "available_at": available_at,
        "historical_pit_verified": historical_pit_verified,
        "fields": normalized_fields,
    }
    return sha256_hex(canonical_json_bytes(payload))


@dataclass(frozen=True)
class WorkDiskStatus:
    """Verified status snapshot of the WorkDisk (or test) local store root."""

    root: str
    exists: bool
    is_mount: bool
    is_workdisk_required: bool
    volume_uuid: str | None
    filesystem_type: str | None
    mount_point: str | None
    total_bytes: int
    free_bytes: int
    verified: bool
    from_cache: bool = False
    manifest_store_id: str | None = None
    message: str = ""

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass(frozen=True)
class DatasetSyncSpec:
    """Catalog definition for a dataset stored in LocalDataStore."""

    dataset_id: str
    category: str
    cadence: str
    default_source: str
    adjustment: str
    frequency: str
    units_json: str
    basis: str
    partition_strategy: str
    table_name: str
    description: str = ""
    bounded_symbols: tuple[str, ...] = ()
    enabled_by_default: bool = True

    def __post_init__(self) -> None:
        object.__setattr__(
            self, "dataset_id", _validate_non_empty_id(self.dataset_id, "dataset_id")
        )
        if self.category not in VALID_CATEGORIES:
            raise LocalStoreError("invalid_record", f"invalid_category: {self.category}")
        if self.cadence not in VALID_CADENCES:
            raise LocalStoreError("invalid_record", f"invalid_cadence: {self.cadence}")
        object.__setattr__(
            self,
            "default_source",
            _validate_non_empty_id(self.default_source, "default_source"),
        )
        if self.adjustment not in VALID_ADJUSTMENTS:
            raise LocalStoreError("invalid_record", f"invalid_adjustment: {self.adjustment}")
        object.__setattr__(self, "frequency", _validate_non_empty_id(self.frequency, "frequency"))
        object.__setattr__(self, "units_json", _normalize_json_column(self.units_json))
        if self.basis not in VALID_BASES:
            raise LocalStoreError("invalid_record", f"invalid_basis: {self.basis}")
        object.__setattr__(
            self,
            "partition_strategy",
            _validate_non_empty_id(self.partition_strategy, "partition_strategy"),
        )
        if self.table_name not in VALID_TABLE_NAMES:
            raise LocalStoreError("invalid_record", f"invalid_table_name: {self.table_name}")
        if TABLE_TO_CATEGORY[self.table_name] != self.category:
            raise LocalStoreError(
                "invalid_record",
                f"table_category_mismatch: {self.table_name} vs {self.category}",
            )
        object.__setattr__(self, "bounded_symbols", tuple(self.bounded_symbols))

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass(frozen=True)
class LocalRecord:
    """Validated record across any of the 9 WorkDisk partition tables."""

    dataset_id: str
    table_name: str
    source: str
    upstream_id: str
    raw_hash: str
    ingested_at: datetime | str
    units_json: str | dict[str, Any] = "{}"
    basis: str = "first_observed"
    available_at: datetime | str | None = None
    historical_pit_verified: int | bool = 0
    fields: dict[str, Any] = field(default_factory=dict)
    record_hash: str = ""

    def __post_init__(self) -> None:
        dataset_id = _validate_non_empty_id(self.dataset_id, "dataset_id")
        if self.table_name not in VALID_TABLE_NAMES:
            raise LocalStoreError("invalid_record", f"unsupported_table: {self.table_name}")
        source = _validate_non_empty_id(self.source, "source")
        upstream_id = _validate_non_empty_id(self.upstream_id, "upstream_id")
        raw_hash = _validate_sha256(self.raw_hash, "raw_hash")
        units_json = _normalize_json_column(self.units_json)
        if self.basis not in VALID_BASES:
            raise LocalStoreError("invalid_record", f"invalid_basis: {self.basis}")
        ingested_iso = normalize_utc_iso(self.ingested_at)
        if ingested_iso is None:
            raise LocalStoreError("invalid_record", "ingested_at_required")
        # Never coerce missing available_at from ingested_at.
        available_iso = normalize_utc_iso(self.available_at)
        if isinstance(self.historical_pit_verified, bool) or self.historical_pit_verified in (0, 1):
            pit_verified = int(self.historical_pit_verified)
        else:
            raise LocalStoreError("invalid_record", "historical_pit_verified_must_be_0_or_1")
        if not isinstance(self.fields, dict):
            raise LocalStoreError("invalid_record", "fields_must_be_dict")

        normalized_fields = _normalize_table_fields(self.table_name, dict(self.fields))
        if self.record_hash:
            rec_hash = _validate_sha256(self.record_hash, "record_hash")
        else:
            rec_hash = compute_record_hash(
                table_name=self.table_name,
                dataset_id=dataset_id,
                source=source,
                upstream_id=upstream_id,
                units_json=units_json,
                basis=self.basis,
                available_at=available_iso,
                historical_pit_verified=pit_verified,
                fields=normalized_fields,
            )

        object.__setattr__(self, "dataset_id", dataset_id)
        object.__setattr__(self, "source", source)
        object.__setattr__(self, "upstream_id", upstream_id)
        object.__setattr__(self, "raw_hash", raw_hash)
        object.__setattr__(self, "units_json", units_json)
        object.__setattr__(self, "ingested_at", ingested_iso)
        object.__setattr__(self, "available_at", available_iso)
        object.__setattr__(self, "historical_pit_verified", pit_verified)
        object.__setattr__(self, "fields", normalized_fields)
        object.__setattr__(self, "record_hash", rec_hash)

    @property
    def business_date(self) -> str:
        """Primary business date (YYYY-MM-DD) for watermark & partitioning."""
        if self.table_name in (
            "bars_daily",
            "adjustment_factors",
            "bars_minute",
            "trading_calendar",
        ):
            return str(self.fields["trade_date"])
        return str(self.fields["business_date"])

    @property
    def business_year(self) -> int:
        return int(self.business_date[:4])

    @property
    def business_year_month(self) -> str:
        return self.business_date[:7].replace("-", "_")

    def primary_key_tuple(self) -> tuple[str, ...]:
        f = self.fields
        if self.table_name == "bars_daily":
            return (self.dataset_id, f["symbol"], f["trade_date"], f["adjustment"], self.source)
        if self.table_name == "adjustment_factors":
            return (f["symbol"], f["trade_date"], f["factor_contract"], self.source)
        if self.table_name == "bars_minute":
            return (
                self.dataset_id,
                f["symbol"],
                f["bar_ts"],
                f["cycle"],
                f["adjustment"],
                self.source,
            )
        if self.table_name == "market_snapshots":
            return (
                self.dataset_id,
                f["snapshot_key"],
                f["business_date"],
                f["item_key"],
                self.source,
            )
        if self.table_name == "trading_calendar":
            return (f["market"], f["trade_date"], self.source)
        if self.table_name == "financial_records":
            return (
                self.dataset_id,
                f["symbol"],
                f["report_period"],
                f["statement"],
                f["metric"],
                self.source,
            )
        if self.table_name == "fund_records":
            return (
                self.dataset_id,
                f["fund_code"],
                f["record_type"],
                f["business_date"],
                f["item_key"],
                self.source,
            )
        if self.table_name == "macro_series":
            return (
                self.dataset_id,
                f["series_key"],
                f["reference_period"],
                f["release_version"],
                self.source,
            )
        if self.table_name == "text_items":
            return (self.dataset_id, f["item_id"], self.source)
        raise LocalStoreError("invalid_record", f"unsupported_table: {self.table_name}")

    def to_dict(self) -> dict[str, Any]:
        fields_copy = dict(self.fields)
        if "body_zlib" in fields_copy and isinstance(fields_copy["body_zlib"], bytes):
            raw_bytes = zlib.decompress(fields_copy["body_zlib"])
            fields_copy["body_text"] = raw_bytes.decode("utf-8", errors="replace")
            del fields_copy["body_zlib"]
        return {
            "dataset_id": self.dataset_id,
            "table_name": self.table_name,
            "source": self.source,
            "upstream_id": self.upstream_id,
            "units_json": self.units_json,
            "basis": self.basis,
            "available_at": self.available_at,
            "ingested_at": self.ingested_at,
            "raw_hash": self.raw_hash,
            "record_hash": self.record_hash,
            "historical_pit_verified": self.historical_pit_verified,
            "fields": fields_copy,
        }


def _normalize_table_fields(table_name: str, raw: dict[str, Any]) -> dict[str, Any]:
    if table_name == "bars_daily":
        symbol = _validate_non_empty_id(raw.get("symbol", ""), "symbol")
        trade_date = normalize_date_str(raw.get("trade_date"), field_name="trade_date")
        adjustment = str(raw.get("adjustment", "none")).strip()
        if adjustment not in VALID_ADJUSTMENTS:
            raise LocalStoreError("invalid_record", f"invalid_adjustment: {adjustment}")
        asset_type = _validate_non_empty_id(raw.get("asset_type", "stock"), "asset_type")
        return {
            "symbol": symbol,
            "trade_date": trade_date,
            "adjustment": adjustment,
            "asset_type": asset_type,
            "open": _normalize_finite_float(raw.get("open"), "open"),
            "high": _normalize_finite_float(raw.get("high"), "high"),
            "low": _normalize_finite_float(raw.get("low"), "low"),
            "close": _normalize_finite_float(raw.get("close"), "close"),
            "volume": _normalize_finite_float(raw.get("volume"), "volume"),
            "amount": _normalize_finite_float(raw.get("amount"), "amount"),
            "turnover_rate_pct": _normalize_finite_float(
                raw.get("turnover_rate_pct"), "turnover_rate_pct"
            ),
            "extra_json": _normalize_json_column(raw.get("extra_json"), default="{}"),
        }

    if table_name == "adjustment_factors":
        symbol = _validate_non_empty_id(raw.get("symbol", ""), "symbol")
        trade_date = normalize_date_str(raw.get("trade_date"), field_name="trade_date")
        factor_contract = _validate_non_empty_id(raw.get("factor_contract", ""), "factor_contract")
        factor = _normalize_finite_float(raw.get("factor"), "factor")
        if factor is None:
            raise LocalStoreError("invalid_record", "factor_required")
        listing_raw = raw.get("listing_date")
        listing_date = (
            normalize_date_str(listing_raw, field_name="listing_date")
            if listing_raw is not None and str(listing_raw).strip()
            else None
        )
        definition_sha256 = _validate_sha256(raw.get("definition_sha256", ""), "definition_sha256")
        return {
            "symbol": symbol,
            "trade_date": trade_date,
            "factor_contract": factor_contract,
            "listing_date": listing_date,
            "factor": factor,
            "definition_sha256": definition_sha256,
            "extra_json": _normalize_json_column(raw.get("extra_json"), default="{}"),
        }

    if table_name == "bars_minute":
        symbol = _validate_non_empty_id(raw.get("symbol", ""), "symbol")
        bar_ts = normalize_utc_iso(raw.get("bar_ts"))
        if bar_ts is None:
            raise LocalStoreError("invalid_record", "bar_ts_required")
        cycle = _validate_non_empty_id(raw.get("cycle", ""), "cycle")
        if not _CYCLE_RE.fullmatch(cycle):
            raise LocalStoreError("invalid_record", f"invalid_cycle: {cycle}")
        adjustment = str(raw.get("adjustment", "none")).strip()
        if adjustment not in VALID_ADJUSTMENTS:
            raise LocalStoreError("invalid_record", f"invalid_adjustment: {adjustment}")
        trade_date_raw = raw.get("trade_date")
        if trade_date_raw is None:
            dt = parse_utc_datetime(bar_ts)
            assert dt is not None
            trade_date = dt.astimezone(_SHANGHAI_TZ).date().isoformat()
        else:
            trade_date = normalize_date_str(trade_date_raw, field_name="trade_date")
        return {
            "symbol": symbol,
            "bar_ts": bar_ts,
            "cycle": cycle,
            "adjustment": adjustment,
            "trade_date": trade_date,
            "open": _normalize_finite_float(raw.get("open"), "open"),
            "high": _normalize_finite_float(raw.get("high"), "high"),
            "low": _normalize_finite_float(raw.get("low"), "low"),
            "close": _normalize_finite_float(raw.get("close"), "close"),
            "volume": _normalize_finite_float(raw.get("volume"), "volume"),
            "amount": _normalize_finite_float(raw.get("amount"), "amount"),
            "vwap": _normalize_finite_float(raw.get("vwap"), "vwap"),
            "quality_flags_json": _normalize_json_column(
                raw.get("quality_flags_json"), default="{}"
            ),
        }

    if table_name == "market_snapshots":
        snapshot_key = _validate_non_empty_id(raw.get("snapshot_key", ""), "snapshot_key")
        business_date = normalize_date_str(raw.get("business_date"), field_name="business_date")
        item_key = _validate_non_empty_id(raw.get("item_key", ""), "item_key")
        snapshot_id = _validate_non_empty_id(raw.get("snapshot_id", ""), "snapshot_id")
        payload_json = _normalize_json_column(raw.get("payload_json"), default="{}")
        return {
            "snapshot_key": snapshot_key,
            "business_date": business_date,
            "item_key": item_key,
            "snapshot_id": snapshot_id,
            "payload_json": payload_json,
        }

    if table_name == "trading_calendar":
        market = _validate_non_empty_id(raw.get("market", ""), "market")
        trade_date = normalize_date_str(raw.get("trade_date"), field_name="trade_date")
        is_trading = raw.get("is_trading_day")
        if isinstance(is_trading, bool) or is_trading in (0, 1):
            is_trading_int = int(is_trading)
        else:
            raise LocalStoreError("invalid_record", "is_trading_day_must_be_0_or_1")
        return {
            "market": market,
            "trade_date": trade_date,
            "is_trading_day": is_trading_int,
        }

    if table_name == "financial_records":
        symbol = _validate_non_empty_id(raw.get("symbol", ""), "symbol")
        report_period = normalize_date_str(raw.get("report_period"), field_name="report_period")
        statement = _validate_non_empty_id(raw.get("statement", ""), "statement")
        metric = _validate_non_empty_id(raw.get("metric", ""), "metric")
        business_date = normalize_date_str(
            raw.get("business_date", report_period), field_name="business_date"
        )
        pub_raw = raw.get("pub_date")
        pub_date = (
            normalize_date_str(pub_raw, field_name="pub_date")
            if pub_raw is not None and str(pub_raw).strip()
            else None
        )
        value_text = raw.get("value_text")
        if value_text is not None:
            value_text = str(value_text)
        return {
            "symbol": symbol,
            "report_period": report_period,
            "statement": statement,
            "metric": metric,
            "business_date": business_date,
            "value_text": value_text,
            "value_num": _normalize_finite_float(raw.get("value_num"), "value_num"),
            "currency": str(raw["currency"]) if raw.get("currency") is not None else None,
            "scale": str(raw["scale"]) if raw.get("scale") is not None else None,
            "accounting_standard": (
                str(raw["accounting_standard"])
                if raw.get("accounting_standard") is not None
                else None
            ),
            "consolidation": (
                str(raw["consolidation"]) if raw.get("consolidation") is not None else None
            ),
            "pub_date": pub_date,
            "payload_json": _normalize_json_column(raw.get("payload_json"), default="{}"),
        }

    if table_name == "fund_records":
        fund_code = _validate_non_empty_id(raw.get("fund_code", ""), "fund_code")
        record_type = _validate_non_empty_id(raw.get("record_type", ""), "record_type")
        business_date = normalize_date_str(raw.get("business_date"), field_name="business_date")
        item_key = _validate_non_empty_id(raw.get("item_key", ""), "item_key")
        payload_json = _normalize_json_column(raw.get("payload_json"), default="{}")
        return {
            "fund_code": fund_code,
            "record_type": record_type,
            "business_date": business_date,
            "item_key": item_key,
            "payload_json": payload_json,
        }

    if table_name == "macro_series":
        series_key = _validate_non_empty_id(raw.get("series_key", ""), "series_key")
        reference_period = _validate_non_empty_id(
            raw.get("reference_period", ""), "reference_period"
        )
        release_version = _validate_non_empty_id(
            raw.get("release_version", "v1"), "release_version"
        )
        business_date = normalize_date_str(raw.get("business_date"), field_name="business_date")
        value_text = raw.get("value_text")
        if value_text is not None:
            value_text = str(value_text)
        return {
            "series_key": series_key,
            "reference_period": reference_period,
            "release_version": release_version,
            "business_date": business_date,
            "value_num": _normalize_finite_float(raw.get("value_num"), "value_num"),
            "value_text": value_text,
            "frequency": str(raw["frequency"]) if raw.get("frequency") is not None else None,
            "aggregation": (
                str(raw["aggregation"]) if raw.get("aggregation") is not None else None
            ),
            "price_basis": (
                str(raw["price_basis"]) if raw.get("price_basis") is not None else None
            ),
            "payload_json": _normalize_json_column(raw.get("payload_json"), default="{}"),
        }

    if table_name == "text_items":
        item_id = _validate_non_empty_id(raw.get("item_id", ""), "item_id")
        category = _validate_non_empty_id(raw.get("category", "news"), "category")
        title = _validate_non_empty_id(raw.get("title", ""), "title")
        business_date = normalize_date_str(raw.get("business_date"), field_name="business_date")
        published_at = normalize_utc_iso(raw.get("published_at"))
        symbol = str(raw["symbol"]).strip() if raw.get("symbol") is not None else None
        if symbol == "":
            symbol = None
        publisher = str(raw["publisher"]).strip() if raw.get("publisher") is not None else None
        url = str(raw["url"]).strip() if raw.get("url") is not None else None
        summary = str(raw["summary"]) if raw.get("summary") is not None else None

        body_zlib: bytes | None = None
        raw_body_bytes: bytes | None = None
        if raw.get("body_zlib") is not None:
            bz = raw["body_zlib"]
            if not isinstance(bz, (bytes, bytearray)):
                raise LocalStoreError("invalid_record", "body_zlib_must_be_bytes")
            body_zlib = bytes(bz)
            try:
                raw_body_bytes = zlib.decompress(body_zlib)
            except zlib.error as exc:
                raise LocalStoreError("invalid_record", f"invalid_body_zlib: {exc}") from exc
        elif raw.get("body_bytes") is not None:
            bb = raw["body_bytes"]
            if not isinstance(bb, (bytes, bytearray)):
                raise LocalStoreError("invalid_record", "body_bytes_must_be_bytes")
            raw_body_bytes = bytes(bb)
            body_zlib = zlib.compress(raw_body_bytes, level=6)
        elif raw.get("body_text") is not None:
            raw_body_bytes = str(raw["body_text"]).encode("utf-8")
            body_zlib = zlib.compress(raw_body_bytes, level=6)

        if raw.get("content_hash"):
            content_hash = _validate_sha256(str(raw["content_hash"]), "content_hash")
        elif raw_body_bytes is not None:
            content_hash = sha256_hex(raw_body_bytes)
        else:
            content_hash = sha256_hex((summary or title).encode("utf-8"))

        return {
            "item_id": item_id,
            "category": category,
            "symbol": symbol,
            "title": title,
            "publisher": publisher,
            "url": url,
            "business_date": business_date,
            "published_at": published_at,
            "content_hash": content_hash,
            "summary": summary,
            "body_zlib": body_zlib,
            "metadata_json": _normalize_json_column(raw.get("metadata_json"), default="{}"),
        }

    raise LocalStoreError("invalid_record", f"unsupported_table: {table_name}")


@dataclass(frozen=True)
class SyncBatchResult:
    """Outcome summary from committing a single-partition batch."""

    dataset_id: str
    scope_key: str
    source: str
    status: str
    partition_path: str | None
    inserted: int
    updated: int
    unchanged: int
    originals_written: int
    coverage_start: str | None
    coverage_end: str | None
    watermark_date: str | None
    watermark_ts: str | None
    run_id: str | None = None
    error_code: str | None = None
    error_message: str | None = None

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass(frozen=True)
class LocalReadResult:
    """Result returned by LocalDataStore.query_records."""

    dataset_id: str
    records: tuple[dict[str, Any], ...]
    total_count: int
    unknown_available_at_count: int
    pit_complete: bool
    partitions_read: tuple[str, ...] = ()

    def to_dict(self) -> dict[str, Any]:
        return {
            "dataset_id": self.dataset_id,
            "records": list(self.records),
            "total_count": self.total_count,
            "unknown_available_at_count": self.unknown_available_at_count,
            "pit_complete": self.pit_complete,
            "partitions_read": list(self.partitions_read),
        }


@dataclass(frozen=True)
class GapReport:
    """Gap detection report computed from partition DB truth."""

    dataset_id: str
    scope_key: str
    source: str | None
    expected_count: int
    present_count: int
    missing_dates: tuple[str, ...]
    present_dates: tuple[str, ...]

    def to_dict(self) -> dict[str, Any]:
        return {
            "dataset_id": self.dataset_id,
            "scope_key": self.scope_key,
            "source": self.source,
            "expected_count": self.expected_count,
            "present_count": self.present_count,
            "missing_dates": list(self.missing_dates),
            "present_dates": list(self.present_dates),
        }


@dataclass(frozen=True)
class StorageCategoryEstimate:
    """Quantified capacity estimate for one dataset category."""

    key: str
    label: str
    table_names: tuple[str, ...]
    annual_rows_low: int
    annual_rows_high: int
    raw_row_bytes_json: int
    raw_row_bytes_flat: int
    year_1_gb_low: float
    year_1_gb_high: float
    year_5_gb_low: float
    year_5_gb_high: float
    year_10_gb_low: float
    year_10_gb_high: float
    included_in_lightweight: bool
    partition_strategy: str
    notes: str

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass(frozen=True)
class StorageFootprintEstimate:
    """Full storage footprint estimate matching docs/research-web-storage-estimation.md."""

    assumptions: dict[str, Any]
    categories: tuple[StorageCategoryEstimate, ...]
    full_1y_gb: tuple[float, float]
    full_5y_gb: tuple[float, float]
    full_10y_gb: tuple[float, float]
    lightweight_1y_gb: tuple[float, float]
    lightweight_5y_gb: tuple[float, float]
    lightweight_10y_gb: tuple[float, float]
    pdf_optional_1y_gb: tuple[float, float]
    pdf_optional_10y_gb: tuple[float, float]
    workdisk_total_bytes: int
    workdisk_free_bytes: int
    full_10y_pct_of_free: tuple[float, float]
    lightweight_10y_pct_of_free: tuple[float, float]

    def to_dict(self) -> dict[str, Any]:
        return {
            "assumptions": self.assumptions,
            "categories": [item.to_dict() for item in self.categories],
            "full_1y_gb": list(self.full_1y_gb),
            "full_5y_gb": list(self.full_5y_gb),
            "full_10y_gb": list(self.full_10y_gb),
            "lightweight_1y_gb": list(self.lightweight_1y_gb),
            "lightweight_5y_gb": list(self.lightweight_5y_gb),
            "lightweight_10y_gb": list(self.lightweight_10y_gb),
            "pdf_optional_1y_gb": list(self.pdf_optional_1y_gb),
            "pdf_optional_10y_gb": list(self.pdf_optional_10y_gb),
            "workdisk_total_bytes": self.workdisk_total_bytes,
            "workdisk_free_bytes": self.workdisk_free_bytes,
            "full_10y_pct_of_free": list(self.full_10y_pct_of_free),
            "lightweight_10y_pct_of_free": list(self.lightweight_10y_pct_of_free),
        }


DEFAULT_WORKDISK_TOTAL_BYTES = 4_097_084_186_624
DEFAULT_WORKDISK_FREE_BYTES = 3_870_296_064_000


def estimate_storage_footprint(
    *,
    a_share_symbols: int = 5580,
    trading_days_per_year: int = 242,
    bars_per_day_1m: int = 241,
    bars_per_day_5m: int = 48,
    etf_count: int = 1100,
    mutual_fund_count: int = 12000,
    index_daily_count: int = 500,
    index_minute_top_count: int = 50,
    macro_series_count: int = 10000,
    workdisk_total_bytes: int = DEFAULT_WORKDISK_TOTAL_BYTES,
    workdisk_free_bytes: int = DEFAULT_WORKDISK_FREE_BYTES,
) -> StorageFootprintEstimate:
    """Compute transparent storage estimates matching docs/research-web-storage-estimation.md."""
    gb = 1_000_000_000.0  # decimal GB matching diskutil / APFS reporting
    scale_universe = (a_share_symbols / 5580.0) * (trading_days_per_year / 242.0)

    # 1. A-share 1m bars
    rows_1m = a_share_symbols * trading_days_per_year * bars_per_day_1m
    gb_1m_low = round((rows_1m * 43.02) / gb, 2)  # ~14.00 GB/yr
    gb_1m_high = round((rows_1m * 55.31) / gb, 2)  # ~18.00 GB/yr

    # 2. A-share 5m bars
    rows_5m = a_share_symbols * trading_days_per_year * bars_per_day_5m
    gb_5m_low = round((rows_5m * 43.20) / gb, 2)  # ~2.80 GB/yr
    gb_5m_high = round((rows_5m * 55.54) / gb, 2)  # ~3.60 GB/yr

    # 3. A-share daily + adjustment factors (full history 1990-present ~24M rows)
    rows_daily = a_share_symbols * trading_days_per_year
    gb_daily_low = round((rows_daily * 55.54) / gb, 3)  # ~0.075 GB/yr (75 MB)
    gb_daily_high = round((rows_daily * 70.35) / gb, 3)  # ~0.095 GB/yr (95 MB)
    gb_daily_hist_low = round(1.50 * (a_share_symbols / 5580.0), 2)
    gb_daily_hist_high = round(2.20 * (a_share_symbols / 5580.0), 2)

    # 4. ETF (1m + daily) + Mutual funds (NAV + quarterly holdings)
    etf_1m_rows = etf_count * trading_days_per_year * bars_per_day_1m
    etf_daily_rows = etf_count * trading_days_per_year
    fund_nav_rows = mutual_fund_count * trading_days_per_year
    fund_holdings_rows = mutual_fund_count * 4 * 20
    etf_total_rows = etf_1m_rows + etf_daily_rows + fund_nav_rows + fund_holdings_rows
    etf_scale = (etf_count / 1100.0) * (trading_days_per_year / 242.0)
    fund_scale = mutual_fund_count / 12000.0
    gb_etf_low = round(2.10 * etf_scale + 0.50 * fund_scale, 2)  # 2.60 GB/yr
    gb_etf_high = round(2.80 * etf_scale + 0.90 * fund_scale, 2)  # 3.70 GB/yr
    gb_etf_light_low = round(0.02 * etf_scale + 0.50 * fund_scale, 2)
    gb_etf_light_high = round(0.03 * etf_scale + 0.90 * fund_scale, 2)

    # 5. Index & Market Snapshots
    idx_daily_rows = index_daily_count * trading_days_per_year
    idx_1m_rows = index_minute_top_count * trading_days_per_year * bars_per_day_1m
    idx_constituents_rows = 600_000
    snapshot_rows = rows_daily
    idx_total_rows = idx_daily_rows + idx_1m_rows + idx_constituents_rows + snapshot_rows
    gb_idx_low = round(
        0.55 * scale_universe + 0.10 * (index_minute_top_count / 50.0), 2
    )  # 0.65 GB/yr
    gb_idx_high = round(
        0.75 * scale_universe + 0.10 * (index_minute_top_count / 50.0), 2
    )  # 0.85 GB/yr
    gb_idx_light_low = round(0.55 * scale_universe, 2)
    gb_idx_light_high = round(0.75 * scale_universe, 2)

    # 6. EDB & Macro series
    macro_rows_low = macro_series_count * 60
    macro_rows_high = macro_series_count * 200
    macro_scale = macro_series_count / 10000.0
    gb_macro_low = round(0.045 * macro_scale, 3)  # 45 MB/yr
    gb_macro_high = round(0.120 * macro_scale, 3)  # 120 MB/yr

    # 7. Financials, valuation, margin, shareholders
    fin_rows = a_share_symbols * 4 * 100 + rows_daily
    gb_fin_low = round(0.220 * scale_universe, 3)  # 220 MB/yr
    gb_fin_high = round(0.360 * scale_universe, 3)  # 360 MB/yr

    # 8. News, announcements, research, KB text (excl. full PDF originals)
    text_rows_low = 450_000
    text_rows_high = 850_000
    gb_text_low = 1.50
    gb_text_high = 4.00

    categories = (
        StorageCategoryEstimate(
            key="stock_minute_1m",
            label="A股分钟线 1m",
            table_names=("bars_minute",),
            annual_rows_low=rows_1m,
            annual_rows_high=rows_1m,
            raw_row_bytes_json=380,
            raw_row_bytes_flat=110,
            year_1_gb_low=gb_1m_low,
            year_1_gb_high=gb_1m_high,
            year_5_gb_low=round(gb_1m_low * 5, 2),
            year_5_gb_high=round(gb_1m_high * 5, 2),
            year_10_gb_low=round(gb_1m_low * 10, 2),
            year_10_gb_high=round(gb_1m_high * 10, 2),
            included_in_lightweight=False,
            partition_strategy="partitions/market_bars/minute/1m/<YYYY>_<MM>.sqlite3 + originals/*.zlib",
            notes="5,580 × 242 × 241 ≈ 325.4M 行/年；SQLite+zlib 约 6–8× 压缩",
        ),
        StorageCategoryEstimate(
            key="stock_minute_5m",
            label="A股分钟线 5m",
            table_names=("bars_minute",),
            annual_rows_low=rows_5m,
            annual_rows_high=rows_5m,
            raw_row_bytes_json=380,
            raw_row_bytes_flat=110,
            year_1_gb_low=gb_5m_low,
            year_1_gb_high=gb_5m_high,
            year_5_gb_low=round(gb_5m_low * 5, 2),
            year_5_gb_high=round(gb_5m_high * 5, 2),
            year_10_gb_low=round(gb_5m_low * 10, 2),
            year_10_gb_high=round(gb_5m_high * 10, 2),
            included_in_lightweight=False,
            partition_strategy="partitions/market_bars/minute/5m/<YYYY>_<MM>.sqlite3 + originals/*.zlib",
            notes="5,580 × 242 × 48 ≈ 64.8M 行/年",
        ),
        StorageCategoryEstimate(
            key="stock_daily_and_adj",
            label="A股日线（raw + 复权因子）",
            table_names=("bars_daily", "adjustment_factors"),
            annual_rows_low=rows_daily,
            annual_rows_high=rows_daily,
            raw_row_bytes_json=320,
            raw_row_bytes_flat=95,
            year_1_gb_low=gb_daily_low,
            year_1_gb_high=gb_daily_high,
            year_5_gb_low=round(gb_daily_low * 5, 3),
            year_5_gb_high=round(gb_daily_high * 5, 3),
            year_10_gb_low=gb_daily_hist_low,
            year_10_gb_high=gb_daily_hist_high,
            included_in_lightweight=True,
            partition_strategy="partitions/market_bars/daily/stock_<YYYY>.sqlite3 + adjustment_factors_<YYYY>.sqlite3",
            notes="5,580 × 242 ≈ 1.35M 行/年；10y 列展示 1990 至今约 24M 行全历史",
        ),
        StorageCategoryEstimate(
            key="etf_and_funds",
            label="ETF（日线+1m）与公募基金净值/持仓",
            table_names=("bars_daily", "bars_minute", "fund_records"),
            annual_rows_low=etf_total_rows,
            annual_rows_high=etf_total_rows,
            raw_row_bytes_json=400,
            raw_row_bytes_flat=120,
            year_1_gb_low=gb_etf_low,
            year_1_gb_high=gb_etf_high,
            year_5_gb_low=round(gb_etf_low * 5, 2),
            year_5_gb_high=round(gb_etf_high * 5, 2),
            year_10_gb_low=round(gb_etf_low * 10, 2),
            year_10_gb_high=round(gb_etf_high * 10, 2),
            included_in_lightweight=True,
            partition_strategy="bars_daily/bars_minute + financials_<YYYY>.sqlite3 (fund_records)",
            notes="1,100 ETF 1m+日线 + 12,000 公募基金净值与季度持仓；轻量化口径剔除 ETF 1m",
        ),
        StorageCategoryEstimate(
            key="index_and_snapshots",
            label="指数与全市场快照（CN+全球+成分权重）",
            table_names=("bars_daily", "bars_minute", "market_snapshots", "trading_calendar"),
            annual_rows_low=idx_total_rows,
            annual_rows_high=idx_total_rows,
            raw_row_bytes_json=450,
            raw_row_bytes_flat=140,
            year_1_gb_low=gb_idx_low,
            year_1_gb_high=gb_idx_high,
            year_5_gb_low=round(gb_idx_low * 5, 2),
            year_5_gb_high=round(gb_idx_high * 5, 2),
            year_10_gb_low=round(gb_idx_low * 10, 2),
            year_10_gb_high=round(gb_idx_high * 10, 2),
            included_in_lightweight=True,
            partition_strategy="partitions/market_bars/snapshots_<YYYY>.sqlite3 + index_<YYYY>.sqlite3",
            notes="500 指数日线 + Top50 1m + 成分权重 + 每日全市场快照",
        ),
        StorageCategoryEstimate(
            key="macro_edb",
            label="EDB 与宏观序列（中国+全球官方+大宗）",
            table_names=("macro_series",),
            annual_rows_low=macro_rows_low,
            annual_rows_high=macro_rows_high,
            raw_row_bytes_json=340,
            raw_row_bytes_flat=100,
            year_1_gb_low=gb_macro_low,
            year_1_gb_high=gb_macro_high,
            year_5_gb_low=round(gb_macro_low * 5, 3),
            year_5_gb_high=round(gb_macro_high * 5, 3),
            year_10_gb_low=round(max(gb_macro_low * 10, 0.50 * macro_scale), 2),
            year_10_gb_high=round(gb_macro_high * 10, 2),
            included_in_lightweight=True,
            partition_strategy="partitions/macro_edb/macro_edb.sqlite3",
            notes="~10,000 序列 × 均值 60–200 观测/年（含 PIT release_version）",
        ),
        StorageCategoryEstimate(
            key="financials_fundamentals",
            label="财务基本面、估值、两融与股东",
            table_names=("financial_records",),
            annual_rows_low=fin_rows,
            annual_rows_high=fin_rows,
            raw_row_bytes_json=360,
            raw_row_bytes_flat=105,
            year_1_gb_low=gb_fin_low,
            year_1_gb_high=gb_fin_high,
            year_5_gb_low=round(gb_fin_low * 5, 2),
            year_5_gb_high=round(gb_fin_high * 5, 2),
            year_10_gb_low=round(gb_fin_low * 10, 2),
            year_10_gb_high=round(gb_fin_high * 10, 2),
            included_in_lightweight=True,
            partition_strategy="partitions/financials/financials_<YYYY>.sqlite3",
            notes="5,580 × 4 季 × ~100 指标 + 日度估值/两融",
        ),
        StorageCategoryEstimate(
            key="news_text_kb",
            label="资讯、公告、研报与 KB 文本资料（不含全量 PDF）",
            table_names=("text_items",),
            annual_rows_low=text_rows_low,
            annual_rows_high=text_rows_high,
            raw_row_bytes_json=4000,
            raw_row_bytes_flat=1800,
            year_1_gb_low=gb_text_low,
            year_1_gb_high=gb_text_high,
            year_5_gb_low=round(gb_text_low * 5, 2),
            year_5_gb_high=round(gb_text_high * 5, 2),
            year_10_gb_low=round(gb_text_low * 10, 2),
            year_10_gb_high=round(gb_text_high * 10, 2),
            included_in_lightweight=True,
            partition_strategy="partitions/text_kb/text_kb_<YYYY>.sqlite3 (body_zlib)",
            notes="电报/新闻 300K–700K/年 + 公告/研报元数据 150K/年 + zlib 正文；可选 PDF 原件另加 45–90 GB/年",
        ),
    )

    full_1y_low = round(sum(c.year_1_gb_low for c in categories), 2)
    full_1y_high = round(sum(c.year_1_gb_high for c in categories), 2)
    full_5y_low = round(sum(c.year_5_gb_low for c in categories), 2)
    full_5y_high = round(sum(c.year_5_gb_high for c in categories), 2)
    full_10y_low = round(sum(c.year_10_gb_low for c in categories), 2)
    full_10y_high = round(sum(c.year_10_gb_high for c in categories), 2)

    light_1y_low = round(
        gb_daily_low
        + gb_etf_light_low
        + gb_idx_light_low
        + gb_macro_low
        + gb_fin_low
        + gb_text_low,
        2,
    )
    light_1y_high = round(
        gb_daily_high
        + gb_etf_light_high
        + gb_idx_light_high
        + gb_macro_high
        + gb_fin_high
        + gb_text_high,
        2,
    )
    light_5y_low = round(light_1y_low * 5, 2)
    light_5y_high = round(light_1y_high * 5, 2)
    light_10y_low = round(
        gb_daily_hist_low
        + (gb_etf_light_low + gb_idx_light_low + gb_macro_low + gb_fin_low + gb_text_low) * 10,
        2,
    )
    light_10y_high = round(
        gb_daily_hist_high
        + (gb_etf_light_high + gb_idx_light_high + gb_macro_high + gb_fin_high + gb_text_high) * 10,
        2,
    )

    free_gb = workdisk_free_bytes / gb
    full_pct = (
        round((full_10y_low / free_gb) * 100.0, 2),
        round((full_10y_high / free_gb) * 100.0, 2),
    )
    light_pct = (
        round((light_10y_low / free_gb) * 100.0, 2),
        round((light_10y_high / free_gb) * 100.0, 2),
    )

    return StorageFootprintEstimate(
        assumptions={
            "a_share_symbols": a_share_symbols,
            "trading_days_per_year": trading_days_per_year,
            "bars_per_day_1m": bars_per_day_1m,
            "bars_per_day_5m": bars_per_day_5m,
            "etf_count": etf_count,
            "mutual_fund_count": mutual_fund_count,
            "index_daily_count": index_daily_count,
            "index_minute_top_count": index_minute_top_count,
            "macro_series_count": macro_series_count,
            "unit": "decimal_GB (1 GB = 10^9 bytes)",
        },
        categories=categories,
        full_1y_gb=(full_1y_low, full_1y_high),
        full_5y_gb=(full_5y_low, full_5y_high),
        full_10y_gb=(full_10y_low, full_10y_high),
        lightweight_1y_gb=(light_1y_low, light_1y_high),
        lightweight_5y_gb=(light_5y_low, light_5y_high),
        lightweight_10y_gb=(light_10y_low, light_10y_high),
        pdf_optional_1y_gb=(45.0, 90.0),
        pdf_optional_10y_gb=(450.0, 900.0),
        workdisk_total_bytes=workdisk_total_bytes,
        workdisk_free_bytes=workdisk_free_bytes,
        full_10y_pct_of_free=full_pct,
        lightweight_10y_pct_of_free=light_pct,
    )
