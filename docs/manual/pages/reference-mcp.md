> **唯一取数入口与收口状态**：RWB 入站 MCP 以 **Wind 七域目录**（`rwb.business_directory.v1`）作为唯一对外取数门面；启用 `rwb.data.configured` 后，旧底层 raw 入口（`rwb_datahub_query`、`rwb_datahub_business_query`）已从默认 `tools/list` 隐藏并进入退出周期。所有七域工具均返回异步查询 `id`，再经 `rwb_datahub_status(query_id=id)` 读取冻结快照。源码已注册与常驻已部署分开标注，具体可见工具以当前令牌的 `tools/list` 为准。

## `stock_data` · 股票数据

状态：`available` · 覆盖沪深 A 股（日 K、快照、财务、资金流/两融/股东、身份检索、交易日历）及经 OpenBB 接入的美股（`.US` 日 K 与三大报表/比率）。

| 工具 | 一句话用途 |
| --- | --- |
| [`get_stock_kline`](#get_stock_kline) | 获取沪深 A 股（截至昨日不复权）或美股（`.US`）日 K 线 |
| [`get_stock_quote`](#get_stock_quote) | 获取 1–20 只 A 股最新可得行情快照 |
| [`get_stock_financials`](#get_stock_financials) | 获取 A 股财务摘要/利润表/比率，或美股 `.US` 三大报表与比率 |
| [`get_stock_activity`](#get_stock_activity) | 获取 A 股个股资金流、两融或股东数据 |
| [`search_assets`](#search_assets) | 按名称或代码检索 CN A 股身份 |
| [`get_trading_calendar`](#get_trading_calendar) | 查询 CN 权威开闭市交易日历 |

### `get_stock_kline`

```python
get_stock_kline(request_id, asset, start_date, end_date, frequency="daily", adjustment="none") -> dict
```

获取单只沪深 A 股截至昨日的不复权日 K 线，或美股（显式 `.US` 后缀）历史日 K 线。

- **底层已接入数据源**：
  - **沪深 A 股（`market_bars`，自动按优先级路由并支持等价源容灾）**：`tinysoft`（天软 CJPY，需账户） → `wind`（Wind Excel，单次 ≤ 60 日，需本机登录） → `akshare`（新浪/东财，免费） → `baostock`（免费） → `ext_finance_mcp`（岗底斯 `gangtise_raw_daily`，单次 ≤ 367 日，需金融 MCP 令牌）。
  - **美股 `.US`（`external_data` → `openbb`）**：`openbb`（`dataset="equity_daily"`，`provider="cboe"`，需配置 `RWB_OPENBB_PYTHON`）。
- **参数**：
  - `request_id` (`string`, 必填)：1–64 字符幂等键。
  - `asset` (`string`, 必填)：沪深规范代码（如 `600519.SH`、`000001.SZ`）或美股 `.US` 代码（如 `AAPL.US`、`BRK.B.US`）。
  - `start_date` / `end_date` (`string`, 必填)：ISO 日期 `YYYY-MM-DD`，`start_date <= end_date`；A 股截止日须早于上海今日。
  - `frequency` (`"daily"`, 默认 `"daily"`)、`adjustment` (`"none"`, 默认 `"none"`)：未验证复权拒绝。
- **返回与口径**：A 股统一股/元口径（`open`/`high`/`low`/`close`/`volume`/`turnover`）；美股透传 OpenBB 原始行，币种与 PIT 未认证。

```json
{"name": "get_stock_kline", "arguments": {"request_id": "kline-aapl", "asset": "AAPL.US", "start_date": "2025-01-02", "end_date": "2025-01-10"}}
```

### `get_stock_quote`

```python
get_stock_quote(request_id, assets, fields=["price"]) -> dict
```

获取最多 20 只沪深 A 股最新可得行情快照。

- **底层已接入数据源**：`tinysoft`（仅单股）、`wind`（支持 `price`→`close` 等字段子集，不提供成交额 `turnover`）、`akshare`（免费，最近日线报价属日频）。
- **参数**：
  - `request_id` (`string`, 必填)：幂等键。
  - `assets` (`list[string]`, 必填)：1–20 只沪深 A 股规范代码，不允许重复。
  - `fields` (`list[string]`, 默认 `["price"]`)：限 `price`、`change_pct`、`volume`、`turnover`、`pe_ttm`、`pb`、`total_shares`。源不支持所选字段时自动跳过或按准入拒绝。

```json
{"name": "get_stock_quote", "arguments": {"request_id": "quote-1", "assets": ["600519.SH", "000001.SZ"], "fields": ["price", "change_pct"]}}
```

### `get_stock_financials`

```python
get_stock_financials(request_id, asset, dataset, periods=None, period="annual") -> dict
```

获取单只 A 股或美股（`.US`）财务数据。不同数据集字段形状与单位口径各自独立，不把比率冒充完整报表。

- **底层已接入数据源**：
  - **A 股 `summary`**：`tinysoft`、`wind`（固定摘要 schema）。
  - **A 股 `income_statement`**：`akshare`（新浪披露利润表，最多 8 期）。
  - **A 股 `profitability` / `cash_flow`**：`baostock`（盈利能力 / 现金流比率，必须指定单个季末日期，2017 年起）。
  - **美股 `.US`（`income_statement` / `balance_sheet` / `cash_flow` / `ratios`）**：`openbb`（分别映射 `equity_income` / `equity_balance` / `equity_cash` / `equity_ratios`，`provider="nasdaq"`，需 `RWB_OPENBB_PYTHON`）。
- **参数**：
  - `asset` (`string`, 必填)：沪深 A 股代码或美股 `.US` 代码。
  - `dataset` (`string`, 必填)：A 股限 `summary`、`income_statement`、`profitability`、`cash_flow`；美股 `.US` 限 `income_statement`、`balance_sheet`、`cash_flow`、`ratios`。
  - `periods` (`list[str] | int | null`, 默认 `None`)：A 股 `profitability`/`cash_flow` 必填单元素季末列表（如 `["2025-12-31"]`），`income_statement` 最多 8 期；美股传 `int`（1–20，默认 4）表示期数上限。
  - `period` (`"annual" | "quarter"`, 默认 `"annual"`)：美股 OpenBB 财报周期。

```json
{"name": "get_stock_financials", "arguments": {"request_id": "fin-aapl", "asset": "AAPL.US", "dataset": "income_statement", "periods": 2, "period": "annual"}}
```

### `get_stock_activity`

```python
get_stock_activity(request_id, asset, dataset, start_date=None, end_date=None) -> dict
```

获取单只沪深 A 股资金流、两融或股东数据。

- **底层已接入数据源**：
  - `fund_flow`（资金流）：`akshare`（东财）、`wind`（未探测时后移短路）。
  - `margin_trading`（两融）：`tinysoft`、`wind`。
  - `holder_count`（股东户数）：固定路由 `wind`。
  - `holder_data` / `holder_details`（前十名股东合计/明细）：固定路由 `tinysoft`（仅保留最新报告期前 10 名）。
- **参数**：`fund_flow`/`margin_trading` 必填 `start_date`/`end_date` 且间隔 `< 60` 天；股东类仅取最新报告期，禁止传日期。

```json
{"name": "get_stock_activity", "arguments": {"request_id": "act-1", "asset": "600519.SH", "dataset": "holder_data"}}
```

### `search_assets`

```python
search_assets(request_id, query, asset_type="stock", market="CN") -> dict
```

按股票代码或中文名称检索 A 股身份（非条件选股，不支持基金/指数）。

- **底层已接入数据源**：`tinysoft`（支持中文名称批量因子表匹配）、`akshare`、`baostock`。
- **参数**：`query`（1–128 字符，必填）、`asset_type`（固定 `"stock"`）、`market`（固定 `"CN"`）。

```json
{"name": "search_assets", "arguments": {"request_id": "search-1", "query": "贵州茅台"}}
```

### `get_trading_calendar`

```python
get_trading_calendar(request_id, start_date, end_date, market="CN") -> dict
```

查询 CN 权威已发布的交易日历，输出区间内每日显式 `is_trading_day` 布尔标记。

- **底层已接入数据源**：`tinysoft`、`akshare`、`baostock`。
- **参数**：`start_date` / `end_date`（ISO 日期，必填）、`market`（固定 `"CN"`）。

```json
{"name": "get_trading_calendar", "arguments": {"request_id": "cal-1", "start_date": "2026-11-01", "end_date": "2026-11-30"}}
```

## `fund_data` · 基金数据

状态：`available` · 覆盖中国公募基金净值、基本档案、分红与已披露持仓。

| 工具 | 一句话用途 |
| --- | --- |
| [`get_fund_detail`](#get_fund_detail) | 获取单只公募基金净值、档案、分红或已披露持仓 |

### `get_fund_detail`

```python
get_fund_detail(request_id, code, dataset, start_date=None, end_date=None, year=None, limit=30) -> dict
```

- **底层已接入数据源**：`eastmoney_fund`（东方财富基金，公开免配置）。
- **参数**：
  - `code` (`string`, 必填)：6 位数字基金代码（如 `"110022"`）。
  - `dataset` (`"nav" | "profile" | "distributions" | "holdings"`, 必填)。
  - `start_date` / `end_date` (`string | null`)：净值区间；不传时按 `limit`（1–100，默认 30）返回最近一页快照。
  - `year` (`int | null`, `>= 1990`)：持仓/分红年份筛选。
- **口径边界**：单位净值未复权、累计净值非总回报指数；持仓报告期与披露日分开记录。

```json
{"name": "get_fund_detail", "arguments": {"request_id": "fund-1", "code": "110022", "dataset": "nav", "limit": 20}}
```

## `index_data` · 指数与板块数据

状态：`available` · 覆盖单只沪深指数最新可得行情快照。

| 工具 | 一句话用途 |
| --- | --- |
| [`get_index_quote`](#get_index_quote) | 获取单只沪深指数最新可得快照 |

### `get_index_quote`

```python
get_index_quote(request_id, index) -> dict
```

- **底层已接入数据源**：`tinysoft`（天软 CJPY）、`wind`（Wind Excel）。
- **参数**：`index`（必填，限 `000`/`93` 开头 `.SH` 或 `399` 开头 `.SZ`，如 `"000300.SH"`、`399006.SZ`）；不接受历史日期或批量列表。

```json
{"name": "get_index_quote", "arguments": {"request_id": "idx-1", "index": "000300.SH"}}
```

## `financial_docs` · 公告、新闻与研究文档

状态：`available` · 当前已注册首批财经快讯工具，后续按已验证来源扩展公告与研报检索。

| 工具 | 一句话用途 |
| --- | --- |
| [`get_financial_news`](#get_financial_news) | 获取最近 1–100 条财联社电报快讯快照 |

### `get_financial_news`

```python
get_financial_news(request_id, limit=30) -> dict
```

- **底层已接入数据源**：`cls`（财联社公开电报，免配置）。
- **参数**：
  - `request_id` (`string`, 必填)：1–64 字符幂等键。
  - `limit` (`integer`, 1–100，默认 `30`)：返回最近电报条数；不支持关键词或日期过滤。
- **返回字段（`manifest.fields` 同步声明）**：`id`（电报编号）、`content`（去 HTML 纯文本）、`published_at`（ISO-8601 UTC）、`source_url`（原文链接）、`doc_type`（固定 `"news_flash"`）、`source`（固定 `"cls"`）。

```json
{"name": "get_financial_news", "arguments": {"request_id": "news-1", "limit": 10}}
```

## `economic_data` · 宏观与行业数据

状态：`available` · 覆盖中国核心宏观指标与美国圣路易斯联储 FRED 官方利率/通胀/就业序列。

| 工具 | 一句话用途 |
| --- | --- |
| [`get_economic_series`](#get_economic_series) | 获取中国 CPI/GDP/PMI/M2 或美国 FRED 官方宏观序列 |

### `get_economic_series`

```python
get_economic_series(request_id, series, start_date, end_date) -> dict
```

- **底层已接入数据源**：
  - **中国宏观（`factor_macro` → `akshare`，免费）**：`cn_cpi`（当月同比 `NATIONAL_SAME`）、`cn_gdp`（累计同比 `SUM_SAME`）、`cn_pmi`（制造业 PMI `MAKE_INDEX`）、`cn_m2`（同比 `BASIC_CURRENCY_SAME`）。
  - **美国官方宏观（`external_data` → `ext_fred`，圣路易斯联储 Graph CSV，免 Key，单次 ≤ 366 天）**：`us_dff`（联邦基金有效利率 `DFF`）、`us_dgs10`（10 年期美债收益率 `DGS10`）、`us_cpi`（城市 CPI `CPIAUCSL`）、`us_unrate`（失业率 `UNRATE`）。
- **参数**：`series`（上述 8 项枚举，必填）、`start_date` / `end_date`（ISO 日期，必填）。返回原生列及字段字典，不声明历史 PIT。

```json
{"name": "get_economic_series", "arguments": {"request_id": "macro-us-1", "series": "us_dff", "start_date": "2024-01-02", "end_date": "2024-01-08"}}
```

## `bond_data` 与 `analytics_data`（保留域）

- **`bond_data`（债券数据，`reserved`）**：尚未验收可交付工具，不注册占位工具。
- **`analytics_data`（通用结构化取数，`reserved`）**：明确不开放自然语言通用取数兜底。

## 异步任务控制与目录（配套工具）

七域业务工具均返回异步查询 `id`，经以下 3 个配套工具读取结果、取消任务或查看当前账号已配置来源（需 `rwb.read` + `rwb.data.query` + `rwb.data.configured`）：

| 工具 | 输入概要 | 效果 |
| --- | --- | --- |
| `rwb_datahub_status` | `query_id`、`offset=0`、`limit=100` | 读取状态与冻结快照；`completed` 后仍须核对 `data_success`、单位与缺失。 |
| `rwb_datahub_cancel` | `query_id` | 取消待完成查询，保留已完成数据。 |
| `rwb_datahub_catalog` | 无参数 | 列出当前账号可调用来源、绑定与 `business_domains` 分组；不取源。 |

同一个 `request_id` 仅用于相同输入；超时先查 `rwb_datahub_status`，不盲目重复提交。旧底层 raw 入口 `rwb_datahub_query` 与 `rwb_datahub_business_query` 已在 `rwb.data.configured` 视图隐藏。

## 只读冻结档案共享工具（`rwb.read` 场景）

以下 4 个工具**不触发任何联网取数**，仅用于最低权限（`rwb.read`）下将 RWB 中已批准分享的冻结快照与研究原文提供给外部客户端。完整设计背景见[DataHub 工具与技能层设计](../../../outputs/research-web-architecture/design-weknora-datahub.html#41-工具面)。

| 工具 | 输入 | 返回与效果 |
| --- | --- | --- |
| `rwb_capabilities_list` | 无参数 | 返回 tools、scope、execution、contexts 与批准能力元数据。 |
| `rwb_datasets_list` | `context_id` | 返回该上下文下获准数据集的 `object_id` 列表。 |
| `rwb_dataset_read` | `context_id`、`dataset_id`、`offset=0`、`limit=100`、`view="rows"` | 读取已冻结行或 manifest（`limit` 最多 500），读取前校验原件 SHA-256。 |
| `rwb_source_read` | `context_id`、`file_id`（可选）、`offset=0`、`limit=12000` | 不给 `file_id` 列批准原文；给定时读取已冻结文本。 |

### `rwb_dataset_read`

```python
rwb_dataset_read(context_id, dataset_id, offset=0, limit=100, view="rows") -> dict
```

读取一个已获准数据集的冻结行或 manifest；返回 `items`、`offset`、`limit`、`total`、`partial`（只要 `offset > 0` 即可能为 `true`，不等同于 `has_more`）、`manifest`、`manifest_sha256`、`rows_sha256`、`fragment_sha256`、`fragment_encoding`（`utf8_json_compact`）。原件损坏或变更时返回 `frozen_rows_changed` / `frozen_rows_invalid`，不降级。

```json
{"name": "rwb_dataset_read", "arguments": {"context_id": "<context_id>", "dataset_id": "<object_id>", "offset": 0, "limit": 10, "view": "rows"}}
```

## 相关指南

- [完成一次获准只读调用](../../../outputs/research-web-architecture/guide-mcp.html)
- [查询结果与字段语义](../../../outputs/research-web-architecture/reference-data.html)
- [Registry 和安装 API](../../../outputs/research-web-architecture/reference-api-mcp.html)
