# DataHub Phase 3：OpenBB 美股接入 `stock_data` 与旧 raw 取数入口收口

<!-- architecture-review {"group":"inbound-mcp-readonly","structure":"unchanged","reason":"在既有 Wind 七域业务工具 get_stock_kline / get_stock_financials 中支持显式 .US 美股路由至既有 openbb 适配器，并在 mcp_facade/server.py 的 tools/list 中对 rwb.data.configured 客户端隐藏旧 raw 取数入口 rwb_datahub_query 与 rwb_datahub_business_query；OAuth scope、Host 拓扑、存储与依赖均未改变。","diagrams":[]} -->

宿主：macOS arm64 Mac mini；任务类型：Web 后端功能开发（DataHub Phase 3：OpenBB 美股并入七域 + 旧取数入口收口）；
本平台验收范围：本机 macOS 离线单测、代码规范、架构约束检查，以及 GitHub `check`、`Research Web Checks`（`mcp_datahub_only`）和 `Clean Web install (macos-15)`。Windows/Linux 产品验收为 `NOT_RUN`。

## 变更范围

1. **OpenBB 美股接入 `stock_data`**：
   - `get_stock_kline` 支持显式 `.US` 后缀（如 `AAPL.US`），路由至既有 `openbb / equity_daily`（`provider="cboe"`）。
   - `get_stock_financials` 新增 `balance_sheet`、`ratios` 及可选 `period="annual"|"quarter"`，对 `.US` 美股分别映射至 `openbb` 的 `equity_income`、`equity_balance`、`equity_cash`、`equity_ratios`（`provider="nasdaq"`）；A 股路径 100% 保持原校验并显式拒绝未支持数据集。
2. **收口隐藏旧 raw 取数入口**：
   - 在 `app/research_web/mcp_facade/server.py` 定义 `LEGACY_RAW_QUERY_TOOLS = {"rwb_datahub_query", "rwb_datahub_business_query"}`，当 `rwb.data.configured` 生效时从 `tools/list` 隐藏这两个旧 raw 入口，确立 Wind 七域 10 个业务工具为唯一取数入口（全 scoped 列表由 19 收口为 17）。
   - 后续确认无旧客户端依赖后，在下一阶段彻底移除这两个旧工具的注册与后端实现。
