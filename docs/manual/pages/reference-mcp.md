> **唯一取数入口与收口状态**：RWB 入站 MCP 以 **Wind 七域目录**（`rwb.business_directory.v1`）作为唯一对外取数门面；启用 `rwb.data.configured` 后，旧底层 raw 入口（`rwb_datahub_query`、`rwb_datahub_business_query`）不出现在 `tools/list` 中，该授权下按旧名称直接调用也会被拒绝。所有七域工具均返回异步查询 `id`，再经 `rwb_datahub_status(query_id=id)` 读取冻结快照。源码已注册与常驻已部署分开标注，具体可见工具以当前令牌的 `tools/list` 为准。

## `stock_data` · 股票数据

状态：`available` · 覆盖沪深 A 股（日 K、快照、财务、个股活动、身份检索、交易日历）及经 OpenBB 接入的美股（`.US` 日 K 与三大报表/财务比率）。

| 工具 | 一句话用途 |
| --- | --- |
| `get_stock_kline` | 获取单只沪深 A 股（截至昨日不复权）或美股（`.US`）日 K 线 |
| `get_stock_quote` | 获取 1–20 只沪深 A 股最新可得行情快照 |
| `get_stock_financials` | 获取 A 股财务摘要/利润表/比率，或美股 `.US` 三大报表与比率 |
| `get_stock_market_snapshot` | 新浪沪深 A 股全市场行情快照分页。 |
| `get_stock_limit_up_pool` | 东财指定交易日的涨停池。 |
| `get_stock_billboard` | 东财个股龙虎榜。 |
| `get_stock_company_profile` | 东财 F10 公司概况和经营要点。 |
| `get_stock_equity_holders` | 股东户数、最新前十大股东、历史前十大流通股东。 |
| `get_stock_fund_flow` | 个股资金流。 |
| `get_stock_margin_trading` | 个股融资融券。 |
| `search_assets` | 按代码或中文名检索 CN A 股身份 |
| `get_trading_calendar` | 查询 CN 权威开闭市交易日历 |

### get_stock_kline

```python
get_stock_kline(
    request_id: str,
    asset: str,
    start_date: str | None = None,
    end_date: str | None = None,
    frequency: Literal["daily"] = "daily",
    adjustment: Literal["none"] | None = None,
    view: Literal["history", "sina_recent", "tencent_qfq_recent"] = "history",
    count: int | None = None,
) -> dict
```

获取单只沪深 A 股截至昨日的不复权日 K 线，或美股（显式 `.US` 后缀）历史日 K 线。当日实时/盘中行情请改用 `get_stock_quote`。

`view=history` 是默认日期窗口，要求 `start_date`、`end_date`，并继续使用下述历史口径。
若要读取字段未经归一的来源样本，可明确选择另一个 `view`，与日期窗口、`adjustment` 互斥：

| view | 输入 | 返回 |
| --- | --- | --- |
| `sina_recent` | 沪深 `asset`，`count` 默认 20，范围 1–999 | 新浪近端日线，成交量为股，复权口径未认证。 |
| `tencent_qfq_recent` | 沪深 `asset`，源端固定申请 320 条 | 腾讯 `qfqday` 前复权日线；顺序为日期、开、收、高、低、量（手），实际条数以源端响应为准。缺少 `qfqday` 时失败。 |

#### 输入参数（get_stock_kline）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识；同键同参复用原查询，改参拒绝。 |
| `asset` | `string` | 必填 | 沪深 `^[0-9]{6}\.(SH\|SZ)$` 或美股 `^[A-Z][A-Z0-9.\-]{0,15}\.US$` | 证券代码，如 `600519.SH`、`000001.SZ`、`AAPL.US`、`BRK.B.US`；北交所暂不走本共享合同。 |
| `start_date` | `string` | `history` 必填 | ISO 日期 `YYYY-MM-DD` | 起始日期，必须满足 `start_date <= end_date`。 |
| `end_date` | `string` | `history` 必填 | ISO 日期 `YYYY-MM-DD` | 截止日期；A 股须严格早于上海当前自然日（截至昨日）。 |
| `frequency` | `string` | 可选，默认 `"daily"` | 仅接受 `"daily"` | K 线周期；周/月/分钟 K 暂未开放。 |
| `adjustment` | `string` | 可选，默认 `"none"` | 仅接受 `"none"` | 仅 `history` 接受。未验证跨源复权锚点前拒绝 `qfq`/`hfq`。 |
| `view` | `string` | 默认 `history` | `history`、`sina_recent`、`tencent_qfq_recent` | 两个近端视图走 `external_data`。 |
| `count` | `integer` | `sina_recent` 默认 20 | 1–999 | 仅用于新浪近端样本。 |

#### 返回字段（get_stock_kline）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `asset` | `string` | 规范代码 | 沪深 A 股规范代码（美股返回原 OpenBB ticker）。 |
| `date` | `string` | `YYYY-MM-DD` | 交易日期。 |
| `open` / `high` / `low` / `close` | `number` | A 股：`CNY/股`；美股：原值 | 开盘价、最高价、最低价、收盘价（不复权）。 |
| `volume` | `number` | A 股：`股`；美股：原值 | 成交量。 |
| `turnover` | `number` | A 股：`CNY（元）` | 成交额（美股 OpenBB 日线无此列）。 |
| `turnover_rate_pct` | `number \| null` | `%` | 换手率；源未提供时为 `null`。 |
| `adjustment` | `string` | `"none"` | 显式标注不复权。 |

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
| 独立（美股） | `openbb` | `RWB_OPENBB_PYTHON` 独立 venv | 美股 `.US` 历史日 K（`cboe`） | `date`, `open`, `high`, `low`, `close`, `volume`（及源原生列） | 独立子进程执行（约 8–10s）；币种与 PIT 未认证。 |
| 专用 | `ext_sina` | 公开接口 | `sina_recent` | `day`, `open`, `high`, `low`, `close`, `volume` | 复权口径未认证，成交量为股。 |
| 专用 | `ext_tencent` | 公开接口 | `tencent_qfq_recent` | `qfqday` 中的日期、开、收、高、低、量 | 量为手，固定申请 320 条。 |

---

### get_stock_quote

```python
get_stock_quote(
    request_id: str,
    assets: list[str],
    fields: list[Literal["price", "change_pct", "volume", "turnover", "pe_ttm", "pb", "total_shares"]] | None = None,
    view: Literal["snapshot", "sina_source"] = "snapshot",
) -> dict
```

获取 1–20 只沪深 A 股最新可得行情快照；未请求字段不强行拉取，源缺失所选字段时自动跳过该源或拒绝。

`view=snapshot` 为默认，使用下述标准字段。`view=sina_source` 要求 `assets` 恰好包含一只沪深股票，禁止传 `fields`。状态查询返回原生新浪报价 `text` 及原始响应，源文本使用 GBK 系编码。

#### 输入参数（get_stock_quote）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识。 |
| `assets` | `list[string]` | 必填 | 长度 `1..20`，元素不重复，格式 `^[0-9]{6}\.(SH\|SZ)$` | 待查沪深 A 股代码列表。 |
| `fields` | `list[string]` | 可选，默认 `["price"]` | 枚举子集：`price`, `change_pct`, `volume`, `turnover`, `pe_ttm`, `pb`, `total_shares` | 仅 `snapshot` 接受，`turnover` 指成交额。 |
| `view` | `string` | 默认 `snapshot` | `snapshot`、`sina_source` | 新浪原文视图走 `external_data`，仅单股。 |

#### 返回字段（get_stock_quote）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `asset` | `string` | 规范代码 | 股票代码。 |
| `price` | `number` | `CNY/股` | 最新价（Wind 侧映射自 `close`）。 |
| `change_pct` | `number \| null` | `%` | 涨跌幅。 |
| `volume` | `number \| null` | `股` | 成交量。 |
| `turnover` | `number \| null` | `CNY（元）` | 成交额。 |
| `pe_ttm` / `pb` | `number \| null` | 倍 | 市盈率 TTM、市净率。 |
| `total_shares` | `number \| null` | `股` | 总股本。 |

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
| 专用 | `ext_sina` | 公开接口 | `sina_source` | `text` | 单股原生报价文本。 |

---

### get_stock_financials

```python
get_stock_financials(
    request_id: str,
    asset: str,
    dataset: Literal["summary", "income_statement", "balance_sheet", "profitability", "cash_flow", "ratios", "financial_highlights"],
    periods: list[str] | int | None = None,
    period: Literal["annual", "quarter"] | None = None,
    page: int | None = None,
) -> dict
```

获取单只沪深 A 股或美股（`.US`）的财务摘要、三大报表或财务比率。不同 `dataset` 保留各自真实字段形状，不将比率冒充完整报表。

A 股 `dataset=financial_highlights` 使用东财主要财务指标原生字段，包含 `REPORTDATE`、营收、归母净利和加权 ROE。只接受沪深 `asset` 和 `page`（默认 1，范围 1–9999，每页最多 20 条）。通过 `provider_metadata.next_page` 与 `provider_total` 判断后续覆盖。报表分支继续使用下表的期间参数，主要财务指标分支禁止传 `period`、`periods`。

#### 输入参数（get_stock_financials）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识。 |
| `asset` | `string` | 必填 | 沪深 `.SH`/`.SZ` 或美股 `.US` | 股票代码。 |
| `dataset` | `string` | 必填 | A 股限 `summary`/`income_statement`/`profitability`/`cash_flow`/`financial_highlights`；美股 `.US` 限 `income_statement`/`balance_sheet`/`cash_flow`/`ratios` | 财务数据集类别；跨市场传不支持项显式拒绝。 |
| `periods` | `list[str] \| int \| null` | 可选，默认 `None` | A 股 `profitability`/`cash_flow` 必填单元素季末 `["YYYY-MM-DD"]`（2017 起）；A 股 `income_statement` 限 `1..8` 期；美股限整数 `1..20`（默认 `4`） | 报告期或返回期数上限。 |
| `period` | `string` | 可选，默认 `"annual"` | `"annual"` 或 `"quarter"` | 美股 OpenBB 财报周期（年报/季报）；A 股的其他财务分支忽略此参数。 |
| `page` | `integer` | `financial_highlights` 默认 1 | 1–9999 | 仅供东财主要财务指标分页。 |

#### 返回字段（get_stock_financials）

各 `dataset` 真实返回列由 `manifest.fields` 随响应声明，核心列见下表「底层已接入数据源」逐源明细。

#### 调用示例（get_stock_financials）

```json
{
  "name": "get_stock_financials",
  "arguments": {
    "request_id": "fin-aapl-001",
    "asset": "AAPL.US",
    "dataset": "income_statement",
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
| 专用（A 股 `cash_flow`） | `baostock` | 免费 + `baostock` SDK | 单季末现金流比率 | `CAToAsset`, `NCAToAsset`, `tangibleAssetToAsset`, `ebitToInterest`, `CFOToOR`, `CFOToNP`, `CFOToGr` | **仅为原生比率**，禁止当作元或完整现金流量表。 |
| 独立（美股 `.US`） | `openbb` | `RWB_OPENBB_PYTHON` | 美股四类基本面（`nasdaq`） | `equity_income`（`revenue`, `gross_profit`, `net_income` 等）、`equity_balance`（`total_assets`, `total_liabilities` 等）、`equity_cash`、`equity_ratios`（`current_ratio`, `net_profit_margin` 等） | 币种、金额尺度（美元/千元）与历史 PIT 均未认证；单次约 8–10s。 |
| 专用 | `ext_eastmoney` | 公开接口 | `financial_highlights` | `REPORTDATE`、营收、归母净利、加权 ROE 等原生列 | 单页最多 20 行；历史 PIT 未认证。 |

---

### get_stock_market_snapshot

```python
get_stock_market_snapshot(
    request_id: str,
    page: int = 1,
) -> dict
```

必填 `request_id`，可传 `page`（默认 1，范围 1–9999）。返回新浪沪深 A 股全市场快照原生字段，每页最多 100 条；`nmc` 和 `mktcap` 为万元。用 `rwb_datahub_status` 读取该页快照和原件。

#### 输入参数（get_stock_market_snapshot）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求 ID。 |
| `page` | `integer` | 默认 1 | 1–9999 | 供应商页码；换页使用新的 `request_id`。 |

#### 返回字段（get_stock_market_snapshot）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | 查询 ID | 用 `rwb_datahub_status` 分页读取冻结数据、字段及来源。 |
| `nmc` | 源原值 | 万元 | 流通市值。 |
| `mktcap` | 源原值 | 万元 | 总市值。 |

#### 调用示例（get_stock_market_snapshot）

```json
{"name":"get_stock_market_snapshot","arguments":{"request_id":"market-001","page":1}}
```

#### 底层已接入数据源（get_stock_market_snapshot）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 固定 | `ext_sina` | 公开接口 | 沪深 A 股市场列表 | `symbol`, `name`, `trade`, `nmc`, `mktcap` 等 | 单页最多 100 行，使用源端观测时间。 |

### get_stock_limit_up_pool

```python
get_stock_limit_up_pool(
    request_id: str,
    date: str,
) -> dict
```

必填 `request_id` 和交易日 `date`（`YYYY-MM-DD`）。返回东财涨停池单页最多 400 条，`p` 单位为元 ×1000，`lbc` 为连板数。通过 `rwb_datahub_status` 对照返回行数与上游总数。

#### 输入参数（get_stock_limit_up_pool）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求 ID。 |
| `date` | `string` | 必填 | `YYYY-MM-DD` | 要查询的交易日。 |

#### 返回字段（get_stock_limit_up_pool）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | 查询 ID | 用 `rwb_datahub_status` 分页读取冻结数据、字段及来源。 |
| `p` | 源原值 | 元 ×1000 | 当前价格。 |
| `lbc` | 源原值 | 次数 | 连续涨停次数。 |

#### 调用示例（get_stock_limit_up_pool）

```json
{"name":"get_stock_limit_up_pool","arguments":{"request_id":"pool-001","date":"2026-11-30"}}
```

#### 底层已接入数据源（get_stock_limit_up_pool）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 固定 | `ext_eastmoney` | 公开接口 | 指定交易日涨停池 | `p`, `lbc` 等 | 单页最多 400 行。 |

### get_stock_billboard

```python
get_stock_billboard(
    request_id: str,
    asset: str,
    page: int = 1,
) -> dict
```

必填 `request_id` 和沪深 `asset`，可传 `page`（默认 1，范围 1–9999，每页最多 20 条）。返回东财个股龙虎榜原生字段，包括交易日、上榜原因和净买入金额。由 `rwb_datahub_status` 读取，通过 `provider_metadata.next_page` 和 `provider_total` 判断下一页。

#### 输入参数（get_stock_billboard）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求 ID。 |
| `asset` | `string` | 必填 | `^[0-9]{6}\.(SH\|SZ)$` | 沪深 A 股代码。 |
| `page` | `integer` | 默认 1 | 1–9999 | 供应商页码；换页使用新的 `request_id`。 |

#### 返回字段（get_stock_billboard）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | 查询 ID | 用 `rwb_datahub_status` 分页读取冻结数据、字段及来源。 |
| `TRADE_DATE` | 源原值 | 交易日期 | 上榜交易日期。 |
| `EXPLANATION` | 源原值 | Eastmoney 原文 | 上榜原因。 |
| `BILLBOARD_NET_AMT` | 源原值 | 源尺度 | 净买入额。 |

#### 调用示例（get_stock_billboard）

```json
{"name":"get_stock_billboard","arguments":{"request_id":"billboard-001","asset":"002292.SZ"}}
```

#### 底层已接入数据源（get_stock_billboard）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 固定 | `ext_eastmoney` | 公开接口 | 沪深单股龙虎榜 | `TRADE_DATE`, `EXPLANATION`, `BILLBOARD_NET_AMT` | 每页最多 20 行。 |

### get_stock_company_profile

```python
get_stock_company_profile(
    request_id: str,
    asset: str,
    dataset: Literal["profile", "operations"],
) -> dict
```

必填 `request_id`、沪深 `asset` 和 `dataset`。`profile` 返回东财 F10 公司概况（如 `ORG_PROFILE`），`operations` 返回经营要点（如 `KEYWORD`、`MAINPOINT`、`MAINPOINT_CONTENT`），均保留原生字段。经营要点是东财归纳，引用时和公司原始披露互证。通过 `rwb_datahub_status` 读取。

#### 输入参数（get_stock_company_profile）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求 ID。 |
| `asset` | `string` | 必填 | `^[0-9]{6}\.(SH\|SZ)$` | 沪深 A 股代码。 |
| `dataset` | `string` | 必填 | `profile` 或 `operations` | 分别选择公司概况或经营要点。 |

#### 返回字段（get_stock_company_profile）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | 查询 ID | 用 `rwb_datahub_status` 分页读取冻结数据、字段及来源。 |
| `ORG_PROFILE` | 源原值 | 东财原文 | 公司概况中的公司简介。 |
| `MAINPOINT_CONTENT` | 源原值 | 东财原文 | 东财提供的经营要点正文。 |

#### 调用示例（get_stock_company_profile）

```json
{"name":"get_stock_company_profile","arguments":{"request_id":"profile-001","asset":"002292.SZ","dataset":"operations"}}
```

#### 底层已接入数据源（get_stock_company_profile）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 固定 | `ext_eastmoney` | 公开接口 | 沪深公司 F10 | 公司概况和经营要点原生字段 | 当前页面快照；历史 PIT 未认证。 |

### get_stock_equity_holders

```python
get_stock_equity_holders(
    request_id: str,
    asset: str,
    dataset: Literal["latest_count", "count_history", "latest_top10_summary", "latest_top10_details", "historical_top10_free_float"],
    page: int | None = None,
) -> dict
```

必填 `request_id`、沪深 `asset` 和 `dataset`。通过 `rwb_datahub_status` 读取字段、来源及快照。

- `latest_count` 读取 Wind 本机 Excel 最新股东户数。
- `count_history` 读取东财历史股东户数，保留报告期、披露日、户数和较上期变化。
- `latest_top10_summary` 读取天软最新报告期的前十名股东合计持仓与比例。
- `latest_top10_details` 读取同口径下的股东名称、排名、持股数量及比例。
- `historical_top10_free_float` 读取东财历史前十大流通股东，单页可能跨报告期。

`count_history` 和 `historical_top10_free_float` 走 `external_data` 并接受 `page`（默认 1，范围 1–9999，每页最多 20 条）。换页使用新的 `request_id`，以 `provider_metadata.next_page` 与 `provider_total` 判断后续覆盖。

#### 输入参数（get_stock_equity_holders）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求 ID。 |
| `asset` | `string` | 必填 | `^[0-9]{6}\.(SH\|SZ)$` | 沪深 A 股代码。 |
| `dataset` | `string` | 必填 | 见上方枚举和说明 | 选择报告期口径和股东范围。 |
| `page` | `integer` | 两项历史数据默认 1 | 1–9999 | 仅历史户数和历史十大流通股东接收页码。 |

#### 返回字段（get_stock_equity_holders）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | 查询 ID | 用 `rwb_datahub_status` 分页读取冻结数据、字段及来源。 |
| `HOLDER_NUM` | 源原值 | 户 | 东财历史户数。 |
| `END_DATE` | 源原值 | 报告期日期 | 东财两项历史数据的期末日。 |
| `hold_shares` | 源原值 | 股 | 天软明细的持股数量。 |
| `HOLD_NUM` | 源原值 | 源尺度 | 东财历史十大流通股东持股量。 |

#### 调用示例（get_stock_equity_holders）

```json
{"name":"get_stock_equity_holders","arguments":{"request_id":"holders-001","asset":"600519.SH","dataset":"count_history","page":1}}
```

#### 底层已接入数据源（get_stock_equity_holders）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 专用 | `wind` | 本机 Wind Excel | 最新股东户数 | 股东户数 | 仅最新快照。 |
| 专用 | `tinysoft` | `CJ_KEY` + `cjpy` | 最新前十名股东 | `report_date`, `rank`, `holder_name`, `hold_shares`, `hold_ratio` 及合计 | 仅最新报告期。 |
| 专用 | `ext_eastmoney` | 公开接口 | 历史股东户数及流通前十名 | `HOLDER_NUM`, `HOLD_NOTICE_DATE`, `HOLDER_NAME`, `HOLD_NUM`, `HOLDER_RANK` | 每页最多 20 行，明细可跨报告期。 |

### get_stock_fund_flow

```python
get_stock_fund_flow(
    request_id: str,
    asset: str,
    start_date: str,
    end_date: str,
) -> dict
```

必填 `request_id`、沪深 `asset`、`start_date`、`end_date`（`YYYY-MM-DD`，首尾相差少于 60 天）。通过 `rwb_datahub_status` 读取交易日期、主力和分档净流入额及占比等。现有路径可由 AKShare 读取东财数据，具体来源以快照为准。

#### 输入参数（get_stock_fund_flow）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求 ID。 |
| `asset` | `string` | 必填 | `^[0-9]{6}\.(SH\|SZ)$` | 沪深 A 股代码。 |
| `start_date` | `string` | 必填 | `YYYY-MM-DD` | 起始交易日期。 |
| `end_date` | `string` | 必填 | `YYYY-MM-DD` | 须不早于起始日，首尾相差少于 60 个自然日。 |

#### 返回字段（get_stock_fund_flow）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | 查询 ID | 用 `rwb_datahub_status` 分页读取冻结数据、字段及来源。 |
| `date` | 日期 | 交易日 | 逐交易日观测。 |
| 主力净流入额 | number | 以 `manifest.fields` 为准 | 主力资金净流入。 |
| 主力净流入占比 | number | 以 `manifest.fields` 为准 | 资金流占比。 |

#### 调用示例（get_stock_fund_flow）

```json
{"name":"get_stock_fund_flow","arguments":{"request_id":"flow-001","asset":"600519.SH","start_date":"2026-11-10","end_date":"2026-11-20"}}
```

#### 底层已接入数据源（get_stock_fund_flow）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 1 | `akshare` | `akshare` SDK | 东财个股资金流 | 日期及主力、各档净流入量与占比 | 受上游限流影响。 |
| 后备 | `wind` | 本机 Wind Excel | 沪深资金流 | 资金流指标 | 受 Excel 会话和区间约束。 |

### get_stock_margin_trading

```python
get_stock_margin_trading(
    request_id: str,
    asset: str,
    start_date: str,
    end_date: str,
) -> dict
```

必填 `request_id`、沪深 `asset`、`start_date`、`end_date`（`YYYY-MM-DD`，首尾相差少于 60 天）。通过 `rwb_datahub_status` 读取交易日期、融资余额及买入额、融券余额及卖出量等。现有路径优先使用可用的天软绑定，具体来源以快照为准。

#### 输入参数（get_stock_margin_trading）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求 ID。 |
| `asset` | `string` | 必填 | `^[0-9]{6}\.(SH\|SZ)$` | 沪深 A 股代码。 |
| `start_date` | `string` | 必填 | `YYYY-MM-DD` | 起始交易日期。 |
| `end_date` | `string` | 必填 | `YYYY-MM-DD` | 须不早于起始日，首尾相差少于 60 个自然日。 |

#### 返回字段（get_stock_margin_trading）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | 查询 ID | 用 `rwb_datahub_status` 分页读取冻结数据、字段及来源。 |
| `date` | 日期 | 交易日 | 逐交易日观测。 |
| 融资余额 | number | 以 `manifest.fields` 为准 | 融资期末余额。 |
| 融券卖出量 | number | 以 `manifest.fields` 为准 | 融券卖出量。 |

#### 调用示例（get_stock_margin_trading）

```json
{"name":"get_stock_margin_trading","arguments":{"request_id":"margin-001","asset":"600519.SH","start_date":"2026-11-10","end_date":"2026-11-20"}}
```

#### 底层已接入数据源（get_stock_margin_trading）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 1 | `tinysoft` | `CJ_KEY` + `cjpy` | 沪深两融 | 日期、融资余额／买入额、融券余额／卖出量 | 首尾相差少于 60 个自然日。 |
| 后备 | `wind` | 本机 Wind Excel | 沪深两融 | 两融指标 | 受 Excel 会话和区间约束。 |

---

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
| `get_industry_classification_snapshot` | 新浪行业分组原生列表快照。 |
| `get_index_quote` | 获取单只沪深指数最新可得快照 |
| `get_index_kline` | 获取单只沪深指数不复权历史日 K 线 |

### get_industry_classification_snapshot

```python
get_industry_classification_snapshot(
    request_id: str,
) -> dict
```

接收必填的 `request_id`。返回新浪行业分组原生快照，包含解码后的 `text`
及原始响应。行业分类采用新浪口径。

#### 输入参数（get_industry_classification_snapshot）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求 ID。 |

#### 返回字段（get_industry_classification_snapshot）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | 查询 ID | 用 `rwb_datahub_status` 分页读取冻结数据、字段及来源。 |
| `text` | `string` | 新浪原文 | 行业分组列表原生文本。 |

#### 调用示例（get_industry_classification_snapshot）

```json
{"name":"get_industry_classification_snapshot","arguments":{"request_id":"cn-industry-001"}}
```

#### 底层已接入数据源（get_industry_classification_snapshot）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 固定 | `ext_sina` | 公开接口 | 新浪行业分组 | `text` | 采用新浪自己的分类口径，源文本为 GBK 系编码。 |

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

```python
get_stock_disclosure(
    request_id: str,
    dataset: Literal["list", "body"],
    asset: str | None = None,
    page: int | None = None,
    article_id: str | None = None,
) -> dict
```

读取东财公告列表或正文首页 HTML。按日期区间检索公告可使用岗底斯 `search_announcements`。

#### 输入参数（get_stock_disclosure）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识。 |
| `dataset` | `string` | 必填 | `list` 或 `body` | 公告列表或正文首页。 |
| `asset` | `string` | `list` 必填 | `^[0-9]{6}\.(SH\|SZ)$` | 沪深 A 股代码；`body` 禁传。 |
| `page` | `integer` | `list` 默认 1 | 1–9999 | 供应商页码；`body` 禁传。 |
| `article_id` | `string` | `body` 必填 | `^[A-Z]{1,4}[0-9]{8,30}$` | 取列表的 `art_code`；`list` 禁传。 |

#### 返回字段（get_stock_disclosure）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | 查询 ID | 用 `rwb_datahub_status` 读取冻结结果。 |
| `art_code` | `string` | 东财公告编号 | 可作为正文请求的 `article_id`。 |
| `notice_date` | 源原值 | 披露日期 | 公告列表字段。 |
| `title` | `string` | 供应商原文 | 公告标题。 |
| `notice_content` | `string` | HTML | 正文首页。附件保留来源引用。 |

#### 调用示例（get_stock_disclosure）

```json
{"name":"get_stock_disclosure","arguments":{"request_id":"cn-disclosure-001","dataset":"body","article_id":"AN202611251832034504"}}
```

#### 底层已接入数据源（get_stock_disclosure）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 固定 | `ext_eastmoney` | 公开接口 | 沪深公告列表与正文 | `art_code`, `notice_date`, `title`, `notice_content` 等原生字段 | 列表每页最多 20 条；正文只取首页 HTML。 |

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
| **Phase 7（中期）** | `stock_data` & 声明式能力矩阵 | 1. 将 `broker.py` 演进为完整声明式 Capability Matrix（市场×频率×复权×字段×PIT）+ YAML/JSON 字段映射；<br>2. `get_stock_financials` 去 `dataset` 泄漏、统一会计科目口径；补齐港股/美股实时快照与复权因子计算。 | 声明式能力矩阵路由、跨源财务规范化。 |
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


## 旧工具迁移

已有 `rwb.data.configured` 授权的调用方仍可用旧名称和原参数直接调用；主目录和目录接口展示下面的新入口。调用的查询 ID、冻结结果读取与幂等含义沿用原合同。

### get_stock_market_sample

| 旧 dataset | 新调用 |
| --- | --- |
| `market_page` | [`get_stock_market_snapshot`](../../../outputs/research-web-architecture/reference-mcp-get-stock-market-snapshot.html)，保留 `page` |
| `daily_sample` | [`get_stock_kline`](../../../outputs/research-web-architecture/reference-mcp-get-stock-kline.html)，`view=sina_recent`，保留 `asset`、`count` |
| `tencent_daily` | [`get_stock_kline`](../../../outputs/research-web-architecture/reference-mcp-get-stock-kline.html)，`view=tencent_qfq_recent`，保留 `asset` |
| `sina_quote` | [`get_stock_quote`](../../../outputs/research-web-architecture/reference-mcp-get-stock-quote.html)，`view=sina_source`，把 `asset` 装入 `assets` 列表 |
| `limit_up` | [`get_stock_limit_up_pool`](../../../outputs/research-web-architecture/reference-mcp-get-stock-limit-up-pool.html)，保留 `date` |

### get_stock_research_data

| 旧 dataset | 新调用 |
| --- | --- |
| `financial_highlights` | [`get_stock_financials`](../../../outputs/research-web-architecture/reference-mcp-get-stock-financials.html)，保留 `dataset`、`asset`、`page` |
| `billboard` | [`get_stock_billboard`](../../../outputs/research-web-architecture/reference-mcp-get-stock-billboard.html)，保留 `asset`、`page` |
| `free_float_holders` | [`get_stock_equity_holders`](../../../outputs/research-web-architecture/reference-mcp-get-stock-equity-holders.html)，`dataset=historical_top10_free_float`，保留 `asset`、`page` |
| `profile`、`operations` | [`get_stock_company_profile`](../../../outputs/research-web-architecture/reference-mcp-get-stock-company-profile.html)，保留 `dataset`、`asset` |

### get_stock_activity

| 旧 dataset | 新调用 |
| --- | --- |
| `fund_flow` | [`get_stock_fund_flow`](../../../outputs/research-web-architecture/reference-mcp-get-stock-fund-flow.html)，保留 `asset`、日期区间 |
| `margin_trading` | [`get_stock_margin_trading`](../../../outputs/research-web-architecture/reference-mcp-get-stock-margin-trading.html)，保留 `asset`、日期区间 |
| `holder_count`、`holder_count_history`、`holder_data`、`holder_details` | [`get_stock_equity_holders`](../../../outputs/research-web-architecture/reference-mcp-get-stock-equity-holders.html)，依次改用 `latest_count`、`count_history`、`latest_top10_summary`、`latest_top10_details`，保留 `asset`，历史户数继续支持 `page` |

### get_industry_snapshot

改用 [`get_industry_classification_snapshot`](../../../outputs/research-web-architecture/reference-mcp-get-industry-classification-snapshot.html)。继续只传 `request_id`，读取新浪行业分组原文。
