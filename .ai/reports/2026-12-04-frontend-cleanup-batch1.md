# Frontend Cleanup Batch 1：导航瘦身、假入口清理与外部数据源保全（2026-12-04）

<!-- architecture-review {"group":"ui","structure":"unchanged","reason":"仅收口前端主导航与二级导航条目、移除前端空壳 Tab 与硬编码 IP 拼接、补充单用户回退与降级横幅，不改动页面渲染管线、服务边界或路由拓扑。","diagrams":[]} -->
<!-- architecture-review {"group":"workbench","structure":"unchanged","reason":"仅调整情报中心默认 Tab 与外部服务按配置显隐逻辑，保持现有后端 API 契约与本地数据工作台结构不变。","diagrams":[]} -->

## 宿主平台与验收范围

- 宿主平台：macOS（Mac mini）
- 任务类型：功能开发（前端信息架构瘦身与假入口清理 Batch 1）
- 本平台验收范围：macOS 本地前端 Node 单元测试、React `ui_frontend` TypeScript/Vite 构建检查、架构与文档治理/项目约束门禁及 GitHub 通用 CI；Windows / Linux 原生验收保持 `NOT_RUN`。

## 变更摘要

1. **原外部站底层数据源保全**：新增 `docs/manual/vibe-research-extracted-sources.md`，完整记录从 `47.92.168.126` 扒取的 12 行业 34 个公开媒体/RSS 源、9 个社媒账号及 RWB 自有 DataHub 替代映射。
2. **主导航瘦身（13–14 项 → 6 项核心入口）**：在 `navigation-catalog.mjs`、`module-navigation.mjs`、`shell.mjs`、`PrimaryRail.tsx` 中将主导航收口为「市场看板 / 资产终端 / 情报中心 / 逻辑与指标看板 / 量化与策略 / 研究所与能力」，移除主导航中的 `FinGPT`、`专业协作`、`Claw`、`报告生产`、`Research Bot`、`AI 资讯`、`定时任务`、`运行与用量` 及底部独立 `研发进展` 按钮；将「运行与用量」「研发进展」收进设置二级导航，同时保留既有深链路由兼容。
3. **移除假入口、硬编码公网 IP 与未配置 503 占坑**：
   - 从 `intelTabs` 移除纯空壳 `events` 及 5 个 `47.92.168.126` 外部 Tab；`#/intel` 默认落入 `#/intel/discovery`。
   - 清理 `intel.mjs` 与 `asset-news.mjs` 中的 `http://47.92.168.126` 硬编码拼接。
   - 情报中心二级导航默认仅显示 4 个本地可用视图，未就绪的 `hot` 与 `aihot` 按配置显隐。
4. **单用户模式清理与降级提示**：`app.mjs` 在单用户模式下访问 `#/account` 自动回退 `#/settings/general`；当 `/static/shell-dist/shell.js` 不可用时，在降级壳层顶部展示显式警告横幅。
