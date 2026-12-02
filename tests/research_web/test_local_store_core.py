"""Unit tests for M1 local_store: estimation, WorkDisk guard, and crash-safe SQLite store."""

from __future__ import annotations

import os
import plistlib
import sqlite3
import subprocess
from datetime import UTC, date, datetime, timedelta
from pathlib import Path

import pytest

from app.research_web.local_store import (
    BEA_ARCHIVE_SERIES,
    DEFAULT_WORKDISK_ROOT,
    WORKDISK_UUID,
    DatasetSyncSpec,
    LocalDataStore,
    LocalRecord,
    LocalStoreError,
    WorkDiskLock,
    clear_workdisk_cache,
    compute_record_hash,
    estimate_storage_footprint,
    resolve_local_store_root,
    sha256_hex,
    verify_workdisk_root,
)
from app.research_web.local_store import workdisk as workdisk_mod


def _make_raw(payload: bytes) -> tuple[str, dict[str, bytes]]:
    h = sha256_hex(payload)
    return h, {h: payload}


def _daily_spec(dataset_id: str = "market_quotes_indices.stock_daily.none") -> DatasetSyncSpec:
    return DatasetSyncSpec(
        dataset_id=dataset_id,
        category="market_quotes_indices",
        cadence="daily",
        default_source="akshare",
        adjustment="none",
        frequency="daily",
        units_json='{"price":"CNY","volume":"share","amount":"CNY"}',
        basis="vendor_native",
        partition_strategy="bars_daily:year",
        table_name="bars_daily",
    )


def test_storage_estimation_matches_documented_baseline():
    est = estimate_storage_footprint()
    assert len(est.categories) == 8
    assert 20.0 <= est.full_1y_gb[0] <= 24.0
    assert 29.0 <= est.full_1y_gb[1] <= 33.0
    assert 105.0 <= est.full_5y_gb[0] <= 115.0
    assert 148.0 <= est.full_5y_gb[1] <= 160.0
    assert 215.0 <= est.full_10y_gb[0] <= 230.0
    assert 295.0 <= est.full_10y_gb[1] <= 315.0

    assert 2.8 <= est.lightweight_1y_gb[0] <= 3.6
    assert 5.5 <= est.lightweight_1y_gb[1] <= 6.5
    assert 28.0 <= est.lightweight_10y_gb[0] <= 35.0
    assert 55.0 <= est.lightweight_10y_gb[1] <= 65.0

    assert 5.0 <= est.full_10y_pct_of_free[0] <= 6.5
    assert 7.0 <= est.full_10y_pct_of_free[1] <= 8.5
    assert est.lightweight_10y_pct_of_free[1] < 1.7

    doc_path = Path(__file__).resolve().parents[2] / "docs" / "research-web-storage-estimation.md"
    doc_text = doc_path.read_text(encoding="utf-8")
    assert WORKDISK_UUID in doc_text
    assert "5,580" in doc_text
    assert "242" in doc_text
    assert "241" in doc_text
    assert "4.1 TB" in doc_text
    assert "3.9 TB" in doc_text
    assert f"{est.full_1y_gb[0]:.2f}–{est.full_1y_gb[1]:.2f} GB" in doc_text
    assert f"{est.full_10y_gb[0]:.2f}–{est.full_10y_gb[1]:.2f} GB" in doc_text
    assert f"{est.lightweight_1y_gb[0]:.2f}–{est.lightweight_1y_gb[1]:.2f} GB" in doc_text
    assert f"{est.lightweight_5y_gb[0]:.2f}–{est.lightweight_5y_gb[1]:.2f} GB" in doc_text
    assert f"{est.lightweight_10y_gb[0]:.2f}–{est.lightweight_10y_gb[1]:.2f} GB" in doc_text


def test_resolve_root_env_and_default(monkeypatch, tmp_path):
    monkeypatch.delenv("RWB_LOCAL_DATA_ROOT", raising=False)
    assert resolve_local_store_root() == DEFAULT_WORKDISK_ROOT

    custom = tmp_path / "custom-store"
    monkeypatch.setenv("RWB_LOCAL_DATA_ROOT", str(custom))
    assert resolve_local_store_root() == Path(os.path.abspath(custom))
    assert resolve_local_store_root(tmp_path / "explicit") == Path(
        os.path.abspath(tmp_path / "explicit")
    )


def test_workdisk_verification_refuses_all_failure_modes(monkeypatch, tmp_path):
    clear_workdisk_cache()

    # 1. Non-WorkDisk tmp_path succeeds without calling diskutil
    def fail_if_called(*_args, **_kwargs):
        raise AssertionError("diskutil must not be called for non-WorkDisk path")

    monkeypatch.setattr(subprocess, "run", fail_if_called)
    status = verify_workdisk_root(tmp_path / "local-store", min_free_bytes=1024)
    assert status.verified is True
    assert status.is_workdisk_required is False

    # 2. Symlink in path or parent is refused
    real_dir = tmp_path / "real_dir"
    real_dir.mkdir()
    sym_dir = tmp_path / "sym_dir"
    sym_dir.symlink_to(real_dir, target_is_directory=True)
    with pytest.raises(LocalStoreError) as exc_info:
        verify_workdisk_root(sym_dir / "child", require_workdisk=False, min_free_bytes=1024)
    assert exc_info.value.code == "aborted_workdisk"
    assert "symlink" in exc_info.value.message

    # 3. Insufficient free space is refused
    with pytest.raises(LocalStoreError) as low_exc:
        verify_workdisk_root(
            tmp_path / "low-space",
            require_workdisk=False,
            min_free_bytes=10**18,
        )
    assert low_exc.value.code == "aborted_workdisk"
    assert "insufficient_free_space" in low_exc.value.message

    # 4. require_workdisk=True refuses missing mount point
    fake_mount = tmp_path / "missing-workdisk"
    monkeypatch.setattr(workdisk_mod, "WORKDISK_MOUNT_POINT", fake_mount)
    with pytest.raises(LocalStoreError) as miss_exc:
        verify_workdisk_root(tmp_path / "any", require_workdisk=True, min_free_bytes=1024)
    assert miss_exc.value.code == "aborted_workdisk"
    assert "workdisk_mount_missing" in miss_exc.value.message

    # 5. require_workdisk=True refuses non-mount directory
    fake_mount.mkdir()
    monkeypatch.setattr(os.path, "ismount", lambda p: False)
    with pytest.raises(LocalStoreError) as not_mnt:
        verify_workdisk_root(tmp_path / "any", require_workdisk=True, min_free_bytes=1024)
    assert not_mnt.value.code == "aborted_workdisk"
    assert "workdisk_not_mounted" in not_mnt.value.message

    # 6. require_workdisk=True refuses missing diskutil binary
    monkeypatch.setattr(os.path, "ismount", lambda p: str(p) == str(fake_mount))

    def missing_diskutil(*_args, **_kwargs):
        raise FileNotFoundError("no diskutil")

    monkeypatch.setattr(subprocess, "run", missing_diskutil)
    with pytest.raises(LocalStoreError) as no_bin:
        verify_workdisk_root(tmp_path / "any", require_workdisk=True, min_free_bytes=1024)
    assert no_bin.value.code == "aborted_workdisk"
    assert "diskutil_unavailable" in no_bin.value.message

    # 7. Wrong UUID / non-APFS / wrong MountPoint refused
    def make_plist_runner(uuid_val: str, fs_val: str, mount_val: str):
        payload = plistlib.dumps(
            {
                "VolumeUUID": uuid_val,
                "FilesystemType": fs_val,
                "MountPoint": mount_val,
            }
        )

        class _Proc:
            returncode = 0
            stdout = payload

        return lambda *_args, **_kwargs: _Proc()

    monkeypatch.setattr(
        subprocess,
        "run",
        make_plist_runner("00000000-0000-0000-0000-000000000000", "apfs", str(fake_mount)),
    )
    with pytest.raises(LocalStoreError) as bad_uuid:
        verify_workdisk_root(tmp_path / "any", require_workdisk=True, min_free_bytes=1024)
    assert bad_uuid.value.code == "aborted_workdisk"
    assert "workdisk_uuid_mismatch" in bad_uuid.value.message

    monkeypatch.setattr(
        subprocess, "run", make_plist_runner(WORKDISK_UUID, "exfat", str(fake_mount))
    )
    with pytest.raises(LocalStoreError) as bad_fs:
        verify_workdisk_root(tmp_path / "any", require_workdisk=True, min_free_bytes=1024)
    assert bad_fs.value.code == "aborted_workdisk"
    assert "workdisk_filesystem_not_apfs" in bad_fs.value.message

    # 8. Valid WorkDisk verification + TTL cache behavior
    calls = 0

    def counting_valid_runner(*_args, **_kwargs):
        nonlocal calls
        calls += 1
        return make_plist_runner(WORKDISK_UUID, "apfs", str(fake_mount))()

    monkeypatch.setattr(subprocess, "run", counting_valid_runner)
    clear_workdisk_cache()
    s1 = verify_workdisk_root(
        tmp_path / "any", require_workdisk=True, min_free_bytes=1024, use_cache=True
    )
    s2 = verify_workdisk_root(
        tmp_path / "any", require_workdisk=True, min_free_bytes=1024, use_cache=True
    )
    s3 = verify_workdisk_root(
        tmp_path / "any", require_workdisk=True, min_free_bytes=1024, use_cache=False
    )
    assert s1.verified is True and s1.from_cache is False
    assert s2.verified is True and s2.from_cache is True
    assert s3.verified is True and s3.from_cache is False
    assert calls == 2


def test_workdisk_lock_exclusivity_and_preservation(tmp_path):
    lock_root = tmp_path / "locked"
    lock_root.mkdir()
    with WorkDiskLock(lock_root, timeout_seconds=1.0):
        assert (lock_root / ".lock").exists()
        with (
            pytest.raises(LocalStoreError) as exc_info,
            WorkDiskLock(lock_root, timeout_seconds=0.05),
        ):
            pass
        assert exc_info.value.code == "aborted_workdisk"
    # Lock file must NOT be deleted after release
    assert (lock_root / ".lock").exists()


def test_commit_and_query_all_four_categories_and_idempotency(tmp_path):
    store = LocalDataStore(tmp_path / "store", require_workdisk=False, min_free_bytes=1024)
    init_status = store.initialize()
    assert init_status.verified is True
    assert init_status.manifest_store_id

    ingested_1 = datetime(2026, 12, 1, 8, 0, tzinfo=UTC)
    ingested_2 = datetime(2026, 12, 2, 8, 0, tzinfo=UTC)

    # Category 1a: bars_daily
    raw_hash, payloads = _make_raw(b'{"symbol":"600519.SH","close":1500.5}')
    daily_spec = _daily_spec()
    daily_rec = LocalRecord(
        dataset_id=daily_spec.dataset_id,
        table_name="bars_daily",
        source="akshare",
        upstream_id="akshare:stock_zh_a_hist",
        raw_hash=raw_hash,
        ingested_at=ingested_1,
        units_json=daily_spec.units_json,
        basis="vendor_native",
        available_at=None,
        historical_pit_verified=0,
        fields={
            "symbol": "600519.SH",
            "trade_date": date(2026, 12, 1),
            "adjustment": "none",
            "asset_type": "stock",
            "open": 1495.0,
            "high": 1505.0,
            "low": 1490.0,
            "close": 1500.5,
            "volume": 20000.0,
            "amount": 30010000.0,
            "turnover_rate_pct": 0.12,
        },
    )
    res1 = store.commit_batch(
        daily_spec, [daily_rec], payloads, scope_key="600519.SH", source="akshare"
    )
    assert res1.inserted == 1
    assert res1.updated == 0
    assert res1.unchanged == 0
    assert res1.status == "succeeded"

    # Re-commit same data with newer ingested_at -> strictly idempotent (unchanged=1)
    daily_rec_rerun = LocalRecord(
        dataset_id=daily_spec.dataset_id,
        table_name="bars_daily",
        source="akshare",
        upstream_id="akshare:stock_zh_a_hist",
        raw_hash=raw_hash,
        ingested_at=ingested_2,
        units_json=daily_spec.units_json,
        basis="vendor_native",
        available_at=None,
        historical_pit_verified=0,
        fields=daily_rec.fields,
    )
    assert daily_rec_rerun.record_hash == daily_rec.record_hash
    res2 = store.commit_batch(
        daily_spec, [daily_rec_rerun], payloads, scope_key="600519.SH", source="akshare"
    )
    assert res2.inserted == 0
    assert res2.updated == 0
    assert res2.unchanged == 1
    assert res2.status == "unchanged"

    read_daily = store.query_records(daily_spec.dataset_id, symbol="600519.SH")
    assert read_daily.total_count == 1
    assert read_daily.unknown_available_at_count == 1
    assert read_daily.pit_complete is False
    assert read_daily.records[0]["available_at"] is None
    assert read_daily.records[0]["close"] == pytest.approx(1500.5)

    # Category 1b: adjustment_factors
    adj_spec = DatasetSyncSpec(
        dataset_id="market_quotes_indices.adjustment_factors",
        category="market_quotes_indices",
        cadence="daily",
        default_source="akshare",
        adjustment="na",
        frequency="daily",
        units_json='{"factor":"ratio"}',
        basis="derived_reference",
        partition_strategy="adjustment_factors:year",
        table_name="adjustment_factors",
    )
    adj_rec = LocalRecord(
        dataset_id=adj_spec.dataset_id,
        table_name="adjustment_factors",
        source="akshare",
        upstream_id="akshare:adj",
        raw_hash=raw_hash,
        ingested_at=ingested_1,
        units_json=adj_spec.units_json,
        basis="derived_reference",
        fields={
            "symbol": "600519.SH",
            "trade_date": "2026-12-01",
            "factor_contract": "hfq_multiplier_v1",
            "listing_date": "2001-08-27",
            "factor": 8.42,
            "definition_sha256": sha256_hex(b"hfq_multiplier_v1"),
        },
    )
    assert (
        store.commit_batch(
            adj_spec, [adj_rec], payloads, scope_key="600519.SH", source="akshare"
        ).inserted
        == 1
    )

    # Category 1c: bars_minute
    min_spec = DatasetSyncSpec(
        dataset_id="market_quotes_indices.stock_minute.1m.none",
        category="market_quotes_indices",
        cadence="minute",
        default_source="akshare_minute",
        adjustment="none",
        frequency="1m",
        units_json='{"price":"CNY"}',
        basis="vendor_native",
        partition_strategy="bars_minute:month",
        table_name="bars_minute",
    )
    min_rec = LocalRecord(
        dataset_id=min_spec.dataset_id,
        table_name="bars_minute",
        source="akshare_minute",
        upstream_id="akshare:stock_zh_a_hist_min_em",
        raw_hash=raw_hash,
        ingested_at=ingested_1,
        units_json=min_spec.units_json,
        basis="vendor_native",
        fields={
            "symbol": "600519.SH",
            "bar_ts": "2026-12-01T09:31:00+08:00",
            "cycle": "1m",
            "adjustment": "none",
            "open": 1496.0,
            "high": 1497.0,
            "low": 1495.5,
            "close": 1496.5,
            "volume": 500.0,
            "amount": 748250.0,
            "vwap": 1496.5,
        },
    )
    min_res = store.commit_batch(
        min_spec, [min_rec], payloads, scope_key="600519.SH", source="akshare_minute"
    )
    assert min_res.inserted == 1
    assert "minute/1m/2026_12.sqlite3" in (min_res.partition_path or "")

    # Category 1d & 1e: market_snapshots & trading_calendar
    snap_spec = DatasetSyncSpec(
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
    )
    snap_rec = LocalRecord(
        dataset_id=snap_spec.dataset_id,
        table_name="market_snapshots",
        source="eastmoney",
        upstream_id="em:quotes",
        raw_hash=raw_hash,
        ingested_at=ingested_1,
        basis="first_observed",
        fields={
            "snapshot_key": "cn_quotes",
            "business_date": "2026-12-01",
            "item_key": "600519.SH",
            "snapshot_id": "snap-001",
            "payload_json": {"last": 1500.5},
        },
    )
    assert store.commit_batch(snap_spec, [snap_rec], payloads, source="eastmoney").inserted == 1

    cal_spec = DatasetSyncSpec(
        dataset_id="market_quotes_indices.trading_calendar",
        category="market_quotes_indices",
        cadence="daily",
        default_source="akshare",
        adjustment="na",
        frequency="daily",
        units_json="{}",
        basis="official_release",
        partition_strategy="trading_calendar:year",
        table_name="trading_calendar",
    )
    cal_rec = LocalRecord(
        dataset_id=cal_spec.dataset_id,
        table_name="trading_calendar",
        source="akshare",
        upstream_id="akshare:cal",
        raw_hash=raw_hash,
        ingested_at=ingested_1,
        basis="official_release",
        fields={"market": "CN", "trade_date": "2026-12-01", "is_trading_day": 1},
    )
    assert store.commit_batch(cal_spec, [cal_rec], payloads, source="akshare").inserted == 1

    # Category 2: financial_records & fund_records
    fin_spec = DatasetSyncSpec(
        dataset_id="financials_fundamentals.quarterly_profitability",
        category="financials_fundamentals",
        cadence="quarterly",
        default_source="baostock",
        adjustment="na",
        frequency="quarterly",
        units_json='{"roeAvg":"ratio"}',
        basis="first_observed",
        partition_strategy="financial_records:year",
        table_name="financial_records",
    )
    fin_rec = LocalRecord(
        dataset_id=fin_spec.dataset_id,
        table_name="financial_records",
        source="baostock",
        upstream_id="baostock:profit",
        raw_hash=raw_hash,
        ingested_at=ingested_1,
        basis="first_observed",
        fields={
            "symbol": "600000.SH",
            "report_period": "2026-06-30",
            "statement": "profitability",
            "metric": "roeAvg",
            "business_date": "2026-06-30",
            "value_num": 0.052,
            "pub_date": "2026-08-28",
        },
    )
    assert (
        store.commit_batch(
            fin_spec, [fin_rec], payloads, scope_key="600000.SH", source="baostock"
        ).inserted
        == 1
    )

    fund_spec = DatasetSyncSpec(
        dataset_id="financials_fundamentals.fund_nav",
        category="financials_fundamentals",
        cadence="daily",
        default_source="eastmoney_fund",
        adjustment="na",
        frequency="daily",
        units_json='{"unit_nav":"CNY"}',
        basis="vendor_native",
        partition_strategy="fund_records:year",
        table_name="fund_records",
    )
    fund_rec = LocalRecord(
        dataset_id=fund_spec.dataset_id,
        table_name="fund_records",
        source="eastmoney_fund",
        upstream_id="em_fund:nav",
        raw_hash=raw_hash,
        ingested_at=ingested_1,
        basis="vendor_native",
        fields={
            "fund_code": "510300",
            "record_type": "nav",
            "business_date": "2026-12-01",
            "item_key": "510300:2026-12-01",
            "payload_json": {"unit_nav": 3.92},
        },
    )
    assert (
        store.commit_batch(
            fund_spec, [fund_rec], payloads, scope_key="510300", source="eastmoney_fund"
        ).inserted
        == 1
    )

    # Category 3: macro_series
    macro_spec = DatasetSyncSpec(
        dataset_id="macro_edb.fred",
        category="macro_edb",
        cadence="daily",
        default_source="ext_fred",
        adjustment="na",
        frequency="daily",
        units_json='{"value":"percent"}',
        basis="first_observed",
        partition_strategy="macro_series:single",
        table_name="macro_series",
    )
    macro_rec = LocalRecord(
        dataset_id=macro_spec.dataset_id,
        table_name="macro_series",
        source="ext_fred",
        upstream_id="fred:DFF",
        raw_hash=raw_hash,
        ingested_at=ingested_1,
        basis="first_observed",
        fields={
            "series_key": "DFF",
            "reference_period": "2026-12-01",
            "release_version": "v1",
            "business_date": "2026-12-01",
            "value_num": 4.58,
            "frequency": "daily",
        },
    )
    assert (
        store.commit_batch(
            macro_spec, [macro_rec], payloads, scope_key="DFF", source="ext_fred"
        ).inserted
        == 1
    )

    # Category 4: text_items (compressed body_zlib + roundtrip decompression)
    text_spec = DatasetSyncSpec(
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
    )
    text_rec = LocalRecord(
        dataset_id=text_spec.dataset_id,
        table_name="text_items",
        source="cls",
        upstream_id="cls:telegraph",
        raw_hash=raw_hash,
        ingested_at=ingested_1,
        basis="first_observed",
        fields={
            "item_id": "cls-10001",
            "category": "news",
            "symbol": "600519.SH",
            "title": "贵州茅台发布公告",
            "publisher": "财联社",
            "business_date": "2026-12-01",
            "published_at": "2026-12-01T09:00:00+08:00",
            "body_text": "正文内容" * 50,
        },
    )
    assert store.commit_batch(text_spec, [text_rec], payloads, source="cls").inserted == 1
    text_read = store.query_records(text_spec.dataset_id)
    assert text_read.total_count == 1
    assert text_read.records[0]["body_text"] == "正文内容" * 50


def test_cross_partition_rejection_and_rollback_safety(tmp_path, monkeypatch):
    store = LocalDataStore(tmp_path / "store", require_workdisk=False, min_free_bytes=1024)
    store.initialize()
    spec = _daily_spec()
    raw_hash, payloads = _make_raw(b'{"k":"v"}')
    now = datetime(2026, 12, 1, 8, 0, tzinfo=UTC)

    rec_2025 = LocalRecord(
        dataset_id=spec.dataset_id,
        table_name="bars_daily",
        source="akshare",
        upstream_id="akshare:daily",
        raw_hash=raw_hash,
        ingested_at=now,
        fields={
            "symbol": "600519.SH",
            "trade_date": "2025-12-31",
            "adjustment": "none",
            "asset_type": "stock",
            "close": 1400.0,
        },
    )
    rec_2026_a = LocalRecord(
        dataset_id=spec.dataset_id,
        table_name="bars_daily",
        source="akshare",
        upstream_id="akshare:daily",
        raw_hash=raw_hash,
        ingested_at=now,
        fields={
            "symbol": "600519.SH",
            "trade_date": "2026-01-02",
            "adjustment": "none",
            "asset_type": "stock",
            "close": 1410.0,
        },
    )
    rec_2026_b = LocalRecord(
        dataset_id=spec.dataset_id,
        table_name="bars_daily",
        source="akshare",
        upstream_id="akshare:daily",
        raw_hash=raw_hash,
        ingested_at=now,
        fields={
            "symbol": "600519.SH",
            "trade_date": "2026-01-03",
            "adjustment": "none",
            "asset_type": "stock",
            "close": 1420.0,
        },
    )

    # Cross-partition batch must fail cleanly
    with pytest.raises(LocalStoreError) as part_exc:
        store.commit_batch(
            spec,
            [rec_2025, rec_2026_a],
            payloads,
            scope_key="600519.SH",
            source="akshare",
        )
    assert part_exc.value.code == "partition_boundary_error"
    assert store.get_watermark(spec.dataset_id, "600519.SH", "akshare") is None

    # Simulate failure on 2nd record inside partition transaction -> full rollback
    orig_upsert = store._upsert_partition_record
    seen = 0

    def failing_upsert(conn, rec):
        nonlocal seen
        seen += 1
        if seen == 2:
            raise sqlite3.OperationalError("simulated disk write failure")
        return orig_upsert(conn, rec)

    monkeypatch.setattr(store, "_upsert_partition_record", failing_upsert)
    with pytest.raises(sqlite3.OperationalError):
        store.commit_batch(
            spec,
            [rec_2026_a, rec_2026_b],
            payloads,
            scope_key="600519.SH",
            source="akshare",
        )

    # Zero partial rows in partition DB and watermark still absent
    read_back = store.query_records(spec.dataset_id, symbol="600519.SH")
    assert read_back.total_count == 0
    assert store.get_watermark(spec.dataset_id, "600519.SH", "akshare") is None
    assert list(store.staging_dir.iterdir()) == []


def test_reconcile_interrupted_runs(tmp_path):
    store = LocalDataStore(tmp_path / "store", require_workdisk=False, min_free_bytes=1024)
    store.initialize()
    run_id = store.start_run(mode="incremental")
    store.save_checkpoint(
        checkpoint_key="cp-1",
        run_id=run_id,
        dataset_id="market_quotes_indices.stock_daily.none",
        source="akshare",
        cursor={"next_index": 3},
        status="in_progress",
    )
    (store.staging_dir / "leftover.tmp").write_bytes(b"partial")

    reconciled = store.reconcile_interrupted_runs()
    assert reconciled == 1
    cp = store.get_checkpoint("cp-1")
    assert cp is not None and cp["status"] == "aborted"
    assert list(store.staging_dir.iterdir()) == []
    summary = store.status_summary()
    assert summary["recent_runs"][0]["status"] == "aborted"


def test_macro_pit_revision_ambiguity_and_bea_cutoff(tmp_path):
    store = LocalDataStore(tmp_path / "store", require_workdisk=False, min_free_bytes=1024)
    store.initialize()

    spec = DatasetSyncSpec(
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
    )
    raw_hash, payloads = _make_raw(b"<html>BEA24-33/38</html>")
    ingested = datetime(2026, 12, 1, 8, 0, tzinfo=UTC)

    adv = LocalRecord(
        dataset_id=spec.dataset_id,
        table_name="macro_series",
        source="bea_archive",
        upstream_id="bea_official_release_archive",
        raw_hash=raw_hash,
        ingested_at=ingested,
        basis="official_archived_release",
        available_at=datetime(2024, 7, 25, 12, 30, tzinfo=UTC),
        historical_pit_verified=1,
        fields={
            "series_key": BEA_ARCHIVE_SERIES,
            "reference_period": "2024-06-30",
            "release_version": "BEA24-33",
            "business_date": "2024-06-30",
            "value_num": 2.8,
        },
    )
    sec = LocalRecord(
        dataset_id=spec.dataset_id,
        table_name="macro_series",
        source="bea_archive",
        upstream_id="bea_official_release_archive",
        raw_hash=raw_hash,
        ingested_at=ingested,
        basis="official_archived_release",
        available_at=datetime(2024, 8, 29, 12, 30, tzinfo=UTC),
        historical_pit_verified=1,
        fields={
            "series_key": BEA_ARCHIVE_SERIES,
            "reference_period": "2024-06-30",
            "release_version": "BEA24-38",
            "business_date": "2024-06-30",
            "value_num": 3.0,
        },
    )
    store.commit_batch(
        spec, [adv, sec], payloads, scope_key=BEA_ARCHIVE_SERIES, source="bea_archive"
    )

    # Before 2024-07-25T12:30Z -> empty
    assert (
        store.query_records(
            spec.dataset_id,
            symbol=BEA_ARCHIVE_SERIES,
            as_of=datetime(2024, 7, 25, 12, 29, 59, tzinfo=UTC),
        ).total_count
        == 0
    )
    # Advance window -> 2.8
    r_adv = store.query_records(
        spec.dataset_id,
        symbol=BEA_ARCHIVE_SERIES,
        as_of=datetime(2024, 7, 25, 12, 30, tzinfo=UTC),
    )
    assert r_adv.total_count == 1
    assert r_adv.records[0]["value_num"] == pytest.approx(2.8)
    assert r_adv.pit_complete is True

    # Second window -> 3.0
    r_sec = store.query_records(
        spec.dataset_id,
        symbol=BEA_ARCHIVE_SERIES,
        as_of=datetime(2024, 8, 29, 12, 30, tzinfo=UTC),
    )
    assert r_sec.total_count == 1
    assert r_sec.records[0]["value_num"] == pytest.approx(3.0)

    # At exclusive end cutoff 2024-09-26T04:00Z -> empty
    assert (
        store.query_records(
            spec.dataset_id,
            symbol=BEA_ARCHIVE_SERIES,
            as_of=datetime(2024, 9, 26, 4, 0, tzinfo=UTC),
        ).total_count
        == 0
    )

    # Conflicting revisions at identical (available_at, ingested_at) -> ambiguous_revision_order
    ambig_spec = DatasetSyncSpec(
        dataset_id="macro_edb.ambiguous_test",
        category="macro_edb",
        cadence="monthly",
        default_source="official_test",
        adjustment="na",
        frequency="monthly",
        units_json="{}",
        basis="official_release",
        partition_strategy="macro_series:single",
        table_name="macro_series",
    )
    same_avail = datetime(2026, 5, 10, 1, 30, tzinfo=UTC)
    r1 = LocalRecord(
        dataset_id=ambig_spec.dataset_id,
        table_name="macro_series",
        source="official_test",
        upstream_id="test",
        raw_hash=raw_hash,
        ingested_at=ingested,
        basis="official_release",
        available_at=same_avail,
        historical_pit_verified=1,
        fields={
            "series_key": "CN_CPI",
            "reference_period": "2026-04-30",
            "release_version": "v1a",
            "business_date": "2026-04-30",
            "value_num": 0.2,
        },
    )
    r2 = LocalRecord(
        dataset_id=ambig_spec.dataset_id,
        table_name="macro_series",
        source="official_test",
        upstream_id="test",
        raw_hash=raw_hash,
        ingested_at=ingested,
        basis="official_release",
        available_at=same_avail,
        historical_pit_verified=1,
        fields={
            "series_key": "CN_CPI",
            "reference_period": "2026-04-30",
            "release_version": "v1b",
            "business_date": "2026-04-30",
            "value_num": 0.5,
        },
    )
    store.commit_batch(ambig_spec, [r1, r2], payloads, scope_key="CN_CPI", source="official_test")
    with pytest.raises(LocalStoreError) as amb_exc:
        store.query_records(
            ambig_spec.dataset_id,
            symbol="CN_CPI",
            as_of=same_avail + timedelta(minutes=1),
        )
    assert amb_exc.value.code == "ambiguous_revision_order"


def test_detect_gaps_source_isolation_and_status_summary(tmp_path, monkeypatch):
    store = LocalDataStore(tmp_path / "store", require_workdisk=False, min_free_bytes=1024)
    store.initialize()
    spec = _daily_spec()
    raw_hash, payloads = _make_raw(b'{"ok":true}')
    now = datetime(2026, 12, 2, 8, 0, tzinfo=UTC)

    d1 = date(2026, 12, 1)
    d2 = date(2026, 12, 2)
    d3 = date(2026, 12, 3)

    # Commit d1 & d3 for akshare (missing d2), and d1 & d2 for baostock (missing d3)
    def make_bar(src: str, d: date) -> LocalRecord:
        return LocalRecord(
            dataset_id=spec.dataset_id,
            table_name="bars_daily",
            source=src,
            upstream_id=src,
            raw_hash=raw_hash,
            ingested_at=now,
            fields={
                "symbol": "600519.SH",
                "trade_date": d,
                "adjustment": "none",
                "asset_type": "stock",
                "close": 1500.0,
            },
        )

    store.commit_batch(
        spec,
        [make_bar("akshare", d1), make_bar("akshare", d3)],
        payloads,
        scope_key="600519.SH",
        source="akshare",
    )
    store.commit_batch(
        spec,
        [make_bar("baostock", d1), make_bar("baostock", d2)],
        payloads,
        scope_key="600519.SH",
        source="baostock",
    )

    gap_ak = store.detect_gaps(spec.dataset_id, "600519.SH", [d1, d2, d3], source="akshare")
    gap_bs = store.detect_gaps(spec.dataset_id, "600519.SH", [d1, d2, d3], source="baostock")
    assert gap_ak.missing_dates == ("2026-12-02",)
    assert gap_bs.missing_dates == ("2026-12-03",)

    open_ak = store.list_open_gaps(spec.dataset_id, scope_key="600519.SH", source="akshare")
    open_bs = store.list_open_gaps(spec.dataset_id, scope_key="600519.SH", source="baostock")
    assert [g["missing_date"] for g in open_ak] == ["2026-12-02"]
    assert [g["missing_date"] for g in open_bs] == ["2026-12-03"]

    # Backfill d2 for akshare -> akshare open gap resolved, baostock gap untouched
    store.commit_batch(
        spec,
        [make_bar("akshare", d2)],
        payloads,
        scope_key="600519.SH",
        source="akshare",
    )
    assert store.list_open_gaps(spec.dataset_id, scope_key="600519.SH", source="akshare") == []
    assert [
        g["missing_date"]
        for g in store.list_open_gaps(spec.dataset_id, scope_key="600519.SH", source="baostock")
    ] == ["2026-12-03"]

    summary = store.status_summary(include_disk_usage=True)
    assert summary["initialized"] is True
    assert summary["open_gaps_count"] == 1
    assert summary["originals"]["count"] == 1
    assert summary["disk_usage"]["total_bytes"] > 0

    # Modified close price triggers updated=1 and updates record_hash
    upd_bar = LocalRecord(
        dataset_id=spec.dataset_id,
        table_name="bars_daily",
        source="akshare",
        upstream_id="akshare",
        raw_hash=raw_hash,
        ingested_at=now + timedelta(hours=1),
        fields={
            "symbol": "600519.SH",
            "trade_date": d1,
            "adjustment": "none",
            "asset_type": "stock",
            "close": 1502.5,
        },
    )
    upd_res = store.commit_batch(spec, [upd_bar], payloads, scope_key="600519.SH", source="akshare")
    assert upd_res.inserted == 0
    assert upd_res.updated == 1
    assert upd_res.unchanged == 0

    # status_summary safely reports unverified when WorkDisk is missing (no crash)
    monkeypatch.setattr(workdisk_mod, "WORKDISK_MOUNT_POINT", tmp_path / "unmounted-wd")
    clear_workdisk_cache()
    missing_store = LocalDataStore(
        tmp_path / "missing-wd" / "market-data", require_workdisk=True, min_free_bytes=1024
    )
    bad_summary = missing_store.status_summary()
    assert bad_summary["workdisk"]["verified"] is False
    assert bad_summary["workdisk"]["error_code"] == "aborted_workdisk"

    # Verify compute_record_hash helper stays exported and deterministic
    h = compute_record_hash(
        table_name="bars_daily",
        dataset_id=spec.dataset_id,
        source="akshare",
        upstream_id="akshare",
        units_json="{}",
        basis="first_observed",
        available_at=None,
        historical_pit_verified=0,
        fields={"symbol": "600519.SH", "trade_date": "2026-12-01"},
    )
    assert len(h) == 64


def test_refuses_symlinked_intermediate_subdirs_and_files(tmp_path):
    outside = tmp_path / "outside"
    outside.mkdir()

    # 1. Symlinked intermediate partition subdir before initialize()
    store1 = LocalDataStore(tmp_path / "store1", require_workdisk=False, min_free_bytes=1024)
    (store1.partitions_dir / "market_bars").mkdir(parents=True)
    (store1.partitions_dir / "market_bars" / "daily").symlink_to(outside, target_is_directory=True)
    with pytest.raises(LocalStoreError) as exc1:
        store1.initialize()
    assert exc1.value.code == "aborted_workdisk"
    assert "symlink_not_allowed" in exc1.value.message

    # 2. Symlinked originals/<prefix> subdir on commit_batch
    store2 = LocalDataStore(tmp_path / "store2", require_workdisk=False, min_free_bytes=1024)
    store2.initialize()
    spec = _daily_spec()
    raw_hash, payloads = _make_raw(b'{"symlink":"test"}')
    prefix_dir = store2.originals_dir / raw_hash[:2]
    prefix_dir.symlink_to(outside, target_is_directory=True)
    rec = LocalRecord(
        dataset_id=spec.dataset_id,
        table_name="bars_daily",
        source="akshare",
        upstream_id="akshare",
        raw_hash=raw_hash,
        ingested_at=datetime(2026, 12, 2, 8, 0, tzinfo=UTC),
        fields={
            "symbol": "600519.SH",
            "trade_date": "2026-12-02",
            "adjustment": "none",
            "asset_type": "stock",
            "close": 1500.0,
        },
    )
    with pytest.raises(LocalStoreError) as exc2:
        store2.commit_batch(spec, [rec], payloads, scope_key="600519.SH", source="akshare")
    assert exc2.value.code == "aborted_workdisk"
    assert "symlink_not_allowed" in exc2.value.message

    # 3. Symlinked partition .sqlite3 file refused on both commit_batch and query_records
    store3 = LocalDataStore(tmp_path / "store3", require_workdisk=False, min_free_bytes=1024)
    store3.initialize()
    fake_db = outside / "stock_2026.sqlite3"
    fake_db.write_bytes(b"")
    part_file = store3.partition_path_for(rec)
    part_file.symlink_to(fake_db)
    with pytest.raises(LocalStoreError) as exc3:
        store3.commit_batch(spec, [rec], payloads, scope_key="600519.SH", source="akshare")
    assert exc3.value.code == "aborted_workdisk"
    assert "symlink_not_allowed" in exc3.value.message

    with pytest.raises(LocalStoreError) as exc4:
        store3.query_records(spec.dataset_id, symbol="600519.SH")
    assert exc4.value.code == "aborted_workdisk"
    assert "symlink_not_allowed" in exc4.value.message


def test_watermark_record_count_recovers_after_step3_crash(tmp_path):
    store = LocalDataStore(tmp_path / "store", require_workdisk=False, min_free_bytes=1024)
    store.initialize()
    spec = _daily_spec()
    raw_hash, payloads = _make_raw(b'{"crash":"recovery"}')
    now = datetime(2026, 12, 2, 8, 0, tzinfo=UTC)

    recs = [
        LocalRecord(
            dataset_id=spec.dataset_id,
            table_name="bars_daily",
            source="akshare",
            upstream_id="akshare",
            raw_hash=raw_hash,
            ingested_at=now,
            fields={
                "symbol": "600519.SH",
                "trade_date": d,
                "adjustment": "none",
                "asset_type": "stock",
                "close": 1500.0 + idx,
            },
        )
        for idx, d in enumerate(["2026-12-01", "2026-12-02"])
    ]

    # Commit initial 1 record so watermark exists with count=1
    store.commit_batch(spec, [recs[0]], payloads, scope_key="600519.SH", source="akshare")
    wm0 = store.get_watermark(spec.dataset_id, "600519.SH", "akshare")
    assert wm0 is not None and wm0["record_count"] == 1

    # Simulate crash after step 3 (partition commit) before step 4 (catalog commit)
    store.start_run(mode="incremental")
    part_path = store.partition_path_for(recs[1])
    inserted, _, _ = store._commit_partition_records_locked(part_path, spec.table_name, [recs[1]])
    assert inserted == 1
    # At this moment catalog watermark still says 1, while partition DB has 2 rows
    assert store.get_watermark(spec.dataset_id, "600519.SH", "akshare")["record_count"] == 1

    # Reconcile heals existing watermark count from partition DB truth
    assert store.reconcile_interrupted_runs() == 1
    wm_reconciled = store.get_watermark(spec.dataset_id, "600519.SH", "akshare")
    assert wm_reconciled is not None and wm_reconciled["record_count"] == 2

    # Also test brand-new scope_key="*" where watermark did NOT exist before crash:
    # idempotent retry has inserted=0, unchanged=2, yet watermark record_count must equal 2
    res_retry = store.commit_batch(spec, recs, payloads, scope_key="*", source="akshare")
    assert res_retry.inserted == 0
    assert res_retry.unchanged == 2
    wm_all = store.get_watermark(spec.dataset_id, "*", "akshare")
    assert wm_all is not None and wm_all["record_count"] == 2


@pytest.mark.parametrize("bad_cycle", ["../evil", "1m/sub", "1m\\sub", "..", "a b"])
def test_bars_minute_rejects_unsafe_cycle(tmp_path, bad_cycle):
    raw_hash, _ = _make_raw(b"{}")
    with pytest.raises(LocalStoreError) as exc_info:
        LocalRecord(
            dataset_id="market_quotes_indices.stock_minute.1m.none",
            table_name="bars_minute",
            source="akshare_minute",
            upstream_id="akshare_minute",
            raw_hash=raw_hash,
            ingested_at=datetime(2026, 12, 2, 8, 0, tzinfo=UTC),
            fields={
                "symbol": "600519.SH",
                "bar_ts": "2026-12-02T09:31:00+08:00",
                "cycle": bad_cycle,
                "adjustment": "none",
                "close": 1500.0,
            },
        )
    assert exc_info.value.code == "invalid_record"

    # Also verify partition_path_for guards against tampered fields dict
    store = LocalDataStore(tmp_path / "store", require_workdisk=False, min_free_bytes=1024)
    valid_rec = LocalRecord(
        dataset_id="market_quotes_indices.stock_minute.1m.none",
        table_name="bars_minute",
        source="akshare_minute",
        upstream_id="akshare_minute",
        raw_hash=raw_hash,
        ingested_at=datetime(2026, 12, 2, 8, 0, tzinfo=UTC),
        fields={
            "symbol": "600519.SH",
            "bar_ts": "2026-12-02T09:31:00+08:00",
            "cycle": "1m",
            "adjustment": "none",
            "close": 1500.0,
        },
    )
    valid_rec.fields["cycle"] = bad_cycle
    with pytest.raises(LocalStoreError) as p_exc:
        store.partition_path_for(valid_rec)
    assert p_exc.value.code == "invalid_record"


def test_multisymbol_commit_with_wildcard_scope_resolves_symbol_gaps(tmp_path):
    store = LocalDataStore(tmp_path / "store", require_workdisk=False, min_free_bytes=1024)
    store.initialize()
    spec = _daily_spec()
    raw_hash, payloads = _make_raw(b'{"multi":true}')
    now = datetime(2026, 12, 2, 8, 0, tzinfo=UTC)
    d1, d2 = date(2026, 12, 1), date(2026, 12, 2)

    # Detect per-symbol gaps before any commit
    store.detect_gaps(spec.dataset_id, "600519.SH", [d1, d2], source="akshare")
    store.detect_gaps(spec.dataset_id, "000001.SZ", [d1, d2], source="akshare")
    store.detect_gaps(spec.dataset_id, "600519.SH", [d1, d2], source="baostock")
    assert len(store.list_open_gaps(spec.dataset_id, scope_key="600519.SH", source="akshare")) == 2
    assert len(store.list_open_gaps(spec.dataset_id, scope_key="000001.SZ", source="akshare")) == 2

    # Multi-symbol batch committed under scope_key="*"
    recs = [
        LocalRecord(
            dataset_id=spec.dataset_id,
            table_name="bars_daily",
            source="akshare",
            upstream_id="akshare",
            raw_hash=raw_hash,
            ingested_at=now,
            fields={
                "symbol": "600519.SH",
                "trade_date": d1,
                "adjustment": "none",
                "asset_type": "stock",
                "close": 1500.0,
            },
        ),
        LocalRecord(
            dataset_id=spec.dataset_id,
            table_name="bars_daily",
            source="akshare",
            upstream_id="akshare",
            raw_hash=raw_hash,
            ingested_at=now,
            fields={
                "symbol": "000001.SZ",
                "trade_date": d2,
                "adjustment": "none",
                "asset_type": "stock",
                "close": 12.0,
            },
        ),
    ]
    store.commit_batch(spec, recs, payloads, scope_key="*", source="akshare")

    # d1 resolved for 600519.SH (only d2 remains); d2 resolved for 000001.SZ (only d1 remains)
    assert [
        g["missing_date"]
        for g in store.list_open_gaps(spec.dataset_id, scope_key="600519.SH", source="akshare")
    ] == ["2026-12-02"]
    assert [
        g["missing_date"]
        for g in store.list_open_gaps(spec.dataset_id, scope_key="000001.SZ", source="akshare")
    ] == ["2026-12-01"]
    # baostock gaps remain untouched
    assert [
        g["missing_date"]
        for g in store.list_open_gaps(spec.dataset_id, scope_key="600519.SH", source="baostock")
    ] == ["2026-12-01", "2026-12-02"]
