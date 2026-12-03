# Module: app/web

## Responsibility

`app/web` 提供历史工作台兼容界面，由 `app/api/main.py` 渲染 `templates/index.html` 并挂载 `static/`。现役 Research Web 由 `app/research_web/` 独立启动且对 `app/web/` 零依赖。

在 Research Web UI 第一阶段清理（M1 + M5）与第二阶段退场（Phase 2）中，已核实原 `app/web/` 全部 34 个文件：
- **第一阶段（已完成）**：删除 **2 个 Class A 零引用死文件**（M1 删除 `static/script.js`，M5 删除 `static/js/closed-loop.js`，两者在页面、`app.js`、测试与桌面壳层中均无任何引用与 DOM 目标），保留 32 个文件。
- **第二阶段（已完成，32 -> 22 个文件）**：删除 **10 个已归档或被 Research Web 替代的模块**（6 个归档/导航收拢模块 `scenario.js`、`review.js`、`ingest.js`、`industry.js`、`navigation-curation.js`、`signals.js` + 4 个过渡模块 `signal-detail.js`、`search.js`、`event-signal.js`、`memory.js`），并同步清理 `templates/index.html` 与 `static/js/app.js` 对应入口及 DOM 容器；**现存 22 个文件**（17 个 `static/js/*.js` + 5 个模板/静态资源：`templates/index.html`、`static/style.css`、`static/configuration.css`、`static/favicon.png`、`static/i18n.js`）。

完整消费者盘点与三阶段退场路线见下方清单及 [第一阶段待确认事项清单](../research-web-ui-phase1-pending.md#二待确认事项清单pending-confirmation)。

---

## Design Rules

- Keep frontend logic organized by feature
- Use consistent styling patterns
- Follow accessibility best practices
- Make API dependencies explicit
- Test main user flows in browser
- Update UI docs when surface changes

---

## Files

### `app/web/templates/*.html`

Purpose:
- Jinja2 templates for HTML pages
- Page structure and layout
- Report template workbench layout, including the top-toolbar upload action, source editor, YAML/Prompt source switcher, edit/save controls, generate/download actions, and generated Word preview container

Update this section when:
- New pages are added
- Layout structure changes
- Template organization changes

### `app/web/static/*.js`

Purpose:
- Frontend JavaScript logic
- The Workbench registers a page-level `keydown` handler during `DOMContentLoaded`: `F5`, macOS `Cmd+R`, and Windows/Linux `Ctrl+R` prevent their browser default and call `window.location.reload()`, even when an input has focus; no native Tauri shortcut, sidecar restart, or HMR behavior is involved.
- API client interactions
- User interface behavior
- Asset analysis K-line chart uses ECharts for a Wind-style terminal panel with candlestick/volume/MACD/KDJ/RSI rendering, `dataZoom` drag/scroll zoom with visible-range y-axis recalculation, crosshair tooltip, cursor-following color-coded MA/BOLL value labels, cursor-following VOL/MACD/KDJ/RSI panel labels, daily/weekly/monthly aggregation, a one-year first-load request with an initial recent-120-bar viewport, mutually exclusive MA/BOLL/naked-candle overlay modes, and a right-side ordinary chip distribution chart that uses the current visible range start through the active K-line, shares the main price-axis range, and marks chip peak, peak upper/lower boundaries, current price, and average cost.
- External chart libraries load asynchronously so CDN delays do not block the local workbench startup or asset search flow; the asset K-line panel shows a loading notice if ECharts is still unavailable after data returns.
- Report template workbench logic keeps `report_config.yaml` and `prompt_templates.md` as separate editable sources. The editor opens read-only, requires an explicit edit action, saves project-backed sources through `PUT /api/report-projects/{slug}/source`, and falls back to local drafts for non-project templates.
- Placeholder mapping shows every Word placeholder in first-seen order, builds draft mappings for missing entries, and uses the explicit `type` as the output shape. `paragraph` has an explicit `mode`; the Excel-data-plus-evidence writing flow uses `type: paragraph` with `mode: data_template_plus_evidence_ai`. Retired paragraph aliases (`prompt`, `ai_text`, `composite_market_review`) are not normalized or saved, so one project has one unambiguous configuration model.
- Report rendering uses `/api/report-projects/{slug}/render`, shows download and preview actions, and loads the inline DOCX HTML preview from the returned `preview_url`.
- The unified research center lives in `research-workbench.js`: one composer selects a normalized subject and Research Template, renders available/planned template cards and recent cross-template runs, and keeps citation gates, claims, decision cards, previews and completed-only downloads in the same workspace. Every submission creates a fresh one-Run Session inside the persisted local Workspace, then uses the atomic Session→Run and scoped execute endpoints with idempotency keys. Project/workspace headers are reused for history, outputs, evidence, resume and credential-free blob downloads; the local context stores IDs only. Asset Observation dispatches a shared prefill event; unsupported ETF/index/industry templates remain visibly planned and non-executable. Raw evidence JSON is not exposed; blocked A-share runs use a structured evidence form before resume.
- Fund Intelligence panel logic lives in `app/web/static/js/funds.js` and calls `/api/funds/{symbol}`, `/api/funds/{symbol}/exposure`, `/api/funds/portfolio/exposure`, and `/api/funds/ingest` for fund detail, exposure, portfolio look-through, and structured row ingestion.
- 系统配置首页以紧凑进度和连接状态概览展示配置完成情况；可按状态筛选卡片，在窄屏下卡片会自适应排列。“刷新状态”只重新读取当前状态，并清除本次会话中临时的连接测试结果，不会测试连接或保存配置。
- 配置卡片会打开对应的编辑弹窗。弹窗会清楚显示尚未添加的账号或 Key，并以更紧凑的字段布局呈现可编辑项；支持测试的配置会说明“测试连接不会保存当前更改”，主要操作为“保存更改”。
- 由当前启动配置管理的字段仍会保持只读，并在受影响字段、行或集合附近给出说明；秘密值不会回填到界面。Provider、任务路由和账号/Key 池按原子集合锁定：任一受管项会使该集合只读且不随保存提交，未受管的同分区独立设置仍可保存。
- 当前环境与能力诊断为只读信息：不读取或导出秘密，也不生成动态表单。`psql` 可用仅表示命令可被发现，不代表 PostgreSQL 或 pgvector 已就绪；iFinD SDK 仅是本机依赖提示，Wind 在非 Windows 平台不适用，Windows 仍须以真实 Excel 验证。
- 市场面板仅在可见、处于市场标签页且交易时段内自动刷新。Wind 市场数据的前端轮询与后端工作簿缓存统一为 30 秒；手动刷新仍立即执行。
- 侧栏以唯一“系统”入口承载“系统中心”（默认）和“系统配置”两个页内标签。`app.js` 将旧的 `resource-monitor`/`config` 本地导航值迁移为 `system` 加受限子标签；资源监控仅在“系统中心”可见且文档可见时采样，离开该标签或切到后台会取消定时器、在途请求并释放图表。它先读 300 秒 Research Workbench 历史，再按成功 2 秒、连续失败 4/6/8/10 秒退避读取当前快照，页面内至多保留 150 个点；另在首次激活、恢复可见和每 60 秒读取一次 `host-history` 的 24 小时整机容量历史，失败时保留上一份成功曲线。后一条路径只读取历史；持续的分钟采集由非预览 API 运行时负责。
- 资源监控顶部明确区分 Research Workbench 与整机容量：Alpha CPU 显示核心等价及整机占比，Alpha 内存显示 RSS 及整机占比；整机卡显示 CPU 用量、近似空闲和逻辑核，以及已用/总/可用内存。进程树仍只呈现 API 根进程及 Research Workbench 自己登记的调度器/知识 Worker PID 的聚合 CPU、内存、磁盘读/写速率、线程数和连接数；“连接数”是进程连接计数，不是每进程网络字节数。独立 Worker 标识为精确进程资源，API 内 Wind、PDF、报告或抓取任务只标识共享进程估算。图表依赖可选的 ECharts，图表组件未就绪时数字摘要和进程表仍会更新；API 的降级状态会保留上一帧并显示不可用提示。
- 页面顶部只在有未恢复异常时显示计数，或在采样暂不可用时显示保留上一帧的提示；正常采样不显示 `ok` 徽标。置顶异常改为紧凑行，可确认或人工解决；异常历史默认查询 90 天，并以深色按钮/浮层单选状态和严重度，支持键盘、外部点击和 `Escape` 关闭。`source_scope=research_workbench` 表示受控应用侧事件，`source_scope=host_capacity` 表示整机容量事件；两者均只在页面/API 显示，不触发原生通知。异常历史请求失败会保留上一份成功记录，而不是清空异常证据。进程表支持按 CPU、内存或磁盘 I/O 请求排序，行可打开详情抽屉；命令摘要、状态和数值均用 DOM `textContent` 填充，避免把进程元数据作为 HTML 插入。不同操作系统或进程权限下，psutil 可能不能提供 I/O 或连接数字，界面显示 `--` 和 API 的公开降级状态，而不展示底层异常。

Update this section when:
- New JS modules are added
- API interaction patterns change
- UI behavior changes

### `app/web/static/*.css`

Purpose:
- Styling for the web interface
- Visual design and layout
- Report preview styling (`.report-preview-*`, `.docx-preview-*`) and template source switcher/read-only/editor states
- Template upload action now lives in the template page top toolbar (`.iphone-upload-btn`) instead of the old fixed dock

Update this section when:
- Visual design changes
- Layout styling changes
- New components are styled
- Fund Intelligence styles include compact metric cards, holdings tables, exposure bars, portfolio look-through output, and structured ingestion status.

### `app/api/main.py`（兼容服务端入口，原标注 `app/web/main.py` 不存在）

Purpose:
- FastAPI entrypoint mounting `/static` (`NoCacheStaticFiles`, `no-store` for `.js`/`.css`) from `app/web/static/`
- Serves `GET /` rendering `app/web/templates/index.html` with `CONFIGURATION_CSRF_TOKEN` injection and `no-store` headers (`app/web/main.py` never existed in the codebase; all legacy Web serving lives in `app/api/main.py`)

Update this section when:
- New routes or static mount policies are added in `app/api/main.py`
- Template rendering or CSRF injection logic changes

---

## Legacy `app/web/` Inventory (34 Original Files: 12 Deleted, 22 Retained — 17 JS + 5 Templates/Static)

- **Class A (Deleted Phase 1 — 2 files)**: Zero external/internal references and zero DOM targets; deleted in Phase 1 (M1 + M5).
- **Phase 2 Retired (Deleted Phase 2 — 10 files)**: 6 archived/curated section modules (`scenario.js`, `review.js`, `ingest.js`, `industry.js`, `navigation-curation.js`, `signals.js`) and 4 transitional modules (`signal-detail.js`, `search.js`, `event-signal.js`, `memory.js`) superseded by Research Web; deleted in Phase 2 alongside their `index.html` nav/DOM containers and `app.js` bindings.
- **Class B (Retained — 19 files)**: Actively served by `app/api/main.py`, bundled into the desktop sidecar (`scripts/desktop/build_sidecar.py`), wired in `templates/index.html` / `static/js/app.js`, or asserted by active unit/E2E/CI tests.
- **Class C (Retained — 3 files)**: Legacy shared helpers (`core.js`, `i18n.js`) and transitional FinGPT cutover bridge (`fingpt.js`) retained until Phase 3 desktop cutover.

| # | Path (`app/web/...`) | Worktree Status | Class | Active Consumers / Importers / Tests | Replacement in `app/research_web/` & Retirement Trigger |
| --- | --- | --- | --- | --- | --- |
| 1 | `static/script.js` | **Deleted** (Phase 1 M1 `e8c65178`) | **A** | None (`#output-area`, `#btn-test-simple`, `#btn-test-signal` nowhere in repo) | Dead demo script; already removed |
| 2 | `static/js/closed-loop.js` | **Deleted** (Phase 1 M5 F6) | **A** | Zero refs across repo (`#closed-loop-status`, `#closed-loop-results`, `#btn-run-closed-loop` nowhere in repo) | Superseded by `pipeline-monitor.js` (`POST /api/pipeline/closed-loop`); deleted in Phase 1 M5 |
| 3 | `templates/index.html` | Retain | **B** | `app/api/main.py` (`GET /`), `scripts/desktop/build_sidecar.py`, `desktop/dist/bootstrap.js`, `tests/unit/test_*` + `legacy_fingpt_cutover.test.mjs` + `alphafoundry_fixture.mjs` | Replaced by `app/research_web/ui/index.html` + `ui_frontend/`; retire in Phase 3 when desktop sidecar & `app/api/main.py` UI route retire |
| 4 | `static/style.css` | Retain | **B** | `index.html`, `configuration.css`, `tests/desktop_shell_contracts.py`, `tests/unit/test_*`, `alphafoundry_fixture.mjs` | Replaced by `ui/tokens.css`, `ui/appearance.css`, `ui/styles.css`, `shell-dist/shell.css`; retire in Phase 3 with `index.html` |
| 5 | `static/configuration.css` | Retain | **B** | `index.html`, `test_configuration_frontend_static.py`, `test_resource_monitor_frontend_static.py` | Replaced by `ui_frontend/src/SettingsWorkbench.tsx` + `ui/appearance.css`; retire in Phase 3 with `index.html` |
| 6 | `static/favicon.png` | Retain | **B** | `index.html`, `test_desktop_shell_scaffold.py` (must match `src-tauri/icons/icon.png`) | Replaced by `ui/assets/brand/favicon-32.png` & `brand-mark.png`; retire in Phase 3 when desktop sidecar stops serving `app/web/` |
| 7 | `static/js/app.js` | Retain | **B** | `index.html`, `tests/desktop_shell_contracts.py`, `tests/unit/test_*` | Replaced by `ui/app.mjs` + `ui_frontend/src/workbench.tsx`; retire in Phase 3 with `index.html` |
| 8 | `static/js/asset.js` | Retain | **B** | `app.js`, 5 `tests/unit/test_*` (`kline`, `committee`, `merged_platform`, `desktop_shell`, `research_workbench`), `alphafoundry_fixture.mjs` | Replaced by `ui/asset-*.mjs` + `ui_frontend/src/AssetWorkspace.tsx`; retire in Phase 3 with `app.js` / `alphafoundry_fixture.mjs` |
| 9 | `static/js/commentary.js` | Retain | **B** | `app.js`, `test_commentary_center_frontend.py` | Replaced by Research Web workflows / report production; retire in Phase 3 with `app.js` |
| 10 | `static/js/configuration.js` | Retain | **B** | `app.js`, `setup-wizard.js`, `test_configuration_frontend_static.py`, `test_setup_wizard_frontend_static.py`, `test_resource_monitor_frontend_static.py` | Replaced by `SettingsWorkbench.tsx` + `connections.mjs` + `model-settings.mjs`; desktop setup-mode contract retires in Phase 3 |
| 11 | `static/js/dashboard.js` | Retain | **B** | `app.js`, `test_commentary_center_frontend.py`, `test_dashboard_cninfo_monitoring.py`, `test_merged_platform_frontend_contract.py`, `test_desktop_shell_scaffold.py` | Replaced by `ui/market*.mjs` & `ui_frontend/src/MarketWorkspace.tsx`; retire in Phase 3 with `app.js` |
| 12 | `static/js/desktop-notifications.js` | Retain | **B** | `app.js`, `test_desktop_notification_bridge.py`, `tests/js/desktop_notifications.test.mjs` (Tauri v2 `window.__TAURI__.notification` bridge) | Desktop-only Tauri v2 notification poller; migrate to desktop shell or Research Web desktop wrapper in Phase 3 |
| 13 | `static/js/funds.js` | Retain | **B** | `app.js`, `test_funds_frontend_static.py` | Replaced by `ui/asset-*.mjs` fund views; retire in Phase 3 with `app.js` |
| 14 | `static/js/industry.js` | **Deleted** (Phase 2) | **C (Retired)** | None (`test_merged_platform_frontend_contract.py` updated to verify retirement) | Replaced by `ui/scenarios.mjs` / pack APIs; deleted in Phase 2 |
| 15 | `static/js/monitor.js` | Retain | **B** | `app.js`, `test_live_monitor_ui_static.py`, `test_dashboard_cninfo_monitoring.py`, `test_desktop_shell_scaffold.py` | Replaced by `ui/intel.mjs` & `ui/aihot*.mjs`; retire in Phase 3 with `app.js` |
| 16 | `static/js/navigation-curation.js` | **Deleted** (Phase 2) | **C (Retired)** | None (`test_navigation_curation_static.py` updated to assert retired sections remain absent) | Curated-section toggle no longer needed after Phase 2 section removal; deleted in Phase 2 |
| 17 | `static/js/pipeline-monitor.js` | Retain | **B** | `app.js`, `index.html` (`#section-pipeline-monitor`), `docs/modules/services.md` (active caller of `/api/pipeline/closed-loop`) | Replaced by `ui/operations.mjs` / `ui/automation*.mjs`; retire in Phase 3 with `app.js` |
| 18 | `static/js/research-workbench.js` | Retain | **B** | `app.js`, `test_merged_platform_frontend_contract.py`, `test_research_workbench_frontend.py` | Replaced by `ui/app.mjs` + `ui/core.mjs` + `ui/scenarios.mjs`; retire in Phase 3 with `app.js` |
| 19 | `static/js/resource-monitor.js` | Retain | **B** | `app.js`, `index.html` (`#section-resource-monitor`), `test_resource_monitor_frontend_static.py` | System center resource monitor (desktop sidecar); retire in Phase 3 when desktop adopts Research Web or dedicated admin view |
| 20 | `static/js/setup-wizard.js` | Retain | **B** | `app.js`, `index.html`, `test_setup_wizard_frontend_static.py` | Desktop first-run PostgreSQL readiness wizard (`setup_required` gate); retire in Phase 3 when desktop onboarding moves |
| 21 | `static/js/signal-lab.js` | Retain | **B** | `app.js`, `index.html` (`#section-signal-lab`), `docs/modules/signal_lab.md` | Replaced by `ui/strategy-validation.mjs` / simulation views; retire in Phase 3 with `app.js` |
| 22 | `static/js/templates.js` | Retain | **B** | `app.js`, `index.html` (`#section-templates`), `test_desktop_shell_scaffold.py`, `test_report_template_workbench_frontend.py` | Replaced by `ui/reports.mjs` + `ui/report-operations.mjs`; retire in Phase 3 with `app.js` |
| 23 | `static/js/wind.js` | Retain | **B** | `index.html` (`<script type="module">`), `app.js` (`initWindPanel`), `index.html` (`#section-wind`) | Desktop Wind Excel panel (`/api/wind/*`); retire in Phase 3 when desktop Wind panel moves or desktop retires |
| 24 | `static/js/fingpt.js` | Retain | **C** | `app.js`, `index.html`, `tests/javascript/legacy_fingpt_cutover.test.mjs` (CI gate in `research-web-checks.yml`) | **Transitional cutover bridge**: checks `/api/v2/fingpt/health` (`retired: true` -> links to `research_web_url`); retire in Phase 3 after desktop FinGPT cutover & CI test retirement |
| 25 | `static/js/core.js` | Retain | **C** | Imported by retained `app/web/static/js/*.js` modules (`apiCall`, `toast`, `esc`, `getChartColors`, formatters) + `alphafoundry_fixture.mjs` | **Legacy shared helper**: superseded in Research Web by `ui/core.mjs`; retain until Phase 3 |
| 26 | `static/i18n.js` | Retain | **C** | `index.html`, `app.js` (`I18N.setLang`, `I18N.applyAll`) | **Legacy shared helper**: Research Web does not use `i18n.js`; retires in Phase 3 with `index.html` & `app.js` |
| 27 | `static/js/search.js` | **Deleted** (Phase 2) | **C (Retired)** | None | Superseded by Research Web global search; deleted in Phase 2 |
| 28 | `static/js/signals.js` | **Deleted** (Phase 2) | **C (Retired)** | None | Superseded by Research Web signal validation/discovery views; deleted in Phase 2 |
| 29 | `static/js/signal-detail.js` | **Deleted** (Phase 2) | **C (Retired)** | None | Superseded by Research Web signal views; deleted in Phase 2 |
| 30 | `static/js/event-signal.js` | **Deleted** (Phase 2) | **C (Retired)** | None | Superseded by `ui/intel.mjs` / event research; deleted in Phase 2 |
| 31 | `static/js/memory.js` | **Deleted** (Phase 2) | **C (Retired)** | None | Superseded by Research Web memory/session views; deleted in Phase 2 |
| 32 | `static/js/scenario.js` | **Deleted** (Phase 2) | **C (Retired)** | None | Superseded by `ui/scenarios.mjs`; deleted in Phase 2 |
| 33 | `static/js/review.js` | **Deleted** (Phase 2) | **C (Retired)** | None | Curated/archived legacy module; deleted in Phase 2 |
| 34 | `static/js/ingest.js` | **Deleted** (Phase 2) | **C (Retired)** | None | Superseded by `ui/dossiers.mjs` / `ui/knowledge-settings.mjs`; deleted in Phase 2 |

### Per-Consumer Reference Summary

- **`app/research_web/`**: **0** references or imports from `app/web/`.
- **Legacy Web Server (`app/api/main.py`)**: Serves `app/web/templates/index.html` at `GET /` and mounts `app/web/static/` at `/static` with `no-store` headers on `.js`/`.css`.
- **Desktop Sidecar & Tauri (`scripts/desktop/build_sidecar.py`, `scripts/desktop/backend_launcher.py`, `desktop/dist/bootstrap.js`, `src-tauri/icons/icon.png`)**: Packages `app/web/` via PyInstaller `--add-data`, boots `app.api.main:app`, redirects to `http://127.0.0.1:8765/`, and requires `src-tauri/icons/icon.png` to match `app/web/static/favicon.png`.
- **Unit, JS & E2E Tests**: `tests/unit/test_*.py` suites plus `tests/desktop_shell_contracts.py` (including `tests/unit/test_api.py` static-delivery, 22-file count, and dangling-reference checks), `tests/js/desktop_notifications.test.mjs`, `tests/javascript/legacy_fingpt_cutover.test.mjs` (run by `.github/workflows/research-web-checks.yml`), `tests/javascript/verification_policy.test.mjs`, `tests/e2e/alphafoundry_fixture.mjs`, `tests/e2e/test_sse_realtime.py`, and `tests/e2e/asset_search_playwright_core.js`.
- **Governance & Policy**: `scripts/check_doc_sync.py` (`app/web/` -> `docs/modules/app_web.md`) and `.agents/verification-policy.json` (`app/web/` prefix rule).

### Phased Retirement Roadmap

1. **Phase 1 — Dead-Code Removal (Complete)**: Deleted Class A zero-reference files (`static/script.js` in M1, `static/js/closed-loop.js` in M5); added regression tests in `tests/unit/test_api.py` proving every `<link>`/`<script>`/`<img>` in `index.html` and every ES `import './...'` in `static/js/*.js` resolves on disk and serves HTTP `200`, while deleted Class A paths return `404` with zero dangling references.
2. **Phase 2 — Curated/Archived Section Pruning (Complete: 32 -> 22 files [17 JS + 5 templates/static])**: Deleted the 6 archived/curated modules (`scenario.js`, `review.js`, `ingest.js`, `industry.js`, `navigation-curation.js`, `signals.js`) and 4 transitional modules (`signal-detail.js`, `search.js`, `event-signal.js`, `memory.js`); removed corresponding sidebar entries, `#global-search` bar, and section DOM containers from `templates/index.html` and pruned ES imports, `window.*` globals, and listeners from `static/js/app.js`; updated `tests/unit/test_api.py`, `tests/unit/test_navigation_curation_static.py`, and `tests/unit/test_merged_platform_frontend_contract.py` to enforce `404`, zero dangling references, and the exact 22-file retained surface.
3. **Phase 3 — Desktop Sidecar Cutover & Final `app/web/` Retirement**: When desktop work is explicitly reopened, migrate desktop shell (`scripts/desktop/build_sidecar.py`, `backend_launcher.py`, `desktop/dist/bootstrap.js`, `setup-wizard.js`, `desktop-notifications.js`, `wind.js`, `resource-monitor.js`, `configuration.js`) and `app/api/main.py` UI route to Research Web (or a dedicated desktop shell), migrate remaining Class B panels (`asset.js`, `commentary.js`, `dashboard.js`, `funds.js`, `monitor.js`, `pipeline-monitor.js`, `research-workbench.js`, `signal-lab.js`, `templates.js`) plus `core.js`/`i18n.js`/`fingpt.js` and their static/JS tests (`legacy_fingpt_cutover.test.mjs`, `alphafoundry_fixture.mjs`), then delete the remaining 22 files under `app/web/` and clean up `scripts/check_doc_sync.py` and `.agents/verification-policy.json`.

---

## Required Tests

- Browser verification via Playwright MCP
- Page load verification
- Main interaction flow testing
- Frontend static regression tests for template workbench markup, source switching, placeholder mapping, upload button placement, and preview styles
- Resource-monitor static contracts for navigation lifecycle, safe process rendering, sampling bounds, responsive layout, and chart fallback

---

## Required Documentation Updates

When files in this module change, check:
- `docs/modules/app_web.md`
- `docs/ARCHITECTURE.md`
- `docs/FILE_GUIDE.md`
- `docs/CHANGELOG.md`
- `docs/generated/py_file_index.md`

---

## Recent Changes

- 2026-12-03: Phase 2 退场完成（32 -> 22 个文件：17 个 JS + 5 个模板/静态资源）：删除 6 个归档/导航收拢模块（`scenario.js`、`review.js`、`ingest.js`、`industry.js`、`navigation-curation.js`、`signals.js`）与 4 个过渡模块（`signal-detail.js`、`search.js`、`event-signal.js`、`memory.js`），同步清理 `templates/index.html` 与 `static/js/app.js`，并更新 `tests/unit/test_api.py`、`tests/unit/test_navigation_curation_static.py`、`tests/unit/test_merged_platform_frontend_contract.py`。
- 2026-12-02: M5 F6 完成 `app/web/` 全部 34 个文件盘点（Class A/B/C）并删除零引用死文件 `app/web/static/js/closed-loop.js`（连同 M1 已删除的 `static/script.js` 共移除 2 个 Class A 文件，保留 32 个 Class B/C 文件）；在 `tests/unit/test_api.py` 新增 `/static` 200 可达与 Class A 404/零悬空引用回归测试，修正 `app/api/main.py` 入口说明并补充三阶段退场路线。
- 2026-08-10: 整合配置弹窗改版：账号与 Key 池在可访问的集合区域中展示，保留当前安全数据库摘要和 LLM 标签式编辑；高级配置按运行时、LLM 与文本分块分组，窄屏仍维持纵向可读布局。
- 2026-08-07: 系统中心的“系统中心 / 系统配置”共用同一内容轨道；配置页不再以居中的窄容器渲染，两个页面的页内导航保持相同左缘；移除“控制台”冗余提示。
- 2026-08-07: 将“系统监控”与“系统配置”收拢为单一“系统”入口，采用页内“系统中心 / 系统配置”标签并迁移旧本地导航；资源页取消常态 `ok` 徽标，以异常或采样不可用提示替代，异常历史改为可键盘操作的深色单选浮层，置顶事件采用紧凑行。
- 2026-08-05: 系统监控第二期新增 Research Workbench 受控 Worker/任务归因、待处理异常置顶、确认/解决操作与默认 90 天异常历史；API 内任务明确标注为共享资源估算，不伪造任务级 CPU，异常接口短暂失败时保留上一份记录。
- 2026-07-26: 完善系统配置界面：首页提供紧凑进度、连接状态概览和状态筛选，卡片在窄屏下自适应排列；“刷新状态”只重新读取状态，不测试连接或保存配置。编辑弹窗显示空账号/Key 状态、采用紧凑字段布局，并明确说明连接测试不会保存更改；“保存更改”为主要保存操作。环境管理的配置仍保持锁定，秘密值不回填。
- 2026-07-26: 系统配置页新增健康总览和卡片操作说明；首次配置引导已在后续迭代中简化为紧凑进度。连接测试结果仅在当前会话中显示，重新检测配置后会清除，避免把短暂检测结果误作持久运行状态。
- 2026-07-26: 增加只读环境能力诊断，展示安全的运行环境、路径与能力信息；其状态不替代真实数据库连接或 Windows Excel/Wind 验证。
- 2026-07-26: 环境变量锁定提示迁移为配置弹窗内的字段、动态行或受管集合上下文说明；Provider、任务路由和账号/Key 池采用原子集合锁定，任一受管键均使整个集合只读且不提交，首页不展示受管名单，前端内部键名仅用于锁定判断。
- 2026-07-24: 报告模板工作台占位符输出类型采用稳定优先级：已显式配置的 `type`（含 legacy alias 归一化）优先；仅当 `type` 缺失时才采用有效历史段落 `mode`；两者均无时才按占位符名称推断。显式非段落类型会忽略但保留遗留段落 `mode`，用户切回 `paragraph` 时可以恢复该模式。
- 2026-06-25: 新增基金情报前端面板，左侧导航接入 `section-funds`，通过 `app/web/static/js/funds.js` 调用 Fund Intelligence API 展示基金详情、经理、持仓、行业暴露、组合穿透和结构化 rows 导入结果。
- 2026-06-08: 模板工作台拆分 YAML 占位符映射与 Markdown Prompt 模板源码，源码编辑默认只读并通过 `/api/report-projects/{slug}/source` 写回项目文件；生成成功后显示下载入口和 Word HTML 预览；上传按钮从固定 dock 移到顶部工具栏。
旧版 Web 的 FinGPT 入口在受管切换完成后使用健康接口返回的私网地址进入 Research Web。
