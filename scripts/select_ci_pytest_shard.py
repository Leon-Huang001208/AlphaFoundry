"""Deterministic weighted LPT sharding for Research Web CI pytest suites."""

from __future__ import annotations

import argparse
import ast
import heapq
import json
import logging
import math
import re
from collections.abc import Sequence
from pathlib import Path

log = logging.getLogger(__name__)

FULL_LANES = ("primary", "secondary", "tertiary", "quaternary")
DEFAULT_WEIGHTS_PATH = Path("scripts/ci_pytest_weights.json")
SELECTORS_PATH = Path("scripts/research_web_full_ci_selectors.sh")
SELECTOR = re.compile(r"'(tests/research_web/test_[a-z0-9_]+\.py(?:::[A-Za-z0-9_]+)*)'")
API_MODULE = "tests/research_web/test_api.py"
DEFAULT_SECONDS = 10.0
PRIMARY_CONTRACT_OVERHEAD_SECONDS = 120.0


def load_selectors(root: Path) -> tuple[str, ...]:
    selectors = tuple(SELECTOR.findall((root / SELECTORS_PATH).read_text(encoding="utf-8")))
    if not selectors or len(set(selectors)) != len(selectors):
        raise ValueError("Missing or duplicated full CI selectors")
    return selectors


def _is_unittest_testcase(node: ast.ClassDef) -> bool:
    for base in node.bases:
        if ast.unparse(base).rsplit(".", 1)[-1] == "TestCase":
            return True
    return False


def extract_ast_selectors(module_path: str, repo_root: Path) -> list[str]:
    source = (repo_root / module_path).read_text(encoding="utf-8")
    tree = ast.parse(source, filename=module_path)
    selectors: list[str] = []
    for node in tree.body:
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)) and node.name.startswith(
            "test_"
        ):
            selectors.append(f"{module_path}::{node.name}")
        elif isinstance(node, ast.ClassDef) and (
            node.name.startswith("Test") or _is_unittest_testcase(node)
        ):
            for item in node.body:
                if isinstance(
                    item, (ast.FunctionDef, ast.AsyncFunctionDef)
                ) and item.name.startswith("test_"):
                    selectors.append(f"{module_path}::{node.name}::{item.name}")
    if not selectors or len(selectors) != len(set(selectors)):
        raise ValueError(f"Split module {module_path} has missing or duplicate AST selectors")
    return selectors


def weighted_selectors(root: Path) -> list[tuple[str, float]]:
    weights = json.loads((root / DEFAULT_WEIGHTS_PATH).read_text(encoding="utf-8"))["seconds"]
    if not isinstance(weights, dict) or any(
        type(weight) not in {int, float} or not math.isfinite(weight) or weight < 0
        for weight in weights.values()
    ):
        raise ValueError("CI timings must be finite nonnegative seconds")
    units: list[tuple[str, float]] = []
    for selector in load_selectors(root):
        if selector == API_MODULE:
            members = extract_ast_selectors(selector, root)
            weight = weights.get(selector, DEFAULT_SECONDS) / len(members)
            units.extend((name, weights.get(name, weight)) for name in members)
        else:
            units.append((selector, weights.get(selector, DEFAULT_SECONDS)))
    return units


def assign_shards_lpt(
    units: Sequence[tuple[str, float]],
    shard_count: int = len(FULL_LANES),
) -> tuple[list[list[str]], list[float]]:
    if shard_count <= 0:
        raise ValueError(f"shard_count must be positive, got {shard_count}")
    loads = [PRIMARY_CONTRACT_OVERHEAD_SECONDS, *([0.0] * (shard_count - 1))]
    heap = [(load, index) for index, load in enumerate(loads)]
    heapq.heapify(heap)
    shards: list[list[str]] = [[] for _ in range(shard_count)]
    grouped: dict[str, list[tuple[str, float]]] = {}
    for selector, weight in units:
        module = selector.split("::", 1)[0]
        key = selector if module == API_MODULE else module
        grouped.setdefault(key, []).append((selector, weight))
    ordered = sorted(
        ((sum(weight for _, weight in values), key, values) for key, values in grouped.items()),
        key=lambda group: (-group[0], group[1]),
    )
    for weight, _, values in ordered:
        current_load, shard_index = heapq.heappop(heap)
        shards[shard_index].extend(selector for selector, _ in values)
        new_load = round(current_load + weight, 6)
        loads[shard_index] = new_load
        heapq.heappush(heap, (new_load, shard_index))
    for shard in shards:
        shard.sort()
    return shards, loads


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--lane", required=True, choices=FULL_LANES)
    parser.add_argument("--repo-root", type=Path, default=Path("."))
    args = parser.parse_args(argv)
    try:
        shards, _ = assign_shards_lpt(weighted_selectors(args.repo_root))
        selectors = shards[FULL_LANES.index(args.lane)]
        if not selectors:
            raise ValueError("Full CI shard is empty")
    except (OSError, SyntaxError, ValueError, KeyError, TypeError) as exc:
        log.error("ci_shard_selection_failed error=%s", exc)
        return 1
    print("\n".join(selectors))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
