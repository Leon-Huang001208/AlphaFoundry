"""Focused Phase 3 tests for finboard, llm_wiki, and model_updater + Excel relay."""

from __future__ import annotations

import asyncio
import json
from pathlib import Path

import httpx
import openpyxl
import pytest

from app.research_web.finboard import (
    DASHBOARD_TEMPLATES,
    DashboardCard,
    DashboardChart,
    DashboardSpec,
    LocalDatasetProvider,
    RwbDataHubProvider,
    audit_dashboard,
    build_dashboard_html,
)
from app.research_web.llm_wiki import (
    EQUITY_RESEARCH_TEMPLATES,
    audit_vault,
    compile_wiki_page,
    ingest_datahub_snapshot,
    ingest_weknora_source,
    init_vault,
)
from app.research_web.model_updater import (
    AssumptionUpdate,
    ExcelRelayClient,
    apply_assumption_updates,
    audit_workbook_formulas,
    repair_gbk_filename,
)


def test_finboard_providers_templates_and_dual_audit(tmp_path: Path) -> None:
    assert len(DASHBOARD_TEMPLATES) == 12
    snap_dir = tmp_path / "snap-1"
    snap_dir.mkdir()
    (snap_dir / "manifest.json").write_text(
        json.dumps({"snapshot_id": "snap-1", "source": "ext_gjresearch", "as_of": "2026-12-03"}),
        encoding="utf-8",
    )
    (snap_dir / "rows.json").write_text(
        json.dumps([{"code": "hk0700", "close": 352.0}, {"code": "hk0700", "close": 348.5}]),
        encoding="utf-8",
    )
    provider = RwbDataHubProvider(
        executor=lambda tool, args: {"source": "ext_gjresearch", "rows": [{"k": 1}]}
    )
    loaded = provider.load_snapshot_dir(snap_dir)
    assert loaded.snapshot_id == "snap-1"
    assert len(loaded.rows) == 2

    executed = provider.execute_tool("get_stock_kline", {"asset": "00700.HK"})
    assert executed.source == "ext_gjresearch"
    assert executed.rows == [{"k": 1}]

    csv_file = tmp_path / "sample.csv"
    csv_file.write_text("date,val\n2026-12-01,10\n", encoding="utf-8")
    local = LocalDatasetProvider().load_file(csv_file)
    assert local.rows == [{"date": "2026-12-01", "val": "10"}]

    good_spec = DashboardSpec(
        template="technology",
        title="AI 半导体供应链跟踪",
        subtitle="基于 DataHub 不可变快照",
        as_of="2026-12-03",
        sources=["ext_tech_industry", "ext_gjresearch"],
        cards=[DashboardCard(label="半导体产出", value="152.4", unit="指数", source="FRED")],
        charts=[
            DashboardChart(
                id="semi-ip",
                title="半导体产出走势",
                chart_type="line",
                option={
                    "xAxis": {"type": "category"},
                    "series": [{"type": "line", "data": [1, 2]}],
                },
                unit="指数",
                source="ext_tech_industry",
            )
        ],
        notes=["数据来自 DataHub 快照 snap-1"],
    )
    audit_ok = audit_dashboard(good_spec)
    assert audit_ok.passed is True
    rendered = build_dashboard_html(good_spec)
    assert "AI 半导体供应链跟踪" in rendered
    assert "data-echarts-option=" in rendered

    bad_spec = DashboardSpec(
        template="technology",
        title="综上所述，全面赋能",
        subtitle="",
        as_of="",
        sources=[],
    )
    audit_bad = audit_dashboard(bad_spec)
    assert audit_bad.passed is False
    assert "missing_as_of_timestamp" in audit_bad.visual_issues
    assert any("综上所述" in issue for issue in audit_bad.prose_issues)


def test_llm_wiki_lifecycle_divergence_and_audit(tmp_path: Path) -> None:
    assert len(EQUITY_RESEARCH_TEMPLATES) == 7
    vault = tmp_path / "research-vault"

    preview = init_vault(vault, dry_run=True)
    assert preview["dry_run"] is True
    assert not (vault / "SCHEMA.md").exists()

    init_vault(vault, dry_run=False)
    assert (vault / "SCHEMA.md").is_file()

    orig_pdf = tmp_path / "maotai_2026q3.pdf"
    orig_pdf.write_bytes(b"%PDF-1.4 dummy")
    raw_note = ingest_weknora_source(
        vault, orig_pdf, "# 茅台 2026Q3 研报要点\n营收稳健。", source_tier="broker_report"
    )
    assert raw_note.is_file()
    assert (vault / "inbox" / "maotai_2026q3.pdf").is_file()

    snap_dir = tmp_path / "snap-2"
    snap_dir.mkdir()
    (snap_dir / "rows.json").write_text(json.dumps([{"code": "600519.SH", "close": 1520.0}]))
    snap_md = ingest_datahub_snapshot(vault, snap_dir, title="茅台日线快照")
    assert snap_md.is_file()

    p1 = compile_wiki_page(
        vault,
        "贵州茅台",
        template_type="company_onepager",
        content="初始观点：渠道库存可控。",
        related_links=["白酒行业"],
    )
    compile_wiki_page(
        vault,
        "白酒行业",
        template_type="industry",
        content="行业分化加剧。",
        related_links=["贵州茅台"],
    )
    # Append divergence without overwriting initial view
    compile_wiki_page(
        vault,
        "贵州茅台",
        template_type="company_changes_divergence",
        content="分歧观点：批价短期承压。",
        preserve_divergence=True,
    )
    text = p1.read_text(encoding="utf-8")
    assert "初始观点：渠道库存可控。" in text
    assert "分歧观点：批价短期承压。" in text

    report = audit_vault(vault)
    assert report.passed is True
    assert report.missing_raw_for_inbox == []
    assert report.dangling_wikilinks == []
    assert report.orphan_wiki_pages == []


def test_model_updater_formula_protection_audit_and_excel_relay(tmp_path: Path) -> None:
    garbled = "财务模型".encode("gbk").decode("cp437")
    assert repair_gbk_filename(garbled) == "财务模型"

    wb_path = tmp_path / "model.xlsx"
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Model"
    ws["A1"] = "Revenue Growth"
    ws["B1"] = 0.10
    ws["A2"] = "Projected Rev"
    ws["B2"] = "=100*(1+B1)"
    ws["A3"] = "Wind Ref"
    ws["B3"] = '=WSD("600519.SH","close","2026-12-01")'
    wb.save(wb_path)

    out_path = tmp_path / "model_updated.xlsx"
    # Formula cell must be protected by default
    with pytest.raises(ValueError, match="formula_cell_protected"):
        apply_assumption_updates(
            wb_path, [AssumptionUpdate(sheet="Model", cell="B2", value=120)], out_path
        )

    changes = apply_assumption_updates(
        wb_path,
        [AssumptionUpdate(sheet="Model", cell="B1", value=0.15, reason="Q3 beat")],
        out_path,
    )
    assert len(changes) == 1
    assert changes[0].old_value == 0.10
    assert changes[0].new_value == 0.15

    audit = audit_workbook_formulas(out_path)
    assert audit.passed is True
    assert audit.needs_excel_relay is True
    assert len(audit.wind_formulas) == 1

    # Mock Excel relay returning recalculated workbook bytes
    recalc_bytes = out_path.read_bytes()
    transport = httpx.MockTransport(lambda req: httpx.Response(200, content=recalc_bytes))
    relay = ExcelRelayClient(
        "https://excel-relay.internal.example", token="secret", transport=transport
    )
    relay_out = tmp_path / "model_recalc.xlsx"
    receipt = asyncio.run(relay.recalculate_workbook(out_path, relay_out))
    assert receipt["status"] == "completed"
    assert receipt["wind_formula_count"] == 1
    assert relay_out.is_file()

    with pytest.raises(ValueError, match="excel_relay_url_must_be_https_or_loopback"):
        ExcelRelayClient("http://remote-insecure.example")
