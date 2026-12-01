"""Resolve the Research Web PR contract scope and validate targeted pytest selectors."""

from __future__ import annotations

import argparse
import json
import logging
import os
import re
import subprocess
from collections.abc import Mapping, Sequence
from pathlib import Path

from scripts.select_ci_pytest_shard import FULL_LANES, load_selectors

log = logging.getLogger(__name__)

TEST_PATH = re.compile(r"tests/research_web/test_[a-z0-9_]+\.py")
CSS_PATH = re.compile(r"app/research_web/ui/[a-z0-9_-]+\.css")
LEAF_TESTS = {
    "app/research_web/asset_chip_inputs.py": "tests/research_web/test_asset_chip_inputs.py",
    "app/research_web/asset_indicator_preferences.py": "tests/research_web/test_asset_indicator_preferences.py",
    "app/research_web/asset_minute_k.py": "tests/research_web/test_asset_minute_k.py",
}
ASSET_SMOKE = "tests/research_web/test_asset_loading.py"
CSS_SMOKE = "tests/research_web/test_static_delivery.py"
CI_PATH_PREFIXES = (".github/", ".agents/", "requirements/", "runtimes/", "app/cli/", "vendor/")
CI_PATHS = frozenset(
    {
        "AGENTS.md",
        "pyproject.toml",
        "setup-web.sh",
        "setup-web.cmd",
        "scripts/setup_web.py",
        "tests/conftest.py",
        "tests/research_web/conftest.py",
        "tests/research_web/event_test_support.py",
        "scripts/check_doc_sync.py",
        "tests/research_web/test_doc_sync.py",
        "scripts/check_research_architecture.mjs",
        "tests/javascript/research_web_architecture.test.mjs",
        "tests/javascript/actions_quota_governance.test.mjs",
        "tests/javascript/research_web_bootstrap_dispatch.test.mjs",
        "tests/javascript/verification_policy.test.mjs",
        "scripts/research_web_full_ci_selectors.sh",
        "scripts/ci_scope.py",
        "scripts/ci_pytest_weights.json",
        "scripts/select_ci_pytest_shard.py",
        "scripts/stage_ci_pytest_evidence.py",
        "scripts/run_ci_pytest_partitions.py",
        "scripts/project_delivery_runtime.mjs",
        "scripts/model_profile_ci.py",
        "scripts/documentation_ci_scope.py",
        "scripts/fingpt_workspace_ci.py",
        "scripts/mcp_datahub_ci.py",
        "scripts/skill_catalog_ci.py",
        "tests/unit/test_ci_scope.py",
        "tests/unit/test_select_ci_pytest_shard.py",
        "tests/unit/test_ci_pytest_partitions.py",
        "tests/unit/test_ci_pytest_evidence_staging.py",
    }
)


def changed_pr_files(base: str, head: str) -> list[str]:
    if not all(re.fullmatch(r"[0-9a-f]{40}", sha) and sha != "0" * 40 for sha in (base, head)):
        return []
    try:
        fetch = subprocess.run(
            [
                "git",
                "-c",
                "gc.auto=0",
                "-c",
                "maintenance.auto=false",
                "fetch",
                "--no-tags",
                "--no-write-fetch-head",
                "--no-auto-maintenance",
                "--depth=1",
                "origin",
                base,
                head,
            ],
            capture_output=True,
            check=False,
        )
        if fetch.returncode != 0:
            log.warning("ci_scope_git_fetch_failed returncode=%s", fetch.returncode)
            return []
        diff = subprocess.run(
            ["git", "diff", "--name-status", "--no-renames", "-z", base, head],
            capture_output=True,
            check=False,
        )
        if diff.returncode != 0:
            log.warning("ci_scope_git_diff_failed returncode=%s", diff.returncode)
            return []
        if not diff.stdout.endswith(b"\0"):
            return []
        fields = diff.stdout[:-1].decode("utf-8").split("\0")
        # Deletions, rename pairs, type changes, and unknown Git states use the full suite.
        if len(fields) % 2 or any(status not in {"A", "M"} for status in fields[::2]):
            return []
        return fields[1::2]
    except (OSError, UnicodeError) as exc:
        log.warning("ci_scope_git_diff_unavailable error=%s", exc)
        return []


def is_supporting_doc(name: str) -> bool:
    return (
        name.endswith(".md")
        and name.startswith(("docs/", ".ai/reports/"))
        and not name.startswith("docs/manual/")
    )


def select_targeted_tests(paths: Sequence[str], root: Path) -> list[str]:
    full_modules = set(load_selectors(root))
    selected: set[str] = set()
    kinds: set[str] = set()
    for name in paths:
        if is_supporting_doc(name):
            continue
        if not (root / name).is_file():
            return []
        if name in LEAF_TESTS:
            kinds.add("leaf")
            selected.update((LEAF_TESTS[name], ASSET_SMOKE))
        elif CSS_PATH.fullmatch(name):
            kinds.add("css")
            selected.add(CSS_SMOKE)
        elif (
            TEST_PATH.fullmatch(name)
            and name in full_modules
            and name not in {
                "tests/research_web/test_api.py",
                "tests/research_web/test_iteration_resources.py",
            }
        ):
            selected.add(name)
        else:
            return []
    if len(kinds) > 1 or len(selected) > 8 or any(not (root / name).is_file() for name in selected):
        return []
    return sorted(selected)


def classify_scope(
    paths: Sequence[str],
    event: str,
    specialized: Mapping[str, bool],
    root: Path = Path("."),
) -> tuple[str, tuple[str, ...], list[str]]:
    if (
        event != "pull_request"
        or not paths
        or any(
            not name
            or name in CI_PATHS
            or name.startswith(CI_PATH_PREFIXES)
            or (name.startswith("scripts/run_") and name.endswith("_ci.sh"))
            for name in paths
        )
    ):
        return "full", FULL_LANES, []
    owners = [name for name, selected in specialized.items() if selected]
    if len(owners) == 1:
        return "specialized", FULL_LANES[:1], []
    if not owners:
        try:
            selectors = select_targeted_tests(paths, root)
        except (OSError, ValueError) as exc:
            log.warning("ci_target_selection_unavailable error=%s", exc)
        else:
            if selectors:
                return "targeted", FULL_LANES[:1], selectors
    return "full", FULL_LANES, []


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write-selectors", action="store_true", required=True)
    parser.parse_args()
    try:
        selectors = json.loads(os.environ["RWB_CI_TARGETED_TESTS"])
        if not isinstance(selectors, list) or not selectors or len(selectors) > 8:
            raise ValueError("invalid targeted selector list")
        if any(
            not isinstance(name, str) or not TEST_PATH.fullmatch(name) or not Path(name).is_file()
            for name in selectors
        ):
            raise ValueError("invalid targeted selector")
        print("\n".join(selectors))
        return 0
    except (KeyError, ValueError) as exc:
        log.error("ci_targeted_selectors_invalid error=%s", exc)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
