"""Crash-safe WorkDisk SQLite partition storage and central catalog."""

from __future__ import annotations

import json
import os
import sqlite3
import stat
import uuid
import zlib
from collections.abc import Sequence
from contextlib import contextmanager
from datetime import UTC, date, datetime
from pathlib import Path
from typing import Any

from core.observability import get_logger

from .models import (
    _CYCLE_RE,
    BEA_ARCHIVE_END_EXCLUSIVE_UTC,
    BEA_ARCHIVE_SERIES,
    BEA_ARCHIVE_START_UTC,
    VALID_DATASET_STATUSES,
    VALID_RUN_STATUSES,
    VALID_TABLE_NAMES,
    DatasetSyncSpec,
    GapReport,
    LocalReadResult,
    LocalRecord,
    LocalStoreError,
    SyncBatchResult,
    WorkDiskStatus,
    canonical_json,
    normalize_date_str,
    parse_utc_datetime,
    sha256_hex,
)
from .workdisk import (
    DEFAULT_MIN_FREE_BYTES,
    MANIFEST_FILENAME,
    WorkDiskLock,
    resolve_local_store_root,
    verify_workdisk_root,
)

log = get_logger(__name__)

_CATALOG_DDL = """
CREATE TABLE IF NOT EXISTS datasets (
    dataset_id TEXT PRIMARY KEY,
    category TEXT NOT NULL,
    cadence TEXT NOT NULL,
    default_source TEXT NOT NULL,
    adjustment TEXT NOT NULL,
    frequency TEXT NOT NULL,
    units_json TEXT NOT NULL,
    basis TEXT NOT NULL,
    partition_strategy TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sync_watermarks (
    dataset_id TEXT NOT NULL,
    scope_key TEXT NOT NULL,
    source TEXT NOT NULL,
    watermark_date TEXT,
    watermark_ts TEXT,
    coverage_start TEXT,
    coverage_end TEXT,
    record_count INTEGER NOT NULL DEFAULT 0,
    last_run_id TEXT,
    last_status TEXT NOT NULL,
    last_error_code TEXT,
    last_error_message TEXT,
    last_success_at TEXT,
    last_attempt_at TEXT,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (dataset_id, scope_key, source)
);

CREATE TABLE IF NOT EXISTS sync_runs (
    run_id TEXT PRIMARY KEY,
    started_at TEXT NOT NULL,
    finished_at TEXT,
    status TEXT NOT NULL,
    mode TEXT NOT NULL,
    datasets_attempted INTEGER NOT NULL DEFAULT 0,
    datasets_succeeded INTEGER NOT NULL DEFAULT 0,
    datasets_degraded INTEGER NOT NULL DEFAULT 0,
    datasets_skipped INTEGER NOT NULL DEFAULT 0,
    records_inserted INTEGER NOT NULL DEFAULT 0,
    records_updated INTEGER NOT NULL DEFAULT 0,
    records_unchanged INTEGER NOT NULL DEFAULT 0,
    summary_json TEXT NOT NULL,
    error_code TEXT,
    error_message TEXT
);

CREATE TABLE IF NOT EXISTS sync_checkpoints (
    checkpoint_key TEXT PRIMARY KEY,
    run_id TEXT NOT NULL,
    dataset_id TEXT NOT NULL,
    source TEXT NOT NULL,
    cursor_json TEXT NOT NULL,
    status TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sync_gaps (
    dataset_id TEXT NOT NULL,
    scope_key TEXT NOT NULL,
    missing_date TEXT NOT NULL,
    source TEXT NOT NULL DEFAULT '*',
    state TEXT NOT NULL,
    detected_at TEXT NOT NULL,
    resolved_at TEXT,
    detail TEXT,
    PRIMARY KEY (dataset_id, scope_key, missing_date, source)
);

CREATE TABLE IF NOT EXISTS raw_originals (
    raw_hash TEXT PRIMARY KEY,
    source TEXT NOT NULL,
    compression TEXT NOT NULL DEFAULT 'zlib',
    raw_bytes INTEGER NOT NULL,
    compressed_bytes INTEGER NOT NULL,
    rel_path TEXT NOT NULL,
    created_at TEXT NOT NULL
);
"""

_AUDIT_COLUMNS = """
    source TEXT NOT NULL,
    upstream_id TEXT NOT NULL,
    units_json TEXT NOT NULL,
    basis TEXT NOT NULL,
    available_at TEXT,
    ingested_at TEXT NOT NULL,
    raw_hash TEXT NOT NULL,
    record_hash TEXT NOT NULL,
    historical_pit_verified INTEGER NOT NULL DEFAULT 0
"""

_PARTITION_DDL: dict[str, str] = {
    "bars_daily": f"""
        CREATE TABLE IF NOT EXISTS bars_daily (
            dataset_id TEXT NOT NULL,
            symbol TEXT NOT NULL,
            trade_date TEXT NOT NULL,
            adjustment TEXT NOT NULL,
            asset_type TEXT NOT NULL,
            open REAL,
            high REAL,
            low REAL,
            close REAL,
            volume REAL,
            amount REAL,
            turnover_rate_pct REAL,
            extra_json TEXT NOT NULL DEFAULT '{{}}',
            {_AUDIT_COLUMNS},
            PRIMARY KEY (dataset_id, symbol, trade_date, adjustment, source)
        );
        CREATE INDEX IF NOT EXISTS idx_bars_daily_ds_date
            ON bars_daily (dataset_id, trade_date, symbol);
    """,
    "adjustment_factors": f"""
        CREATE TABLE IF NOT EXISTS adjustment_factors (
            dataset_id TEXT NOT NULL,
            symbol TEXT NOT NULL,
            trade_date TEXT NOT NULL,
            factor_contract TEXT NOT NULL,
            listing_date TEXT,
            factor REAL NOT NULL,
            definition_sha256 TEXT NOT NULL,
            extra_json TEXT NOT NULL DEFAULT '{{}}',
            {_AUDIT_COLUMNS},
            PRIMARY KEY (symbol, trade_date, factor_contract, source)
        );
        CREATE INDEX IF NOT EXISTS idx_adj_factors_ds_date
            ON adjustment_factors (dataset_id, trade_date, symbol);
    """,
    "bars_minute": f"""
        CREATE TABLE IF NOT EXISTS bars_minute (
            dataset_id TEXT NOT NULL,
            symbol TEXT NOT NULL,
            bar_ts TEXT NOT NULL,
            cycle TEXT NOT NULL,
            adjustment TEXT NOT NULL,
            trade_date TEXT NOT NULL,
            open REAL,
            high REAL,
            low REAL,
            close REAL,
            volume REAL,
            amount REAL,
            vwap REAL,
            quality_flags_json TEXT NOT NULL DEFAULT '{{}}',
            {_AUDIT_COLUMNS},
            PRIMARY KEY (dataset_id, symbol, bar_ts, cycle, adjustment, source)
        );
        CREATE INDEX IF NOT EXISTS idx_bars_minute_ds_date
            ON bars_minute (dataset_id, trade_date, symbol, bar_ts);
    """,
    "market_snapshots": f"""
        CREATE TABLE IF NOT EXISTS market_snapshots (
            dataset_id TEXT NOT NULL,
            snapshot_key TEXT NOT NULL,
            business_date TEXT NOT NULL,
            item_key TEXT NOT NULL,
            snapshot_id TEXT NOT NULL,
            payload_json TEXT NOT NULL,
            {_AUDIT_COLUMNS},
            PRIMARY KEY (dataset_id, snapshot_key, business_date, item_key, source)
        );
        CREATE INDEX IF NOT EXISTS idx_market_snapshots_ds_date
            ON market_snapshots (dataset_id, business_date, snapshot_key);
    """,
    "trading_calendar": f"""
        CREATE TABLE IF NOT EXISTS trading_calendar (
            dataset_id TEXT NOT NULL,
            market TEXT NOT NULL,
            trade_date TEXT NOT NULL,
            is_trading_day INTEGER NOT NULL,
            {_AUDIT_COLUMNS},
            PRIMARY KEY (market, trade_date, source)
        );
        CREATE INDEX IF NOT EXISTS idx_trading_calendar_ds_date
            ON trading_calendar (dataset_id, trade_date, market);
    """,
    "financial_records": f"""
        CREATE TABLE IF NOT EXISTS financial_records (
            dataset_id TEXT NOT NULL,
            symbol TEXT NOT NULL,
            report_period TEXT NOT NULL,
            statement TEXT NOT NULL,
            metric TEXT NOT NULL,
            business_date TEXT NOT NULL,
            value_text TEXT,
            value_num REAL,
            currency TEXT,
            scale TEXT,
            accounting_standard TEXT,
            consolidation TEXT,
            pub_date TEXT,
            payload_json TEXT NOT NULL DEFAULT '{{}}',
            {_AUDIT_COLUMNS},
            PRIMARY KEY (dataset_id, symbol, report_period, statement, metric, source)
        );
        CREATE INDEX IF NOT EXISTS idx_financial_records_ds_date
            ON financial_records (dataset_id, business_date, symbol);
    """,
    "fund_records": f"""
        CREATE TABLE IF NOT EXISTS fund_records (
            dataset_id TEXT NOT NULL,
            fund_code TEXT NOT NULL,
            record_type TEXT NOT NULL,
            business_date TEXT NOT NULL,
            item_key TEXT NOT NULL,
            payload_json TEXT NOT NULL,
            {_AUDIT_COLUMNS},
            PRIMARY KEY (dataset_id, fund_code, record_type, business_date, item_key, source)
        );
        CREATE INDEX IF NOT EXISTS idx_fund_records_ds_date
            ON fund_records (dataset_id, business_date, fund_code);
    """,
    "macro_series": f"""
        CREATE TABLE IF NOT EXISTS macro_series (
            dataset_id TEXT NOT NULL,
            series_key TEXT NOT NULL,
            reference_period TEXT NOT NULL,
            release_version TEXT NOT NULL,
            business_date TEXT NOT NULL,
            value_num REAL,
            value_text TEXT,
            frequency TEXT,
            aggregation TEXT,
            price_basis TEXT,
            payload_json TEXT NOT NULL DEFAULT '{{}}',
            {_AUDIT_COLUMNS},
            PRIMARY KEY (dataset_id, series_key, reference_period, release_version, source)
        );
        CREATE INDEX IF NOT EXISTS idx_macro_series_ds_key_date
            ON macro_series (dataset_id, series_key, business_date);
    """,
    "text_items": f"""
        CREATE TABLE IF NOT EXISTS text_items (
            dataset_id TEXT NOT NULL,
            item_id TEXT NOT NULL,
            category TEXT NOT NULL,
            symbol TEXT,
            title TEXT NOT NULL,
            publisher TEXT,
            url TEXT,
            business_date TEXT NOT NULL,
            published_at TEXT,
            content_hash TEXT NOT NULL,
            summary TEXT,
            body_zlib BLOB,
            metadata_json TEXT NOT NULL DEFAULT '{{}}',
            {_AUDIT_COLUMNS},
            PRIMARY KEY (dataset_id, item_id, source)
        );
        CREATE INDEX IF NOT EXISTS idx_text_items_ds_date
            ON text_items (dataset_id, business_date, symbol);
    """,
}

_TABLE_PK_COLS: dict[str, tuple[str, ...]] = {
    "bars_daily": ("dataset_id", "symbol", "trade_date", "adjustment", "source"),
    "adjustment_factors": ("symbol", "trade_date", "factor_contract", "source"),
    "bars_minute": ("dataset_id", "symbol", "bar_ts", "cycle", "adjustment", "source"),
    "market_snapshots": ("dataset_id", "snapshot_key", "business_date", "item_key", "source"),
    "trading_calendar": ("market", "trade_date", "source"),
    "financial_records": ("dataset_id", "symbol", "report_period", "statement", "metric", "source"),
    "fund_records": (
        "dataset_id",
        "fund_code",
        "record_type",
        "business_date",
        "item_key",
        "source",
    ),
    "macro_series": ("dataset_id", "series_key", "reference_period", "release_version", "source"),
    "text_items": ("dataset_id", "item_id", "source"),
}

_TABLE_DATE_COL: dict[str, str] = {
    "bars_daily": "trade_date",
    "adjustment_factors": "trade_date",
    "bars_minute": "trade_date",
    "market_snapshots": "business_date",
    "trading_calendar": "trade_date",
    "financial_records": "business_date",
    "fund_records": "business_date",
    "macro_series": "business_date",
    "text_items": "business_date",
}

_TABLE_SCOPE_COL: dict[str, str] = {
    "bars_daily": "symbol",
    "adjustment_factors": "symbol",
    "bars_minute": "symbol",
    "market_snapshots": "snapshot_key",
    "trading_calendar": "market",
    "financial_records": "symbol",
    "fund_records": "fund_code",
    "macro_series": "series_key",
    "text_items": "symbol",
}

_TABLE_ALL_COLS: dict[str, tuple[str, ...]] = {
    "bars_daily": (
        "dataset_id",
        "symbol",
        "trade_date",
        "adjustment",
        "asset_type",
        "open",
        "high",
        "low",
        "close",
        "volume",
        "amount",
        "turnover_rate_pct",
        "extra_json",
        "source",
        "upstream_id",
        "units_json",
        "basis",
        "available_at",
        "ingested_at",
        "raw_hash",
        "record_hash",
        "historical_pit_verified",
    ),
    "adjustment_factors": (
        "dataset_id",
        "symbol",
        "trade_date",
        "factor_contract",
        "listing_date",
        "factor",
        "definition_sha256",
        "extra_json",
        "source",
        "upstream_id",
        "units_json",
        "basis",
        "available_at",
        "ingested_at",
        "raw_hash",
        "record_hash",
        "historical_pit_verified",
    ),
    "bars_minute": (
        "dataset_id",
        "symbol",
        "bar_ts",
        "cycle",
        "adjustment",
        "trade_date",
        "open",
        "high",
        "low",
        "close",
        "volume",
        "amount",
        "vwap",
        "quality_flags_json",
        "source",
        "upstream_id",
        "units_json",
        "basis",
        "available_at",
        "ingested_at",
        "raw_hash",
        "record_hash",
        "historical_pit_verified",
    ),
    "market_snapshots": (
        "dataset_id",
        "snapshot_key",
        "business_date",
        "item_key",
        "snapshot_id",
        "payload_json",
        "source",
        "upstream_id",
        "units_json",
        "basis",
        "available_at",
        "ingested_at",
        "raw_hash",
        "record_hash",
        "historical_pit_verified",
    ),
    "trading_calendar": (
        "dataset_id",
        "market",
        "trade_date",
        "is_trading_day",
        "source",
        "upstream_id",
        "units_json",
        "basis",
        "available_at",
        "ingested_at",
        "raw_hash",
        "record_hash",
        "historical_pit_verified",
    ),
    "financial_records": (
        "dataset_id",
        "symbol",
        "report_period",
        "statement",
        "metric",
        "business_date",
        "value_text",
        "value_num",
        "currency",
        "scale",
        "accounting_standard",
        "consolidation",
        "pub_date",
        "payload_json",
        "source",
        "upstream_id",
        "units_json",
        "basis",
        "available_at",
        "ingested_at",
        "raw_hash",
        "record_hash",
        "historical_pit_verified",
    ),
    "fund_records": (
        "dataset_id",
        "fund_code",
        "record_type",
        "business_date",
        "item_key",
        "payload_json",
        "source",
        "upstream_id",
        "units_json",
        "basis",
        "available_at",
        "ingested_at",
        "raw_hash",
        "record_hash",
        "historical_pit_verified",
    ),
    "macro_series": (
        "dataset_id",
        "series_key",
        "reference_period",
        "release_version",
        "business_date",
        "value_num",
        "value_text",
        "frequency",
        "aggregation",
        "price_basis",
        "payload_json",
        "source",
        "upstream_id",
        "units_json",
        "basis",
        "available_at",
        "ingested_at",
        "raw_hash",
        "record_hash",
        "historical_pit_verified",
    ),
    "text_items": (
        "dataset_id",
        "item_id",
        "category",
        "symbol",
        "title",
        "publisher",
        "url",
        "business_date",
        "published_at",
        "content_hash",
        "summary",
        "body_zlib",
        "metadata_json",
        "source",
        "upstream_id",
        "units_json",
        "basis",
        "available_at",
        "ingested_at",
        "raw_hash",
        "record_hash",
        "historical_pit_verified",
    ),
}


def _utc_now_iso() -> str:
    return datetime.now(UTC).isoformat()


def _atomic_write_bytes(target: Path, data: bytes, temp_path: Path) -> None:
    if target.is_symlink():
        raise LocalStoreError("aborted_workdisk", f"symlink_not_allowed:{target}")
    if temp_path.is_symlink():
        raise LocalStoreError("aborted_workdisk", f"symlink_not_allowed:{temp_path}")
    temp_path.parent.mkdir(parents=True, exist_ok=True)
    fd = os.open(temp_path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC | os.O_NOFOLLOW, 0o600)
    try:
        view = memoryview(data)
        written = 0
        while written < len(view):
            written += os.write(fd, view[written:])
        os.fsync(fd)
    except Exception:
        os.close(fd)
        if temp_path.exists():
            temp_path.unlink(missing_ok=True)
        raise
    os.close(fd)
    os.replace(temp_path, target)


def _dir_size_bytes(directory: Path) -> int:
    if not directory.exists() or directory.is_symlink():
        return 0
    total = 0
    stack = [directory]
    while stack:
        current = stack.pop()
        try:
            with os.scandir(current) as entries:
                for entry in entries:
                    if entry.is_symlink():
                        continue
                    if entry.is_dir(follow_symlinks=False):
                        stack.append(Path(entry.path))
                    elif entry.is_file(follow_symlinks=False):
                        total += entry.stat(follow_symlinks=False).st_size
        except OSError:
            continue
    return total


def _open_rw_sqlite(path: Path) -> sqlite3.Connection:
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(path), isolation_level=None, timeout=10.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA synchronous=FULL")
    conn.execute("PRAGMA busy_timeout=5000")
    return conn


@contextmanager
def _open_ro_sqlite(path: Path):
    conn = sqlite3.connect(f"file:{path}?mode=ro", uri=True, timeout=5.0)
    conn.row_factory = sqlite3.Row
    try:
        conn.execute("PRAGMA busy_timeout=5000")
        yield conn
    finally:
        conn.close()


class LocalDataStore:
    """WorkDisk-isolated SQLite partition + content-addressed zlib original store."""

    def __init__(
        self,
        root: Path | str | None = None,
        *,
        require_workdisk: bool | None = None,
        min_free_bytes: int = DEFAULT_MIN_FREE_BYTES,
    ) -> None:
        self.root = resolve_local_store_root(root)
        self.require_workdisk = require_workdisk
        self.min_free_bytes = min_free_bytes

    @property
    def manifest_path(self) -> Path:
        return self.root / MANIFEST_FILENAME

    @property
    def catalog_path(self) -> Path:
        return self.root / "catalog.sqlite3"

    @property
    def staging_dir(self) -> Path:
        return self.root / "staging"

    @property
    def originals_dir(self) -> Path:
        return self.root / "originals"

    @property
    def partitions_dir(self) -> Path:
        return self.root / "partitions"

    def verify_root(self, *, use_cache: bool = False) -> WorkDiskStatus:
        return verify_workdisk_root(
            self.root,
            require_workdisk=self.require_workdisk,
            min_free_bytes=self.min_free_bytes,
            use_cache=use_cache,
        )

    def _assert_no_symlinks_under_root(self, target: Path) -> None:
        """Ensure every existing path component from self.root down to target is not a symlink."""
        try:
            rel = target.relative_to(self.root)
        except ValueError as exc:
            raise LocalStoreError(
                "aborted_workdisk",
                f"path_outside_store_root:{target}",
                details={"path": str(target), "root": str(self.root)},
            ) from exc
        current = self.root
        try:
            root_st = current.lstat()
            if stat.S_ISLNK(root_st.st_mode):
                raise LocalStoreError("aborted_workdisk", f"symlink_not_allowed:{current}")
        except FileNotFoundError:
            pass
        for part in rel.parts:
            current = current / part
            try:
                st = current.lstat()
            except FileNotFoundError:
                continue
            except OSError as exc:
                raise LocalStoreError(
                    "aborted_workdisk",
                    f"lstat_failed:{current}",
                    details={"path": str(current), "error": str(exc)},
                ) from exc
            if stat.S_ISLNK(st.st_mode):
                raise LocalStoreError("aborted_workdisk", f"symlink_not_allowed:{current}")

    def _read_manifest_store_id(self) -> str | None:
        self._assert_no_symlinks_under_root(self.manifest_path)
        if not self.manifest_path.exists():
            return None
        try:
            payload = json.loads(self.manifest_path.read_text(encoding="utf-8"))
        except LocalStoreError:
            raise
        except Exception as exc:
            raise LocalStoreError("aborted_workdisk", f"manifest_corrupted:{exc}") from exc
        if not isinstance(payload, dict) or payload.get("schema_version") != 1:
            raise LocalStoreError("aborted_workdisk", "manifest_invalid_schema")
        store_id = str(payload.get("store_id", "")).strip()
        if not store_id:
            raise LocalStoreError("aborted_workdisk", "manifest_missing_store_id")
        return store_id

    def _cleanup_staging(self) -> None:
        self._assert_no_symlinks_under_root(self.staging_dir)
        if not self.staging_dir.is_dir():
            return
        try:
            with os.scandir(self.staging_dir) as entries:
                for entry in entries:
                    if entry.is_symlink():
                        continue
                    if entry.is_file(follow_symlinks=False):
                        Path(entry.path).unlink(missing_ok=True)
        except OSError:
            pass

    def initialize(self) -> WorkDiskStatus:
        """Verify WorkDisk, create directory layout, manifest, and catalog schema."""
        self.verify_root(use_cache=False)

        for directory in (
            self.root,
            self.staging_dir,
            self.originals_dir,
            self.partitions_dir,
            self.partitions_dir / "market_bars",
            self.partitions_dir / "market_bars" / "daily",
            self.partitions_dir / "market_bars" / "minute",
            self.partitions_dir / "financials",
            self.partitions_dir / "macro_edb",
            self.partitions_dir / "text_kb",
        ):
            self._assert_no_symlinks_under_root(directory)
            directory.mkdir(parents=True, exist_ok=True)
            self._assert_no_symlinks_under_root(directory)

        with WorkDiskLock(self.root):
            self.verify_root(use_cache=False)
            self._cleanup_staging()

            store_id = self._read_manifest_store_id()
            if store_id is None:
                store_id = str(uuid.uuid4())
                manifest_payload = canonical_json(
                    {
                        "schema_version": 1,
                        "store_id": store_id,
                        "created_at": _utc_now_iso(),
                    }
                ).encode("utf-8")
                tmp_manifest = self.staging_dir / f"manifest-{uuid.uuid4().hex}.tmp"
                self._assert_no_symlinks_under_root(tmp_manifest)
                _atomic_write_bytes(
                    self.manifest_path,
                    manifest_payload,
                    tmp_manifest,
                )

            self._assert_no_symlinks_under_root(self.catalog_path)
            conn = _open_rw_sqlite(self.catalog_path)
            try:
                conn.executescript(_CATALOG_DDL)
            finally:
                conn.close()

        refreshed = self.verify_root(use_cache=False)
        log.info(
            "local_store_initialized",
            root=str(self.root),
            store_id=store_id,
            workdisk_required=refreshed.is_workdisk_required,
        )
        return WorkDiskStatus(
            root=refreshed.root,
            exists=refreshed.exists,
            is_mount=refreshed.is_mount,
            is_workdisk_required=refreshed.is_workdisk_required,
            volume_uuid=refreshed.volume_uuid,
            filesystem_type=refreshed.filesystem_type,
            mount_point=refreshed.mount_point,
            total_bytes=refreshed.total_bytes,
            free_bytes=refreshed.free_bytes,
            verified=refreshed.verified,
            from_cache=refreshed.from_cache,
            manifest_store_id=store_id,
            message="initialized",
        )

    def _ensure_initialized_locked(self) -> None:
        if not self.manifest_path.exists() or not self.catalog_path.exists():
            raise LocalStoreError(
                "aborted_workdisk",
                "store_not_initialized",
                details={"root": str(self.root)},
            )

    def partition_path_for(self, record: LocalRecord) -> Path:
        """Compute deterministic SQLite partition file path for a LocalRecord."""
        t = record.table_name
        year = record.business_year
        if t == "bars_daily":
            asset_type = str(record.fields.get("asset_type", "market")).lower()
            category = asset_type if asset_type in {"stock", "etf", "index"} else "market"
            return self.partitions_dir / "market_bars" / "daily" / f"{category}_{year}.sqlite3"
        if t == "adjustment_factors":
            return (
                self.partitions_dir / "market_bars" / "daily" / f"adjustment_factors_{year}.sqlite3"
            )
        if t == "bars_minute":
            cycle = str(record.fields["cycle"])
            if not _CYCLE_RE.fullmatch(cycle):
                raise LocalStoreError("invalid_record", f"invalid_cycle:{cycle}")
            ym = record.business_year_month
            return self.partitions_dir / "market_bars" / "minute" / cycle / f"{ym}.sqlite3"
        if t in {"market_snapshots", "trading_calendar"}:
            return self.partitions_dir / "market_bars" / f"snapshots_{year}.sqlite3"
        if t in {"financial_records", "fund_records"}:
            return self.partitions_dir / "financials" / f"financials_{year}.sqlite3"
        if t == "macro_series":
            return self.partitions_dir / "macro_edb" / "macro_edb.sqlite3"
        if t == "text_items":
            return self.partitions_dir / "text_kb" / f"text_kb_{year}.sqlite3"
        raise LocalStoreError("invalid_record", f"unsupported_table:{t}")

    def _original_rel_path(self, raw_hash: str) -> Path:
        return Path("originals") / raw_hash[:2] / f"{raw_hash}.zlib"

    def _original_abs_path(self, raw_hash: str) -> Path:
        return self.root / self._original_rel_path(raw_hash)

    def _store_or_verify_originals_locked(
        self,
        records: Sequence[LocalRecord],
        raw_payloads: dict[str, bytes],
        source: str,
        now_iso: str,
    ) -> list[tuple[str, str, str, int, int, str, str]]:
        """Persist content-addressed zlib originals atomically and return raw_originals rows."""
        needed_hashes = list(dict.fromkeys(rec.raw_hash for rec in records))
        for raw_hash, raw_bytes in raw_payloads.items():
            norm_hash = raw_hash.strip().lower()
            if not isinstance(raw_bytes, (bytes, bytearray)):
                raise LocalStoreError("invalid_record", "raw_payload_must_be_bytes")
            actual_hash = sha256_hex(bytes(raw_bytes))
            if actual_hash != norm_hash:
                raise LocalStoreError(
                    "invalid_record",
                    "raw_payload_hash_mismatch",
                    details={"expected": norm_hash, "actual": actual_hash},
                )

        normalized_payloads = {k.strip().lower(): bytes(v) for k, v in raw_payloads.items()}
        catalog_rows: list[tuple[str, str, str, int, int, str, str]] = []

        for raw_hash in needed_hashes:
            rel_path = self._original_rel_path(raw_hash)
            abs_path = self.root / rel_path
            self._assert_no_symlinks_under_root(abs_path)

            if abs_path.exists():
                compressed = abs_path.read_bytes()
                try:
                    decompressed = zlib.decompress(compressed)
                except zlib.error as exc:
                    raise LocalStoreError(
                        "original_corrupted",
                        f"corrupted_zlib_original:{raw_hash}",
                    ) from exc
                if sha256_hex(decompressed) != raw_hash:
                    raise LocalStoreError(
                        "original_corrupted",
                        f"original_sha256_mismatch:{raw_hash}",
                    )
                raw_len = len(decompressed)
                comp_len = len(compressed)
            else:
                if raw_hash not in normalized_payloads:
                    raise LocalStoreError(
                        "original_missing",
                        f"missing_raw_original:{raw_hash}",
                    )
                raw_bytes = normalized_payloads[raw_hash]
                compressed = zlib.compress(raw_bytes, level=6)
                self._assert_no_symlinks_under_root(abs_path.parent)
                abs_path.parent.mkdir(parents=True, exist_ok=True)
                self._assert_no_symlinks_under_root(abs_path)
                tmp_path = self.staging_dir / f"{raw_hash}-{uuid.uuid4().hex}.zlib.tmp"
                self._assert_no_symlinks_under_root(tmp_path)
                _atomic_write_bytes(abs_path, compressed, tmp_path)
                raw_len = len(raw_bytes)
                comp_len = len(compressed)

            catalog_rows.append(
                (
                    raw_hash,
                    source,
                    "zlib",
                    raw_len,
                    comp_len,
                    rel_path.as_posix(),
                    now_iso,
                )
            )
        return catalog_rows

    def _record_values_for_insert(self, rec: LocalRecord) -> tuple[Any, ...]:
        cols = _TABLE_ALL_COLS[rec.table_name]
        values: list[Any] = []
        for col in cols:
            if col == "dataset_id":
                values.append(rec.dataset_id)
            elif col == "source":
                values.append(rec.source)
            elif col == "upstream_id":
                values.append(rec.upstream_id)
            elif col == "units_json":
                values.append(rec.units_json)
            elif col == "basis":
                values.append(rec.basis)
            elif col == "available_at":
                values.append(rec.available_at)
            elif col == "ingested_at":
                values.append(rec.ingested_at)
            elif col == "raw_hash":
                values.append(rec.raw_hash)
            elif col == "record_hash":
                values.append(rec.record_hash)
            elif col == "historical_pit_verified":
                values.append(rec.historical_pit_verified)
            else:
                values.append(rec.fields.get(col))
        return tuple(values)

    def _upsert_partition_record(self, conn: sqlite3.Connection, rec: LocalRecord) -> str:
        """Check existing PK and perform idempotent upsert inside active transaction.

        Returns one of: 'inserted', 'updated', 'unchanged'.
        """
        table = rec.table_name
        pk_cols = _TABLE_PK_COLS[table]
        pk_vals = rec.primary_key_tuple()
        where_clause = " AND ".join(f"{col} = ?" for col in pk_cols)
        existing = conn.execute(
            f"SELECT record_hash FROM {table} WHERE {where_clause}",
            pk_vals,
        ).fetchone()

        all_cols = _TABLE_ALL_COLS[table]
        placeholders = ", ".join("?" for _ in all_cols)
        col_list = ", ".join(all_cols)
        conflict_cols = ", ".join(pk_cols)
        update_cols = [c for c in all_cols if c not in pk_cols]
        update_set = ", ".join(f"{c} = excluded.{c}" for c in update_cols)
        sql = (
            f"INSERT INTO {table} ({col_list}) VALUES ({placeholders}) "
            f"ON CONFLICT ({conflict_cols}) DO UPDATE SET {update_set} "
            f"WHERE excluded.record_hash != {table}.record_hash"
        )
        conn.execute(sql, self._record_values_for_insert(rec))
        if existing is None:
            return "inserted"
        if existing["record_hash"] != rec.record_hash:
            return "updated"
        return "unchanged"

    def _commit_partition_records_locked(
        self,
        partition_path: Path,
        table_name: str,
        records: Sequence[LocalRecord],
    ) -> tuple[int, int, int]:
        self._assert_no_symlinks_under_root(partition_path)
        conn = _open_rw_sqlite(partition_path)
        inserted = 0
        updated = 0
        unchanged = 0
        try:
            conn.executescript(_PARTITION_DDL[table_name])
            conn.execute("BEGIN IMMEDIATE")
            try:
                for rec in records:
                    outcome = self._upsert_partition_record(conn, rec)
                    if outcome == "inserted":
                        inserted += 1
                    elif outcome == "updated":
                        updated += 1
                    else:
                        unchanged += 1
                conn.execute("COMMIT")
            except Exception:
                conn.execute("ROLLBACK")
                raise
        finally:
            conn.close()
        return inserted, updated, unchanged

    def upsert_dataset_spec(self, spec: DatasetSyncSpec) -> None:
        """Register or update a dataset specification in catalog.sqlite3."""
        self.verify_root(use_cache=False)
        if not self.manifest_path.exists() or not self.catalog_path.exists():
            self.initialize()
        now_iso = _utc_now_iso()
        with WorkDiskLock(self.root):
            self.verify_root(use_cache=False)
            self._assert_no_symlinks_under_root(self.catalog_path)
            conn = _open_rw_sqlite(self.catalog_path)
            try:
                conn.execute("BEGIN IMMEDIATE")
                self._upsert_dataset_in_tx(conn, spec, now_iso)
                conn.execute("COMMIT")
            except Exception:
                conn.execute("ROLLBACK")
                raise
            finally:
                conn.close()

    def _upsert_dataset_in_tx(
        self, conn: sqlite3.Connection, spec: DatasetSyncSpec, now_iso: str
    ) -> None:
        conn.execute(
            """
            INSERT INTO datasets (
                dataset_id, category, cadence, default_source, adjustment, frequency,
                units_json, basis, partition_strategy, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT (dataset_id) DO UPDATE SET
                category = excluded.category,
                cadence = excluded.cadence,
                default_source = excluded.default_source,
                adjustment = excluded.adjustment,
                frequency = excluded.frequency,
                units_json = excluded.units_json,
                basis = excluded.basis,
                partition_strategy = excluded.partition_strategy,
                updated_at = excluded.updated_at
            """,
            (
                spec.dataset_id,
                spec.category,
                spec.cadence,
                spec.default_source,
                spec.adjustment,
                spec.frequency,
                spec.units_json,
                spec.basis,
                spec.partition_strategy,
                now_iso,
                now_iso,
            ),
        )

    def start_run(self, *, mode: str = "incremental", run_id: str | None = None) -> str:
        """Create a new running row in catalog.sqlite3 sync_runs."""
        self.verify_root(use_cache=False)
        if not self.manifest_path.exists() or not self.catalog_path.exists():
            self.initialize()
        rid = run_id or f"run-{uuid.uuid4().hex[:16]}"
        now_iso = _utc_now_iso()
        with WorkDiskLock(self.root):
            self.verify_root(use_cache=False)
            self._assert_no_symlinks_under_root(self.catalog_path)
            conn = _open_rw_sqlite(self.catalog_path)
            try:
                conn.execute("BEGIN IMMEDIATE")
                conn.execute(
                    """
                    INSERT INTO sync_runs (
                        run_id, started_at, finished_at, status, mode,
                        datasets_attempted, datasets_succeeded, datasets_degraded, datasets_skipped,
                        records_inserted, records_updated, records_unchanged,
                        summary_json, error_code, error_message
                    ) VALUES (?, ?, NULL, 'running', ?, 0, 0, 0, 0, 0, 0, 0, '{}', NULL, NULL)
                    """,
                    (rid, now_iso, mode),
                )
                conn.execute("COMMIT")
            except Exception:
                conn.execute("ROLLBACK")
                raise
            finally:
                conn.close()
        return rid

    def finish_run(
        self,
        run_id: str,
        *,
        status: str,
        datasets_attempted: int = 0,
        datasets_succeeded: int = 0,
        datasets_degraded: int = 0,
        datasets_skipped: int = 0,
        summary: dict[str, Any] | None = None,
        error_code: str | None = None,
        error_message: str | None = None,
    ) -> None:
        """Finalize a sync_runs row with outcome counts and summary JSON."""
        if status not in VALID_RUN_STATUSES:
            raise LocalStoreError("invalid_record", f"invalid_run_status:{status}")
        self.verify_root(use_cache=False)
        now_iso = _utc_now_iso()
        with WorkDiskLock(self.root):
            self.verify_root(use_cache=False)
            self._assert_no_symlinks_under_root(self.catalog_path)
            conn = _open_rw_sqlite(self.catalog_path)
            try:
                conn.execute("BEGIN IMMEDIATE")
                conn.execute(
                    """
                    UPDATE sync_runs SET
                        finished_at = ?,
                        status = ?,
                        datasets_attempted = ?,
                        datasets_succeeded = ?,
                        datasets_degraded = ?,
                        datasets_skipped = ?,
                        summary_json = ?,
                        error_code = ?,
                        error_message = ?
                    WHERE run_id = ?
                    """,
                    (
                        now_iso,
                        status,
                        datasets_attempted,
                        datasets_succeeded,
                        datasets_degraded,
                        datasets_skipped,
                        canonical_json(summary or {}),
                        error_code,
                        error_message,
                        run_id,
                    ),
                )
                conn.execute("COMMIT")
            except Exception:
                conn.execute("ROLLBACK")
                raise
            finally:
                conn.close()

    def _count_partition_rows(
        self,
        dataset_id: str,
        table_name: str,
        *,
        scope_key: str,
        source: str,
    ) -> int:
        """Query exact persisted row count from partition SQLite files for (dataset_id, scope_key, source)."""
        candidates = self._candidate_partition_files(
            table_name=table_name,
            start_date_str=None,
            end_date_str=None,
        )
        scope_col = _TABLE_SCOPE_COL[table_name]
        total = 0
        for tbl, db_path in candidates:
            self._assert_no_symlinks_under_root(db_path)
            clauses = ["dataset_id = ?", "source = ?"]
            params: list[Any] = [dataset_id, source]
            if scope_key != "*":
                clauses.append(f"{scope_col} = ?")
                params.append(scope_key)
            with _open_ro_sqlite(db_path) as conn:
                tbl_exists = conn.execute(
                    "SELECT 1 FROM sqlite_master WHERE type='table' AND name=?",
                    (tbl,),
                ).fetchone()
                if tbl_exists is None:
                    continue
                row = conn.execute(
                    f"SELECT COUNT(*) AS cnt FROM {tbl} WHERE {' AND '.join(clauses)}",
                    tuple(params),
                ).fetchone()
                if row is not None:
                    total += int(row["cnt"])
        return total

    def reconcile_interrupted_runs(self) -> int:
        """Mark orphaned running sync_runs/sync_checkpoints as aborted, clean staging, and reconcile counts."""
        self.verify_root(use_cache=False)
        self._assert_no_symlinks_under_root(self.catalog_path)
        if not self.catalog_path.exists():
            return 0
        now_iso = _utc_now_iso()
        with WorkDiskLock(self.root):
            self.verify_root(use_cache=False)
            self._cleanup_staging()
            self._assert_no_symlinks_under_root(self.catalog_path)
            conn = _open_rw_sqlite(self.catalog_path)
            try:
                conn.execute("BEGIN IMMEDIATE")
                cur = conn.execute(
                    """
                    UPDATE sync_runs
                    SET status = 'aborted',
                        finished_at = COALESCE(finished_at, ?),
                        error_code = COALESCE(error_code, 'interrupted_run_reconciled'),
                        error_message = COALESCE(error_message, 'reconciled orphaned running state')
                    WHERE status = 'running'
                    """,
                    (now_iso,),
                )
                reconciled = int(cur.rowcount or 0)
                conn.execute(
                    """
                    UPDATE sync_checkpoints
                    SET status = 'aborted',
                        updated_at = ?
                    WHERE status = 'in_progress'
                    """,
                    (now_iso,),
                )
                wm_rows = conn.execute("""
                    SELECT w.dataset_id, w.scope_key, w.source, d.partition_strategy
                    FROM sync_watermarks w
                    LEFT JOIN datasets d ON d.dataset_id = w.dataset_id
                    """).fetchall()
                for wm in wm_rows:
                    strategy = str(wm["partition_strategy"] or "")
                    tbl_name = next(
                        (cand for cand in VALID_TABLE_NAMES if cand in strategy),
                        None,
                    )
                    if tbl_name is None:
                        continue
                    true_cnt = self._count_partition_rows(
                        str(wm["dataset_id"]),
                        tbl_name,
                        scope_key=str(wm["scope_key"]),
                        source=str(wm["source"]),
                    )
                    conn.execute(
                        """
                        UPDATE sync_watermarks
                        SET record_count = ?, updated_at = ?
                        WHERE dataset_id = ? AND scope_key = ? AND source = ?
                        """,
                        (
                            true_cnt,
                            now_iso,
                            str(wm["dataset_id"]),
                            str(wm["scope_key"]),
                            str(wm["source"]),
                        ),
                    )
                conn.execute("COMMIT")
            except Exception:
                conn.execute("ROLLBACK")
                raise
            finally:
                conn.close()
        if reconciled:
            log.warning("local_store_reconciled_interrupted_runs", count=reconciled)
        return reconciled

    def get_watermark(self, dataset_id: str, scope_key: str, source: str) -> dict[str, Any] | None:
        self._assert_no_symlinks_under_root(self.catalog_path)
        if not self.catalog_path.exists():
            return None
        with _open_ro_sqlite(self.catalog_path) as conn:
            row = conn.execute(
                """
                SELECT * FROM sync_watermarks
                WHERE dataset_id = ? AND scope_key = ? AND source = ?
                """,
                (dataset_id, scope_key, source),
            ).fetchone()
            return dict(row) if row is not None else None

    def get_checkpoint(self, checkpoint_key: str) -> dict[str, Any] | None:
        self._assert_no_symlinks_under_root(self.catalog_path)
        if not self.catalog_path.exists():
            return None
        with _open_ro_sqlite(self.catalog_path) as conn:
            row = conn.execute(
                "SELECT * FROM sync_checkpoints WHERE checkpoint_key = ?",
                (checkpoint_key,),
            ).fetchone()
            if row is None:
                return None
            payload = dict(row)
            payload["cursor"] = json.loads(payload["cursor_json"])
            return payload

    def save_checkpoint(
        self,
        *,
        checkpoint_key: str,
        run_id: str,
        dataset_id: str,
        source: str,
        cursor: dict[str, Any],
        status: str = "in_progress",
    ) -> None:
        self.verify_root(use_cache=False)
        if not self.manifest_path.exists() or not self.catalog_path.exists():
            self.initialize()
        now_iso = _utc_now_iso()
        with WorkDiskLock(self.root):
            self.verify_root(use_cache=False)
            self._assert_no_symlinks_under_root(self.catalog_path)
            conn = _open_rw_sqlite(self.catalog_path)
            try:
                conn.execute("BEGIN IMMEDIATE")
                self._upsert_checkpoint_in_tx(
                    conn,
                    {
                        "checkpoint_key": checkpoint_key,
                        "run_id": run_id,
                        "dataset_id": dataset_id,
                        "source": source,
                        "cursor": cursor,
                        "status": status,
                    },
                    now_iso,
                )
                conn.execute("COMMIT")
            except Exception:
                conn.execute("ROLLBACK")
                raise
            finally:
                conn.close()

    def _upsert_checkpoint_in_tx(
        self, conn: sqlite3.Connection, checkpoint: dict[str, Any], now_iso: str
    ) -> None:
        cursor_json = (
            checkpoint["cursor_json"]
            if "cursor_json" in checkpoint
            else canonical_json(checkpoint.get("cursor", {}))
        )
        conn.execute(
            """
            INSERT INTO sync_checkpoints (
                checkpoint_key, run_id, dataset_id, source, cursor_json, status, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT (checkpoint_key) DO UPDATE SET
                run_id = excluded.run_id,
                dataset_id = excluded.dataset_id,
                source = excluded.source,
                cursor_json = excluded.cursor_json,
                status = excluded.status,
                updated_at = excluded.updated_at
            """,
            (
                str(checkpoint["checkpoint_key"]),
                str(checkpoint.get("run_id", "")),
                str(checkpoint["dataset_id"]),
                str(checkpoint["source"]),
                cursor_json,
                str(checkpoint.get("status", "in_progress")),
                now_iso,
            ),
        )

    def commit_batch(
        self,
        dataset_spec: DatasetSyncSpec,
        records: Sequence[LocalRecord],
        raw_payloads: dict[str, bytes],
        *,
        scope_key: str = "*",
        source: str,
        status: str = "succeeded",
        error_code: str | None = None,
        error_message: str | None = None,
        checkpoint: dict[str, Any] | None = None,
        run_id: str | None = None,
    ) -> SyncBatchResult:
        """Crash-safe single-partition commit: Lock -> Verify -> Originals -> Partition TX -> Catalog TX."""
        if status not in VALID_DATASET_STATUSES:
            raise LocalStoreError("invalid_record", f"invalid_dataset_status:{status}")
        if not isinstance(source, str) or not source.strip():
            raise LocalStoreError("invalid_record", "source_required")
        source = source.strip()

        # Pre-flight validation before acquiring lock or mutating disk
        deduped_by_pk: dict[tuple[str, ...], LocalRecord] = {}
        partition_paths: set[Path] = set()
        for rec in records:
            if rec.dataset_id != dataset_spec.dataset_id:
                raise LocalStoreError(
                    "invalid_record",
                    f"dataset_id_mismatch:{rec.dataset_id} != {dataset_spec.dataset_id}",
                )
            if rec.table_name != dataset_spec.table_name:
                raise LocalStoreError(
                    "invalid_record",
                    f"table_name_mismatch:{rec.table_name} != {dataset_spec.table_name}",
                )
            if rec.source != source:
                raise LocalStoreError(
                    "invalid_record",
                    f"source_mismatch:{rec.source} != {source}",
                )
            partition_paths.add(self.partition_path_for(rec))
            pk = rec.primary_key_tuple()
            if pk in deduped_by_pk:
                if deduped_by_pk[pk].record_hash != rec.record_hash:
                    raise LocalStoreError(
                        "invalid_record",
                        "conflicting_duplicate_primary_key_in_batch",
                        details={"dataset_id": dataset_spec.dataset_id, "pk": list(pk)},
                    )
                continue
            deduped_by_pk[pk] = rec

        if len(partition_paths) > 1:
            raise LocalStoreError(
                "partition_boundary_error",
                f"batch spans {len(partition_paths)} partition files; split by partition before commit",
                details={"partitions": [str(p) for p in sorted(partition_paths)]},
            )

        deduped_records = list(deduped_by_pk.values())
        target_partition = next(iter(partition_paths)) if partition_paths else None

        # Strictly verify WorkDisk before creating/opening store
        self.verify_root(use_cache=False)
        if not self.manifest_path.exists() or not self.catalog_path.exists():
            self.initialize()

        now_iso = _utc_now_iso()
        inserted = 0
        updated = 0
        unchanged = 0
        originals_rows: list[tuple[str, str, str, int, int, str, str]] = []

        with WorkDiskLock(self.root):
            self.verify_root(use_cache=False)
            self._ensure_initialized_locked()

            if deduped_records:
                originals_rows = self._store_or_verify_originals_locked(
                    deduped_records,
                    raw_payloads,
                    source,
                    now_iso,
                )

            if target_partition is not None and deduped_records:
                try:
                    inserted, updated, unchanged = self._commit_partition_records_locked(
                        target_partition,
                        dataset_spec.table_name,
                        deduped_records,
                    )
                except Exception:
                    self._cleanup_staging()
                    raise

            # Compute coverage & watermark updates
            batch_dates = sorted({rec.business_date for rec in deduped_records})
            batch_min_date = batch_dates[0] if batch_dates else None
            batch_max_date = batch_dates[-1] if batch_dates else None
            batch_ts_candidates: list[str] = []
            for rec in deduped_records:
                if rec.table_name == "bars_minute":
                    batch_ts_candidates.append(str(rec.fields["bar_ts"]))
                elif rec.table_name == "text_items" and rec.fields.get("published_at"):
                    batch_ts_candidates.append(str(rec.fields["published_at"]))
                else:
                    batch_ts_candidates.append(str(rec.ingested_at))
            batch_max_ts = max(batch_ts_candidates) if batch_ts_candidates else None

            effective_status = status
            if deduped_records and inserted == 0 and updated == 0 and status == "succeeded":
                effective_status = "unchanged"

            self._assert_no_symlinks_under_root(self.catalog_path)
            cconn = _open_rw_sqlite(self.catalog_path)
            try:
                cconn.execute("BEGIN IMMEDIATE")
                self._upsert_dataset_in_tx(cconn, dataset_spec, now_iso)

                for row in originals_rows:
                    cconn.execute(
                        """
                        INSERT INTO raw_originals (
                            raw_hash, source, compression, raw_bytes, compressed_bytes, rel_path, created_at
                        ) VALUES (?, ?, ?, ?, ?, ?, ?)
                        ON CONFLICT (raw_hash) DO NOTHING
                        """,
                        row,
                    )

                existing_wm = cconn.execute(
                    """
                    SELECT * FROM sync_watermarks
                    WHERE dataset_id = ? AND scope_key = ? AND source = ?
                    """,
                    (dataset_spec.dataset_id, scope_key, source),
                ).fetchone()

                cov_start = existing_wm["coverage_start"] if existing_wm else None
                cov_end = existing_wm["coverage_end"] if existing_wm else None
                wm_date = existing_wm["watermark_date"] if existing_wm else None
                wm_ts = existing_wm["watermark_ts"] if existing_wm else None
                rec_count = int(existing_wm["record_count"]) if existing_wm else 0
                last_success_at = existing_wm["last_success_at"] if existing_wm else None

                if batch_min_date is not None:
                    cov_start = (
                        min(cov_start, batch_min_date) if cov_start is not None else batch_min_date
                    )
                if batch_max_date is not None:
                    cov_end = (
                        max(cov_end, batch_max_date) if cov_end is not None else batch_max_date
                    )

                is_success_status = effective_status in {"succeeded", "unchanged", "partial"}
                if is_success_status:
                    if batch_max_date is not None:
                        wm_date = (
                            max(wm_date, batch_max_date) if wm_date is not None else batch_max_date
                        )
                    if batch_max_ts is not None:
                        wm_ts = max(wm_ts, batch_max_ts) if wm_ts is not None else batch_max_ts
                    last_success_at = now_iso

                rec_count = self._count_partition_rows(
                    dataset_spec.dataset_id,
                    dataset_spec.table_name,
                    scope_key=scope_key,
                    source=source,
                )

                cconn.execute(
                    """
                    INSERT INTO sync_watermarks (
                        dataset_id, scope_key, source, watermark_date, watermark_ts,
                        coverage_start, coverage_end, record_count, last_run_id,
                        last_status, last_error_code, last_error_message,
                        last_success_at, last_attempt_at, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT (dataset_id, scope_key, source) DO UPDATE SET
                        watermark_date = excluded.watermark_date,
                        watermark_ts = excluded.watermark_ts,
                        coverage_start = excluded.coverage_start,
                        coverage_end = excluded.coverage_end,
                        record_count = excluded.record_count,
                        last_run_id = excluded.last_run_id,
                        last_status = excluded.last_status,
                        last_error_code = excluded.last_error_code,
                        last_error_message = excluded.last_error_message,
                        last_success_at = excluded.last_success_at,
                        last_attempt_at = excluded.last_attempt_at,
                        updated_at = excluded.updated_at
                    """,
                    (
                        dataset_spec.dataset_id,
                        scope_key,
                        source,
                        wm_date,
                        wm_ts,
                        cov_start,
                        cov_end,
                        rec_count,
                        run_id,
                        effective_status,
                        error_code,
                        error_message,
                        last_success_at,
                        now_iso,
                        now_iso,
                    ),
                )

                if checkpoint is not None:
                    cp_payload = dict(checkpoint)
                    cp_payload.setdefault("dataset_id", dataset_spec.dataset_id)
                    cp_payload.setdefault("source", source)
                    cp_payload.setdefault("run_id", run_id or "")
                    self._upsert_checkpoint_in_tx(cconn, cp_payload, now_iso)

                if run_id is not None:
                    cconn.execute(
                        """
                        UPDATE sync_runs SET
                            records_inserted = records_inserted + ?,
                            records_updated = records_updated + ?,
                            records_unchanged = records_unchanged + ?
                        WHERE run_id = ?
                        """,
                        (inserted, updated, unchanged, run_id),
                    )

                if batch_dates:
                    placeholders = ", ".join("?" for _ in batch_dates)
                    cconn.execute(
                        f"""
                        UPDATE sync_gaps
                        SET state = 'backfilled',
                            resolved_at = ?
                        WHERE dataset_id = ?
                          AND scope_key = ?
                          AND source = ?
                          AND state = 'open'
                          AND missing_date IN ({placeholders})
                        """,
                        (now_iso, dataset_spec.dataset_id, scope_key, source, *batch_dates),
                    )
                    per_scope_dates: dict[str, set[str]] = {}
                    scope_col = _TABLE_SCOPE_COL[dataset_spec.table_name]
                    for rec in deduped_records:
                        rec_scope = rec.fields.get(scope_col)
                        if isinstance(rec_scope, str) and rec_scope.strip():
                            per_scope_dates.setdefault(rec_scope.strip(), set()).add(
                                rec.business_date
                            )
                    for rec_scope, dates_set in per_scope_dates.items():
                        if rec_scope == scope_key:
                            continue
                        sorted_dates = sorted(dates_set)
                        sym_placeholders = ", ".join("?" for _ in sorted_dates)
                        cconn.execute(
                            f"""
                            UPDATE sync_gaps
                            SET state = 'backfilled',
                                resolved_at = ?
                            WHERE dataset_id = ?
                              AND scope_key = ?
                              AND source = ?
                              AND state = 'open'
                              AND missing_date IN ({sym_placeholders})
                            """,
                            (
                                now_iso,
                                dataset_spec.dataset_id,
                                rec_scope,
                                source,
                                *sorted_dates,
                            ),
                        )

                cconn.execute("COMMIT")
            except Exception:
                cconn.execute("ROLLBACK")
                raise
            finally:
                cconn.close()

        log.info(
            "local_store_batch_committed",
            dataset_id=dataset_spec.dataset_id,
            scope_key=scope_key,
            source=source,
            status=effective_status,
            inserted=inserted,
            updated=updated,
            unchanged=unchanged,
        )
        return SyncBatchResult(
            dataset_id=dataset_spec.dataset_id,
            scope_key=scope_key,
            source=source,
            status=effective_status,
            partition_path=str(target_partition) if target_partition is not None else None,
            inserted=inserted,
            updated=updated,
            unchanged=unchanged,
            originals_written=len(originals_rows),
            coverage_start=cov_start,
            coverage_end=cov_end,
            watermark_date=wm_date,
            watermark_ts=wm_ts,
            run_id=run_id,
            error_code=error_code,
            error_message=error_message,
        )

    def _resolve_table_name(self, dataset_id: str, table_name: str | None) -> str | None:
        if table_name is not None:
            if table_name not in VALID_TABLE_NAMES:
                raise LocalStoreError("invalid_record", f"unsupported_table:{table_name}")
            return table_name
        self._assert_no_symlinks_under_root(self.catalog_path)
        if self.catalog_path.exists():
            with _open_ro_sqlite(self.catalog_path) as conn:
                row = conn.execute(
                    "SELECT partition_strategy, category FROM datasets WHERE dataset_id = ?",
                    (dataset_id,),
                ).fetchone()
                if row is not None:
                    strategy = str(row["partition_strategy"])
                    for candidate in VALID_TABLE_NAMES:
                        if candidate in strategy:
                            return candidate
        # Infer from partition files if catalog doesn't explicitly embed table name
        return None

    def _candidate_partition_files(
        self,
        *,
        table_name: str | None,
        start_date_str: str | None,
        end_date_str: str | None,
    ) -> list[tuple[str, Path]]:
        if not self.partitions_dir.exists():
            self._assert_no_symlinks_under_root(self.partitions_dir)
            return []
        self._assert_no_symlinks_under_root(self.partitions_dir)
        start_year = int(start_date_str[:4]) if start_date_str else None
        end_year = int(end_date_str[:4]) if end_date_str else None
        start_ym = int(start_date_str[:7].replace("-", "")) if start_date_str else None
        end_ym = int(end_date_str[:7].replace("-", "")) if end_date_str else None

        candidates: list[tuple[str, Path]] = []

        def _year_ok(stem_year: int) -> bool:
            if start_year is not None and stem_year < start_year:
                return False
            return not (end_year is not None and stem_year > end_year)

        def _ym_ok(ym_int: int) -> bool:
            if start_ym is not None and ym_int < start_ym:
                return False
            return not (end_ym is not None and ym_int > end_ym)

        if table_name in (None, "bars_daily"):
            daily_dir = self.partitions_dir / "market_bars" / "daily"
            self._assert_no_symlinks_under_root(daily_dir)
            if daily_dir.is_dir():
                for p in sorted(daily_dir.glob("*.sqlite3")):
                    self._assert_no_symlinks_under_root(p)
                    if p.name.startswith("adjustment_factors_"):
                        continue
                    try:
                        yr = int(p.stem.rsplit("_", 1)[-1])
                    except ValueError:
                        yr = None
                    if yr is None or _year_ok(yr):
                        candidates.append(("bars_daily", p))

        if table_name in (None, "adjustment_factors"):
            daily_dir = self.partitions_dir / "market_bars" / "daily"
            self._assert_no_symlinks_under_root(daily_dir)
            if daily_dir.is_dir():
                for p in sorted(daily_dir.glob("adjustment_factors_*.sqlite3")):
                    self._assert_no_symlinks_under_root(p)
                    try:
                        yr = int(p.stem.rsplit("_", 1)[-1])
                    except ValueError:
                        yr = None
                    if yr is None or _year_ok(yr):
                        candidates.append(("adjustment_factors", p))

        if table_name in (None, "bars_minute"):
            minute_dir = self.partitions_dir / "market_bars" / "minute"
            self._assert_no_symlinks_under_root(minute_dir)
            if minute_dir.is_dir():
                for cycle_dir in sorted(minute_dir.iterdir()):
                    self._assert_no_symlinks_under_root(cycle_dir)
                    if not cycle_dir.is_dir():
                        continue
                    for p in sorted(cycle_dir.glob("*.sqlite3")):
                        self._assert_no_symlinks_under_root(p)
                        parts = p.stem.split("_")
                        ym_int: int | None = None
                        if len(parts) == 2 and parts[0].isdigit() and parts[1].isdigit():
                            ym_int = int(f"{parts[0]}{parts[1]}")
                        if ym_int is None or _ym_ok(ym_int):
                            candidates.append(("bars_minute", p))

        if table_name in (None, "market_snapshots", "trading_calendar"):
            mb_dir = self.partitions_dir / "market_bars"
            self._assert_no_symlinks_under_root(mb_dir)
            if mb_dir.is_dir():
                for p in sorted(mb_dir.glob("snapshots_*.sqlite3")):
                    self._assert_no_symlinks_under_root(p)
                    try:
                        yr = int(p.stem.rsplit("_", 1)[-1])
                    except ValueError:
                        yr = None
                    if yr is None or _year_ok(yr):
                        if table_name in (None, "market_snapshots"):
                            candidates.append(("market_snapshots", p))
                        if table_name in (None, "trading_calendar"):
                            candidates.append(("trading_calendar", p))

        if table_name in (None, "financial_records", "fund_records"):
            fin_dir = self.partitions_dir / "financials"
            self._assert_no_symlinks_under_root(fin_dir)
            if fin_dir.is_dir():
                for p in sorted(fin_dir.glob("financials_*.sqlite3")):
                    self._assert_no_symlinks_under_root(p)
                    try:
                        yr = int(p.stem.rsplit("_", 1)[-1])
                    except ValueError:
                        yr = None
                    if yr is None or _year_ok(yr):
                        if table_name in (None, "financial_records"):
                            candidates.append(("financial_records", p))
                        if table_name in (None, "fund_records"):
                            candidates.append(("fund_records", p))

        if table_name in (None, "macro_series"):
            macro_db = self.partitions_dir / "macro_edb" / "macro_edb.sqlite3"
            self._assert_no_symlinks_under_root(macro_db)
            if macro_db.is_file():
                candidates.append(("macro_series", macro_db))

        if table_name in (None, "text_items"):
            text_dir = self.partitions_dir / "text_kb"
            self._assert_no_symlinks_under_root(text_dir)
            if text_dir.is_dir():
                for p in sorted(text_dir.glob("text_kb_*.sqlite3")):
                    self._assert_no_symlinks_under_root(p)
                    try:
                        yr = int(p.stem.rsplit("_", 1)[-1])
                    except ValueError:
                        yr = None
                    if yr is None or _year_ok(yr):
                        candidates.append(("text_items", p))

        return candidates

    def _row_to_dict(self, table_name: str, row: sqlite3.Row) -> dict[str, Any]:
        item = dict(row)
        if table_name == "text_items" and item.get("body_zlib") is not None:
            raw_bytes = zlib.decompress(bytes(item["body_zlib"]))
            item["body_text"] = raw_bytes.decode("utf-8", errors="replace")
            del item["body_zlib"]
        return item

    def query_records(
        self,
        dataset_id: str,
        *,
        symbol: str | None = None,
        start_date: date | str | None = None,
        end_date: date | str | None = None,
        as_of: datetime | str | None = None,
        source: str | None = None,
        limit: int = 5000,
        table_name: str | None = None,
    ) -> LocalReadResult:
        """Read records using read-only SQLite connections with PIT & BEA cutoff rules."""
        self.verify_root(use_cache=True)
        if limit <= 0:
            raise LocalStoreError("invalid_record", "limit_must_be_positive")

        start_str = normalize_date_str(start_date, field_name="start_date") if start_date else None
        end_str = normalize_date_str(end_date, field_name="end_date") if end_date else None
        as_of_dt = parse_utc_datetime(as_of)

        resolved_table = self._resolve_table_name(dataset_id, table_name)
        candidates = self._candidate_partition_files(
            table_name=resolved_table,
            start_date_str=start_str,
            end_date_str=end_str,
        )
        if not candidates:
            return LocalReadResult(
                dataset_id=dataset_id,
                records=(),
                total_count=0,
                unknown_available_at_count=0,
                pit_complete=True,
                partitions_read=(),
            )

        collected: list[dict[str, Any]] = []
        partitions_read: list[str] = []
        detected_table = resolved_table

        for tbl, db_path in candidates:
            if db_path.is_symlink():
                raise LocalStoreError("aborted_workdisk", f"partition_is_symlink:{db_path}")
            date_col = _TABLE_DATE_COL[tbl]
            scope_col = _TABLE_SCOPE_COL[tbl]

            clauses = ["dataset_id = ?"]
            params: list[Any] = [dataset_id]
            if symbol is not None:
                clauses.append(f"{scope_col} = ?")
                params.append(symbol)
            if start_str is not None:
                clauses.append(f"{date_col} >= ?")
                params.append(start_str)
            if end_str is not None:
                clauses.append(f"{date_col} <= ?")
                params.append(end_str)
            if source is not None:
                clauses.append("source = ?")
                params.append(source)

            where_sql = " AND ".join(clauses)
            order_sql = f"{date_col} ASC"
            if tbl == "bars_minute":
                order_sql = "bar_ts ASC"
            elif tbl == "macro_series":
                order_sql = "business_date ASC, series_key ASC, release_version ASC"

            with _open_ro_sqlite(db_path) as conn:
                tbl_exists = conn.execute(
                    "SELECT 1 FROM sqlite_master WHERE type='table' AND name=?",
                    (tbl,),
                ).fetchone()
                if tbl_exists is None:
                    continue
                partitions_read.append(str(db_path))
                # Fetch up to limit for non-macro or all candidates for macro PIT selection
                query_limit = limit if tbl != "macro_series" else max(limit * 4, 10000)
                rows = conn.execute(
                    f"SELECT * FROM {tbl} WHERE {where_sql} ORDER BY {order_sql} LIMIT ?",
                    (*params, query_limit),
                ).fetchall()
                for row in rows:
                    detected_table = tbl
                    collected.append(self._row_to_dict(tbl, row))

        if as_of_dt is not None:
            collected = self._filter_as_of(
                collected,
                table_name=detected_table,
                as_of_dt=as_of_dt,
            )

        if len(collected) > limit:
            collected = collected[:limit]

        unknown_count = sum(1 for item in collected if item.get("available_at") is None)
        return LocalReadResult(
            dataset_id=dataset_id,
            records=tuple(collected),
            total_count=len(collected),
            unknown_available_at_count=unknown_count,
            pit_complete=(unknown_count == 0),
            partitions_read=tuple(dict.fromkeys(partitions_read)),
        )

    def _filter_as_of(
        self,
        rows: list[dict[str, Any]],
        *,
        table_name: str | None,
        as_of_dt: datetime,
    ) -> list[dict[str, Any]]:
        filtered: list[dict[str, Any]] = []
        for row in rows:
            avail_raw = row.get("available_at")
            if avail_raw is None:
                continue
            avail_dt = parse_utc_datetime(str(avail_raw))
            if avail_dt is None or avail_dt > as_of_dt:
                continue
            # Enforce reviewed BEA archive release window
            if (
                row.get("source") == "bea_archive" or row.get("series_key") == BEA_ARCHIVE_SERIES
            ) and not (BEA_ARCHIVE_START_UTC <= as_of_dt < BEA_ARCHIVE_END_EXCLUSIVE_UTC):
                continue
            filtered.append(row)

        if table_name != "macro_series":
            return filtered

        # Macro revision selection: latest (available_at, ingested_at) per (series_key, reference_period)
        grouped: dict[tuple[str, str], list[dict[str, Any]]] = {}
        for row in filtered:
            key = (str(row["series_key"]), str(row["reference_period"]))
            grouped.setdefault(key, []).append(row)

        selected: list[dict[str, Any]] = []
        for (series_key, reference_period), candidates in grouped.items():

            def _sort_key(item: dict[str, Any]) -> tuple[datetime, datetime]:
                av = parse_utc_datetime(str(item["available_at"]))
                ing = parse_utc_datetime(str(item["ingested_at"]))
                assert av is not None and ing is not None
                return (av, ing)

            candidates.sort(key=_sort_key, reverse=True)
            top_ts = _sort_key(candidates[0])
            tied = [c for c in candidates if _sort_key(c) == top_ts]
            if len(tied) > 1:
                distinct_vals = {
                    (
                        c.get("value_num"),
                        c.get("value_text"),
                        c.get("payload_json"),
                    )
                    for c in tied
                }
                if len(distinct_vals) > 1:
                    raise LocalStoreError(
                        "ambiguous_revision_order",
                        f"conflicting revisions at same instant for {series_key}/{reference_period}",
                        details={
                            "series_key": series_key,
                            "reference_period": reference_period,
                            "available_at": tied[0].get("available_at"),
                            "ingested_at": tied[0].get("ingested_at"),
                        },
                    )
                tied.sort(key=lambda c: str(c.get("release_version", "")), reverse=True)
            selected.append(tied[0])

        selected.sort(key=lambda r: (str(r["business_date"]), str(r["series_key"])))
        return selected

    def detect_gaps(
        self,
        dataset_id: str,
        scope_key: str,
        expected_dates: Sequence[date | str],
        *,
        source: str | None = None,
        record_to_catalog: bool = True,
        table_name: str | None = None,
    ) -> GapReport:
        """Detect missing expected dates from partition DB truth and optionally record in sync_gaps."""
        self.verify_root(use_cache=not record_to_catalog)
        if not expected_dates:
            raise LocalStoreError("invalid_record", "expected_dates_must_be_non_empty")

        normalized_expected = sorted(
            {normalize_date_str(d, field_name="expected_date") for d in expected_dates}
        )
        start_str = normalized_expected[0]
        end_str = normalized_expected[-1]

        resolved_table = self._resolve_table_name(dataset_id, table_name)
        candidates = self._candidate_partition_files(
            table_name=resolved_table,
            start_date_str=start_str,
            end_date_str=end_str,
        )

        present_dates: set[str] = set()
        for tbl, db_path in candidates:
            date_col = _TABLE_DATE_COL[tbl]
            scope_col = _TABLE_SCOPE_COL[tbl]
            clauses = ["dataset_id = ?", f"{date_col} >= ?", f"{date_col} <= ?"]
            params: list[Any] = [dataset_id, start_str, end_str]
            if scope_key != "*":
                clauses.append(f"{scope_col} = ?")
                params.append(scope_key)
            if source is not None:
                clauses.append("source = ?")
                params.append(source)

            with _open_ro_sqlite(db_path) as conn:
                tbl_exists = conn.execute(
                    "SELECT 1 FROM sqlite_master WHERE type='table' AND name=?",
                    (tbl,),
                ).fetchone()
                if tbl_exists is None:
                    continue
                rows = conn.execute(
                    f"SELECT DISTINCT {date_col} AS d FROM {tbl} WHERE {' AND '.join(clauses)}",
                    tuple(params),
                ).fetchall()
                for row in rows:
                    present_dates.add(str(row["d"]))

        present_in_expected = [d for d in normalized_expected if d in present_dates]
        missing = [d for d in normalized_expected if d not in present_dates]

        if record_to_catalog:
            self.verify_root(use_cache=False)
            if not self.manifest_path.exists() or not self.catalog_path.exists():
                self.initialize()
            now_iso = _utc_now_iso()
            gap_source = source or "*"
            with WorkDiskLock(self.root):
                self.verify_root(use_cache=False)
                self._assert_no_symlinks_under_root(self.catalog_path)
                cconn = _open_rw_sqlite(self.catalog_path)
                try:
                    cconn.execute("BEGIN IMMEDIATE")
                    for missing_day in missing:
                        cconn.execute(
                            """
                            INSERT INTO sync_gaps (
                                dataset_id, scope_key, missing_date, source, state, detected_at, resolved_at, detail
                            ) VALUES (?, ?, ?, ?, 'open', ?, NULL, ?)
                            ON CONFLICT (dataset_id, scope_key, missing_date, source) DO UPDATE SET
                                state = 'open',
                                detected_at = excluded.detected_at,
                                resolved_at = NULL,
                                detail = excluded.detail
                            """,
                            (
                                dataset_id,
                                scope_key,
                                missing_day,
                                gap_source,
                                now_iso,
                                "missing in partition store",
                            ),
                        )
                    if present_in_expected:
                        placeholders = ", ".join("?" for _ in present_in_expected)
                        cconn.execute(
                            f"""
                            UPDATE sync_gaps
                            SET state = 'backfilled',
                                resolved_at = ?
                            WHERE dataset_id = ?
                              AND scope_key = ?
                              AND source = ?
                              AND state = 'open'
                              AND missing_date IN ({placeholders})
                            """,
                            (now_iso, dataset_id, scope_key, gap_source, *present_in_expected),
                        )
                    cconn.execute("COMMIT")
                except Exception:
                    cconn.execute("ROLLBACK")
                    raise
                finally:
                    cconn.close()

        return GapReport(
            dataset_id=dataset_id,
            scope_key=scope_key,
            source=source,
            expected_count=len(normalized_expected),
            present_count=len(present_in_expected),
            missing_dates=tuple(missing),
            present_dates=tuple(present_in_expected),
        )

    def list_open_gaps(
        self,
        dataset_id: str,
        *,
        scope_key: str | None = None,
        source: str | None = None,
        limit: int = 200,
    ) -> list[dict[str, Any]]:
        self._assert_no_symlinks_under_root(self.catalog_path)
        if not self.catalog_path.exists():
            return []
        clauses = ["dataset_id = ?", "state = 'open'"]
        params: list[Any] = [dataset_id]
        if scope_key is not None:
            clauses.append("scope_key = ?")
            params.append(scope_key)
        if source is not None:
            clauses.append("source = ?")
            params.append(source)
        with _open_ro_sqlite(self.catalog_path) as conn:
            rows = conn.execute(
                f"""
                SELECT dataset_id, scope_key, missing_date, source, state, detected_at, detail
                FROM sync_gaps
                WHERE {' AND '.join(clauses)}
                ORDER BY missing_date ASC, scope_key ASC
                LIMIT ?
                """,
                (*params, limit),
            ).fetchall()
            return [dict(r) for r in rows]

    def status_summary(self, *, include_disk_usage: bool = True) -> dict[str, Any]:
        """Return sanitized WorkDisk status, dataset coverage, watermarks, runs, and byte usage."""
        workdisk_dict: dict[str, Any]
        try:
            wd_status = self.verify_root(use_cache=True)
            manifest_store_id = self._read_manifest_store_id()
            self._assert_no_symlinks_under_root(self.catalog_path)
            workdisk_dict = wd_status.to_dict()
            workdisk_dict["manifest_store_id"] = manifest_store_id
        except LocalStoreError as exc:
            workdisk_dict = {
                "root": str(self.root),
                "exists": self.root.exists(),
                "verified": False,
                "error_code": exc.code,
                "error_message": exc.message,
            }
            return {
                "workdisk": workdisk_dict,
                "initialized": False,
                "datasets": [],
                "watermarks": [],
                "recent_runs": [],
                "open_gaps_count": 0,
                "originals": {"count": 0, "raw_bytes": 0, "compressed_bytes": 0},
                "disk_usage": {},
            }

        initialized = self.manifest_path.exists() and self.catalog_path.exists()
        datasets: list[dict[str, Any]] = []
        watermarks: list[dict[str, Any]] = []
        recent_runs: list[dict[str, Any]] = []
        open_gaps_count = 0
        originals_summary = {"count": 0, "raw_bytes": 0, "compressed_bytes": 0}

        self._assert_no_symlinks_under_root(self.catalog_path)
        if self.catalog_path.exists():
            with _open_ro_sqlite(self.catalog_path) as conn:
                datasets = [
                    dict(r)
                    for r in conn.execute(
                        "SELECT * FROM datasets ORDER BY category ASC, dataset_id ASC"
                    ).fetchall()
                ]
                watermarks = [dict(r) for r in conn.execute("""
                        SELECT * FROM sync_watermarks
                        ORDER BY dataset_id ASC, scope_key ASC, source ASC
                        """).fetchall()]
                recent_runs = [
                    dict(r)
                    for r in conn.execute(
                        "SELECT * FROM sync_runs ORDER BY started_at DESC LIMIT 20"
                    ).fetchall()
                ]
                gap_row = conn.execute(
                    "SELECT COUNT(*) AS cnt FROM sync_gaps WHERE state = 'open'"
                ).fetchone()
                open_gaps_count = int(gap_row["cnt"]) if gap_row is not None else 0
                orig_row = conn.execute("""
                    SELECT COUNT(*) AS cnt,
                           COALESCE(SUM(raw_bytes), 0) AS raw_bytes,
                           COALESCE(SUM(compressed_bytes), 0) AS compressed_bytes
                    FROM raw_originals
                    """).fetchone()
                if orig_row is not None:
                    originals_summary = {
                        "count": int(orig_row["cnt"]),
                        "raw_bytes": int(orig_row["raw_bytes"]),
                        "compressed_bytes": int(orig_row["compressed_bytes"]),
                    }

        disk_usage: dict[str, int] = {}
        if include_disk_usage and self.root.exists() and not self.root.is_symlink():
            originals_bytes = _dir_size_bytes(self.originals_dir)
            partitions_bytes = _dir_size_bytes(self.partitions_dir)
            staging_bytes = _dir_size_bytes(self.staging_dir)
            catalog_bytes = self.catalog_path.stat().st_size if self.catalog_path.is_file() else 0
            disk_usage = {
                "originals_bytes": originals_bytes,
                "partitions_bytes": partitions_bytes,
                "catalog_bytes": catalog_bytes,
                "staging_bytes": staging_bytes,
                "total_bytes": originals_bytes + partitions_bytes + catalog_bytes + staging_bytes,
            }

        return {
            "workdisk": workdisk_dict,
            "initialized": initialized,
            "datasets": datasets,
            "watermarks": watermarks,
            "recent_runs": recent_runs,
            "open_gaps_count": open_gaps_count,
            "originals": originals_summary,
            "disk_usage": disk_usage,
        }
