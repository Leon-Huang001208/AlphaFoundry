"""Select the reviewed Skill catalog change set for Research Web Python CI."""

import re

from scripts.documentation_ci_scope import documentation_paths

ANCHORS = {
    "app/research_web/capabilities/catalog.py",
    "app/research_web/capabilities/seeds.py",
    "app/research_web/ui/capability-workspace.mjs",
}
PATHS = ANCHORS | {
    ".github/workflows/research-web-bootstrap.yml",
    ".github/workflows/research-web-checks.yml",
    "README.md",
    "app/research_web/runtime/research-tools.mjs",
    "app/research_web/sandbox.py",
    "app/research_web/ui/app.mjs",
    "app/research_web/ui/capabilities.mjs",
    "app/research_web/ui/composer-menu.mjs",
    "app/research_web/ui/composer.mjs",
    "app/research_web/ui/progress-data.json",
    "docs/architecture/research-web/readme-review.json",
    "outputs/research-web-architecture/index.html",
    "outputs/research-web-architecture/api-manual.html",
    "scripts/run_skill_catalog_ci.sh",
    "scripts/skill_catalog_ci.py",
    "tests/javascript/actions_quota_governance.test.mjs",
    "tests/javascript/research_web_capabilities_ui.test.mjs",
    "tests/research_web/test_capabilities.py",
    "tests/research_web/test_capabilities_admission.py",
    "tests/research_web/test_capabilities_native.py",
    "tests/research_web/test_sandbox.py",
}
SKILL_DOCUMENT = re.compile(
    r"app/research_web/skills/investor-perspectives/[a-z0-9-]+/"
    r"(?:SKILL\.md|references/(?:research/)?[a-zA-Z0-9-]+\.md)"
)


def selected(files):
    """Keep unrelated sources, scripts in Skill packages, and unknown files on full CI."""
    paths = set(files)
    generated = {path for path in documentation_paths() if path.startswith("outputs/")}
    return ANCHORS <= paths and all(
        name in PATHS
        or name in generated
        or SKILL_DOCUMENT.fullmatch(name)
        or (name.endswith(".md") and name.startswith(("docs/", ".ai/reports/")))
        for name in paths
    )
