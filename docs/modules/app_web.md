# Module: app/web（已于 2026-12-03 Phase 4 整体退役）

> **最终状态（2026-12-03，Phase 4）**：历史旧入口 `app/web/` **已整体退役**（`22 -> 0` 个文件，原 34 个文件已全部移除），`app/api/main.py` 已移除 `NoCacheStaticFiles`、`/static` 挂载与 `GET /` 模板路由（保留 `/health`、`/_version` 与 `/api/*` 后端接口），桌面端同步退场。现役产品界面完全由 `app/research_web/`（`ui_frontend/` + `ui/` + `ui/shell-dist/`）提供。

## Responsibility

`app/web` 曾提供历史工作台兼容界面，原由 `app/api/main.py` 渲染 `templates/index.html` 并挂载 `static/`。现役 Research Web 由 `app/research_web/` 独立启动且对 `app/web/` 零依赖。

在 Research Web UI 第一至第四阶段中，原 `app/web/` 全部 34 个文件已完成分阶段退场并**已整体退役**：
- **Phase 1（已完成，34 -> 32 个文件）**：删除 **2 个 Class A 零引用死文件**（M1 删除 `static/script.js`，M5 删除 `static/js/closed-loop.js`），保留 32 个文件。
- **Phase 2（已完成，32 -> 22 个文件）**：删除 **10 个已归档或被 Research Web 替代的模块**（6 个归档/导航收拢模块 `scenario.js`、`review.js`、`ingest.js`、`industry.js`、`navigation-curation.js`、`signals.js` + 4 个过渡模块 `signal-detail.js`、`search.js`、`event-signal.js`、`memory.js`），同步清理 `templates/index.html` 与 `static/js/app.js`。
- **Phase 3（Web-only 全量组件化里程碑）**：完成 Research Web 全量业务页面与全局浮层 React 19 组件化，保持该 22 文件未动，为第四阶段退场就绪。
- **Phase 4（已完成，2026-12-03，22 -> 0 个文件）**：经用户明确授权，随桌面端退场移除剩余全部 **22 个文件**（17 个 `static/js/*.js` + 5 个模板/静态资源：`templates/index.html`、`static/style.css`、`static/configuration.css`、`static/favicon.png`、`static/i18n.js`）及 `app/web/` 目录；同步从 `app/api/main.py` 移除 `_web_dir`、`NoCacheStaticFiles`、`/static` 静态挂载与 `GET /` 首页 HTML 路由（`/health`、`/_version` 及 `/api/*` 后端接口保持不变，访问 `/` 与 `/static/*` 返回 `404`），并清理 `scripts/check_doc_sync.py`、`scripts/ci_scope.py`、`.agents/verification-policy.json` 与 23 个历史静态/桌面测试文件。

完整历史盘点与退场路线见下方清单及 [第一阶段待确认事项清单](../research-web-ui-phase1-pending.md#二待确认事项清单全部已闭环收口)。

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

### `app/api/main.py`（已清理旧 Web 路由的后端入口）

Purpose:
- Phase 4（2026-12-03）前曾通过 `NoCacheStaticFiles` 挂载 `/static` 并提供 `GET /` 渲染 `app/web/templates/index.html`。
- Phase 4 退场后，`app/api/main.py` 已移除 `_web_dir`、`_static_dir`、`_templates_dir`、`NoCacheStaticFiles`、`/static` 静态挂载及 `GET /` HTML 路由（`/` 与 `/static/*` 均返回 `404`），仅保留 `/_version`、`/health` 与全部 `/api/*` 后端业务接口（详情见 [app_api 模块文档](app_api.md)）。

---

## Legacy `app/web/` Inventory (34 Original Files: All Retired 34 -> 0 in Phases 1/2/4)

- **Class A (Deleted Phase 1 — 2 files)**: Zero external/internal references and zero DOM targets; deleted in Phase 1 (M1 + M5).
- **Phase 2 Retired (Deleted Phase 2 — 10 files)**: 6 archived/curated section modules (`scenario.js`, `review.js`, `ingest.js`, `industry.js`, `navigation-curation.js`, `signals.js`) and 4 transitional modules (`signal-detail.js`, `search.js`, `event-signal.js`, `memory.js`) superseded by Research Web; deleted in Phase 2 alongside their `index.html` nav/DOM containers and `app.js` bindings.
- **Phase 4 Retired (Deleted Phase 4 on 2026-12-03 — 22 -> 0 files)**: All remaining 22 files (`templates/index.html`, `static/style.css`, `static/configuration.css`, `static/favicon.png`, `static/i18n.js`, and 17 `static/js/*.js` modules) plus the `app/web/` directory have been deleted alongside desktop assets (`src-tauri/`, `desktop/`, `scripts/desktop/`).

| # | Path (`app/web/...`) | Final Status | Class | Former Consumers / Importers / Tests | Replacement in `app/research_web/` |
| --- | --- | --- | --- | --- | --- |
| 1 | `static/script.js` | **Deleted** (Phase 1 M1 `e8c65178`) | **A** | None | Dead demo script |
| 2 | `static/js/closed-loop.js` | **Deleted** (Phase 1 M5 F6) | **A** | Zero refs across repo | Superseded by Research Web operations/pipelines |
| 3 | `templates/index.html` | **Deleted** (Phase 4, 2026-12-03) | **B** | Former `app/api/main.py` (`GET /`), desktop sidecar & static tests | `app/research_web/ui/index.html` + `ui_frontend/` |
| 4 | `static/style.css` | **Deleted** (Phase 4, 2026-12-03) | **B** | Former `index.html` & static contract tests | `ui/tokens.css`, `ui/appearance.css`, `ui/styles.css`, `shell-dist/shell.css` |
| 5 | `static/configuration.css` | **Deleted** (Phase 4, 2026-12-03) | **B** | Former `index.html` & static tests | `ui_frontend/src/SettingsWorkbench.tsx` + `ui/appearance.css` |
| 6 | `static/favicon.png` | **Deleted** (Phase 4, 2026-12-03) | **B** | Former `index.html` & desktop icon contract | `ui/assets/brand/favicon-32.png` & `brand-mark.png` |
| 7 | `static/js/app.js` | **Deleted** (Phase 4, 2026-12-03) | **B** | Former `index.html` & static tests | `ui/app.mjs` + `ui_frontend/src/workbench.tsx` |
| 8 | `static/js/asset.js` | **Deleted** (Phase 4, 2026-12-03) | **B** | Former `app.js` & asset static tests | `ui/asset-*.mjs` + `ui_frontend/src/AssetWorkspace.tsx` |
| 9 | `static/js/commentary.js` | **Deleted** (Phase 4, 2026-12-03) | **B** | Former `app.js` & commentary static test | Research Web workflows & `ReportsWorkspace.tsx` |
| 10 | `static/js/configuration.js` | **Deleted** (Phase 4, 2026-12-03) | **B** | Former `app.js`, `setup-wizard.js` & static tests | `SettingsWorkbench.tsx` + `connections.mjs` + `model-settings.mjs` |
| 11 | `static/js/dashboard.js` | **Deleted** (Phase 4, 2026-12-03) | **B** | Former `app.js` & dashboard static tests | `ui/market*.mjs` + `ui_frontend/src/MarketWorkspace.tsx` |
| 12 | `static/js/desktop-notifications.js` | **Deleted** (Phase 4, 2026-12-03) | **B** | Former `app.js` & Tauri notification bridge tests | Desktop-only Tauri poller; retired with desktop shell |
| 13 | `static/js/funds.js` | **Deleted** (Phase 4, 2026-12-03) | **B** | Former `app.js` & funds static test | `ui/asset-*.mjs` + `AssetWorkspace.tsx` |
| 14 | `static/js/industry.js` | **Deleted** (Phase 2) | **C** | None | `ui/scenarios.mjs` / pack APIs |
| 15 | `static/js/monitor.js` | **Deleted** (Phase 4, 2026-12-03) | **B** | Former `app.js` & monitor static tests | `ui/intel.mjs` + `IntelWorkspace.tsx` |
| 16 | `static/js/navigation-curation.js` | **Deleted** (Phase 2) | **C** | None | Retired in Phase 2 |
| 17 | `static/js/pipeline-monitor.js` | **Deleted** (Phase 4, 2026-12-03) | **B** | Former `app.js` & `index.html` | `ui/operations.mjs` + `OperationsWorkspace.tsx` |
| 18 | `static/js/research-workbench.js` | **Deleted** (Phase 4, 2026-12-03) | **B** | Former `app.js` & research workbench tests | `ui/app.mjs` + `ui/scenarios.mjs` + `workbench.tsx` |
| 19 | `static/js/resource-monitor.js` | **Deleted** (Phase 4, 2026-12-03) | **B** | Former `app.js` & resource monitor static test | `OperationsWorkspace.tsx` + `/api/research/operations` |
| 20 | `static/js/setup-wizard.js` | **Deleted** (Phase 4, 2026-12-03) | **B** | Former `app.js` & setup wizard static test | Research Web `rwb web doctor` & Settings |
| 21 | `static/js/signal-lab.js` | **Deleted** (Phase 4, 2026-12-03) | **B** | Former `app.js` & `index.html` | `SimulationWorkspace.tsx` + `ui/strategy-validation.mjs` |
| 22 | `static/js/templates.js` | **Deleted** (Phase 4, 2026-12-03) | **B** | Former `app.js` & template static tests | `ReportsWorkspace.tsx` + `ui/reports.mjs` |
| 23 | `static/js/wind.js` | **Deleted** (Phase 4, 2026-12-03) | **B** | Former `index.html` & `app.js` | Research Web DataHub (`ext_wind` / `datahub/`) |
| 24 | `static/js/fingpt.js` | **Deleted** (Phase 4, 2026-12-03) | **C** | Former `app.js` & `legacy_fingpt_cutover.test.mjs` | `FinGPTWorkspace.tsx` & WeKnora native workbench |
| 25 | `static/js/core.js` | **Deleted** (Phase 4, 2026-12-03) | **C** | Former `app/web/static/js/*.js` | `ui/core.mjs` |
| 26 | `static/i18n.js` | **Deleted** (Phase 4, 2026-12-03) | **C** | Former `index.html` & `app.js` | Superseded by Research Web UI |
| 27 | `static/js/search.js` | **Deleted** (Phase 2) | **C** | None | Research Web global search |
| 28 | `static/js/signals.js` | **Deleted** (Phase 2) | **C** | None | Research Web signal/dossier views |
| 29 | `static/js/signal-detail.js` | **Deleted** (Phase 2) | **C** | None | Research Web signal views |
| 30 | `static/js/event-signal.js` | **Deleted** (Phase 2) | **C** | None | `ui/intel.mjs` / `EventLabSection.tsx` |
| 31 | `static/js/memory.js` | **Deleted** (Phase 2) | **C** | None | Research Web session/memory views |
| 32 | `static/js/scenario.js` | **Deleted** (Phase 2) | **C** | None | `ui/scenarios.mjs` |
| 33 | `static/js/review.js` | **Deleted** (Phase 2) | **C** | None | Retired in Phase 2 |
| 34 | `static/js/ingest.js` | **Deleted** (Phase 2) | **C** | None | `ui/dossiers.mjs` / `ui/knowledge-settings.mjs` |

### Post-Retirement Verification Summary (Phase 4, 2026-12-03)

- **`app/research_web/`**: **0** references or imports from `app/web/`.
- **Backend API (`app/api/main.py`)**: Removed `NoCacheStaticFiles`, `/static`, and `GET /`; `/health` and `/_version` return `200` and `/api/*` remain active, while `/` and `/static/*` return `404`.
- **Desktop Assets**: `src-tauri/`, `desktop/`, `scripts/desktop/`, `.github/workflows/desktop-{verify,release}.yml`, and `pnpm-lock.yaml` removed.
- **Test & Governance Cleanup**: Removed 23 obsolete static/desktop test files and `scripts/run_asset_search_e2e.sh`; updated `tests/unit/test_api.py`, `tests/unit/test_ci_scope.py`, `tests/e2e/test_node_esm_scripts.py`, `tests/e2e/test_sse_realtime.py`, `tests/e2e/research_web_phase1_tier{1,2,4}.mjs`, `scripts/check_doc_sync.py`, `scripts/ci_scope.py`, `.agents/project-constraints.json`, and `.agents/verification-policy.json`.

### Phased Retirement Roadmap (Complete)

1. **Phase 1 — Dead-Code Removal (Complete)**: Deleted 2 Class A zero-reference files (`static/script.js`, `static/js/closed-loop.js`); 34 -> 32 files.
2. **Phase 2 — Curated/Archived Section Pruning (Complete)**: Deleted 10 archived/transitional modules (`scenario.js`, `review.js`, `ingest.js`, `industry.js`, `navigation-curation.js`, `signals.js`, `signal-detail.js`, `search.js`, `event-signal.js`, `memory.js`); 32 -> 22 files.
3. **Phase 3 — Research Web Full React Componentization (Complete)**: Migrated all remaining Research Web workspaces and overlays into `app/research_web/ui_frontend/src/`, leaving `app/web/` untouched at 22 files.
4. **Phase 4 — Final `app/web/` & Desktop Retirement (Complete, 2026-12-03)**: Deleted all remaining 22 files (`22 -> 0`) under `app/web/`, removed `GET /` and `/static` from `app/api/main.py`, retired desktop assets (`src-tauri/`, `desktop/`, `scripts/desktop/`), and synchronized all tests, governance scripts, and documentation.

---

## Required Tests

- `tests/unit/test_api.py::test_legacy_web_routes_retired` (verifies `GET /` and `GET /static/js/app.js` return `404` while `/health` and `/_version` return `200`)
- `tests/e2e/research_web_phase1_tier1.mjs`, `tier2.mjs`, `tier4.mjs` (verify `app/web/`, `src-tauri/`, `desktop/`, `scripts/desktop/` remain absent and `app/api/main.py` legacy UI routes are retired)

---

## Required Documentation Updates

- `docs/modules/app_web.md`（本文件已于 Phase 4 完成退役归档；`scripts/check_doc_sync.py` 已移除 `app/web/` 规则）
- `docs/modules/app_api.md`、`docs/ARCHITECTURE.md`、`docs/DEVELOPMENT_MAP.md`、`docs/CHANGELOG.md`、`docs/generated/py_file_index.md`

---

## Recent Changes

- **2026-12-03 (Phase 4)**: 历史 `app/web/` **已整体退役**（`22 -> 0` 个文件，原 34 个文件全部移除），同步移除 `app/api/main.py` 中的 `NoCacheStaticFiles`、`/static` 挂载与 `GET /` 模板路由，并完成桌面端资产与 23 个历史静态/桌面测试的退场清理。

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
