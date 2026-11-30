#!/usr/bin/env bash
set -euo pipefail

PYTHONDONTWRITEBYTECODE=1 .venv/bin/python scripts/run_ci_pytest_partitions.py \
  --task-root "$RUNNER_TEMP/rwb-ci-pytest-research-web" \
  --allowed-parent "$RUNNER_TEMP" \
  --task-id "github-${GITHUB_RUN_ID}-${GITHUB_RUN_ATTEMPT}-research-web" \
  -- tests/research_web/test_capabilities.py \
  tests/research_web/test_capabilities_admission.py \
  tests/research_web/test_capabilities_ast.py \
  tests/research_web/test_capabilities_native.py \
  tests/research_web/test_capabilities_review.py \
  tests/research_web/test_capabilities_safety.py \
  tests/research_web/test_capability_data_readiness.py \
  tests/research_web/test_methods.py \
  tests/research_web/test_sandbox.py \
  tests/research_web/test_protocol.py \
  tests/research_web/test_documentation.py \
  tests/research_web/test_documentation_center.py \
  --confcutdir=tests/research_web -q
