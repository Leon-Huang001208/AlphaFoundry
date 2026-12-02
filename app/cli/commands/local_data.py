"""CLI commands (`rwb local-data ...`) for WorkDisk local data store and incremental sync."""

from __future__ import annotations

import asyncio
import json
import logging
import sys
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import date, timedelta
from pathlib import Path
from typing import Any

import click


def _emit_json(payload: Any) -> None:
    click.echo(json.dumps(payload, ensure_ascii=False, indent=2, default=str))


@contextmanager
def _json_output_guard(enabled: bool) -> Iterator[None]:
    """Keep all logging and structlog output off stdout when --json is active."""
    if not enabled:
        yield
        return

    from app.cli.main import _machine_output_logging

    try:
        import structlog
    except ImportError:
        structlog = None  # type: ignore[assignment]

    prev_cfg: dict[str, Any] | None = None
    prev_levels: list[tuple[logging.Handler, int]] = []
    for handler in logging.getLogger().handlers:
        if isinstance(handler, logging.StreamHandler) and not isinstance(
            handler, logging.FileHandler
        ):
            prev_levels.append((handler, handler.level))
            handler.setLevel(logging.CRITICAL)

    if structlog is not None:
        try:
            prev_cfg = structlog.get_config()
            structlog.configure(
                processors=[
                    structlog.processors.JSONRenderer(),
                ],
                logger_factory=structlog.PrintLoggerFactory(file=sys.stderr),
                wrapper_class=structlog.make_filtering_bound_logger(logging.CRITICAL),
                cache_logger_on_first_use=False,
            )
        except (TypeError, ValueError, RuntimeError):
            prev_cfg = None

    try:
        with _machine_output_logging(True):
            yield
    finally:
        for handler, lvl in prev_levels:
            handler.setLevel(lvl)
        if structlog is not None and prev_cfg is not None:
            try:
                structlog.reset_defaults()
                if prev_cfg:
                    structlog.configure(**prev_cfg)
            except (TypeError, ValueError, RuntimeError) as exc:
                sys.stderr.write(f"structlog restore skipped: {type(exc).__name__}\n")


def _handle_error(exc: Exception, *, as_json: bool) -> None:
    from app.research_web.local_store.models import LocalStoreError

    if isinstance(exc, LocalStoreError):
        if as_json:
            _emit_json({"ok": False, "error": exc.to_dict()})
            raise SystemExit(1) from exc
        raise click.ClickException(f"[{exc.code}] {exc.message}") from exc
    if as_json:
        _emit_json({"ok": False, "error": {"code": type(exc).__name__, "message": str(exc)}})
        raise SystemExit(1) from exc
    raise click.ClickException(str(exc)) from exc


def _build_store(root: Path | None, require_workdisk: bool | None) -> Any:
    from app.research_web.local_store.storage import LocalDataStore

    return LocalDataStore(root, require_workdisk=require_workdisk)


def _build_engine(
    store: Any,
    *,
    data_home: Path | None = None,
    zq_archive: Path | None = None,
) -> Any:
    from app.research_web.local_store.sync_engine import LocalSyncEngine

    return LocalSyncEngine(store, data_home=data_home, zq_archive=zq_archive)


def _date_range(start_str: str, end_str: str) -> list[date]:
    start = date.fromisoformat(start_str)
    end = date.fromisoformat(end_str)
    if end < start:
        raise click.BadParameter("end-date must be >= start-date")
    days: list[date] = []
    cur = start
    while cur <= end:
        days.append(cur)
        cur += timedelta(days=1)
    return days


@click.group("local-data", help="管理 WorkDisk 本地数据存储、容量估算、增量同步与缺口检查")
def local_data_group() -> None:
    """WorkDisk local market/research data store CLI."""


@local_data_group.command("estimate")
@click.option("--json", "as_json", is_flag=True, help="以 JSON 格式输出估算报告")
def cmd_estimate(as_json: bool) -> None:
    """Estimate WorkDisk full vs lightweight 1y/5y/10y storage footprint."""
    try:
        with _json_output_guard(as_json):
            from app.research_web.local_store.models import estimate_storage_footprint

            est = estimate_storage_footprint()
            payload = est.to_dict()
        if as_json:
            _emit_json(payload)
            return
        click.echo(f"Free space on target volume: {est.workdisk_free_bytes / (1024**3):.1f} GiB")
        click.echo(
            f"Full footprint   (1y/5y/10y): {est.full_1y_gb} / {est.full_5y_gb} / {est.full_10y_gb} GB"
        )
        click.echo(
            "Lightweight      (1y/5y/10y): "
            f"{est.lightweight_1y_gb} / {est.lightweight_5y_gb} / {est.lightweight_10y_gb} GB"
        )
        for cat in est.categories:
            click.echo(
                f"  - {cat.key}: 1y={cat.year_1_gb_low}-{cat.year_1_gb_high} GB, "
                f"5y={cat.year_5_gb_low}-{cat.year_5_gb_high} GB, "
                f"10y={cat.year_10_gb_low}-{cat.year_10_gb_high} GB"
            )
    except Exception as exc:  # noqa: BLE001
        _handle_error(exc, as_json=as_json)


@local_data_group.command("init")
@click.option("--root", type=click.Path(path_type=Path), default=None, help="本地存储根目录")
@click.option(
    "--require-workdisk/--no-require-workdisk",
    default=None,
    help="是否强制校验 WorkDisk APFS UUID",
)
@click.option("--json", "as_json", is_flag=True, help="以 JSON 格式输出")
def cmd_init(root: Path | None, require_workdisk: bool | None, as_json: bool) -> None:
    """Initialize catalog.sqlite3, manifest, and partition directory layout."""
    try:
        with _json_output_guard(as_json):
            store = _build_store(root, require_workdisk)
            status = store.initialize()
            payload = status.to_dict()
        if as_json:
            _emit_json(payload)
            return
        click.echo(f"Initialized local store at {status.root} (uuid={status.volume_uuid})")
    except Exception as exc:  # noqa: BLE001
        _handle_error(exc, as_json=as_json)


@local_data_group.command("sync")
@click.option("--root", type=click.Path(path_type=Path), default=None, help="本地存储根目录")
@click.option(
    "--require-workdisk/--no-require-workdisk",
    default=None,
    help="是否强制校验 WorkDisk APFS UUID",
)
@click.option("--category", "categories", multiple=True, help="按数据大类过滤")
@click.option("--dataset", "datasets", multiple=True, help="按数据集 ID 过滤")
@click.option("--cadence", "cadences", multiple=True, help="按同步频率过滤")
@click.option("--source", default=None, help="指定上游来源")
@click.option("--symbol", "--symbols", "symbols", multiple=True, help="指定标的代码列表")
@click.option("--start-date", default=None, help="起始日期 YYYY-MM-DD")
@click.option("--end-date", default=None, help="结束日期 YYYY-MM-DD")
@click.option("--all-universe", is_flag=True, help="覆盖全部标的池")
@click.option("--resume/--no-resume", default=True, help="是否从断点水位线续传")
@click.option("--batch-size", type=int, default=None, help="单批标的数上限")
@click.option("--dry-run", is_flag=True, help="仅预览同步计划，不写盘")
@click.option(
    "--data-home", type=click.Path(path_type=Path), default=None, help="RWB data_home 路径"
)
@click.option("--zq-archive", type=click.Path(path_type=Path), default=None, help="ZQ 归档路径")
@click.option("--json", "as_json", is_flag=True, help="以 JSON 格式输出")
def cmd_sync(
    root: Path | None,
    require_workdisk: bool | None,
    categories: tuple[str, ...],
    datasets: tuple[str, ...],
    cadences: tuple[str, ...],
    source: str | None,
    symbols: tuple[str, ...],
    start_date: str | None,
    end_date: str | None,
    all_universe: bool,
    resume: bool,
    batch_size: int | None,
    dry_run: bool,
    data_home: Path | None,
    zq_archive: Path | None,
    as_json: bool,
) -> None:
    """Run incremental sync across selected categories, datasets, or cadences."""
    try:
        symbol_list = [s.strip() for item in symbols for s in item.split(",") if s.strip()] or None
        with _json_output_guard(as_json):
            store = _build_store(root, require_workdisk)
            engine = _build_engine(store, data_home=data_home, zq_archive=zq_archive)
            result = asyncio.run(
                engine.sync_all(
                    categories=list(categories) or None,
                    datasets=list(datasets) or None,
                    cadences=list(cadences) or None,
                    source=source,
                    symbols=symbol_list,
                    start_date=start_date,
                    end_date=end_date,
                    all_universe=all_universe,
                    resume=resume,
                    batch_size=batch_size,
                    dry_run=dry_run,
                )
            )
            payload = result.to_dict()
        if as_json:
            _emit_json(payload)
            return
        click.echo(
            f"sync_all run_id={result.run_id} status={result.status} "
            f"inserted={result.inserted} updated={result.updated} unchanged={result.unchanged}"
        )
    except Exception as exc:  # noqa: BLE001
        _handle_error(exc, as_json=as_json)


@local_data_group.command("import-cache")
@click.option("--root", type=click.Path(path_type=Path), default=None, help="本地存储根目录")
@click.option(
    "--require-workdisk/--no-require-workdisk",
    default=None,
    help="是否强制校验 WorkDisk APFS UUID",
)
@click.option(
    "--data-home", type=click.Path(path_type=Path), default=None, help="RWB data_home 路径"
)
@click.option("--zq-archive", type=click.Path(path_type=Path), default=None, help="ZQ 归档路径")
@click.option("--json", "as_json", is_flag=True, help="以 JSON 格式输出")
def cmd_import_cache(
    root: Path | None,
    require_workdisk: bool | None,
    data_home: Path | None,
    zq_archive: Path | None,
    as_json: bool,
) -> None:
    """Import existing local market-cache / ZQ / BEA / CFTC / warehouse caches into WorkDisk."""
    try:
        with _json_output_guard(as_json):
            store = _build_store(root, require_workdisk)
            engine = _build_engine(store, data_home=data_home, zq_archive=zq_archive)
            result = asyncio.run(
                engine.import_existing_caches(data_home=data_home, zq_archive=zq_archive)
            )
            payload = result.to_dict()
        if as_json:
            _emit_json(payload)
            return
        click.echo(
            f"import-cache run_id={result.run_id} status={result.status} "
            f"inserted={result.inserted} updated={result.updated} unchanged={result.unchanged}"
        )
    except Exception as exc:  # noqa: BLE001
        _handle_error(exc, as_json=as_json)


@local_data_group.command("backfill")
@click.option("--root", type=click.Path(path_type=Path), default=None, help="本地存储根目录")
@click.option(
    "--require-workdisk/--no-require-workdisk",
    default=None,
    help="是否强制校验 WorkDisk APFS UUID",
)
@click.option("--dataset", required=True, help="目标数据集 ID")
@click.option("--symbol", required=True, help="标的代码或 scope_key")
@click.option("--start-date", required=True, help="起始日期 YYYY-MM-DD")
@click.option("--end-date", required=True, help="结束日期 YYYY-MM-DD")
@click.option("--source", default=None, help="指定上游来源")
@click.option(
    "--data-home", type=click.Path(path_type=Path), default=None, help="RWB data_home 路径"
)
@click.option("--zq-archive", type=click.Path(path_type=Path), default=None, help="ZQ 归档路径")
@click.option("--json", "as_json", is_flag=True, help="以 JSON 格式输出")
def cmd_backfill(
    root: Path | None,
    require_workdisk: bool | None,
    dataset: str,
    symbol: str,
    start_date: str,
    end_date: str,
    source: str | None,
    data_home: Path | None,
    zq_archive: Path | None,
    as_json: bool,
) -> None:
    """Backfill missing historical date ranges for a dataset and symbol."""
    try:
        with _json_output_guard(as_json):
            store = _build_store(root, require_workdisk)
            engine = _build_engine(store, data_home=data_home, zq_archive=zq_archive)
            result = asyncio.run(
                engine.backfill(
                    dataset,
                    symbol=symbol,
                    start_date=start_date,
                    end_date=end_date,
                    source=source,
                )
            )
            payload = result.to_dict()
        if as_json:
            _emit_json(payload)
            return
        click.echo(
            f"backfill dataset={result.dataset_id} status={result.status} "
            f"inserted={result.inserted} updated={result.updated}"
        )
    except Exception as exc:  # noqa: BLE001
        _handle_error(exc, as_json=as_json)


@local_data_group.command("gaps")
@click.option("--root", type=click.Path(path_type=Path), default=None, help="本地存储根目录")
@click.option(
    "--require-workdisk/--no-require-workdisk",
    default=None,
    help="是否强制校验 WorkDisk APFS UUID",
)
@click.option("--dataset", required=True, help="数据集 ID")
@click.option("--symbol", default=None, help="标的或 scope_key 筛选")
@click.option("--source", default=None, help="来源筛选")
@click.option("--limit", type=int, default=200, show_default=True, help="最大返回条数")
@click.option("--detect", is_flag=True, help="结合日期范围实时计算缺口并写回 catalog")
@click.option("--start-date", default=None, help="配合 --detect 使用的起始日期 YYYY-MM-DD")
@click.option("--end-date", default=None, help="配合 --detect 使用的结束日期 YYYY-MM-DD")
@click.option("--json", "as_json", is_flag=True, help="以 JSON 格式输出")
def cmd_gaps(
    root: Path | None,
    require_workdisk: bool | None,
    dataset: str,
    symbol: str | None,
    source: str | None,
    limit: int,
    detect: bool,
    start_date: str | None,
    end_date: str | None,
    as_json: bool,
) -> None:
    """List open gaps or run gap detection against a date range."""
    try:
        if detect:
            if not symbol or not start_date or not end_date:
                raise click.BadParameter("--detect requires --symbol, --start-date, and --end-date")
            with _json_output_guard(as_json):
                store = _build_store(root, require_workdisk)
                expected_dates = [d for d in _date_range(start_date, end_date) if d.weekday() < 5]
                report = store.detect_gaps(
                    dataset,
                    symbol,
                    expected_dates,
                    source=source,
                    record_to_catalog=True,
                )
                payload = report.to_dict()
            if as_json:
                _emit_json(payload)
                return
            click.echo(
                f"gaps dataset={report.dataset_id} scope={report.scope_key} "
                f"present={report.present_count}/{report.expected_count} "
                f"missing={len(report.missing_dates)}"
            )
            return

        with _json_output_guard(as_json):
            store = _build_store(root, require_workdisk)
            gaps = store.list_open_gaps(dataset, scope_key=symbol, source=source, limit=limit)
            payload = {"dataset_id": dataset, "symbol": symbol, "count": len(gaps), "gaps": gaps}
        if as_json:
            _emit_json(payload)
            return
        click.echo(f"Open gaps for {dataset}: {len(gaps)}")
        for gap in gaps:
            click.echo(
                f"  - {gap.get('scope_key')} date={gap.get('missing_date')} "
                f"source={gap.get('source')} state={gap.get('state')}"
            )
    except Exception as exc:  # noqa: BLE001
        _handle_error(exc, as_json=as_json)


@local_data_group.command("status")
@click.option("--root", type=click.Path(path_type=Path), default=None, help="本地存储根目录")
@click.option(
    "--require-workdisk/--no-require-workdisk",
    default=None,
    help="是否强制校验 WorkDisk APFS UUID",
)
@click.option("--no-disk-usage", is_flag=True, help="跳过磁盘体积统计")
@click.option("--json", "as_json", is_flag=True, help="以 JSON 格式输出")
def cmd_status(
    root: Path | None,
    require_workdisk: bool | None,
    no_disk_usage: bool,
    as_json: bool,
) -> None:
    """Show WorkDisk readiness, dataset counts, watermarks, recent runs, and usage."""
    try:
        with _json_output_guard(as_json):
            store = _build_store(root, require_workdisk)
            summary = store.status_summary(include_disk_usage=not no_disk_usage)
        if as_json:
            _emit_json(summary)
            return
        wd = summary.get("workdisk", {})
        click.echo(
            f"WorkDisk verified={wd.get('verified')} root={wd.get('root')} "
            f"initialized={summary.get('initialized')}"
        )
    except Exception as exc:  # noqa: BLE001
        _handle_error(exc, as_json=as_json)


@local_data_group.command("read")
@click.option("--root", type=click.Path(path_type=Path), default=None, help="本地存储根目录")
@click.option(
    "--require-workdisk/--no-require-workdisk",
    default=None,
    help="是否强制校验 WorkDisk APFS UUID",
)
@click.option("--dataset", required=True, help="数据集 ID")
@click.option("--symbol", default=None, help="标的代码筛选")
@click.option("--start-date", default=None, help="起始日期 YYYY-MM-DD")
@click.option("--end-date", default=None, help="结束日期 YYYY-MM-DD")
@click.option("--as-of", default=None, help="PIT 时点过滤 (ISO-8601 UTC)")
@click.option("--source", default=None, help="来源筛选")
@click.option("--limit", type=int, default=100, show_default=True, help="最大返回条数")
@click.option("--json", "as_json", is_flag=True, help="以 JSON 格式输出")
def cmd_read(
    root: Path | None,
    require_workdisk: bool | None,
    dataset: str,
    symbol: str | None,
    start_date: str | None,
    end_date: str | None,
    as_of: str | None,
    source: str | None,
    limit: int,
    as_json: bool,
) -> None:
    """Read normalized records directly from local partition SQLite files."""
    try:
        with _json_output_guard(as_json):
            store = _build_store(root, require_workdisk)
            result = store.query_records(
                dataset,
                symbol=symbol,
                start_date=start_date,
                end_date=end_date,
                as_of=as_of,
                source=source,
                limit=limit,
            )
            payload = result.to_dict()
        if as_json:
            _emit_json(payload)
            return
        click.echo(
            f"Read dataset={result.dataset_id} rows={len(result.records)}/{result.total_count} "
            f"pit_complete={result.pit_complete}"
        )
        for row in result.records[:10]:
            click.echo(f"  {json.dumps(row, ensure_ascii=False, default=str)}")
    except Exception as exc:  # noqa: BLE001
        _handle_error(exc, as_json=as_json)
