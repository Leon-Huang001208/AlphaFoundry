# UI Polish & External Harness Bridge Batch 3（2026-12-04）

<!-- architecture-review {"group":"ui","structure":"unchanged","reason":"仅补齐 7 个嵌入框架深浅色主题同步、将 Operations 报告 iframe 改为原生 SafeMarkdown 并在前端壳层挂载纯前端外部 Harness 悬浮派单组件，不改动后端路由、服务拓扑或数据流。","diagrams":[]} -->
<!-- architecture-review {"group":"workbench","structure":"unchanged","reason":"仅在 SimulationWorkspace.tsx iframe onLoad 推送 rwb:theme 主题消息，不改动框架快照加载或后端 API 契约。","diagrams":[]} -->
<!-- architecture-review {"group":"frameworks","structure":"unchanged","reason":"仅在 7 个内置嵌入框架 index.html 注入轻量 rwb:theme 深浅色同步脚本与样式，不改动框架清单、静态挂载边界或快照数据结构。","diagrams":[]} -->

## 宿主平台与验收范围

- 宿主平台：macOS（Mac mini）
- 任务类型：功能开发（Batch 3 呈现统一与外部 Harness 悬浮桥接）
- 本平台验收范围：macOS 本地 `ui_frontend` `tsc --noEmit && vite build`、JavaScript 单元测试、架构/文档治理/Project Constraints 门禁及 GitHub 通用 CI；Windows / Linux 原生验收保持 `NOT_RUN`。

## 变更摘要

1. **7 个嵌入研究框架补齐深浅色主题同步**：为 `bond-framework`、`elnino`、`fund-track-selection`、`gold-cycle`、`inference-chips-42`、`memory-chips-60`、`model-hardware-chain` 注入 `rwb-embed-theme` / `rwb-embed-theme-sync`；在 `SimulationWorkspace.tsx` 的 iframe `onLoad` 时通过同源 `postMessage({ type: 'rwb:theme', theme })` 同步宿主主题。
2. **`OperationsWorkspace.tsx` 原生 Markdown 报告预览**：移除 `<iframe sandbox="">`，改用按需加载的 `InlineMarkdownReport` + `SafeMarkdown` 原生渲染。
3. **右下角全局外部 Harness 悬浮桥接组件（`HarnessBridgeWidget.tsx`）**：挂载于 `workbench.tsx`，零自研 Agent 引擎，自动读取当前页面模块与标的上下文，支持按 5+6 研究所分组选择岗位，向 Paperclip / Webhook 外部编排器 POST 结构化任务单或一键复制任务单降级使用。
