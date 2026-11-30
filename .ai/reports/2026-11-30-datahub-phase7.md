# DataHub Phase 7 股票候选

<!-- architecture-review {"group":"datahub","structure":"unchanged","reason":"股票能力矩阵由现有 Broker、OpenBB 和 external_data 适配器读取，腾讯快照沿原来源目录、调度与冻结存储。","diagrams":[]} -->
<!-- architecture-review {"group":"inbound-mcp-readonly","structure":"unchanged","reason":"股票七域工具复用现有参数校验、权限、任务提交和结果读取。","diagrams":[]} -->
<!-- architecture-review {"group":"verification-workflow","structure":"unchanged","reason":"矩阵资源沿原 MCP/DataHub 检查路径，原 Mac Bootstrap 核对 wheel 安装后的文件字节。","diagrams":[]} -->

<!-- architecture-review {"group":"ui","structure":"unchanged","reason":"研发进展现有数据文件添加候选条目，页面继续通过原进度清单渲染。","diagrams":[]} -->

macOS Mac mini Web 功能开发。股票能力矩阵驱动沪深原始日线等价候选、美股日线路由、腾讯港美快照及财报来源映射。`statement` 保留原 `dataset` 兼容，其中沪深 `cash_flow` 指现金流比率，美股 `cash_flow` 指现金流量表。

| 查询 | 实际结果 |
| --- | --- |
| 腾讯 `get_stock_quote`，`00700.HK`、`AAPL.US`、`MSFT.US` | 契约翻译接入实际 DataHub，提供三行和冻结原件，`data_success=true`，快照 `c95485fd-cdd7-4abc-9ddd-034739e99c12`。原始时间写入 `source_timestamp`，样本覆盖港股 11 月 30 日和美股 11 月 27 日。时区、延迟与币种尚未认证。 |
| OpenBB `get_stock_kline`，`AAPL.US`，2026-11-20 至 2026-11-25 | 11 月 30 日 Nasdaq 实取超时，返回 `data_query_deadline`。11 月 27 日曾留四行样本，前次 Cboe 尝试返回 403。 |
| 港美复权和跨源财报 | 腾讯抽样未见可核验因子。OpenBB 与原厂商财报的金额尺度、币种、披露时点及会计科目等价仍待取证。历史 PIT 和正式回测资格未认证。 |

初版 WIP 用受管 `scripts/test_artifact_retention.py run` 执行 11 个回归用例，pytest 退出 0，报告 11 个测试和 4 个通过的子测试。JUnit 声明 15 个测试但仅包含 11 个 `testcase`，回收以 `junit_not_passed` 拒绝，后续批次出现 `task_root_active`。失败证据和活跃租约原样保留。候选已移除触发该差异的子测试封装。独立 `python -B -m unittest tests.research_web.test_mcp_task_contracts` 执行 47 项通过，用于核对参数兼容和工具发现。受管本机 pytest 整体仍为 `BLOCKED`。

实时样本覆盖契约翻译与 DataHub。离线认证网关回归 `test_business_overseas_quote_uses_configured_tool_and_frozen_status` 已加入现有 MCP/DataHub CI 收集，受本机 pytest 留存阻断尚未执行。认证 MCP 客户端实测、GitHub 三项候选 CI、常驻部署及 Windows／Linux 原生验收均为 `NOT_RUN`。
