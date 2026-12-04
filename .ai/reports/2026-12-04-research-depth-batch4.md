# 2026-12-04 Batch 4 — 原子研究 Skill、资产终端 7 维共振与逻辑情景推演沙盒

<!-- architecture-review {"group":"ui","structure":"unchanged","reason":"在 AssetWorkspace 挂接独立组件 StockResonancePanel（K 线形态叠加开关与 7 维共振面板）并在 SimulationWorkspace 框架总览挂接独立组件 ThesisSandboxPanel，不改变路由协议、DOM 既有 slot 或状态存储架构。","diagrams":[]} -->
<!-- architecture-review {"group":"runtime","structure":"unchanged","reason":"仅新增两个纯 Markdown 内置原子 Skill（stock-resonance-analysis 与 multifactor-rotation-framework），不改变 Runtime 路由、会话状态机或工具执行权限边界。","diagrams":[]} -->
<!-- architecture-review {"group":"capabilities","structure":"unchanged","reason":"在 seeds.py 与 institute.py 按既有 5+6 研究所规范登记新增原子 Skill，复用既有 CapabilityCatalog 投影与准入校验。","diagrams":[]} -->

## 宿主平台与验收范围
- 宿主平台：macOS（Mac mini）
- 任务类型：功能开发（Batch 4）
- 验收范围：macOS 本地前端构建 / TypeScript 检查 / Python 单测 / 约束门 + GitHub `check` 与 `Clean Web install (macos-15)`；Windows / Linux 保持 `NOT_RUN`。

## 变更要点
1. **新增 2 个高质量原子研究 Skill**：
   - `stock-resonance-analysis`（归属 `common`）：个股 7 维共振分析（基本面与经营变化、行业景气度、资金与筹码、政策与事件催化、情绪与题材、量化与技术形态、系统性风险约束）。
   - `multifactor-rotation-framework`（归属 `quant`）：风格轮动、行业四象限、多因子轮动与 ETF 配置罗盘统一配置框架。
2. **资产终端升级（`AssetWorkspace.tsx` + `StockResonancePanel.tsx`）**：
   - 新增 `KlineOverlayToolbar`：K 线形态/择时图层开关（MA 均线、放量异动、平台突破、缠论分型/笔、财报政策节点），按标的持久化并派发 `rwb:chart-overlays` 事件。
   - 新增 `StockResonancePanel`：个股 7 维独立核验卡片、自动共振汇总判别与一键复制 Markdown 简报。
3. **逻辑与指标看板升级（`SimulationWorkspace.tsx` + `ThesisSandboxPanel.tsx`）**：
   - 在框架总览页新增 `ThesisSandboxPanel`（Living Thesis / Scenario Sandbox），提供 3 套内置研究模板、乐观/基准/悲观概率权重校验、核心指标追踪与失效底线（Kill Switch），支持本地持久化与 Markdown 导出。
