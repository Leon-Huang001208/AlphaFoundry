# 文档中心 PyTorch 风格侧栏收起与编写维护规范（2026-11-30）

<!-- architecture-review {"group":"documentation","structure":"unchanged","reason":"将 MCP 工具参考拆分为总览→业务域→工具详情三级 PyTorch 风格静态子页，并在白名单 DOCUMENT_NAMES 中同步登记对应只读 HTML；侧栏改用固定宽度（scrollbar-gutter: stable）与内联 SVG 箭头，核心文档路由机制、目录隔离与 opaque CSP 边界不变。","diagrams":[]} -->
<!-- architecture-review {"group":"verification-workflow","structure":"unchanged","reason":"仅在 scripts/documentation_ci_scope.py 中同步登记新增的 16 个 MCP 静态子页文件名以匹配 gateway_documentation_only 快速门禁集合，未改变 CI 拓扑、平台路由或任何检查项。","diagrams":[]} -->

## 宿主平台与验收范围

- 宿主平台：macOS arm64（Mac mini），任务类型：文档中心交互与维护规范迭代。
- 本平台验收范围：离线文档构建与 `--check`、Python 索引校验、`pytest` 文档中心/路由测试、架构与文档治理检查、常驻服务静态 HTML 原子同步及 GitHub `check` + `Clean Web install (macos-15)`。
- Windows / Linux 原生验收：`NOT_RUN`。

## 变更摘要

1. **PyTorch 风格单行折叠侧栏（`scripts/documentation_center.py`）**：
   - 将 `API 参考手册` 与 `MCP 工具参考` 的子目录折叠收拢为 `.nav-branch` 单行 `<summary>` + 右置旋转箭头 `.chev`，移除中间冗余行（`API 业务域`、`Wind 七域工具`）。
2. **文档中心编写与持续维护规范（`docs/manual/writing-guide.md`）**：
   - 固化 PyTorch 参考手册标准的工具文档结构（签名 → 一句话概述 → 逐行输入参数表 → 逐行返回字段表 → JSON 调用示例 → 权限与边界 → 底层数据源与字段明细表放末尾）及目录拆分阈值（单域 > 15 个工具时拆分子页）。
3. **同步 Phase 4 & 5 文档内容（`docs/manual/pages/reference-mcp.md` + 生成 HTML）**：
   - 更新 `ext_finance_mcp`（冈底斯）在 `market_bars` 的优先级为 `3`；
   - 新增 `get_index_kline` 完整六段式参考文档；
   - 扩充 `get_economic_series` 至 11 个官方宏观序列（新增 `us_sofr`、`us_tga`、`world_cpi`）并更新 Roadmap。
