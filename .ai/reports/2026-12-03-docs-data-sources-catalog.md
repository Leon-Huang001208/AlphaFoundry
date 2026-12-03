# 文档中心数据源清单（C+D 融合目录）与宽表排版修复（2026-12-03）

<!-- architecture-review {"group":"documentation","structure":"unchanged","reason":"仅升级文档中心静态数据源清单页面渲染与全局表格 CSS，不改动服务、路由、数据流或模块拓扑。","diagrams":[]} -->

## 宿主平台与验收范围

- 宿主平台：macOS（Mac mini）
- 任务类型：功能开发（文档中心呈现与排版优化）
- 本平台验收范围：文档静态产物重建与 `--check`、文档中心单元测试、Python 代码规范与索引同步、架构与文档治理检查，以及 GitHub `check` / `Research Web Checks`；Windows / Linux 原生验收不适用，保持 `NOT_RUN`。

## 变更摘要

1. 新增结构化目录 `docs/manual/data-sources-catalog.json`，将全部已登记数据源按 11 个业务类别与 5 档可用状态整理为 5 字段业务卡片（名称、状态徽章、类别、提供的数据、覆盖范围），技术细节与出处收进 `<details>`。
2. 更新 `scripts/documentation_center.py`：
   - 全局修复表格列压缩问题：放宽正文区 `max-width` 至 `1240px`（数据源页 `1360px`），移除全局 `td:first-child` 和 `td code` 的一刀切 `white-space: nowrap`，正式启用 `.nw` 窄列不换行样式。
   - 重写 `data_sources(root)`，在保持原有锚点（`#怎么选源`、`#行情数据`、`#文本数据`、`#维护规则`）与 DataHub 合同外链兼容的前提下，输出顶部状态/类别筛选芯片、关键词实时筛选框、按类别分组的卡片网格与默认折叠的遗留/参考分组（`<details class="ds-legacy-group">`）。
   - 追加零网络、零存储的纯离线 DOM 筛选脚本，严格满足 CSP 隔离要求。
3. 同步更新 `docs/research-web-documentation.md` 与 `tests/research_web/test_documentation_center.py` 回归测试。
