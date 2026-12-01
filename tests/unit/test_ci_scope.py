"""Regression tests for Research Web Checks PR routing."""

from types import SimpleNamespace

import pytest

from scripts import ci_scope

BASE = "a" * 40
HEAD = "b" * 40
LEAF = "app/research_web/asset_minute_k.py"
LEAF_TEST = "tests/research_web/test_asset_minute_k.py"
CSS = "app/research_web/ui/asset-chart.css"
DOC = "docs/research-web-ui.md"


def test_targeted_routes_for_named_leaf_and_css_changes() -> None:
    assert ci_scope.classify_scope([LEAF, LEAF_TEST, DOC], "pull_request", {}) == (
        "targeted",
        ("primary",),
        [ci_scope.ASSET_SMOKE, LEAF_TEST],
    )
    assert ci_scope.classify_scope([CSS], "pull_request", {}) == (
        "targeted",
        ("primary",),
        [ci_scope.CSS_SMOKE],
    )
    assert ci_scope.classify_scope([LEAF_TEST], "pull_request", {}) == (
        "targeted",
        ("primary",),
        [LEAF_TEST],
    )


@pytest.mark.parametrize(
    "paths",
    [
        [],
        [LEAF, CSS],
        [LEAF, "app/research_web/main.py"],
        [LEAF, "docs/manual/pages/guide-data.md"],
        ["app/research_web/ui/app.mjs"],
        ["tests/research_web/test_api.py"],
        ["tests/research_web/test_not_in_inventory.py"],
        [LEAF, "not-a-doc.md"],
    ],
)
def test_mixed_unknown_and_empty_changes_use_full_suite(paths: list[str]) -> None:
    assert ci_scope.classify_scope(paths, "pull_request", {}) == ("full", ci_scope.FULL_LANES, [])


def test_known_specialized_route_keeps_its_owner_but_cannot_override_ci_sensitivity() -> None:
    paths = ["scripts/test_artifact_retention.py", DOC]
    specialized = {"retention_only": True, "mcp_datahub_only": False}
    assert ci_scope.classify_scope(paths, "pull_request", specialized) == (
        "specialized",
        ("primary",),
        [],
    )
    for name in (
        ".github/workflows/research-web-checks.yml",
        "requirements/web.lock",
        "AGENTS.md",
        "scripts/ci_scope.py",
        "tests/javascript/actions_quota_governance.test.mjs",
    ):
        assert ci_scope.classify_scope([*paths, name], "pull_request", specialized) == (
            "full",
            ci_scope.FULL_LANES,
            [],
        )
    assert ci_scope.classify_scope(paths, "pull_request", dict.fromkeys(specialized, True)) == (
        "full",
        ci_scope.FULL_LANES,
        [],
    )


@pytest.mark.parametrize("event", ["push", "workflow_dispatch", ""])
def test_only_pull_requests_can_be_targeted(event: str) -> None:
    assert ci_scope.classify_scope([LEAF], event, {"owner": True}) == (
        "full",
        ci_scope.FULL_LANES,
        [],
    )


@pytest.mark.parametrize(
    "payload,expected",
    [
        (b"M\0has spaces\0A\0new\0", ["has spaces", "new"]),
        (b"D\0old\0A\0new\0", []),
        (b"M\0truncated", []),
        (b"M\0\xff\0", []),
        (b"", []),
    ],
)
def test_changed_paths_include_exact_paths_or_promote_to_full(
    monkeypatch, payload, expected
) -> None:
    def fake_run(argv, **_kwargs):
        if "fetch" in argv:
            return SimpleNamespace(returncode=0)
        assert argv[1:5] == ["diff", "--name-status", "--no-renames", "-z"]
        return SimpleNamespace(returncode=0, stdout=payload)

    monkeypatch.setattr(ci_scope.subprocess, "run", fake_run)
    assert ci_scope.changed_pr_files(BASE, HEAD) == expected


def test_invalid_or_failed_git_diff_keeps_the_full_scope(monkeypatch) -> None:
    def fake_run(*_args, **_kwargs):
        return SimpleNamespace(returncode=1)

    monkeypatch.setattr(ci_scope.subprocess, "run", fake_run)
    for base, head in ((BASE, HEAD), ("0" * 40, HEAD), (BASE, "")):
        assert ci_scope.changed_pr_files(base, head) == []
