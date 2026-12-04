# 2026-12-04 前端 T3 Code 风格升级、设置中心重构与文档/README 同步

<!-- architecture-review {"group":"ui","structure":"unchanged","reason":"精简一级导航标签为 2 字、修复顶栏 backdrop-filter 导致的搜索框居中偏移、按 T3 Code 风格重构设置侧栏与单栏卡片布局、合并项目文档至通用设置并收口研发进展与已授权应用入口，不改变底层路由协议或后端持久化架构。","diagrams":[]} -->
<!-- architecture-review {"group":"runtime","structure":"unchanged","reason":"仅调整前端设置页文案与展示结构（清理 FinGPT/Claw 旧定位、明确 Paperclip 外部编排职责分离并保留 /mcp/applications 后端撤销路由），不改变 Runtime 执行管线或权限边界。","diagrams":[]} -->

## 宿主平台与验收范围
- 宿主平台：macOS（Mac mini）
- 任务类型：功能开发（跨模块 UI 导航与设置重构、文档与 README 同步）
- 本平台验收范围：macOS 本地前端构建 / TypeScript 检查 / JS 单测 / Python 回归 / 文档中心与架构校验脚本 / 约束门 + GitHub `check` 与 `Clean Web install (macos-15)`；Windows / Linux 原生验收保持 `NOT_RUN`。

## 变更要点
1. **一级导航与全局搜索框**：`PRIMARY_NAVIGATION` 精简为「市场 / 资产 / 情报 / 逻辑 / 策略 / 能力」（连同顶部「搜索」均 ≤ 3 字）；移除 `#app .app-shell .topbar` 的 `backdrop-filter` 避免劫持 fixed containing block，并将 `.search-popover` 改为 `left: 50%; transform: translateX(-50%)` 实现桌面与窄屏视口居中。
2. **T3 Code 风格设置中心与交互调整**：
   - 新增 `t3-style-settings.css`（全 `rem` 与 CSS 变量，零裸 `px > 3px` 与裸 hex），在 `SecondarySidebar.tsx` 增加分组式浅灰设置侧栏（顶部搜索框 + `/` 快捷键、分组小标题、图标、纯白高亮激活态），在 `SettingsWorkbench.tsx` 采用顶部面包屑 + 居中单栏细边框白底分组卡片与细分隔线横向条目。
   - **已授权应用**：保留 `/mcp/applications` 后端撤销路由，从账号菜单移除独立入口，归并至账号页（`AccountHistoryWorkspace.tsx`）与「通用」设置。
   - **模型服务**：清理 FinGPT/Claw 旧定位，新增 Paperclip 外部编排控制面职责说明与只读状态映射，不在 RWB 中重复配置 Agent。
   - **项目文档**：取消独立「架构文档」设置子页，更名为「项目文档」并合并至「通用」设置下（兼容旧 `#/settings/docs` 回退至通用）。
   - **研发进展**：进入 `#/progress` 后设置侧边栏始终只保留单一「研发进展」入口，页内保留「进展概览 / 更新日志」Tab 切换。
3. **README 与项目文档同步**：重构根目录 `README.md`，同步 `docs/research-web-ui.md`、`docs/manual/` 与重建 Web 端项目文档中心静态产物。
