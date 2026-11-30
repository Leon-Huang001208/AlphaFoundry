# DataHub Phase 4 & 5：岗底斯优先级上调、指数日线与官方宏观扩源

<!-- architecture-review {"group":"datahub","structure":"unchanged","reason":"仅将 catalog.py 中既有 ext_finance_mcp / market_bars / gangtise_raw_daily 的优先级由 10 调整为 3（位于 tinysoft/wind 之后、akshare/baostock 免费源之前）；Broker 拓扑、存储与依赖均未改变。","diagrams":[]} -->
<!-- architecture-review {"group":"inbound-mcp-readonly","structure":"unchanged","reason":"在既有 Wind 七域业务目录（domains.py / task_contracts.py / tools.py）新增 index_data 域工具 get_index_kline（复用 market_bars index 日线），扩展 get_economic_series 支持 us_sofr/us_tga/world_cpi（复用既有 ext_nyfed/ext_treasury/ext_worldbank），并为旧 raw 入口标注 DEPRECATED；OAuth scope 与 Host 拓扑不变。","diagrams":[]} -->

宿主：macOS arm64 Mac mini；任务类型：Web 后端功能开发（DataHub Phase 4 & 5）。
本平台验收范围：本机 macOS 离线单测、代码规范、架构约束检查，以及 GitHub `check`、`Research Web Checks`（`mcp_datahub_only`）和 `Clean Web install (macos-15)`。Windows/Linux 产品验收为 `NOT_RUN`。
