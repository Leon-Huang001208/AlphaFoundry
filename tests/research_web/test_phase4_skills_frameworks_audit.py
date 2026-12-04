"""Focused Phase 4 tests for vertical research skills, framework evolution, and quant R1-R10 audit."""

from __future__ import annotations

from pathlib import Path

import pytest

from app.research_web.framework_evolution import (
    BUILTIN_RESEARCH_FRAMEWORKS,
    distill_framework_from_wiki,
    evolve_framework,
    route_frameworks,
)
from app.research_web.llm_wiki import compile_wiki_page
from app.research_web.quant_audit import (
    AUDIT_RULES,
    OosAlreadyReleasedError,
    OosReleaseGate,
    StrategySpec,
    audit_strategy_spec,
)
from app.research_web.research_skills import (
    INVESTMENT_MASTERS,
    analyze_lhb_rows,
    classify_research_text,
    detect_wyckoff_events,
    evaluate_with_investment_masters,
    filter_important_announcements,
)


def test_four_vertical_skills_on_rwb_datahub_contracts() -> None:
    # 1. kb_classify
    classified = classify_research_text(
        "600519.SH 2026Q3 财报点评：白酒渠道库存可控，归母净利稳健增长。",
        industry_lookup=lambda code: "食品饮料" if "600519" in code else None,
    )
    assert classified.category == "company_research"
    assert "食品饮料" in classified.industries
    assert "600519.SH" in classified.detected_codes

    # 2. wyckoff detector
    bars = [
        {"date": f"2026-10-{i + 1:02d}", "high": 10.5, "low": 9.5, "close": 10.0, "volume": 1000}
        for i in range(20)
    ]
    bars.append(
        {"date": "2026-11-01", "high": 10.2, "low": 9.2, "close": 9.8, "volume": 1200}
    )  # SPRING
    bars.append(
        {"date": "2026-11-02", "high": 11.2, "low": 10.1, "close": 11.0, "volume": 2500}
    )  # SOS
    events = detect_wyckoff_events(bars, lookback=20)
    event_types = {e.event_type for e in events}
    assert "SPRING" in event_types
    assert "SOS" in event_types

    # 3. announcements & lhb
    ann = filter_important_announcements(
        [
            {"title": "关于2026年度业绩预告的公告"},
            {"title": "关于召开临时股东大会的通知"},
            {"title": "关于收到证监会问询函的公告"},
        ]
    )
    assert ann.total == 3
    assert len(ann.matched) == 2
    assert ann.by_category["earnings"] == 1
    assert ann.by_category["risk_regulatory"] == 1

    lhb = analyze_lhb_rows(
        [
            {"seat_name": "机构专用", "net_buy": 50000000.0, "trade_date": "2026-12-01"},
            {"seat_name": "某游资席位", "net_buy": -20000000.0, "trade_date": "2026-12-01"},
        ]
    )
    assert lhb.total_net_buy == 30000000.0
    assert lhb.top_buy_seats[0]["seat"] == "机构专用"
    assert lhb.top_sell_seats[0]["seat"] == "某游资席位"

    # 4. 10 investment masters
    assert len(INVESTMENT_MASTERS) == 10
    score = evaluate_with_investment_masters(
        "00700.HK",
        {
            "roe": 21.0,
            "pe_ttm": 14.5,
            "pb": 2.8,
            "rev_growth": 16.0,
            "debt_to_equity": 0.4,
            "fcf_margin": 18.0,
        },
    )
    assert score.weighted_score >= 70.0
    assert score.missing_metrics == []


def test_framework_router_evolution_and_wiki_distillation(tmp_path: Path) -> None:
    assert len(BUILTIN_RESEARCH_FRAMEWORKS) == 13
    routed = route_frameworks("分析 AI 半导体算力与北美云厂 CapEx 景气度", top_k=2)
    assert routed[0].id == "ai-semiconductor-chain"

    evolved_patch = evolve_framework(
        tmp_path / "frameworks",
        routed[0],
        bump="patch",
        note="补充 HBM 良率跟踪",
        added_rules=["跟踪 HBM3E/HBM4 良率与封装产能"],
    )
    assert evolved_patch.version == "1.0.1"
    assert len(evolved_patch.evolution_log) == 1

    evolved_major = evolve_framework(
        tmp_path / "frameworks",
        evolved_patch,
        bump="major",
        note="重构推理端算力定价逻辑",
        added_rules=["区分训练与推理 CapEx 占比"],
    )
    assert evolved_major.version == "2.0.0"

    vault = tmp_path / "wiki-vault"
    compile_wiki_page(
        vault,
        "算力复盘",
        template_type="industry_chain",
        content="- 跟踪光模块季度出货增速\n- 核验云厂资本开支指引兑现度",
    )
    distilled = distill_framework_from_wiki(
        vault,
        framework_id="custom-compute-loop",
        name="自有算力复盘框架",
        source_pages=["算力复盘"],
        triggers=["算力复盘", "光模块"],
    )
    assert distilled.version == "1.0.0"
    assert len(distilled.checklist) == 2


def test_quant_r1_to_r10_audit_and_single_oos_release_gate(tmp_path: Path) -> None:
    assert len(AUDIT_RULES) == 10
    valid_spec = StrategySpec(
        strategy_id="alpha-momentum-v1",
        is_start="2020-01-01",
        is_end="2024-12-31",
        oos_start="2025-01-01",
        oos_end="2026-11-30",
        author_context_id="session-author-1",
        auditor_context_id="session-auditor-independent-2",
    )
    ok_report = audit_strategy_spec(valid_spec)
    assert ok_report.passed is True
    assert len(ok_report.passed_rules) == 10

    bad_spec = StrategySpec(
        strategy_id="alpha-leaky-v1",
        is_start="2020-01-01",
        is_end="2025-06-01",
        oos_start="2025-01-01",
        oos_end="2026-11-30",
        author_context_id="same-session",
        auditor_context_id="same-session",
        uses_lookahead_features=True,
        pit_verified=False,
    )
    bad_report = audit_strategy_spec(bad_spec)
    assert bad_report.passed is False
    assert "R1_IS_OOS_SPLIT" in bad_report.failed_rules
    assert "R2_NO_LOOKAHEAD_FEATURES" in bad_report.failed_rules
    assert "R9_PIT_DATA_VERIFIED" in bad_report.failed_rules
    assert "R10_INDEPENDENT_AUDIT_CONTEXT" in bad_report.failed_rules

    gate = OosReleaseGate(tmp_path / "oos_ledger.json")
    with pytest.raises(PermissionError, match="quant_audit_failed"):
        gate.release_oos_once(bad_spec, {"annual_excess": 0.08})

    receipt = gate.release_oos_once(valid_spec, {"annual_excess": 0.052, "sharpe": 1.65})
    assert receipt["strategy_id"] == "alpha-momentum-v1"
    assert receipt["oos_metrics"]["sharpe"] == 1.65

    with pytest.raises(OosAlreadyReleasedError):
        gate.release_oos_once(valid_spec, {"annual_excess": 0.052})
