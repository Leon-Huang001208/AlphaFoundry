"""API 端点测试"""

import re
from pathlib import Path
from unittest.mock import AsyncMock, MagicMock

from fastapi.testclient import TestClient

from app.api.main import app
from app.api.routes.assets import get_asset_service
from app.api.routes.ingest import get_ingest_service
from app.api.routes.review import get_review_service
from app.api.routes.scenarios import get_scenario_service
from app.api.routes.signals import get_signal_service
from cognitive_agents import AgentWorkflowResult, CommitteeSynthesis
from core.contracts import AlphaSignal, AssetAnalysisSnapshot, ScenarioHypothesis, ScenarioSet

client = TestClient(app)
REPO_ROOT = Path(__file__).resolve().parents[2]


# ─── 健康检查 ───────────────────────────────────────────


class TestHealthCheck:
    def test_health(self):
        resp = client.get("/health")
        assert resp.status_code == 200
        data = resp.json()
        assert data["status"] == "ok"
        assert "app_env" in data
        assert "persistence" in data
        assert "database_connected" in data["persistence"]
        assert "status" in data["persistence"]

    def test_index(self):
        resp = client.get("/")
        assert resp.status_code == 200
        assert "Research Workbench" in resp.text
        assert resp.headers.get("cache-control") == "no-store, max-age=0"


class TestLegacyWebStaticAssets:
    def test_all_local_template_and_module_assets_exist_and_serve_200(self):
        web_dir = REPO_ROOT / "app" / "web"
        static_dir = (web_dir / "static").resolve()
        index_html = (web_dir / "templates" / "index.html").read_text(encoding="utf-8")

        html_refs = re.findall(
            r'<(?:link|script|img)\b[^>]*?\b(?:href|src)="(/static/[^"?#]+)(?:\?[^"]*)?"',
            index_html,
        )
        assert html_refs, "Expected local /static/ references in app/web/templates/index.html"

        es_import_re = re.compile(
            r"""^\s*(?:import|export)\b[^;\n]*?\bfrom\s+['"](\./[^'"?#]+)(?:\?[^'"]*)?['"]""",
            re.MULTILINE,
        )
        js_files = sorted((static_dir / "js").glob("*.js"))
        assert len(js_files) == 17, f"Expected 17 retained JS modules, got {len(js_files)}"
        all_web_files = [p for p in web_dir.rglob("*") if p.is_file()]
        assert (
            len(all_web_files) == 22
        ), f"Expected 22 retained app/web files, got {len(all_web_files)}"

        static_paths: set[str] = set(html_refs)
        for js_file in js_files:
            content = js_file.read_text(encoding="utf-8")
            for rel_import in es_import_re.findall(content):
                resolved = (js_file.parent / rel_import).resolve()
                assert resolved.is_file(), f"Missing ES import {rel_import} in {js_file.name}"
                rel_to_static = resolved.relative_to(static_dir).as_posix()
                static_paths.add(f"/static/{rel_to_static}")

        for url_path in sorted(static_paths):
            rel_path = url_path.removeprefix("/static/")
            disk_path = (static_dir / rel_path).resolve()
            assert disk_path.is_file() and disk_path.is_relative_to(
                static_dir
            ), f"Missing static asset on disk: {url_path}"
            resp = client.get(url_path)
            assert resp.status_code == 200, f"GET {url_path} returned {resp.status_code}"
            if url_path.endswith((".js", ".css")):
                assert resp.headers.get("cache-control") == "no-store, max-age=0"
                assert resp.headers.get("pragma") == "no-cache"
                assert resp.headers.get("expires") == "0"

    def test_deleted_class_a_assets_return_404_and_have_no_dangling_references(self):
        static_dir = REPO_ROOT / "app" / "web" / "static"
        deleted_assets = (
            "script.js",
            "js/closed-loop.js",
            "js/scenario.js",
            "js/review.js",
            "js/ingest.js",
            "js/industry.js",
            "js/navigation-curation.js",
            "js/signals.js",
            "js/signal-detail.js",
            "js/search.js",
            "js/event-signal.js",
            "js/memory.js",
        )
        for rel_asset in deleted_assets:
            assert not (static_dir / rel_asset).exists()
            resp = client.get(f"/static/{rel_asset}")
            assert resp.status_code == 404, f"Deleted asset /static/{rel_asset} must return 404"

        retired_names = (
            "closed-loop.js",
            "script.js",
            "scenario.js",
            "review.js",
            "ingest.js",
            "industry.js",
            "navigation-curation.js",
            "signals.js",
            "signal-detail.js",
            "search.js",
            "event-signal.js",
            "memory.js",
        )
        scan_roots = ("app/web", "app/api", "app/research_web", "tests", "scripts")
        skip_parts = {"__pycache__", "node_modules", "shell-dist", "qa-dist"}
        allowed_suffixes = {".py", ".js", ".mjs", ".ts", ".tsx", ".html", ".css", ".sh"}
        this_file = Path(__file__).resolve()

        dangling: list[str] = []
        for root_rel in scan_roots:
            root_path = REPO_ROOT / root_rel
            for file_path in root_path.rglob("*"):
                if (
                    not file_path.is_file()
                    or file_path.resolve() == this_file
                    or any(part in skip_parts for part in file_path.parts)
                    or file_path.suffix not in allowed_suffixes
                ):
                    continue
                text = file_path.read_text(encoding="utf-8", errors="ignore")
                for needle in retired_names:
                    if re.search(rf"(?<![A-Za-z0-9_-]){re.escape(needle)}(?![A-Za-z0-9_-])", text):
                        dangling.append(f"{file_path.relative_to(REPO_ROOT)}:{needle}")
        assert dangling == [], f"Dangling retired asset references found: {dangling}"


# ─── 资产分析 ───────────────────────────────────────────


class TestAssetsAPI:
    def test_analyze_asset(self):
        from datetime import UTC, datetime

        mock_service = MagicMock()
        mock_snapshot = AssetAnalysisSnapshot(
            canonical_id="600000.SH",
            as_of=datetime(2026, 5, 5, 12, 0, 0, tzinfo=UTC),
            financial={"revenue": {"ttm": 15000000000}},
            valuation={"pe_ttm": 24.9},
        )
        mock_service.generate_snapshot = AsyncMock(return_value=mock_snapshot)

        app.dependency_overrides[get_asset_service] = lambda: mock_service
        try:
            resp = client.post(
                "/api/assets/analyze",
                json={"canonical_id": "600000.SH", "source": "mock"},
            )
            assert resp.status_code == 200
            data = resp.json()
            assert data["canonical_id"] == "600000.SH"
            assert "financial" in data
            assert "valuation" in data
        finally:
            app.dependency_overrides.pop(get_asset_service, None)

    def test_get_asset_snapshot(self):
        mock_service = MagicMock()
        mock_snapshot = AssetAnalysisSnapshot(
            canonical_id="600000.SH",
            as_of="2026-05-05T12:00:00Z",
            valuation={"pe_ttm": 24.9},
        )
        mock_service.get_latest_snapshot.return_value = mock_snapshot

        app.dependency_overrides[get_asset_service] = lambda: mock_service
        try:
            resp = client.get("/api/assets/600000.SH")
            assert resp.status_code == 200
            data = resp.json()
            assert data["canonical_id"] == "600000.SH"
        finally:
            app.dependency_overrides.pop(get_asset_service, None)

    def test_get_asset_snapshot_not_found(self):
        mock_service = MagicMock()
        mock_service.get_latest_snapshot.return_value = None

        app.dependency_overrides[get_asset_service] = lambda: mock_service
        try:
            resp = client.get("/api/assets/NOTEXIST")
            assert resp.status_code == 404
        finally:
            app.dependency_overrides.pop(get_asset_service, None)

    def test_analyze_with_as_of(self):
        from datetime import UTC, datetime

        mock_service = MagicMock()
        mock_snapshot = AssetAnalysisSnapshot(
            canonical_id="000001.SZ",
            as_of=datetime(2026, 1, 1, 0, 0, 0, tzinfo=UTC),
        )
        mock_service.generate_snapshot = AsyncMock(return_value=mock_snapshot)

        app.dependency_overrides[get_asset_service] = lambda: mock_service
        try:
            resp = client.post(
                "/api/assets/analyze",
                json={
                    "canonical_id": "000001.SZ",
                    "as_of": "2026-01-01T00:00:00Z",
                    "source": "mock",
                },
            )
            assert resp.status_code == 200
            data = resp.json()
            assert data["canonical_id"] == "000001.SZ"
        finally:
            app.dependency_overrides.pop(get_asset_service, None)

    def test_asset_agent_committee(self):
        from app.api.routes.assets import get_asset_committee_service

        mock_service = MagicMock()
        mock_service.analyze = AsyncMock(
            return_value=AgentWorkflowResult(
                workflow_id="workflow_asset_committee_v1",
                target_id="300308.SZ",
                views=[],
                synthesis=CommitteeSynthesis(
                    synthesis_id="synthesis_workflow_asset_committee_v1_300308_SZ_no_event",
                    workflow_id="workflow_asset_committee_v1",
                    target_id="300308.SZ",
                    final_view="bullish",
                    confidence=0.72,
                    thesis="多维观点偏积极",
                    rationale=["Direction scores: {'bullish': 2.1}."],
                    metadata={"view_count": 3},
                ),
            )
        )

        app.dependency_overrides[get_asset_committee_service] = lambda: mock_service
        try:
            resp = client.post(
                "/api/assets/agent-committee",
                json={"canonical_id": "300308.SZ", "question": "是否进入研究池？"},
            )
            assert resp.status_code == 200
            data = resp.json()
            assert data["workflow_id"] == "workflow_asset_committee_v1"
            assert data["synthesis"]["final_view"] == "bullish"
            assert data["synthesis"]["metadata"]["view_count"] == 3
        finally:
            app.dependency_overrides.pop(get_asset_committee_service, None)

    def test_official_evidence_backfill_cninfo(self):
        from app.api.routes.assets import get_official_evidence_backfill_service

        mock_service = MagicMock()
        mock_service.backfill_cninfo = AsyncMock(
            return_value={"processed": 2, "events": 3, "failed": 0}
        )

        app.dependency_overrides[get_official_evidence_backfill_service] = lambda: mock_service
        try:
            resp = client.post(
                "/api/assets/official-evidence/backfill-cninfo",
                json={"limit": 2, "offset": 1},
            )
            assert resp.status_code == 200
            assert resp.json() == {"processed": 2, "events": 3, "failed": 0}
            mock_service.backfill_cninfo.assert_awaited_once_with(limit=2, offset=1)
        finally:
            app.dependency_overrides.pop(get_official_evidence_backfill_service, None)


# ─── 情景分析 ───────────────────────────────────────────


class TestScenariosAPI:
    def test_generate_scenarios(self):
        mock_service = MagicMock()
        mock_scenario_set = ScenarioSet(
            set_id="set-001",
            question="黄金价格走势",
            hypotheses=[
                ScenarioHypothesis(
                    scenario_id="h1",
                    title="看涨",
                    horizon="mid",
                    probability=0.4,
                    confidence=0.7,
                    assumptions=["美联储降息"],
                ),
            ],
            normalization_check=True,
        )
        mock_service.generate_scenario_set.return_value = mock_scenario_set

        app.dependency_overrides[get_scenario_service] = lambda: mock_service
        try:
            resp = client.post(
                "/api/scenarios/generate",
                json={"topic": "黄金价格走势"},
            )
            assert resp.status_code == 200
            data = resp.json()
            assert data["set_id"] == "set-001"
            assert data["question"] == "黄金价格走势"
            assert len(data["hypotheses"]) == 1
            assert data["hypotheses"][0]["title"] == "看涨"
        finally:
            app.dependency_overrides.pop(get_scenario_service, None)

    def test_get_scenario_set_not_found(self):
        resp = client.get("/api/scenarios/nonexistent")
        assert resp.status_code == 404


# ─── 审核 ───────────────────────────────────────────────


class TestReviewAPI:
    def test_list_pending_empty(self):
        mock_service = MagicMock()
        mock_service.list_pending_assertions.return_value = []

        app.dependency_overrides[get_review_service] = lambda: mock_service
        try:
            resp = client.get("/api/review/pending")
            assert resp.status_code == 200
            assert resp.json() == []
        finally:
            app.dependency_overrides.pop(get_review_service, None)

    def test_review_stats(self):
        mock_service = MagicMock()
        mock_service.get_statistics.return_value = {
            "pending_assertions": 5,
            "approved_assertions": 10,
            "rejected_assertions": 2,
            "pending_events": 0,
        }

        app.dependency_overrides[get_review_service] = lambda: mock_service
        try:
            resp = client.get("/api/review/stats")
            assert resp.status_code == 200
            data = resp.json()
            assert data["pending_assertions"] == 5
            assert data["approved_assertions"] == 10
        finally:
            app.dependency_overrides.pop(get_review_service, None)

    def test_approve_item(self):
        mock_service = MagicMock()
        mock_service.approve_assertion.return_value = True

        app.dependency_overrides[get_review_service] = lambda: mock_service
        try:
            resp = client.post("/api/review/approve/assertion-001")
            assert resp.status_code == 200
            data = resp.json()
            assert data["action"] == "approved"
            assert data["success"] is True
        finally:
            app.dependency_overrides.pop(get_review_service, None)

    def test_reject_item(self):
        mock_service = MagicMock()
        mock_service.reject_assertion.return_value = True

        app.dependency_overrides[get_review_service] = lambda: mock_service
        try:
            resp = client.post("/api/review/reject/assertion-002")
            assert resp.status_code == 200
            data = resp.json()
            assert data["action"] == "rejected"
            assert data["success"] is True
        finally:
            app.dependency_overrides.pop(get_review_service, None)

    def test_approve_not_found(self):
        mock_service = MagicMock()
        mock_service.approve_assertion.return_value = False

        app.dependency_overrides[get_review_service] = lambda: mock_service
        try:
            resp = client.post("/api/review/approve/nonexistent")
            assert resp.status_code == 404
        finally:
            app.dependency_overrides.pop(get_review_service, None)


# ─── 信号 ───────────────────────────────────────────────


class TestSignalsAPI:
    def test_create_signal(self):
        mock_service = MagicMock()
        mock_signal = AlphaSignal(
            signal_id="sig-001",
            subject_id="600000.SH",
            horizon="20d",
            thesis="黄金看涨",
            score=0.8,
            confidence=0.7,
            status="research_only",
        )
        mock_service.create_signal.return_value = mock_signal

        app.dependency_overrides[get_signal_service] = lambda: mock_service
        try:
            resp = client.post(
                "/api/signals/create",
                json={
                    "subject_id": "600000.SH",
                    "thesis": "黄金看涨",
                    "horizon": "20d",
                    "score": 0.8,
                    "confidence": 0.7,
                },
            )
            assert resp.status_code == 200
            data = resp.json()
            assert data["signal_id"] == "sig-001"
            assert data["thesis"] == "黄金看涨"
        finally:
            app.dependency_overrides.pop(get_signal_service, None)

    def test_list_signals(self):
        mock_service = MagicMock()
        mock_service.list_signals.return_value = []

        app.dependency_overrides[get_signal_service] = lambda: mock_service
        try:
            resp = client.get("/api/signals/list")
            assert resp.status_code == 200
            assert resp.json() == []
        finally:
            app.dependency_overrides.pop(get_signal_service, None)

    def test_validate_signal(self):
        mock_service = MagicMock()
        mock_signal = AlphaSignal(
            signal_id="sig-001",
            subject_id="600000.SH",
            horizon="20d",
            thesis="测试",
            score=0.5,
            confidence=0.5,
        )
        mock_service.get_signal.return_value = mock_signal
        mock_service.validate_signal.return_value = {
            "signal_id": "sig-001",
            "composite_score": 0.65,
            "features": {"f1": 1.0},
            "backtest": {"sharpe": 1.2},
            "validated_at": "2026-05-05T12:00:00",
        }

        app.dependency_overrides[get_signal_service] = lambda: mock_service
        try:
            resp = client.post("/api/signals/validate/sig-001")
            assert resp.status_code == 200
            data = resp.json()
            assert data["composite_score"] == 0.65
        finally:
            app.dependency_overrides.pop(get_signal_service, None)

    def test_validate_signal_not_found(self):
        mock_service = MagicMock()
        mock_service.get_signal.return_value = None

        app.dependency_overrides[get_signal_service] = lambda: mock_service
        try:
            resp = client.post("/api/signals/validate/nonexistent")
            assert resp.status_code == 404
        finally:
            app.dependency_overrides.pop(get_signal_service, None)

    def test_promote_signal(self):
        mock_service = MagicMock()
        mock_signal = AlphaSignal(
            signal_id="sig-001",
            subject_id="600000.SH",
            horizon="20d",
            thesis="测试",
            score=0.5,
            confidence=0.5,
            status="research_only",
        )
        mock_service.get_signal.return_value = mock_signal
        promoted_signal = AlphaSignal(
            signal_id="sig-001",
            subject_id="600000.SH",
            horizon="20d",
            thesis="测试",
            score=0.5,
            confidence=0.5,
            status="candidate",
        )
        mock_service.promote_signal.return_value = promoted_signal

        app.dependency_overrides[get_signal_service] = lambda: mock_service
        try:
            resp = client.post("/api/signals/promote/sig-001?new_status=candidate")
            assert resp.status_code == 200
            data = resp.json()
            assert data["success"] is True
            assert data["new_status"] == "candidate"
        finally:
            app.dependency_overrides.pop(get_signal_service, None)

    def test_promote_signal_not_found(self):
        mock_service = MagicMock()
        mock_service.get_signal.return_value = None

        app.dependency_overrides[get_signal_service] = lambda: mock_service
        try:
            resp = client.post("/api/signals/promote/nonexistent")
            assert resp.status_code == 404
        finally:
            app.dependency_overrides.pop(get_signal_service, None)


# ─── 摄入 ───────────────────────────────────────────────


class TestIngestAPI:
    def test_ingest_text(self):
        mock_service = MagicMock()
        mock_service.ingest_text.return_value = {
            "doc_id": "doc-001",
            "title": "测试文档",
            "assertions_extracted": 3,
            "assertions_approved": 2,
            "assertions_pending": 1,
            "events_extracted": 1,
            "events_approved": 1,
            "events_pending": 0,
        }

        app.dependency_overrides[get_ingest_service] = lambda: mock_service
        try:
            resp = client.post(
                "/api/ingest/text",
                json={
                    "text": "这是测试文本",
                    "source_type": "report",
                    "source_name": "test",
                    "title": "测试文档",
                },
            )
            assert resp.status_code == 200
            data = resp.json()
            assert data["doc_id"] == "doc-001"
            assert data["assertions_extracted"] == 3
        finally:
            app.dependency_overrides.pop(get_ingest_service, None)


# ─── 流水线 ────────────────────────────────────────────


class TestPipelineAPI:
    def test_run_asset_analysis(self):
        from datetime import UTC, datetime

        mock_snapshot = AssetAnalysisSnapshot(
            snapshot_id="snap-001",
            canonical_id="asset-001",
            as_of=datetime.now(UTC),
        )

        # Create a mock pipeline that returns the expected snapshot
        mock_pipeline = MagicMock()
        mock_pipeline.run_asset_analysis = AsyncMock(return_value=mock_snapshot)

        from app.api.routes.pipeline import get_pipeline

        app.dependency_overrides[get_pipeline] = lambda: mock_pipeline
        try:
            resp = client.post(
                "/api/pipeline/asset-analysis",
                json={"asset_id": "asset-001"},
            )
            assert resp.status_code == 200
            data = resp.json()
            assert data["canonical_id"] == "asset-001"
        finally:
            app.dependency_overrides.pop(get_pipeline, None)


# ─── 图谱 ───────────────────────────────────────────────


class TestGraphAPI:
    def test_get_industry_chain(self):
        resp = client.get("/api/graph/industry-chain/semiconductor")
        assert resp.status_code == 200
        data = resp.json()
        assert data["industry"] == "semiconductor"
        assert "nodes" in data
        assert "edges" in data

    def test_get_propagation_path(self):
        resp = client.get("/api/graph/propagation/evt-001")
        assert resp.status_code == 200
        data = resp.json()
        assert data["event_id"] == "evt-001"
