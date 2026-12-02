"""Async incremental sync engine, checkpoint/resume, gap backfill, and scheduler."""

from __future__ import annotations

import asyncio
import inspect
import math
import sqlite3
import threading
from collections.abc import Awaitable, Callable, Iterator, Sequence
from contextlib import contextmanager
from dataclasses import asdict, dataclass, field
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from typing import Any

import httpx

from core.observability import get_logger

from .ingestors import (
    DATASET_REGISTRY,
    DEFAULT_DATA_HOME,
    DEFAULT_ZQ_ARCHIVE_ROOT,
    IngestOutcome,
    classify_failure,
    get_dataset_spec,
    import_local_asset_directory,
    import_local_event_timeline,
    import_local_knowledge_sync,
    import_local_market_cache,
    import_zq_archive,
    ingest_dataset,
)
from .models import (
    DatasetSyncSpec,
    GapReport,
    LocalRecord,
    LocalStoreError,
    canonical_json_bytes,
    normalize_date_str,
    parse_utc_datetime,
    sha256_hex,
)
from .storage import LocalDataStore, _open_ro_sqlite, _open_rw_sqlite
from .workdisk import WorkDiskLock

log = get_logger(__name__)

_ACTIVE_SYNC_LOCK = threading.Lock()
_ACTIVE_SYNC_COUNT = 0


@contextmanager
def _track_active_sync() -> Iterator[None]:
    global _ACTIVE_SYNC_COUNT
    with _ACTIVE_SYNC_LOCK:
        _ACTIVE_SYNC_COUNT += 1
    try:
        yield
    finally:
        with _ACTIVE_SYNC_LOCK:
            _ACTIVE_SYNC_COUNT = max(0, _ACTIVE_SYNC_COUNT - 1)


def is_local_sync_active() -> bool:
    """Process-wide thread-safe witness of any active local_store sync or scheduled tick."""
    with _ACTIVE_SYNC_LOCK:
        return _ACTIVE_SYNC_COUNT > 0


CADENCE_INTERVALS: dict[str, timedelta] = {
    "minute": timedelta(seconds=60),
    "daily": timedelta(hours=24),
    "weekly": timedelta(days=7),
    "monthly": timedelta(days=30),
    "quarterly": timedelta(days=90),
}


@dataclass(frozen=True)
class DatasetSyncResult:
    """Outcome summary for a single dataset sync or backfill operation."""

    dataset_id: str
    source: str
    scope_key: str
    status: str
    inserted: int = 0
    updated: int = 0
    unchanged: int = 0
    originals_written: int = 0
    chunks_completed: int = 0
    chunks_total: int = 0
    checkpoint_key: str | None = None
    checkpoint_status: str | None = None
    error_code: str | None = None
    error_message: str | None = None
    dry_run: bool = False
    gap_report_before: dict[str, Any] | None = None
    gap_report_after: dict[str, Any] | None = None

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass(frozen=True)
class SyncRunResult:
    """Aggregated outcome summary for a sync_all or import_existing_caches run."""

    run_id: str | None
    mode: str
    status: str
    datasets_attempted: int
    datasets_succeeded: int
    datasets_degraded: int
    datasets_skipped: int
    records_inserted: int
    records_updated: int
    records_unchanged: int
    datasets: tuple[DatasetSyncResult, ...] = field(default_factory=tuple)
    dry_run: bool = False
    error_code: str | None = None
    error_message: str | None = None

    def to_dict(self) -> dict[str, Any]:
        return {
            "run_id": self.run_id,
            "mode": self.mode,
            "status": self.status,
            "datasets_attempted": self.datasets_attempted,
            "datasets_succeeded": self.datasets_succeeded,
            "datasets_degraded": self.datasets_degraded,
            "datasets_skipped": self.datasets_skipped,
            "records_inserted": self.records_inserted,
            "records_updated": self.records_updated,
            "records_unchanged": self.records_unchanged,
            "datasets": [item.to_dict() for item in self.datasets],
            "dry_run": self.dry_run,
            "error_code": self.error_code,
            "error_message": self.error_message,
        }


def _utc_now(clock: Callable[[], datetime] | None = None) -> datetime:
    dt = clock() if clock is not None else datetime.now(UTC)
    if dt.tzinfo is None:
        return dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC)


def _split_records_by_partition_and_source(
    store: LocalDataStore,
    records: Sequence[LocalRecord],
    raw_payloads: dict[str, bytes],
) -> list[tuple[Path, str, list[LocalRecord], dict[str, bytes]]]:
    """Split records so each commit_batch call touches strictly one partition and one source."""
    grouped: dict[tuple[Path, str], list[LocalRecord]] = {}
    for rec in records:
        part_path = store.partition_path_for(rec)
        grouped.setdefault((part_path, rec.source), []).append(rec)

    batches: list[tuple[Path, str, list[LocalRecord], dict[str, bytes]]] = []
    for (part_path, src), recs in sorted(grouped.items(), key=lambda kv: (str(kv[0][0]), kv[0][1])):
        needed_hashes = {r.raw_hash for r in recs}
        sub_payloads = {h: raw_payloads[h] for h in needed_hashes if h in raw_payloads}
        batches.append((part_path, src, recs, sub_payloads))
    return batches


def _group_contiguous_dates(
    dates: Sequence[str], *, max_gap_days: int = 3
) -> list[tuple[str, str]]:
    """Group sorted YYYY-MM-DD strings into bounded contiguous date ranges."""
    if not dates:
        return []
    parsed = sorted({date.fromisoformat(d) for d in dates})
    ranges: list[tuple[str, str]] = []
    start = parsed[0]
    prev = parsed[0]
    for cur in parsed[1:]:
        if (cur - prev).days <= max_gap_days:
            prev = cur
        else:
            ranges.append((start.isoformat(), prev.isoformat()))
            start = cur
            prev = cur
    ranges.append((start.isoformat(), prev.isoformat()))
    return ranges


def _weekday_dates(start_str: str, end_str: str) -> list[str]:
    start = date.fromisoformat(start_str)
    end = date.fromisoformat(end_str)
    out: list[str] = []
    cur = start
    while cur <= end:
        if cur.weekday() < 5:
            out.append(cur.isoformat())
        cur += timedelta(days=1)
    return out


class LocalSyncEngine:
    """Async WorkDisk-verified incremental sync, checkpoint/resume, and backfill engine."""

    def __init__(
        self,
        store: LocalDataStore,
        *,
        connections: Any = None,
        transport: httpx.AsyncBaseTransport | None = None,
        data_home: Path | None = None,
        zq_archive: Path | None = None,
        clock: Callable[[], datetime] | None = None,
        ingest_fn: Callable[..., Awaitable[IngestOutcome] | IngestOutcome] | None = None,
        max_retries: int = 2,
        backoff_base_seconds: float = 0.5,
        default_batch_size: int = 5,
    ) -> None:
        self.store = store
        self.connections = connections
        self.transport = transport
        self.data_home = Path(data_home) if data_home is not None else DEFAULT_DATA_HOME
        self.zq_archive = Path(zq_archive) if zq_archive is not None else DEFAULT_ZQ_ARCHIVE_ROOT
        self.clock = clock or (lambda: datetime.now(UTC))
        self.ingest_fn = ingest_fn
        self.max_retries = max(0, int(max_retries))
        self.backoff_base_seconds = max(0.0, float(backoff_base_seconds))
        self.default_batch_size = max(1, int(default_batch_size))

    async def _verify_workdisk(self) -> None:
        await asyncio.to_thread(self.store.verify_root, use_cache=False)

    async def reconcile(self) -> int:
        await self._verify_workdisk()
        return await asyncio.to_thread(self.store.reconcile_interrupted_runs)

    async def _invoke_ingest(
        self,
        spec: DatasetSyncSpec,
        *,
        source: str | None,
        effective_source: str,
        items: Sequence[str],
        start_date: date | str | None,
        end_date: date | str | None,
    ) -> IngestOutcome:
        if self.ingest_fn is not None:
            res = self.ingest_fn(
                spec,
                source=effective_source,
                items=list(items),
                start_date=start_date,
                end_date=end_date,
            )
            if inspect.isawaitable(res):
                return await res
            return res
        return await ingest_dataset(
            spec,
            source=source,
            items=items,
            start_date=start_date,
            end_date=end_date,
            transport=self.transport,
            connections=self.connections,
            data_home=self.data_home,
            zq_archive=self.zq_archive,
            clock=self.clock,
        )

    async def _invoke_ingest_with_retry(
        self,
        spec: DatasetSyncSpec,
        *,
        source: str | None,
        effective_source: str,
        items: Sequence[str],
        start_date: date | str | None,
        end_date: date | str | None,
    ) -> IngestOutcome:
        attempt = 0
        while True:
            try:
                outcome = await self._invoke_ingest(
                    spec,
                    source=source,
                    effective_source=effective_source,
                    items=items,
                    start_date=start_date,
                    end_date=end_date,
                )
            except LocalStoreError:
                raise
            except Exception as exc:  # noqa: BLE001 - isolate provider errors
                status, code, msg = classify_failure(effective_source, exc)
                outcome = IngestOutcome(
                    status=status,
                    scope_key=items[0] if len(items) == 1 else "*",
                    error_code=code,
                    error_message=msg,
                )

            if outcome.status != "rate_limited" or attempt >= self.max_retries:
                return outcome

            delay = min(30.0, self.backoff_base_seconds * (2**attempt))
            log.warning(
                "local_sync_rate_limited_retry",
                dataset_id=spec.dataset_id,
                source=effective_source,
                attempt=attempt + 1,
                delay_seconds=delay,
            )
            if delay > 0:
                await asyncio.sleep(delay)
            attempt += 1

    async def _commit_outcome_batches(
        self,
        spec: DatasetSyncSpec,
        outcome: IngestOutcome,
        *,
        default_source: str,
        scope_key: str,
        checkpoint: dict[str, Any] | None = None,
        run_id: str | None = None,
        override_status: str | None = None,
    ) -> tuple[int, int, int, int]:
        """Commit records split by (partition_path, source); return (ins, upd, unch, origs)."""
        status_to_write = override_status or outcome.status
        if not outcome.records:
            res = await asyncio.to_thread(
                self.store.commit_batch,
                spec,
                [],
                {},
                scope_key=scope_key,
                source=default_source,
                status=status_to_write,
                error_code=outcome.error_code,
                error_message=outcome.error_message,
                checkpoint=checkpoint,
                run_id=run_id,
            )
            return res.inserted, res.updated, res.unchanged, res.originals_written

        batches = _split_records_by_partition_and_source(
            self.store, outcome.records, outcome.raw_payloads
        )
        ins_tot = 0
        upd_tot = 0
        unch_tot = 0
        orig_tot = 0
        for idx, (_part_path, src, recs, sub_payloads) in enumerate(batches):
            is_last = idx == len(batches) - 1
            batch_scope = (
                scope_key if len(batches) == 1 else ("*" if src != default_source else scope_key)
            )
            res = await asyncio.to_thread(
                self.store.commit_batch,
                spec,
                recs,
                sub_payloads,
                scope_key=batch_scope,
                source=src,
                status=status_to_write,
                error_code=outcome.error_code,
                error_message=outcome.error_message,
                checkpoint=checkpoint if is_last else None,
                run_id=run_id,
            )
            ins_tot += res.inserted
            upd_tot += res.updated
            unch_tot += res.unchanged
            orig_tot += res.originals_written
        return ins_tot, upd_tot, unch_tot, orig_tot

    async def _resolve_all_universe(self, spec: DatasetSyncSpec) -> list[str]:
        """Resolve full stock universe for explicit all_universe=True runs."""
        if spec.dataset_id not in {
            "market_quotes_indices.stock_daily.none",
            "market_quotes_indices.stock_daily.qfq",
            "market_quotes_indices.stock_daily.hfq",
            "market_quotes_indices.stock_minute.1m.none",
            "market_quotes_indices.stock_minute.5m.none",
            "market_quotes_indices.adjustment_factors",
            "financials_fundamentals.financial_statements",
        }:
            return list(spec.bounded_symbols)

        # Prefer read-only local asset-directory if available to avoid scraping unnecessarily
        ad_path = self.data_home / "asset-directory" / "index.json"
        if ad_path.exists() and not ad_path.is_symlink():
            try:
                import json

                payload = await asyncio.to_thread(
                    lambda: json.loads(ad_path.read_text(encoding="utf-8"))
                )
                assets = [
                    str(item["asset"])
                    for item in payload.get("items", [])
                    if isinstance(item, dict) and item.get("asset")
                ]
                if assets:
                    return assets
            except (OSError, ValueError, KeyError, TypeError) as exc:
                log.debug("local_sync_universe_read_failed", error=type(exc).__name__)
        return list(spec.bounded_symbols)

    async def sync_dataset(
        self,
        dataset_id: str,
        *,
        source: str | None = None,
        symbols: Sequence[str] | None = None,
        start_date: date | str | None = None,
        end_date: date | str | None = None,
        resume: bool = True,
        batch_size: int | None = None,
        dry_run: bool = False,
        all_universe: bool = False,
        mode: str = "incremental",
        run_id: str | None = None,
    ) -> DatasetSyncResult:
        """Verify WorkDisk, fetch bounded chunks, split by partition, commit with checkpoint/resume."""
        spec = get_dataset_spec(dataset_id)
        requested_source = source.strip() if isinstance(source, str) and source.strip() else None
        effective_source = (
            spec.default_source
            if requested_source in {None, "auto", "all"}
            else str(requested_source)
        )
        await self._verify_workdisk()

        if symbols is not None:
            items = [str(s).strip() for s in symbols if str(s).strip()]
        elif all_universe:
            items = await self._resolve_all_universe(spec)
        elif (
            requested_source not in {None, "auto", "all"}
            and spec.dataset_id == "news_text_kb.news_telegraph"
        ):
            items = ["ext_aihot" if effective_source == "aihot" else effective_source]
        elif (
            requested_source not in {None, "auto", "all"}
            and spec.dataset_id == "macro_edb.global_edb"
        ):
            matched = [
                item for item in spec.bounded_symbols if item.split(":", 1)[0] == effective_source
            ]
            items = matched if matched else [effective_source]
        else:
            items = list(spec.bounded_symbols)

        if not items:
            items = ["*"]

        eff_batch_size = max(1, int(batch_size or self.default_batch_size))
        scope_key = items[0] if len(items) == 1 else "*"
        start_str = normalize_date_str(start_date) if start_date is not None else None
        end_str = normalize_date_str(end_date) if end_date is not None else None
        scope_digest = sha256_hex(
            canonical_json_bytes({"items": items, "start_date": start_str, "end_date": end_str})
        )[:16]
        checkpoint_key = f"{spec.dataset_id}:{effective_source}:{mode}:{scope_digest}"
        total_chunks = math.ceil(len(items) / eff_batch_size)

        if dry_run:
            return DatasetSyncResult(
                dataset_id=spec.dataset_id,
                source=effective_source,
                scope_key=scope_key,
                status="unchanged",
                chunks_completed=0,
                chunks_total=total_chunks,
                checkpoint_key=checkpoint_key,
                dry_run=True,
            )

        with _track_active_sync():
            return await self._sync_dataset_active(
                spec=spec,
                requested_source=requested_source,
                effective_source=effective_source,
                items=items,
                scope_key=scope_key,
                start_str=start_str,
                end_str=end_str,
                eff_batch_size=eff_batch_size,
                total_chunks=total_chunks,
                checkpoint_key=checkpoint_key,
                resume=resume,
                mode=mode,
                run_id=run_id,
            )

    async def _sync_dataset_active(
        self,
        *,
        spec: DatasetSyncSpec,
        requested_source: str | None,
        effective_source: str,
        items: list[str],
        scope_key: str,
        start_str: str | None,
        end_str: str | None,
        eff_batch_size: int,
        total_chunks: int,
        checkpoint_key: str,
        resume: bool,
        mode: str,
        run_id: str | None,
    ) -> DatasetSyncResult:

        await asyncio.to_thread(self.store.initialize)
        own_run = run_id is None
        active_run_id: str = (
            run_id
            if run_id is not None
            else await asyncio.to_thread(self.store.start_run, mode=mode)
        )

        start_index = 0
        if resume:
            existing_cp = await asyncio.to_thread(self.store.get_checkpoint, checkpoint_key)
            if existing_cp is not None and existing_cp.get("status") in {
                "paused_error",
                "aborted",
                "in_progress",
            }:
                cp_next = int(existing_cp.get("cursor", {}).get("next_index", 0))
                if 0 < cp_next < len(items):
                    start_index = cp_next

        ins_tot = 0
        upd_tot = 0
        unch_tot = 0
        orig_tot = 0
        chunks_done = start_index // eff_batch_size
        final_status = "unchanged"
        final_error_code: str | None = None
        final_error_message: str | None = None
        final_cp_status: str = "completed"
        committed_any = False

        try:
            for idx in range(start_index, len(items), eff_batch_size):
                await self._verify_workdisk()
                chunk = items[idx : idx + eff_batch_size]
                next_idx = idx + len(chunk)
                has_more = next_idx < len(items)

                outcome = await self._invoke_ingest_with_retry(
                    spec,
                    source=requested_source,
                    effective_source=effective_source,
                    items=chunk,
                    start_date=start_str,
                    end_date=end_str,
                )

                if outcome.status == "aborted_workdisk":
                    raise LocalStoreError(
                        "aborted_workdisk",
                        outcome.error_message or "aborted_workdisk",
                    )

                if outcome.status in {
                    "degraded_unavailable",
                    "rate_limited",
                    "skipped_unconfigured",
                    "skipped_disabled",
                }:
                    cp_status = (
                        "paused_error"
                        if outcome.status in {"degraded_unavailable", "rate_limited"}
                        else "completed"
                    )
                    cp_doc = {
                        "checkpoint_key": checkpoint_key,
                        "run_id": active_run_id,
                        "dataset_id": spec.dataset_id,
                        "source": effective_source,
                        "status": cp_status,
                        "cursor": {
                            "next_index": idx,
                            "pending_items": items[idx:],
                            "current_start": start_str,
                            "current_end": end_str,
                            "completed_count": idx,
                            "total_count": len(items),
                        },
                    }
                    persist_status = "partial" if committed_any else outcome.status
                    await self._commit_outcome_batches(
                        spec,
                        IngestOutcome(
                            status=persist_status,
                            scope_key=scope_key,
                            error_code=outcome.error_code,
                            error_message=outcome.error_message,
                        ),
                        default_source=effective_source,
                        scope_key=scope_key,
                        checkpoint=cp_doc,
                        run_id=active_run_id,
                    )
                    final_status = persist_status
                    final_error_code = outcome.error_code
                    final_error_message = outcome.error_message
                    final_cp_status = cp_status
                    break

                cp_status = "in_progress" if has_more else "completed"
                cp_doc = {
                    "checkpoint_key": checkpoint_key,
                    "run_id": active_run_id,
                    "dataset_id": spec.dataset_id,
                    "source": effective_source,
                    "status": cp_status,
                    "cursor": {
                        "next_index": next_idx,
                        "pending_items": items[next_idx:],
                        "current_start": start_str,
                        "current_end": end_str,
                        "completed_count": next_idx,
                        "total_count": len(items),
                    },
                }
                ins, upd, unch, orig = await self._commit_outcome_batches(
                    spec,
                    outcome,
                    default_source=effective_source,
                    scope_key=scope_key,
                    checkpoint=cp_doc,
                    run_id=active_run_id,
                )
                ins_tot += ins
                upd_tot += upd
                unch_tot += unch
                orig_tot += orig
                chunks_done += 1
                committed_any = committed_any or bool(ins or upd or unch)
                final_cp_status = cp_status
                if outcome.status == "partial":
                    final_status = "partial"
                    final_error_code = outcome.error_code
                    final_error_message = outcome.error_message
                elif final_status != "partial":
                    if ins_tot > 0 or upd_tot > 0:
                        final_status = "succeeded"
                    elif unch_tot > 0:
                        final_status = "unchanged"
                    else:
                        final_status = outcome.status

            if own_run:
                run_status = (
                    "partial"
                    if final_status == "partial"
                    else (
                        "failed"
                        if final_status in {"degraded_unavailable", "rate_limited"}
                        else "succeeded"
                    )
                )
                is_succ = int(final_status in {"succeeded", "unchanged", "partial"})
                is_deg = int(final_status in {"degraded_unavailable", "rate_limited", "partial"})
                is_skip = int(final_status in {"skipped_unconfigured", "skipped_disabled"})
                await asyncio.to_thread(
                    self.store.finish_run,
                    active_run_id,
                    status=run_status,
                    datasets_attempted=1,
                    datasets_succeeded=is_succ,
                    datasets_degraded=is_deg,
                    datasets_skipped=is_skip,
                    summary={"dataset_id": spec.dataset_id, "status": final_status},
                    error_code=final_error_code,
                    error_message=final_error_message,
                )
        except LocalStoreError as exc:
            if own_run and exc.code != "aborted_workdisk":
                try:
                    await asyncio.to_thread(
                        self.store.finish_run,
                        active_run_id,
                        status="failed",
                        datasets_attempted=1,
                        error_code=exc.code,
                        error_message=exc.message,
                    )
                except (LocalStoreError, sqlite3.Error, OSError) as fin_exc:
                    log.debug("local_sync_finish_run_failed", error=type(fin_exc).__name__)
            raise
        except Exception as exc:  # noqa: BLE001 - isolate dataset runtime failure
            status, code, msg = classify_failure(effective_source, exc)
            if own_run:
                try:
                    await asyncio.to_thread(
                        self.store.finish_run,
                        active_run_id,
                        status="failed",
                        datasets_attempted=1,
                        datasets_degraded=1,
                        error_code=code,
                        error_message=msg,
                    )
                except (LocalStoreError, sqlite3.Error, OSError) as fin_exc:
                    log.debug("local_sync_finish_run_failed", error=type(fin_exc).__name__)
            return DatasetSyncResult(
                dataset_id=spec.dataset_id,
                source=effective_source,
                scope_key=scope_key,
                status=status,
                inserted=ins_tot,
                updated=upd_tot,
                unchanged=unch_tot,
                originals_written=orig_tot,
                chunks_completed=chunks_done,
                chunks_total=total_chunks,
                checkpoint_key=checkpoint_key,
                checkpoint_status="paused_error",
                error_code=code,
                error_message=msg,
            )

        return DatasetSyncResult(
            dataset_id=spec.dataset_id,
            source=effective_source,
            scope_key=scope_key,
            status=final_status,
            inserted=ins_tot,
            updated=upd_tot,
            unchanged=unch_tot,
            originals_written=orig_tot,
            chunks_completed=chunks_done,
            chunks_total=total_chunks,
            checkpoint_key=checkpoint_key,
            checkpoint_status=final_cp_status,
            error_code=final_error_code,
            error_message=final_error_message,
        )

    async def sync_all(
        self,
        *,
        categories: Sequence[str] | None = None,
        datasets: Sequence[str] | None = None,
        cadences: Sequence[str] | None = None,
        source: str | None = None,
        symbols: Sequence[str] | None = None,
        start_date: date | str | None = None,
        end_date: date | str | None = None,
        all_universe: bool = False,
        resume: bool = True,
        batch_size: int | None = None,
        dry_run: bool = False,
        mode: str = "incremental",
    ) -> SyncRunResult:
        """Run bounded sync across selected registry datasets with per-dataset isolation."""
        await self._verify_workdisk()

        selected: list[DatasetSyncSpec] = []
        cat_set = set(categories) if categories else None
        ds_set = set(datasets) if datasets else None
        cad_set = set(cadences) if cadences else None
        for ds_id, spec in DATASET_REGISTRY.items():
            if ds_set is not None and ds_id not in ds_set:
                continue
            if cat_set is not None and spec.category not in cat_set:
                continue
            if cad_set is not None and spec.cadence not in cad_set:
                continue
            if ds_set is None and not spec.enabled_by_default:
                continue
            selected.append(spec)

        if dry_run:
            dry_results = [
                await self.sync_dataset(
                    spec.dataset_id,
                    source=source,
                    symbols=symbols,
                    start_date=start_date,
                    end_date=end_date,
                    resume=resume,
                    batch_size=batch_size,
                    dry_run=True,
                    all_universe=all_universe,
                    mode=mode,
                )
                for spec in selected
            ]
            return SyncRunResult(
                run_id=None,
                mode=mode,
                status="succeeded",
                datasets_attempted=len(dry_results),
                datasets_succeeded=len(dry_results),
                datasets_degraded=0,
                datasets_skipped=0,
                records_inserted=0,
                records_updated=0,
                records_unchanged=0,
                datasets=tuple(dry_results),
                dry_run=True,
            )

        with _track_active_sync():
            await asyncio.to_thread(self.store.initialize)
            await asyncio.to_thread(self.store.reconcile_interrupted_runs)
            run_id = await asyncio.to_thread(self.store.start_run, mode=mode)

            results: list[DatasetSyncResult] = []
            succeeded = 0
            degraded = 0
            skipped = 0
            ins_tot = 0
            upd_tot = 0
            unch_tot = 0

            try:
                for spec in selected:
                    try:
                        res = await self.sync_dataset(
                            spec.dataset_id,
                            source=source,
                            symbols=symbols,
                            start_date=start_date,
                            end_date=end_date,
                            resume=resume,
                            batch_size=batch_size,
                            dry_run=False,
                            all_universe=all_universe,
                            mode=mode,
                            run_id=run_id,
                        )
                    except LocalStoreError as exc:
                        if exc.code == "aborted_workdisk":
                            raise
                        res = DatasetSyncResult(
                            dataset_id=spec.dataset_id,
                            source=source or spec.default_source,
                            scope_key="*",
                            status="degraded_unavailable",
                            error_code=exc.code,
                            error_message=exc.message,
                        )
                    except Exception as exc:  # noqa: BLE001 - per-dataset isolation in sync_all
                        status, code, msg = classify_failure(source or spec.default_source, exc)
                        log.warning(
                            "local_sync_dataset_isolated_failure",
                            dataset_id=spec.dataset_id,
                            error_code=code,
                        )
                        res = DatasetSyncResult(
                            dataset_id=spec.dataset_id,
                            source=source or spec.default_source,
                            scope_key="*",
                            status=status,
                            error_code=code,
                            error_message=msg,
                        )

                    results.append(res)
                    ins_tot += res.inserted
                    upd_tot += res.updated
                    unch_tot += res.unchanged
                    if res.status in {"succeeded", "unchanged", "partial"}:
                        succeeded += 1
                        if res.status == "partial":
                            degraded += 1
                    elif res.status in {"skipped_unconfigured", "skipped_disabled"}:
                        skipped += 1
                    else:
                        degraded += 1

                run_status = (
                    "partial"
                    if degraded > 0 and (succeeded > 0 or skipped > 0)
                    else ("failed" if degraded > 0 and succeeded == 0 else "succeeded")
                )
                await asyncio.to_thread(
                    self.store.finish_run,
                    run_id,
                    status=run_status,
                    datasets_attempted=len(results),
                    datasets_succeeded=succeeded,
                    datasets_degraded=degraded,
                    datasets_skipped=skipped,
                    summary={"datasets": [r.dataset_id for r in results]},
                )
            except LocalStoreError as exc:
                if exc.code == "aborted_workdisk":
                    log.error("local_sync_all_aborted_workdisk", run_id=run_id, error=exc.message)
                    raise
                raise

        return SyncRunResult(
            run_id=run_id,
            mode=mode,
            status=run_status,
            datasets_attempted=len(results),
            datasets_succeeded=succeeded,
            datasets_degraded=degraded,
            datasets_skipped=skipped,
            records_inserted=ins_tot,
            records_updated=upd_tot,
            records_unchanged=unch_tot,
            datasets=tuple(results),
        )

    async def import_existing_caches(
        self,
        *,
        data_home: Path | None = None,
        zq_archive: Path | None = None,
    ) -> SyncRunResult:
        """Run all 5 strictly read-only local cache/archive importers safely."""
        await self._verify_workdisk()
        with _track_active_sync():
            return await self._import_existing_caches_active(
                data_home=data_home, zq_archive=zq_archive
            )

    async def _import_existing_caches_active(
        self,
        *,
        data_home: Path | None = None,
        zq_archive: Path | None = None,
    ) -> SyncRunResult:
        await asyncio.to_thread(self.store.initialize)
        run_id = await asyncio.to_thread(self.store.start_run, mode="import_cache")

        dh = Path(data_home) if data_home is not None else self.data_home
        zq = Path(zq_archive) if zq_archive is not None else self.zq_archive
        now_dt = _utc_now(self.clock)

        importers: list[tuple[str, DatasetSyncSpec, str, Callable[[], IngestOutcome]]] = [
            (
                "market-cache",
                DATASET_REGISTRY["market_quotes_indices.market_overview"],
                "local_cache",
                lambda: import_local_market_cache(dh, ingested_at=now_dt),
            ),
            (
                "asset-directory",
                DATASET_REGISTRY["market_quotes_indices.market_overview"],
                "local_cache",
                lambda: import_local_asset_directory(dh, ingested_at=now_dt),
            ),
            (
                "knowledge-sync",
                DATASET_REGISTRY["news_text_kb.knowledge_archive"],
                "local_archive",
                lambda: import_local_knowledge_sync(dh, ingested_at=now_dt),
            ),
            (
                "event_timeline",
                DATASET_REGISTRY["news_text_kb.knowledge_archive"],
                "local_archive",
                lambda: import_local_event_timeline(dh, ingested_at=now_dt),
            ),
            (
                "zq_archive",
                DATASET_REGISTRY["news_text_kb.knowledge_archive"],
                "local_archive",
                lambda: import_zq_archive(zq, ingested_at=now_dt),
            ),
        ]

        results: list[DatasetSyncResult] = []
        succeeded = 0
        degraded = 0
        skipped = 0
        ins_tot = 0
        upd_tot = 0
        unch_tot = 0

        for label, spec, src, fn in importers:
            try:
                outcome = await asyncio.to_thread(fn)
            except (LocalStoreError, OSError, sqlite3.Error, ValueError, TypeError) as exc:
                status, code, msg = classify_failure(src, exc)
                outcome = IngestOutcome(
                    status=status,
                    scope_key=label,
                    error_code=code,
                    error_message=msg,
                )

            if outcome.status in {
                "skipped_unconfigured",
                "skipped_disabled",
                "degraded_unavailable",
            }:
                await self._commit_outcome_batches(
                    spec,
                    IngestOutcome(
                        status=outcome.status,
                        scope_key=label,
                        error_code=outcome.error_code,
                        error_message=outcome.error_message,
                    ),
                    default_source=src,
                    scope_key=label,
                    run_id=run_id,
                )
                if outcome.status == "degraded_unavailable":
                    degraded += 1
                else:
                    skipped += 1
                results.append(
                    DatasetSyncResult(
                        dataset_id=spec.dataset_id,
                        source=src,
                        scope_key=label,
                        status=outcome.status,
                        error_code=outcome.error_code,
                        error_message=outcome.error_message,
                    )
                )
                continue

            ins, upd, unch, orig = await self._commit_outcome_batches(
                spec,
                outcome,
                default_source=src,
                scope_key=label,
                run_id=run_id,
            )
            ins_tot += ins
            upd_tot += upd
            unch_tot += unch
            succeeded += 1
            eff_status = "succeeded" if (ins or upd) else "unchanged"
            results.append(
                DatasetSyncResult(
                    dataset_id=spec.dataset_id,
                    source=src,
                    scope_key=label,
                    status=eff_status,
                    inserted=ins,
                    updated=upd,
                    unchanged=unch,
                    originals_written=orig,
                )
            )

        run_status = (
            "partial"
            if degraded > 0 and succeeded > 0
            else ("failed" if degraded > 0 else "succeeded")
        )
        await asyncio.to_thread(
            self.store.finish_run,
            run_id,
            status=run_status,
            datasets_attempted=len(results),
            datasets_succeeded=succeeded,
            datasets_degraded=degraded,
            datasets_skipped=skipped,
            summary={"importers": [r.scope_key for r in results]},
        )
        return SyncRunResult(
            run_id=run_id,
            mode="import_cache",
            status=run_status,
            datasets_attempted=len(results),
            datasets_succeeded=succeeded,
            datasets_degraded=degraded,
            datasets_skipped=skipped,
            records_inserted=ins_tot,
            records_updated=upd_tot,
            records_unchanged=unch_tot,
            datasets=tuple(results),
        )

    def _calendar_dates_from_store(
        self, start_str: str, end_str: str
    ) -> tuple[list[str], list[str]] | None:
        """Return (trading_dates, non_trading_dates) from local trading_calendar if present."""
        try:
            cal = self.store.query_records(
                "market_quotes_indices.trading_calendar",
                symbol="CN",
                start_date=start_str,
                end_date=end_str,
                limit=5000,
                table_name="trading_calendar",
            )
        except (LocalStoreError, sqlite3.Error, OSError) as exc:
            log.debug("local_sync_calendar_lookup_unavailable", error=type(exc).__name__)
            return None
        if not cal.records:
            return None
        trading: list[str] = []
        non_trading: list[str] = []
        for row in cal.records:
            day = str(row["trade_date"])
            if int(row.get("is_trading_day", 0)) == 1:
                trading.append(day)
            else:
                non_trading.append(day)
        return sorted(set(trading)), sorted(set(non_trading))

    def _mark_non_trading_gaps_sync(
        self,
        dataset_id: str,
        scope_key: str,
        non_trading_dates: Sequence[str],
        source: str,
    ) -> None:
        if not non_trading_dates or not self.store.catalog_path.exists():
            return
        now_iso = _utc_now(self.clock).isoformat()
        placeholders = ", ".join("?" for _ in non_trading_dates)
        with WorkDiskLock(self.store.root):
            conn = _open_rw_sqlite(self.store.catalog_path)
            try:
                conn.execute("BEGIN IMMEDIATE")
                conn.execute(
                    f"""
                    UPDATE sync_gaps
                    SET state = 'non_trading',
                        resolved_at = ?,
                        detail = 'confirmed non-trading day via trading_calendar'
                    WHERE dataset_id = ?
                      AND scope_key = ?
                      AND source = ?
                      AND state = 'open'
                      AND missing_date IN ({placeholders})
                    """,
                    (now_iso, dataset_id, scope_key, source, *non_trading_dates),
                )
                conn.execute("COMMIT")
            except Exception:
                conn.execute("ROLLBACK")
                raise
            finally:
                conn.close()

    async def backfill(
        self,
        dataset_id: str,
        *,
        symbol: str,
        start_date: date | str,
        end_date: date | str,
        source: str | None = None,
        expected_dates: Sequence[date | str] | None = None,
    ) -> DatasetSyncResult:
        """Detect missing expected dates, backfill contiguous ranges, and re-verify gaps."""
        spec = get_dataset_spec(dataset_id)
        effective_source = (source or spec.default_source).strip()
        start_str = normalize_date_str(start_date, field_name="start_date")
        end_str = normalize_date_str(end_date, field_name="end_date")
        if start_str > end_str:
            raise LocalStoreError("invalid_record", "start_date_after_end_date")

        await self._verify_workdisk()
        with _track_active_sync():
            return await self._backfill_active(
                spec=spec,
                requested_source=(
                    source.strip() if isinstance(source, str) and source.strip() else None
                ),
                effective_source=effective_source,
                symbol=symbol,
                start_str=start_str,
                end_str=end_str,
                expected_dates=expected_dates,
            )

    async def _backfill_active(
        self,
        *,
        spec: DatasetSyncSpec,
        requested_source: str | None,
        effective_source: str,
        symbol: str,
        start_str: str,
        end_str: str,
        expected_dates: Sequence[date | str] | None,
    ) -> DatasetSyncResult:
        dataset_id = spec.dataset_id
        await asyncio.to_thread(self.store.initialize)

        cal_info = await asyncio.to_thread(self._calendar_dates_from_store, start_str, end_str)
        non_trading_dates: list[str] = cal_info[1] if cal_info is not None else []
        if expected_dates is not None:
            exp_list = sorted(
                {normalize_date_str(d, field_name="expected_date") for d in expected_dates}
            )
        elif cal_info is not None and cal_info[0]:
            exp_list = cal_info[0]
        else:
            exp_list = _weekday_dates(start_str, end_str)

        if not exp_list:
            return DatasetSyncResult(
                dataset_id=dataset_id,
                source=effective_source,
                scope_key=symbol,
                status="unchanged",
            )

        before_report: GapReport = await asyncio.to_thread(
            self.store.detect_gaps,
            dataset_id,
            symbol,
            exp_list,
            source=effective_source,
            record_to_catalog=True,
            table_name=spec.table_name,
        )

        if non_trading_dates:
            await asyncio.to_thread(
                self._mark_non_trading_gaps_sync,
                dataset_id,
                symbol,
                non_trading_dates,
                effective_source,
            )

        missing_to_fill = [
            d for d in before_report.missing_dates if d not in set(non_trading_dates)
        ]
        if not missing_to_fill:
            return DatasetSyncResult(
                dataset_id=dataset_id,
                source=effective_source,
                scope_key=symbol,
                status="unchanged",
                gap_report_before=before_report.to_dict(),
                gap_report_after=before_report.to_dict(),
            )

        ranges = _group_contiguous_dates(missing_to_fill)
        run_id = await asyncio.to_thread(self.store.start_run, mode="backfill")
        ins_tot = 0
        upd_tot = 0
        unch_tot = 0
        orig_tot = 0
        last_status = "succeeded"
        err_code: str | None = None
        err_msg: str | None = None

        try:
            for r_start, r_end in ranges:
                await self._verify_workdisk()
                outcome = await self._invoke_ingest_with_retry(
                    spec,
                    source=requested_source,
                    effective_source=effective_source,
                    items=[symbol],
                    start_date=r_start,
                    end_date=r_end,
                )
                if outcome.status == "aborted_workdisk":
                    raise LocalStoreError(
                        "aborted_workdisk",
                        outcome.error_message or "aborted_workdisk",
                    )
                if outcome.status in {
                    "degraded_unavailable",
                    "rate_limited",
                    "skipped_unconfigured",
                    "skipped_disabled",
                }:
                    last_status = "partial" if (ins_tot or upd_tot) else outcome.status
                    err_code = outcome.error_code
                    err_msg = outcome.error_message
                    await self._commit_outcome_batches(
                        spec,
                        IngestOutcome(
                            status=last_status,
                            scope_key=symbol,
                            error_code=err_code,
                            error_message=err_msg,
                        ),
                        default_source=effective_source,
                        scope_key=symbol,
                        run_id=run_id,
                    )
                    continue

                ins, upd, unch, orig = await self._commit_outcome_batches(
                    spec,
                    outcome,
                    default_source=effective_source,
                    scope_key=symbol,
                    run_id=run_id,
                )
                ins_tot += ins
                upd_tot += upd
                unch_tot += unch
                orig_tot += orig

            after_report: GapReport = await asyncio.to_thread(
                self.store.detect_gaps,
                dataset_id,
                symbol,
                exp_list,
                source=effective_source,
                record_to_catalog=True,
                table_name=spec.table_name,
            )
            if non_trading_dates:
                await asyncio.to_thread(
                    self._mark_non_trading_gaps_sync,
                    dataset_id,
                    symbol,
                    non_trading_dates,
                    effective_source,
                )

            if err_code is None:
                last_status = (
                    "succeeded"
                    if (ins_tot > 0 or upd_tot > 0)
                    else ("partial" if after_report.missing_dates else "unchanged")
                )

            await asyncio.to_thread(
                self.store.finish_run,
                run_id,
                status=(
                    "partial"
                    if last_status == "partial"
                    else (
                        "failed"
                        if last_status in {"degraded_unavailable", "rate_limited"}
                        else "succeeded"
                    )
                ),
                datasets_attempted=1,
                datasets_succeeded=int(last_status in {"succeeded", "unchanged", "partial"}),
                datasets_degraded=int(
                    last_status in {"degraded_unavailable", "rate_limited", "partial"}
                ),
                summary={
                    "dataset_id": dataset_id,
                    "symbol": symbol,
                    "ranges_attempted": len(ranges),
                    "missing_before": len(before_report.missing_dates),
                    "missing_after": len(after_report.missing_dates),
                },
                error_code=err_code,
                error_message=err_msg,
            )
        except LocalStoreError as exc:
            if exc.code != "aborted_workdisk":
                try:
                    await asyncio.to_thread(
                        self.store.finish_run,
                        run_id,
                        status="failed",
                        datasets_attempted=1,
                        datasets_degraded=1,
                        error_code=exc.code,
                        error_message=exc.message,
                    )
                except (LocalStoreError, sqlite3.Error, OSError) as fin_exc:
                    log.debug("local_sync_backfill_finish_failed", error=type(fin_exc).__name__)
            raise
        except Exception as exc:  # noqa: BLE001 - isolate backfill failure and finish run
            status, code, msg = classify_failure(effective_source, exc)
            try:
                await asyncio.to_thread(
                    self.store.finish_run,
                    run_id,
                    status="failed",
                    datasets_attempted=1,
                    datasets_degraded=1,
                    error_code=code,
                    error_message=msg,
                )
            except (LocalStoreError, sqlite3.Error, OSError) as fin_exc:
                log.debug("local_sync_backfill_finish_failed", error=type(fin_exc).__name__)
            return DatasetSyncResult(
                dataset_id=dataset_id,
                source=effective_source,
                scope_key=symbol,
                status=status,
                inserted=ins_tot,
                updated=upd_tot,
                unchanged=unch_tot,
                originals_written=orig_tot,
                chunks_completed=0,
                chunks_total=len(ranges),
                error_code=code,
                error_message=msg,
                gap_report_before=before_report.to_dict(),
            )

        return DatasetSyncResult(
            dataset_id=dataset_id,
            source=effective_source,
            scope_key=symbol,
            status=last_status,
            inserted=ins_tot,
            updated=upd_tot,
            unchanged=unch_tot,
            originals_written=orig_tot,
            chunks_completed=len(ranges),
            chunks_total=len(ranges),
            error_code=err_code,
            error_message=err_msg,
            gap_report_before=before_report.to_dict(),
            gap_report_after=after_report.to_dict(),
        )


class LocalSyncScheduler:
    """Cadence-aware periodic scheduler with APScheduler integration and clean drain."""

    def __init__(
        self,
        engine: LocalSyncEngine,
        *,
        interval_seconds: float = 60.0,
        clock: Callable[[], datetime] | None = None,
    ) -> None:
        self.engine = engine
        self.interval_seconds = max(1.0, float(interval_seconds))
        self.clock = clock or engine.clock
        self._lock = asyncio.Lock()
        self._active_count = 0
        self._active_tasks: set[asyncio.Task[Any]] = set()
        self._closed = False
        self._scheduler: Any = None
        self._job_id: str | None = None
        self.last_tick_at: datetime | None = None

    @property
    def active(self) -> bool:
        return bool(self._active_count > 0 or len(self.active_tasks) > 0 or is_local_sync_active())

    @property
    def active_tasks(self) -> tuple[asyncio.Task[Any], ...]:
        return tuple(t for t in self._active_tasks if not t.done())

    def activity_witness(self) -> dict[str, Any]:
        return {
            "active": self.active,
            "last_tick_at": self.last_tick_at.isoformat() if self.last_tick_at else None,
            "in_flight_tasks": len(self.active_tasks),
        }

    def is_dataset_due(
        self,
        spec: DatasetSyncSpec,
        watermark: dict[str, Any] | None,
        now: datetime | None = None,
    ) -> bool:
        if not spec.enabled_by_default or spec.cadence == "on_demand":
            return False
        interval = CADENCE_INTERVALS.get(spec.cadence)
        if interval is None:
            return False
        if watermark is None:
            return True

        cur_now = _utc_now(lambda: now) if now is not None else _utc_now(self.clock)
        last_success_raw = watermark.get("last_success_at")
        if last_success_raw:
            last_success = parse_utc_datetime(str(last_success_raw))
            if last_success is None:
                return True
            return (cur_now - last_success) >= interval

        last_attempt_raw = watermark.get("last_attempt_at")
        if last_attempt_raw:
            last_attempt = parse_utc_datetime(str(last_attempt_raw))
            if last_attempt is not None:
                cooldown = min(interval, timedelta(minutes=5))
                return (cur_now - last_attempt) >= cooldown
        return True

    def _latest_watermark_for_dataset(self, dataset_id: str) -> dict[str, Any] | None:
        cat_path = self.engine.store.catalog_path
        if not cat_path.exists():
            return None
        try:
            with _open_ro_sqlite(cat_path) as conn:
                rows = conn.execute(
                    """
                    SELECT * FROM sync_watermarks
                    WHERE dataset_id = ?
                    ORDER BY COALESCE(last_success_at, last_attempt_at, updated_at) DESC
                    LIMIT 1
                    """,
                    (dataset_id,),
                ).fetchall()
                return dict(rows[0]) if rows else None
        except sqlite3.Error:
            return None

    async def tick(self, now: datetime | None = None) -> SyncRunResult | None:
        """Run one cadence-filtered incremental tick, skipping if closed or already active."""
        if self._closed or self._lock.locked():
            return None

        cur_task = asyncio.current_task()
        async with self._lock:
            if self._closed:
                return None
            with _track_active_sync():
                self._active_count += 1
                if cur_task is not None:
                    self._active_tasks.add(cur_task)
                try:
                    cur_now = _utc_now(lambda: now) if now is not None else _utc_now(self.clock)
                    self.last_tick_at = cur_now
                    due_ids: list[str] = []
                    for ds_id, spec in DATASET_REGISTRY.items():
                        wm = await asyncio.to_thread(self._latest_watermark_for_dataset, ds_id)
                        if self.is_dataset_due(spec, wm, cur_now):
                            due_ids.append(ds_id)
                    if not due_ids:
                        return None
                    return await self.engine.sync_all(datasets=due_ids, mode="scheduled")
                finally:
                    self._active_count = max(0, self._active_count - 1)
                    if cur_task is not None:
                        self._active_tasks.discard(cur_task)

    def register_with_apscheduler(self, scheduler: Any, *, job_id: str = "local-data-sync") -> Any:
        """Register periodic tick job with APScheduler without blocking startup."""
        self._scheduler = scheduler
        self._job_id = job_id

        async def _scheduled_job() -> None:
            try:
                await self.tick()
            except LocalStoreError as exc:
                if exc.code == "aborted_workdisk":
                    log.warning("local_sync_scheduler_workdisk_unavailable", error=exc.message)
                else:
                    log.warning("local_sync_scheduler_failed", error=exc.message)
            except Exception as exc:  # noqa: BLE001 - keep APScheduler interval job alive
                log.warning("local_sync_scheduler_error", error_type=type(exc).__name__)

        return scheduler.add_job(
            _scheduled_job,
            "interval",
            seconds=self.interval_seconds,
            id=job_id,
            replace_existing=True,
            max_instances=1,
            coalesce=True,
        )

    async def close(self) -> None:
        """Remove APScheduler job and cancel/drain all active tasks cleanly."""
        self._closed = True
        if self._scheduler is not None and self._job_id is not None:
            try:
                self._scheduler.remove_job(self._job_id)
            except (KeyError, LookupError, RuntimeError, AttributeError) as exc:
                log.debug("local_sync_scheduler_remove_job_skipped", error=type(exc).__name__)
            self._scheduler = None
            self._job_id = None

        pending = [t for t in self._active_tasks if not t.done()]
        for task in pending:
            task.cancel()
        if pending:
            await asyncio.gather(*pending, return_exceptions=True)
        self._active_tasks.clear()
        self._active_count = 0
