# Research Web UI 阶段演进与收官闭环清单

本文档记录 Research Web 磨砂玻璃工作台第一阶段（M1–M5）、第二阶段（R1–R4）、第三阶段（M1–M6）与第四阶段收官（2026-12-03，R1–R3）的全部交付状态。**截至第四阶段，所有待确认项与后续退场项已全部闭环收口。**

## 一、已完成交付的能力（Phase 1 + Phase 2 + Phase 3 + Phase 4）

| 模块 / 能力域 | 已交付实现 | 对应后端契约 / 本地持久化 |
| --- | --- | --- |
| 通用设置 · 外观偏好同步 (`#/settings/general`) | 主题（跟随系统/浅色/深色）与 6 维 `APPEARANCE_OPTIONS`（玻璃质感/动效/密度/对比度/字号缩放/主导航栏模式）及一键恢复默认外观；支持当前账号服务端同步与 `data-appearance-sync-status` 徽标（`synced`/`saving`/`local`），离线或未登录自动降级本机 `localStorage`，`<=1050px` 移动端抽屉不覆盖桌面 `railMode` | `GET/PUT /api/research/appearance`（严格校验 + `reset` 重置）+ `theme.js`（`applyPreferences` + `rwb-appearance-change`） |
| 通用设置 · 运行与发现诊断 (`#/settings/general`) | 单机模式显示「单机运行模式」不发无效请求；多用户模式读取状态并支持管理员对非主实例托管账号执行受控刷新/暂停/恢复（主常驻 `3081/8088` 显示受保护徽标并拒写 `409`）；支持进程内安全刷新运行时诊断（`data-runtime-refresh=""`） | `GET /api/server/discovery-tracking-status`、`POST /api/server/discovery-tracking/control`、`POST /api/research/runtime/refresh`（受 `tenant_policy._BLOCKED` 与 `X-Research-User-Action: ?1` 门控） |
| 模型连接与 Runtime 诊断 (`#/settings/model`) | `Research Runtime` 诊断卡片（支持安全刷新诊断）与 `[data-model-profiles-root]` 连接管理 | `GET /api/research/runtime`、`POST /api/research/runtime/refresh`、`GET/PUT /api/research/runtime/model`、`/api/research/model-profiles` |
| 数据源中心 (`#/settings/data`) | `ext_finance_mcp` 单秘密 `api_key` 配置、探测、清除及在线握手校验按钮 `data-verify-source-auth="ext_finance_mcp"`（「验证 MCP 连接（不取数据）」）与 `authorization_check` 状态展示（不轮换密钥、不下载业务数据） | `GET/PUT/DELETE /api/research/data/sources/{id}/configuration`、`POST /api/research/data/sources/{id}/configuration/verify`（`ext_ths` + `ext_finance_mcp`） |
| 本机集成与 Tabbit CLI (`#/settings/local`) | 显式 Tabbit CLI 诊断与配置卡片，展示 `saved_config` / `applied_config` 与 `restart_required` 提示，兼容租户模式 `403` | `GET/PUT /api/research/runtime/tabbit` |
| 渠道与偏好 (`#/settings/channels`) | 外发交付渠道列表、新建、编辑、启停、测试发送（5 次/60s 滑窗限流、DNS-rebinding-safe SSRF IP 固定、幂等键与脱敏错误）与删除二次确认（自动化引用保护 `409`、坏密钥容错）；账号级资产图表默认偏好 | `GET/PUT/DELETE /api/research/delivery-channels*`、`POST /api/research/delivery-channels/{channel_id}/test`、`GET/PUT /api/research/assets/chart-preferences` |
| 热点与事件 (`#/settings/hot`) | 独立 `[data-hot-workspace]` 原生插槽宿主与设置导航接入 | `GET/PUT /api/research/hot/*`（仅启用 Hot 时） |
| 账户管理 (`#/settings/users`) | 管理员专属门控（`adminOnly`）及 `[data-account-management-slot]` | `/api/server/accounts*`（多用户网关模式） |
| 架构文档 (`#/settings/docs`) | 只读查看当前架构中心与实现文档入口 | `/api/research/documentation/{name}`（只读静态产物） |
| 核心业务页面 React 化（Phase 2，`ui_frontend/src/`） | 第二阶段完成 `FinGPTWorkspace.tsx`、`MarketWorkspace.tsx`（含全部 6 个 `marketView` 视图与 ECharts）、`AssetWorkspace.tsx`（含 Chart.js 资金流与 `rwb-watchlist-import`）迁移，保留原生 WeKnora `preserveFinGPT` iframe、IME 组合输入安全、SSE 流与全部 `data-*` 测试钩子 | `workbench.tsx` + `shell-bridge.mjs` / `market-dashboard-view.mjs` / `asset-page-bridge.mjs` |
| 全量辅助业务工作台与全局浮层 React 化（Phase 3，`ui_frontend/src/`） | 第三阶段完成剩余全部业务页面与全局浮层迁移：共享 `workspace-types.ts`、`workspace-utils.tsx`（`sanitizeHref`/`SafeMarkdown`/`DataTable`）与 `EventLabSection.tsx`；工作台 `IntelWorkspace.tsx`、`SimulationWorkspace.tsx`、`SkillsWorkspace.tsx`、`ReportsWorkspace.tsx`、`OperationsWorkspace.tsx`、`ProgressWorkspace.tsx`、`AccountHistoryWorkspace.tsx` 及 `OverlaysHost.tsx`；配套 `phase3-*.css` 严格令牌样式与四个纯投影桥接模块（`intel-bridge.mjs`、`simulation-bridge.mjs`、`skills-reports-bridge.mjs`、`ops-bridge.mjs`） | `workbench.tsx`（全路由 React 分发 + `OverlaysHost`）+ 桥接模块 + 全部原 `.mjs` 导出与后端 API 不变 |
| 高密度表格窄屏键盘可达性（Phase 4 R1，`ui_frontend/src/`） | 对照 Modern Web Guidance 补齐全量 `.market-table-scroll` 滚动容器与表头语义：`workspace-utils.tsx`（`SafeMarkdown` 表格 + `scope="col"`）、`MarketWorkspace.tsx`（本地 `DataTable` + 6 处调用语义化 `ariaLabel` + `scope="col"`）、`AssetWorkspace.tsx`（`AssetTable` + 2 处调用语义化 `ariaLabel` + `scope="col"`）、`OperationsWorkspace.tsx`（`已确认日程` `tabIndex={0}`/`role="region"`/`aria-label`）；`styles/shell.css` 新增 `.market-table-scroll:focus-visible`（`outline: 2px solid var(--focus); outline-offset: -2px;`）及 390px 窄屏网格 `min-width: 0; max-width: 100%` 约束，并通过 JS 单测与 `390x844` 真实键盘 `Tab` → `:focus-visible` → `ArrowRight` E2E 验证 | `shell-dist/` 构建产物校验 + `tests/javascript/research_web_*.test.mjs` + `tests/e2e/research_web_phase{2,3}_pages.mjs` |
| 历史 `app/web/` 与桌面端整体退役（Phase 4 R2） | 第一阶段（34 -> 32）、第二阶段（32 -> 22）后，**第四阶段（2026-12-03）已完成 `app/web/` 剩余 22 文件（`22 -> 0`）及桌面端资产（`src-tauri/`、`desktop/`、`scripts/desktop/`、`.github/workflows/desktop-{verify,release}.yml`、`pnpm-lock.yaml`）整体退役**；`app/api/main.py` 移除 `NoCacheStaticFiles`、`/static` 与 `GET /` 模板路由（保留 `/health`、`/_version` 与 `/api/*`），并同步清理 23 个历史测试与治理规则 | 详见 [app_web 模块文档](modules/app_web.md) 与 [desktop_packaging 退役说明](desktop_packaging.md) |

## 二、待确认事项清单（全部已闭环收口）

> 注：截至 Phase 4（2026-12-03），原清单第 1–6 项均已完成交付并闭环。本机 macOS 隔离单元、治理门禁与 Chromium E2E 已执行验证；同候选 GitHub Actions CI（`check` / `checks` / `macos-15` 等）待提 PR 后执行，Windows/Linux 原生验收按平台分工保持 `NOT_RUN`。

| 序号 | 项目 | 最终状态与闭环证据 | 后续说明 |
| --- | --- | --- | --- |
| 1 | 交付渠道删除与测试发送 (`#/settings/channels`) | **已闭环（Phase 2）**：已交付 `DELETE /api/research/delivery-channels/{channel_id}`、`POST .../test`（SSRF IP 固定 + 5 次/60s 限流 + 幂等键 + 脱敏错误）及 UI 闭环 | 闭环完成；线上生产连通性在真实常驻环境按目标渠道核验 |
| 2 | 浏览器外观偏好跨设备同步 (`#/settings/general`) | **已闭环（Phase 2）**：已交付 `GET/PUT /api/research/appearance`、`localStorage` 降级与 `<=1050px` 移动端 `railMode` 隔离 | 闭环完成；保持单机与多用户各账号隔离存储边界 |
| 3 | 运行环境与发现追踪控制 (`#/settings/general`, `#/settings/model`) | **已闭环（Phase 2）**：已交付 `POST /api/research/runtime/refresh` 进程内诊断刷新与 `POST /api/server/discovery-tracking/control`（受控非主账号暂停/恢复，主常驻 `3081/8088` 保持受保护 `409`） | 主常驻重启仍按既有运维安全边界禁止在 Web 端直接触发 |
| 4 | 历史 `app/web/` 与桌面端整体退场 | **已闭环（Phase 4，2026-12-03）**：`app/web/` 完成 `22 -> 0` 整体退役；`src-tauri/`、`desktop/`、`scripts/desktop/`、`desktop-{verify,release}.yml`、`pnpm-lock.yaml` 与 `app/api/main.py` 旧路由（`GET /`、`/static`）全部移除，保留 `core/settings/` 兼容配置及 `/health`/`/_version`/`/api/*` 后端接口 | 已完成本地测试与 Tier 1/2/4 退场断言；待同候选 GitHub Actions CI 复核 |
| 5 | 外部 MCP 数据源在线校验（`ext_finance_mcp`） | **已闭环（Phase 2）**：已开放 `POST /api/research/data/sources/ext_finance_mcp/configuration/verify` 握手校验与前端按钮 | 闭环完成；实际厂商 `api_key` 连通性在真实账号环境按需验证 |
| 6 | 全量业务模块 React 迁移与高密度表格键盘可达性 | **已闭环（Phase 3 + Phase 4 R1）**：Phase 3 完成全部工作台与浮层组件化；**Phase 4 R1** 补齐 4 处手写 `.market-table-scroll`（`SafeMarkdown`、`MarketWorkspace`、`AssetWorkspace`、`OperationsWorkspace`）的 `tabIndex={0}`、`role="region"`、语义化 `aria-label`、`<th scope="col">`、`:focus-visible` 焦点环及 390px `min-width: 0` 约束，并通过 `390x844` `Tab` + `ArrowRight` E2E 断言与 `shell-dist/` 重建验证 | 本地验证已完成；合入前等待同候选 GitHub Actions CI 全绿（不触碰线上 `3081`/`8088` 常驻服务，Windows/Linux 原生保持 `NOT_RUN`） |
