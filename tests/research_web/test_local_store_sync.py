"""Unit and integration tests for M2 local_store ingestors, sync_engine, and scheduler."""

from __future__ import annotations

import asyncio
import hashlib
import json
import sqlite3
from datetime import UTC, datetime, timedelta
from pathlib import Path

import httpx
import numpy as np
import pandas as pd
import pytest

from app.research_web.local_store import (
    BEA_ARCHIVE_SERIES,
    LocalDataStore,
    LocalRecord,
    LocalStoreError,
    sha256_hex,
)
from app.research_web.local_store.ingestors import (
    DATASET_REGISTRY,
    DEFAULT_BOUNDED_SYMBOLS,
    IngestOutcome,
    _sanitize_error_message,
    import_local_asset_directory,
    import_local_event_timeline,
    import_local_knowledge_sync,
    import_local_market_cache,
    import_zq_archive,
    ingest_dataset,
)
from app.research_web.local_store.sync_engine import (
    LocalSyncEngine,
    LocalSyncScheduler,
    is_local_sync_active,
)


def _make_store(tmp_path: Path) -> LocalDataStore:
    store = LocalDataStore(tmp_path / "workdisk_store", require_workdisk=False, min_free_bytes=1024)
    store.initialize()
    return store


def _raw(payload: bytes) -> tuple[str, dict[str, bytes]]:
    h = sha256_hex(payload)
    return h, {h: payload}


def _bar_record(
    dataset_id: str,
    symbol: str,
    trade_date: str,
    *,
    close: float = 1500.0,
    source: str = "akshare",
    adjustment: str = "none",
    asset_type: str = "stock",
    ingested_at: datetime | None = None,
) -> tuple[LocalRecord, dict[str, bytes]]:
    raw_bytes = json.dumps(
        {"symbol": symbol, "date": trade_date, "close": close, "adj": adjustment},
        sort_keys=True,
    ).encode("utf-8")
    raw_hash, payloads = _raw(raw_bytes)
    rec = LocalRecord(
        dataset_id=dataset_id,
        table_name="bars_daily",
        source=source,
        upstream_id=f"{source}:daily",
        raw_hash=raw_hash,
        ingested_at=ingested_at or datetime(2026, 12, 1, 8, 0, tzinfo=UTC),
        units_json='{"price":"CNY","volume":"share","amount":"CNY"}',
        basis="vendor_native",
        available_at=None,
        historical_pit_verified=0,
        fields={
            "symbol": symbol,
            "trade_date": trade_date,
            "adjustment": adjustment,
            "asset_type": asset_type,
            "open": close - 5.0,
            "high": close + 5.0,
            "low": close - 8.0,
            "close": close,
            "volume": 10000.0,
            "amount": close * 10000.0,
            "turnover_rate_pct": 0.2,
        },
    )
    return rec, payloads


def test_registry_covers_all_four_categories_and_bounded_universes():
    categories = {spec.category for spec in DATASET_REGISTRY.values()}
    assert categories == {
        "market_quotes_indices",
        "financials_fundamentals",
        "macro_edb",
        "news_text_kb",
    }
    # Separate datasets for raw vs qfq vs hfq
    assert DATASET_REGISTRY["market_quotes_indices.stock_daily.none"].adjustment == "none"
    assert DATASET_REGISTRY["market_quotes_indices.stock_daily.qfq"].adjustment == "qfq"
    assert DATASET_REGISTRY["market_quotes_indices.stock_daily.hfq"].adjustment == "hfq"
    # Bounded default universes (never 5,580 stocks by default)
    assert len(DEFAULT_BOUNDED_SYMBOLS) <= 10
    assert len(DATASET_REGISTRY["market_quotes_indices.stock_daily.none"].bounded_symbols) <= 10
    # Every partition_strategy contains its table_name so storage._resolve_table_name works
    for spec in DATASET_REGISTRY.values():
        assert spec.table_name in spec.partition_strategy


@pytest.mark.asyncio
async def test_all_four_categories_ingest_and_double_run_idempotency(tmp_path):
    store = _make_store(tmp_path)
    t1 = datetime(2026, 12, 1, 8, 0, tzinfo=UTC)
    t2 = datetime(2026, 12, 2, 8, 0, tzinfo=UTC)
    current_time = t1

    def fake_ingest(spec, *, source, items, start_date, end_date):
        payload = json.dumps({"ds": spec.dataset_id, "items": list(items)}).encode("utf-8")
        raw_hash, payloads = _raw(payload)

        if spec.table_name == "bars_daily":
            rec, p = _bar_record(
                spec.dataset_id,
                items[0],
                "2026-12-01",
                source=source,
                adjustment=spec.adjustment,
                asset_type=(
                    "etf"
                    if "etf_" in spec.dataset_id
                    else ("index" if "index_" in spec.dataset_id else "stock")
                ),
                ingested_at=current_time,
            )
            return IngestOutcome(
                status="succeeded", records=[rec], raw_payloads=p, scope_key=items[0]
            )

        if spec.table_name == "bars_minute":
            rec = LocalRecord(
                dataset_id=spec.dataset_id,
                table_name="bars_minute",
                source=source,
                upstream_id=f"{source}:minute",
                raw_hash=raw_hash,
                ingested_at=current_time,
                units_json=spec.units_json,
                basis="vendor_native",
                fields={
                    "symbol": items[0],
                    "bar_ts": "2026-12-01T09:31:00+08:00",
                    "cycle": spec.frequency,
                    "adjustment": spec.adjustment,
                    "open": 100.0,
                    "high": 101.0,
                    "low": 99.5,
                    "close": 100.5,
                    "volume": 500.0,
                    "amount": 50250.0,
                    "vwap": 100.5,
                },
            )
            return IngestOutcome(
                status="succeeded", records=[rec], raw_payloads=payloads, scope_key=items[0]
            )

        if spec.table_name == "adjustment_factors":
            rec = LocalRecord(
                dataset_id=spec.dataset_id,
                table_name="adjustment_factors",
                source=source,
                upstream_id="tinysoft:adj",
                raw_hash=raw_hash,
                ingested_at=current_time,
                units_json=spec.units_json,
                basis="derived_reference",
                fields={
                    "symbol": items[0],
                    "trade_date": "2026-12-01",
                    "factor_contract": "tinysoft_hfq_v1",
                    "listing_date": "2001-08-27",
                    "factor": 8.42,
                    "definition_sha256": sha256_hex(b"tinysoft:adj"),
                },
            )
            return IngestOutcome(
                status="succeeded", records=[rec], raw_payloads=payloads, scope_key=items[0]
            )

        if spec.table_name == "market_snapshots":
            rec = LocalRecord(
                dataset_id=spec.dataset_id,
                table_name="market_snapshots",
                source=source,
                upstream_id=f"{source}:overview",
                raw_hash=raw_hash,
                ingested_at=current_time,
                basis="first_observed",
                fields={
                    "snapshot_key": items[0],
                    "business_date": "2026-12-01",
                    "item_key": "600519.SH",
                    "snapshot_id": "snap-1",
                    "payload_json": {"close": 1500.0},
                },
            )
            return IngestOutcome(
                status="succeeded", records=[rec], raw_payloads=payloads, scope_key="*"
            )

        if spec.table_name == "trading_calendar":
            rec = LocalRecord(
                dataset_id=spec.dataset_id,
                table_name="trading_calendar",
                source=source,
                upstream_id=f"{source}:cal",
                raw_hash=raw_hash,
                ingested_at=current_time,
                basis="official_release",
                fields={"market": "CN", "trade_date": "2026-12-01", "is_trading_day": 1},
            )
            return IngestOutcome(
                status="succeeded", records=[rec], raw_payloads=payloads, scope_key="CN"
            )

        if spec.table_name == "financial_records":
            rec = LocalRecord(
                dataset_id=spec.dataset_id,
                table_name="financial_records",
                source=source,
                upstream_id=f"{source}:fin",
                raw_hash=raw_hash,
                ingested_at=current_time,
                units_json=spec.units_json,
                basis="first_observed",
                fields={
                    "symbol": items[0],
                    "report_period": "2026-09-30",
                    "statement": "metrics",
                    "metric": "revenue",
                    "business_date": "2026-09-30",
                    "value_num": 120000000.0,
                    "currency": "CNY",
                },
            )
            return IngestOutcome(
                status="succeeded", records=[rec], raw_payloads=payloads, scope_key=items[0]
            )

        if spec.table_name == "fund_records":
            rec = LocalRecord(
                dataset_id=spec.dataset_id,
                table_name="fund_records",
                source=source,
                upstream_id="eastmoney_fund:nav",
                raw_hash=raw_hash,
                ingested_at=current_time,
                units_json=spec.units_json,
                basis="vendor_native",
                fields={
                    "fund_code": items[0],
                    "record_type": "nav",
                    "business_date": "2026-12-01",
                    "item_key": f"{items[0]}:2026-12-01",
                    "payload_json": {"unit_nav": 3.85},
                },
            )
            return IngestOutcome(
                status="succeeded", records=[rec], raw_payloads=payloads, scope_key=items[0]
            )

        if spec.table_name == "macro_series":
            is_bea = spec.dataset_id == "macro_edb.bea_archive"
            rec = LocalRecord(
                dataset_id=spec.dataset_id,
                table_name="macro_series",
                source=source,
                upstream_id=f"{source}:macro",
                raw_hash=raw_hash,
                ingested_at=current_time,
                units_json=spec.units_json,
                basis="official_archived_release" if is_bea else "first_observed",
                available_at=(datetime(2024, 7, 25, 12, 30, tzinfo=UTC) if is_bea else None),
                historical_pit_verified=1 if is_bea else 0,
                fields={
                    "series_key": BEA_ARCHIVE_SERIES if is_bea else items[0],
                    "reference_period": "2024-06-30" if is_bea else "2026-11",
                    "release_version": "BEA24-33" if is_bea else "v1",
                    "business_date": "2024-06-30" if is_bea else "2026-11-30",
                    "value_num": 2.8 if is_bea else 101.2,
                },
            )
            return IngestOutcome(
                status="succeeded", records=[rec], raw_payloads=payloads, scope_key="*"
            )

        rec = LocalRecord(
            dataset_id=spec.dataset_id,
            table_name="text_items",
            source=source,
            upstream_id=f"{source}:text",
            raw_hash=raw_hash,
            ingested_at=current_time,
            basis="first_observed",
            fields={
                "item_id": f"{spec.dataset_id}:{items[0]}",
                "category": "news",
                "title": f"News for {items[0]}",
                "publisher": source,
                "business_date": "2026-12-01",
                "published_at": "2026-12-01T08:00:00+00:00",
                "body_text": "市场动态正文",
            },
        )
        return IngestOutcome(
            status="succeeded", records=[rec], raw_payloads=payloads, scope_key="*"
        )

    engine = LocalSyncEngine(store, ingest_fn=fake_ingest, clock=lambda: current_time)

    # Dry run does not write anything
    dry = await engine.sync_all(dry_run=True)
    assert dry.dry_run is True
    assert dry.datasets_attempted == len(DATASET_REGISTRY)
    assert store.status_summary()["recent_runs"] == []

    # Run 1
    r1 = await engine.sync_all()
    assert r1.status == "succeeded"
    assert r1.datasets_attempted == len(DATASET_REGISTRY)
    assert r1.records_inserted >= len(DATASET_REGISTRY)
    assert r1.records_updated == 0

    summary_after_1 = store.status_summary()

    # Run 2 with advanced clock -> strictly idempotent (inserted=0, unchanged=N)
    current_time = t2
    r2 = await engine.sync_all()
    assert r2.status == "succeeded"
    assert r2.records_inserted == 0
    assert r2.records_updated == 0
    assert r2.records_unchanged == r1.records_inserted

    summary_after_2 = store.status_summary()
    assert len(summary_after_2["watermarks"]) == len(summary_after_1["watermarks"])
    for w1, w2 in zip(summary_after_1["watermarks"], summary_after_2["watermarks"], strict=True):
        assert w1["record_count"] == w2["record_count"]
        assert w1["coverage_start"] == w2["coverage_start"]
        assert w1["coverage_end"] == w2["coverage_end"]

    # Verify all 4 category tables are readable
    assert store.query_records("market_quotes_indices.stock_daily.none").total_count >= 1
    assert store.query_records("market_quotes_indices.stock_minute.1m.none").total_count >= 1
    assert store.query_records("financials_fundamentals.financial_statements").total_count >= 1
    assert store.query_records("financials_fundamentals.fund_nav").total_count >= 1
    assert store.query_records("macro_edb.cn_macro").total_count >= 1
    assert store.query_records("news_text_kb.news_telegraph").total_count >= 1


@pytest.mark.asyncio
async def test_checkpoint_and_resume_across_chunks(tmp_path):
    store = _make_store(tmp_path)
    symbols = ["600519.SH", "000001.SZ", "300750.SZ"]
    calls: list[list[str]] = []
    fail_second_chunk = True

    def chunk_ingest(spec, *, source, items, start_date, end_date):
        calls.append(list(items))
        if fail_second_chunk and items == ["000001.SZ"]:
            return IngestOutcome(
                status="degraded_unavailable",
                scope_key=items[0],
                error_code="network_timeout",
                error_message="simulated chunk 2 failure",
            )
        rec, payloads = _bar_record(spec.dataset_id, items[0], "2026-12-01", source=source)
        return IngestOutcome(
            status="succeeded", records=[rec], raw_payloads=payloads, scope_key=items[0]
        )

    engine = LocalSyncEngine(store, ingest_fn=chunk_ingest, default_batch_size=1)
    res1 = await engine.sync_dataset(
        "market_quotes_indices.stock_daily.none",
        symbols=symbols,
        start_date="2026-12-01",
        end_date="2026-12-01",
        resume=True,
        batch_size=1,
    )
    assert res1.status == "partial"
    assert res1.inserted == 1
    assert res1.checkpoint_status == "paused_error"
    assert res1.error_code == "network_timeout"
    assert calls == [["600519.SH"], ["000001.SZ"]]

    cp = store.get_checkpoint(res1.checkpoint_key)
    assert cp is not None
    assert cp["status"] == "paused_error"
    assert cp["cursor"]["next_index"] == 1
    assert cp["cursor"]["pending_items"] == ["000001.SZ", "300750.SZ"]

    # Now fix upstream and resume -> chunk 1 ("600519.SH") must NOT be re-fetched!
    fail_second_chunk = False
    calls.clear()
    res2 = await engine.sync_dataset(
        "market_quotes_indices.stock_daily.none",
        symbols=symbols,
        start_date="2026-12-01",
        end_date="2026-12-01",
        resume=True,
        batch_size=1,
    )
    assert res2.status == "succeeded"
    assert res2.inserted == 2
    assert res2.checkpoint_status == "completed"
    assert calls == [["000001.SZ"], ["300750.SZ"]]

    cp_done = store.get_checkpoint(res1.checkpoint_key)
    assert cp_done is not None and cp_done["status"] == "completed"
    all_rows = store.query_records("market_quotes_indices.stock_daily.none")
    assert {r["symbol"] for r in all_rows.records} == set(symbols)


@pytest.mark.asyncio
async def test_gap_detection_and_backfill_with_calendar(tmp_path):
    store = _make_store(tmp_path)
    ds_id = "market_quotes_indices.stock_daily.none"
    spec = DATASET_REGISTRY[ds_id]

    # Seed Monday 2026-11-30 and Friday 2026-12-04, leaving Tue-Thu missing
    # Plus mark Wednesday 2026-12-02 as non-trading in trading_calendar
    rec_mon, p_mon = _bar_record(ds_id, "600519.SH", "2026-11-30", close=1500.0)
    rec_fri, p_fri = _bar_record(ds_id, "600519.SH", "2026-12-04", close=1520.0)
    store.commit_batch(
        spec, [rec_mon, rec_fri], {**p_mon, **p_fri}, scope_key="600519.SH", source="akshare"
    )

    cal_spec = DATASET_REGISTRY["market_quotes_indices.trading_calendar"]
    cal_hash, cal_payload = _raw(b"calendar")
    cal_records = [
        LocalRecord(
            dataset_id=cal_spec.dataset_id,
            table_name="trading_calendar",
            source="akshare",
            upstream_id="cal",
            raw_hash=cal_hash,
            ingested_at=datetime(2026, 12, 1, 0, 0, tzinfo=UTC),
            basis="official_release",
            fields={"market": "CN", "trade_date": d, "is_trading_day": is_open},
        )
        for d, is_open in [
            ("2026-11-30", 1),
            ("2026-12-01", 1),
            ("2026-12-02", 0),  # simulated holiday
            ("2026-12-03", 1),
            ("2026-12-04", 1),
        ]
    ]
    store.commit_batch(cal_spec, cal_records, cal_payload, scope_key="CN", source="akshare")

    fetched_ranges: list[tuple[str, str]] = []

    def backfill_ingest(ingest_spec, *, source, items, start_date, end_date):
        fetched_ranges.append((str(start_date), str(end_date)))
        recs = []
        payloads: dict[str, bytes] = {}
        for day in ("2026-12-01", "2026-12-03"):
            if str(start_date) <= day <= str(end_date):
                r, p = _bar_record(
                    ingest_spec.dataset_id, items[0], day, close=1510.0, source=source
                )
                recs.append(r)
                payloads.update(p)
        return IngestOutcome(
            status="succeeded", records=recs, raw_payloads=payloads, scope_key=items[0]
        )

    engine = LocalSyncEngine(store, ingest_fn=backfill_ingest)
    bf_res = await engine.backfill(
        ds_id,
        symbol="600519.SH",
        start_date="2026-11-30",
        end_date="2026-12-04",
        source="akshare",
        expected_dates=["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04"],
    )
    assert bf_res.status == "succeeded"
    assert bf_res.inserted == 2
    assert fetched_ranges == [("2026-12-01", "2026-12-03")]
    assert store.list_open_gaps(ds_id, scope_key="600519.SH", source="akshare") == []

    # Verify gap states in catalog.sqlite3: Tue/Thu backfilled, Wed non_trading
    with sqlite3.connect(f"file:{store.catalog_path}?mode=ro", uri=True) as conn:
        rows = {
            r[0]: r[1]
            for r in conn.execute(
                "SELECT missing_date, state FROM sync_gaps WHERE dataset_id=? AND scope_key=?",
                (ds_id, "600519.SH"),
            ).fetchall()
        }
    assert rows["2026-12-01"] == "backfilled"
    assert rows["2026-12-02"] == "non_trading"
    assert rows["2026-12-03"] == "backfilled"


@pytest.mark.asyncio
async def test_per_dataset_degradation_rate_limit_and_workdisk_abort(tmp_path, monkeypatch):
    store = _make_store(tmp_path)
    ds_ok = "market_quotes_indices.stock_daily.none"
    ds_rate = "market_quotes_indices.etf_daily.none"
    ds_deg = "macro_edb.global_edb"
    ds_skip = "market_quotes_indices.adjustment_factors"

    # Pre-commit historical record that must remain untouched across failures/abort
    hist_rec, hist_payload = _bar_record(ds_ok, "600519.SH", "2026-11-28", close=1480.0)
    store.commit_batch(
        DATASET_REGISTRY[ds_ok], [hist_rec], hist_payload, scope_key="600519.SH", source="akshare"
    )

    rate_attempts = 0

    def mixed_ingest(spec, *, source, items, start_date, end_date):
        nonlocal rate_attempts
        if spec.dataset_id == ds_rate:
            rate_attempts += 1
            return IngestOutcome(
                status="rate_limited",
                scope_key="*",
                error_code="rate_limited",
                error_message="HTTP 429 Too Many Requests",
            )
        if spec.dataset_id == ds_deg:
            return IngestOutcome(
                status="degraded_unavailable",
                scope_key="*",
                error_code="http_403",
                error_message="HTTP 403 Forbidden from ext_bls",
            )
        if spec.dataset_id == ds_skip:
            return IngestOutcome(
                status="skipped_unconfigured",
                scope_key="*",
                error_code="blocked_dependency",
                error_message="cjpy dependency missing",
            )
        rec, p = _bar_record(spec.dataset_id, items[0], "2026-12-01", close=1505.0, source=source)
        return IngestOutcome(status="succeeded", records=[rec], raw_payloads=p, scope_key=items[0])

    engine = LocalSyncEngine(
        store,
        ingest_fn=mixed_ingest,
        max_retries=2,
        backoff_base_seconds=0.0,
    )
    run_res = await engine.sync_all(datasets=[ds_ok, ds_rate, ds_deg, ds_skip])
    assert run_res.status == "partial"
    assert rate_attempts == 3  # initial attempt + 2 retries
    by_ds = {r.dataset_id: r for r in run_res.datasets}
    assert by_ds[ds_ok].status == "succeeded"
    assert by_ds[ds_rate].status == "rate_limited"
    assert by_ds[ds_deg].status == "degraded_unavailable"
    assert by_ds[ds_skip].status == "skipped_unconfigured"

    # Verify error codes & messages recorded in catalog.sqlite3
    summary = store.status_summary()
    wm_by_ds = {w["dataset_id"]: w for w in summary["watermarks"]}
    assert wm_by_ds[ds_rate]["last_status"] == "rate_limited"
    assert wm_by_ds[ds_rate]["last_error_code"] == "rate_limited"
    assert wm_by_ds[ds_deg]["last_status"] == "degraded_unavailable"
    assert wm_by_ds[ds_deg]["last_error_code"] == "http_403"
    assert wm_by_ds[ds_skip]["last_status"] == "skipped_unconfigured"
    assert wm_by_ds[ds_skip]["last_error_code"] == "blocked_dependency"

    # Simulate WorkDisk verification failure -> aborted_workdisk without touching historical records
    def fail_verify(*_args, **_kwargs):
        raise LocalStoreError("aborted_workdisk", "workdisk_not_mounted")

    monkeypatch.setattr(store, "verify_root", fail_verify)
    with pytest.raises(LocalStoreError) as exc_info:
        await engine.sync_dataset(ds_ok)
    assert exc_info.value.code == "aborted_workdisk"

    # Restore verify_root and verify historical records remain completely intact
    monkeypatch.undo()
    read_hist = store.query_records(ds_ok, symbol="600519.SH")
    assert read_hist.total_count == 2
    assert {r["trade_date"] for r in read_hist.records} == {"2026-11-28", "2026-12-01"}


@pytest.mark.asyncio
async def test_real_provider_adapters_tinysoft_akshare_minute_bea_fed_fund_and_bls_403(
    tmp_path, monkeypatch
):
    # 1. Tinysoft missing cjpy -> skipped_unconfigured / blocked_dependency + unverified units helper
    import importlib.util as il_util

    orig_find_spec = il_util.find_spec

    def no_cjpy(name: str, *args, **kwargs):
        if name == "cjpy":
            return None
        return orig_find_spec(name, *args, **kwargs)

    monkeypatch.setattr(il_util, "find_spec", no_cjpy)
    ts_min_out = await ingest_dataset(
        DATASET_REGISTRY["market_quotes_indices.stock_minute.1m.none"],
        source="tinysoft",
        items=["600519.SH"],
        start_date="2026-12-01",
        end_date="2026-12-01",
    )
    assert ts_min_out.status == "skipped_unconfigured"
    assert ts_min_out.error_code == "blocked_dependency"
    monkeypatch.undo()

    # 2. akshare_minute wrapper (mock SDK) produces bars_minute with numpy/NaN/naive Timestamp
    class _FakeAK:
        def stock_zh_a_hist_min_em(self, symbol, start_date, end_date, period, adjust):
            return pd.DataFrame(
                [
                    {
                        "时间": pd.Timestamp("2026-12-01 09:31:00"),
                        "开盘": np.float64(1500.0),
                        "收盘": np.float64(1502.0),
                        "最高": np.float64(1503.0),
                        "最低": np.float64(1499.0),
                        "成交量": np.float64(120.0),
                        "成交额": np.float64(180240.0),
                        "均价": np.nan,
                    }
                ]
            )

    ak_min_out = await ingest_dataset(
        DATASET_REGISTRY["market_quotes_indices.stock_minute.1m.none"],
        source="akshare_minute",
        items=["600519.SH"],
        start_date="2026-12-01",
        end_date="2026-12-01",
        ak_sdk=_FakeAK(),
    )
    assert ak_min_out.status == "succeeded"
    assert len(ak_min_out.records) == 1
    assert ak_min_out.records[0].table_name == "bars_minute"
    assert ak_min_out.records[0].fields["cycle"] == "1m"
    assert ak_min_out.records[0].fields["bar_ts"] == "2026-12-01T01:31:00+00:00"
    assert ak_min_out.records[0].fields["vwap"] is None

    # 3. MockTransport for eastmoney_fund, cls, ext_fed, ext_bls (403), and bea_archive
    bea_html_adv = (
        "<html><body>"
        "EMBARGOED UNTIL RELEASE AT 8:30 a.m. EDT, Thursday, July 25, 2024. BEA 24-33. "
        "Real gross domestic product (GDP) increased at an annual rate of 2.8 percent in the "
        'second quarter of 2024 (table 1), according to the "advance" estimate released by the '
        "U.S. Bureau of Economic Analysis. "
        "Quarterly seasonally adjusted values are expressed at annual rates. "
        "Percent changes in quarterly seasonally adjusted series are displayed at annual rates."
        "</body></html>"
    )
    bea_html_sec = (
        "<html><body>"
        "EMBARGOED UNTIL RELEASE AT 8:30 a.m. EDT, Thursday, August 29, 2024. BEA 24-38. "
        "Real gross domestic product (GDP) increased at an annual rate of 3.0 percent in the "
        'second quarter of 2024 (table 1), according to the "second" estimate released by the '
        "U.S. Bureau of Economic Analysis. "
        "Quarterly seasonally adjusted values are expressed at annual rates. "
        "Percent changes in quarterly seasonally adjusted series are displayed at annual rates."
        "</body></html>"
    )

    def handler(request: httpx.Request) -> httpx.Response:
        url = str(request.url)
        if "api.fund.eastmoney.com" in url:
            return httpx.Response(
                200,
                json={
                    "ErrCode": 0,
                    "TotalCount": 1,
                    "PageIndex": 1,
                    "PageSize": 30,
                    "Data": {
                        "LSJZList": [
                            {"FSRQ": "2026-12-01", "DWJZ": "3.92", "LJJZ": "4.50", "JZZZL": "0.5"}
                        ]
                    },
                },
            )
        if "cls.cn/api/cache" in url:
            return httpx.Response(
                200,
                json={
                    "errno": 0,
                    "data": {
                        "roll_data": [
                            {"id": 1001, "ctime": 1764576000, "content": "央行公开市场操作公告"}
                        ]
                    },
                },
            )
        if "federalreserve.gov/feeds/press_all.xml" in url:
            xml = (
                '<?xml version="1.0" encoding="UTF-8"?>'
                "<rss><channel><item>"
                "<title>FOMC Statement</title>"
                "<link>https://www.federalreserve.gov/newsevents/pressreleases/1.htm</link>"
                "<guid>fed-1</guid>"
                "<pubDate>Tue, 01 Dec 2026 14:00:00 GMT</pubDate>"
                "<description>Policy decision summary.</description>"
                "</item></channel></rss>"
            )
            return httpx.Response(200, text=xml, headers={"content-type": "application/rss+xml"})
        if "api.bls.gov" in url:
            return httpx.Response(403, text="Forbidden")
        if "advance-estimate" in url:
            return httpx.Response(200, text=bea_html_adv, headers={"content-type": "text/html"})
        if "second-estimate" in url:
            return httpx.Response(200, text=bea_html_sec, headers={"content-type": "text/html"})
        return httpx.Response(404)

    transport = httpx.MockTransport(handler)
    fund_out = await ingest_dataset(
        DATASET_REGISTRY["financials_fundamentals.fund_nav"],
        items=["510300"],
        transport=transport,
    )
    assert fund_out.status == "succeeded"
    assert fund_out.records[0].fields["fund_code"] == "510300"

    cls_out = await ingest_dataset(
        DATASET_REGISTRY["news_text_kb.news_telegraph"],
        source="cls",
        items=["cls"],
        transport=transport,
    )
    assert cls_out.status == "succeeded"
    assert cls_out.records[0].fields["item_id"] == "cls:1001"

    fed_out = await ingest_dataset(
        DATASET_REGISTRY["news_text_kb.news_telegraph"],
        source="ext_fed",
        items=["ext_fed"],
        transport=transport,
    )
    assert fed_out.status == "succeeded"
    assert fed_out.records[0].fields["published_at"] == "2026-12-01T14:00:00+00:00"

    bls_out = await ingest_dataset(
        DATASET_REGISTRY["macro_edb.global_edb"],
        source="ext_bls",
        items=["ext_bls:series"],
        transport=transport,
    )
    assert bls_out.status == "degraded_unavailable"
    assert bls_out.error_code == "http_403"

    bea_out = await ingest_dataset(
        DATASET_REGISTRY["macro_edb.bea_archive"],
        transport=transport,
    )
    assert bea_out.status == "succeeded"
    assert len(bea_out.records) == 2
    assert bea_out.records[0].historical_pit_verified == 1
    assert bea_out.records[0].available_at == "2024-07-25T12:30:00+00:00"


@pytest.mark.asyncio
async def test_readonly_local_cache_and_zq_importers_do_not_mutate_sources(tmp_path):
    store = _make_store(tmp_path)
    data_home = tmp_path / "research-web-home"
    zq_root = tmp_path / "zq-archive"

    # 1. market-cache fixture
    mc_dir = data_home / "market-cache"
    mc_dir.mkdir(parents=True)
    quotes_key = "quotes"
    quotes_file = mc_dir / f"{hashlib.sha256(quotes_key.encode()).hexdigest()}.json"
    quotes_file.write_text(
        json.dumps(
            {
                "schema_version": 1,
                "key": "quotes",
                "current": {
                    "snapshot_id": "11111111-1111-1111-1111-111111111111",
                    "as_of": "2026-12-01T15:00:00+08:00",
                    "rows": [{"asset": "600519.SH", "price": 1500.0}],
                },
            }
        ),
        encoding="utf-8",
    )

    # 2. asset-directory fixture
    ad_dir = data_home / "asset-directory"
    ad_dir.mkdir(parents=True)
    ad_file = ad_dir / "index.json"
    ad_file.write_text(
        json.dumps(
            {
                "as_of": "2026-12-01",
                "provider": "tinysoft",
                "fingerprint": "abc123def456",
                "items": [{"asset": "000001.SZ", "code": "000001", "name": "平安银行"}],
            }
        ),
        encoding="utf-8",
    )

    # 3. knowledge-sync sqlite3 fixture
    ks_dir = data_home / "knowledge-sync"
    ks_dir.mkdir(parents=True)
    ks_db = ks_dir / "state.sqlite3"
    with sqlite3.connect(ks_db) as conn:
        conn.executescript("""
            CREATE TABLE files(path TEXT PRIMARY KEY, desired_version INT, current_version INT, stable INT, tombstone INT);
            CREATE TABLE versions(path TEXT, version INT, sha256 TEXT, md5 TEXT, size INT, document_id TEXT, state TEXT, error TEXT);
            CREATE TABLE snapshots(sha256 TEXT PRIMARY KEY, content BLOB);
            INSERT INTO files VALUES ('INDEX.pdf', 1, 1, 2, 0);
            INSERT INTO versions VALUES ('INDEX.pdf', 1, 'aaaa', 'bbbb', 1024, 'doc-1', 'synced', NULL);
            INSERT INTO snapshots VALUES ('aaaa', X'01020304');
            """)

    # 4. event_timeline sqlite3 fixture
    et_dir = data_home / "event_timeline"
    et_dir.mkdir(parents=True)
    et_db = et_dir / "metadata.sqlite3"
    with sqlite3.connect(et_db) as conn:
        conn.executescript("""
            CREATE TABLE records(kind TEXT, id TEXT, revision INT, payload TEXT, created_at TEXT);
            INSERT INTO records VALUES ('event', 'ev-1', 1, '{"title":"FOMC Meeting","date":"2026-12-01","description":"Rate decision"}', '2026-12-01T08:00:00+00:00');
            """)

    # 5. zq_archive fixture with pdfs/ that must NEVER be copied
    zq_root.mkdir(parents=True)
    (zq_root / "pdfs").mkdir()
    secret_pdf = zq_root / "pdfs" / "huge_report.pdf"
    secret_pdf.write_bytes(b"%PDF-1.4 DO NOT COPY" * 100)
    (zq_root / "report_2026-12-01.json").write_text(
        json.dumps(
            [
                {
                    "OBJID": "rpt-9001",
                    "title": "白酒行业深度报告",
                    "brokerName": "某券商",
                    "stockCode": "600519.SH",
                    "date": "2026-12-01 10:00:00",
                    "viewpoint": "核心观点摘要",
                    "pdfPath": "pdfs/huge_report.pdf",
                }
            ]
        ),
        encoding="utf-8",
    )

    # Snapshot source file mtimes/sizes before import
    watched = [quotes_file, ad_file, ks_db, et_db, secret_pdf]
    before_stats = {p: (p.stat().st_mtime_ns, p.stat().st_size) for p in watched}

    # Direct unit calls
    assert len(import_local_market_cache(data_home).records) == 1
    assert len(import_local_asset_directory(data_home).records) == 1
    assert len(import_local_knowledge_sync(data_home).records) == 1
    assert len(import_local_event_timeline(data_home).records) == 1
    assert len(import_zq_archive(zq_root).records) == 1

    # Engine orchestrator
    engine = LocalSyncEngine(store, data_home=data_home, zq_archive=zq_root)
    res = await engine.import_existing_caches()
    assert res.status == "succeeded"
    assert res.datasets_attempted == 5
    assert res.datasets_succeeded == 5
    assert res.records_inserted == 5

    # Ensure source directories/files untouched & pdfs/ not copied into store
    after_stats = {p: (p.stat().st_mtime_ns, p.stat().st_size) for p in watched}
    assert after_stats == before_stats
    assert list(store.root.rglob("*.pdf")) == []
    assert not any(b"DO NOT COPY" in p.read_bytes() for p in store.root.rglob("*.zlib"))

    # Missing directories degrade gracefully to skipped_unconfigured
    missing_res = await engine.import_existing_caches(
        data_home=tmp_path / "nonexistent-home",
        zq_archive=tmp_path / "nonexistent-zq",
    )
    assert missing_res.datasets_skipped == 5


@pytest.mark.asyncio
async def test_scheduler_cadence_due_overlap_guard_and_close_draining(tmp_path):
    store = _make_store(tmp_path)
    base_now = datetime(2026, 12, 1, 10, 0, tzinfo=UTC)
    sim_now = base_now
    ran_datasets: list[str] = []
    tick_gate = asyncio.Event()

    async def slow_ingest(spec, *, source, items, start_date, end_date):
        ran_datasets.append(spec.dataset_id)
        if spec.dataset_id == "market_quotes_indices.stock_minute.1m.none":
            await tick_gate.wait()
        return IngestOutcome(status="unchanged", scope_key="*")

    engine = LocalSyncEngine(store, ingest_fn=slow_ingest, clock=lambda: sim_now)
    scheduler = LocalSyncScheduler(engine, interval_seconds=60.0, clock=lambda: sim_now)

    # Cadence due logic checks
    min_spec = DATASET_REGISTRY["market_quotes_indices.stock_minute.1m.none"]
    daily_spec = DATASET_REGISTRY["market_quotes_indices.stock_daily.none"]
    ondemand_spec = DATASET_REGISTRY["macro_edb.bea_archive"]

    assert scheduler.is_dataset_due(ondemand_spec, None, sim_now) is False
    assert scheduler.is_dataset_due(min_spec, None, sim_now) is True
    recent_wm = {"last_success_at": (sim_now - timedelta(seconds=30)).isoformat()}
    assert scheduler.is_dataset_due(min_spec, recent_wm, sim_now) is False
    old_wm = {"last_success_at": (sim_now - timedelta(seconds=61)).isoformat()}
    assert scheduler.is_dataset_due(min_spec, old_wm, sim_now) is True
    recent_daily_wm = {"last_success_at": (sim_now - timedelta(hours=12)).isoformat()}
    assert scheduler.is_dataset_due(daily_spec, recent_daily_wm, sim_now) is False

    # APScheduler registration mock
    class _FakeScheduler:
        def __init__(self):
            self.jobs: dict[str, object] = {}

        def add_job(self, func, trigger, *, seconds, id, **_kwargs):
            self.jobs[id] = (func, trigger, seconds)
            return id

        def remove_job(self, job_id):
            self.jobs.pop(job_id, None)

    fake_ap = _FakeScheduler()
    scheduler.register_with_apscheduler(fake_ap)
    assert "local-data-sync" in fake_ap.jobs

    # Launch tick in background, verify active=True & overlapping tick is skipped
    t1 = asyncio.create_task(scheduler.tick())
    await asyncio.sleep(0.02)
    assert scheduler.active is True
    assert scheduler.activity_witness()["active"] is True
    overlap = await scheduler.tick()
    assert overlap is None

    # Release gate and finish cleanly
    tick_gate.set()
    res = await t1
    assert res is not None
    assert "market_quotes_indices.stock_minute.1m.none" in ran_datasets
    assert "macro_edb.bea_archive" not in ran_datasets  # on_demand never auto-scheduled

    await scheduler.close()
    assert scheduler.active is False
    assert "local-data-sync" not in fake_ap.jobs
    # After close, tick returns None
    assert await scheduler.tick() is None


@pytest.mark.asyncio
async def test_supported_sources_and_explicit_single_source_routing():
    # Unsupported source is explicitly rejected without falling back to eastmoney/default
    for ds_id, bad_src in (
        ("market_quotes_indices.market_overview", "bogus_provider"),
        ("financials_fundamentals.fund_nav", "akshare"),
        ("macro_edb.bea_archive", "ext_fred"),
        ("news_text_kb.knowledge_archive", "cls"),
    ):
        out = await ingest_dataset(DATASET_REGISTRY[ds_id], source=bad_src)
        assert out.status == "skipped_unconfigured"
        assert out.error_code == "unsupported_source"

    # Disabled source returns skipped_disabled
    dis_out = await ingest_dataset(
        DATASET_REGISTRY["market_quotes_indices.stock_daily.none"],
        source="szse",
    )
    assert dis_out.status == "skipped_disabled"
    assert dis_out.error_code == "source_disabled"

    # Explicit single source on multi-source datasets must NOT hit other sources
    requested_urls: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        url = str(request.url)
        requested_urls.append(url)
        if "cls.cn/api/cache" in url:
            return httpx.Response(
                200,
                json={
                    "errno": 0,
                    "data": {
                        "roll_data": [{"id": 2001, "ctime": 1764576000, "content": "单源财联社"}]
                    },
                },
            )
        if "api.bls.gov" in url:
            return httpx.Response(403, text="Forbidden")
        raise AssertionError(f"unexpected upstream call: {url}")

    transport = httpx.MockTransport(handler)
    cls_only = await ingest_dataset(
        DATASET_REGISTRY["news_text_kb.news_telegraph"],
        source="cls",
        transport=transport,
    )
    assert cls_only.status == "succeeded"
    assert len(requested_urls) == 1
    assert "cls.cn" in requested_urls[0]

    requested_urls.clear()
    bls_only = await ingest_dataset(
        DATASET_REGISTRY["macro_edb.global_edb"],
        source="ext_bls",
        transport=transport,
    )
    assert bls_only.status == "degraded_unavailable"
    assert bls_only.error_code == "http_403"
    assert len(requested_urls) == 1
    assert "api.bls.gov" in requested_urls[0]


def test_sanitize_error_message_redacts_bearer_tokens():
    msg1 = _sanitize_error_message("Authorization: Bearer sk-live-secret-999 failed")
    assert "sk-live-secret-999" not in msg1
    assert "Authorization=[REDACTED]" in msg1

    msg2 = _sanitize_error_message("upstream Bearer my-secret-jwt-token rejected")
    assert "my-secret-jwt-token" not in msg2
    assert "Bearer [REDACTED]" in msg2


@pytest.mark.asyncio
async def test_sync_dataset_partial_and_backfill_error_accounting(tmp_path):
    store = _make_store(tmp_path)
    ds_id = "market_quotes_indices.stock_daily.none"

    def partial_ingest(spec, *, source, items, start_date, end_date):
        if items == ["000001.SZ"]:
            return IngestOutcome(
                status="degraded_unavailable",
                scope_key="000001.SZ",
                error_code="timeout",
                error_message="chunk 2 timeout",
            )
        rec, p = _bar_record(spec.dataset_id, items[0], "2026-12-01", source=source)
        return IngestOutcome(status="succeeded", records=[rec], raw_payloads=p, scope_key=items[0])

    engine = LocalSyncEngine(store, ingest_fn=partial_ingest, default_batch_size=1)
    res = await engine.sync_dataset(
        ds_id,
        symbols=["600519.SH", "000001.SZ"],
        start_date="2026-12-01",
        end_date="2026-12-01",
        batch_size=1,
    )
    assert res.status == "partial"
    runs = store.status_summary()["recent_runs"]
    assert runs[0]["status"] == "partial"
    assert runs[0]["datasets_degraded"] == 1

    # Backfill raising an unexpected non-WorkDisk error must finish sync_runs cleanly as 'failed'
    def exploding_ingest(*_args, **_kwargs):
        raise RuntimeError("Authorization: Bearer secret-should-not-stick-running")

    bad_engine = LocalSyncEngine(store, ingest_fn=exploding_ingest)
    bf_res = await bad_engine.backfill(
        ds_id,
        symbol="600519.SH",
        start_date="2026-12-02",
        end_date="2026-12-02",
        expected_dates=["2026-12-02"],
    )
    assert bf_res.status == "degraded_unavailable"
    assert "secret-should-not-stick-running" not in (bf_res.error_message or "")
    latest_run = store.status_summary()["recent_runs"][0]
    assert latest_run["mode"] == "backfill"
    assert latest_run["status"] == "failed"


@pytest.mark.asyncio
async def test_process_wide_active_sync_witness_for_manual_and_scheduled_runs(tmp_path):
    store = _make_store(tmp_path)
    entered = asyncio.Event()
    release = asyncio.Event()

    async def gated_ingest(spec, *, source, items, start_date, end_date):
        entered.set()
        await release.wait()
        return IngestOutcome(status="unchanged", scope_key="*")

    engine = LocalSyncEngine(store, ingest_fn=gated_ingest)
    scheduler = LocalSyncScheduler(engine)

    assert is_local_sync_active() is False
    assert scheduler.active is False

    # Manual sync_dataset (e.g. from POST /local-store/sync) must set scheduler.active & global witness
    task = asyncio.create_task(
        engine.sync_dataset("market_quotes_indices.stock_daily.none", symbols=["600519.SH"])
    )
    await entered.wait()
    assert is_local_sync_active() is True
    assert scheduler.active is True

    release.set()
    await task
    assert is_local_sync_active() is False
    assert scheduler.active is False
