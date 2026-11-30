# DataHub Phase 1：点亮 `financial_docs` 业务工具与声明式路由抽离

<!-- architecture-review {"group":"datahub","structure":"unchanged","reason":"在既有 DataHub Broker 与 cls_telegraph Provider 内抽离声明式路由与等价源表，并补齐财联社电报标准字段字典与 doc_type/source 语义；Broker 拓扑、存储表、快照格式、依赖与调度均未改变。","diagrams":[]} -->
<!-- architecture-review {"group":"inbound-mcp-readonly","structure":"unchanged","reason":"在既有 Wind 七域业务目录（mcp_facade/domains.py 与 task_contracts.py）为 financial_docs 域注册首个业务工具 get_financial_news（映射既有 search_news -> cls 链路）；OAuth scope、Host 提交与冻结快照读回链不变，未新增服务、路由或执行器。","diagrams":[]} -->

宿主：macOS arm64 Mac mini；任务类型：Web 后端功能开发（DataHub 架构演进 Phase 1）；
本平台验收范围：本机 macOS 离线单测、代码规范、架构约束检查，以及 GitHub `check`、`Research Web Checks`（`mcp_datahub_only`）和 `Clean Web install (macos-15)`。Windows/Linux 产品验收为 `NOT_RUN`。

## 变更范围

1. **点亮 `financial_docs` 业务域**：注册 `get_financial_news`（`limit: 1..100`，默认 30，严格拒绝未支持的 `query`/`start_date` 等参数），经既有 `BusinessQuery(capability="search_news", source="auto")` 路由到 `cls` 财联社电报。Wind 七域已注册业务工具由 9 个增至 10 个，全 scoped MCP 目录由 18 个增至 19 个。
2. **补齐规范文档字段字典**：`cls_telegraph` 保留既有 `id`/`content`/`published_at`/`source_url` 字段以保持 100% 向后兼容，新增 `doc_type="news_flash"`、`source="cls"` 及显式 `result.fields` 字典。
3. **声明式路由基础**：将 `broker.py` 中散落的财务数据集过滤、原始日线等价源白名单及直连 capability 路由表抽离为顶部声明式常量（`FINANCIAL_DATASET_FILTERS`、`RAW_DAILY_BAR_EQUIVALENT_SOURCES`、`DIRECT_CAPABILITY_ROUTES`），保持全部错误码、HTTP 状态码与既有行为等价。
