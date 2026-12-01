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

初版 WIP 的 pytest 退出 0，报告 11 个用例与 4 个通过的子测试。JUnit 声明 15 个结果，含 11 个 `testcase`，旧版回收工具以 `junit_not_passed` 拒绝，后续批次遇到 `task_root_active`。修复后的工具使用原批结果正式回收该租约，回执为 `retired`、`passed`、`exactCheckout=false`。独立 `python -B -m unittest tests.research_web.test_mcp_task_contracts` 执行 48 项通过。

在干净候选 `daecf7f4ccd6d03c5072c267591a93edcd9183ba` 上，受管 `run` 完成两组股票定点回归，共 22 项通过；11 个路由、协议和网关模块分 20 批执行，380 项通过、1 项跳过，所有成功批次均已回收。第一次股票路由批次引用旧测试名，pytest 退出 4，已保留失败回执并用新批次重跑。另有 365 项 Node 检查、文档治理、Python 索引及完整差异的 Project Constraints 通过。这些结果绑定上述候选 SHA。

港美日线八组实时样本通过 `business_query`、实际 DataHub 查询及快照回读，摘要与 11 份原始响应均一致。另取 AAPL 1984-09-07 前复权收盘 -10.755267857，保留供应商结果。港美行情认证网关的离线回归已执行。认证 MCP 客户端实测、GitHub 三项候选 CI、常驻部署、Windows／Linux 原生验收和 Docker 条件验收仍为 `NOT_RUN`。

复核修正将腾讯港股与新浪美股的已校验请求区间写入快照 `requested_range`，继续从实际返回行计算 `actual_range`，保留来源覆盖未报告的限制。Mac Bootstrap 增补新浪模块触发路径，并用离线合成 KLC_K2 日线检查安装包里的解码子进程。受管 WIP 批次 `wip-overseas-range` 验证港美股快照和腾讯原件，共 3 项通过并回收。本机用 Hatchling 构建 wheel，四份文件与源码逐字节相符，解包后用隔离 Python 执行同一新浪冒烟并核对日期、OHLC 和成交量。上述本机 wheel 检查使用现有测试环境，干净安装、DSH 和远端 Bootstrap 证据仍待核实。
