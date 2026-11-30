> **唯一取数入口与收口状态**：RWB 入站 MCP 以 **Wind 七域目录**（`rwb.business_directory.v1`）作为唯一对外取数门面；启用 `rwb.data.configured` 后，旧底层 raw 入口（`rwb_datahub_query`、`rwb_datahub_business_query`）不出现在 `tools/list` 中，该授权下按旧名称直接调用也会被拒绝。所有七域工具均返回异步查询 `id`，再经 `rwb_datahub_status(query_id=id)` 读取冻结快照。源码已注册与常驻已部署分开标注，具体可见工具以当前令牌的 `tools/list` 为准。

## `stock_data` · 股票数据

状态：`available` · 沪深 A 股提供日 K、快照、财务、个股活动、身份检索及交易日历。港股和美股提供日 K 与最新可得快照，美股三大报表及财务比率经 OpenBB 取数。

| 工具 | 一句话用途 |
| --- | --- |
| `get_stock_kline` | 获取单只沪深、港股或美股日 K 线 |
| `get_stock_quote` | 获取 1–20 只沪深或港美股票的最新可得行情快照 |
| `get_stock_financials` | 获取 A 股财务摘要/利润表/比率，或美股 `.US` 三大报表与比率 |
| `get_stock_market_sample` | 沪深快照分页、单股日线、实时快照和涨停池。 |
| `get_stock_research_data` | 东财主要财务、龙虎榜、流通股东、公司概况和经营要点。 |
| `get_stock_activity` | 获取单只沪深 A 股资金流、两融或股东数据 |
| `search_assets` | 按代码或中文名检索 CN A 股身份 |
| `get_trading_calendar` | 查询 CN 权威开闭市交易日历 |

### get_stock_kline

```python
get_stock_kline(
    request_id: str,
    asset: str,
    start_date: str,
    end_date: str,
    frequency: Literal["daily"] = "daily",
    adjustment: Literal["none", "qfq", "hfq"] = "none",
) -> dict
```

获取单只股票源已提供的历史日 K。沪深 A 股截至昨日，港股与美股按供应商最近响应为准。盘中行情请使用 `get_stock_quote`。

#### 输入参数（get_stock_kline）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识；同键同参复用原查询，改参拒绝。 |
| `asset` | `string` | 必填 | 沪深 6 位代码加 `.SH` 或 `.SZ`，港股 5 位代码加 `.HK`，美股 1–16 位大写 ticker 加 `.US` | 如 `000001.SZ`、`00700.HK`、`AAPL.US`、`BRK.B.US`。北交所使用其他入口。 |
| `start_date` | `string` | 必填 | ISO 日期 `YYYY-MM-DD` | 起始日期，须小于或等于截止日。 |
| `end_date` | `string` | 必填 | ISO 日期 `YYYY-MM-DD` | 截止日期。A 股严格早于上海当前自然日，港股单次起止日期含首尾最多 366 自然日。 |
| `frequency` | `string` | 可选，默认 `"daily"` | `"daily"` | 日线。 |
| `adjustment` | `string` | 可选，默认 `"none"` | 沪深 `none`，港股 `none`／`qfq`／`hfq`，美股 `none`／`qfq` | 分别为不复权、供应商前复权及供应商后复权。 |

#### 返回字段（get_stock_kline）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `asset` | `string` | 规范代码 | 带市场后缀的证券标识。 |
| `date` | `string` | `YYYY-MM-DD` | 交易日期。 |
| `open` / `high` / `low` / `close` | `number` | A 股 `CNY/股`，港美为供应商价格单位 | 港股以指定腾讯序列返回。美股前复权用新浪原价乘当日适用因子再加现金修正，远期历史样本可能含零或负值。 |
| `volume` | `number` | A 股 `股`，港美保留供应商量单位 | 新浪复权沿用原始成交量。 |
| `turnover` | `number` | A 股 `CNY（元）` | 港美日 K 不提供。 |
| `turnover_rate_pct` | `number \| null` | `%` | A 股未提供时为 `null`。 |
| `adjustment` | `string` | 供应商复权方式 | 沪深记录于行中，港美记录于快照 `provider_metadata`。 |

#### 调用示例（get_stock_kline）

```json
{
  "name": "get_stock_kline",
  "arguments": {
    "request_id": "kline-600519-001",
    "asset": "600519.SH",
    "start_date": "2026-11-10",
    "end_date": "2026-11-13"
  }
}
```

#### 底层已接入数据源（get_stock_kline）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 1（A 股） | `tinysoft` | `CJ_KEY` + `cjpy` | 沪深 A 股历史日 K | `date`, `open`, `high`, `low`, `close`, `volume`, `turnover`, `turnover_rate_pct` | 需有效天软账户；复权限既有封闭定义。 |
| 2（A 股） | `wind` | 本机已登录 Wind Excel + `xlwings` | 沪深 A 股历史日 K | `date`, `open`, `high`, `low`, `close`, `volume`, `turnover` | 单次最多 60 自然日；依赖本机 Excel 会话（未登录时自动跳过）。 |
| 3（A 股） | `ext_finance_mcp`（岗底斯） | 金融 MCP Bearer 令牌 | 沪深 A 股历史日 K | `date`, `open`, `high`, `low`, `close`, `volume`, `turnover`（`turnover_rate_pct` 为 `null`） | 单次最多 367 自然日；已上调至免费爬虫之前，复权与 PIT 未认证。 |
| 4（A 股） | `akshare` | 免费 + `akshare` SDK | 沪深 A 股历史日 K | `date`, `open`, `high`, `low`, `close`, `volume`, `turnover`, `turnover_rate_pct` | 底层经新浪/东财公开口，受上游限流影响。 |
| 5（A 股） | `baostock` | 免费 + `baostock` SDK | 沪深 A 股历史日 K | `date`, `open`, `high`, `low`, `close`, `volume`, `turnover`, `turnover_rate_pct` | 偶发连接超时（12s 预算）。 |
| 独立（港股） | `ext_tencent` | 公开端点 | 港股日线 `none`／`qfq`／`hfq` | OHLCV、交易日期 | 固定序列 `day`／`qfqday`／`hfqday`，保留来源原件。样本已核对，腾讯未提供复权因子或完整覆盖保证。 |
| 独立（美股） | `ext_sina` | 公开端点及 Web 锁中 AKShare 解码器 | 美股日线 `none`／`qfq` | OHLCV、交易日期 | 仅按请求日期截取上游静态包，最多返回 5,000 行，超限标记 `partial`。`qfq` 冻结原始行情和采集时因子，缺少适用因子即失败。 |

港美日线以当次来源快照交付，历史 PIT、持续覆盖及转售授权待核。原 `openbb/equity_daily` 仍是独立 DataHub 数据集，来源原生复权属性未认证。

---

### get_stock_quote

```python
get_stock_quote(
    request_id: str,
    assets: list[str],
    fields: list[Literal["price", "change_pct", "volume", "turnover", "pe_ttm", "pb", "total_shares"]] = ["price"],
) -> dict
```

获取 1–20 只股票的最新可得行情快照。沪深 A 股独立查询；港股与美股可在同一请求查询。港美仅开放 `price` 和 `change_pct`，并保留供应商的 `source_timestamp` 原文。

#### 输入参数（get_stock_quote）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识。 |
| `assets` | `list[string]` | 必填 | 长度 `1..20`，元素不重复 | 沪深如 `600519.SH`，港股为五位代码如 `00700.HK`，美股为 1–16 位字母数字且以字母开头，如 `AAPL.US`。 |
| `fields` | `list[string]` | 可选，默认 `["price"]` | 枚举子集：`price`, `change_pct`, `volume`, `turnover`, `pe_ttm`, `pb`, `total_shares` | 所需快照字段；`turnover` 明确指成交额，不与换手率混淆。 |

#### 返回字段（get_stock_quote）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `asset` | `string` | 规范代码 | 股票代码。 |
| `price` | `number` | 沪深 `CNY/股`；港美保留来源价格单位 | 最新价（Wind 侧映射自 `close`）。 |
| `change_pct` | `number \| null` | `%` | 涨跌幅。 |
| `volume` | `number \| null` | `股` | 成交量。 |
| `turnover` | `number \| null` | `CNY（元）` | 成交额。 |
| `pe_ttm` / `pb` | `number \| null` | 倍 | 市盈率 TTM、市净率。 |
| `total_shares` | `number \| null` | `股` | 沪深总股本。 |
| `source_timestamp` | `string` | 港美原始时间文本 | 与采集时间分开保存。时区、延迟和报价币种未核实。 |

#### 调用示例（get_stock_quote）

```json
{
  "name": "get_stock_quote",
  "arguments": {
    "request_id": "quote-001",
    "assets": ["600519.SH", "000001.SZ"],
    "fields": ["price", "change_pct", "turnover"]
  }
}
```

#### 底层已接入数据源（get_stock_quote）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 1 | `tinysoft` | `CJ_KEY` + `cjpy` | 单只沪深 A 股 | `price`, `change_pct`, `volume`, `turnover`, `pe_ttm`, `pb`, `total_shares` | **仅支持单股**；多股请求自动跳过天软。 |
| 2 | `wind` | 本机 Wind Excel | 1–20 只沪深 A 股 | `price`（映射 `close`）, `pe_ttm`, `pb`, `total_shares` | 不提供成交额 `turnover` 与部分量价字段；请求未提供字段时自动跳过。 |
| 3 | `akshare` | 免费 + `akshare` SDK | 1–20 只沪深 A 股 | `price`, `change_pct`, `volume`, `turnover` | 底层取最近一条日线报价，属日频而非逐笔实时。 |
| 独立（港美） | `ext_tencent` | 固定公开端点 | 港股 `.HK`、美股 `.US` | `price`, `change_pct`, `source_timestamp` | 最新可得，时区及延迟待核实，不提供历史 PIT。 |

---

### get_stock_financials

```python
get_stock_financials(
    request_id: str,
    asset: str,
    statement: str | None = None,
    dataset: str | None = None,
    periods: list[str] | int | None = None,
    period: Literal["annual", "quarter"] = "annual",
) -> dict
```

获取单只沪深 A 股或美股的财务摘要、报表或比率。`statement` 和兼容参数 `dataset` 至少传一个；同时提供时必须指向同一口径。

#### 输入参数（get_stock_financials）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识。 |
| `asset` | `string` | 必填 | 沪深 `.SH`/`.SZ` 或美股 `.US` | 股票代码。 |
| `statement` | `string` | 优先使用 | 沪深 `summary`/`income_statement`/`profitability`/`cash_flow_ratios`；美股 `income_statement`/`balance_sheet`/`cash_flow_statement`/`ratios` | 报表或指标口径。 |
| `dataset` | `string` | 兼容旧调用 | 旧 `cash_flow` 在沪深对应 `cash_flow_ratios`，在美股对应 `cash_flow_statement` | 其余旧值保持原义。 |
| `periods` | `list[str] \| int \| null` | 可选，默认 `None` | A 股 `profitability`/`cash_flow_ratios` 必填单元素季末 `["YYYY-MM-DD"]`（2017 起）；A 股 `income_statement` 限 `1..8` 期；美股限整数 `1..20`（默认 `4`） | 报告期或返回期数上限。 |
| `period` | `string` | 可选，默认 `"annual"` | `"annual"` 或 `"quarter"` | 美股 OpenBB 财报周期（年报/季报）；A 股忽略此参数。 |

#### 返回字段（get_stock_financials）

各报表的源字段由 `manifest.fields` 随响应声明，核心列见下表「底层已接入数据源」逐源明细。

#### 调用示例（get_stock_financials）

```json
{
  "name": "get_stock_financials",
  "arguments": {
    "request_id": "fin-aapl-001",
    "asset": "AAPL.US",
    "statement": "income_statement",
    "periods": 2,
    "period": "annual"
  }
}
```

#### 底层已接入数据源（get_stock_financials）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 1（A 股 `summary`） | `tinysoft` | `CJ_KEY` + `cjpy` | 沪深 A 股摘要 | `report_period`, `revenue`, `net_profit`, `eps`, `roe` 等固定摘要字段 | 仅摘要，非完整三大表；不可与 Wind 猜等价。 |
| 2（A 股 `summary`） | `wind` | 本机 Wind Excel | 沪深 A 股摘要 | `revenue`, `net_profit`, `eps`, `roe`（区分 CNY、CNY/股、percent） | 仅支持最新一期或显式单期。 |
| 专用（A 股 `income_statement`） | `akshare` | 免费 + `akshare` SDK | 新浪披露利润表 | `report_period`, `publication_date`, `publication_precision`, `data[].item_title`, `data[].item_value` | 最多 8 期；保留原文与币种，未知单位不换算。 |
| 专用（A 股 `profitability`） | `baostock` | 免费 + `baostock` SDK | 单季末盈利能力 | `roeAvg`, `npMargin`, `gpMargin`, `netProfit`, `epsTTM`, `MBRevenue`, `totalShare`, `liqaShare` | 必传单个季末日期（2017 起）；除 `netProfit`/`MBRevenue` 外其余单位保持 `null`。 |
| 专用（A 股 `cash_flow_ratios`） | `baostock` | 免费 + `baostock` SDK | 单季末现金流比率 | `CAToAsset`, `NCAToAsset`, `tangibleAssetToAsset`, `ebitToInterest`, `CFOToOR`, `CFOToNP`, `CFOToGr` | **仅为原生比率**，禁止当作元或完整现金流量表。 |
| 独立（美股 `.US`） | `openbb` | `RWB_OPENBB_PYTHON` | 美股四类基本面（`nasdaq`） | `equity_income`（`revenue`, `gross_profit`, `net_income` 等）、`equity_balance`（`total_assets`, `total_liabilities` 等）、`equity_cash`、`equity_ratios`（`current_ratio`, `net_profit_margin` 等） | 币种、金额尺度（美元/千元）与历史 PIT 均未认证；单次约 8–10s。 |

---

### get_stock_activity

```python
get_stock_activity(
    request_id: str,
    asset: str,
    dataset: Literal["fund_flow", "margin_trading", "holder_count", "holder_count_history", "holder_data", "holder_details"],
    start_date: str | None = None,
    end_date: str | None = None,
    page: int | None = None,
) -> dict
```

获取单只沪深 A 股的资金流、融资融券、股东户数或前十名股东数据。

#### 输入参数（get_stock_activity）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识。 |
| `asset` | `string` | 必填 | `^[0-9]{6}\.(SH\|SZ)$` | 沪深 A 股规范代码。 |
| `dataset` | `string` | 必填 | 限 `fund_flow`, `margin_trading`, `holder_count`, `holder_count_history`, `holder_data`, `holder_details` | `holder_count` 为最新户数，`holder_count_history` 为历史户数；`holder_data` 和 `holder_details` 分别为前十名股东合计和明细。 |
| `start_date` | `string \| null` | 条件必填 | ISO 日期 `YYYY-MM-DD` | `fund_flow`/`margin_trading` 必填；股东类禁止传。 |
| `end_date` | `string \| null` | 条件必填 | ISO 日期 `YYYY-MM-DD`，与 `start_date` 相差 `< 60` 天 | `fund_flow`/`margin_trading` 必填；股东类禁止传。 |
| `page` | `integer \| null` | 可选，历史户数默认 1 | 1–9999 | 仅用于 `holder_count_history`，单页最多 20 行。 |

#### 返回字段（get_stock_activity）

字段随 `dataset` 变化，均写入 `manifest.fields`，逐源字段明细见下表。

#### 调用示例（get_stock_activity）

```json
{
  "name": "get_stock_activity",
  "arguments": {
    "request_id": "act-holder-001",
    "asset": "600519.SH",
    "dataset": "holder_details"
  }
}
```

#### 底层已接入数据源（get_stock_activity）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 专用（`holder_data`/`holder_details`） | `tinysoft` | `CJ_KEY` + `cjpy` | 最新报告期前十股东 | `report_date`, `rank`, `holder_name`, `hold_shares`, `hold_ratio`（及合计比例） | 仅最新报告期前 10 名；不接受历史日期。 |
| 1（`margin_trading`） | `tinysoft` | `CJ_KEY` + `cjpy` | 沪深两融余额 | `date`, 融资余额/买入额、融券余额/卖出量等两融明细列 | 区间 `< 60` 自然日。 |
| 1（`fund_flow`） | `akshare` | 免费 + `akshare` SDK | 东财个股资金流 | `date`, 主力净流入及超大单/大单/中单/小单净流入额与占比（15 字段） | 偶发东财上游限流断连。 |
| 专用（`holder_count_history`） | `ext_eastmoney` | 公开 | 按报告期倒序的历史户数 | `END_DATE`、`HOLD_NOTICE_DATE`、`HOLDER_NUM`、`HOLDER_NUM_RATIO` | 每次一页，`provider_total` 是上游总数，`provider_metadata.next_page` 指示下一页。 |
| 专用（`holder_count`）/ 兜底 | `wind` | 本机 Wind Excel | 股东户数 / 资金流 / 两融 | 股东户数、资金流及两融指标 | 未探测 Wind 自动后移并执行前短路，避免触发 Excel 超时。 |

---

### get_stock_market_sample

按 `dataset` 查询一种沪深 A 股行情样本。结果保留来源字段，DataHub 单独冻结原始响应。
标准化不复权历史使用 `get_stock_kline`。

| dataset | 参数 | 来源与字段 |
| --- | --- | --- |
| `market_page` | `page` 默认 1，范围 1–9999 | 新浪股票快照，每页最多 100 条。市值 `nmc`、`mktcap` 单位万元。 |
| `daily_sample` | 必填 `asset`；`count` 默认 20，范围 1–999 | 新浪近端日线，成交量为股，复权口径未认证。 |
| `tencent_daily` | 必填 `asset` | 腾讯 `qfqday` 前复权日线。请求数量为 320，实际条数以源端响应为准。字段顺序为日期、开、收、高、低、量（手）。缺少 `qfqday` 时该查询失败。 |
| `sina_quote` | 必填 `asset` | 新浪单股实时快照，原生 GBK 文本。 |
| `limit_up` | 必填 `date`，格式 `YYYY-MM-DD` | 东财按交易日涨停池单页，最多 400 条，`p` 为元 ×1000，`lbc` 为连板数。 |

`asset` 使用 `002242.SZ` 或 `600519.SH` 格式。每次须传 `request_id`，只接受当前数据集对应的参数。

```json
{"name":"get_stock_market_sample","arguments":{"request_id":"cn-pool-001","dataset":"limit_up","date":"2026-11-30"}}
```

调用返回查询 ID。通过 `rwb_datahub_status` 读取状态、结果与原始来源。按交易日查询时核对源端总数和实际行数。

### get_stock_research_data

读取单只沪深 A 股的东财研究数据，返回原生字段，DataHub 单独冻结原始响应。

| dataset | 参数 | 返回字段及口径 |
| --- | --- | --- |
| `financial_highlights` | `asset`、可选 `page` | 主要财务指标，报告期 `REPORTDATE`、营收、归母净利和加权 ROE。 |
| `billboard` | `asset`、可选 `page` | 个股龙虎榜，交易日、上榜原因和净买入金额等。 |
| `free_float_holders` | `asset`、可选 `page` | 历史前十大流通股东，含报告期、排名、持股数量和比例，单页可能跨期。 |
| `profile` | `asset` | F10 公司概况，含 `ORG_PROFILE` 等字段。 |
| `operations` | `asset` | F10 经营要点，含 `KEYWORD`、`MAINPOINT` 和 `MAINPOINT_CONTENT`。东财归纳内容须与公司原始披露互证。 |

`request_id` 必填。分页数据默认第 1 页，单页最多 20 条，支持 1–9999 页。以
`provider_metadata.next_page` 和 `provider_total` 判断后续覆盖。

```json
{"name":"get_stock_research_data","arguments":{"request_id":"cn-ops-001","dataset":"operations","asset":"002292.SZ"}}
```

返回查询 ID，通过 `rwb_datahub_status` 读取。

### search_assets

```python
search_assets(
    request_id: str,
    query: str,
    asset_type: Literal["stock"] = "stock",
    market: Literal["CN"] = "CN",
) -> dict
```

按股票代码或中文名称检索沪深 A 股证券身份（仅身份匹配，非条件选股，不支持基金或指数）。

#### 输入参数（search_assets）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识。 |
| `query` | `string` | 必填 | 长度 `1..128` 非空字符串 | 股票代码片段或中文简称（如 `"600519"`、`"贵州茅台"`）。 |
| `asset_type` | `string` | 可选，默认 `"stock"` | 仅接受 `"stock"` | 当前仅开放股票身份检索。 |
| `market` | `string` | 可选，默认 `"CN"` | 仅接受 `"CN"` | 当前仅开放中国市场。 |

#### 返回字段（search_assets）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `asset_id` / `code` | `string` | 规范代码 | 如 `600519.SH` / `600519`。 |
| `name` | `string` | 文本 | 证券中文名称。 |
| `market` / `asset_type` | `string` | 枚举 | 市场与资产类型。 |

#### 调用示例（search_assets）

```json
{
  "name": "search_assets",
  "arguments": {
    "request_id": "search-moutai",
    "query": "贵州茅台"
  }
}
```

#### 底层已接入数据源（search_assets）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 1 | `tinysoft` | `CJ_KEY` + `cjpy` | 沪深北 A 股目录 | `asset_id`, `code`, `name`, `market`, `asset_type` | 中文名经单次有界因子表批量匹配。 |
| 2 | `akshare` | 免费 + `akshare` SDK | A 股目录 | `asset_id`, `code`, `name`, `market`, `asset_type` | 依赖公开列表接口可用性。 |
| 3 | `baostock` | 免费 + `baostock` SDK | 沪深 A 股目录 | `asset_id`, `code`, `name`, `market`, `asset_type` | 仅沪深股票。 |

---

### get_trading_calendar

```python
get_trading_calendar(
    request_id: str,
    start_date: str,
    end_date: str,
    market: Literal["CN"] = "CN",
) -> dict
```

查询 CN 权威已发布的开市与休市日期，展开输出区间内每日显式 `is_trading_day` 标记（未知日历不推算）。

#### 输入参数（get_trading_calendar）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识。 |
| `start_date` | `string` | 必填 | ISO 日期 `YYYY-MM-DD` | 起始日期，`start_date <= end_date`。 |
| `end_date` | `string` | 必填 | ISO 日期 `YYYY-MM-DD` | 截止日期。 |
| `market` | `string` | 可选，默认 `"CN"` | 仅接受 `"CN"` | 交易市场。 |

#### 返回字段（get_trading_calendar）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `date` | `string` | `YYYY-MM-DD` | 区间内每一个自然日。 |
| `is_trading_day` | `boolean` | `true \| false` | 当日是否开市交易。 |

#### 调用示例（get_trading_calendar）

```json
{
  "name": "get_trading_calendar",
  "arguments": {
    "request_id": "cal-202611",
    "start_date": "2026-11-01",
    "end_date": "2026-11-30"
  }
}
```

#### 底层已接入数据源（get_trading_calendar）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 1 | `tinysoft` | `CJ_KEY` + `cjpy` | CN 已发布交易日历 | `date`, `is_trading_day` | 仅覆盖交易所已公布年份。 |
| 2 | `akshare` | 免费 + `akshare` SDK | CN 交易日历 | `date`, `is_trading_day` | 依赖新浪公开日历表。 |
| 3 | `baostock` | 免费 + `baostock` SDK | CN 交易日历 | `date`, `is_trading_day` | 仅历史与当年已公布日历。 |

---

## `fund_data` · 基金数据

状态：`available` · 覆盖中国公募基金净值、基本档案、分红与已披露持仓。

| 工具 | 一句话用途 |
| --- | --- |
| `get_fund_detail` | 获取单只公募基金净值、档案、分红或已披露持仓 |

### get_fund_detail

```python
get_fund_detail(
    request_id: str,
    code: str,
    dataset: Literal["nav", "profile", "distributions", "holdings"],
    start_date: str | None = None,
    end_date: str | None = None,
    year: int | None = None,
    limit: int = 30,
) -> dict
```

查询单只中国公募基金的历史净值、基本资料、分红记录或定期报告披露持仓。

#### 输入参数（get_fund_detail）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识。 |
| `code` | `string` | 必填 | 正则 `^[0-9]{6}$` | 6 位纯数字基金代码（如 `"110022"`）。 |
| `dataset` | `string` | 必填 | `"nav"` / `"profile"` / `"distributions"` / `"holdings"` | 查询的基金子数据集。 |
| `start_date` | `string \| null` | 可选，默认 `None` | ISO 日期 `YYYY-MM-DD` | 仅 `nav` 生效；不传时按 `limit` 返回最近一页快照。 |
| `end_date` | `string \| null` | 可选，默认 `None` | ISO 日期 `YYYY-MM-DD` | 仅 `nav` 生效，`start_date <= end_date`。 |
| `year` | `integer \| null` | 可选，默认 `None` | `>= 1990` | `holdings`/`distributions` 年份筛选。 |
| `limit` | `integer` | 可选，默认 `30` | `1..100` | 未传 `start_date` 时返回最近条数上限。 |

#### 返回字段（get_fund_detail）

| 字段名（以 `nav` 为例） | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `date` | `string` | `YYYY-MM-DD` | 净值日期。 |
| `unit_nav` | `number` | `货币/份` | 单位净值（未复权）。 |
| `cumulative_nav` | `number \| null` | `货币/份` | 累计净值（非总回报指数）。 |
| `daily_change_pct` | `number \| null` | `%` | 日增长率。 |
| `distribution_text` | `string \| null` | 原文 | 分红配送原始文本。 |

#### 调用示例（get_fund_detail）

```json
{
  "name": "get_fund_detail",
  "arguments": {
    "request_id": "fund-110022-nav",
    "code": "110022",
    "dataset": "nav",
    "limit": 20
  }
}
```

#### 底层已接入数据源（get_fund_detail）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 1 | `eastmoney_fund` | 免费免配置 | 中国公募基金 | `nav`（单位/累计净值、日涨跌、分红文本）、`profile`（16 项档案字段）、`distributions`（分红登记/除息/发放日）、`holdings`（季度披露重仓股及占比） | 净值未复权、币种未独立认证；持仓按披露报告期返回。 |

---

## `index_data` · 指数与板块数据

状态：`available` · 覆盖沪深主要指数的最新可得快照与不复权历史日 K 线。

| 工具 | 一句话用途 |
| --- | --- |
| `get_industry_snapshot` | 新浪行业分组原生列表快照。 |
| `get_index_quote` | 获取单只沪深指数最新可得快照 |
| `get_index_kline` | 获取单只沪深指数不复权历史日 K 线 |

### get_industry_snapshot

接收必填的 `request_id`。返回新浪行业分组原生快照，包含解码后的 `text`
及原始响应。行业分类采用新浪口径。

```json
{"name":"get_industry_snapshot","arguments":{"request_id":"cn-industry-001"}}
```

返回查询 ID，通过 `rwb_datahub_status` 读取。

### get_index_quote

```python
get_index_quote(
    request_id: str,
    index: str,
) -> dict
```

获取单只沪深主要指数的最新可得行情快照（不接受历史日期或批量指数）。

#### 输入参数（get_index_quote）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识。 |
| `index` | `string` | 必填 | 正则 `^(?:000[0-9]{3}\.SH\|93[0-9]{4}\.SH\|399[0-9]{3}\.SZ)$` | 沪深指数代码，如 `000300.SH`、`932000.SH`、`399006.SZ`。 |

#### 返回字段（get_index_quote）

返回指数代码、名称、最新点位/收盘价、涨跌幅及时间字段，以 `manifest.fields` 声明为准。

#### 调用示例（get_index_quote）

```json
{
  "name": "get_index_quote",
  "arguments": {
    "request_id": "idx-hs300",
    "index": "000300.SH"
  }
}
```

#### 底层已接入数据源（get_index_quote）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 1 | `tinysoft` | `CJ_KEY` + `cjpy` | 沪深指数最新快照 | 指数代码、名称、最新点位、涨跌幅、成交量/额等快照字段 | 仅最新快照，不含历史 K 线。 |
| 2 | `wind` | 本机 Wind Excel | 沪深指数最新快照 | 指数最新点位与基础快照字段 | 依赖本机已登录 Excel 会话。 |

---

### get_index_kline

```python
get_index_kline(
    request_id: str,
    index: str,
    start_date: str,
    end_date: str,
    frequency: Literal["daily"] = "daily",
    adjustment: Literal["none"] = "none",
) -> dict
```

获取单只沪深指数的不复权历史日 K 线（最新实时点位请使用 `get_index_quote`）。

#### 输入参数（get_index_kline）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识。 |
| `index` | `string` | 必填 | 正则 `^(?:000[0-9]{3}\.SH\|93[0-9]{4}\.SH\|399[0-9]{3}\.SZ)$` | 沪深指数代码，如 `000300.SH`、`399006.SZ`。 |
| `start_date` | `string` | 必填 | ISO 日期 `YYYY-MM-DD` | 起始日期，`start_date <= end_date`。 |
| `end_date` | `string` | 必填 | ISO 日期 `YYYY-MM-DD` | 截止日期。 |
| `frequency` | `string` | 可选，默认 `"daily"` | 仅接受 `"daily"` | 周期固定为日频。 |
| `adjustment` | `string` | 可选，默认 `"none"` | 仅接受 `"none"` | 指数不复权。 |

#### 返回字段（get_index_kline）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `asset` | `string` | 规范代码 | 指数代码。 |
| `date` | `string` | `YYYY-MM-DD` | 交易日期。 |
| `open` / `high` / `low` / `close` | `number` | 指数点位 | 开、高、低、收点位。 |
| `volume` | `number \| null` | 源原值 | 成交量。 |

#### 调用示例（get_index_kline）

```json
{
  "name": "get_index_kline",
  "arguments": {
    "request_id": "idx-kline-hs300",
    "index": "000300.SH",
    "start_date": "2026-01-01",
    "end_date": "2026-01-31"
  }
}
```

#### 底层已接入数据源（get_index_kline）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 1 | `akshare` | 免费 + `akshare` SDK | 沪深指数不复权日线 | `date`, `open`, `high`, `low`, `close`, `volume` | 依赖新浪/东财公开指数历史接口，受上游限流影响。 |

---

## `financial_docs` · 公告、新闻与研究文档

状态：`available` · 提供财经电报快讯及沪深 A 股公告、资讯和内资研报。

| 工具 | 一句话用途 |
| --- | --- |
| `get_financial_news` | 获取最近 1–100 条财经电报快讯快照 |
| `get_stock_disclosure` | 东财公告列表和正文首页。 |
| `search_announcements` | 按证券和日期查询岗底斯 A 股公告 |
| `get_stock_news` | 按证券查询 Golddata 当前关联资讯 |
| `search_research_reports` | 按证券和日期查询岗底斯内资研报 |

### get_financial_news

```python
get_financial_news(
    request_id: str,
    limit: int = 30,
) -> dict
```

获取最近 1–100 条财经电报快讯快照，附原始详情链接、发布时间与标准文档字段字典。

#### 输入参数（get_financial_news）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识。 |
| `limit` | `integer` | 可选，默认 `30` | 整数 `1..100` | 返回最近电报条数；不支持关键词或日期参数。 |

#### 返回字段（get_financial_news）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | `provider_document_id` | 上游电报唯一编号。 |
| `content` | `string` | `plain_text` | 去除 HTML 标签后的快讯正文。 |
| `published_at` | `string` | `iso8601_utc` | UTC 发布时间。 |
| `source_url` | `string` | `url` | 原始电报详情页链接。 |
| `doc_type` | `string` | `canonical_document_type` | 固定为 `"news_flash"`。 |
| `source` | `string` | `provider_id` | 固定为 `"cls"`。 |

#### 调用示例（get_financial_news）

```json
{
  "name": "get_financial_news",
  "arguments": {
    "request_id": "news-cls-001",
    "limit": 10
  }
}
```

#### 底层已接入数据源（get_financial_news）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 1 | `cls`（财联社电报） | 免费免配置 | 最近 1–100 条实时电报 | `id`, `content`, `published_at`, `source_url`, `doc_type`, `source` | 不支持关键词/日期过滤；非完整历史，不具备回测 PIT 资格。 |

### get_stock_disclosure

按 `dataset` 读取东财公告列表或正文首页，每次须传 `request_id`。

| dataset | 参数 | 返回及限制 |
| --- | --- | --- |
| `list` | 必填 `asset`，可选 `page` 默认为 1，范围 1–9999 | 每页最多 20 条，含公告编号 `art_code`、标题与日期。 |
| `body` | 必填 `article_id`，取自列表 | 正文首页 `notice_content` 为 HTML。附件保留来源引用。 |

```json
{"name":"get_stock_disclosure","arguments":{"request_id":"cn-disclosure-001","dataset":"body","article_id":"AN202611251832034504"}}
```

用 `rwb_datahub_status` 按查询 ID 读取。按日期区间检索公告仍使用 `search_announcements`，
其数据源为岗底斯。

### search_announcements

```python
search_announcements(
    request_id: str,
    asset: str,
    start_date: str,
    end_date: str,
    offset: int = 0,
    limit: int = 10,
) -> dict
```

查询岗底斯沪深 A 股公告列表，按北京时间发布时间和证券筛选。

#### 输入参数（search_announcements）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | string | 必填 | `^[A-Za-z0-9_.:-]{1,64}$` | 客户端幂等请求标识。 |
| `asset` | string | 必填 | `^(6[0-9]{5}\.SH\|(00\|30)[0-9]{4}\.SZ)$` | 沪深 A 股代码，如 `600519.SH`。 |
| `start_date` | string | 必填 | `YYYY-MM-DD`；早于或等于截止日。 | 起始日期，格式为 `YYYY-MM-DD`。 |
| `end_date` | string | 必填 | `YYYY-MM-DD`；含首尾最多 31 天。 | 截止日期，区间最多 31 个自然日。 |
| `offset` | integer | 默认 0 | 整数，`>= 0`。 | 单页起始位置，非负整数。 |
| `limit` | integer | 默认 10 | 整数，`1..50`。 | 每次最多返回 50 条。 |

#### 返回字段（search_announcements）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `id` | string | — | 上游文档标识。 |
| `asset` | string | — | 沪深 A 股代码。 |
| `title` | string | — | 文档标题。 |
| `published_at` | string | 来源时间戳 | 发布时间，按北京时间筛选。 |
| `publication_timezone` | string | IANA 时区 | 固定为 `Asia/Shanghai`。 |
| `publisher` | string 或 null | — | 上游发布方。 |
| `url` | string 或 null | — | 上游给出的原件链接。 |
| `summary` | string 或 null | — | 上游提供的摘要。 |
| `document_date` | string | `YYYY-MM-DD` | 公告日期。 |
| `provider_total` | integer | 条 | 上游匹配总量，位于快照清单。 |
| `pagination_complete` | boolean | — | 当前取数是否覆盖上游列表，位于快照清单。 |
| `provider_metadata.next_offset` | integer 或 null | 条 | 下一页偏移。翻页时使用新请求 ID。 |

#### 调用示例（search_announcements）

```json
{
  "name": "search_announcements",
  "arguments": {
    "request_id": "search_announcements-001",
    "asset": "600519.SH",
    "start_date": "2026-11-01",
    "end_date": "2026-11-30",
    "limit": 3
  }
}
```

用查询返回的 ID 通过 `rwb_datahub_status` 读取冻结快照。调用需 `rwb.data.configured` 授权。

#### 底层已接入数据源（search_announcements）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 1 | `ext_finance_mcp`（岗底斯） | 金融 MCP 凭据 | 沪深 A 股公告 | `id`, `asset`, `title`, `document_date`, `published_at`, `publication_timezone`, `publisher`, `summary`, `url` | 账号权限影响覆盖；列表可能缺少摘要或原件链接；无历史时点保证。 |

### get_stock_news

```python
get_stock_news(
    request_id: str,
    asset: str,
    limit: int = 10,
) -> dict
```

查询 Golddata 按证券代码关联的当前资讯快照。

#### 输入参数（get_stock_news）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | string | 必填 | `^[A-Za-z0-9_.:-]{1,64}$` | 客户端幂等请求标识。 |
| `asset` | string | 必填 | `^(6[0-9]{5}\.SH\|(00\|30)[0-9]{4}\.SZ)$` | 沪深 A 股代码，如 `600519.SH`。 |
| `limit` | integer | 默认 10 | 整数，`1..50`。 | 每次最多返回 50 条。 |

#### 返回字段（get_stock_news）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `asset` | string | — | 沪深 A 股代码。 |
| `title` | string | — | 资讯标题。 |
| `published_at` | string 或 null | 来源时间戳 | 上游原始发布时间。 |
| `publisher` | string 或 null | — | 上游媒体。 |
| `summary` | string 或 null | — | 上游提供的摘要或正文。 |
| `url` | string 或 null | — | 上游来源链接。 |

#### 调用示例（get_stock_news）

```json
{
  "name": "get_stock_news",
  "arguments": {
    "request_id": "get_stock_news-001",
    "asset": "600519.SH",
    "limit": 10
  }
}
```

用查询返回的 ID 通过 `rwb_datahub_status` 读取冻结快照。调用需 `rwb.data.configured` 授权。

#### 底层已接入数据源（get_stock_news）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 1 | `ext_golddata`（Golddata） | 无 | 沪深 A 股关联资讯快照 | `asset`, `title`, `published_at`, `publisher`, `summary`, `url` | 公开 HTTP 快照，可能包括仅提及该证券的市场报道；无历史时点保证。 |

### search_research_reports

```python
search_research_reports(
    request_id: str,
    asset: str,
    start_date: str,
    end_date: str,
    offset: int = 0,
    limit: int = 10,
) -> dict
```

查询岗底斯沪深 A 股内资机构研报列表，按北京时间发布时间和证券筛选。

#### 输入参数（search_research_reports）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | string | 必填 | `^[A-Za-z0-9_.:-]{1,64}$` | 客户端幂等请求标识。 |
| `asset` | string | 必填 | `^(6[0-9]{5}\.SH\|(00\|30)[0-9]{4}\.SZ)$` | 沪深 A 股代码，如 `600519.SH`。 |
| `start_date` | string | 必填 | `YYYY-MM-DD`；早于或等于截止日。 | 起始日期，格式为 `YYYY-MM-DD`。 |
| `end_date` | string | 必填 | `YYYY-MM-DD`；含首尾最多 31 天。 | 截止日期，区间最多 31 个自然日。 |
| `offset` | integer | 默认 0 | 整数，`>= 0`。 | 单页起始位置，非负整数。 |
| `limit` | integer | 默认 10 | 整数，`1..50`。 | 每次最多返回 50 条。 |

#### 返回字段（search_research_reports）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `id` | string | — | 上游文档标识。 |
| `asset` | string | — | 沪深 A 股代码。 |
| `title` | string | — | 文档标题。 |
| `published_at` | string | 来源时间戳 | 发布时间，按北京时间筛选。 |
| `publication_timezone` | string | IANA 时区 | 固定为 `Asia/Shanghai`。 |
| `publisher` | string 或 null | — | 上游发布方。 |
| `url` | string 或 null | — | 上游给出的原件链接。 |
| `document_date` | string | `YYYY-MM-DD` | 报告日期。 |
| `summary` | string 或 null | — | 上游提供的研报摘要。 |
| `provider_total` | integer | 条 | 上游匹配总量，位于快照清单。 |
| `pagination_complete` | boolean | — | 当前取数是否覆盖上游列表，位于快照清单。 |
| `provider_metadata.next_offset` | integer 或 null | 条 | 下一页偏移。翻页时使用新请求 ID。 |

#### 调用示例（search_research_reports）

```json
{
  "name": "search_research_reports",
  "arguments": {
    "request_id": "search_research_reports-001",
    "asset": "600519.SH",
    "start_date": "2026-11-01",
    "end_date": "2026-11-30",
    "limit": 3
  }
}
```

用查询返回的 ID 通过 `rwb_datahub_status` 读取冻结快照。调用需 `rwb.data.configured` 授权。

#### 底层已接入数据源（search_research_reports）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 1 | `ext_finance_mcp`（岗底斯） | 金融 MCP 凭据 | 沪深 A 股内资研报 | `id`, `asset`, `title`, `document_date`, `published_at`, `publication_timezone`, `publisher`, `summary`, `url` | 账号权限影响覆盖；列表可能缺少摘要或原件链接；无历史时点保证。 |

---

## `economic_data` · 宏观与行业数据

状态：`available` · 覆盖中国核心宏观指标、美国官方宏观序列、世界银行 CPI 和本周跨市场财经排期。

| 工具 | 一句话用途 |
| --- | --- |
| `get_economic_series` | 获取中国 CPI/GDP/PMI/M2 或美国 FRED 官方宏观序列 |
| `get_economic_calendar` | 查询 Forex Factory 本周跨市场财经事件 |

### get_economic_series

```python
get_economic_series(
    request_id: str,
    series: Literal[
        "cn_cpi", "cn_gdp", "cn_pmi", "cn_m2",
        "us_dff", "us_dgs10", "us_cpi", "us_unrate",
        "us_sofr", "us_tga", "world_cpi",
    ],
    start_date: str,
    end_date: str,
) -> dict
```

按统一序列标识获取中国、美国（FRED / 纽约联储 / 财政部）或世界银行官方宏观时间序列；返回原生观测列及字段字典，不声明历史修订 PIT。

#### 输入参数（get_economic_series）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识。 |
| `series` | `string` | 必填 | 11 项枚举：`cn_cpi`/`cn_gdp`/`cn_pmi`/`cn_m2`、`us_dff`/`us_dgs10`/`us_cpi`/`us_unrate`、`us_sofr`、`us_tga`、`world_cpi` | 目标宏观指标标识。 |
| `start_date` | `string` | 必填 | ISO 日期 `YYYY-MM-DD` | 起始日期，`start_date <= end_date`。 |
| `end_date` | `string` | 必填 | ISO 日期 `YYYY-MM-DD` | 截止日期；`us_*` 序列单次区间最多 366 自然日。 |

#### 返回字段（get_economic_series）

| 序列 | 日期列 | 数值列（原生） | 说明 |
| --- | --- | --- | --- |
| `cn_cpi` / `cn_gdp` / `cn_pmi` / `cn_m2` | 报告期列 | `NATIONAL_SAME` / `SUM_SAME` / `MAKE_INDEX` / `BASIC_CURRENCY_SAME` | 中国宏观核心指标及原表附列。 |
| `us_dff` / `us_dgs10` / `us_cpi` / `us_unrate` | `observation_date` | `DFF` / `DGS10` / `CPIAUCSL` / `UNRATE` | 美国官方 FRED 观测值（原 CSV 字符串保留）。 |
| `us_sofr` | `effectiveDate` | `percentRate`, `volumeInBillions` 等 | 纽约联储 SOFR 参考利率及复合均值/指数。 |
| `us_tga` | `record_date` | `open_today_bal`, `close_today_bal`（百万美元） | 美国财政部日度经营现金余额（含 TGA）。 |
| `world_cpi` | `date`（年份） | `value`（`percent_per_year`） | 世界银行全球年度 CPI 通胀率（`WLD` / `FP.CPI.TOTL.ZG`）。 |

#### 调用示例（get_economic_series）

```json
{
  "name": "get_economic_series",
  "arguments": {
    "request_id": "macro-us-sofr",
    "series": "us_sofr",
    "start_date": "2024-03-01",
    "end_date": "2024-03-10"
  }
}
```

#### 底层已接入数据源（get_economic_series）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 专用（`cn_*`） | `akshare` | 免费 + `akshare` SDK | 中国 CPI/GDP/PMI/M2 | `NATIONAL_SAME`、`SUM_SAME`、`MAKE_INDEX`、`BASIC_CURRENCY_SAME` 及原表列 | 列名未归一为统一 `value` 列；不提供历史修订 PIT。 |
| 专用（`us_dff`/`dgs10`/`cpi`/`unrate`） | `ext_fred` | 免费免 Key（FRED Graph CSV） | 美国联邦基金利率、10 年美债、CPI、失业率 | `observation_date` + 对应序列 ID 列 | 单次最多 366 自然日；未认证 vintage/PIT。 |
| 专用（`us_sofr`） | `ext_nyfed` | 免费免 Key（官方 API） | 纽约联储 SOFR / SOFRAI | `effectiveDate`, `type`, `percentRate`, `volumeInBillions` 等 | 单次最多 366 自然日；利率与无量纲指数分开记录。 |
| 专用（`us_tga`） | `ext_treasury` | 免费免 Key（财政部 API） | Daily Treasury Statement 经营现金余额 | `record_date`, `account_type`, `open_today_bal`, `close_today_bal`（百万美元） | 单次最多 366 自然日；单页上限 100 行。 |
| 专用（`world_cpi`） | `ext_worldbank` | 免费免 Key（世行 API） | 全球年度 CPI 通胀率 | `date`（年）, `value`（%）, `country`, `indicator` | 固定经济体 `WLD`、指标 `FP.CPI.TOTL.ZG`。 |

---

### get_economic_calendar

```python
get_economic_calendar(
    request_id: str,
    start_date: str,
    end_date: str,
) -> dict
```

查询 Forex Factory 本周跨市场财经排期，按供应商时间戳的当地日期筛选。

#### 输入参数（get_economic_calendar）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | string | 必填 | `^[A-Za-z0-9_.:-]{1,64}$` | 客户端幂等请求标识。 |
| `start_date` | string | 必填 | `YYYY-MM-DD`；早于或等于截止日。 | 起始日期，格式为 `YYYY-MM-DD`。 |
| `end_date` | string | 必填 | `YYYY-MM-DD`；含首尾最多 31 天。 | 截止日期，区间最多 31 个自然日。 |

#### 返回字段（get_economic_calendar）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `date` | string | `YYYY-MM-DD` | 上游当地日期。 |
| `scheduled_at` | string | ISO 8601，原始时区偏移 | 带上游时区偏移的排期时间。 |
| `title` | string | — | 事件标题。 |
| `currency` | string | — | 币种或跨市场标记。 |
| `impact` | string 或 null | — | 影响级别。 |
| `forecast` | string 或 null | 上游原始字符串 | 预期值。 |
| `previous` | string 或 null | 上游原始字符串 | 前值。 |

#### 调用示例（get_economic_calendar）

```json
{
  "name": "get_economic_calendar",
  "arguments": {
    "request_id": "get_economic_calendar-001",
    "start_date": "2026-11-29",
    "end_date": "2026-12-04"
  }
}
```

用查询返回的 ID 通过 `rwb_datahub_status` 读取冻结快照。调用需 `rwb.data.configured` 授权。

#### 底层已接入数据源（get_economic_calendar）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 1 | `ext_forexfactory`（Forex Factory） | 无 | 本周跨市场经济事件 | `date`, `scheduled_at`, `title`, `currency`, `impact`, `forecast`, `previous` | 本周排期；暂无历史周或实际公布值。超出源内首末事件日期标记 partial。 |

---

## `bond_data` 与 `analytics_data`（保留域）

- **`bond_data`（债券数据，`reserved`）**：尚未验收可交付工具，不注册占位工具。
- **`analytics_data`（通用结构化取数，`reserved`）**：明确不开放自然语言通用取数兜底。

---

## 后续工具与数据源接入规划（Roadmap）

以下为 DataHub 面向 Wind 七域统一底座的分阶段演进计划（**仅作路线图，未实现项不宣称可用**）：

| 阶段 | 所属域 / 底座 | 规划目标与新增工具 / 数据源 | 核心交付物 |
| --- | --- | --- | --- |
| **Phase 4（已完成源码）** | 路由优先级与旧代码退场 | 1. 已上调 `ext_finance_mcp`（岗底斯）在 `market_bars` 中的优先级至 `3`（排在免费爬虫之前）；<br>2. 已对隐藏的旧 `rwb_datahub_query` / `rwb_datahub_business_query` 标注 `DEPRECATED`，待外部零调用后彻底删除代码。 | `catalog.py` 优先级调整、旧入口退场准备。 |
| **Phase 5（已完成源码）** | `index_data` & `economic_data` | 1. `index_data` 已新增 `get_index_kline`（复用 `akshare` 指数日线）；<br>2. `economic_data` 已接入 `us_sofr`（`ext_nyfed`）、`us_tga`（`ext_treasury`）、`world_cpi`（`ext_worldbank`）；下一步统一窄表 `value` 列并补接 `bea_archive`。 | 指数日 K 工具、三大官方宏观源接入。 |
| **Phase 6（已完成源码）** | `financial_docs`、`economic_data` | 岗底斯公告与研报、Golddata 个股资讯和 Forex Factory 跨市场日历。 | 公告与研报列表、资讯快照及本周财经排期。 |
| **Phase 7（候选验证）** | `stock_data` 与声明式能力矩阵 | 1. 沪深原始日线等价候选、腾讯港股日线和港美快照、新浪美股日线均按市场、复权及字段路由。<br>2. 财务支持 `statement`，兼容 `dataset`，按市场区分现金流报表与比率。<br>3. 已实取 AAPL 拆股与港股三个日线序列。美股后复权、港股因子验证、跨源会计科目等价和历史 PIT 待取证。 | 固定股票来源、可复核港美样本、显式财务口径。 |
| **Phase 8（长期）** | `bond_data` & 本地数据湖 | 1. 接入债券档案与收益率曲线工具（`get_bond_detail` / `get_yield_curve`）；<br>2. 在 DataHub 下层引入 `DuckDB + Parquet`（MIT）承接高频历史缓存、离线兜底与“付费源 vs 公开源”自动化对拍。 | 债券域点亮、本地列式缓存与跨源一致性审计。 |

---

## 异步任务控制与目录（配套工具）

七域业务工具均返回异步查询 `id`，经以下 3 个配套工具读取结果、取消任务或查看当前账号已配置来源（需 `rwb.read` + `rwb.data.query` + `rwb.data.configured`）：

| 工具 | 输入概要 | 效果 |
| --- | --- | --- |
| `rwb_datahub_status` | `query_id`、`offset=0`、`limit=100` | 读取状态与冻结快照；`completed` 后仍须核对 `data_success`、单位与缺失。 |
| `rwb_datahub_cancel` | `query_id` | 取消待完成查询，保留已完成数据。 |
| `rwb_datahub_catalog` | 无参数 | 列出当前账号可调用来源、绑定与 `business_domains` 分组；不取源。 |

同一个 `request_id` 仅用于相同输入；超时先查 `rwb_datahub_status`，不盲目重复提交。旧底层 raw 入口 `rwb_datahub_query` 与 `rwb_datahub_business_query` 在 `rwb.data.configured` 下不可发现或直接调用。

## 只读冻结档案共享工具（`rwb.read` 场景）

以下 4 个工具**不触发任何联网取数**，仅用于最低权限（`rwb.read`）下将 RWB 中已批准分享的冻结快照与研究原文提供给外部客户端。完整设计背景见[DataHub 工具与技能层设计](../../../outputs/research-web-architecture/design-weknora-datahub.html#41-工具面)。

| 工具 | 输入 | 返回与效果 |
| --- | --- | --- |
| `rwb_capabilities_list` | 无参数 | 返回 tools、scope、execution、contexts 与批准能力元数据。 |
| `rwb_datasets_list` | `context_id` | 返回该上下文下获准数据集的 `object_id` 列表。 |
| `rwb_dataset_read` | `context_id`、`dataset_id`、`offset=0`、`limit=100`、`view="rows"` | 读取已冻结行或 manifest（`limit` 最多 500），读取前校验原件 SHA-256。 |
| `rwb_source_read` | `context_id`、`file_id`（可选）、`offset=0`、`limit=12000` | 不给 `file_id` 列批准原文；给定时读取已冻结文本。 |

### rwb_dataset_read

```python
rwb_dataset_read(
    context_id: str,
    dataset_id: str,
    offset: int = 0,
    limit: int = 100,
    view: Literal["rows", "manifest"] = "rows",
) -> dict
```

读取一个已获准数据集的冻结行或 manifest；返回 `items`、`offset`、`limit`、`total`、`partial`（只要 `offset > 0` 即可能为 `true`，不等同于 `has_more`）、`manifest`、`manifest_sha256`、`rows_sha256`、`fragment_sha256`、`fragment_encoding`（`utf8_json_compact`）。原件损坏或变更时返回 `frozen_rows_changed` / `frozen_rows_invalid`，不降级。

```json
{
  "name": "rwb_dataset_read",
  "arguments": {
    "context_id": "<context_id>",
    "dataset_id": "<object_id>",
    "offset": 0,
    "limit": 10,
    "view": "rows"
  }
}
```

## 相关指南

- [完成一次获准只读调用](../../../outputs/research-web-architecture/guide-mcp.html)
- [查询结果与字段语义](../../../outputs/research-web-architecture/reference-data.html)
- [Registry 和安装 API](../../../outputs/research-web-architecture/reference-api-mcp.html)
