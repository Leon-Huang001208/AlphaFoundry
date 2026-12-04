# Research Web Phase 4 Closing Report — Table Keyboard Accessibility, Desktop & `app/web/` Retirement

## Scope
- Task ID: `ui-phase4-retirement-20261203`
- Worktree: `/Users/leon/Developer/ResearchWorkbench-main-worktrees/ui-phase4-retirement-20261203` (`codex/ui-phase4-retirement-20261203-phase4-retirement`)
- Base: `46f85b9e8de2fc82f6b1e0ab8e6de77fcc7ae218` (`origin/master`)
- Host Platform: macOS (Mac mini). Windows/Linux native checks remain `NOT_RUN` on macOS.
- Resident Services (`3081`/`8088`, `~/.research-workbench`): Untouched throughout implementation and isolated verification.

## Implemented Milestones
- **M1 (R1 — High-Density Table Keyboard Accessibility, `shell-dist`, & UI Tests)**:
  - Updated all 4 non-compliant `.market-table-scroll` containers (`workspace-utils.tsx` `SafeMarkdown`, `MarketWorkspace.tsx` local `DataTable` + 6 call sites, `AssetWorkspace.tsx` `AssetTable` + 2 call sites, `OperationsWorkspace.tsx` `已确认日程`) with `tabIndex={0}`, `role="region"`, descriptive `aria-label`, and `<th scope="col">`.
  - Updated `app/research_web/ui_frontend/src/styles/shell.css` with `.market-table-scroll:focus-visible { outline: 2px solid var(--focus); outline-offset: -2px; }`, `.market-table-scroll { max-width: 100%; }`, `.rwb-card > header` / `.rwb-card-actions` `flex-wrap: wrap` (`max-width: 100%`) eliminating `390x844` `#/settings/general` horizontal overflow, and `min-width: 0; max-width: 100%` grid containment on `.rwb-card, .glass-card` and `.asset-observation-page .asset-topic-blocks > *`.
  - Rebuilt `app/research_web/ui/shell-dist/` and `app/research_web/ui/qa-dist/` in isolated temp `data_home` and added JS unit + Playwright Chromium `390x844` real-keyboard `Tab` → `:focus-visible` → `ArrowRight` (`scrollLeft > 0`) assertions in `tests/javascript/research_web_{shell_frontend,phase2_pages,phase3_pages,phase3_ops}.test.mjs` and `tests/e2e/research_web_phase{2,3}_pages.mjs`.
- **M2 (R2a — Desktop & `app/web/` Retirement, `app/api/main.py`, Workflows, Policy & CI Scope)**:
  - Removed retired desktop assets (`src-tauri/`, `desktop/`, `scripts/desktop/`, `scripts/run_asset_search_e2e.sh`, `.github/workflows/desktop-{verify,release}.yml`, `pnpm-lock.yaml`) and all remaining 22 files (`22 -> 0`) under `app/web/`.
  - Updated `app/api/main.py` to remove `_web_dir`, `_static_dir`, `_templates_dir`, `NoCacheStaticFiles`, `/static` mount, and `GET /` HTML route while preserving `/_version`, `/health`, and all `/api/*` backend routes.
  - Cleaned `package.json`, `package-lock.json`, `.gitignore`, `.github/workflows/research-web-checks.yml`, `scripts/ci_scope.py` (retired `mode="skip"` and `legacy_fingpt_cutover.test.mjs`), `scripts/check_doc_sync.py` (removed `"app/web/"` rule), `.agents/project-constraints.json`, and `.agents/verification-policy.json`.
- **M3 (R2b — Test Suite Cleanup & Governance Test Synchronization)**:
  - Deleted 23 obsolete desktop/static test files (`tests/desktop_shell_contracts.py`, `tests/js/desktop_notifications.test.mjs`, `tests/javascript/legacy_fingpt_cutover.test.mjs`, 4 legacy `tests/e2e/*`, and 16 legacy `tests/unit/test_*`).
  - Updated `tests/unit/test_api.py`, `tests/unit/test_ci_scope.py`, `tests/e2e/test_node_esm_scripts.py`, `tests/e2e/test_sse_realtime.py`, `tests/e2e/research_web_phase1_tier{1,2,4}.mjs` (including aligning Phase 1 legacy selectors `.operations-section` / `#main .md-market-grid` / `.report-directory-table` to active React DOM alongside Phase 4 retirement checks), and `tests/javascript/{verification_policy,actions_quota_governance,verification_receipt}.test.mjs`.
- **M4 (R3 — Documentation, Governance Sync & Index Regeneration)**:
  - Updated `docs/desktop_packaging.md` (marked retired on 2026-12-03), `docs/modules/app_web.md` (Phase 4 final retirement `22 -> 0` on 2026-12-03 and `app/api/main.py` route cleanup), `docs/research-web-ui-phase1-pending.md` (all items closed), `docs/research-web-ui.md`, `docs/ARCHITECTURE.md`, `docs/DEVELOPMENT_MAP.md`, `docs/REFERENCE.md`, `docs/AGENT_WORKFLOW.md`, `docs/README.md`, `README.md`, `docs/architecture/research-web/{01-system.md,readme-review.json}`, `docs/modules/{app_api,scripts,services,signal_lab}.md`, and `.agents/skills/ui-iterate/{SKILL,README}.md`.
  - Updated `app/research_web/ui/progress-data.json` (`ui-phase4-retirement-a11y`, `status: "validating"`), manually added Phase 4 `### Changed` and `### Removed` entries under `## [Unreleased]` in `docs/CHANGELOG.md`, verified the managed snapshot section via `scripts/check_product_progress.mjs --write`, and regenerated `docs/generated/py_file_index.md` via `scripts/generate_py_file_index.py`.

## Verification Summary (Governance Gates & Isolated E2E)
- `/usr/local/bin/node scripts/check_ui_tokens.mjs` -> `PASS` (`sheets: 23`, `barePx: 6499`, `budget: 6502`, `bareColor: 145`, `colorBudget: 158`)
- `/Users/leon/opt/anaconda3/bin/python scripts/check_doc_sync.py` -> `PASS` (`0` violations; verified `docs/generated/py_file_index.md`, `research-architecture`, `documentation-governance`, `DOC_RULES` ownership)
- `/usr/local/bin/node scripts/check_documentation_governance.mjs --project .` -> `PASS` (`files: 1317`, `current: 199`, `violations: []`)
- `/usr/local/bin/node scripts/check_research_architecture.mjs --project .` -> `PASS` (`violations: []`)
- `/usr/local/bin/node .agents/project-constraints.mjs --project . --base origin/master` -> `PASS` (`violations: []`)
- `/usr/local/bin/node scripts/check_product_progress.mjs --base 46f85b9e8de2fc82f6b1e0ab8e6de77fcc7ae218` -> `PASS` (`asOf: 2026-12-03`, `features: 25`, `releases: 4`)
- Playwright Chromium E2E (isolated ports, `RWB_TEST_PYTHON` read-only env, `/private/tmp` isolated data dirs for Tier 4):
  - `tests/e2e/research_web_phase1_tier1.mjs`: `37/37` PASS
  - `tests/e2e/research_web_phase1_tier2.mjs`: `36/36` PASS
  - `tests/e2e/research_web_phase1_tier4.mjs`: `6/6` PASS (`web doctor --json` and retirement checks included)
  - `tests/e2e/research_web_phase2_pages.mjs`: `PASS` (including `mobile-390-keyboard-table-scroll`)
  - `tests/e2e/research_web_phase3_pages.mjs`: `PASS` (`18` matrix routes, including `mobile-390-keyboard-table-scroll`)
- Note: Full final JS/Pytest/linter validation and GitHub Actions CI (`check` / `checks` / `macos-15` etc.) run on the clean committed candidate before PR merge. Windows/Linux native checks remain `NOT_RUN` on macOS.

## Architecture Review Markers
<!-- architecture-review {"group":"ui","structure":"unchanged","reason":"第四阶段 R1 仅在 ui_frontend/src/（workspace-utils.tsx、MarketWorkspace.tsx、AssetWorkspace.tsx、OperationsWorkspace.tsx、styles/shell.css）补齐 .market-table-scroll 窄屏键盘可达性、焦点环与 <th scope=\"col\">，并更新 progress-data.json；未新增服务节点、后端路由、数据库或研究引擎，ui_frontend -> shell-dist -> Research Web Host 架构拓扑保持不变。","diagrams":[]} -->
<!-- architecture-review {"group":"verification-workflow","structure":"unchanged","reason":"第四阶段 R2 仅随 src-tauri/、desktop/、scripts/desktop/ 与 desktop-{verify,release}.yml 退场移除 scripts/ci_scope.py 中的桌面专属 skip 分支及 .agents/verification-policy.json、.agents/project-constraints.json、.github/workflows/research-web-checks.yml 中的已删桌面规则与 legacy_fingpt_cutover.test.mjs；现有 Research Web Checks 分片、Constraints 与 Mac Bootstrap 拓扑及 08 迭代图保持不变。","diagrams":[]} -->
<!-- architecture-review {"group":"documentation-governance","structure":"unchanged","reason":"第四阶段 R2/R3 仅从 scripts/check_doc_sync.py 的 DOC_RULES 移除已整体退役的 app/web/ 映射并重生成 docs/generated/py_file_index.md；现有文档治理分类、权威唯一性、链接校验与 Research Web 架构门禁拓扑及 08 迭代图保持不变。","diagrams":[]} -->
