# Research Web UI 阶段演进与待确认事项清单

本文档记录 Research Web 磨砂玻璃工作台第一阶段（M1–M5）、第二阶段（R1–R4）与第三阶段（M1–M6，Web-only 全量组件化里程碑收官）的交付状态，区分「已完成闭环的能力」与「留待桌面端重启或产品确认的后续项」。

## 一、已完成交付的能力（Phase 1 + Phase 2 + Phase 3）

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
| 全量辅助业务工作台与全局浮层 React 化（Phase 3，`ui_frontend/src/`） | 第三阶段完成剩余全部业务页面与全局浮层迁移：共享 `workspace-types.ts`、`workspace-utils.tsx`（`sanitizeHref`/`SafeMarkdown`/`DataTable`）与 `EventLabSection.tsx`；工作台 `IntelWorkspace.tsx`（`intel`/`discovery`/`.d-drawer`/`hot`/`dossiers`/`timeline`/`search`/`aihot`）、`SimulationWorkspace.tsx`（`frameworks`/`etf-paper`/`strategies`/`events`/`scores`）、`SkillsWorkspace.tsx`（`library`/`mine`/`plans`/`connections`/MCP/`market`/`data`/空叶 `[data-plugin-workspace]`）、`ReportsWorkspace.tsx`、`OperationsWorkspace.tsx`（`research-bots`/`claw-views`/`operations`）、`ProgressWorkspace.tsx`、`AccountHistoryWorkspace.tsx`（`history`/`account`）及 `OverlaysHost.tsx`（重命名/删除/清理/文档新建与编辑/项目对话框/会话菜单/场景抽屉）；配套 `phase3-*.css` 严格令牌样式与四个纯投影桥接模块（`intel-bridge.mjs`、`simulation-bridge.mjs`、`skills-reports-bridge.mjs`、`ops-bridge.mjs`），`app.mjs`（`222,782` B `<= 256 KiB`）与 `progress.mjs` 对 `[data-rwb-react-*]` 加根监听守卫并跳过命令式 DOM 变更，`workbench.tsx` 中的 `LegacyMarkup` 仅作为无 Phase 3 props 的单测兼容回退保留，并完好保留受控原生/iframe 挂点（`preserveFinGPT`、空叶 `[data-plugin-workspace]`、身份与 revision 门控的 `iframe[data-native-framework]`、`[data-account-management-slot]`、`[data-qa-app]`、`<rwb-watchlist-import>`、`[data-model-profiles-root]`、`[data-research-warehouse-root]`、`[data-research-knowledge-root]`） | `workbench.tsx`（全路由 React 分发 + `OverlaysHost`）+ `shell-bridge.mjs` / `intel-bridge.mjs` / `simulation-bridge.mjs` / `skills-reports-bridge.mjs` / `ops-bridge.mjs` + 全部原 `.mjs` 导出与后端 API 不变 |
| 历史 `app/web/` 分阶段退场 | 第一阶段删除 2 个 Class A 死文件（34 -> 32）；第二阶段删除 10 个归档/过渡模块（**32 -> 22 个文件**：17 JS + 5 模板/静态资源），同步清理 `index.html`/`app.js` 并更新静态契约回归；第三阶段（Web-only）保持该 22 文件原样未动 | 详见 [app_web 模块文档](modules/app_web.md#legacy-appweb-inventory-34-original-files-12-deleted-22-retained-17-js-5-templatesstatic) |

## 二、待确认事项清单（Pending Confirmation）

> 注：序号 1、2、3、5 已于 Phase 2 完成交付，**序号 6 已于 Phase 3 完成交付（Web-only 全量组件化里程碑闭环）**；下表保留原始编号以核对各阶段收口状态，**序号 4** 仍按边界保留至桌面端工作显式重启。

| 序号 | 项目 | 当前状态与边界 | 后续确认内容 |
| --- | --- | --- | --- |
| 1 | 交付渠道删除与测试发送 (`#/settings/channels`) | **Phase 2 已完成**：已交付 `DELETE /api/research/delivery-channels/{channel_id}`、`POST .../test`（SSRF IP 固定 + 5 次/60s 限流 + 幂等键 + 脱敏错误）及 UI 闭环 | 闭环完成；上线前仅需在真实常驻环境按目标渠道复验外部连通性 |
| 2 | 浏览器外观偏好跨设备同步 (`#/settings/general`) | **Phase 2 已完成**：已交付 `GET/PUT /api/research/appearance`、`localStorage` 降级与 `<=1050px` 移动端 `railMode` 隔离 | 闭环完成；保持单机与多用户各账号隔离存储边界 |
| 3 | 运行环境与发现追踪控制 (`#/settings/general`, `#/settings/model`) | **Phase 2 已完成**：已交付 `POST /api/research/runtime/refresh` 进程内诊断刷新与 `POST /api/server/discovery-tracking/control`（受控非主账号暂停/恢复，主常驻 `3081/8088` 保持受保护 `409`） | 若未来需要在 Web 端直接触发主常驻服务重启，须经单独运维安全方案审批（当前按边界明确禁止） |
| 4 | 历史 `app/web/` 第三阶段整体退场 | **Phase 2 已完成**（34 -> 32 -> 22 个文件）；Phase 3（Web-only）严格保持现存 22 个 Class B/C 文件原样，继续服务 `app/api/main.py`、桌面 sidecar（`scripts/desktop/build_sidecar.py`）与回归测试 | **继续保留开放**：待桌面端工作显式重启后，再将桌面 sidecar 与 `app/api/main.py` 切往 Research Web 并移除剩余 22 个文件 |
| 5 | 外部 MCP 数据源在线校验（`ext_finance_mcp`） | **Phase 2 已完成**：已开放 `POST /api/research/data/sources/ext_finance_mcp/configuration/verify` 握手校验与前端按钮 | 闭环完成；实际厂商 `api_key` 连通性在真实账号环境按需验证 |
| 6 | 其余辅助业务模块 React 迁移 (`app/research_web/ui/*.mjs`) | **Phase 3 已完成（Web-only 全量组件化里程碑闭环）**：已将全部剩余业务工作台（`IntelWorkspace`、`SimulationWorkspace`、`SkillsWorkspace`、`ReportsWorkspace`、`OperationsWorkspace`、`ProgressWorkspace`、`AccountHistoryWorkspace`、`EventLabSection`、`workspace-utils`）与全局浮层（`OverlaysHost`）迁入 React 19，新增 4 个纯投影桥接 `.mjs` 模块并将 `app.mjs` 保持在 `222,782` B（`<= 256 KiB`）；`workbench.tsx` 仅保留 `LegacyMarkup` 作为单测兼容回退与 `preserveFinGPT`/`[data-plugin-workspace]`/`iframe[data-native-framework]` 等受控挂点，全部现有 `.mjs` 导出继续保留 | Web-only 全量组件化已收官；合入前完成同候选 CI、`macos-15` 干净安装与浏览器端到端复核 |
