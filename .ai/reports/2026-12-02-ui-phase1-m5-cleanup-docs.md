# UI Phase 1 M5 — Legacy `app/web/` Cleanup & RWB Docs/Governance Sync

## Scope
- Worktree: `/Users/leon/Developer/ResearchWorkbench-main-worktrees/feat-ui-phase1-frosted-workbench` (`feat/ui-phase1-frosted-workbench`)
- Feature F6 (Legacy `app/web/` Dead-Code Cleanup):
  - Audited all 34 original `app/web/` files into Class A (2), Class B (21), and Class C (11).
  - Deleted verified zero-reference Class A dead file `app/web/static/js/closed-loop.js` (alongside M1 removal of `app/web/static/script.js`), retaining all 32 Class B/C files required by `app/api/main.py`, desktop sidecar (`scripts/desktop/build_sidecar.py`), and regression tests.
  - Added regression tests in `tests/unit/test_api.py` (`TestLegacyWebStaticAssets`) verifying `GET /` `no-store`, HTTP `200` + `no-store` for every template `<link>`/`<script>`/`<img>` and JS ES `import './...'` asset, and HTTP `404` + zero dangling references for deleted Class A assets; updated `CONFIGURATION_LOCK_SPEC` in `tests/unit/test_configuration_frontend_static.py` to point to the governed archived path `docs/archive/implementation/superpowers/specs/2026-07-26-contextual-configuration-locks-design.md`.
- Feature F7 (Full RWB Documentation, Architecture Map, Product Progress & Governance Sync):
  - Updated `app/research_web/ui_frontend/README.md` to cover all M1–M4 shell/settings TSX components and rebuilt `app/research_web/ui/shell-dist/` via `SetupWebInstaller.build_shell_assets()` so `build.json` (`source_sha256`) stays valid.
  - Updated `docs/modules/app_web.md` (preserving `"原子集合锁定"`, fixing `### app/api/main.py`, adding 34-file Class A/B/C inventory, consumer summary, and 3-phase retirement roadmap).
  - Synchronized `docs/research-web-appearance.md` (T3-Code frosted-glass cool-slate system, `--glass-*` tokens, 6 `rwb.appearance.<name>.v1` keys, `ui_frontend/src/`, verified test commands, preserving `brand-spec`), `docs/research-web-ui.md`, `docs/research-web-ui-phase1-pending.md` (all 8 settings tabs + Phase 2+ page migration item), `docs/research-web-installation.md`, `docs/DEVELOPMENT_MAP.md`, `docs/ARCHITECTURE.md`, `docs/architecture/research-web/01-system.md`, and `docs/architecture/research-web/readme-review.json`.
  - Updated `app/research_web/ui/progress-data.json` and `docs/CHANGELOG.md` (via `node scripts/check_product_progress.mjs --write` plus `## [Unreleased]` entries).
  - Updated `docs/architecture/research-web/architecture-map.json` (`groups[id="ui"].tests` +8 M2–M4 JS/E2E tests, `reading.modules` `ui` summary, `reading.repository.revision`) and regenerated `outputs/research-web-architecture/*.html` via `scripts/build_research_web_api_atlas.mjs`.

## Architecture Review Markers
<!-- architecture-review {"group":"ui","structure":"unchanged","reason":"M5 removes zero-reference legacy app/web/ Class A files, updates ui_frontend/README.md (with shell-dist manifest rebuild), and synchronizes RWB documentation, architecture-map tests, and product progress without modifying runtime topology, backend endpoints, or module boundaries.","diagrams":[]} -->
