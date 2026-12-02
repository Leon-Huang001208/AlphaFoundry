# UI Phase 1 M1 — Shell Frontend Build & Serving Pipeline

Product-Progress: not-required — M1仅搭建ui_frontend构建与shell-dist静态资源管线，尚未切换用户可见壳层界面。

## Scope
- Worktree: `/Users/leon/Developer/ResearchWorkbench-main-worktrees/feat-ui-phase1-frosted-workbench` (`feat/ui-phase1-frosted-workbench`)
- Added `app/research_web/ui_frontend/` (React 19.2.0, TypeScript 5.9.3, Vite 7.2.4, pinned `package-lock.json`)
- Added `app/research_web/shell_assets.py` (SHA-256 manifest, size cap, wheel fallback, `shell_assets_diagnostic`)
- Registered allowlisted `GET /static/shell-dist/{name:path}` in `main.py` and `multiuser/gateway.py`
- Added `shell_frontend` status in `service_manager.py` and `multiuser/__main__.py`
- Wired `build_shell_assets()` in `scripts/setup_web.py` and synced `pyproject.toml`, `.gitignore`, `.dockerignore`, `Dockerfile`, `docker/Dockerfile.release`, `.github/workflows/research-web-bootstrap.yml`, `.github/workflows/research-web-checks.yml`

## Architecture Review Markers
<!-- architecture-review {"group":"ui","structure":"unchanged","reason":"ui_frontend与shell_assets.py仅建立离线React/Vite壳层构建及SHA-256校验管线，现有index.html/app.mjs与模块拓扑保持不变。","diagrams":[]} -->
<!-- architecture-review {"group":"research-api","structure":"unchanged","reason":"main.py与service_manager.py仅新增白名单静态路由GET /static/shell-dist/{name:path}与shell_frontend诊断字段，未改变Host/DSH研究拓扑。","diagrams":[]} -->
<!-- architecture-review {"group":"private-multiuser","structure":"unchanged","reason":"multiuser/gateway.py与multiuser/__main__.py沿既有primary_ui静态分发与doctor模式接入shell-dist与shell_frontend，未改代理及鉴权边界。","diagrams":[]} -->
<!-- architecture-review {"group":"dual-runtime","structure":"unchanged","reason":"setup_web.py、Dockerfile与CI工作流复用现有Node 24构建及wheel打包路径增加shell-dist产物，未新增运行节点或外部服务。","diagrams":[]} -->
<!-- architecture-review {"group":"verification-workflow","structure":"unchanged","reason":"research-web-bootstrap.yml与research-web-checks.yml仅新增shell_assets/ui_frontend触发路径、test_shell_assets.py与shell-static-smoke.json校验，既有工作流拓扑保持不变。","diagrams":[]} -->
