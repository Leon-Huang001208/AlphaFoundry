# DataHub 业务工具与供应商契约

源码实现，不代表常驻部署或 WeKnora 已刷新。业务工具使用原 OAuth scopes、账号 Host、
BusinessQuery、查询 id、status 分页、原件和冻结快照，不创建第二套取数任务。

资产观察的沪深个股概览与 `get_stock_quote` 使用同一 DataHub 请求构造，显式来源及刷新仍由资产观察请求控制。指数页使用 `get_index_quote` 和 `get_index_kline` 对应的能力和参数，结果保存为原有查询快照。

## 工具目录

七域是目录骨架，不是工具元组的附属字段。`mcp_facade/domains.py` 定义域的 id、中文名、
说明、状态和有序工具清单；`mcp_facade/task_contracts.py` 从该清单派生每个工具的所属域，
并在导入时校验“每个已注册工具恰好属于一个域、域内工具都存在、无重复归属”。
债券和通用 analytics 是保留域，不注册占位工具；公告、新闻与研究文档域（`financial_docs`）
提供财经电报快讯、沪深 A 股公告、关联资讯及内资研报列表。`economic_data` 提供宏观序列及本周跨市场财经日历。权威输入 schema 仍由
`mcp_facade/task_contracts.py` 的模型生成，拒绝额外参数。

| 域 | 中文 | 状态 | 工具 | 本批范围 |
| --- | --- | --- | --- | --- |
| stock_data | 股票数据 | available | get_stock_kline | 沪深 A 股截至昨日不复权日 K。腾讯港股 `.HK` 为不复权／前复权／后复权，新浪美股 `.US` 为不复权／前复权。 |
| stock_data | 股票数据 | available | get_stock_quote | 1–20 股；默认 price，源不支持字段时沿原准入拒绝 |
| stock_data | 股票数据 | available | get_stock_financials | A 股 `summary`/`income_statement`/`profitability`/`cash_flow`；美股 `.US` 经 OpenBB `income_statement`/`balance_sheet`/`cash_flow`/`ratios` |
| stock_data | 股票数据 | available | get_stock_equity_holders | 最新与历史股东户数、最新前十名股东、历史前十大流通股东 |
| stock_data | 股票数据 | available | get_stock_fund_flow | 个股资金流 |
| stock_data | 股票数据 | available | get_stock_margin_trading | 个股融资融券 |
| stock_data | 股票数据 | available | search_assets | query/market；asset_type仅stock，不接受尚无映射的limit |
| stock_data | 股票数据 | available | get_trading_calendar | 已发布的 CN 交易日历；为股票及后续金融域共用 |
| fund_data | 基金数据 | available | get_fund_detail | 净值、档案、分红、已披露持仓 |
| index_data | 指数与板块数据 | available | get_index_quote | 单个 index 最新报价；000/93开头.SH或399开头.SZ，不接受date或批量indexes |
| index_data | 指数与板块数据 | available | get_index_kline | 单个沪深指数不复权历史日 K 线（经 `akshare`），必填起止日期 |
| stock_data | 股票数据 | available | get_stock_market_snapshot | 分页获取沪深 A 股全市场行情快照 |
| stock_data | 股票数据 | available | get_stock_limit_up_pool | 获取指定交易日的涨停池 |
| stock_data | 股票数据 | available | get_stock_billboard | 获取个股龙虎榜 |
| stock_data | 股票数据 | available | get_stock_company_profile | 获取公司概况和经营要点 |
| index_data | 指数与板块数据 | available | get_industry_classification_snapshot | 获取行业分组列表快照 |
| bond_data | 债券数据 | reserved | — | 无已验收工具，不注册占位 |
| financial_docs | 公告、新闻与研究文档 | available | get_financial_news | 最近 1–100 条财联社电报快讯快照，附原链接、发布时间与标准文档字段字典；不支持关键词或日期过滤 |
| financial_docs | 公告、新闻与研究文档 | available | get_stock_disclosure | 获取个股公告列表和正文首页 |
| financial_docs | 公告、新闻与研究文档 | available | search_announcements | 岗底斯沪深 A 股公告，按发布时间和单个证券查询；保留公告日期、交易所与公告 ID |
| financial_docs | 公告、新闻与研究文档 | available | get_stock_news | Golddata 按沪深 A 股代码聚合的当前资讯快照，含来源给出的原文链接 |
| financial_docs | 公告、新闻与研究文档 | available | search_research_reports | 岗底斯沪深 A 股内资研报列表，含机构、发布时间及有则返回的摘要 |
| economic_data | 宏观与行业数据 | available | get_economic_series | 中国四个宏观序列（`cn_cpi`/`cn_gdp`/`cn_pmi`/`cn_m2`）、美国官方 FRED（`us_dff`/`us_dgs10`/`us_cpi`/`us_unrate`）、纽约联储 `us_sofr`、美国财政部 `us_tga` 及世界银行 `world_cpi`，起止日期必填，不提供 PIT |
| economic_data | 宏观与行业数据 | available | get_economic_calendar | Forex Factory 本周跨市场经济事件，保留时区、币种、影响级别、预期与前值 |
| analytics_data | 通用结构化取数 | reserved | — | 不开放自然语言通用取数兜底 |

目录有两个读取方式，均不代表调用供应商：`tools/list` 在业务工具条目的 `_meta.rwb.business`
标记所属域，并在结果级 `_meta.rwb.business_domains` 返回按七域分组的同名工具列表；
`rwb_datahub_catalog` 的原有来源、绑定和能力字段保持，新增 `business_domains` 分组。
每个分组条目包含工具名、内部 capability、说明和输入 schema。当前共 19 个业务工具，目录只投影当前令牌可见的工具。

提交返回原 `id`；用 `rwb_datahub_status(query_id=id)` 读取。查询的 `source=auto` 是请求策略，
实际来源看 `result.manifest.provider`，上游细分看 `provider_metadata.upstream_id`。
三项 scope 仍须有效：`rwb.read rwb.data.query rwb.data.configured`。
旧授权不可发现新业务工具；服务端也检查调用权限，不能仅靠目录隐藏。
启用 `rwb.data.configured` 时，服务端拒绝直接调用旧底层 raw 取数入口，`tools/list` 也不显示这些入口（`rwb_datahub_query`、`rwb_datahub_business_query`），配套提供 `status`/`cancel`/`catalog` 与只读档案读取工具，全 scoped 目录共 26 个工具。

## 七域工具缺口

以下对照 [Wind 本地 34 工具](../.agents/skills/wind-mcp-skill/references/tool-manifest.json) 与
RWB 源码当前 19 个业务工具。表内 Wind 名称用于对照职责。RWB 实际授权发现以
`tools/list` 为准。逐端点来源、原生查询参数、失败记录与字段口径见[数据源清单](DATA_SOURCES.md)。

| 域 | Wind 目标工具 | RWB 对应入口及缺口 |
| --- | --- | --- |
| 股票 | `search_stocks` | 缺条件选股。市场页已有股票池，新浪快照已可按页读取，`search_assets` 查证券身份。 |
| 股票 | `get_stock_price_indicators` | 部分由 `get_stock_quote` 覆盖，1–20 只、限定字段，以供应商覆盖为准。 |
| 股票 | `get_stock_kline` | 同名工具已注册。沪深仅不复权历史日线。新浪近端、腾讯前复权使用 `get_stock_kline(view=sina_recent/tencent_qfq_recent)`，东财前复权仍为参考来源。港美日线模式见[MCP 工具参考](manual/pages/reference-mcp.md)。 |
| 股票 | `get_stock_quote` | Wind 此处是分钟行情。RWB 同名工具提供快照，分钟行情已有资产观察专用入口，仍缺七域分钟工具。 |
| 股票 | `get_stock_basicinfo` | 身份走 `search_assets`，东财 F10 使用 `get_stock_company_profile(profile/operations)`。 |
| 股票 | `get_stock_fundamentals` | 部分由 `get_stock_financials` 覆盖。东财主要财务指标使用 `get_stock_financials(financial_highlights)`。 |
| 股票 | `get_stock_equity_holders` | `get_stock_equity_holders` 提供最新和历史户数、最新前十名股东与历史前十大流通股东。 |
| 股票 | `get_stock_events` | 公告可用 `search_announcements`。东财涨停池使用 `get_stock_limit_up_pool`。统一交易事件工具仍缺。 |
| 股票 | `get_stock_technicals` | `get_stock_margin_trading` 覆盖两融。东财个股龙虎榜使用 `get_stock_billboard`。技术指标工具仍缺。 |
| 股票 | `get_risk_metrics` | 缺独立风险指标工具。 |
| 基金 | `search_funds` | 缺七域基金检索，已有基金目录来源。 |
| 基金 | `get_fund_price_indicators`、`get_fund_kline`、`get_fund_quote` | `get_fund_detail(nav)` 提供基金净值历史。缺 ETF 专用行情指标、交易 OHLC 和分钟工具。 |
| 基金 | `get_fund_info`、`get_fund_financials`、`get_fund_holdings` | `get_fund_detail` 提供档案、净值、分红和已披露持仓。缺独立基金财务报表工具。 |
| 基金 | `get_fund_performance`、`get_fund_holders`、`get_fund_company_info` | 缺正式总回报、基金持有人、基金公司资料工具。 |
| 指数与板块 | `get_index_price_indicators`、`get_index_kline`、`get_index_quote` | RWB 有指数最新报价和沪深日 K。缺指数专用分钟工具与板块排行。市场页已有东财行业／概念排行，新浪行业分组使用 `get_industry_classification_snapshot`。 |
| 指数与板块 | `get_index_basicinfo`、`get_index_fundamentals`、`get_index_technicals` | 缺指数档案、指数基本面及技术指标七域工具。已有中证／国证原站成分和权重来源。 |
| 债券 | `get_bond_basicinfo`、`get_bond_issuer_info`、`get_bond_market_data`、`get_bond_financial_data` | 保留域，四项均缺。Wind MCP 供应商工具是否可调以账号权限为准，本次扫描未涉及债券源。 |
| 公告、新闻与研究文档 | `get_company_announcements`、`get_financial_news` | `search_announcements`、`get_financial_news` 已注册，另有 `get_stock_news`、`search_research_reports`。东财公告列表和正文首页使用 `get_stock_disclosure`。附件下载、公众号全文及通用关键词／历史新闻检索仍缺。 |
| 宏观与行业 | `get_economic_data` | `get_economic_series` 提供限定中美与全球序列，另有 `get_economic_calendar`。缺通用行业统计及任意宏观序列。当前 A 股行业或概念报价归指数与板块域。 |
| 通用结构化取数 | `get_financial_data` | 保留域，缺开放式结构化取数；条件选股归股票域。 |

A 股交易日历和证券身份检索是 RWB 公共扩展。外部来源目录对本轮纳入的接口标注
`business_domain`，来源按数据集归域，一个供应商可以覆盖多个域。
例如东财股东数据归股票，公告归文档，基金接口已有各自独立绑定。债券、宏观与行业统计、
通用结构化取数没有本轮新增来源。股票形态筛选和算分仍由研究技能消费有来源的快照。

### 股东户数历史

`get_stock_equity_holders` 接受 `dataset=count_history`，使用沪深规范代码，`page` 默认 1，
每页最多 20 行。每页使用自己的请求 ID。当前按报告期倒序，不接受日期窗口。
`END_DATE` 表示报告期，`HOLD_NOTICE_DATE` 表示披露日；
`HOLDER_NUM` 为户数，`HOLDER_NUM_RATIO` 为与上期相比的变化百分比。
用 `provider_metadata.next_page` 和 `provider_total` 继续分页。当页通过时返回 `snapshot`，
整段来源历史是否已取完由分页信息判断。无需 Wind 或天软凭据；上游响应及账号取数权限仍决定结果。

## Phase 6 文档与财经日历

公告和研报按北京时间发布时间过滤，窗口含首尾且最多 31 天。岗底斯返回单页，使用
`provider_total`、`pagination_complete` 和 `provider_metadata.next_offset` 判断是否取完。
下一页使用新的 `request_id`。`document_date` 保留公告日或研报日期，与 `published_at` 分开。
岗底斯列表未提供原件链接时 `url` 为 null，原文须凭公告或研报 ID 另取。

个股资讯为证券代码关联快照，可能包含只提及该股票的市场报道。财经日历按源时间戳的当地日期
过滤，`scheduled_at` 保留源偏移。超出所观察到的首末事件日期标记 `partial`，当周事件
覆盖以源为准。日历不提供公布实际值、历史日历或下周排期；数值序列与交易日历使用各自工具。
四类结果都经过 DataHub 留存源响应与快照。

## K 线与仓库规划

资产入口保留既有裸代码及 SH600519/SZ000001 厂商格式解析；MCP仍要求规范后缀代码。
北交所显式前缀/后缀请求不进入本次沪深共享合同，继续原原生历史路径。

资产观察的普通 history 区块在明确 stock/daily/none 且截止日早于上海今日时，
与 MCP get_stock_kline 共用 `datahub/contracts.py::stock_kline_query`。
该函数固定规范证券身份、历史日期与 CNY/股原始日线语义，再交原 DataHub.query，
Broker、仓库规划、Provider 和冻结结果保持同一执行路径；页面不调用 MCP HTTP。
页面指定的 source 和 refresh 由原受信资产 API 传入；MCP 不开放这些参数。
懒加载新增 raw 历史区块继承观察的来源，不把 auto 改成显式 tinysoft。

本次只接首条已覆盖合同：截至昨日的日频不复权区块。
复权、周/月线、非股票、含当日的原历史请求，以及 canonical 历史任务/分时仍用原路径。
新合同不会让单位尚未满足规范 raw 的来源自动通过；显式来源不支持时按原质量门失败。
本地测试使用合成数据、真实 DataHub/Broker/快照，未证明真实供应商或生产部署。

主图的 history-jobs 继续原任务/分段/缓存/复权及取消链；其中已固定
cn_stock_daily_cny_share_v1 的历史 raw 行情分段也共用 stock_kline_query，
保留任务冻结的来源与 refresh=True。天软原生/复权输入、交易日历/因子请求、
含当日的既有任务分段仍沿原合同，不被截至昨日的业务工具限制覆盖。

```json
{"request_id":"kline-example-1","asset":"600519.SH","start_date":"2026-11-10","end_date":"2026-11-13"}
```

工具补 `asset_type=stock/frequency=daily/adjustment=none`。规划按来源与配置摘要检查覆盖，
周五和周一连续缺失合成一段；中间有已覆盖交易日则拆开。Wind 缺口再按 60 自然日切段。
原 `_can_plan_wind_gaps` 的延后校验条件保留，未把布尔准入机械替换成 Plan。
实际补齐范围写入 manifest.provider_metadata.plan，有界保存最多 16 个范围及总段数；
不伪造当前实现未计算的事实/证明日数。

## Finance MCP 正式行情绑定

`ext_finance_mcp / market_bars / gangtise_raw_daily` 固定调用岗底斯“查询A股日K线”，
保持原外部 envelope 查询可用。新绑定位于既有候选之后，不改变旧来源优先级。
单次最多 367 自然日、单个沪深 A 股、日频不复权、拒绝 PIT/backtest。
源 total 与实际行数不符、错证券、重复/越界日期、非法数值、OHLC 矛盾均失败。
`securityCode/tradeDate/amount` 映射到 `asset/date/turnover`；不解释 adjustFactor。

2026-11-25：600519.SH、11 月 10–13 日四行，与 BaoStock 不复权原始日线对照；
OHLC、成交量一致，成交额差异不超过 1 元。对应股/元口径是有限跨源样本核验，
不是取得了厂商完整单位说明，更不证明长期稳定性、复权或历史可知时点。
元数据保留此限制。total=4 与返回 4 行一致，新的归一化入口另一次真实调用通过。
仓库作用域以来源配置区分；此 binding 的 upstream_id 固定 gangtise，不混入 DM/iFinD。

## 财务字段字典与不能归一化的部分

财务摘要、比率、利润表保留不同的数据形状；业务工具不声称它们都是完整三大报表。
manifest.fields 为实际字段字典；provider_metadata 保留 schema、原生报告期与可得性证据。

| dataset | 来源/字段 | 单位与限制 |
| --- | --- | --- |
| summary | 天软或 Wind：revenue/net_profit/eps/roe 等，以该源固定 schema 为准 | 源字段不可跨源猜等价；Wind schema 区分 CNY、CNY/股、percent |
| profitability | BaoStock：roeAvg/npMargin/gpMargin/netProfit/epsTTM/MBRevenue/totalShare/liqaShare | netProfit、MBRevenue 已有 CNY 字典与有限原件核对；其余原生字段单位保持 null，不猜倍数或百分数 |
| cash_flow | BaoStock：CAToAsset/NCAToAsset/tangibleAssetToAsset/ebitToInterest/CFOToOR/CFOToNP/CFOToGr | 全部为原生比率，scale 未验证；禁止当作元或完整现金流量表 |
| income_statement | AKShare 新浪披露：report_period/publication_date/publication_precision/data[]；明细含 item_title/item_value | 保留来源币种与原文，单位/累计口径未知不得换算；最多 8 期 |

profitability/cash_flow 必须传一个明确季度末列表（2017 年起）；income_statement 最多 8 期。
单季、累计、归母与非归母不可合并。原生比率和未核单位可以作为带限制的原始资料展示，
不能声称满足标准单位财务数值合同或用作正式历史回测。

源证据继续使用 `providers_baostock_reference.py`、`providers_baostock_cashflow.py`、
`providers_akshare.py:sina_income_metadata()` 的固定字典及证据身份；
本批未制造新的 ratio 单位结论或将 source schema 声明冒充本轮厂商实测。

## 跨层契约复核后的固定映射

- 对外宏观 `cn_cpi/cn_gdp/cn_pmi/cn_m2` 分别转换为原provider的 `cpi/gdp/pmi/m2`，
  start_date/end_date必填；原生主要列分别为NATIONAL_SAME/SUM_SAME/MAKE_INDEX/BASIC_CURRENCY_SAME，
  字段说明传入实际MCP schema，不假设输出统一成单一value列。
- 公共行情price在Wind请求中转换成close；公共turnover表示成交额，不能拿Wind原生turnover换手率替代。
  请求Wind不提供的量额/涨跌字段时先跳过该候选；多股快照跳过只支持单股的天软。
- holder_count固定Wind的股东户数；holder_data/holder_details固定天软的前十名股东合计/明细，
  不跨语义替代。资金流/两融必须日期窗口且起止相差少于60天，股东仅最新报告期，不带日期。
- 指数当前仅最新快照，日期字段不暴露；证券检索当前仅A股，不把股票结果当作基金或指数。
