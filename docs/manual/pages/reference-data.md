查来源状态时，看「来源状态字段」。比较两次结果或写研究结论时，先核对单位、币种、时点、实际范围和缺失。第一次选来源，可先按[确认当前账号能用哪些数据](../../../outputs/research-web-architecture/guide-data.html)打开实例目录。

## 数据源清单与七域工具

[数据源清单](../../../outputs/research-web-architecture/reference-data-sources.html)
是持续维护的选源入口，按行情数据和文本数据列出来源、覆盖、单位、访问条件和核验样例。
[七域工具对照表](https://github.com/Leon-Huang001208/ResearchWorkbench/blob/master/docs/research-web-business-tools.md#七域工具缺口)
列出当前工具、可复用的原生取数和缺口。
当前账号开放的工具请查 [MCP 工具](../../../outputs/research-web-architecture/reference-mcp.html)及实际工具发现。

## A 股研究数据在哪里取

七域工具是用户和 Agent 的取数入口。表中工具链接直达参数页，每次调用须传 `request_id`。

| 来源 | 七域工具 | 数据集与参数 |
| --- | --- | --- |
| 新浪全市场快照 | [`get_stock_market_snapshot`](../../../outputs/research-web-architecture/reference-mcp-get-stock-market-snapshot.html) | 传 `page` |
| 新浪日 K 线 | [`get_stock_kline`](../../../outputs/research-web-architecture/reference-mcp-get-stock-kline.html) | `view=sina_recent`，传 `asset`、`count` |
| 腾讯前复权日 K 线 | [`get_stock_kline`](../../../outputs/research-web-architecture/reference-mcp-get-stock-kline.html) | `view=tencent_qfq_recent`，传 `asset` |
| 东财 push2his 前复权日 K 线 | 尚未开放 | 连接中断，暂无工具绑定。 |
| 东财 push2delay / `eastmoney_market` | 已并入市场与指数工具 | 已通过 `providers_market.py` 并入 `market_snapshot`、`market_intraday`、`index_data`、`market_activity` 能力与对应七域工具；个股实时快照仍可用新浪 `get_stock_market_snapshot`。 |
| 东财 push2delay 单股快照 | 尚未开放 | 样本返回 HTTP 502，暂无工具绑定。当前可用新浪 `get_stock_quote(view=sina_source)`。 |
| 东财涨停池及连板 | [`get_stock_limit_up_pool`](../../../outputs/research-web-architecture/reference-mcp-get-stock-limit-up-pool.html) | 传交易日 `date` |
| 东财公告列表 | [`get_stock_disclosure`](../../../outputs/research-web-architecture/reference-mcp-get-stock-disclosure.html) | `list`，传 `asset` 与 `page` |
| 东财公告正文 | [`get_stock_disclosure`](../../../outputs/research-web-architecture/reference-mcp-get-stock-disclosure.html) | `body`，传列表中的 `art_code` 作为 `article_id` |
| 东财股东户数 | [`get_stock_equity_holders`](../../../outputs/research-web-architecture/reference-mcp-get-stock-equity-holders.html) | `dataset=count_history`，传 `asset`、`page` |
| 东财主要财务指标 | [`get_stock_financials`](../../../outputs/research-web-architecture/reference-mcp-get-stock-financials.html) | `dataset=financial_highlights`，传 `asset`、`page` |
| 东财龙虎榜 | [`get_stock_billboard`](../../../outputs/research-web-architecture/reference-mcp-get-stock-billboard.html) | 传 `asset`、`page` |
| 东财十大流通股东 | [`get_stock_equity_holders`](../../../outputs/research-web-architecture/reference-mcp-get-stock-equity-holders.html) | `dataset=historical_top10_free_float`，传 `asset`、`page` |
| 东财 F10 公司概况 | [`get_stock_company_profile`](../../../outputs/research-web-architecture/reference-mcp-get-stock-company-profile.html) | `dataset=profile`，传 `asset` |
| 东财 F10 经营分析 | [`get_stock_company_profile`](../../../outputs/research-web-architecture/reference-mcp-get-stock-company-profile.html) | `dataset=operations`，传 `asset` |
| 新浪实时行情 | [`get_stock_quote`](../../../outputs/research-web-architecture/reference-mcp-get-stock-quote.html) | `view=sina_source`，`assets` 中传一只股票 |
| 微信文章 | 尚未开放 | 样本超过现有正文读取上限。暂无七域正文工具，可读原链接或上传正文。 |
| 新浪行业分组 | [`get_industry_classification_snapshot`](../../../outputs/research-web-architecture/reference-mcp-get-industry-classification-snapshot.html) | 只传 `request_id`，返回新浪口径。 |

## 数据能力、来源与绑定

数据能力说明能查什么；来源描述由谁提供；绑定声明某个来源已实现哪些能力和数据集。账户可调用性还受配置、依赖和授权影响。

GET /api/research/data/catalog 是当前实例的目录入口。先按[确认当前账号能用哪些数据](../../../outputs/research-web-architecture/guide-data.html)读取，再解释以下元信息。

## 来源状态字段

| 字段 | 含义 |
| --- | --- |
| id / name | 来源标识与名称。 |
| markets | 声明覆盖的市场，不等于每个标的都已有结果。 |
| fee | free、account、possibly_metered 或 unknown；没有已确认信息时不推定免费。 |
| limitations | 当前来源的已知限制。 |
| readiness.code_exists | 来源代码是否存在。 |
| readiness.integration_completed | 适配接线是否完成。 |
| readiness.configured / dependency_ready | 当前配置与依赖是否就绪。 |
| readiness.allowed / callable | 当前账号是否允许、当前条件下是否具备调用条件。 |
| readiness.integration_state | ready、blocked_config、blocked_dependency、disabled 或 error。 |
| readiness.health | 最近健康检查状态；untested 不是成功证据。 |

## 数据集语义

ProviderBinding 的 capability_id、source_id、datasets、implemented 和 semantics 用于描述实现范围。
具体数据集的频率、调整方式、查询默认值及单位，优先使用该绑定的声明和本次 manifest。

| 必须核对的口径 | 阅读方式 |
| --- | --- |
| 类型与字段 | 使用对应数据集字段定义；额外字段不能只按名称猜含义。 |
| 单位与币种 | 检查 units、currency 及来源说明；未知保持未知，不自行把手/股、元/万元互换。 |
| 频率与日期范围 | 检查请求范围和 actual_range；日期覆盖不足不能标成全量完成。 |
| 复权与调整 | 只使用该来源已声明支持的组合；不混用前复权、后复权和不复权。 |
| 数据时点与获取时间 | 区分 as_of 与 retrieved_at；拿到文件的时间不等于经济事件发生时间。 |
| 时区与交易日历 | 以来源和数据集的明确声明为准；未声明时保持未确认，不默认 UTC，也不把自然日当作交易日。 |
| 历史修订与 PIT | 查限制、版本与历史可得性证据；当前值不能直接当作历史时点已知值。 |
| 缺失与空值 | 保留 missing、limitations 与空结果；null、0 和未覆盖不是同一种状态。 |

## 查询完成与数据成功

研究台查询的 completed 只表示执行流程结束。数据结果自身可能为 complete、partial 或其他状态。
经 MCP 查询时还要检查 data_success。冻结快照记录一次查询的真实结果，不自动修正缺口或授予回测资格。

## 声明式路由与跨源等价边界

DataHub 路由层（`app/research_web/datahub/broker.py`）通过声明式规则约束候选过滤与容灾边界，避免不同公共源因字段、单位或复权口径不一致导致静默错配：

| 声明式规则 | 作用与边界 |
| --- | --- |
| `FINANCIAL_DATASET_FILTERS` | 将 `income_statement`、`profitability`、`cash_flow` 精确限定到已实现对应 dataset 的绑定，防止在失败时回退到字段形状不同的摘要表。 |
| `RAW_DAILY_BAR_EQUIVALENT_SOURCES` | 仅对已核验股/元口径的沪深 A 股日频不复权 K 线源（`wind`、`akshare`、`baostock`、`ext_finance_mcp`）开放运行时 failover；复权与历史回测口径不静默切源。 |
| `DIRECT_CAPABILITY_ROUTES` | 集中声明每个来源支持按需直连的 capability 集合，未声明组合明确拒绝。 |

## 近期已接入的可选与外部来源边界

- **金融数据 MCP（`ext_finance_mcp`）**：除原始外部信封外，已提供 `market_bars / gangtise_raw_daily` 正式绑定（单只沪深 A 股、单次最多 367 自然日、日频不复权、拒绝 PIT/backtest）。
- **OpenBB 可选适配器（`openbb`）**：通过 `RWB_OPENBB_PYTHON` 指向独立解释器执行，默认未配置；当前在 `external_data` 下提供 `equity_daily`、`equity_income`、`equity_balance`、`equity_cash`、`equity_ratios` 五个美股封闭数据集（`provider` 限 `nasdaq`/`cboe`/`tmx`），币种、金额尺度与历史 PIT 保持未认证。
- **财联社电报（`cls`）与聚合情报源（`ext_golddata_intel`、`ext_wallstreetcn`、`ext_official_schedule`）**：`cls` 与 `ext_wallstreetcn` 为 `get_financial_news` 提供快讯标准字段字典（`id`、`content`、`published_at`、`source_url`、`doc_type="news_flash"`）；`ext_golddata_intel` 经 `providers_intel.py` 接入 `get_intel_feed`、`get_financial_news`、`search_announcements`；`ext_official_schedule` 经 `providers_event_sources.py` 接入 `get_economic_calendar`。前端与内部模块统一经 `POST /api/research/data/tools/{tool_name}/execute` 或 `/api/research/data/system/{scope_key}/*` 访问，不再使用已下线的 `/api/research/intel/*` 或旧 `/api/research/market/*` 取数接口。
- **腾讯全球指数（`global_indices`）**：经 `providers_global_indices.py` 并入 `index_data`（`get_index_quote` / `get_index_kline` 与 `DataHub.query_system`，固定九个境内外指数与近期日线，成交量单位保留未知）。
- **圣路易斯联储 FRED（`ext_fred`）**：已接入 `economic_data` 域 `get_economic_series`，提供 `us_dff`（`DFF`）、`us_dgs10`（`DGS10`）、`us_cpi`（`CPIAUCSL`）、`us_unrate`（`UNRATE`）四项美国官方宏观序列（单次最多 366 天，复用原件冻结快照，不声明历史 PIT）。
- **扩展七域工具与适配器状态（`company_profile`、`market_intraday`、`risk_metrics`、`bond_data`、`analytics_data`）**：`get_stock_basicinfo`、`get_stock_company_profile`、`get_fund_*` 与 `get_risk_metrics` 等 52 项七域工具已全部登记；其中 `bond_data`（4 项债券工具）及需商业凭据的 `get_financial_data` 在缺少 Wind/外部商业连接或本地组合持仓时按 fail-closed 返回显式缺失原因。

## WorkDisk 本地化行情仓（local_store）与优先读链路

`app/research_web/local_store/` 提供面向 Mac mini 外置 WorkDisk 的隔离式本地 SQLite 分区仓（默认路径 `/Volumes/WorkDisk/Data/RWB/market-data`，强制校验 APFS 与卷 UUID，与 `~/.research-workbench/research-web` 状态目录完全隔离），共注册 **4 大类 18 个规范数据集**（行情日线/1m/5m/复权因子/指数/ETF/快照/交易日历、财务基本面、宏观/EDB、资讯/公告/研报/KB）。

- **读链路与开关**：默认关闭；配置 `RWB_LOCAL_DATA_READ_ENABLED=1` 后，所有经由 `DataHub.query`（含 7 域 52 个 Wind MCP 业务工具与 `DataHub.query_system` 系统调用）的查询按 `_warehouse_read → LocalDataReader → Session Cache → Live` 优先命中本地仓，未命中或传 `refresh=true` 时无缝回源实时上游。
- **已衔接能力**：`market_bars`、`market_intraday`（股票/ETF 分钟线及 `[begin, end]` 窗口过滤）、`fund_data`（兼容 `510300.SH` 与 6 位代码 `510300`）、`trading_calendar`、`financials`、`market_activity`、`factor_macro`、`external_data`、`index_data`、`market_snapshot`、`search_assets`、`search_news`、`search_announcements`、`search_research`。
- **强门禁与口径**：每次本地命中均强制执行 `_authorize_query(..., storage_read=True)`、`source_configuration_digest` 凭据失效校验、复权枚举 `none | qfq | hfq | na`、`required_semantics="cn_stock_daily_cny_share_v1"`（拒绝未认证价格单位源）、`as_of` PIT 门禁（不以 `ingested_at` 冒充 `available_at`）及 `quality="strict"` 缺口与新鲜度校验。
- **管理入口**：HTTP 提供 `GET /api/research/data/local-store/status`、`GET /api/research/data/local-store/datasets/{dataset_id}/gaps`、`POST /api/research/data/local-store/sync`；CLI 提供 `rwb local-data {estimate,init,sync,import-cache,backfill,gaps,status,read}`。完整设计与容量建模见[本地数据存储设计](https://github.com/Leon-Huang001208/ResearchWorkbench/blob/master/docs/research-web-local-data-store.md)与[存储容量估算](https://github.com/Leon-Huang001208/ResearchWorkbench/blob/master/docs/research-web-storage-estimation.md)。

## 数据字段字典的范围

本页先定义当前目录与快照的阅读口径。各业务域字段表在 [API 参考](../../../outputs/research-web-architecture/reference-api.html) 中；未登记的响应结构明确缺失。
正在改造的数据接口和新来源只在确认其发布版本、字段尺度和验证样例后进入正式字典。

## 相关参考

- [DataHub API](../../../outputs/research-web-architecture/reference-api-datahub.html)
- [资产观察 API](../../../outputs/research-web-architecture/reference-api-assets.html)
- [MCP 取数与冻结读取的区别](../../../outputs/research-web-architecture/reference-mcp.html)
