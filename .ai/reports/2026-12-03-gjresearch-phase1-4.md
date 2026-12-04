# GJ-Research MCP + 公开源 + 生产力闭环与研究框架架构评审（Phase 1–4）

<!-- architecture-review {"group":"inbound-mcp-readonly","structure":"unchanged","reason":"入站 MCP 沿用既有 OAuth 两级主 scope、只读冻结快照与 128 KiB 响应预算约束；仅新增 3 个混合发现元工具（browse_domains/describe_tool/execute_tool）及大结果落盘摘要，不改变服务进程边界、端口、鉴权协议或冻结读策略。","diagrams":[]} -->
<!-- architecture-review {"group":"ui","structure":"unchanged","reason":"仅在既有连接管理页新增 ext_gjresearch 卡片配置项与进度数据更新，未改动前端壳层、布局协议或路由拓扑。","diagrams":[]} -->
<!-- architecture-review {"group":"datahub","structure":"unchanged","reason":"DataHub 新增 ext_gjresearch 及 10 个免密钥公开数据源适配器，业务域扩展为 9 域 63 工具（新增 derivatives_data 与 industry_alt_data），并新增 finboard 看板引擎通过 RwbDataHubProvider 复用统一 DataHub 接口；核心 Broker、冻结快照与 fail-closed 契约保持不变。","diagrams":[]} -->
<!-- architecture-review {"group":"runtime","structure":"unchanged","reason":"仅在 runtime/guard.mjs 补齐缺失的 4 个核心工具名及 2 个新域只读工具白名单，未改变运行时启动、沙箱、凭据或进程隔离架构。","diagrams":[]} -->
<!-- architecture-review {"group":"capabilities","structure":"unchanged","reason":"补齐 capabilities/tools.py 中 derivatives_data 与 industry_alt_data 的属性声明，并在独立子模块中新增 llm_wiki、model_updater、research_skills、framework_evolution 与 quant_audit，复用既有 DataHub/ExcelRelay 接口，不改变能力审批与原生投影架构。","diagrams":[]} -->
<!-- architecture-review {"group":"documentation","structure":"unchanged","reason":"静态文档中心目录扩展覆盖 9 域 63 业务工具与 10 个 rwb_* 协议配套工具，沿用既有构建脚本、允许清单与 HTML 静态发布契约，不改变文档架构。","diagrams":[]} -->
<!-- architecture-review {"group":"verification-workflow","structure":"unchanged","reason":"同步更新 documentation_ci_scope.py 与测试套件以匹配 9 域 63 工具与新增模块，未改变 CI 作业拓扑、分支保护或发布门禁策略。","diagrams":[]} -->

## 变更摘要

- **Phase 1**：接入 `ext_gjresearch`（国金金工 GJ-Research MCP），扩展 `derivatives_data` 域与 `read_research_report`，新增混合工具发现（`rwb_datahub_browse_domains` / `rwb_datahub_describe_tool` / `rwb_datahub_execute_tool`）与大结果落盘，修复 `runtime/guard.mjs` 遗漏工具。
- **Phase 2**：接入 7 个免密钥海外/科技公开源与 3 个原外部数据源到 DataHub，建立第 9 域 `industry_alt_data`（共 9 域 63 业务工具 / 73 MCP 工具）。
- **Phase 3**：构建专题看板引擎 `finboard`、Obsidian 增量知识库 `llm_wiki`、Excel 财务模型更新器 `model_updater`（对接 `ExcelRelayClient`）及 `gjquant` 因子库校验。
- **Phase 4**：重构 4 个垂直投研技能（`kb_classify`、`wyckoff`、`announcements_lhb`、`investment_masters`）至 DataHub，新增 13 套清洗版投资框架及动态路由演化引擎 `framework_evolution`，以及独立上下文 R1–R10 量化合规审计与单次释放样本外门禁 `quant_audit`。

## 2026-12-04 实盘协议校准

- `providers_gjresearch.py` 补齐 `capability_version` 动态获取/缓存与失配重刷、`data.table_detail` 公开字段自动解析缓存、`payload.result` 解包，以及期货/期权/宏观真实表名映射。

Product-Progress: not-required — 仅校准 ext_gjresearch 适配器上游协议与表名映射，无新增产品能力或页面变化。
