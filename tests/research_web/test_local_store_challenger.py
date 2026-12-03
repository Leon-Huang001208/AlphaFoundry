"""Adversarial & boundary regression suite (Gate 2 Challenger) for LocalDataStore & RWB integration."""

from __future__ import annotations

import asyncio
import json
import subprocess
import sys
import threading
import time
from collections.abc import AsyncIterator
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
import pytest
from click.testing import CliRunner
from fastapi.testclient import TestClient

from app.cli.main import cli
from app.research_web.datahub import DataHub
from app.research_web.datahub.contracts import BusinessQuery
from app.research_web.datahub.providers import Result
from app.research_web.local_store import ingestors as ingestors_mod
from app.research_web.local_store import workdisk as workdisk_mod
from app.research_web.local_store.ingestors import DATASET_REGISTRY, IngestOutcome, ingest_dataset
from app.research_web.local_store.models import (
    BEA_ARCHIVE_SERIES,
    LocalRecord,
    LocalStoreError,
    sha256_hex,
)
from app.research_web.local_store.reader import LocalDataReader
from app.research_web.local_store.storage import LocalDataStore, _open_rw_sqlite
from app.research_web.local_store.sync_engine import LocalSyncEngine, LocalSyncScheduler
from app.research_web.local_store.workdisk import (
    WorkDiskLock,
    clear_workdisk_cache,
    verify_workdisk_root,
)
from app.research_web.main import create_app
from app.research_web.service import ResearchService
from app.research_web.store import Store, StoreError


class _NoopNative:
    async def rpc(self, method: str, payload: dict[str, Any] | None = None) -> dict[str, Any]:
        if method == "host.describe":
            return {"version": "test", "model": "test", "provider": "test"}
        if method == "credentials.describe":
            return {"credentials": {}}
        if method == "llm.models":
            return {"groups": [], "failures": []}
        if method == "session.list":
            return {"items": []}
        if method == "subagent.list":
            return {"entries": []}
        if method == "skill.list":
            return {"skills": []}
        return {"accepted": True}

    async def frames(self, channel: str) -> AsyncIterator[dict[str, Any]]:
        if False:  # pragma: no cover
            yield {}

    async def close(self) -> None:
        return None


class _MemoryVault:
    def __init__(self) -> None:
        self.values: dict[tuple[str, str], str] = {}

    def get_password(self, service: str, account: str) -> str | None:
        return self.values.get((service, account))

    def set_password(self, service: str, account: str, password: str) -> None:
        self.values[(service, account)] = password

    def delete_password(self, service: str, account: str) -> None:
        self.values.pop((service, account), None)


def _cny_units() -> dict[str, dict[str, str | None]]:
    return {
        "open": {"unit": "currency_per_share", "currency": "CNY"},
        "high": {"unit": "currency_per_share", "currency": "CNY"},
        "low": {"unit": "currency_per_share", "currency": "CNY"},
        "close": {"unit": "currency_per_share", "currency": "CNY"},
        "volume": {"unit": "share", "currency": None},
        "turnover": {"unit": "currency", "currency": "CNY"},
    }


def _daily_bar(
    *,
    symbol: str = "600519.SH",
    trade_date: str = "2026-03-02",
    source: str = "akshare",
    close: float = 1520.0,
    available_at: str | None = None,
    ingested_at: str = "2026-03-02T08:00:00Z",
    historical_pit_verified: int = 0,
    units_json: dict[str, Any] | None = None,
    basis: str = "first_observed",
) -> tuple[LocalRecord, dict[str, bytes]]:
    raw = json.dumps({"symbol": symbol, "date": trade_date, "close": close}).encode("utf-8")
    rh = sha256_hex(raw)
    rec = LocalRecord(
        dataset_id="market_quotes_indices.stock_daily.none",
        table_name="bars_daily",
        source=source,
        upstream_id=f"{source}:{symbol}:{trade_date}",
        raw_hash=rh,
        units_json=_cny_units() if units_json is None else units_json,
        basis=basis,
        available_at=available_at,
        ingested_at=ingested_at,
        historical_pit_verified=historical_pit_verified,
        fields={
            "symbol": symbol,
            "trade_date": trade_date,
            "adjustment": "none",
            "asset_type": "stock",
            "open": close - 5.0,
            "high": close + 5.0,
            "low": close - 10.0,
            "close": close,
            "volume": 10000.0,
            "amount": close * 10000.0,
        },
    )
    return rec, {rh: raw}


# ---------------------------------------------------------------------------
# 1. WorkDisk & Path Security Probes
# ---------------------------------------------------------------------------


def test_workdisk_guard_rejects_symlinks_wrong_uuid_non_apfs_missing_diskutil_and_unmounted(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    clear_workdisk_cache()

    # 1a) Symlinked root and symlinked parent directory
    real_target = tmp_path / "real-target"
    real_target.mkdir()
    sym_root = tmp_path / "sym-root"
    sym_root.symlink_to(real_target)
    with pytest.raises(LocalStoreError) as exc_sym_root:
        verify_workdisk_root(sym_root, require_workdisk=False, min_free_bytes=1)
    assert exc_sym_root.value.code == "aborted_workdisk"
    assert "symlink_not_allowed" in exc_sym_root.value.message

    nested_under_sym = sym_root / "nested" / "market-data"
    with pytest.raises(LocalStoreError) as exc_sym_parent:
        verify_workdisk_root(nested_under_sym, require_workdisk=False, min_free_bytes=1)
    assert exc_sym_parent.value.code == "aborted_workdisk"
    assert "symlink_not_allowed" in exc_sym_parent.value.message

    # 1b) Symlinked partition file & lock file rejected
    store_root = tmp_path / "clean-store"
    store = LocalDataStore(store_root, require_workdisk=False, min_free_bytes=1)
    store.initialize()
    lock_file = WorkDiskLock(store.root).lock_path
    lock_file.unlink(missing_ok=True)
    outside_lock = tmp_path / "outside.lock"
    outside_lock.write_text("", encoding="utf-8")
    lock_file.symlink_to(outside_lock)
    with pytest.raises(LocalStoreError) as exc_lock:
        WorkDiskLock(store_root, timeout_seconds=1.0).acquire()
    assert exc_lock.value.code == "aborted_workdisk"

    # 1c) require_workdisk=True against unmounted / empty dir
    fake_mount = tmp_path.resolve() / "fake-workdisk"
    fake_mount.mkdir(parents=True, exist_ok=True)
    monkeypatch.setattr(workdisk_mod, "WORKDISK_MOUNT_POINT", fake_mount)
    monkeypatch.setattr(workdisk_mod.os.path, "ismount", lambda _p: False)
    with pytest.raises(LocalStoreError) as exc_unmounted:
        verify_workdisk_root(fake_mount / "market-data", require_workdisk=True, min_free_bytes=1)
    assert exc_unmounted.value.code == "aborted_workdisk"
    assert "workdisk_not_mounted" in exc_unmounted.value.message

    # 1d) Mounted, but missing diskutil binary
    monkeypatch.setattr(workdisk_mod.os.path, "ismount", lambda _p: True)
    monkeypatch.setattr(workdisk_mod, "DISKUTIL_BIN", str(tmp_path / "no-diskutil"))
    clear_workdisk_cache()
    with pytest.raises(LocalStoreError) as exc_nodiskutil:
        verify_workdisk_root(fake_mount / "market-data", require_workdisk=True, min_free_bytes=1)
    assert exc_nodiskutil.value.code == "aborted_workdisk"
    assert "diskutil_unavailable" in exc_nodiskutil.value.message

    # 1e) Wrong UUID
    monkeypatch.setattr(workdisk_mod, "DISKUTIL_BIN", "/usr/sbin/diskutil")
    monkeypatch.setattr(
        workdisk_mod,
        "_query_diskutil_plist",
        lambda _mp: {
            "VolumeUUID": "00000000-0000-0000-0000-000000000000",
            "FilesystemType": "apfs",
            "MountPoint": str(fake_mount),
        },
    )
    clear_workdisk_cache()
    with pytest.raises(LocalStoreError) as exc_uuid:
        verify_workdisk_root(fake_mount / "market-data", require_workdisk=True, min_free_bytes=1)
    assert exc_uuid.value.code == "aborted_workdisk"
    assert "workdisk_uuid_mismatch" in exc_uuid.value.message

    # 1f) Non-APFS filesystem
    monkeypatch.setattr(
        workdisk_mod,
        "_query_diskutil_plist",
        lambda _mp: {
            "VolumeUUID": workdisk_mod.WORKDISK_UUID,
            "FilesystemType": "exfat",
            "MountPoint": str(fake_mount),
        },
    )
    clear_workdisk_cache()
    with pytest.raises(LocalStoreError) as exc_fs:
        verify_workdisk_root(fake_mount / "market-data", require_workdisk=True, min_free_bytes=1)
    assert exc_fs.value.code == "aborted_workdisk"
    assert "workdisk_filesystem_not_apfs" in exc_fs.value.message


def test_symlinked_internal_subdirectories_must_be_refused(tmp_path: Path) -> None:
    """Regression probe: symlinked partition/originals subdirs must not allow out-of-root writes."""
    root = tmp_path / "store"
    store = LocalDataStore(root, require_workdisk=False, min_free_bytes=1)
    store.initialize()

    outside = tmp_path / "outside"
    outside.mkdir()
    daily_dir = root / "partitions" / "market_bars" / "daily"
    daily_dir.rmdir()
    daily_dir.symlink_to(outside)

    rec, payloads = _daily_bar()
    with pytest.raises(LocalStoreError) as exc:
        store.commit_batch(
            DATASET_REGISTRY["market_quotes_indices.stock_daily.none"],
            [rec],
            payloads,
            scope_key="600519.SH",
            source="akshare",
        )
    assert exc.value.code == "aborted_workdisk"
    assert list(outside.iterdir()) == []


def test_workdisk_unmount_mid_run_between_chunks_aborts_cleanly(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    fake_mount = tmp_path.resolve() / "workdisk-mount"
    fake_mount.mkdir(parents=True, exist_ok=True)
    store_root = fake_mount / "market-data"

    mounted = True
    monkeypatch.setattr(workdisk_mod, "WORKDISK_MOUNT_POINT", fake_mount)
    monkeypatch.setattr(workdisk_mod.os.path, "ismount", lambda _p: mounted)
    monkeypatch.setattr(
        workdisk_mod,
        "_query_diskutil_plist",
        lambda _mp: {
            "VolumeUUID": workdisk_mod.WORKDISK_UUID,
            "FilesystemType": "apfs",
            "MountPoint": str(fake_mount),
        },
    )
    clear_workdisk_cache()

    store = LocalDataStore(store_root, require_workdisk=True, min_free_bytes=1)
    store.initialize()

    seen_chunks: list[list[str]] = []

    async def ingest_fn(spec, *, source, items, start_date, end_date):
        nonlocal mounted
        seen_chunks.append(list(items))
        rec, payloads = _daily_bar(symbol=items[0], source=source)
        if len(seen_chunks) == 1:
            # Simulate unmount after chunk 1 completes and commits
            return IngestOutcome(
                status="succeeded", records=[rec], raw_payloads=payloads, scope_key=items[0]
            )
        return IngestOutcome(
            status="succeeded", records=[rec], raw_payloads=payloads, scope_key=items[0]
        )

    orig_verify = store.verify_root
    commit_count = 0
    orig_commit = store.commit_batch

    def wrapped_commit(*args, **kwargs):
        nonlocal commit_count, mounted
        res = orig_commit(*args, **kwargs)
        commit_count += 1
        if commit_count == 1:
            mounted = False
            clear_workdisk_cache()
        return res

    monkeypatch.setattr(store, "commit_batch", wrapped_commit)
    assert orig_verify is not None

    engine = LocalSyncEngine(store, ingest_fn=ingest_fn, default_batch_size=1)
    with pytest.raises(LocalStoreError) as exc:
        asyncio.run(
            engine.sync_all(
                datasets=["market_quotes_indices.stock_daily.none"],
                symbols=["600519.SH", "000001.SZ"],
                start_date="2026-03-02",
                end_date="2026-03-02",
            )
        )
    assert exc.value.code == "aborted_workdisk"
    assert seen_chunks == [["600519.SH"]]

    # Re-mount and reconcile interrupted run: chunk 1 remains intact, run becomes aborted
    mounted = True
    clear_workdisk_cache()
    assert store.reconcile_interrupted_runs() == 1
    status = store.status_summary(include_disk_usage=False)
    assert status["recent_runs"][0]["status"] == "aborted"
    assert store.query_records("market_quotes_indices.stock_daily.none").total_count == 1


# ---------------------------------------------------------------------------
# 2. Concurrency & Crash Recovery Probes
# ---------------------------------------------------------------------------


def test_concurrent_sync_engines_and_lock_contention(tmp_path: Path) -> None:
    root = tmp_path / "wd"
    store = LocalDataStore(root, require_workdisk=False, min_free_bytes=1)
    store.initialize()

    async def ingest_a(spec, *, source, items, start_date, end_date):
        recs, payloads = [], {}
        for sym in items:
            r, p = _daily_bar(symbol=sym, source=source, close=100.0)
            recs.append(r)
            payloads.update(p)
        return IngestOutcome(status="succeeded", records=recs, raw_payloads=payloads, scope_key="*")

    e1 = LocalSyncEngine(store, ingest_fn=ingest_a)
    e2 = LocalSyncEngine(store, ingest_fn=ingest_a)

    async def run_both():
        return await asyncio.gather(
            e1.sync_dataset(
                "market_quotes_indices.stock_daily.none",
                symbols=["600519.SH", "000001.SZ"],
                start_date="2026-03-02",
                end_date="2026-03-02",
            ),
            e2.sync_dataset(
                "market_quotes_indices.stock_daily.none",
                symbols=["600519.SH", "300750.SZ"],
                start_date="2026-03-02",
                end_date="2026-03-02",
            ),
        )

    r1, r2 = asyncio.run(run_both())
    assert r1.status in {"succeeded", "unchanged"}
    assert r2.status in {"succeeded", "unchanged"}
    assert store.query_records("market_quotes_indices.stock_daily.none").total_count == 3

    # Lock timeout contention
    with WorkDiskLock(root, timeout_seconds=1.0):
        err_holder: list[LocalStoreError] = []

        def contender() -> None:
            try:
                with WorkDiskLock(root, timeout_seconds=0.05):
                    pass
            except LocalStoreError as exc:
                err_holder.append(exc)

        t = threading.Thread(target=contender)
        t.start()
        t.join(timeout=2.0)
        assert len(err_holder) == 1
        assert err_holder[0].code == "aborted_workdisk"
        assert err_holder[0].message == "workdisk_lock_timeout"


def test_concurrent_ro_reader_while_writer_holds_transaction(tmp_path: Path) -> None:
    root = tmp_path / "wd"
    store = LocalDataStore(root, require_workdisk=False, min_free_bytes=1)
    store.initialize()
    spec = DATASET_REGISTRY["market_quotes_indices.stock_daily.none"]

    # Seed initial committed row
    r1, p1 = _daily_bar(
        symbol="600519.SH",
        trade_date="2026-03-02",
        close=1500.0,
        available_at="2026-03-02T07:05:00Z",
        ingested_at="2026-03-02T07:06:00Z",
        historical_pit_verified=1,
    )
    store.commit_batch(spec, [r1], p1, scope_key="600519.SH", source="akshare")

    part_path = store.partition_path_for(r1)
    writer_in_tx = threading.Event()
    release_writer = threading.Event()
    writer_errors: list[Exception] = []

    def writer_thread() -> None:
        conn = _open_rw_sqlite(part_path)
        try:
            conn.execute("BEGIN IMMEDIATE")
            r2, _ = _daily_bar(
                symbol="600519.SH",
                trade_date="2026-03-03",
                close=1555.0,
                available_at="2026-03-03T07:05:00Z",
                ingested_at="2026-03-03T07:06:00Z",
                historical_pit_verified=1,
            )
            store._upsert_partition_record(conn, r2)
            writer_in_tx.set()
            assert release_writer.wait(timeout=3.0)
            conn.execute("COMMIT")
        except Exception as exc:  # noqa: BLE001
            writer_errors.append(exc)
        finally:
            conn.close()

    t = threading.Thread(target=writer_thread)
    t.start()
    assert writer_in_tx.wait(timeout=2.0)

    # While writer holds BEGIN IMMEDIATE with uncommitted 2026-03-03 row, ?mode=ro reader
    # must NOT block and must ONLY see committed 2026-03-02 row.
    reader = LocalDataReader(
        root,
        enabled=True,
        require_workdisk=False,
        clock=lambda: datetime(2026, 3, 3, 7, 10, tzinfo=UTC),
    )
    t0 = time.monotonic()
    hit_during_tx = reader.read_for_business_query(
        BusinessQuery(
            capability="market_bars",
            parameters={"asset": "600519.SH", "start_date": "2026-03-02", "end_date": "2026-03-03"},
            purpose="display",
            quality="allow_stale",
        )
    )
    elapsed = time.monotonic() - t0
    assert elapsed < 1.0
    assert hit_during_tx is not None
    assert [row["date"] for row in hit_during_tx.rows] == ["2026-03-02"]

    release_writer.set()
    t.join(timeout=2.0)
    assert writer_errors == []

    # After commit, reader immediately sees both rows
    hit_after = reader.read_for_business_query(
        BusinessQuery(
            capability="market_bars",
            parameters={"asset": "600519.SH", "start_date": "2026-03-02", "end_date": "2026-03-03"},
            purpose="display",
            quality="allow_stale",
        )
    )
    assert hit_after is not None
    assert [row["date"] for row in hit_after.rows] == ["2026-03-02", "2026-03-03"]


def test_reconcile_crash_recovery_partition_truth_and_watermark_record_count(
    tmp_path: Path,
) -> None:
    """Crash between step 3 (partition TX) and step 4 (catalog TX) must reconcile & heal counts."""
    root = tmp_path / "wd"
    store = LocalDataStore(root, require_workdisk=False, min_free_bytes=1)
    store.initialize()
    spec = DATASET_REGISTRY["market_quotes_indices.stock_daily.none"]

    rec, payloads = _daily_bar(symbol="600519.SH", trade_date="2026-03-02", close=1510.0)
    run_id = store.start_run(mode="incremental")
    store.save_checkpoint(
        checkpoint_key="cp:crash",
        run_id=run_id,
        dataset_id=spec.dataset_id,
        source="akshare",
        cursor={"next_index": 0},
        status="in_progress",
    )
    # Step 3 succeeds, step 4 skipped (crash), staging file left behind
    store._commit_partition_records_locked(store.partition_path_for(rec), "bars_daily", [rec])
    (store.staging_dir / "leftover.zlib.tmp").write_bytes(b"partial")

    assert store.reconcile_interrupted_runs() == 1
    assert list(store.staging_dir.iterdir()) == []
    cp = store.get_checkpoint("cp:crash")
    assert cp is not None and cp["status"] == "aborted"
    assert store.query_records(spec.dataset_id, symbol="600519.SH").total_count == 1
    assert (
        store.detect_gaps(
            spec.dataset_id,
            "600519.SH",
            [datetime(2026, 3, 2).date()],
            source="akshare",
            record_to_catalog=False,
        ).missing_dates
        == ()
    )

    # Re-run commit_batch: idempotent (unchanged=1) and watermark record_count must reflect partition truth (>= 1)
    batch = store.commit_batch(spec, [rec], payloads, scope_key="600519.SH", source="akshare")
    assert batch.unchanged == 1
    wm = store.get_watermark(spec.dataset_id, "600519.SH", "akshare")
    assert wm is not None
    assert wm["record_count"] >= 1


# ---------------------------------------------------------------------------
# 3. PIT, Timezone & Semantic Bypass Probes
# ---------------------------------------------------------------------------


def test_pit_semantics_timezone_and_bea_boundary_probes(tmp_path: Path) -> None:
    root = tmp_path / "wd"
    store = LocalDataStore(root, require_workdisk=False, min_free_bytes=1)
    store.initialize()
    now = datetime(2026, 3, 2, 8, 5, tzinfo=UTC)

    # 3a) tinysoft daily bars (even if forged with CNY units) rejected for cn_stock_daily_cny_share_v1
    ts_rec, ts_payload = _daily_bar(
        symbol="600519.SH",
        trade_date="2026-03-02",
        source="tinysoft",
        close=1520.0,
        available_at="2026-03-02T08:00:00Z",
        ingested_at="2026-03-02T08:01:00Z",
        historical_pit_verified=1,
        units_json=_cny_units(),
    )
    store.commit_batch(
        DATASET_REGISTRY["market_quotes_indices.stock_daily.none"],
        [ts_rec],
        ts_payload,
        scope_key="600519.SH",
        source="tinysoft",
    )
    reader = LocalDataReader(root, enabled=True, require_workdisk=False, clock=lambda: now)
    assert (
        reader.read_for_business_query(
            BusinessQuery(
                capability="market_bars",
                source="tinysoft",
                allow_fallback=False,
                parameters={
                    "asset": "600519.SH",
                    "asset_type": "stock",
                    "frequency": "daily",
                    "adjustment": "none",
                    "start_date": "2026-03-02",
                    "end_date": "2026-03-02",
                },
                required_semantics="cn_stock_daily_cny_share_v1",
            )
        )
        is None
    )

    # 3b) first_observed (available_at=None) with as_of rejected by Store, Reader, and DataHub
    fo_rec, fo_payload = _daily_bar(
        symbol="000001.SZ",
        trade_date="2026-03-02",
        source="akshare",
        close=11.5,
        available_at=None,
        ingested_at="2026-03-02T08:01:00Z",
        historical_pit_verified=0,
        basis="first_observed",
    )
    store.commit_batch(
        DATASET_REGISTRY["market_quotes_indices.stock_daily.none"],
        [fo_rec],
        fo_payload,
        scope_key="000001.SZ",
        source="akshare",
    )
    assert (
        store.query_records(
            "market_quotes_indices.stock_daily.none",
            symbol="000001.SZ",
            as_of=datetime(2026, 3, 2, 9, 0, tzinfo=UTC),
        ).total_count
        == 0
    )
    assert (
        reader.read_for_business_query(
            BusinessQuery(
                capability="market_bars",
                parameters={
                    "asset": "000001.SZ",
                    "start_date": "2026-03-02",
                    "end_date": "2026-03-02",
                },
                as_of=datetime(2026, 3, 2, 9, 0, tzinfo=UTC),
            )
        )
        is None
    )
    hub = DataHub(Store(tmp_path / "app"), local_reader=reader)
    sid = hub.store.create("fingpt", "pit test")["id"]
    with pytest.raises(StoreError) as exc_pit:
        asyncio.run(
            hub.query(
                sid,
                "pit-1",
                BusinessQuery(
                    capability="market_bars",
                    parameters={
                        "asset": "000001.SZ",
                        "start_date": "2026-03-02",
                        "end_date": "2026-03-02",
                    },
                    as_of=datetime(2026, 3, 2, 9, 0, tzinfo=UTC),
                ),
            )
        )
    assert exc_pit.value.code == "data_pit_unavailable"

    # 3c) macro_series conflicting values at equivalent instant (+08:00 vs Z) -> ambiguous_revision_order
    macro_spec = DATASET_REGISTRY["macro_edb.global_edb"]
    raw_m1 = b'{"v": 1.0}'
    raw_m2 = b'{"v": 2.0}'
    m1 = LocalRecord(
        dataset_id=macro_spec.dataset_id,
        table_name="macro_series",
        source="ext_fred",
        upstream_id="fred:CPI",
        raw_hash=sha256_hex(raw_m1),
        ingested_at="2026-03-02T16:00:00+08:00",
        available_at="2026-03-02T15:00:00+08:00",
        historical_pit_verified=1,
        basis="official_release",
        fields={
            "series_key": "CPI_CONFLICT",
            "reference_period": "2026-02",
            "release_version": "r1",
            "business_date": "2026-02-28",
            "value_num": 1.0,
        },
    )
    m2 = LocalRecord(
        dataset_id=macro_spec.dataset_id,
        table_name="macro_series",
        source="ext_fred",
        upstream_id="fred:CPI",
        raw_hash=sha256_hex(raw_m2),
        ingested_at="2026-03-02T08:00:00Z",
        available_at="2026-03-02T07:00:00Z",
        historical_pit_verified=1,
        basis="official_release",
        fields={
            "series_key": "CPI_CONFLICT",
            "reference_period": "2026-02",
            "release_version": "r2",
            "business_date": "2026-02-28",
            "value_num": 2.0,
        },
    )
    store.commit_batch(
        macro_spec,
        [m1, m2],
        {sha256_hex(raw_m1): raw_m1, sha256_hex(raw_m2): raw_m2},
        scope_key="CPI_CONFLICT",
        source="ext_fred",
    )
    with pytest.raises(LocalStoreError) as exc_ambig:
        store.query_records(
            macro_spec.dataset_id,
            symbol="CPI_CONFLICT",
            as_of=datetime(2026, 3, 2, 10, 0, tzinfo=UTC),
        )
    assert exc_ambig.value.code == "ambiguous_revision_order"

    # 3d) bea_archive boundary window [2024-07-25T12:30Z, 2024-09-26T04:00Z)
    bea_spec = DATASET_REGISTRY["macro_edb.bea_archive"]
    raw_b1 = b'{"release": "adv", "value": 2.8}'
    raw_b2 = b'{"release": "sec", "value": 3.0}'
    b1 = LocalRecord(
        dataset_id=bea_spec.dataset_id,
        table_name="macro_series",
        source="bea_archive",
        upstream_id="bea_official_release_archive",
        raw_hash=sha256_hex(raw_b1),
        ingested_at="2024-07-25T12:35:00Z",
        available_at="2024-07-25T12:30:00Z",
        historical_pit_verified=1,
        basis="official_archived_release",
        fields={
            "series_key": BEA_ARCHIVE_SERIES,
            "reference_period": "2024-06-30",
            "release_version": "2024-07-25",
            "business_date": "2024-06-30",
            "value_num": 2.8,
        },
    )
    b2 = LocalRecord(
        dataset_id=bea_spec.dataset_id,
        table_name="macro_series",
        source="bea_archive",
        upstream_id="bea_official_release_archive",
        raw_hash=sha256_hex(raw_b2),
        ingested_at="2024-08-29T12:35:00Z",
        available_at="2024-08-29T12:30:00Z",
        historical_pit_verified=1,
        basis="official_archived_release",
        fields={
            "series_key": BEA_ARCHIVE_SERIES,
            "reference_period": "2024-06-30",
            "release_version": "2024-08-29",
            "business_date": "2024-06-30",
            "value_num": 3.0,
        },
    )
    store.commit_batch(
        bea_spec,
        [b1, b2],
        {sha256_hex(raw_b1): raw_b1, sha256_hex(raw_b2): raw_b2},
        scope_key=BEA_ARCHIVE_SERIES,
        source="bea_archive",
    )
    assert (
        store.query_records(
            bea_spec.dataset_id,
            symbol=BEA_ARCHIVE_SERIES,
            as_of="2024-07-25T12:29:59Z",
        ).total_count
        == 0
    )
    at_start = store.query_records(
        bea_spec.dataset_id,
        symbol=BEA_ARCHIVE_SERIES,
        as_of="2024-07-25T12:30:00Z",
    )
    assert at_start.total_count == 1 and at_start.records[0]["value_num"] == 2.8
    before_end = store.query_records(
        bea_spec.dataset_id,
        symbol=BEA_ARCHIVE_SERIES,
        as_of="2024-09-26T03:59:59Z",
    )
    assert before_end.total_count == 1 and before_end.records[0]["value_num"] == 3.0
    assert (
        store.query_records(
            bea_spec.dataset_id,
            symbol=BEA_ARCHIVE_SERIES,
            as_of="2024-09-26T04:00:00Z",
        ).total_count
        == 0
    )
    assert (
        reader.read_for_business_query(
            BusinessQuery(
                capability="factor_macro",
                source="bea_archive",
                parameters={"series": BEA_ARCHIVE_SERIES},
                as_of="2024-09-26T04:00:00Z",
            )
        )
        is None
    )

    # 3e) Equivalent timezone offsets (+08:00 vs Z) across batches deduplicate with same record_hash
    min_spec = DATASET_REGISTRY["market_quotes_indices.stock_minute.1m.none"]
    raw_min = b'{"bar": 1}'
    rh_min = sha256_hex(raw_min)
    bar_sh = LocalRecord(
        dataset_id=min_spec.dataset_id,
        table_name="bars_minute",
        source="akshare_minute",
        upstream_id="ak:min",
        raw_hash=rh_min,
        ingested_at="2026-03-02T09:35:00+08:00",
        available_at="2026-03-02T09:32:00+08:00",
        historical_pit_verified=1,
        fields={
            "symbol": "600519.SH",
            "bar_ts": "2026-03-02T09:31:00+08:00",
            "cycle": "1m",
            "adjustment": "none",
            "close": 1520.0,
        },
    )
    bar_utc = LocalRecord(
        dataset_id=min_spec.dataset_id,
        table_name="bars_minute",
        source="akshare_minute",
        upstream_id="ak:min",
        raw_hash=rh_min,
        ingested_at="2026-03-02T02:00:00Z",
        available_at="2026-03-02T01:32:00Z",
        historical_pit_verified=1,
        fields={
            "symbol": "600519.SH",
            "bar_ts": "2026-03-02T01:31:00Z",
            "cycle": "1m",
            "adjustment": "none",
            "close": 1520.0,
        },
    )
    assert bar_sh.record_hash == bar_utc.record_hash
    assert bar_sh.primary_key_tuple() == bar_utc.primary_key_tuple()
    b_res1 = store.commit_batch(
        min_spec, [bar_sh], {rh_min: raw_min}, scope_key="600519.SH", source="akshare_minute"
    )
    b_res2 = store.commit_batch(
        min_spec, [bar_utc], {rh_min: raw_min}, scope_key="600519.SH", source="akshare_minute"
    )
    assert b_res1.inserted == 1
    assert b_res2.inserted == 0 and b_res2.updated == 0 and b_res2.unchanged == 1


def test_datahub_revocation_and_config_digest_change_must_not_serve_stale_local_hit(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Regression probe: DataHub must reject/miss local store when source config digest changes."""
    app_store = Store(tmp_path / "app")
    wd_store = LocalDataStore(tmp_path / "wd", require_workdisk=False, min_free_bytes=1)
    wd_store.initialize()

    reader = LocalDataReader(
        wd_store.root,
        enabled=True,
        require_workdisk=False,
        clock=lambda: datetime(2026, 3, 2, 8, 5, tzinfo=UTC),
    )
    hub = DataHub(app_store, local_reader=reader)
    hub.connections.keyring = _MemoryVault()
    hub.connections.save_source("ext_finance_mcp", {"api_key": "token-v1"})

    rec, payloads = _daily_bar(
        symbol="600519.SH",
        trade_date="2026-03-02",
        source="ext_finance_mcp",
        close=1530.0,
        available_at="2026-03-02T08:00:00Z",
        ingested_at="2026-03-02T08:01:00Z",
        historical_pit_verified=1,
    )
    wd_store.commit_batch(
        DATASET_REGISTRY["market_quotes_indices.stock_daily.none"],
        [rec],
        payloads,
        scope_key="600519.SH",
        source="ext_finance_mcp",
    )

    sid = app_store.create("fingpt", "digest test")["id"]
    query = BusinessQuery(
        capability="market_bars",
        source="ext_finance_mcp",
        allow_fallback=False,
        parameters={
            "asset": "600519.SH",
            "asset_type": "stock",
            "frequency": "daily",
            "adjustment": "none",
            "start_date": "2026-03-02",
            "end_date": "2026-03-02",
        },
        required_semantics="cn_stock_daily_cny_share_v1",
    )

    hit1 = asyncio.run(hub.query(sid, "call-1", query))
    assert hit1["sample"][0]["close"] == 1530.0

    # Rotate configuration: source_configuration_digest changes -> local store hit from old config MUST miss!
    digest_before = hub.source_configuration_digest("ext_finance_mcp")
    hub.connections.save_source("ext_finance_mcp", {"api_key": "token-v2"})
    digest_after = hub.source_configuration_digest("ext_finance_mcp")
    assert digest_before != digest_after

    live_called = False

    async def fake_live(*_args, **_kwargs):
        nonlocal live_called
        live_called = True
        raise StoreError("live_invoked_on_miss", "live_invoked_on_miss", 503)

    monkeypatch.setattr(hub, "_fetch_with_execution_health", fake_live)

    with pytest.raises(StoreError):
        asyncio.run(hub.query(sid, "call-2", query))
    assert live_called is True


# ---------------------------------------------------------------------------
# 4. HTTP & CLI Edge Cases
# ---------------------------------------------------------------------------


def test_http_sync_and_gaps_edge_cases(tmp_path: Path) -> None:
    wd_store = LocalDataStore(tmp_path / "wd", require_workdisk=False, min_free_bytes=1)
    wd_store.initialize()
    reader = LocalDataReader(wd_store.root, enabled=True, require_workdisk=False)
    scheduler = LocalSyncScheduler(LocalSyncEngine(wd_store))
    svc = ResearchService(
        _NoopNative(),
        Store(tmp_path / "svc"),
        mcp_keyring_backend=_MemoryVault(),
        delivery_keyring_backend=_MemoryVault(),
        local_reader=reader,
        local_sync=scheduler,
    )
    app = create_app(svc)

    with TestClient(app) as client:
        # Missing X-Research-User-Action
        assert (
            client.post("/api/research/data/local-store/sync", json={"dry_run": True}).status_code
            == 403
        )

        # Oversized (>16 KiB) JSON body
        big = json.dumps(
            {
                "datasets": ["market_quotes_indices.stock_daily.none"],
                "symbols": ["600519.SH"] * 2000,
            }
        )
        assert len(big.encode("utf-8")) > 16 * 1024
        assert (
            client.post(
                "/api/research/data/local-store/sync",
                headers={"X-Research-User-Action": "?1", "Content-Type": "application/json"},
                content=big,
            ).status_code
            == 413
        )

        # Path traversal / unknown dataset_id in gaps & sync
        assert (
            client.get(
                "/api/research/data/local-store/datasets/..%2F..%2Fetc%2Fpasswd/gaps"
            ).status_code
            == 404
        )
        assert (
            client.get(
                "/api/research/data/local-store/datasets/nonexistent.dataset/gaps"
            ).status_code
            == 404
        )
        assert (
            client.post(
                "/api/research/data/local-store/sync",
                headers={"X-Research-User-Action": "?1"},
                json={"datasets": ["../etc/passwd"], "dry_run": True},
            ).status_code
            == 422
        )

        # Invalid calendar date & inverted date range MUST be rejected with 422 (even when dry_run=False)
        r_bad_date = client.post(
            "/api/research/data/local-store/sync",
            headers={"X-Research-User-Action": "?1"},
            json={
                "datasets": ["market_quotes_indices.stock_daily.none"],
                "start_date": "2026-02-30",
                "end_date": "2026-03-01",
                "dry_run": False,
            },
        )
        assert r_bad_date.status_code == 422

        r_inv_range = client.post(
            "/api/research/data/local-store/sync",
            headers={"X-Research-User-Action": "?1"},
            json={
                "datasets": ["market_quotes_indices.stock_daily.none"],
                "start_date": "2026-03-10",
                "end_date": "2026-03-01",
                "dry_run": True,
            },
        )
        assert r_inv_range.status_code == 422

    # service_only=True denies all /api/research/data/local-store/* routes
    svc_only = ResearchService(
        _NoopNative(),
        Store(tmp_path / "svc-only"),
        mcp_keyring_backend=_MemoryVault(),
        delivery_keyring_backend=_MemoryVault(),
        local_reader=reader,
    )
    svc_only.service_only = True
    with TestClient(create_app(svc_only)) as so_client:
        assert so_client.get("/api/research/data/local-store/status").status_code == 403
        assert (
            so_client.get(
                "/api/research/data/local-store/datasets/market_quotes_indices.stock_daily.none/gaps"
            ).status_code
            == 403
        )
        assert (
            so_client.post(
                "/api/research/data/local-store/sync",
                headers={"X-Research-User-Action": "?1"},
                json={"dry_run": True},
            ).status_code
            == 403
        )


def test_cli_local_data_json_cleanliness_in_fresh_subprocess(tmp_path: Path) -> None:
    """Regression probe: standalone `rwb local-data ... --json` must emit pure JSON to stdout."""
    cli_root = tmp_path / "cli-store"
    proc = subprocess.run(
        [
            sys.executable,
            "-m",
            "app.cli.main",
            "local-data",
            "init",
            "--root",
            str(cli_root),
            "--no-require-workdisk",
            "--json",
        ],
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 0, proc.stderr
    parsed = json.loads(proc.stdout)
    assert parsed["verified"] is True

    runner = CliRunner()
    res_bad = runner.invoke(
        cli,
        [
            "local-data",
            "gaps",
            "--root",
            str(cli_root),
            "--no-require-workdisk",
            "--dataset",
            "market_quotes_indices.stock_daily.none",
            "--symbol",
            "600519.SH",
            "--detect",
            "--start-date",
            "2026-03-10",
            "--end-date",
            "2026-03-01",
            "--json",
        ],
    )
    assert res_bad.exit_code != 0
    assert json.loads(res_bad.output)["ok"] is False

    res_naive_as_of = runner.invoke(
        cli,
        [
            "local-data",
            "read",
            "--root",
            str(cli_root),
            "--no-require-workdisk",
            "--dataset",
            "market_quotes_indices.stock_daily.none",
            "--as-of",
            "2026-03-02T09:00:00",
            "--json",
        ],
    )
    assert res_naive_as_of.exit_code != 0
    assert json.loads(res_naive_as_of.output)["error"]["code"] == "invalid_record"

    res_nonexistent_read = runner.invoke(
        cli,
        [
            "local-data",
            "read",
            "--root",
            str(cli_root),
            "--no-require-workdisk",
            "--dataset",
            "nonexistent.dataset",
            "--json",
        ],
    )
    assert res_nonexistent_read.exit_code == 0
    assert json.loads(res_nonexistent_read.output)["total_count"] == 0


# ---------------------------------------------------------------------------
# 5. Additional Gate 2 Reviewer Regression Probes
# ---------------------------------------------------------------------------


def test_akshare_minute_numpy_nan_and_naive_timestamp_normalizes() -> None:
    """akshare_minute DataFrame with np.float64, np.nan, and naive pd.Timestamp must normalize."""

    class _FakeAkSdk:
        @staticmethod
        def stock_zh_a_hist_min_em(**_kwargs):
            return pd.DataFrame(
                [
                    {
                        "时间": pd.Timestamp("2026-03-02 09:31:00"),
                        "开盘": np.float64(1520.0),
                        "最高": np.float64(1522.5),
                        "最低": np.float64(1519.0),
                        "收盘": np.float64(1521.0),
                        "成交量": np.float64(1000.0),
                        "成交额": np.float64(1521000.0),
                        "均价": np.nan,
                    }
                ]
            )

    spec = DATASET_REGISTRY["market_quotes_indices.stock_minute.1m.none"]
    outcome = asyncio.run(
        ingest_dataset(
            spec,
            source="akshare_minute",
            items=["600519.SH"],
            start_date="2026-03-02",
            end_date="2026-03-02",
            ak_sdk=_FakeAkSdk(),
        )
    )
    assert outcome.status == "succeeded"
    assert len(outcome.records) == 1
    assert outcome.records[0].fields["close"] == 1521.0
    assert outcome.records[0].fields["vwap"] is None


def test_explicit_single_source_isolation_and_unsupported_source_rejection(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Explicit single-source selection must not scrape other sources or mislabel Eastmoney rows."""
    fetched_sources: list[str] = []

    async def fake_datahub_fetch(query_obj, **_kwargs):
        src = getattr(query_obj, "source", "unknown")
        fetched_sources.append(src)
        if src == "cls":
            return Result(
                provider_id="cls",
                rows=[{"id": "1", "title": "CLS msg", "published_at": "2026-03-02T08:00:00+08:00"}],
                fields={},
                raw=[b"{}"],
                source_url="https://cls.example",
                status="complete",
            )
        if src == "ext_wallstreetcn":
            return Result(
                provider_id="ext_wallstreetcn",
                rows=[
                    {"id": "2", "title": "WSCN msg", "published_at": "2026-03-02T08:00:00+08:00"}
                ],
                fields={},
                raw=[b"{}"],
                source_url="https://wscn.example",
                status="complete",
            )
        if src == "ext_nyfed":
            return Result(
                provider_id="ext_nyfed",
                rows=[{"effectiveDate": "2026-03-02", "percentRate": 4.33, "type": "EFFR"}],
                fields={},
                raw=[b"{}"],
                source_url="https://nyfed.example",
                status="complete",
            )
        raise AssertionError(f"unexpected source scraped: {src}")

    monkeypatch.setattr(ingestors_mod, "datahub_fetch", fake_datahub_fetch)
    monkeypatch.setattr(ingestors_mod, "_check_source_readiness", lambda _src, _conn=None: None)

    # 2a) news_telegraph with explicit source="cls" or source="ext_wallstreetcn" (items=None)
    fetched_sources.clear()
    out_cls = asyncio.run(
        ingest_dataset(DATASET_REGISTRY["news_text_kb.news_telegraph"], source="cls")
    )
    assert out_cls.status == "succeeded"
    assert fetched_sources == ["cls"]

    fetched_sources.clear()
    out_wscn = asyncio.run(
        ingest_dataset(DATASET_REGISTRY["news_text_kb.news_telegraph"], source="ext_wallstreetcn")
    )
    assert out_wscn.status == "succeeded"
    assert fetched_sources == ["ext_wallstreetcn"]

    # 2b) global_edb with explicit source="ext_nyfed" (items=None) must only hit ext_nyfed
    fetched_sources.clear()
    out_nyfed = asyncio.run(
        ingest_dataset(
            DATASET_REGISTRY["macro_edb.global_edb"],
            source="ext_nyfed",
            start_date="2026-03-01",
            end_date="2026-03-02",
        )
    )
    assert out_nyfed.status == "succeeded"
    assert fetched_sources == ["ext_nyfed"]

    # 2c) market_overview and fund_nav must reject unsupported caller sources without mislabeling Eastmoney
    class _FailIfCalledMarketProvider:
        def __init__(self, *args, **kwargs) -> None:
            raise AssertionError("MarketProvider should not be invoked for unsupported source")

    monkeypatch.setattr(ingestors_mod, "MarketProvider", _FailIfCalledMarketProvider)
    try:
        out_mo = asyncio.run(
            ingest_dataset(
                DATASET_REGISTRY["market_quotes_indices.market_overview"],
                source="baostock",
                items=["quotes"],
            )
        )
        assert out_mo.records == []
        assert out_mo.status != "succeeded"
    except LocalStoreError:
        pass

    fetched_sources.clear()
    try:
        out_fn = asyncio.run(
            ingest_dataset(
                DATASET_REGISTRY["financials_fundamentals.fund_nav"],
                source="akshare",
                items=["510300"],
            )
        )
        assert out_fn.records == []
        assert out_fn.status != "succeeded"
        assert fetched_sources == []
    except LocalStoreError:
        assert fetched_sources == []


def test_reader_rejects_weekly_monthly_and_separates_wgc_datasets(tmp_path: Path) -> None:
    """LocalDataReader must not return daily bars for weekly/monthly queries, and must isolate WGC datasets."""
    root = tmp_path / "wd"
    store = LocalDataStore(root, require_workdisk=False, min_free_bytes=1)
    store.initialize()
    now = datetime(2026, 3, 2, 8, 5, tzinfo=UTC)

    rec, payloads = _daily_bar(
        symbol="600519.SH",
        trade_date="2026-03-02",
        source="akshare",
        close=1520.0,
        available_at="2026-03-02T08:00:00Z",
        ingested_at="2026-03-02T08:01:00Z",
        historical_pit_verified=1,
    )
    store.commit_batch(
        DATASET_REGISTRY["market_quotes_indices.stock_daily.none"],
        [rec],
        payloads,
        scope_key="600519.SH",
        source="akshare",
    )

    macro_spec = DATASET_REGISTRY["macro_edb.global_edb"]
    raw_h = b'{"holdings": 3100.0}'
    raw_f = b'{"flows": 25.0}'
    wgc_h = LocalRecord(
        dataset_id=macro_spec.dataset_id,
        table_name="macro_series",
        source="ext_wgc",
        upstream_id="ext_wgc:etf-holdings",
        raw_hash=sha256_hex(raw_h),
        ingested_at="2026-03-02T08:01:00Z",
        available_at="2026-03-02T08:00:00Z",
        historical_pit_verified=1,
        fields={
            "series_key": "ext_wgc:etf-holdings",
            "reference_period": "2026-02#0",
            "release_version": "v1",
            "business_date": "2026-02-28",
            "value_num": 3100.0,
            "payload_json": {"holdings": 3100.0},
        },
    )
    wgc_f = LocalRecord(
        dataset_id=macro_spec.dataset_id,
        table_name="macro_series",
        source="ext_wgc",
        upstream_id="ext_wgc:etf-flows",
        raw_hash=sha256_hex(raw_f),
        ingested_at="2026-03-02T08:01:00Z",
        available_at="2026-03-02T08:00:00Z",
        historical_pit_verified=1,
        fields={
            "series_key": "ext_wgc:etf-flows",
            "reference_period": "2026-02#0",
            "release_version": "v1",
            "business_date": "2026-02-28",
            "value_num": 25.0,
            "payload_json": {"flows": 25.0},
        },
    )
    store.commit_batch(
        macro_spec,
        [wgc_h, wgc_f],
        {sha256_hex(raw_h): raw_h, sha256_hex(raw_f): raw_f},
        scope_key="*",
        source="ext_wgc",
    )

    reader = LocalDataReader(root, enabled=True, require_workdisk=False, clock=lambda: now)

    for freq in ("weekly", "monthly"):
        assert (
            reader.read_for_business_query(
                BusinessQuery(
                    capability="market_bars",
                    parameters={
                        "asset": "600519.SH",
                        "asset_type": "stock",
                        "frequency": freq,
                        "start_date": "2026-03-02",
                        "end_date": "2026-03-02",
                    },
                    purpose="display",
                    quality="allow_stale",
                )
            )
            is None
        )

    hit_h = reader.read_for_business_query(
        BusinessQuery(
            capability="external_data",
            source="ext_wgc",
            parameters={"dataset": "etf-holdings"},
            purpose="display",
            quality="allow_stale",
        )
    )
    assert hit_h is not None
    assert len(hit_h.rows) == 1
    assert hit_h.rows[0].get("holdings") == 3100.0

    hit_f = reader.read_for_business_query(
        BusinessQuery(
            capability="external_data",
            source="ext_wgc",
            parameters={"dataset": "etf-flows"},
            purpose="display",
            quality="allow_stale",
        )
    )
    assert hit_f is not None
    assert len(hit_f.rows) == 1
    assert hit_f.rows[0].get("flows") == 25.0


def test_datahub_without_warehouse_allows_local_storage_read_bea_pit(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """DataHub(warehouse=None, local_reader=...) must allow storage_read=True PIT queries (bea_archive)."""
    app_store = Store(tmp_path / "app")
    wd_store = LocalDataStore(tmp_path / "wd", require_workdisk=False, min_free_bytes=1)
    wd_store.initialize()

    bea_spec = DATASET_REGISTRY["macro_edb.bea_archive"]
    raw_b1 = b'{"release": "adv", "value": 2.8}'
    rec_b1 = LocalRecord(
        dataset_id=bea_spec.dataset_id,
        table_name="macro_series",
        source="bea_archive",
        upstream_id="bea_official_release_archive",
        raw_hash=sha256_hex(raw_b1),
        ingested_at="2024-07-25T12:35:00Z",
        available_at="2024-07-25T12:30:00Z",
        historical_pit_verified=1,
        basis="official_archived_release",
        fields={
            "series_key": BEA_ARCHIVE_SERIES,
            "reference_period": "2024-06-30",
            "release_version": "2024-07-25",
            "business_date": "2024-06-30",
            "value_num": 2.8,
            "payload_json": {
                "series": BEA_ARCHIVE_SERIES,
                "report_period": "2024-06-30",
                "release_id": "2024-07-25",
                "published_at": "2024-07-25T12:30:00+00:00",
                "value": 2.8,
            },
        },
    )
    wd_store.commit_batch(
        bea_spec,
        [rec_b1],
        {sha256_hex(raw_b1): raw_b1},
        scope_key=BEA_ARCHIVE_SERIES,
        source="bea_archive",
    )

    reader = LocalDataReader(wd_store.root, enabled=True, require_workdisk=False)
    hub = DataHub(app_store, warehouse=None, local_reader=reader)
    sid = app_store.create("fingpt", "bea pit")["id"]

    async def fail_live(*_args, **_kwargs):
        raise AssertionError("live provider should not be called for bea_archive local PIT hit")

    monkeypatch.setattr(hub, "_fetch_with_execution_health", fail_live)

    res = asyncio.run(
        hub.query(
            sid,
            "bea-pit-1",
            BusinessQuery(
                capability="factor_macro",
                source="bea_archive",
                parameters={
                    "series": BEA_ARCHIVE_SERIES,
                    "start_date": "2024-06-30",
                    "end_date": "2024-06-30",
                },
                as_of=datetime(2024, 8, 1, 0, 0, tzinfo=UTC),
            ),
        )
    )
    assert res["provider"] == "bea_archive"
    assert res["sample"][0]["value"] == 2.8


def test_http_post_sync_sets_resident_local_data_sync_active_while_running(tmp_path: Path) -> None:
    """While POST /api/research/data/local-store/sync runs, GET /api/research/resident must show active=True."""
    wd_store = LocalDataStore(tmp_path / "wd", require_workdisk=False, min_free_bytes=1)
    wd_store.initialize()
    sync_entered = threading.Event()
    release_sync = threading.Event()

    async def slow_ingest(spec, *, source, items, start_date, end_date):
        sync_entered.set()
        await asyncio.to_thread(release_sync.wait, 5.0)
        return IngestOutcome(status="unchanged", scope_key="*")

    engine = LocalSyncEngine(wd_store, ingest_fn=slow_ingest)
    scheduler = LocalSyncScheduler(engine, interval_seconds=300.0)
    reader = LocalDataReader(wd_store.root, enabled=True, require_workdisk=False)
    svc = ResearchService(
        _NoopNative(),
        Store(tmp_path / "svc"),
        mcp_keyring_backend=_MemoryVault(),
        delivery_keyring_backend=_MemoryVault(),
        local_reader=reader,
        local_sync=scheduler,
    )

    with TestClient(create_app(svc)) as client:
        sync_resp_holder: list[Any] = []

        def run_post_sync() -> None:
            resp = client.post(
                "/api/research/data/local-store/sync",
                headers={"X-Research-User-Action": "?1"},
                json={"datasets": ["market_quotes_indices.stock_daily.none"], "dry_run": False},
            )
            sync_resp_holder.append(resp)

        t = threading.Thread(target=run_post_sync)
        t.start()
        try:
            assert sync_entered.wait(timeout=3.0)
            resident_during = client.get("/api/research/resident")
            assert resident_during.status_code == 200
            assert resident_during.json()["activity_witness"]["checks"]["local_data_sync"] is True
        finally:
            release_sync.set()
            t.join(timeout=5.0)

        assert len(sync_resp_holder) == 1
        assert sync_resp_holder[0].status_code == 200
        resident_after = client.get("/api/research/resident")
        assert resident_after.status_code == 200
        assert resident_after.json()["activity_witness"]["checks"]["local_data_sync"] is False
