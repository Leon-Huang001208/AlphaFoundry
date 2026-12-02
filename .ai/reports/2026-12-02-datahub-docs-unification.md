# 2026-12-02 DataHub 七域全量统一与 PyTorch 风格文档中心收口报告

## 变更范围

本轮任务完成 DataHub 七域全量工具目录（7 域 / 52 业务工具 + 7 公共 `rwb_*` 工具）、统一 `/api/research/data/tools*` 与 `/api/research/data/system/*` 接口、旧 `/api/research/intel/*` 与旧 `/api/research/market/*` 取数接口退役、前端 `app/research_web/ui/datahub-client.mjs` 统一迁移，以及 PyTorch 风格文档中心与仓库架构/文档治理门同步。

- 能力与数据源目录：`20` 项能力、`72` 个数据源（并入 `eastmoney_market`、`global_indices`、`ext_golddata_intel`、`ext_official_schedule`、`ext_wallstreetcn` 等）。
- 入站 MCP 合同：`rwb_datahub_query` 与 `rwb_datahub_business_query` 已移除；`rwb.read + rwb.data.query` 暴露 `6` 个工具，`rwb.data.configured` 暴露 `59` 个工具（`7` 个 `rwb_*` 公共工具 + `52` 个七域工具）；`docs/manual/pages/reference-mcp.md` 与 `app/research_web/mcp_facade/tools.py` 的 `rwb_*` 标识 1:1 对齐。
- 凭证与依赖边界：`bond_data`（4 个债券工具）及需商业 Wind/外部商业连接的 `get_financial_data` 保持 fail-closed 适配器语义，无凭据或本地持仓上下文时不伪造可用性或实盘返回。
- 文档中心升级：扩展 `MCP_DOMAIN_SPECS` / `MCP_SUBPAGES` 至全部 7 域 52 工具（59 个三级子页），补充纯 CSS PyTorch 域卡片与诚实能力/凭据状态徽章，从实时 `create_app().openapi()` 重新生成 `docs/manual/api-reference.json`（446 个操作、426 个业务参数说明、7 个成功响应 schema），并清理全部失效路由引用与断链。

## 架构复核标记（Structure Unchanged）

<!-- architecture-review {"group": "inbound-mcp-readonly", "structure": "unchanged", "reason": "移除旧 raw 工具并将七域目录扩展至 52 个业务工具与 7 个公共工具，未改变 OAuth 授权隔离、Store-only 上下文、沙箱与运行拓扑。", "diagrams": []} -->

<!-- architecture-review {"group": "ui", "structure": "unchanged", "reason": "前端通过新增 datahub-client.mjs 统一调用 /api/research/data/*，页面路由、同源会话鉴权、静态资源服务与 CSP 边界保持不变。", "diagrams": []} -->

<!-- architecture-review {"group": "research-api", "structure": "unchanged", "reason": "删除已退役的 intel_routes.py 与旧市场取数路由并在 DataHub 路由器下新增统一工具执行与系统只读入口，未新增进程、存储根或鉴权边界。", "diagrams": []} -->

<!-- architecture-review {"group": "datahub", "structure": "unchanged", "reason": "在既有 DataHub Broker/Provider/Snapshot 架构下扩展 providers_intel、providers_event_sources、providers_fund、providers_bond、providers_analytics 与统一工具端点，快照布局与隔离边界未变。", "diagrams": []} -->

<!-- architecture-review {"group": "automations", "structure": "unchanged", "reason": "日程与自动化执行仍复用既有 Host 调度器与版本锁定合同，仅同步底层公开事件/情报工具引用，调度架构未变。", "diagrams": []} -->

<!-- architecture-review {"group": "runtime", "structure": "unchanged", "reason": "市场路由仅保留 GET /api/research/market 作为只读采集器静默证人，采集状态监控与进程生命周期拓扑保持不变。", "diagrams": []} -->

<!-- architecture-review {"group": "capabilities", "structure": "unchanged", "reason": "能力目录与 MCP 工具清单同步更新至 20 项能力与 59 个 scoped 工具，技能/连接器/插件准入模型与权限门保持不变。", "diagrams": []} -->

<!-- architecture-review {"group": "workbench", "structure": "unchanged", "reason": "研究工作台仅迁移前端取数至统一 DataHub 客户端并同步文档，核心会话、快照冻结与交付协议保持不变。", "diagrams": []} -->

<!-- architecture-review {"group": "frameworks", "structure": "unchanged", "reason": "研究框架仅复用既有同源嵌入与数据快照引用，框架注册与运行时隔离结构未发生变化。", "diagrams": []} -->

<!-- architecture-review {"group": "verification-workflow", "structure": "unchanged", "reason": "同步更新 scripts/documentation_ci_scope.py 中 59 项 MCP 文档子页清单，未改变 CI 作业拓扑、约束门或测试隔离机制。", "diagrams": []} -->

<!-- architecture-review {"group": "discovery", "structure": "unchanged", "reason": "discovery 模块将上游读取从已删除的 intel_routes 改为 DataHub.query_system 与 providers_intel，原有冻结边界与手动研究约束不变。", "diagrams": []} -->

<!-- architecture-review {"group": "event-research", "structure": "unchanged", "reason": "事件与财经日历数据源统一收口至 providers_event_sources 与 ext_official_schedule，事件时间线、人工确认与评分资格架构保持不变。", "diagrams": []} -->

<!-- architecture-review {"group": "documentation", "structure": "unchanged", "reason": "文档中心与 OpenAPI 手册同步扩展至 7 域 52 工具与 446 个实时 API 操作并增加纯 CSS 卡片与徽章，未改变输出目录、CSP 或渲染架构。", "diagrams": []} -->
