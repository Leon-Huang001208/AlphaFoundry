# DataHub Phase 7 股票候选

<!-- architecture-review {"group":"datahub","structure":"unchanged","reason":"股票能力矩阵由现有 Broker、OpenBB 和 external_data 适配器读取，腾讯与新浪沿原来源目录、调度与冻结存储。","diagrams":[]} -->
<!-- architecture-review {"group":"inbound-mcp-readonly","structure":"unchanged","reason":"股票七域工具复用现有参数校验、权限、任务提交和结果读取。","diagrams":[]} -->
<!-- architecture-review {"group":"verification-workflow","structure":"unchanged","reason":"矩阵资源沿原 MCP/DataHub 检查路径，原 Mac Bootstrap 核对 wheel 安装后的文件字节。","diagrams":[]} -->

<!-- architecture-review {"group":"ui","structure":"unchanged","reason":"研发进展现有数据文件添加候选条目，页面继续通过原进度清单渲染。","diagrams":[]} -->

macOS Mac mini Web 功能开发。股票能力矩阵驱动沪深原始日线等价候选、腾讯港股日线及港美快照、新浪美股日线和财报来源映射。`statement` 保留原 `dataset` 兼容，其中沪深 `cash_flow` 指现金流比率，美股 `cash_flow` 指现金流量表。

| 查询 | 实际结果 |
| --- | --- |
| 腾讯 `get_stock_quote`，`00700.HK`、`AAPL.US`、`MSFT.US` | 契约翻译接入实际 DataHub，提供三行和冻结原件，`data_success=true`，快照 `c95485fd-cdd7-4abc-9ddd-034739e99c12`。原始时间写入 `source_timestamp`，样本覆盖港股 11 月 30 日和美股 11 月 27 日。时区、延迟与币种尚未认证。 |
| 独立 OpenBB `equity_daily`，`AAPL.US`，2026-11-20 至 2026-11-25 | 11 月 30 日 Nasdaq 实取超时，返回 `data_query_deadline`。11 月 27 日曾留四行样本，前次 Cboe 尝试返回 403。 |
| 腾讯 `00700.HK`，2025-05-15 至 05-19 | `none`、`qfq`、`hfq` 各 3 行。05-15 原价收盘 520、前复权 510.2。05-19 后复权收盘 2822.43。三种模式各保留供应商原件，未经腾讯因子独立重算。 |
| 新浪 `AAPL.US`，2020-08-28 至 08-31 | 拆股前后两行，原价 499.23 → 129.04，前复权 118.7875 → 123.02，成交量保留。前复权快照保存日线和因子原件。 |
| 新浪 `BRK.B.US`，2026-11-23 至 11-27 | 原价及前复权各 4 行，验证分类股符号和原因子变量绑定。 |
| 审计边界 | 美股后复权、港股因子来源及跨源财务科目/币种/币值尺度仍待取证。历史 PIT 与正式回测资格未认证。 |

初版 WIP 用受管 `scripts/test_artifact_retention.py run` 执行 11 个回归用例，pytest 退出 0，报告 11 个测试和 4 个通过的子测试。JUnit 声明 15 个测试但仅包含 11 个 `testcase`，回收以 `junit_not_passed` 拒绝，后续批次出现 `task_root_active`。失败证据和活跃租约原样保留。候选已移除触发该差异的子测试封装。独立 `python -B -m unittest tests.research_web.test_mcp_task_contracts` 执行 48 项通过，用于核对参数兼容和工具发现。受管本机 pytest 整体仍为 `BLOCKED`。

港美日线八组实时样本通过 `business_query`、实际 DataHub 查询及快照回读，摘要与 11 份原始响应均一致。另取 AAPL 1984-09-07 前复权收盘 -10.755267857，保留供应商结果。港美行情的离线认证网关回归随现有 MCP/DataHub CI 收集，受本机 pytest 留存阻断，尚未执行。认证 MCP 客户端实测、GitHub 三项候选 CI、常驻部署及 Windows／Linux 原生验收均为 `NOT_RUN`。
