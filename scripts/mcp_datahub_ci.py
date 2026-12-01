"""Exact MCP/DataHub path scope; the runner and evidence contract stay unchanged."""

from scripts.documentation_ci_scope import documentation_paths

MCP_PATHS = {
    ".agents/verification-policy.json",
    ".github/workflows/project-constraints.yml",
    ".github/workflows/research-web-bootstrap.yml",
    ".github/workflows/research-web-checks.yml",
    "README.md",
    "app/research_web/asset_history_jobs.py",
    "app/research_web/asset_workspace.py",
    "app/research_web/datahub/__init__.py",
    "app/research_web/datahub/broker.py",
    "app/research_web/datahub/catalog.py",
    "app/research_web/datahub/connections.py",
    "app/research_web/datahub/contracts.py",
    "app/research_web/datahub/external_sources.json",
    "app/research_web/datahub/external_sources.py",
    "app/research_web/datahub/planning.py",
    "app/research_web/datahub/providers.py",
    "app/research_web/datahub/providers_external.py",
    "app/research_web/datahub/providers_finance_market.py",
    "app/research_web/datahub/providers_finance_mcp.py",
    "app/research_web/datahub/providers_openbb.py",
    "app/research_web/datahub/providers_phase6.py",
    "app/research_web/datahub/providers_wind.py",
    "app/research_web/datahub/public_worker.py",
    "app/research_web/datahub/research_warehouse.py",
    "app/research_web/datahub/warehouse.py",
    "app/research_web/datahub/worker_activity.py",
    "app/research_web/documentation.py",
    "app/research_web/mcp_facade/backend.py",
    "app/research_web/mcp_facade/domains.py",
    "app/research_web/mcp_facade/models.py",
    "app/research_web/mcp_facade/oauth_views.py",
    "app/research_web/mcp_facade/server.py",
    "app/research_web/mcp_facade/task_contracts.py",
    "app/research_web/mcp_facade/tools.py",
    "app/research_web/ui/progress-data.json",
    "docs/architecture/research-web/readme-review.json",
    "outputs/research-web-architecture/api-manual.html",
    "outputs/research-web-architecture/index.html",
    # Retired pages still appear in the retirement PR's changed paths.
    "outputs/research-web-architecture/reference-mcp-get-industry-snapshot.html",
    "outputs/research-web-architecture/reference-mcp-get-stock-activity.html",
    "outputs/research-web-architecture/reference-mcp-get-stock-market-sample.html",
    "outputs/research-web-architecture/reference-mcp-get-stock-research-data.html",
    "outputs/weknora-datahub-skill-layer/index.html",
    "scripts/architecture/build_weknora_skill_layer_reader.mjs",
    "scripts/build_documentation_center.mjs",
    "scripts/documentation_ci_scope.py",
    "scripts/mcp_datahub_ci.py",
    "scripts/run_mcp_datahub_ci.sh",
    "tests/javascript/actions_quota_governance.test.mjs",
    "tests/javascript/research_web_local_integrations_ui.test.mjs",
    "tests/javascript/verification_policy.test.mjs",
    "tests/research_web/test_asset_history.py",
    "tests/research_web/test_asset_loading.py",
    "tests/research_web/test_asset_workspace.py",
    "tests/research_web/test_connection_center.py",
    "tests/research_web/test_datahub_catalog.py",
    "tests/research_web/test_datahub_finance_mcp.py",
    "tests/research_web/test_datahub_planning.py",
    "tests/research_web/test_datahub_reliability.py",
    "tests/research_web/test_datahub_openbb.py",
    "tests/research_web/test_datahub_warehouse.py",
    "tests/research_web/test_documentation_center.py",
    "tests/research_web/test_external_sources.py",
    "tests/research_web/test_finance_market_contract.py",
    "tests/research_web/test_mcp_facade_datahub.py",
    "tests/research_web/test_mcp_task_contracts.py",
}
MCP_PATHS.update(path for path in documentation_paths() if path.endswith(".html"))
CORE = {
    "app/research_web/mcp_facade/backend.py",
    "app/research_web/datahub/providers_finance_mcp.py",
}
BUSINESS_TOOLS = {
    "app/research_web/mcp_facade/domains.py",
    "app/research_web/mcp_facade/server.py",
    "app/research_web/mcp_facade/task_contracts.py",
    "app/research_web/mcp_facade/tools.py",
}
ASSET_CONTRACT = {
    "app/research_web/datahub/contracts.py",
    "app/research_web/mcp_facade/task_contracts.py",
    "app/research_web/asset_workspace.py",
}


def selected(files):
    files = set(files)
    business_tools = bool(BUSINESS_TOOLS.intersection(files))
    asset_declared = {
        "app/research_web/datahub/contracts.py",
        "app/research_web/asset_workspace.py",
    }.intersection(files)
    if business_tools and asset_declared and not ASSET_CONTRACT.issubset(files):
        return False
    return (
        bool(CORE.intersection(files)) or business_tools or ASSET_CONTRACT.issubset(files)
    ) and all(
        name in MCP_PATHS or name.endswith(".md") and name.startswith(("docs/", ".ai/reports/"))
        for name in files
    )
