# DataHub Phase 2：`economic_data` 扩展接入美国官方 FRED 宏观序列

<!-- architecture-review {"group":"inbound-mcp-readonly","structure":"unchanged","reason":"仅在既有 Wind 七域业务工具 get_economic_series（mcp_facade/domains.py 与 task_contracts.py）扩展声明式宏观序列路由表，复用既有 public_data_query -> ext_fred 官方 CSV 入口与冻结快照链；OAuth scope、Host 拓扑、存储与依赖均未改变。","diagrams":[]} -->

宿主：macOS arm64 Mac mini；任务类型：Web 后端功能开发（DataHub 架构演进 Phase 2）；
本平台验收范围：本机 macOS 离线单测、代码规范、架构约束检查，以及 GitHub `check`、`Research Web Checks`（`mcp_datahub_only`）和 `Clean Web install (macos-15)`。Windows/Linux 产品验收为 `NOT_RUN`。

## 变更范围

- 在 `app/research_web/mcp_facade/task_contracts.py` 引入声明式宏观序列路由表 `CN_MACRO_SERIES` 与 `US_FRED_MACRO_SERIES`：
  - 中国宏观（4 项，沿既有 `factor_macro` → `akshare`）：`cn_cpi`、`cn_gdp`、`cn_pmi`、`cn_m2`
  - 美国官方 FRED 宏观（4 项，复用既有 `public_data_query("ext_fred", ...)`，最多 366 天）：`us_dff`（`DFF`）、`us_dgs10`（`DGS10`）、`us_cpi`（`CPIAUCSL`）、`us_unrate`（`UNRATE`）
- 补充契约单测与端到端离线测试，同步更新业务工具合同与相关模块边界说明。
