先在客户端执行 `tools/list`，确认当前令牌能看到的工具，或通过 Web/内部接口 `GET /api/research/data/tools` 查看完整业务工具目录。按任务选择入口：

- **读取已授权资料**。持有 `rwb.read` 时，使用冻结档案共享工具查数据行、清单或原文。操作见[连接 MCP 客户端并读取已授权资料](../../../outputs/research-web-architecture/guide-mcp.html)。
- **发起新的数据查询**。按 Wind 七个业务域选择工具。MCP 客户端提交后保存返回的查询 `id`，用 `rwb_datahub_status(query_id=id)` 读取状态和冻结结果；Web 工作台与内部调用统一使用 `POST /api/research/data/tools/{tool_name}/execute` 或 `POST /api/research/data/queries`。

Wind 七域目录（`rwb.business_directory.v1`）是入站 MCP 与 DataHub 的唯一对外取数入口，共 7 个激活业务域、52 个已注册业务工具。旧版 raw 查询工具已彻底移除，不再保留并行取数通道。下文记录全部已注册工具的签名、参数契约、返回口径与底层来源；当前部署和授权以实际发现结果为准。

## `stock_data` · 股票数据

状态：`available` · 覆盖沪深京 A 股与美股（`.US`）条件筛选、行情指标、日/分/复权 K 线、快照、公司档案、财务基本面、股东、事件、技术面、风险度量与交易日历。

| 工具 | 一句话用途 |
| --- | --- |
| `search_stocks` | 按自然语言条件或交易所/板块筛选沪深京股票池，或按关键字检索标的 |
| `get_stock_price_indicators` | 获取指定股票的截面行情与估值指标（支持 `windcode`+`indexes` 或标准字段） |
| `get_stock_kline` | 获取单只沪深 A 股（不复权/分钟 K/近端样本）或美股（`.US`）K 线 |
| `get_stock_quote` | 获取 1–20 只沪深 A 股快照、交易所/板块分页快照、分钟线或新浪报价原文 |
| `get_stock_basicinfo` | 获取股票基本档案、上市板块与东财 F10 概况（支持结构化或自然语言） |
| `get_stock_fundamentals` | 获取股票多期财务基本面与业绩指标（支持结构化或自然语言） |
| `get_stock_equity_holders` | 获取股东户数、最新前十名股东或历史前十大流通股东（支持自然语言） |
| `get_stock_events` | 获取停复牌、分红送转等股票事件数据（需已配置供应商） |
| `get_stock_technicals` | 获取股票资金流向与技术面统计数据 |
| `get_risk_metrics` | 获取股票波动率、回撤、Beta 等风险度量（需已配置风险适配器） |
| `get_stock_financials` | 获取 A 股财务摘要/利润表/比率/东财主要指标，或美股 `.US` 报表与比率 |
| `get_stock_market_snapshot` | 分页获取新浪沪深 A 股全市场行情快照原生字段 |
| `get_stock_limit_up_pool` | 获取指定交易日的东财沪深 A 股涨停池 |
| `get_stock_billboard` | 按证券分页获取东财个股龙虎榜上榜日期、原因与净买入 |
| `get_stock_company_profile` | 获取东财 F10 公司概况或经营要点 |
| `get_stock_fund_flow` | 获取沪深个股资金流（区间少于 60 天） |
| `get_stock_margin_trading` | 获取沪深个股融资融券（区间少于 60 天） |
| `search_assets` | 按代码或中文简称检索沪深 A 股证券身份 |
| `get_trading_calendar` | 查询 CN 权威已发布开闭市交易日历 |

### search_stocks

```python
search_stocks(
    request_id: str,
    question: str | None = None,
    lang: Literal['中文', 'English'] = '中文',
    version: str | None = None,
    exchange: Literal['ALL', 'SH', 'SZ', 'BJ'] | None = None,
    board: Literal['all', 'main', 'chinext', 'star', 'bse'] | None = None,
    query: str | None = None,
    limit: int | None = None,
) -> dict
```

按自然语言条件或交易所/板块筛选沪深京股票池，或按关键字检索匹配标的。 具体数据源与凭据约束见下方「底层已接入数据源」。

#### 输入参数（search_stocks）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识；同键同参复用原查询，改参拒绝。 |
| `question` | `string \| null` | 可选，默认 `None` | 长度 `<= 500` 非空字符串 | 自然语言筛选/查询条件；仅路由至已配置的 `wind` / `ext_finance_mcp` 适配器，未配置时拒绝。 |
| `lang` | `string` | 可选，默认 `'中文'` | 枚举：`"中文"` / `"English"`（部分工具含 `"CNS"` / `"ENS"`） | 自然语言查询或返回语言设置。 |
| `version` | `string \| null` | 可选，默认 `None` | 长度 `<= 64` | 可选目录或接口版本标识。 |
| `exchange` | `string \| null` | 可选，默认 `None` | 枚举：`"ALL"` / `"SH"` / `"SZ"` / `"BJ"` | 按交易所筛选标的池。 |
| `board` | `string \| null` | 可选，默认 `None` | 枚举：`"all"` / `"main"` / `"chinext"` / `"star"` / `"bse"` | 按上市板块筛选标的池。 |
| `query` | `string \| null` | 条件必填（默认 `None`） | 字符串（长度上限见模型，通常 `<= 128` 或 `<= 256`） | 证券代码、名称关键词或检索词。 |
| `limit` | `integer \| null` | 可选，默认 `None` | 正整数有界上限（如 `1..50`、`1..100`、`1..500` 或 `1..5000`） | 单次返回条数上限。 |

#### 返回字段（search_stocks）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | 查询 ID | 提交后用 `rwb_datahub_status` 读取冻结行与清单（HTTP `/tools/{tool_name}/execute` 直接返回 `rows`）。 |
| `manifest.fields` | `object` | 依 `source` 与 `dataset` 声明 | 返回每一列的单位、币种及口径字典，未知项保持 `null`。 |
| `as_of` / `retrieved_at` | `string \| null` | ISO 8601 | 源观测/截止日期与实际取得时间（不自动代表 PIT）。 |
| `limitations` / `missing` | `list[str]` | 状态清单 | 如实记录缺口、采样截断或权限不足原因。 |

#### 调用示例（search_stocks）

```json
{
  "name": "search_stocks",
  "arguments": {
    "request_id": "search-stocks-001",
    "exchange": "SH",
    "board": "main",
    "limit": 20
  }
}
```

#### 底层已接入数据源（search_stocks）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 池筛选 | `eastmoney_market` | 免费公开接口 | 沪深京股票池（`exchange`/`board`/`query`） | `asset`, `code`, `name`, `exchange`, `board`, `price` | 传 `exchange`/`board` 或纯 `query` 时自动使用。 |
| 身份检索 | `tinysoft` / `akshare` / `baostock` | 按目录配置 | 沪深 A 股证券目录 | `asset_id`, `code`, `name`, `market`, `asset_type` | 按优先级解析代码与中文名称。 |
| NL 筛选 | `wind` / `ext_finance_mcp` | 需已配置凭据 | 自然语言 `question` 选股 | 匹配股票列表及指标 | 未配置对应供应商时拒绝，返回 `data_capability_unavailable`。 |

---

### get_stock_price_indicators

```python
get_stock_price_indicators(
    request_id: str,
    windcode: str | None = None,
    indexes: str | list[str] | None = None,
    assets: list[str] | None = None,
    index_set: Literal['core-v1', 'terminal-v2', 'global-v1'] | None = None,
    fields: list[str] | None = None,
    refresh: bool = False,
) -> dict
```

获取指定股票的截面行情与估值指标（支持 windcode+indexes 或标准字段列表）。 具体数据源与凭据约束见下方「底层已接入数据源」。

#### 输入参数（get_stock_price_indicators）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识；同键同参复用原查询，改参拒绝。 |
| `windcode` | `string \| null` | 条件必填（默认 `None`） | 单只规范代码，禁止逗号或空格拼接多代码 | Wind 规范证券/指数/基金/债券代码（如 `600519.SH`）。 |
| `indexes` | `string \| list[str] \| null` | 可选，默认 `None` | 逗号分隔字符串或字符串列表 | 待读取的指标名称列表。 |
| `assets` | `list[str] \| null` | 条件必填（默认 `None`） | 长度 `1..20`、不重复的证券代码列表 | 批量查询的证券代码列表。 |
| `index_set` | `string \| null` | 条件必填（默认 `None`） | 枚举：`"core-v1"` / `"terminal-v2"` / `"global-v1"` | 预置指数集合标识。 |
| `fields` | `list[str] \| null` | 可选，默认 `None` | 受支持的标准化行情字段列表 | 请求返回的快照字段子集。 |
| `refresh` | `boolean` | 可选，默认 `False` | 布尔值（严格 `bool`） | 是否跳过缓存强制从源刷新。 |

#### 返回字段（get_stock_price_indicators）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | 查询 ID | 提交后用 `rwb_datahub_status` 读取冻结行与清单（HTTP `/tools/{tool_name}/execute` 直接返回 `rows`）。 |
| `manifest.fields` | `object` | 依 `source` 与 `dataset` 声明 | 返回每一列的单位、币种及口径字典，未知项保持 `null`。 |
| `as_of` / `retrieved_at` | `string \| null` | ISO 8601 | 源观测/截止日期与实际取得时间（不自动代表 PIT）。 |
| `limitations` / `missing` | `list[str]` | 状态清单 | 如实记录缺口、采样截断或权限不足原因。 |

#### 调用示例（get_stock_price_indicators）

```json
{
  "name": "get_stock_price_indicators",
  "arguments": {
    "request_id": "get-stock-price-indicators-001",
    "assets": [
      "600519.SH"
    ],
    "fields": [
      "price",
      "change_pct",
      "pe_ttm"
    ]
  }
}
```

#### 底层已接入数据源（get_stock_price_indicators）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 1 | `tinysoft` / `wind` / `akshare` | 依账号配置 | 对应市场与标的 | 依 `manifest.fields` 声明 | 未配置或无匹配源时明确返回可用性错误，不补造数据。 |

---

### get_stock_kline

```python
get_stock_kline(
    request_id: str,
    asset: str | None = None,
    windcode: str | None = None,
    view: Literal['history', 'sina_recent', 'tencent_qfq_recent'] = 'history',
    start_date: str | None = None,
    begin_date: str | None = None,
    end_date: str | None = None,
    frequency: Literal['daily'] = 'daily',
    period: str | None = None,
    adjustment: Literal['none'] = 'none',
    aftime: Literal['0', '1'] | None = None,
    issusp: Literal['0', '1'] | None = None,
    afdate: str | None = None,
    count: int | None = None,
) -> dict
```

默认 history 取沪深不复权或美股日 K，必填起止日期（支持 start_date/begin_date）；sina_recent 取新浪原生近端日线；tencent_qfq_recent 取腾讯原生近端前复权日线。 具体数据源与凭据约束见下方「底层已接入数据源」。

#### 输入参数（get_stock_kline）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识；同键同参复用原查询，改参拒绝。 |
| `asset` | `string \| null` | 条件必填（默认 `None`） | 沪深 `^[0-9]{6}\.(SH\|SZ)$` 或美股 `*.US`（视工具） | 单个规范证券代码，如 `600519.SH`。 |
| `windcode` | `string \| null` | 条件必填（默认 `None`） | 单只规范代码，禁止逗号或空格拼接多代码 | Wind 规范证券/指数/基金/债券代码（如 `600519.SH`）。 |
| `view` | `string` | 可选，默认 `'history'` | 工具允许的视图枚举 | 选择标准化视图或原生供应商样本视图。 |
| `start_date` | `string \| null` | 条件必填（默认 `None`） | ISO 日期 `YYYY-MM-DD`（或 `yyyyMMdd`） | 起始日期（含），须满足 `start_date <= end_date`。 |
| `begin_date` | `string \| null` | 可选，默认 `None` | Wind 格式 `yyyyMMdd` 或 `YYYY-MM-DD` | Wind 规范起始日期别名，自动规范为 `YYYY-MM-DD`。 |
| `end_date` | `string \| null` | 条件必填（默认 `None`） | ISO 日期 `YYYY-MM-DD`（或 `yyyyMMdd`） | 截止日期（含）。 |
| `frequency` | `string` | 可选，默认 `'daily'` | 仅接受 `"daily"`（分钟 K 请用 `period`） | K 线周期。 |
| `period` | `string \| null` | 可选，默认 `None` | Wind 周期代码（`1`..`15`/`day`/`week`/`month`）或板流周期（`today`/`5d`/`10d`） | K 线频率映射或板块资金周期。 |
| `adjustment` | `string` | 可选，默认 `'none'` | 仅接受 `"none"` | 复权口径，仅不复权。 |
| `aftime` | `string \| null` | 可选，默认 `None` | 枚举：`"0"` / `"1"` | Wind 盘前/盘后成交标识。 |
| `issusp` | `string \| null` | 可选，默认 `None` | 枚举：`"0"` / `"1"` | Wind 停牌过滤标识。 |
| `afdate` | `string \| null` | 可选，默认 `None` | 日期字符串 | Wind 复权基准日期。 |
| `count` | `integer \| null` | 可选，默认 `None` | 整数 `-999..999` | 近端样本或 Wind 条数限制。 |

#### 返回字段（get_stock_kline）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `asset` | `string` | 规范代码 | 沪深 A 股规范代码（美股返回 OpenBB ticker）。 |
| `date` | `string` | `YYYY-MM-DD` | 交易日期。 |
| `open` / `high` / `low` / `close` | `number` | A 股 `CNY/股`；美股原值 | 开、高、低、收价格（不复权）。 |
| `volume` | `number` | A 股 `股`；美股原值 | 成交量。 |
| `turnover` | `number \| null` | A 股 `CNY（元）` | 成交额（部分外部日线源不含此列）。 |
| `adjustment` | `string` | `"none"` | 显式标注不复权。 |

#### 调用示例（get_stock_kline）

```json
{
  "name": "get_stock_kline",
  "arguments": {
    "request_id": "get-stock-kline-001",
    "asset": "600519.SH",
    "start_date": "2026-11-10",
    "end_date": "2026-11-13"
  }
}
```

#### 底层已接入数据源（get_stock_kline）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 1（A 股） | `tinysoft` | `CJ_KEY` + `cjpy` | 沪深 A 股历史日 K / 分钟 K | `date`, `open`, `high`, `low`, `close`, `volume`, `turnover`, `turnover_rate_pct` | 需有效天软账户。 |
| 2（A 股） | `wind` | 本机 Wind Excel | 沪深 A 股历史日 K | `date`, `open`, `high`, `low`, `close`, `volume`, `turnover` | 单次最多 60 自然日；无会话时跳过。 |
| 3（A 股） | `ext_finance_mcp` | 金融 MCP Bearer 令牌 | 沪深 A 股历史日 K | `date`, `open`, `high`, `low`, `close`, `volume`, `turnover` | 单次最多 367 自然日；复权与 PIT 未认证。 |
| 4（A 股） | `akshare` | 免费 + `akshare` SDK | 沪深 A 股历史日 K | `date`, `open`, `high`, `low`, `close`, `volume`, `turnover`, `turnover_rate_pct` | 受上游公开口限流影响。 |
| 5（A 股） | `baostock` | 免费 + `baostock` SDK | 沪深 A 股历史日 K | `date`, `open`, `high`, `low`, `close`, `volume`, `turnover`, `turnover_rate_pct` | 偶发连接超时（12s 预算）。 |
| 独立（美股） | `openbb` | `RWB_OPENBB_PYTHON` | 美股 `.US` 日 K（`cboe`） | `date`, `open`, `high`, `low`, `close`, `volume` | 独立子进程（8–10s）；币种与 PIT 未认证。 |
| 专用 | `ext_sina` / `ext_tencent` | 公开接口 | `sina_recent` / `tencent_qfq_recent` | 近端日线或腾讯 `qfqday` | 仅单股近端样本；复权锚点未认证。 |

---

### get_stock_quote

```python
get_stock_quote(
    request_id: str,
    assets: list[str] | None = None,
    windcode: str | None = None,
    begin: str | None = None,
    end: str | None = None,
    exchange: Literal['ALL', 'SH', 'SZ', 'BJ'] | None = None,
    board: Literal['all', 'main', 'chinext', 'star', 'bse'] | None = None,
    page: int | None = None,
    fields: list[Literal['price', 'change_pct', 'volume', 'turnover', 'pe_ttm', 'pb', 'total_shares']] = ['price'],
    view: Literal['snapshot', 'sina_source'] = 'snapshot',
) -> dict
```

默认 snapshot 取最多 20 只沪深 A 股标准行情或按交易所/板块分页快照；传 begin/end 取分钟线（market_intraday）；sina_source 取单股新浪原生报价文本。 具体数据源与凭据约束见下方「底层已接入数据源」。

#### 输入参数（get_stock_quote）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识；同键同参复用原查询，改参拒绝。 |
| `assets` | `list[str] \| null` | 条件必填（默认 `None`） | 长度 `1..20`、不重复的证券代码列表 | 批量查询的证券代码列表。 |
| `windcode` | `string \| null` | 条件必填（默认 `None`） | 单只规范代码，禁止逗号或空格拼接多代码 | Wind 规范证券/指数/基金/债券代码（如 `600519.SH`）。 |
| `begin` | `string \| null` | 可选，默认 `None` | 时间戳/日期字符串 | 分时或分钟行情起始时间，须与 `end` 成对提供。 |
| `end` | `string \| null` | 可选，默认 `None` | 时间戳/日期字符串 | 分时或分钟行情截止时间，须与 `begin` 成对提供。 |
| `exchange` | `string \| null` | 可选，默认 `None` | 枚举：`"ALL"` / `"SH"` / `"SZ"` / `"BJ"` | 按交易所筛选标的池。 |
| `board` | `string \| null` | 可选，默认 `None` | 枚举：`"all"` / `"main"` / `"chinext"` / `"star"` / `"bse"` | 按上市板块筛选标的池。 |
| `page` | `integer \| null` | 可选，默认 `None` | 整数 `1..9999` | 分页页码（从 1 开始）；翻页须用新的 `request_id`。 |
| `fields` | `list[str] \| null` | 可选，默认 `['price']` | 受支持的标准化行情字段列表 | 请求返回的快照字段子集。 |
| `view` | `string` | 可选，默认 `'snapshot'` | 工具允许的视图枚举 | 选择标准化视图或原生供应商样本视图。 |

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
    "request_id": "get-stock-quote-001",
    "assets": [
      "600519.SH",
      "000001.SZ"
    ],
    "fields": [
      "price",
      "change_pct",
      "turnover"
    ]
  }
}
```

#### 底层已接入数据源（get_stock_quote）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 1 | `tinysoft` | `CJ_KEY` + `cjpy` | 单只沪深 A 股快照/分时 | `price`, `change_pct`, `volume`, `turnover`, `pe_ttm`, `pb`, `total_shares` | 快照仅支持单股；多股自动跳过。 |
| 2 | `wind` | 本机 Wind Excel | 1–20 只沪深 A 股 / 盘中 | `price`（映射 `close`）, `pe_ttm`, `pb`, `total_shares` | 不提供成交额 `turnover`。 |
| 4 | `akshare` | 免费 + `akshare` SDK | 1–20 只沪深 A 股 | `price`, `change_pct`, `volume`, `turnover` | 取最近日线报价，非逐笔实时。 |
| 5（池分页） | `eastmoney_market` | 免费公开接口 | 沪深京股票池分页快照 | `code`, `name`, `price`, `change_pct`, `volume`, `amount`, `trade_status` | 按 `exchange`/`board`/`page` 过滤时直连东财市场池。 |
| 专用 | `ext_sina` | 公开接口 | `sina_source` | `text` | 单股原生报价文本，GBK 编码。 |

---

### get_stock_basicinfo

```python
get_stock_basicinfo(
    request_id: str,
    question: str | None = None,
    lang: Literal['中文', 'English'] = '中文',
    windcode: str | None = None,
    asset: str | None = None,
    code: str | None = None,
    dataset: str | None = None,
    start_date: str | None = None,
    end_date: str | None = None,
    periods: list[str] | None = None,
    statements: list[str] | None = None,
) -> dict
```

获取股票基本档案、上市板块与东财 F10 概况，支持结构化代码或自然语言提问（未配置供应商时显式不可用）。 具体数据源与凭据约束见下方「底层已接入数据源」。

#### 输入参数（get_stock_basicinfo）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识；同键同参复用原查询，改参拒绝。 |
| `question` | `string \| null` | 可选，默认 `None` | 长度 `<= 500` 非空字符串 | 自然语言筛选/查询条件；仅路由至已配置的 `wind` / `ext_finance_mcp` 适配器，未配置时拒绝。 |
| `lang` | `string` | 可选，默认 `'中文'` | 枚举：`"中文"` / `"English"`（部分工具含 `"CNS"` / `"ENS"`） | 自然语言查询或返回语言设置。 |
| `windcode` | `string \| null` | 条件必填（默认 `None`） | 单只规范代码，禁止逗号或空格拼接多代码 | Wind 规范证券/指数/基金/债券代码（如 `600519.SH`）。 |
| `asset` | `string \| null` | 条件必填（默认 `None`） | 沪深 `^[0-9]{6}\.(SH\|SZ)$` 或美股 `*.US`（视工具） | 单个规范证券代码，如 `600519.SH`。 |
| `code` | `string \| null` | 条件必填（默认 `None`） | 6 位数字代码（基金/东财代码）或规范代码 | 证券或基金代码（如 `110022`）。 |
| `dataset` | `string \| null` | 条件必填（默认 `None`） | 各工具允许的子数据集枚举（长度 `<= 64`） | 指定要读取的数据集切片。 |
| `start_date` | `string \| null` | 条件必填（默认 `None`） | ISO 日期 `YYYY-MM-DD`（或 `yyyyMMdd`） | 起始日期（含），须满足 `start_date <= end_date`。 |
| `end_date` | `string \| null` | 条件必填（默认 `None`） | ISO 日期 `YYYY-MM-DD`（或 `yyyyMMdd`） | 截止日期（含）。 |
| `periods` | `list[str] \| int \| null` | 可选，默认 `None` | 报告期字符串列表或整数期数 | 财务报告期或返回期数上限。 |
| `statements` | `list[str] \| null` | 可选，默认 `None` | 报表类别名称列表 | 指定财务报表类型（如 `indicators`）。 |

#### 返回字段（get_stock_basicinfo）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | 查询 ID | 提交后用 `rwb_datahub_status` 读取冻结行与清单（HTTP `/tools/{tool_name}/execute` 直接返回 `rows`）。 |
| `manifest.fields` | `object` | 依 `source` 与 `dataset` 声明 | 返回每一列的单位、币种及口径字典，未知项保持 `null`。 |
| `as_of` / `retrieved_at` | `string \| null` | ISO 8601 | 源观测/截止日期与实际取得时间（不自动代表 PIT）。 |
| `limitations` / `missing` | `list[str]` | 状态清单 | 如实记录缺口、采样截断或权限不足原因。 |

#### 调用示例（get_stock_basicinfo）

```json
{
  "name": "get_stock_basicinfo",
  "arguments": {
    "request_id": "get-stock-basicinfo-001",
    "asset": "600519.SH"
  }
}
```

#### 底层已接入数据源（get_stock_basicinfo）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 1 | `tinysoft` | `CJ_KEY` + `cjpy` | A 股档案（`profile`） | 公司基础档案字段 | 需有效天软配置。 |
| 2 | `wind` | 本机 Wind Excel | A 股基本档案（`basicinfo`） | 证券代码、简称、上市板块等 | 需本机 Wind 会话。 |
| 专用 | `ext_eastmoney` | 免费公开接口 | 东财 F10 概况与经营要点 | `ORG_PROFILE`, `KEYWORD`, `MAINPOINT_CONTENT` | 当前快照，历史 PIT 未认证。 |

---

### get_stock_fundamentals

```python
get_stock_fundamentals(
    request_id: str,
    question: str | None = None,
    lang: Literal['中文', 'English'] = '中文',
    windcode: str | None = None,
    asset: str | None = None,
    code: str | None = None,
    dataset: str | None = None,
    start_date: str | None = None,
    end_date: str | None = None,
    periods: list[str] | None = None,
    statements: list[str] | None = None,
) -> dict
```

获取股票多期财务基本面与业绩指标，支持结构化参数或自然语言提问。 具体数据源与凭据约束见下方「底层已接入数据源」。

#### 输入参数（get_stock_fundamentals）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识；同键同参复用原查询，改参拒绝。 |
| `question` | `string \| null` | 可选，默认 `None` | 长度 `<= 500` 非空字符串 | 自然语言筛选/查询条件；仅路由至已配置的 `wind` / `ext_finance_mcp` 适配器，未配置时拒绝。 |
| `lang` | `string` | 可选，默认 `'中文'` | 枚举：`"中文"` / `"English"`（部分工具含 `"CNS"` / `"ENS"`） | 自然语言查询或返回语言设置。 |
| `windcode` | `string \| null` | 条件必填（默认 `None`） | 单只规范代码，禁止逗号或空格拼接多代码 | Wind 规范证券/指数/基金/债券代码（如 `600519.SH`）。 |
| `asset` | `string \| null` | 条件必填（默认 `None`） | 沪深 `^[0-9]{6}\.(SH\|SZ)$` 或美股 `*.US`（视工具） | 单个规范证券代码，如 `600519.SH`。 |
| `code` | `string \| null` | 条件必填（默认 `None`） | 6 位数字代码（基金/东财代码）或规范代码 | 证券或基金代码（如 `110022`）。 |
| `dataset` | `string \| null` | 条件必填（默认 `None`） | 各工具允许的子数据集枚举（长度 `<= 64`） | 指定要读取的数据集切片。 |
| `start_date` | `string \| null` | 条件必填（默认 `None`） | ISO 日期 `YYYY-MM-DD`（或 `yyyyMMdd`） | 起始日期（含），须满足 `start_date <= end_date`。 |
| `end_date` | `string \| null` | 条件必填（默认 `None`） | ISO 日期 `YYYY-MM-DD`（或 `yyyyMMdd`） | 截止日期（含）。 |
| `periods` | `list[str] \| int \| null` | 可选，默认 `None` | 报告期字符串列表或整数期数 | 财务报告期或返回期数上限。 |
| `statements` | `list[str] \| null` | 可选，默认 `None` | 报表类别名称列表 | 指定财务报表类型（如 `indicators`）。 |

#### 返回字段（get_stock_fundamentals）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | 查询 ID | 提交后用 `rwb_datahub_status` 读取冻结行与清单（HTTP `/tools/{tool_name}/execute` 直接返回 `rows`）。 |
| `manifest.fields` | `object` | 依 `source` 与 `dataset` 声明 | 返回每一列的单位、币种及口径字典，未知项保持 `null`。 |
| `as_of` / `retrieved_at` | `string \| null` | ISO 8601 | 源观测/截止日期与实际取得时间（不自动代表 PIT）。 |
| `limitations` / `missing` | `list[str]` | 状态清单 | 如实记录缺口、采样截断或权限不足原因。 |

#### 调用示例（get_stock_fundamentals）

```json
{
  "name": "get_stock_fundamentals",
  "arguments": {
    "request_id": "get-stock-fundamentals-001",
    "asset": "600519.SH"
  }
}
```

#### 底层已接入数据源（get_stock_fundamentals）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 1 | `tinysoft` / `wind` / `akshare` | 依账号配置 | 对应市场与标的 | 依 `manifest.fields` 声明 | 未配置或无匹配源时明确返回可用性错误，不补造数据。 |

---

### get_stock_equity_holders

```python
get_stock_equity_holders(
    request_id: str,
    asset: str | None = None,
    windcode: str | None = None,
    code: str | None = None,
    dataset: Literal['latest_count', 'count_history', 'latest_top10_summary', 'latest_top10_details', 'historical_top10_free_float'] | None = None,
    page: int | None = None,
    question: str | None = None,
    lang: Literal['中文', 'English'] = '中文',
) -> dict
```

获取股东户数、最新前十名股东或历史前十大流通股东；支持自然语言提问。 具体数据源与凭据约束见下方「底层已接入数据源」。

#### 输入参数（get_stock_equity_holders）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识；同键同参复用原查询，改参拒绝。 |
| `asset` | `string \| null` | 条件必填（默认 `None`） | 沪深 `^[0-9]{6}\.(SH\|SZ)$` 或美股 `*.US`（视工具） | 单个规范证券代码，如 `600519.SH`。 |
| `windcode` | `string \| null` | 条件必填（默认 `None`） | 单只规范代码，禁止逗号或空格拼接多代码 | Wind 规范证券/指数/基金/债券代码（如 `600519.SH`）。 |
| `code` | `string \| null` | 条件必填（默认 `None`） | 6 位数字代码（基金/东财代码）或规范代码 | 证券或基金代码（如 `110022`）。 |
| `dataset` | `string \| null` | 条件必填（默认 `None`） | 各工具允许的子数据集枚举（长度 `<= 64`） | 指定要读取的数据集切片。 |
| `page` | `integer \| null` | 可选，默认 `None` | 整数 `1..9999` | 分页页码（从 1 开始）；翻页须用新的 `request_id`。 |
| `question` | `string \| null` | 可选，默认 `None` | 长度 `<= 500` 非空字符串 | 自然语言筛选/查询条件；仅路由至已配置的 `wind` / `ext_finance_mcp` 适配器，未配置时拒绝。 |
| `lang` | `string` | 可选，默认 `'中文'` | 枚举：`"中文"` / `"English"`（部分工具含 `"CNS"` / `"ENS"`） | 自然语言查询或返回语言设置。 |

#### 返回字段（get_stock_equity_holders）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | 查询 ID | 提交后用 `rwb_datahub_status` 读取冻结行与清单（HTTP `/tools/{tool_name}/execute` 直接返回 `rows`）。 |
| `manifest.fields` | `object` | 依 `source` 与 `dataset` 声明 | 返回每一列的单位、币种及口径字典，未知项保持 `null`。 |
| `as_of` / `retrieved_at` | `string \| null` | ISO 8601 | 源观测/截止日期与实际取得时间（不自动代表 PIT）。 |
| `limitations` / `missing` | `list[str]` | 状态清单 | 如实记录缺口、采样截断或权限不足原因。 |

#### 调用示例（get_stock_equity_holders）

```json
{
  "name": "get_stock_equity_holders",
  "arguments": {
    "request_id": "get-stock-equity-holders-001",
    "asset": "600519.SH",
    "dataset": "count_history",
    "page": 1
  }
}
```

#### 底层已接入数据源（get_stock_equity_holders）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 专用 | `wind` | 本机 Wind Excel | 最新股东户数（`latest_count`） | 股东户数 | 仅最新快照。 |
| 专用 | `tinysoft` | `CJ_KEY` + `cjpy` | 最新前十名股东（`latest_top10_*`） | `report_date`, `rank`, `holder_name`, `hold_shares`, `hold_ratio` | 仅最新报告期。 |
| 专用 | `ext_eastmoney` | 公开接口 | 历史股东户数及流通前十名 | `HOLDER_NUM`, `HOLD_NOTICE_DATE`, `HOLDER_NAME`, `HOLD_NUM` | 每页最多 20 行。 |

---

### get_stock_events

```python
get_stock_events(
    request_id: str,
    question: str | None = None,
    lang: Literal['中文', 'English'] = '中文',
    windcode: str | None = None,
    asset: str | None = None,
    code: str | None = None,
    dataset: str | None = None,
    start_date: str | None = None,
    end_date: str | None = None,
    periods: list[str] | None = None,
    statements: list[str] | None = None,
) -> dict
```

获取停复牌、分红送转等股票事件数据（需已配置对应供应商）。 具体数据源与凭据约束见下方「底层已接入数据源」。

#### 输入参数（get_stock_events）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识；同键同参复用原查询，改参拒绝。 |
| `question` | `string \| null` | 可选，默认 `None` | 长度 `<= 500` 非空字符串 | 自然语言筛选/查询条件；仅路由至已配置的 `wind` / `ext_finance_mcp` 适配器，未配置时拒绝。 |
| `lang` | `string` | 可选，默认 `'中文'` | 枚举：`"中文"` / `"English"`（部分工具含 `"CNS"` / `"ENS"`） | 自然语言查询或返回语言设置。 |
| `windcode` | `string \| null` | 条件必填（默认 `None`） | 单只规范代码，禁止逗号或空格拼接多代码 | Wind 规范证券/指数/基金/债券代码（如 `600519.SH`）。 |
| `asset` | `string \| null` | 条件必填（默认 `None`） | 沪深 `^[0-9]{6}\.(SH\|SZ)$` 或美股 `*.US`（视工具） | 单个规范证券代码，如 `600519.SH`。 |
| `code` | `string \| null` | 条件必填（默认 `None`） | 6 位数字代码（基金/东财代码）或规范代码 | 证券或基金代码（如 `110022`）。 |
| `dataset` | `string \| null` | 条件必填（默认 `None`） | 各工具允许的子数据集枚举（长度 `<= 64`） | 指定要读取的数据集切片。 |
| `start_date` | `string \| null` | 条件必填（默认 `None`） | ISO 日期 `YYYY-MM-DD`（或 `yyyyMMdd`） | 起始日期（含），须满足 `start_date <= end_date`。 |
| `end_date` | `string \| null` | 条件必填（默认 `None`） | ISO 日期 `YYYY-MM-DD`（或 `yyyyMMdd`） | 截止日期（含）。 |
| `periods` | `list[str] \| int \| null` | 可选，默认 `None` | 报告期字符串列表或整数期数 | 财务报告期或返回期数上限。 |
| `statements` | `list[str] \| null` | 可选，默认 `None` | 报表类别名称列表 | 指定财务报表类型（如 `indicators`）。 |

#### 返回字段（get_stock_events）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | 查询 ID | 提交后用 `rwb_datahub_status` 读取冻结行与清单（HTTP `/tools/{tool_name}/execute` 直接返回 `rows`）。 |
| `manifest.fields` | `object` | 依 `source` 与 `dataset` 声明 | 返回每一列的单位、币种及口径字典，未知项保持 `null`。 |
| `as_of` / `retrieved_at` | `string \| null` | ISO 8601 | 源观测/截止日期与实际取得时间（不自动代表 PIT）。 |
| `limitations` / `missing` | `list[str]` | 状态清单 | 如实记录缺口、采样截断或权限不足原因。 |

#### 调用示例（get_stock_events）

```json
{
  "name": "get_stock_events",
  "arguments": {
    "request_id": "get-stock-events-001",
    "asset": "600519.SH"
  }
}
```

#### 底层已接入数据源（get_stock_events）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 1 | `tinysoft` / `wind` / `akshare` | 依账号配置 | 对应市场与标的 | 依 `manifest.fields` 声明 | 未配置或无匹配源时明确返回可用性错误，不补造数据。 |

---

### get_stock_technicals

```python
get_stock_technicals(
    request_id: str,
    question: str | None = None,
    lang: Literal['中文', 'English'] = '中文',
    windcode: str | None = None,
    asset: str | None = None,
    code: str | None = None,
    dataset: str | None = None,
    start_date: str | None = None,
    end_date: str | None = None,
    periods: list[str] | None = None,
    statements: list[str] | None = None,
) -> dict
```

获取股票资金流向与技术面统计数据。 具体数据源与凭据约束见下方「底层已接入数据源」。

#### 输入参数（get_stock_technicals）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识；同键同参复用原查询，改参拒绝。 |
| `question` | `string \| null` | 可选，默认 `None` | 长度 `<= 500` 非空字符串 | 自然语言筛选/查询条件；仅路由至已配置的 `wind` / `ext_finance_mcp` 适配器，未配置时拒绝。 |
| `lang` | `string` | 可选，默认 `'中文'` | 枚举：`"中文"` / `"English"`（部分工具含 `"CNS"` / `"ENS"`） | 自然语言查询或返回语言设置。 |
| `windcode` | `string \| null` | 条件必填（默认 `None`） | 单只规范代码，禁止逗号或空格拼接多代码 | Wind 规范证券/指数/基金/债券代码（如 `600519.SH`）。 |
| `asset` | `string \| null` | 条件必填（默认 `None`） | 沪深 `^[0-9]{6}\.(SH\|SZ)$` 或美股 `*.US`（视工具） | 单个规范证券代码，如 `600519.SH`。 |
| `code` | `string \| null` | 条件必填（默认 `None`） | 6 位数字代码（基金/东财代码）或规范代码 | 证券或基金代码（如 `110022`）。 |
| `dataset` | `string \| null` | 条件必填（默认 `None`） | 各工具允许的子数据集枚举（长度 `<= 64`） | 指定要读取的数据集切片。 |
| `start_date` | `string \| null` | 条件必填（默认 `None`） | ISO 日期 `YYYY-MM-DD`（或 `yyyyMMdd`） | 起始日期（含），须满足 `start_date <= end_date`。 |
| `end_date` | `string \| null` | 条件必填（默认 `None`） | ISO 日期 `YYYY-MM-DD`（或 `yyyyMMdd`） | 截止日期（含）。 |
| `periods` | `list[str] \| int \| null` | 可选，默认 `None` | 报告期字符串列表或整数期数 | 财务报告期或返回期数上限。 |
| `statements` | `list[str] \| null` | 可选，默认 `None` | 报表类别名称列表 | 指定财务报表类型（如 `indicators`）。 |

#### 返回字段（get_stock_technicals）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | 查询 ID | 提交后用 `rwb_datahub_status` 读取冻结行与清单（HTTP `/tools/{tool_name}/execute` 直接返回 `rows`）。 |
| `manifest.fields` | `object` | 依 `source` 与 `dataset` 声明 | 返回每一列的单位、币种及口径字典，未知项保持 `null`。 |
| `as_of` / `retrieved_at` | `string \| null` | ISO 8601 | 源观测/截止日期与实际取得时间（不自动代表 PIT）。 |
| `limitations` / `missing` | `list[str]` | 状态清单 | 如实记录缺口、采样截断或权限不足原因。 |

#### 调用示例（get_stock_technicals）

```json
{
  "name": "get_stock_technicals",
  "arguments": {
    "request_id": "get-stock-technicals-001",
    "asset": "600519.SH"
  }
}
```

#### 底层已接入数据源（get_stock_technicals）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 1 | `akshare` | 免费 + `akshare` SDK | 东财个股资金流 | 日期及主力/分档净流入额与占比 | 受上游限流影响。 |
| 2 | `wind` | 本机 Wind Excel | 沪深资金流 | 资金流指标 | 受 Excel 会话与区间限制。 |

---

### get_risk_metrics

```python
get_risk_metrics(
    request_id: str,
    question: str | None = None,
    lang: Literal['中文', 'English'] = '中文',
    windcode: str | None = None,
    asset: str | None = None,
    code: str | None = None,
    dataset: str | None = None,
    start_date: str | None = None,
    end_date: str | None = None,
    periods: list[str] | None = None,
    statements: list[str] | None = None,
) -> dict
```

获取股票波动率、回撤、Beta 等风险度量（需已配置供应商或风险适配器）。 具体数据源与凭据约束见下方「底层已接入数据源」。

#### 输入参数（get_risk_metrics）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识；同键同参复用原查询，改参拒绝。 |
| `question` | `string \| null` | 可选，默认 `None` | 长度 `<= 500` 非空字符串 | 自然语言筛选/查询条件；仅路由至已配置的 `wind` / `ext_finance_mcp` 适配器，未配置时拒绝。 |
| `lang` | `string` | 可选，默认 `'中文'` | 枚举：`"中文"` / `"English"`（部分工具含 `"CNS"` / `"ENS"`） | 自然语言查询或返回语言设置。 |
| `windcode` | `string \| null` | 条件必填（默认 `None`） | 单只规范代码，禁止逗号或空格拼接多代码 | Wind 规范证券/指数/基金/债券代码（如 `600519.SH`）。 |
| `asset` | `string \| null` | 条件必填（默认 `None`） | 沪深 `^[0-9]{6}\.(SH\|SZ)$` 或美股 `*.US`（视工具） | 单个规范证券代码，如 `600519.SH`。 |
| `code` | `string \| null` | 条件必填（默认 `None`） | 6 位数字代码（基金/东财代码）或规范代码 | 证券或基金代码（如 `110022`）。 |
| `dataset` | `string \| null` | 条件必填（默认 `None`） | 各工具允许的子数据集枚举（长度 `<= 64`） | 指定要读取的数据集切片。 |
| `start_date` | `string \| null` | 条件必填（默认 `None`） | ISO 日期 `YYYY-MM-DD`（或 `yyyyMMdd`） | 起始日期（含），须满足 `start_date <= end_date`。 |
| `end_date` | `string \| null` | 条件必填（默认 `None`） | ISO 日期 `YYYY-MM-DD`（或 `yyyyMMdd`） | 截止日期（含）。 |
| `periods` | `list[str] \| int \| null` | 可选，默认 `None` | 报告期字符串列表或整数期数 | 财务报告期或返回期数上限。 |
| `statements` | `list[str] \| null` | 可选，默认 `None` | 报表类别名称列表 | 指定财务报表类型（如 `indicators`）。 |

#### 返回字段（get_risk_metrics）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | 查询 ID | 提交后用 `rwb_datahub_status` 读取冻结行与清单（HTTP `/tools/{tool_name}/execute` 直接返回 `rows`）。 |
| `manifest.fields` | `object` | 依 `source` 与 `dataset` 声明 | 返回每一列的单位、币种及口径字典，未知项保持 `null`。 |
| `as_of` / `retrieved_at` | `string \| null` | ISO 8601 | 源观测/截止日期与实际取得时间（不自动代表 PIT）。 |
| `limitations` / `missing` | `list[str]` | 状态清单 | 如实记录缺口、采样截断或权限不足原因。 |

#### 调用示例（get_risk_metrics）

```json
{
  "name": "get_risk_metrics",
  "arguments": {
    "request_id": "get-risk-metrics-001",
    "asset": "600519.SH"
  }
}
```

#### 底层已接入数据源（get_risk_metrics）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 1 | `tinysoft` / `wind` / `akshare` | 依账号配置 | 对应市场与标的 | 依 `manifest.fields` 声明 | 未配置或无匹配源时明确返回可用性错误，不补造数据。 |

---

### get_stock_financials

```python
get_stock_financials(
    request_id: str,
    asset: str,
    dataset: Literal['summary', 'income_statement', 'balance_sheet', 'profitability', 'cash_flow', 'ratios', 'financial_highlights'],
    periods: list[str] | int | None = None,
    period: Literal['annual', 'quarter'] = 'annual',
    page: int | None = None,
) -> dict
```

获取 A 股或美股财务数据。financial_highlights 通过 external_data 取东财沪深 A 股主要指标原生分页，接受 page，禁传 period 或 periods。 具体数据源与凭据约束见下方「底层已接入数据源」。

#### 输入参数（get_stock_financials）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识；同键同参复用原查询，改参拒绝。 |
| `asset` | `string \| null` | 必填 | 沪深 `^[0-9]{6}\.(SH\|SZ)$` 或美股 `*.US`（视工具） | 单个规范证券代码，如 `600519.SH`。 |
| `dataset` | `string \| null` | 必填 | 各工具允许的子数据集枚举（长度 `<= 64`） | 指定要读取的数据集切片。 |
| `periods` | `list[str] \| int \| null` | 可选，默认 `None` | 报告期字符串列表或整数期数 | 财务报告期或返回期数上限。 |
| `period` | `string \| null` | 可选，默认 `'annual'` | Wind 周期代码（`1`..`15`/`day`/`week`/`month`）或板流周期（`today`/`5d`/`10d`） | K 线频率映射或板块资金周期。 |
| `page` | `integer \| null` | 可选，默认 `None` | 整数 `1..9999` | 分页页码（从 1 开始）；翻页须用新的 `request_id`。 |

#### 返回字段（get_stock_financials）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | 查询 ID | 提交后用 `rwb_datahub_status` 读取冻结行与清单（HTTP `/tools/{tool_name}/execute` 直接返回 `rows`）。 |
| `manifest.fields` | `object` | 依 `source` 与 `dataset` 声明 | 返回每一列的单位、币种及口径字典，未知项保持 `null`。 |
| `as_of` / `retrieved_at` | `string \| null` | ISO 8601 | 源观测/截止日期与实际取得时间（不自动代表 PIT）。 |
| `limitations` / `missing` | `list[str]` | 状态清单 | 如实记录缺口、采样截断或权限不足原因。 |

#### 调用示例（get_stock_financials）

```json
{
  "name": "get_stock_financials",
  "arguments": {
    "request_id": "get-stock-financials-001",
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
| 1（摘要） | `tinysoft` | `CJ_KEY` + `cjpy` | A 股财务摘要 | `report_period`, `revenue`, `net_profit`, `eps`, `roe` | 仅摘要，非完整三大表。 |
| 2（摘要） | `wind` | 本机 Wind Excel | A 股财务摘要 | `revenue`, `net_profit`, `eps`, `roe` | 仅支持最新或单期。 |
| 专用 | `akshare` / `baostock` | 免费 SDK | 新浪利润表 / 季末盈利与现金流比率 | 各自原生字段 | 现金流仅原生比率，不可当作元。 |
| 独立（美股） | `openbb` | `RWB_OPENBB_PYTHON` | 美股 `.US` 四类基本面 | `equity_income`/`balance`/`cash`/`ratios` | 币种与 PIT 未认证；约 8–10s。 |
| 专用 | `ext_eastmoney` | 免费公开接口 | `financial_highlights` | `REPORTDATE`、营收、归母净利、ROE | 每页最多 20 行。 |

---

### get_stock_market_snapshot

```python
get_stock_market_snapshot(
    request_id: str,
    page: int = 1,
) -> dict
```

分页获取新浪沪深 A 股全市场行情快照的原生字段。 具体数据源与凭据约束见下方「底层已接入数据源」。

#### 输入参数（get_stock_market_snapshot）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识；同键同参复用原查询，改参拒绝。 |
| `page` | `integer \| null` | 可选，默认 `1` | 整数 `1..9999` | 分页页码（从 1 开始）；翻页须用新的 `request_id`。 |

#### 返回字段（get_stock_market_snapshot）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | 查询 ID | 提交后用 `rwb_datahub_status` 读取冻结行与清单（HTTP `/tools/{tool_name}/execute` 直接返回 `rows`）。 |
| `manifest.fields` | `object` | 依 `source` 与 `dataset` 声明 | 返回每一列的单位、币种及口径字典，未知项保持 `null`。 |
| `as_of` / `retrieved_at` | `string \| null` | ISO 8601 | 源观测/截止日期与实际取得时间（不自动代表 PIT）。 |
| `limitations` / `missing` | `list[str]` | 状态清单 | 如实记录缺口、采样截断或权限不足原因。 |

#### 调用示例（get_stock_market_snapshot）

```json
{
  "name": "get_stock_market_snapshot",
  "arguments": {
    "request_id": "get-stock-market-snapshot-001",
    "page": 1
  }
}
```

#### 底层已接入数据源（get_stock_market_snapshot）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 固定 | `ext_sina` | 公开接口 | 沪深 A 股全市场列表 | `symbol`, `name`, `trade`, `nmc`, `mktcap` | 每页最多 100 行，`nmc`/`mktcap` 为万元。 |

---

### get_stock_limit_up_pool

```python
get_stock_limit_up_pool(
    request_id: str,
    date: str,
) -> dict
```

获取指定交易日的东财沪深 A 股涨停池。 具体数据源与凭据约束见下方「底层已接入数据源」。

#### 输入参数（get_stock_limit_up_pool）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识；同键同参复用原查询，改参拒绝。 |
| `date` | `string` | 必填 | ISO 日期 `YYYY-MM-DD` | 目标交易日期。 |

#### 返回字段（get_stock_limit_up_pool）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | 查询 ID | 提交后用 `rwb_datahub_status` 读取冻结行与清单（HTTP `/tools/{tool_name}/execute` 直接返回 `rows`）。 |
| `manifest.fields` | `object` | 依 `source` 与 `dataset` 声明 | 返回每一列的单位、币种及口径字典，未知项保持 `null`。 |
| `as_of` / `retrieved_at` | `string \| null` | ISO 8601 | 源观测/截止日期与实际取得时间（不自动代表 PIT）。 |
| `limitations` / `missing` | `list[str]` | 状态清单 | 如实记录缺口、采样截断或权限不足原因。 |

#### 调用示例（get_stock_limit_up_pool）

```json
{
  "name": "get_stock_limit_up_pool",
  "arguments": {
    "request_id": "get-stock-limit-up-pool-001",
    "date": "2026-11-30"
  }
}
```

#### 底层已接入数据源（get_stock_limit_up_pool）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 固定 | `ext_eastmoney` | 公开接口 | 指定交易日涨停池 | `p`, `lbc` 等原生字段 | 单页最多 400 行，`p` 为元×1000。 |

---

### get_stock_billboard

```python
get_stock_billboard(
    request_id: str,
    asset: str,
    page: int = 1,
) -> dict
```

按证券分页获取东财个股龙虎榜的上榜日期、原因和交易金额。 具体数据源与凭据约束见下方「底层已接入数据源」。

#### 输入参数（get_stock_billboard）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识；同键同参复用原查询，改参拒绝。 |
| `asset` | `string \| null` | 必填 | 沪深 `^[0-9]{6}\.(SH\|SZ)$` 或美股 `*.US`（视工具） | 单个规范证券代码，如 `600519.SH`。 |
| `page` | `integer \| null` | 可选，默认 `1` | 整数 `1..9999` | 分页页码（从 1 开始）；翻页须用新的 `request_id`。 |

#### 返回字段（get_stock_billboard）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | 查询 ID | 提交后用 `rwb_datahub_status` 读取冻结行与清单（HTTP `/tools/{tool_name}/execute` 直接返回 `rows`）。 |
| `manifest.fields` | `object` | 依 `source` 与 `dataset` 声明 | 返回每一列的单位、币种及口径字典，未知项保持 `null`。 |
| `as_of` / `retrieved_at` | `string \| null` | ISO 8601 | 源观测/截止日期与实际取得时间（不自动代表 PIT）。 |
| `limitations` / `missing` | `list[str]` | 状态清单 | 如实记录缺口、采样截断或权限不足原因。 |

#### 调用示例（get_stock_billboard）

```json
{
  "name": "get_stock_billboard",
  "arguments": {
    "request_id": "get-stock-billboard-001",
    "asset": "002292.SZ",
    "page": 1
  }
}
```

#### 底层已接入数据源（get_stock_billboard）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 固定 | `ext_eastmoney` | 公开接口 | 沪深单股龙虎榜 | `TRADE_DATE`, `EXPLANATION`, `BILLBOARD_NET_AMT` | 每页最多 20 行。 |

---

### get_stock_company_profile

```python
get_stock_company_profile(
    request_id: str,
    asset: str,
    dataset: Literal['profile', 'operations'],
) -> dict
```

获取东财 F10 公司概况或东财归纳的经营要点。 具体数据源与凭据约束见下方「底层已接入数据源」。

#### 输入参数（get_stock_company_profile）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识；同键同参复用原查询，改参拒绝。 |
| `asset` | `string \| null` | 必填 | 沪深 `^[0-9]{6}\.(SH\|SZ)$` 或美股 `*.US`（视工具） | 单个规范证券代码，如 `600519.SH`。 |
| `dataset` | `string \| null` | 必填 | 各工具允许的子数据集枚举（长度 `<= 64`） | 指定要读取的数据集切片。 |

#### 返回字段（get_stock_company_profile）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | 查询 ID | 提交后用 `rwb_datahub_status` 读取冻结行与清单（HTTP `/tools/{tool_name}/execute` 直接返回 `rows`）。 |
| `manifest.fields` | `object` | 依 `source` 与 `dataset` 声明 | 返回每一列的单位、币种及口径字典，未知项保持 `null`。 |
| `as_of` / `retrieved_at` | `string \| null` | ISO 8601 | 源观测/截止日期与实际取得时间（不自动代表 PIT）。 |
| `limitations` / `missing` | `list[str]` | 状态清单 | 如实记录缺口、采样截断或权限不足原因。 |

#### 调用示例（get_stock_company_profile）

```json
{
  "name": "get_stock_company_profile",
  "arguments": {
    "request_id": "get-stock-company-profile-001",
    "asset": "002292.SZ",
    "dataset": "operations"
  }
}
```

#### 底层已接入数据源（get_stock_company_profile）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 1 | `tinysoft` | `CJ_KEY` + `cjpy` | A 股档案（`profile`） | 公司基础档案字段 | 需有效天软配置。 |
| 2 | `wind` | 本机 Wind Excel | A 股基本档案（`basicinfo`） | 证券代码、简称、上市板块等 | 需本机 Wind 会话。 |
| 专用 | `ext_eastmoney` | 免费公开接口 | 东财 F10 概况与经营要点 | `ORG_PROFILE`, `KEYWORD`, `MAINPOINT_CONTENT` | 当前快照，历史 PIT 未认证。 |

---

### get_stock_fund_flow

```python
get_stock_fund_flow(
    request_id: str,
    asset: str,
    start_date: str,
    end_date: str,
) -> dict
```

获取沪深个股资金流；起止相差少于 60 天。 具体数据源与凭据约束见下方「底层已接入数据源」。

#### 输入参数（get_stock_fund_flow）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识；同键同参复用原查询，改参拒绝。 |
| `asset` | `string \| null` | 必填 | 沪深 `^[0-9]{6}\.(SH\|SZ)$` 或美股 `*.US`（视工具） | 单个规范证券代码，如 `600519.SH`。 |
| `start_date` | `string \| null` | 必填 | ISO 日期 `YYYY-MM-DD`（或 `yyyyMMdd`） | 起始日期（含），须满足 `start_date <= end_date`。 |
| `end_date` | `string \| null` | 必填 | ISO 日期 `YYYY-MM-DD`（或 `yyyyMMdd`） | 截止日期（含）。 |

#### 返回字段（get_stock_fund_flow）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | 查询 ID | 提交后用 `rwb_datahub_status` 读取冻结行与清单（HTTP `/tools/{tool_name}/execute` 直接返回 `rows`）。 |
| `manifest.fields` | `object` | 依 `source` 与 `dataset` 声明 | 返回每一列的单位、币种及口径字典，未知项保持 `null`。 |
| `as_of` / `retrieved_at` | `string \| null` | ISO 8601 | 源观测/截止日期与实际取得时间（不自动代表 PIT）。 |
| `limitations` / `missing` | `list[str]` | 状态清单 | 如实记录缺口、采样截断或权限不足原因。 |

#### 调用示例（get_stock_fund_flow）

```json
{
  "name": "get_stock_fund_flow",
  "arguments": {
    "request_id": "get-stock-fund-flow-001",
    "asset": "600519.SH",
    "start_date": "2026-11-10",
    "end_date": "2026-11-20"
  }
}
```

#### 底层已接入数据源（get_stock_fund_flow）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 1 | `akshare` | 免费 + `akshare` SDK | 东财个股资金流 | 日期及主力/分档净流入额与占比 | 受上游限流影响。 |
| 2 | `wind` | 本机 Wind Excel | 沪深资金流 | 资金流指标 | 受 Excel 会话与区间限制。 |

---

### get_stock_margin_trading

```python
get_stock_margin_trading(
    request_id: str,
    asset: str,
    start_date: str,
    end_date: str,
) -> dict
```

获取沪深个股融资融券；起止相差少于 60 天。 具体数据源与凭据约束见下方「底层已接入数据源」。

#### 输入参数（get_stock_margin_trading）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识；同键同参复用原查询，改参拒绝。 |
| `asset` | `string \| null` | 必填 | 沪深 `^[0-9]{6}\.(SH\|SZ)$` 或美股 `*.US`（视工具） | 单个规范证券代码，如 `600519.SH`。 |
| `start_date` | `string \| null` | 必填 | ISO 日期 `YYYY-MM-DD`（或 `yyyyMMdd`） | 起始日期（含），须满足 `start_date <= end_date`。 |
| `end_date` | `string \| null` | 必填 | ISO 日期 `YYYY-MM-DD`（或 `yyyyMMdd`） | 截止日期（含）。 |

#### 返回字段（get_stock_margin_trading）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | 查询 ID | 提交后用 `rwb_datahub_status` 读取冻结行与清单（HTTP `/tools/{tool_name}/execute` 直接返回 `rows`）。 |
| `manifest.fields` | `object` | 依 `source` 与 `dataset` 声明 | 返回每一列的单位、币种及口径字典，未知项保持 `null`。 |
| `as_of` / `retrieved_at` | `string \| null` | ISO 8601 | 源观测/截止日期与实际取得时间（不自动代表 PIT）。 |
| `limitations` / `missing` | `list[str]` | 状态清单 | 如实记录缺口、采样截断或权限不足原因。 |

#### 调用示例（get_stock_margin_trading）

```json
{
  "name": "get_stock_margin_trading",
  "arguments": {
    "request_id": "get-stock-margin-trading-001",
    "asset": "600519.SH",
    "start_date": "2026-11-10",
    "end_date": "2026-11-20"
  }
}
```

#### 底层已接入数据源（get_stock_margin_trading）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 1 | `tinysoft` | `CJ_KEY` + `cjpy` | 沪深两融 | 日期、融资余额/买入额、融券余额/卖出量 | 起止相差少于 60 天。 |
| 2 | `wind` | 本机 Wind Excel | 沪深两融 | 两融指标 | 受 Excel 会话与区间限制。 |

---

### search_assets

```python
search_assets(
    request_id: str,
    query: str,
    asset_type: Literal['stock'] = 'stock',
    market: Literal['CN'] = 'CN',
) -> dict
```

按名称或代码查A股身份；当前不支持基金或指数身份检索，不是条件选股。 具体数据源与凭据约束见下方「底层已接入数据源」。

#### 输入参数（search_assets）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识；同键同参复用原查询，改参拒绝。 |
| `query` | `string \| null` | 必填 | 字符串（长度上限见模型，通常 `<= 128` 或 `<= 256`） | 证券代码、名称关键词或检索词。 |
| `asset_type` | `string` | 可选，默认 `'stock'` | 枚举：`"stock"` | 证券类别。 |
| `market` | `string` | 可选，默认 `'CN'` | 枚举：`"CN"` | 目标市场。 |

#### 返回字段（search_assets）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | 查询 ID | 提交后用 `rwb_datahub_status` 读取冻结行与清单（HTTP `/tools/{tool_name}/execute` 直接返回 `rows`）。 |
| `manifest.fields` | `object` | 依 `source` 与 `dataset` 声明 | 返回每一列的单位、币种及口径字典，未知项保持 `null`。 |
| `as_of` / `retrieved_at` | `string \| null` | ISO 8601 | 源观测/截止日期与实际取得时间（不自动代表 PIT）。 |
| `limitations` / `missing` | `list[str]` | 状态清单 | 如实记录缺口、采样截断或权限不足原因。 |

#### 调用示例（search_assets）

```json
{
  "name": "search_assets",
  "arguments": {
    "request_id": "search-assets-001",
    "query": "贵州茅台"
  }
}
```

#### 底层已接入数据源（search_assets）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 1 | `tinysoft` | `CJ_KEY` + `cjpy` | 沪深北 A 股目录 | `asset_id`, `code`, `name`, `market`, `asset_type` | 批量有界匹配。 |
| 2 | `akshare` | 免费 + `akshare` SDK | A 股目录 | `asset_id`, `code`, `name`, `market`, `asset_type` | 依赖公开列表。 |
| 3 | `baostock` | 免费 + `baostock` SDK | 沪深 A 股目录 | `asset_id`, `code`, `name`, `market`, `asset_type` | 仅沪深股票。 |
| 4 | `eastmoney_market` | 免费公开接口 | 沪深京股票池 | `asset`, `code`, `name`, `exchange`, `board` | 公开行情池检索。 |

---

### get_trading_calendar

```python
get_trading_calendar(
    request_id: str,
    market: Literal['CN'] = 'CN',
    start_date: str,
    end_date: str,
) -> dict
```

查询权威已发布的开市与休市日期，未知日历不能推断。 具体数据源与凭据约束见下方「底层已接入数据源」。

#### 输入参数（get_trading_calendar）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识；同键同参复用原查询，改参拒绝。 |
| `market` | `string` | 可选，默认 `'CN'` | 枚举：`"CN"` | 目标市场。 |
| `start_date` | `string \| null` | 必填 | ISO 日期 `YYYY-MM-DD`（或 `yyyyMMdd`） | 起始日期（含），须满足 `start_date <= end_date`。 |
| `end_date` | `string \| null` | 必填 | ISO 日期 `YYYY-MM-DD`（或 `yyyyMMdd`） | 截止日期（含）。 |

#### 返回字段（get_trading_calendar）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | 查询 ID | 提交后用 `rwb_datahub_status` 读取冻结行与清单（HTTP `/tools/{tool_name}/execute` 直接返回 `rows`）。 |
| `manifest.fields` | `object` | 依 `source` 与 `dataset` 声明 | 返回每一列的单位、币种及口径字典，未知项保持 `null`。 |
| `as_of` / `retrieved_at` | `string \| null` | ISO 8601 | 源观测/截止日期与实际取得时间（不自动代表 PIT）。 |
| `limitations` / `missing` | `list[str]` | 状态清单 | 如实记录缺口、采样截断或权限不足原因。 |

#### 调用示例（get_trading_calendar）

```json
{
  "name": "get_trading_calendar",
  "arguments": {
    "request_id": "get-trading-calendar-001",
    "start_date": "2026-11-01",
    "end_date": "2026-11-30"
  }
}
```

#### 底层已接入数据源（get_trading_calendar）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 1 | `tinysoft` | `CJ_KEY` + `cjpy` | CN 已发布交易日历 | `date`, `is_trading_day` | 仅已公布年份。 |
| 2 | `akshare` | 免费 + `akshare` SDK | CN 交易日历 | `date`, `is_trading_day` | 依赖公开日历。 |
| 3 | `baostock` | 免费 + `baostock` SDK | CN 交易日历 | `date`, `is_trading_day` | 历史与当年已公布日历。 |
| 4 | `eastmoney_market` | 免费公开接口 | CN 交易日集合 | `date`, `is_open` | 市场日历接口。 |

---

## `fund_data` · 基金数据

状态：`available` · 覆盖中国公募基金（6 位代码）净值、档案、分红、披露持仓（`eastmoney_fund`）及需要已配置基金供应商的筛选/指标/业绩/持有人/基金公司接口。

| 工具 | 一句话用途 |
| --- | --- |
| `search_funds` | 按条件或自然语言筛选基金池（需已配置对应基金供应商） |
| `get_fund_price_indicators` | 获取基金净值/二级市场行情截面指标（需已配置基金供应商） |
| `get_fund_kline` | 获取基金日线或历史净值走势（支持 6 位基金代码或 `windcode`） |
| `get_fund_quote` | 获取基金最新估值、净值快照或场内分钟行情 |
| `get_fund_info` | 获取基金基本档案、管理人/托管人与费率结构 |
| `get_fund_financials` | 获取基金单位净值、累计净值与分红拆分记录 |
| `get_fund_holdings` | 获取基金定期披露的重仓股票与持仓明细 |
| `get_fund_performance` | 获取基金阶段收益、业绩排名与风控表现（需已配置供应商） |
| `get_fund_holders` | 获取基金持有人户数与份额结构（需已配置供应商） |
| `get_fund_company_info` | 获取基金管理公司档案与管理规模信息（需已配置供应商） |
| `get_fund_detail` | 获取单只公募基金净值、档案、分红或已披露持仓 |

### search_funds

```python
search_funds(
    request_id: str,
    question: str | None = None,
    lang: Literal['中文', 'English'] = '中文',
    version: str | None = None,
    exchange: Literal['ALL', 'SH', 'SZ', 'BJ'] | None = None,
    board: Literal['all', 'main', 'chinext', 'star', 'bse'] | None = None,
    query: str | None = None,
    limit: int | None = None,
) -> dict
```

按条件或自然语言筛选基金池（需已配置对应基金供应商）。 具体数据源与凭据约束见下方「底层已接入数据源」。

#### 输入参数（search_funds）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识；同键同参复用原查询，改参拒绝。 |
| `question` | `string \| null` | 可选，默认 `None` | 长度 `<= 500` 非空字符串 | 自然语言筛选/查询条件；仅路由至已配置的 `wind` / `ext_finance_mcp` 适配器，未配置时拒绝。 |
| `lang` | `string` | 可选，默认 `'中文'` | 枚举：`"中文"` / `"English"`（部分工具含 `"CNS"` / `"ENS"`） | 自然语言查询或返回语言设置。 |
| `version` | `string \| null` | 可选，默认 `None` | 长度 `<= 64` | 可选目录或接口版本标识。 |
| `exchange` | `string \| null` | 可选，默认 `None` | 枚举：`"ALL"` / `"SH"` / `"SZ"` / `"BJ"` | 按交易所筛选标的池。 |
| `board` | `string \| null` | 可选，默认 `None` | 枚举：`"all"` / `"main"` / `"chinext"` / `"star"` / `"bse"` | 按上市板块筛选标的池。 |
| `query` | `string \| null` | 条件必填（默认 `None`） | 字符串（长度上限见模型，通常 `<= 128` 或 `<= 256`） | 证券代码、名称关键词或检索词。 |
| `limit` | `integer \| null` | 可选，默认 `None` | 正整数有界上限（如 `1..50`、`1..100`、`1..500` 或 `1..5000`） | 单次返回条数上限。 |

#### 返回字段（search_funds）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | 查询 ID | 提交后用 `rwb_datahub_status` 读取冻结行与清单（HTTP `/tools/{tool_name}/execute` 直接返回 `rows`）。 |
| `manifest.fields` | `object` | 依 `source` 与 `dataset` 声明 | 返回每一列的单位、币种及口径字典，未知项保持 `null`。 |
| `as_of` / `retrieved_at` | `string \| null` | ISO 8601 | 源观测/截止日期与实际取得时间（不自动代表 PIT）。 |
| `limitations` / `missing` | `list[str]` | 状态清单 | 如实记录缺口、采样截断或权限不足原因。 |

#### 调用示例（search_funds）

```json
{
  "name": "search_funds",
  "arguments": {
    "request_id": "search-funds-001",
    "query": "沪深300",
    "limit": 20
  }
}
```

#### 底层已接入数据源（search_funds）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 1 | `eastmoney_fund` | 免费免配置 | 中国公募基金净值/档案/持仓（对应数据集） | `nav`, `profile`, `distributions`, `holdings` | 结构化 `code` 查询 `nav`/`profile`/`holdings` 时直达东财基金；NL `question` 拒绝。 |
| 2 | `wind` | 本机 Wind Excel | 公募/场内基金信息与净值 | `fund_info`, `fund_nav` | 需本机已登录 Wind 会话。 |
| 3 | `tinysoft` / `akshare`（待配置） | 需对应基金适配器 | 基金筛选/业绩/持有人/基金公司 | 依供应商能力 | 未配置对应供应商时显式返回 `data_capability_unavailable`。 |

---

### get_fund_price_indicators

```python
get_fund_price_indicators(
    request_id: str,
    windcode: str | None = None,
    indexes: str | list[str] | None = None,
    assets: list[str] | None = None,
    index_set: Literal['core-v1', 'terminal-v2', 'global-v1'] | None = None,
    fields: list[str] | None = None,
    refresh: bool = False,
) -> dict
```

获取基金净值/二级市场行情截面指标（需已配置对应基金供应商）。 具体数据源与凭据约束见下方「底层已接入数据源」。

#### 输入参数（get_fund_price_indicators）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识；同键同参复用原查询，改参拒绝。 |
| `windcode` | `string \| null` | 条件必填（默认 `None`） | 单只规范代码，禁止逗号或空格拼接多代码 | Wind 规范证券/指数/基金/债券代码（如 `600519.SH`）。 |
| `indexes` | `string \| list[str] \| null` | 可选，默认 `None` | 逗号分隔字符串或字符串列表 | 待读取的指标名称列表。 |
| `assets` | `list[str] \| null` | 条件必填（默认 `None`） | 长度 `1..20`、不重复的证券代码列表 | 批量查询的证券代码列表。 |
| `index_set` | `string \| null` | 条件必填（默认 `None`） | 枚举：`"core-v1"` / `"terminal-v2"` / `"global-v1"` | 预置指数集合标识。 |
| `fields` | `list[str] \| null` | 可选，默认 `None` | 受支持的标准化行情字段列表 | 请求返回的快照字段子集。 |
| `refresh` | `boolean` | 可选，默认 `False` | 布尔值（严格 `bool`） | 是否跳过缓存强制从源刷新。 |

#### 返回字段（get_fund_price_indicators）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | 查询 ID | 提交后用 `rwb_datahub_status` 读取冻结行与清单（HTTP `/tools/{tool_name}/execute` 直接返回 `rows`）。 |
| `manifest.fields` | `object` | 依 `source` 与 `dataset` 声明 | 返回每一列的单位、币种及口径字典，未知项保持 `null`。 |
| `as_of` / `retrieved_at` | `string \| null` | ISO 8601 | 源观测/截止日期与实际取得时间（不自动代表 PIT）。 |
| `limitations` / `missing` | `list[str]` | 状态清单 | 如实记录缺口、采样截断或权限不足原因。 |

#### 调用示例（get_fund_price_indicators）

```json
{
  "name": "get_fund_price_indicators",
  "arguments": {
    "request_id": "get-fund-price-indicators-001",
    "assets": [
      "110022"
    ],
    "fields": [
      "price"
    ]
  }
}
```

#### 底层已接入数据源（get_fund_price_indicators）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 1 | `eastmoney_fund` | 免费免配置 | 中国公募基金净值/档案/持仓（对应数据集） | `nav`, `profile`, `distributions`, `holdings` | 结构化 `code` 查询 `nav`/`profile`/`holdings` 时直达东财基金；NL `question` 拒绝。 |
| 2 | `wind` | 本机 Wind Excel | 公募/场内基金信息与净值 | `fund_info`, `fund_nav` | 需本机已登录 Wind 会话。 |
| 3 | `tinysoft` / `akshare`（待配置） | 需对应基金适配器 | 基金筛选/业绩/持有人/基金公司 | 依供应商能力 | 未配置对应供应商时显式返回 `data_capability_unavailable`。 |

---

### get_fund_kline

```python
get_fund_kline(
    request_id: str,
    windcode: str | None = None,
    code: str | None = None,
    begin_date: str | None = None,
    start_date: str | None = None,
    end_date: str | None = None,
    period: str | None = None,
    count: int | None = None,
    aftime: Literal['0', '1'] | None = None,
    issusp: Literal['0', '1'] | None = None,
    afdate: str | None = None,
) -> dict
```

获取基金日线或历史净值走势；支持 6 位基金代码或 windcode。 具体数据源与凭据约束见下方「底层已接入数据源」。

#### 输入参数（get_fund_kline）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识；同键同参复用原查询，改参拒绝。 |
| `windcode` | `string \| null` | 条件必填（默认 `None`） | 单只规范代码，禁止逗号或空格拼接多代码 | Wind 规范证券/指数/基金/债券代码（如 `600519.SH`）。 |
| `code` | `string \| null` | 条件必填（默认 `None`） | 6 位数字代码（基金/东财代码）或规范代码 | 证券或基金代码（如 `110022`）。 |
| `begin_date` | `string \| null` | 可选，默认 `None` | Wind 格式 `yyyyMMdd` 或 `YYYY-MM-DD` | Wind 规范起始日期别名，自动规范为 `YYYY-MM-DD`。 |
| `start_date` | `string \| null` | 条件必填（默认 `None`） | ISO 日期 `YYYY-MM-DD`（或 `yyyyMMdd`） | 起始日期（含），须满足 `start_date <= end_date`。 |
| `end_date` | `string \| null` | 条件必填（默认 `None`） | ISO 日期 `YYYY-MM-DD`（或 `yyyyMMdd`） | 截止日期（含）。 |
| `period` | `string \| null` | 可选，默认 `None` | Wind 周期代码（`1`..`15`/`day`/`week`/`month`）或板流周期（`today`/`5d`/`10d`） | K 线频率映射或板块资金周期。 |
| `count` | `integer \| null` | 可选，默认 `None` | 整数 `-999..999` | 近端样本或 Wind 条数限制。 |
| `aftime` | `string \| null` | 可选，默认 `None` | 枚举：`"0"` / `"1"` | Wind 盘前/盘后成交标识。 |
| `issusp` | `string \| null` | 可选，默认 `None` | 枚举：`"0"` / `"1"` | Wind 停牌过滤标识。 |
| `afdate` | `string \| null` | 可选，默认 `None` | 日期字符串 | Wind 复权基准日期。 |

#### 返回字段（get_fund_kline）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | 查询 ID | 提交后用 `rwb_datahub_status` 读取冻结行与清单（HTTP `/tools/{tool_name}/execute` 直接返回 `rows`）。 |
| `manifest.fields` | `object` | 依 `source` 与 `dataset` 声明 | 返回每一列的单位、币种及口径字典，未知项保持 `null`。 |
| `as_of` / `retrieved_at` | `string \| null` | ISO 8601 | 源观测/截止日期与实际取得时间（不自动代表 PIT）。 |
| `limitations` / `missing` | `list[str]` | 状态清单 | 如实记录缺口、采样截断或权限不足原因。 |

#### 调用示例（get_fund_kline）

```json
{
  "name": "get_fund_kline",
  "arguments": {
    "request_id": "get-fund-kline-001",
    "code": "110022",
    "start_date": "2026-11-01",
    "end_date": "2026-11-30"
  }
}
```

#### 底层已接入数据源（get_fund_kline）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 1 | `eastmoney_fund` | 免费免配置 | 中国公募基金净值/档案/持仓（对应数据集） | `nav`, `profile`, `distributions`, `holdings` | 结构化 `code` 查询 `nav`/`profile`/`holdings` 时直达东财基金；NL `question` 拒绝。 |
| 2 | `wind` | 本机 Wind Excel | 公募/场内基金信息与净值 | `fund_info`, `fund_nav` | 需本机已登录 Wind 会话。 |
| 3 | `tinysoft` / `akshare`（待配置） | 需对应基金适配器 | 基金筛选/业绩/持有人/基金公司 | 依供应商能力 | 未配置对应供应商时显式返回 `data_capability_unavailable`。 |

---

### get_fund_quote

```python
get_fund_quote(
    request_id: str,
    windcode: str | None = None,
    code: str | None = None,
    begin: str | None = None,
    end: str | None = None,
) -> dict
```

获取基金最新估值、净值快照或场内分钟行情。 具体数据源与凭据约束见下方「底层已接入数据源」。

#### 输入参数（get_fund_quote）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识；同键同参复用原查询，改参拒绝。 |
| `windcode` | `string \| null` | 条件必填（默认 `None`） | 单只规范代码，禁止逗号或空格拼接多代码 | Wind 规范证券/指数/基金/债券代码（如 `600519.SH`）。 |
| `code` | `string \| null` | 条件必填（默认 `None`） | 6 位数字代码（基金/东财代码）或规范代码 | 证券或基金代码（如 `110022`）。 |
| `begin` | `string \| null` | 可选，默认 `None` | 时间戳/日期字符串 | 分时或分钟行情起始时间，须与 `end` 成对提供。 |
| `end` | `string \| null` | 可选，默认 `None` | 时间戳/日期字符串 | 分时或分钟行情截止时间，须与 `begin` 成对提供。 |

#### 返回字段（get_fund_quote）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | 查询 ID | 提交后用 `rwb_datahub_status` 读取冻结行与清单（HTTP `/tools/{tool_name}/execute` 直接返回 `rows`）。 |
| `manifest.fields` | `object` | 依 `source` 与 `dataset` 声明 | 返回每一列的单位、币种及口径字典，未知项保持 `null`。 |
| `as_of` / `retrieved_at` | `string \| null` | ISO 8601 | 源观测/截止日期与实际取得时间（不自动代表 PIT）。 |
| `limitations` / `missing` | `list[str]` | 状态清单 | 如实记录缺口、采样截断或权限不足原因。 |

#### 调用示例（get_fund_quote）

```json
{
  "name": "get_fund_quote",
  "arguments": {
    "request_id": "get-fund-quote-001",
    "code": "110022"
  }
}
```

#### 底层已接入数据源（get_fund_quote）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 1 | `eastmoney_fund` | 免费免配置 | 中国公募基金净值/档案/持仓（对应数据集） | `nav`, `profile`, `distributions`, `holdings` | 结构化 `code` 查询 `nav`/`profile`/`holdings` 时直达东财基金；NL `question` 拒绝。 |
| 2 | `wind` | 本机 Wind Excel | 公募/场内基金信息与净值 | `fund_info`, `fund_nav` | 需本机已登录 Wind 会话。 |
| 3 | `tinysoft` / `akshare`（待配置） | 需对应基金适配器 | 基金筛选/业绩/持有人/基金公司 | 依供应商能力 | 未配置对应供应商时显式返回 `data_capability_unavailable`。 |

---

### get_fund_info

```python
get_fund_info(
    request_id: str,
    question: str | None = None,
    lang: Literal['中文', 'English'] = '中文',
    windcode: str | None = None,
    asset: str | None = None,
    code: str | None = None,
    dataset: str | None = None,
    start_date: str | None = None,
    end_date: str | None = None,
    periods: list[str] | None = None,
    statements: list[str] | None = None,
) -> dict
```

获取基金基本档案、管理人/托管人与费率结构。 具体数据源与凭据约束见下方「底层已接入数据源」。

#### 输入参数（get_fund_info）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识；同键同参复用原查询，改参拒绝。 |
| `question` | `string \| null` | 可选，默认 `None` | 长度 `<= 500` 非空字符串 | 自然语言筛选/查询条件；仅路由至已配置的 `wind` / `ext_finance_mcp` 适配器，未配置时拒绝。 |
| `lang` | `string` | 可选，默认 `'中文'` | 枚举：`"中文"` / `"English"`（部分工具含 `"CNS"` / `"ENS"`） | 自然语言查询或返回语言设置。 |
| `windcode` | `string \| null` | 条件必填（默认 `None`） | 单只规范代码，禁止逗号或空格拼接多代码 | Wind 规范证券/指数/基金/债券代码（如 `600519.SH`）。 |
| `asset` | `string \| null` | 条件必填（默认 `None`） | 沪深 `^[0-9]{6}\.(SH\|SZ)$` 或美股 `*.US`（视工具） | 单个规范证券代码，如 `600519.SH`。 |
| `code` | `string \| null` | 条件必填（默认 `None`） | 6 位数字代码（基金/东财代码）或规范代码 | 证券或基金代码（如 `110022`）。 |
| `dataset` | `string \| null` | 条件必填（默认 `None`） | 各工具允许的子数据集枚举（长度 `<= 64`） | 指定要读取的数据集切片。 |
| `start_date` | `string \| null` | 条件必填（默认 `None`） | ISO 日期 `YYYY-MM-DD`（或 `yyyyMMdd`） | 起始日期（含），须满足 `start_date <= end_date`。 |
| `end_date` | `string \| null` | 条件必填（默认 `None`） | ISO 日期 `YYYY-MM-DD`（或 `yyyyMMdd`） | 截止日期（含）。 |
| `periods` | `list[str] \| int \| null` | 可选，默认 `None` | 报告期字符串列表或整数期数 | 财务报告期或返回期数上限。 |
| `statements` | `list[str] \| null` | 可选，默认 `None` | 报表类别名称列表 | 指定财务报表类型（如 `indicators`）。 |

#### 返回字段（get_fund_info）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | 查询 ID | 提交后用 `rwb_datahub_status` 读取冻结行与清单（HTTP `/tools/{tool_name}/execute` 直接返回 `rows`）。 |
| `manifest.fields` | `object` | 依 `source` 与 `dataset` 声明 | 返回每一列的单位、币种及口径字典，未知项保持 `null`。 |
| `as_of` / `retrieved_at` | `string \| null` | ISO 8601 | 源观测/截止日期与实际取得时间（不自动代表 PIT）。 |
| `limitations` / `missing` | `list[str]` | 状态清单 | 如实记录缺口、采样截断或权限不足原因。 |

#### 调用示例（get_fund_info）

```json
{
  "name": "get_fund_info",
  "arguments": {
    "request_id": "get-fund-info-001",
    "code": "110022"
  }
}
```

#### 底层已接入数据源（get_fund_info）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 1 | `eastmoney_fund` | 免费免配置 | 中国公募基金净值/档案/持仓（对应数据集） | `nav`, `profile`, `distributions`, `holdings` | 结构化 `code` 查询 `nav`/`profile`/`holdings` 时直达东财基金；NL `question` 拒绝。 |
| 2 | `wind` | 本机 Wind Excel | 公募/场内基金信息与净值 | `fund_info`, `fund_nav` | 需本机已登录 Wind 会话。 |
| 3 | `tinysoft` / `akshare`（待配置） | 需对应基金适配器 | 基金筛选/业绩/持有人/基金公司 | 依供应商能力 | 未配置对应供应商时显式返回 `data_capability_unavailable`。 |

---

### get_fund_financials

```python
get_fund_financials(
    request_id: str,
    question: str | None = None,
    lang: Literal['中文', 'English'] = '中文',
    windcode: str | None = None,
    asset: str | None = None,
    code: str | None = None,
    dataset: str | None = None,
    start_date: str | None = None,
    end_date: str | None = None,
    periods: list[str] | None = None,
    statements: list[str] | None = None,
) -> dict
```

获取基金单位净值、累计净值与分红拆分记录。 具体数据源与凭据约束见下方「底层已接入数据源」。

#### 输入参数（get_fund_financials）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识；同键同参复用原查询，改参拒绝。 |
| `question` | `string \| null` | 可选，默认 `None` | 长度 `<= 500` 非空字符串 | 自然语言筛选/查询条件；仅路由至已配置的 `wind` / `ext_finance_mcp` 适配器，未配置时拒绝。 |
| `lang` | `string` | 可选，默认 `'中文'` | 枚举：`"中文"` / `"English"`（部分工具含 `"CNS"` / `"ENS"`） | 自然语言查询或返回语言设置。 |
| `windcode` | `string \| null` | 条件必填（默认 `None`） | 单只规范代码，禁止逗号或空格拼接多代码 | Wind 规范证券/指数/基金/债券代码（如 `600519.SH`）。 |
| `asset` | `string \| null` | 条件必填（默认 `None`） | 沪深 `^[0-9]{6}\.(SH\|SZ)$` 或美股 `*.US`（视工具） | 单个规范证券代码，如 `600519.SH`。 |
| `code` | `string \| null` | 条件必填（默认 `None`） | 6 位数字代码（基金/东财代码）或规范代码 | 证券或基金代码（如 `110022`）。 |
| `dataset` | `string \| null` | 条件必填（默认 `None`） | 各工具允许的子数据集枚举（长度 `<= 64`） | 指定要读取的数据集切片。 |
| `start_date` | `string \| null` | 条件必填（默认 `None`） | ISO 日期 `YYYY-MM-DD`（或 `yyyyMMdd`） | 起始日期（含），须满足 `start_date <= end_date`。 |
| `end_date` | `string \| null` | 条件必填（默认 `None`） | ISO 日期 `YYYY-MM-DD`（或 `yyyyMMdd`） | 截止日期（含）。 |
| `periods` | `list[str] \| int \| null` | 可选，默认 `None` | 报告期字符串列表或整数期数 | 财务报告期或返回期数上限。 |
| `statements` | `list[str] \| null` | 可选，默认 `None` | 报表类别名称列表 | 指定财务报表类型（如 `indicators`）。 |

#### 返回字段（get_fund_financials）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | 查询 ID | 提交后用 `rwb_datahub_status` 读取冻结行与清单（HTTP `/tools/{tool_name}/execute` 直接返回 `rows`）。 |
| `manifest.fields` | `object` | 依 `source` 与 `dataset` 声明 | 返回每一列的单位、币种及口径字典，未知项保持 `null`。 |
| `as_of` / `retrieved_at` | `string \| null` | ISO 8601 | 源观测/截止日期与实际取得时间（不自动代表 PIT）。 |
| `limitations` / `missing` | `list[str]` | 状态清单 | 如实记录缺口、采样截断或权限不足原因。 |

#### 调用示例（get_fund_financials）

```json
{
  "name": "get_fund_financials",
  "arguments": {
    "request_id": "get-fund-financials-001",
    "code": "110022"
  }
}
```

#### 底层已接入数据源（get_fund_financials）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 1 | `eastmoney_fund` | 免费免配置 | 中国公募基金净值/档案/持仓（对应数据集） | `nav`, `profile`, `distributions`, `holdings` | 结构化 `code` 查询 `nav`/`profile`/`holdings` 时直达东财基金；NL `question` 拒绝。 |
| 2 | `wind` | 本机 Wind Excel | 公募/场内基金信息与净值 | `fund_info`, `fund_nav` | 需本机已登录 Wind 会话。 |
| 3 | `tinysoft` / `akshare`（待配置） | 需对应基金适配器 | 基金筛选/业绩/持有人/基金公司 | 依供应商能力 | 未配置对应供应商时显式返回 `data_capability_unavailable`。 |

---

### get_fund_holdings

```python
get_fund_holdings(
    request_id: str,
    question: str | None = None,
    lang: Literal['中文', 'English'] = '中文',
    windcode: str | None = None,
    asset: str | None = None,
    code: str | None = None,
    dataset: str | None = None,
    start_date: str | None = None,
    end_date: str | None = None,
    periods: list[str] | None = None,
    statements: list[str] | None = None,
) -> dict
```

获取基金定期披露的重仓股票与持仓明细。 具体数据源与凭据约束见下方「底层已接入数据源」。

#### 输入参数（get_fund_holdings）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识；同键同参复用原查询，改参拒绝。 |
| `question` | `string \| null` | 可选，默认 `None` | 长度 `<= 500` 非空字符串 | 自然语言筛选/查询条件；仅路由至已配置的 `wind` / `ext_finance_mcp` 适配器，未配置时拒绝。 |
| `lang` | `string` | 可选，默认 `'中文'` | 枚举：`"中文"` / `"English"`（部分工具含 `"CNS"` / `"ENS"`） | 自然语言查询或返回语言设置。 |
| `windcode` | `string \| null` | 条件必填（默认 `None`） | 单只规范代码，禁止逗号或空格拼接多代码 | Wind 规范证券/指数/基金/债券代码（如 `600519.SH`）。 |
| `asset` | `string \| null` | 条件必填（默认 `None`） | 沪深 `^[0-9]{6}\.(SH\|SZ)$` 或美股 `*.US`（视工具） | 单个规范证券代码，如 `600519.SH`。 |
| `code` | `string \| null` | 条件必填（默认 `None`） | 6 位数字代码（基金/东财代码）或规范代码 | 证券或基金代码（如 `110022`）。 |
| `dataset` | `string \| null` | 条件必填（默认 `None`） | 各工具允许的子数据集枚举（长度 `<= 64`） | 指定要读取的数据集切片。 |
| `start_date` | `string \| null` | 条件必填（默认 `None`） | ISO 日期 `YYYY-MM-DD`（或 `yyyyMMdd`） | 起始日期（含），须满足 `start_date <= end_date`。 |
| `end_date` | `string \| null` | 条件必填（默认 `None`） | ISO 日期 `YYYY-MM-DD`（或 `yyyyMMdd`） | 截止日期（含）。 |
| `periods` | `list[str] \| int \| null` | 可选，默认 `None` | 报告期字符串列表或整数期数 | 财务报告期或返回期数上限。 |
| `statements` | `list[str] \| null` | 可选，默认 `None` | 报表类别名称列表 | 指定财务报表类型（如 `indicators`）。 |

#### 返回字段（get_fund_holdings）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | 查询 ID | 提交后用 `rwb_datahub_status` 读取冻结行与清单（HTTP `/tools/{tool_name}/execute` 直接返回 `rows`）。 |
| `manifest.fields` | `object` | 依 `source` 与 `dataset` 声明 | 返回每一列的单位、币种及口径字典，未知项保持 `null`。 |
| `as_of` / `retrieved_at` | `string \| null` | ISO 8601 | 源观测/截止日期与实际取得时间（不自动代表 PIT）。 |
| `limitations` / `missing` | `list[str]` | 状态清单 | 如实记录缺口、采样截断或权限不足原因。 |

#### 调用示例（get_fund_holdings）

```json
{
  "name": "get_fund_holdings",
  "arguments": {
    "request_id": "get-fund-holdings-001",
    "code": "110022"
  }
}
```

#### 底层已接入数据源（get_fund_holdings）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 1 | `eastmoney_fund` | 免费免配置 | 中国公募基金净值/档案/持仓（对应数据集） | `nav`, `profile`, `distributions`, `holdings` | 结构化 `code` 查询 `nav`/`profile`/`holdings` 时直达东财基金；NL `question` 拒绝。 |
| 2 | `wind` | 本机 Wind Excel | 公募/场内基金信息与净值 | `fund_info`, `fund_nav` | 需本机已登录 Wind 会话。 |
| 3 | `tinysoft` / `akshare`（待配置） | 需对应基金适配器 | 基金筛选/业绩/持有人/基金公司 | 依供应商能力 | 未配置对应供应商时显式返回 `data_capability_unavailable`。 |

---

### get_fund_performance

```python
get_fund_performance(
    request_id: str,
    question: str | None = None,
    lang: Literal['中文', 'English'] = '中文',
    windcode: str | None = None,
    asset: str | None = None,
    code: str | None = None,
    dataset: str | None = None,
    start_date: str | None = None,
    end_date: str | None = None,
    periods: list[str] | None = None,
    statements: list[str] | None = None,
) -> dict
```

获取基金阶段收益、业绩排名与风控表现（需已配置供应商）。 具体数据源与凭据约束见下方「底层已接入数据源」。

#### 输入参数（get_fund_performance）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识；同键同参复用原查询，改参拒绝。 |
| `question` | `string \| null` | 可选，默认 `None` | 长度 `<= 500` 非空字符串 | 自然语言筛选/查询条件；仅路由至已配置的 `wind` / `ext_finance_mcp` 适配器，未配置时拒绝。 |
| `lang` | `string` | 可选，默认 `'中文'` | 枚举：`"中文"` / `"English"`（部分工具含 `"CNS"` / `"ENS"`） | 自然语言查询或返回语言设置。 |
| `windcode` | `string \| null` | 条件必填（默认 `None`） | 单只规范代码，禁止逗号或空格拼接多代码 | Wind 规范证券/指数/基金/债券代码（如 `600519.SH`）。 |
| `asset` | `string \| null` | 条件必填（默认 `None`） | 沪深 `^[0-9]{6}\.(SH\|SZ)$` 或美股 `*.US`（视工具） | 单个规范证券代码，如 `600519.SH`。 |
| `code` | `string \| null` | 条件必填（默认 `None`） | 6 位数字代码（基金/东财代码）或规范代码 | 证券或基金代码（如 `110022`）。 |
| `dataset` | `string \| null` | 条件必填（默认 `None`） | 各工具允许的子数据集枚举（长度 `<= 64`） | 指定要读取的数据集切片。 |
| `start_date` | `string \| null` | 条件必填（默认 `None`） | ISO 日期 `YYYY-MM-DD`（或 `yyyyMMdd`） | 起始日期（含），须满足 `start_date <= end_date`。 |
| `end_date` | `string \| null` | 条件必填（默认 `None`） | ISO 日期 `YYYY-MM-DD`（或 `yyyyMMdd`） | 截止日期（含）。 |
| `periods` | `list[str] \| int \| null` | 可选，默认 `None` | 报告期字符串列表或整数期数 | 财务报告期或返回期数上限。 |
| `statements` | `list[str] \| null` | 可选，默认 `None` | 报表类别名称列表 | 指定财务报表类型（如 `indicators`）。 |

#### 返回字段（get_fund_performance）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | 查询 ID | 提交后用 `rwb_datahub_status` 读取冻结行与清单（HTTP `/tools/{tool_name}/execute` 直接返回 `rows`）。 |
| `manifest.fields` | `object` | 依 `source` 与 `dataset` 声明 | 返回每一列的单位、币种及口径字典，未知项保持 `null`。 |
| `as_of` / `retrieved_at` | `string \| null` | ISO 8601 | 源观测/截止日期与实际取得时间（不自动代表 PIT）。 |
| `limitations` / `missing` | `list[str]` | 状态清单 | 如实记录缺口、采样截断或权限不足原因。 |

#### 调用示例（get_fund_performance）

```json
{
  "name": "get_fund_performance",
  "arguments": {
    "request_id": "get-fund-performance-001",
    "code": "110022"
  }
}
```

#### 底层已接入数据源（get_fund_performance）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 1 | `eastmoney_fund` | 免费免配置 | 中国公募基金净值/档案/持仓（对应数据集） | `nav`, `profile`, `distributions`, `holdings` | 结构化 `code` 查询 `nav`/`profile`/`holdings` 时直达东财基金；NL `question` 拒绝。 |
| 2 | `wind` | 本机 Wind Excel | 公募/场内基金信息与净值 | `fund_info`, `fund_nav` | 需本机已登录 Wind 会话。 |
| 3 | `tinysoft` / `akshare`（待配置） | 需对应基金适配器 | 基金筛选/业绩/持有人/基金公司 | 依供应商能力 | 未配置对应供应商时显式返回 `data_capability_unavailable`。 |

---

### get_fund_holders

```python
get_fund_holders(
    request_id: str,
    question: str | None = None,
    lang: Literal['中文', 'English'] = '中文',
    windcode: str | None = None,
    asset: str | None = None,
    code: str | None = None,
    dataset: str | None = None,
    start_date: str | None = None,
    end_date: str | None = None,
    periods: list[str] | None = None,
    statements: list[str] | None = None,
) -> dict
```

获取基金持有人户数与份额结构（需已配置供应商）。 具体数据源与凭据约束见下方「底层已接入数据源」。

#### 输入参数（get_fund_holders）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识；同键同参复用原查询，改参拒绝。 |
| `question` | `string \| null` | 可选，默认 `None` | 长度 `<= 500` 非空字符串 | 自然语言筛选/查询条件；仅路由至已配置的 `wind` / `ext_finance_mcp` 适配器，未配置时拒绝。 |
| `lang` | `string` | 可选，默认 `'中文'` | 枚举：`"中文"` / `"English"`（部分工具含 `"CNS"` / `"ENS"`） | 自然语言查询或返回语言设置。 |
| `windcode` | `string \| null` | 条件必填（默认 `None`） | 单只规范代码，禁止逗号或空格拼接多代码 | Wind 规范证券/指数/基金/债券代码（如 `600519.SH`）。 |
| `asset` | `string \| null` | 条件必填（默认 `None`） | 沪深 `^[0-9]{6}\.(SH\|SZ)$` 或美股 `*.US`（视工具） | 单个规范证券代码，如 `600519.SH`。 |
| `code` | `string \| null` | 条件必填（默认 `None`） | 6 位数字代码（基金/东财代码）或规范代码 | 证券或基金代码（如 `110022`）。 |
| `dataset` | `string \| null` | 条件必填（默认 `None`） | 各工具允许的子数据集枚举（长度 `<= 64`） | 指定要读取的数据集切片。 |
| `start_date` | `string \| null` | 条件必填（默认 `None`） | ISO 日期 `YYYY-MM-DD`（或 `yyyyMMdd`） | 起始日期（含），须满足 `start_date <= end_date`。 |
| `end_date` | `string \| null` | 条件必填（默认 `None`） | ISO 日期 `YYYY-MM-DD`（或 `yyyyMMdd`） | 截止日期（含）。 |
| `periods` | `list[str] \| int \| null` | 可选，默认 `None` | 报告期字符串列表或整数期数 | 财务报告期或返回期数上限。 |
| `statements` | `list[str] \| null` | 可选，默认 `None` | 报表类别名称列表 | 指定财务报表类型（如 `indicators`）。 |

#### 返回字段（get_fund_holders）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | 查询 ID | 提交后用 `rwb_datahub_status` 读取冻结行与清单（HTTP `/tools/{tool_name}/execute` 直接返回 `rows`）。 |
| `manifest.fields` | `object` | 依 `source` 与 `dataset` 声明 | 返回每一列的单位、币种及口径字典，未知项保持 `null`。 |
| `as_of` / `retrieved_at` | `string \| null` | ISO 8601 | 源观测/截止日期与实际取得时间（不自动代表 PIT）。 |
| `limitations` / `missing` | `list[str]` | 状态清单 | 如实记录缺口、采样截断或权限不足原因。 |

#### 调用示例（get_fund_holders）

```json
{
  "name": "get_fund_holders",
  "arguments": {
    "request_id": "get-fund-holders-001",
    "code": "110022"
  }
}
```

#### 底层已接入数据源（get_fund_holders）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 1 | `eastmoney_fund` | 免费免配置 | 中国公募基金净值/档案/持仓（对应数据集） | `nav`, `profile`, `distributions`, `holdings` | 结构化 `code` 查询 `nav`/`profile`/`holdings` 时直达东财基金；NL `question` 拒绝。 |
| 2 | `wind` | 本机 Wind Excel | 公募/场内基金信息与净值 | `fund_info`, `fund_nav` | 需本机已登录 Wind 会话。 |
| 3 | `tinysoft` / `akshare`（待配置） | 需对应基金适配器 | 基金筛选/业绩/持有人/基金公司 | 依供应商能力 | 未配置对应供应商时显式返回 `data_capability_unavailable`。 |

---

### get_fund_company_info

```python
get_fund_company_info(
    request_id: str,
    question: str | None = None,
    lang: Literal['中文', 'English'] = '中文',
    windcode: str | None = None,
    asset: str | None = None,
    code: str | None = None,
    dataset: str | None = None,
    start_date: str | None = None,
    end_date: str | None = None,
    periods: list[str] | None = None,
    statements: list[str] | None = None,
) -> dict
```

获取基金管理公司档案与管理规模信息（需已配置供应商）。 具体数据源与凭据约束见下方「底层已接入数据源」。

#### 输入参数（get_fund_company_info）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识；同键同参复用原查询，改参拒绝。 |
| `question` | `string \| null` | 可选，默认 `None` | 长度 `<= 500` 非空字符串 | 自然语言筛选/查询条件；仅路由至已配置的 `wind` / `ext_finance_mcp` 适配器，未配置时拒绝。 |
| `lang` | `string` | 可选，默认 `'中文'` | 枚举：`"中文"` / `"English"`（部分工具含 `"CNS"` / `"ENS"`） | 自然语言查询或返回语言设置。 |
| `windcode` | `string \| null` | 条件必填（默认 `None`） | 单只规范代码，禁止逗号或空格拼接多代码 | Wind 规范证券/指数/基金/债券代码（如 `600519.SH`）。 |
| `asset` | `string \| null` | 条件必填（默认 `None`） | 沪深 `^[0-9]{6}\.(SH\|SZ)$` 或美股 `*.US`（视工具） | 单个规范证券代码，如 `600519.SH`。 |
| `code` | `string \| null` | 条件必填（默认 `None`） | 6 位数字代码（基金/东财代码）或规范代码 | 证券或基金代码（如 `110022`）。 |
| `dataset` | `string \| null` | 条件必填（默认 `None`） | 各工具允许的子数据集枚举（长度 `<= 64`） | 指定要读取的数据集切片。 |
| `start_date` | `string \| null` | 条件必填（默认 `None`） | ISO 日期 `YYYY-MM-DD`（或 `yyyyMMdd`） | 起始日期（含），须满足 `start_date <= end_date`。 |
| `end_date` | `string \| null` | 条件必填（默认 `None`） | ISO 日期 `YYYY-MM-DD`（或 `yyyyMMdd`） | 截止日期（含）。 |
| `periods` | `list[str] \| int \| null` | 可选，默认 `None` | 报告期字符串列表或整数期数 | 财务报告期或返回期数上限。 |
| `statements` | `list[str] \| null` | 可选，默认 `None` | 报表类别名称列表 | 指定财务报表类型（如 `indicators`）。 |

#### 返回字段（get_fund_company_info）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | 查询 ID | 提交后用 `rwb_datahub_status` 读取冻结行与清单（HTTP `/tools/{tool_name}/execute` 直接返回 `rows`）。 |
| `manifest.fields` | `object` | 依 `source` 与 `dataset` 声明 | 返回每一列的单位、币种及口径字典，未知项保持 `null`。 |
| `as_of` / `retrieved_at` | `string \| null` | ISO 8601 | 源观测/截止日期与实际取得时间（不自动代表 PIT）。 |
| `limitations` / `missing` | `list[str]` | 状态清单 | 如实记录缺口、采样截断或权限不足原因。 |

#### 调用示例（get_fund_company_info）

```json
{
  "name": "get_fund_company_info",
  "arguments": {
    "request_id": "get-fund-company-info-001",
    "code": "110022"
  }
}
```

#### 底层已接入数据源（get_fund_company_info）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 1 | `eastmoney_fund` | 免费免配置 | 中国公募基金净值/档案/持仓（对应数据集） | `nav`, `profile`, `distributions`, `holdings` | 结构化 `code` 查询 `nav`/`profile`/`holdings` 时直达东财基金；NL `question` 拒绝。 |
| 2 | `wind` | 本机 Wind Excel | 公募/场内基金信息与净值 | `fund_info`, `fund_nav` | 需本机已登录 Wind 会话。 |
| 3 | `tinysoft` / `akshare`（待配置） | 需对应基金适配器 | 基金筛选/业绩/持有人/基金公司 | 依供应商能力 | 未配置对应供应商时显式返回 `data_capability_unavailable`。 |

---

### get_fund_detail

```python
get_fund_detail(
    request_id: str,
    code: str,
    dataset: Literal['nav', 'profile', 'distributions', 'holdings'],
    start_date: str | None = None,
    end_date: str | None = None,
    year: int | None = None,
    limit: int = 30,
) -> dict
```

获取基金净值、档案、分红或已披露持仓。 具体数据源与凭据约束见下方「底层已接入数据源」。

#### 输入参数（get_fund_detail）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识；同键同参复用原查询，改参拒绝。 |
| `code` | `string \| null` | 必填 | 6 位数字代码（基金/东财代码）或规范代码 | 证券或基金代码（如 `110022`）。 |
| `dataset` | `string \| null` | 必填 | 各工具允许的子数据集枚举（长度 `<= 64`） | 指定要读取的数据集切片。 |
| `start_date` | `string \| null` | 条件必填（默认 `None`） | ISO 日期 `YYYY-MM-DD`（或 `yyyyMMdd`） | 起始日期（含），须满足 `start_date <= end_date`。 |
| `end_date` | `string \| null` | 条件必填（默认 `None`） | ISO 日期 `YYYY-MM-DD`（或 `yyyyMMdd`） | 截止日期（含）。 |
| `year` | `integer \| null` | 可选，默认 `None` | 整数 `>= 1990` | 持仓或分红年份筛选。 |
| `limit` | `integer \| null` | 可选，默认 `30` | 正整数有界上限（如 `1..50`、`1..100`、`1..500` 或 `1..5000`） | 单次返回条数上限。 |

#### 返回字段（get_fund_detail）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | 查询 ID | 提交后用 `rwb_datahub_status` 读取冻结行与清单（HTTP `/tools/{tool_name}/execute` 直接返回 `rows`）。 |
| `manifest.fields` | `object` | 依 `source` 与 `dataset` 声明 | 返回每一列的单位、币种及口径字典，未知项保持 `null`。 |
| `as_of` / `retrieved_at` | `string \| null` | ISO 8601 | 源观测/截止日期与实际取得时间（不自动代表 PIT）。 |
| `limitations` / `missing` | `list[str]` | 状态清单 | 如实记录缺口、采样截断或权限不足原因。 |

#### 调用示例（get_fund_detail）

```json
{
  "name": "get_fund_detail",
  "arguments": {
    "request_id": "get-fund-detail-001",
    "code": "110022",
    "dataset": "nav",
    "limit": 20
  }
}
```

#### 底层已接入数据源（get_fund_detail）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 1 | `eastmoney_fund` | 免费免配置 | 中国公募基金 | `nav`, `profile`, `distributions`, `holdings` | 净值未复权、币种未独立认证；持仓按披露报告期返回。 |

---

## `index_data` · 指数与板块数据

状态：`available` · 覆盖沪深指数、`core-v1` / `terminal-v2` / `global-v1` 九指数快照与历史 K 线、东方财富行业/概念板块列表与成分/资金流、新浪行业分组。

| 工具 | 一句话用途 |
| --- | --- |
| `get_index_price_indicators` | 获取 `core-v1`/`terminal-v2`/`global-v1` 指数集快照或指定指数指标 |
| `get_index_kline` | 获取单个沪深指数或全球指数不复权历史日 K 线 |
| `get_index_quote` | 获取单个沪深指数或全球指数最新可得快照或分钟线 |
| `get_index_basicinfo` | 获取指数基本档案或东财行业/概念板块列表及板块成分股 |
| `get_index_fundamentals` | 获取指数基本面与估值指标（需已配置供应商） |
| `get_index_technicals` | 获取东财行业/概念板块资金流向及指数技术指标 |
| `get_industry_classification_snapshot` | 获取采用新浪分类的沪深行业分组原生列表 |

### get_index_price_indicators

```python
get_index_price_indicators(
    request_id: str,
    windcode: str | None = None,
    indexes: str | list[str] | None = None,
    assets: list[str] | None = None,
    index_set: Literal['core-v1', 'terminal-v2', 'global-v1'] | None = None,
    fields: list[str] | None = None,
    refresh: bool = False,
) -> dict
```

获取 core-v1/terminal-v2/global-v1 指数集合快照或指定指数行情指标。 具体数据源与凭据约束见下方「底层已接入数据源」。

#### 输入参数（get_index_price_indicators）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识；同键同参复用原查询，改参拒绝。 |
| `windcode` | `string \| null` | 条件必填（默认 `None`） | 单只规范代码，禁止逗号或空格拼接多代码 | Wind 规范证券/指数/基金/债券代码（如 `600519.SH`）。 |
| `indexes` | `string \| list[str] \| null` | 可选，默认 `None` | 逗号分隔字符串或字符串列表 | 待读取的指标名称列表。 |
| `assets` | `list[str] \| null` | 条件必填（默认 `None`） | 长度 `1..20`、不重复的证券代码列表 | 批量查询的证券代码列表。 |
| `index_set` | `string \| null` | 条件必填（默认 `None`） | 枚举：`"core-v1"` / `"terminal-v2"` / `"global-v1"` | 预置指数集合标识。 |
| `fields` | `list[str] \| null` | 可选，默认 `None` | 受支持的标准化行情字段列表 | 请求返回的快照字段子集。 |
| `refresh` | `boolean` | 可选，默认 `False` | 布尔值（严格 `bool`） | 是否跳过缓存强制从源刷新。 |

#### 返回字段（get_index_price_indicators）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | 查询 ID | 提交后用 `rwb_datahub_status` 读取冻结行与清单（HTTP `/tools/{tool_name}/execute` 直接返回 `rows`）。 |
| `manifest.fields` | `object` | 依 `source` 与 `dataset` 声明 | 返回每一列的单位、币种及口径字典，未知项保持 `null`。 |
| `as_of` / `retrieved_at` | `string \| null` | ISO 8601 | 源观测/截止日期与实际取得时间（不自动代表 PIT）。 |
| `limitations` / `missing` | `list[str]` | 状态清单 | 如实记录缺口、采样截断或权限不足原因。 |

#### 调用示例（get_index_price_indicators）

```json
{
  "name": "get_index_price_indicators",
  "arguments": {
    "request_id": "get-index-price-indicators-001",
    "index_set": "global-v1"
  }
}
```

#### 底层已接入数据源（get_index_price_indicators）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 1（`global-v1`） | `global_indices` | 免费公开接口（腾讯） | 全球九指数（SSE/CSI300/CHINEXT/SP500/NASDAQ/DJI/HSI/HSCEI/HSTECH） | `price`, `previous_close`, `change`, `change_pct`, `daily_bars` | 成交量单位未认证；今日历史不代表 PIT。 |
| 2（`core-v1`/`terminal-v2`） | `eastmoney_market` | 免费公开接口 | 核心 12 指数 / 终端 24 指数快照 | `asset`, `name`, `price`, `change_pct`, `daily_bars` | 公开行情快照；依赖网络可达性。 |
| 3（单指数指标） | `tinysoft` / `wind` | 按配置凭据 | 沪深主要指数 | 指数点位与请求指标 | 需有效配置或本机 Wind 会话。 |

---

### get_index_kline

```python
get_index_kline(
    request_id: str,
    index: str | None = None,
    windcode: str | None = None,
    start_date: str | None = None,
    begin_date: str | None = None,
    end_date: str | None = None,
    period: str | None = None,
    count: int | None = None,
    aftime: Literal['0', '1'] | None = None,
    issusp: Literal['0', '1'] | None = None,
    afdate: str | None = None,
    frequency: Literal['daily'] = 'daily',
    adjustment: Literal['none'] = 'none',
) -> dict
```

获取单个沪深指数或全球指数不复权历史日 K 线；最新点位走 get_index_quote。 具体数据源与凭据约束见下方「底层已接入数据源」。

#### 输入参数（get_index_kline）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识；同键同参复用原查询，改参拒绝。 |
| `index` | `string \| null` | 条件必填（默认 `None`） | 沪深指数 `000/93*.SH`/`399*.SZ` 或全球九指数 ID（如 `SP500`） | 指数标识。 |
| `windcode` | `string \| null` | 条件必填（默认 `None`） | 单只规范代码，禁止逗号或空格拼接多代码 | Wind 规范证券/指数/基金/债券代码（如 `600519.SH`）。 |
| `start_date` | `string \| null` | 条件必填（默认 `None`） | ISO 日期 `YYYY-MM-DD`（或 `yyyyMMdd`） | 起始日期（含），须满足 `start_date <= end_date`。 |
| `begin_date` | `string \| null` | 可选，默认 `None` | Wind 格式 `yyyyMMdd` 或 `YYYY-MM-DD` | Wind 规范起始日期别名，自动规范为 `YYYY-MM-DD`。 |
| `end_date` | `string \| null` | 条件必填（默认 `None`） | ISO 日期 `YYYY-MM-DD`（或 `yyyyMMdd`） | 截止日期（含）。 |
| `period` | `string \| null` | 可选，默认 `None` | Wind 周期代码（`1`..`15`/`day`/`week`/`month`）或板流周期（`today`/`5d`/`10d`） | K 线频率映射或板块资金周期。 |
| `count` | `integer \| null` | 可选，默认 `None` | 整数 `-999..999` | 近端样本或 Wind 条数限制。 |
| `aftime` | `string \| null` | 可选，默认 `None` | 枚举：`"0"` / `"1"` | Wind 盘前/盘后成交标识。 |
| `issusp` | `string \| null` | 可选，默认 `None` | 枚举：`"0"` / `"1"` | Wind 停牌过滤标识。 |
| `afdate` | `string \| null` | 可选，默认 `None` | 日期字符串 | Wind 复权基准日期。 |
| `frequency` | `string` | 可选，默认 `'daily'` | 仅接受 `"daily"`（分钟 K 请用 `period`） | K 线周期。 |
| `adjustment` | `string` | 可选，默认 `'none'` | 仅接受 `"none"` | 复权口径，仅不复权。 |

#### 返回字段（get_index_kline）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | 查询 ID | 提交后用 `rwb_datahub_status` 读取冻结行与清单（HTTP `/tools/{tool_name}/execute` 直接返回 `rows`）。 |
| `manifest.fields` | `object` | 依 `source` 与 `dataset` 声明 | 返回每一列的单位、币种及口径字典，未知项保持 `null`。 |
| `as_of` / `retrieved_at` | `string \| null` | ISO 8601 | 源观测/截止日期与实际取得时间（不自动代表 PIT）。 |
| `limitations` / `missing` | `list[str]` | 状态清单 | 如实记录缺口、采样截断或权限不足原因。 |

#### 调用示例（get_index_kline）

```json
{
  "name": "get_index_kline",
  "arguments": {
    "request_id": "get-index-kline-001",
    "index": "000300.SH",
    "start_date": "2026-01-01",
    "end_date": "2026-01-31"
  }
}
```

#### 底层已接入数据源（get_index_kline）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 1（`global-v1`） | `global_indices` | 免费公开接口 | 全球九指数近期日线（最多 100 条） | `date`, `open`, `high`, `low`, `close`, `volume` | 仅覆盖九指数近期窗口；成交量单位未认证。 |
| 2（A 股指数） | `akshare` / `tinysoft` / `wind` | 按配置（AKShare 免配置） | 沪深指数不复权日 K | `date`, `open`, `high`, `low`, `close`, `volume` | 受公开接口限流或本地会话限制。 |

---

### get_index_quote

```python
get_index_quote(
    request_id: str,
    index: str | None = None,
    windcode: str | None = None,
    begin: str | None = None,
    end: str | None = None,
) -> dict
```

获取单个沪深指数或全球指数最新可得快照；传 begin/end 时取分钟线。 具体数据源与凭据约束见下方「底层已接入数据源」。

#### 输入参数（get_index_quote）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识；同键同参复用原查询，改参拒绝。 |
| `index` | `string \| null` | 条件必填（默认 `None`） | 沪深指数 `000/93*.SH`/`399*.SZ` 或全球九指数 ID（如 `SP500`） | 指数标识。 |
| `windcode` | `string \| null` | 条件必填（默认 `None`） | 单只规范代码，禁止逗号或空格拼接多代码 | Wind 规范证券/指数/基金/债券代码（如 `600519.SH`）。 |
| `begin` | `string \| null` | 可选，默认 `None` | 时间戳/日期字符串 | 分时或分钟行情起始时间，须与 `end` 成对提供。 |
| `end` | `string \| null` | 可选，默认 `None` | 时间戳/日期字符串 | 分时或分钟行情截止时间，须与 `begin` 成对提供。 |

#### 返回字段（get_index_quote）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | 查询 ID | 提交后用 `rwb_datahub_status` 读取冻结行与清单（HTTP `/tools/{tool_name}/execute` 直接返回 `rows`）。 |
| `manifest.fields` | `object` | 依 `source` 与 `dataset` 声明 | 返回每一列的单位、币种及口径字典，未知项保持 `null`。 |
| `as_of` / `retrieved_at` | `string \| null` | ISO 8601 | 源观测/截止日期与实际取得时间（不自动代表 PIT）。 |
| `limitations` / `missing` | `list[str]` | 状态清单 | 如实记录缺口、采样截断或权限不足原因。 |

#### 调用示例（get_index_quote）

```json
{
  "name": "get_index_quote",
  "arguments": {
    "request_id": "get-index-quote-001",
    "index": "000300.SH"
  }
}
```

#### 底层已接入数据源（get_index_quote）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 1（`global-v1`） | `global_indices` | 免费公开接口 | 全球九指数快照 | `price`, `previous_close`, `change`, `change_pct` | 仅当 `index` 属于九指数集合时走此源。 |
| 2（A 股指数） | `tinysoft` / `wind` | 按配置凭据 | 沪深指数快照/分时 | 指数代码、名称、点位、涨跌幅或分时 | 传 `begin`/`end` 时转 `market_intraday`。 |

---

### get_index_basicinfo

```python
get_index_basicinfo(
    request_id: str,
    question: str | None = None,
    lang: Literal['中文', 'English'] = '中文',
    windcode: str | None = None,
    asset: str | None = None,
    code: str | None = None,
    dataset: str | None = None,
    start_date: str | None = None,
    end_date: str | None = None,
    periods: list[str] | None = None,
    statements: list[str] | None = None,
    kind: Literal['industry', 'concept'] | None = None,
    period: Literal['today', '5d', '10d'] | None = None,
    board_id: str | None = None,
) -> dict
```

获取指数基本档案或东财行业/概念板块列表及板块成分股（board_id）。 具体数据源与凭据约束见下方「底层已接入数据源」。

#### 输入参数（get_index_basicinfo）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识；同键同参复用原查询，改参拒绝。 |
| `question` | `string \| null` | 可选，默认 `None` | 长度 `<= 500` 非空字符串 | 自然语言筛选/查询条件；仅路由至已配置的 `wind` / `ext_finance_mcp` 适配器，未配置时拒绝。 |
| `lang` | `string` | 可选，默认 `'中文'` | 枚举：`"中文"` / `"English"`（部分工具含 `"CNS"` / `"ENS"`） | 自然语言查询或返回语言设置。 |
| `windcode` | `string \| null` | 条件必填（默认 `None`） | 单只规范代码，禁止逗号或空格拼接多代码 | Wind 规范证券/指数/基金/债券代码（如 `600519.SH`）。 |
| `asset` | `string \| null` | 条件必填（默认 `None`） | 沪深 `^[0-9]{6}\.(SH\|SZ)$` 或美股 `*.US`（视工具） | 单个规范证券代码，如 `600519.SH`。 |
| `code` | `string \| null` | 条件必填（默认 `None`） | 6 位数字代码（基金/东财代码）或规范代码 | 证券或基金代码（如 `110022`）。 |
| `dataset` | `string \| null` | 条件必填（默认 `None`） | 各工具允许的子数据集枚举（长度 `<= 64`） | 指定要读取的数据集切片。 |
| `start_date` | `string \| null` | 条件必填（默认 `None`） | ISO 日期 `YYYY-MM-DD`（或 `yyyyMMdd`） | 起始日期（含），须满足 `start_date <= end_date`。 |
| `end_date` | `string \| null` | 条件必填（默认 `None`） | ISO 日期 `YYYY-MM-DD`（或 `yyyyMMdd`） | 截止日期（含）。 |
| `periods` | `list[str] \| int \| null` | 可选，默认 `None` | 报告期字符串列表或整数期数 | 财务报告期或返回期数上限。 |
| `statements` | `list[str] \| null` | 可选，默认 `None` | 报表类别名称列表 | 指定财务报表类型（如 `indicators`）。 |
| `kind` | `string \| null` | 可选，默认 `None` | 枚举：`"industry"` / `"concept"` | 板块分类（行业板块或概念板块）。 |
| `period` | `string \| null` | 可选，默认 `None` | Wind 周期代码（`1`..`15`/`day`/`week`/`month`）或板流周期（`today`/`5d`/`10d`） | K 线频率映射或板块资金周期。 |
| `board_id` | `string \| null` | 可选，默认 `None` | 正则 `^BK[0-9]{4,6}$` | 东方财富板块代码（用于拉取成分股）。 |

#### 返回字段（get_index_basicinfo）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | 查询 ID | 提交后用 `rwb_datahub_status` 读取冻结行与清单（HTTP `/tools/{tool_name}/execute` 直接返回 `rows`）。 |
| `manifest.fields` | `object` | 依 `source` 与 `dataset` 声明 | 返回每一列的单位、币种及口径字典，未知项保持 `null`。 |
| `as_of` / `retrieved_at` | `string \| null` | ISO 8601 | 源观测/截止日期与实际取得时间（不自动代表 PIT）。 |
| `limitations` / `missing` | `list[str]` | 状态清单 | 如实记录缺口、采样截断或权限不足原因。 |

#### 调用示例（get_index_basicinfo）

```json
{
  "name": "get_index_basicinfo",
  "arguments": {
    "request_id": "get-index-basicinfo-001",
    "kind": "industry"
  }
}
```

#### 底层已接入数据源（get_index_basicinfo）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 1（板块/成分/资金） | `eastmoney_market` | 免费公开接口 | 东财行业/概念板块、成分股及板块资金流 | 板块列表、成分股或今日/5日/10日资金流 | 传 `kind`/`board_id`/`period` 时直达东财市场接口。 |
| 2（指数档案/技术） | `wind` / `ext_csindex` | 按配置 | 中证/国证及指数信息 | 指数基础信息/估值/技术指标 | NL 或高级指数数据集需已配置供应商。 |

---

### get_index_fundamentals

```python
get_index_fundamentals(
    request_id: str,
    question: str | None = None,
    lang: Literal['中文', 'English'] = '中文',
    windcode: str | None = None,
    asset: str | None = None,
    code: str | None = None,
    dataset: str | None = None,
    start_date: str | None = None,
    end_date: str | None = None,
    periods: list[str] | None = None,
    statements: list[str] | None = None,
    kind: Literal['industry', 'concept'] | None = None,
    period: Literal['today', '5d', '10d'] | None = None,
    board_id: str | None = None,
) -> dict
```

获取指数基本面与估值指标（需已配置供应商）。 具体数据源与凭据约束见下方「底层已接入数据源」。

#### 输入参数（get_index_fundamentals）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识；同键同参复用原查询，改参拒绝。 |
| `question` | `string \| null` | 可选，默认 `None` | 长度 `<= 500` 非空字符串 | 自然语言筛选/查询条件；仅路由至已配置的 `wind` / `ext_finance_mcp` 适配器，未配置时拒绝。 |
| `lang` | `string` | 可选，默认 `'中文'` | 枚举：`"中文"` / `"English"`（部分工具含 `"CNS"` / `"ENS"`） | 自然语言查询或返回语言设置。 |
| `windcode` | `string \| null` | 条件必填（默认 `None`） | 单只规范代码，禁止逗号或空格拼接多代码 | Wind 规范证券/指数/基金/债券代码（如 `600519.SH`）。 |
| `asset` | `string \| null` | 条件必填（默认 `None`） | 沪深 `^[0-9]{6}\.(SH\|SZ)$` 或美股 `*.US`（视工具） | 单个规范证券代码，如 `600519.SH`。 |
| `code` | `string \| null` | 条件必填（默认 `None`） | 6 位数字代码（基金/东财代码）或规范代码 | 证券或基金代码（如 `110022`）。 |
| `dataset` | `string \| null` | 条件必填（默认 `None`） | 各工具允许的子数据集枚举（长度 `<= 64`） | 指定要读取的数据集切片。 |
| `start_date` | `string \| null` | 条件必填（默认 `None`） | ISO 日期 `YYYY-MM-DD`（或 `yyyyMMdd`） | 起始日期（含），须满足 `start_date <= end_date`。 |
| `end_date` | `string \| null` | 条件必填（默认 `None`） | ISO 日期 `YYYY-MM-DD`（或 `yyyyMMdd`） | 截止日期（含）。 |
| `periods` | `list[str] \| int \| null` | 可选，默认 `None` | 报告期字符串列表或整数期数 | 财务报告期或返回期数上限。 |
| `statements` | `list[str] \| null` | 可选，默认 `None` | 报表类别名称列表 | 指定财务报表类型（如 `indicators`）。 |
| `kind` | `string \| null` | 可选，默认 `None` | 枚举：`"industry"` / `"concept"` | 板块分类（行业板块或概念板块）。 |
| `period` | `string \| null` | 可选，默认 `None` | Wind 周期代码（`1`..`15`/`day`/`week`/`month`）或板流周期（`today`/`5d`/`10d`） | K 线频率映射或板块资金周期。 |
| `board_id` | `string \| null` | 可选，默认 `None` | 正则 `^BK[0-9]{4,6}$` | 东方财富板块代码（用于拉取成分股）。 |

#### 返回字段（get_index_fundamentals）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | 查询 ID | 提交后用 `rwb_datahub_status` 读取冻结行与清单（HTTP `/tools/{tool_name}/execute` 直接返回 `rows`）。 |
| `manifest.fields` | `object` | 依 `source` 与 `dataset` 声明 | 返回每一列的单位、币种及口径字典，未知项保持 `null`。 |
| `as_of` / `retrieved_at` | `string \| null` | ISO 8601 | 源观测/截止日期与实际取得时间（不自动代表 PIT）。 |
| `limitations` / `missing` | `list[str]` | 状态清单 | 如实记录缺口、采样截断或权限不足原因。 |

#### 调用示例（get_index_fundamentals）

```json
{
  "name": "get_index_fundamentals",
  "arguments": {
    "request_id": "get-index-fundamentals-001",
    "index": "000300.SH"
  }
}
```

#### 底层已接入数据源（get_index_fundamentals）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 1 | `wind` / `ext_csindex` / `ext_danjuan` | 需已配置供应商 | 指数基本面与估值 | PE/PB/股息率等估值指标 | 未配置对应供应商时返回 `data_capability_unavailable`。 |

---

### get_index_technicals

```python
get_index_technicals(
    request_id: str,
    question: str | None = None,
    lang: Literal['中文', 'English'] = '中文',
    windcode: str | None = None,
    asset: str | None = None,
    code: str | None = None,
    dataset: str | None = None,
    start_date: str | None = None,
    end_date: str | None = None,
    periods: list[str] | None = None,
    statements: list[str] | None = None,
    kind: Literal['industry', 'concept'] | None = None,
    period: Literal['today', '5d', '10d'] | None = None,
    board_id: str | None = None,
) -> dict
```

获取东财行业/概念板块资金流向及指数技术指标。 具体数据源与凭据约束见下方「底层已接入数据源」。

#### 输入参数（get_index_technicals）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识；同键同参复用原查询，改参拒绝。 |
| `question` | `string \| null` | 可选，默认 `None` | 长度 `<= 500` 非空字符串 | 自然语言筛选/查询条件；仅路由至已配置的 `wind` / `ext_finance_mcp` 适配器，未配置时拒绝。 |
| `lang` | `string` | 可选，默认 `'中文'` | 枚举：`"中文"` / `"English"`（部分工具含 `"CNS"` / `"ENS"`） | 自然语言查询或返回语言设置。 |
| `windcode` | `string \| null` | 条件必填（默认 `None`） | 单只规范代码，禁止逗号或空格拼接多代码 | Wind 规范证券/指数/基金/债券代码（如 `600519.SH`）。 |
| `asset` | `string \| null` | 条件必填（默认 `None`） | 沪深 `^[0-9]{6}\.(SH\|SZ)$` 或美股 `*.US`（视工具） | 单个规范证券代码，如 `600519.SH`。 |
| `code` | `string \| null` | 条件必填（默认 `None`） | 6 位数字代码（基金/东财代码）或规范代码 | 证券或基金代码（如 `110022`）。 |
| `dataset` | `string \| null` | 条件必填（默认 `None`） | 各工具允许的子数据集枚举（长度 `<= 64`） | 指定要读取的数据集切片。 |
| `start_date` | `string \| null` | 条件必填（默认 `None`） | ISO 日期 `YYYY-MM-DD`（或 `yyyyMMdd`） | 起始日期（含），须满足 `start_date <= end_date`。 |
| `end_date` | `string \| null` | 条件必填（默认 `None`） | ISO 日期 `YYYY-MM-DD`（或 `yyyyMMdd`） | 截止日期（含）。 |
| `periods` | `list[str] \| int \| null` | 可选，默认 `None` | 报告期字符串列表或整数期数 | 财务报告期或返回期数上限。 |
| `statements` | `list[str] \| null` | 可选，默认 `None` | 报表类别名称列表 | 指定财务报表类型（如 `indicators`）。 |
| `kind` | `string \| null` | 可选，默认 `None` | 枚举：`"industry"` / `"concept"` | 板块分类（行业板块或概念板块）。 |
| `period` | `string \| null` | 可选，默认 `None` | Wind 周期代码（`1`..`15`/`day`/`week`/`month`）或板流周期（`today`/`5d`/`10d`） | K 线频率映射或板块资金周期。 |
| `board_id` | `string \| null` | 可选，默认 `None` | 正则 `^BK[0-9]{4,6}$` | 东方财富板块代码（用于拉取成分股）。 |

#### 返回字段（get_index_technicals）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | 查询 ID | 提交后用 `rwb_datahub_status` 读取冻结行与清单（HTTP `/tools/{tool_name}/execute` 直接返回 `rows`）。 |
| `manifest.fields` | `object` | 依 `source` 与 `dataset` 声明 | 返回每一列的单位、币种及口径字典，未知项保持 `null`。 |
| `as_of` / `retrieved_at` | `string \| null` | ISO 8601 | 源观测/截止日期与实际取得时间（不自动代表 PIT）。 |
| `limitations` / `missing` | `list[str]` | 状态清单 | 如实记录缺口、采样截断或权限不足原因。 |

#### 调用示例（get_index_technicals）

```json
{
  "name": "get_index_technicals",
  "arguments": {
    "request_id": "get-index-technicals-001",
    "kind": "industry",
    "period": "today"
  }
}
```

#### 底层已接入数据源（get_index_technicals）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 1（板块/成分/资金） | `eastmoney_market` | 免费公开接口 | 东财行业/概念板块、成分股及板块资金流 | 板块列表、成分股或今日/5日/10日资金流 | 传 `kind`/`board_id`/`period` 时直达东财市场接口。 |
| 2（指数档案/技术） | `wind` / `ext_csindex` | 按配置 | 中证/国证及指数信息 | 指数基础信息/估值/技术指标 | NL 或高级指数数据集需已配置供应商。 |

---

### get_industry_classification_snapshot

```python
get_industry_classification_snapshot(
    request_id: str,
) -> dict
```

读取采用新浪分类的沪深行业分组原生列表。 具体数据源与凭据约束见下方「底层已接入数据源」。

#### 输入参数（get_industry_classification_snapshot）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识；同键同参复用原查询，改参拒绝。 |

#### 返回字段（get_industry_classification_snapshot）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | 查询 ID | 提交后用 `rwb_datahub_status` 读取冻结行与清单（HTTP `/tools/{tool_name}/execute` 直接返回 `rows`）。 |
| `manifest.fields` | `object` | 依 `source` 与 `dataset` 声明 | 返回每一列的单位、币种及口径字典，未知项保持 `null`。 |
| `as_of` / `retrieved_at` | `string \| null` | ISO 8601 | 源观测/截止日期与实际取得时间（不自动代表 PIT）。 |
| `limitations` / `missing` | `list[str]` | 状态清单 | 如实记录缺口、采样截断或权限不足原因。 |

#### 调用示例（get_industry_classification_snapshot）

```json
{
  "name": "get_industry_classification_snapshot",
  "arguments": {
    "request_id": "get-industry-classification-snapshot-001"
  }
}
```

#### 底层已接入数据源（get_industry_classification_snapshot）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 固定 | `ext_sina` | 公开接口 | 新浪行业分组 | `text` | 新浪自身分类口径，GBK 系编码。 |

---

## `bond_data` · 债券数据

状态：`available` · 覆盖债券基本档案、发债主体信息、债券行情估值与发债主体财务数据；需已配置债券供应商（如 `ext_finance_mcp` / Wind 适配器），未配置时执行显式返回 `data_source_unavailable`。

| 工具 | 一句话用途 |
| --- | --- |
| `get_bond_basicinfo` | 获取债券基本档案（需已配置债券供应商） |
| `get_bond_issuer_info` | 获取发债主体基本资料（需已配置债券供应商） |
| `get_bond_market_data` | 获取债券行情与估值数据（需已配置债券供应商） |
| `get_bond_financial_data` | 获取发债主体财务数据（需已配置债券供应商） |

### get_bond_basicinfo

```python
get_bond_basicinfo(
    request_id: str,
    question: str | None = None,
    lang: Literal['中文', 'English'] = '中文',
    windcode: str | None = None,
    asset: str | None = None,
    code: str | None = None,
    dataset: str | None = None,
    start_date: str | None = None,
    end_date: str | None = None,
    periods: list[str] | None = None,
    statements: list[str] | None = None,
) -> dict
```

获取债券基本档案（需已配置债券供应商，未配置时显式不可用）。 具体数据源与凭据约束见下方「底层已接入数据源」。

#### 输入参数（get_bond_basicinfo）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识；同键同参复用原查询，改参拒绝。 |
| `question` | `string \| null` | 可选，默认 `None` | 长度 `<= 500` 非空字符串 | 自然语言筛选/查询条件；仅路由至已配置的 `wind` / `ext_finance_mcp` 适配器，未配置时拒绝。 |
| `lang` | `string` | 可选，默认 `'中文'` | 枚举：`"中文"` / `"English"`（部分工具含 `"CNS"` / `"ENS"`） | 自然语言查询或返回语言设置。 |
| `windcode` | `string \| null` | 条件必填（默认 `None`） | 单只规范代码，禁止逗号或空格拼接多代码 | Wind 规范证券/指数/基金/债券代码（如 `600519.SH`）。 |
| `asset` | `string \| null` | 条件必填（默认 `None`） | 沪深 `^[0-9]{6}\.(SH\|SZ)$` 或美股 `*.US`（视工具） | 单个规范证券代码，如 `600519.SH`。 |
| `code` | `string \| null` | 条件必填（默认 `None`） | 6 位数字代码（基金/东财代码）或规范代码 | 证券或基金代码（如 `110022`）。 |
| `dataset` | `string \| null` | 条件必填（默认 `None`） | 各工具允许的子数据集枚举（长度 `<= 64`） | 指定要读取的数据集切片。 |
| `start_date` | `string \| null` | 条件必填（默认 `None`） | ISO 日期 `YYYY-MM-DD`（或 `yyyyMMdd`） | 起始日期（含），须满足 `start_date <= end_date`。 |
| `end_date` | `string \| null` | 条件必填（默认 `None`） | ISO 日期 `YYYY-MM-DD`（或 `yyyyMMdd`） | 截止日期（含）。 |
| `periods` | `list[str] \| int \| null` | 可选，默认 `None` | 报告期字符串列表或整数期数 | 财务报告期或返回期数上限。 |
| `statements` | `list[str] \| null` | 可选，默认 `None` | 报表类别名称列表 | 指定财务报表类型（如 `indicators`）。 |

#### 返回字段（get_bond_basicinfo）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | 查询 ID | 已配置债券源时返回债券记录；未配置时 `data_success=false` 且 `limitations` 为 `data_source_unavailable`。 |
| `manifest.fields` | `object` | 依配置源声明 | 各字段名称、单位与币种元数据。 |
| `as_of` / `retrieved_at` | `string \| null` | ISO 8601 | 数据时点与采集时间。 |

#### 调用示例（get_bond_basicinfo）

```json
{
  "name": "get_bond_basicinfo",
  "arguments": {
    "request_id": "get-bond-basicinfo-001",
    "windcode": "240001.IB"
  }
}
```

#### 底层已接入数据源（get_bond_basicinfo）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 1 | `wind` | 本机 Wind Excel / 债券适配器 | 债券档案、主体信息、估值与财务 | 依请求数据集 | 未配置债券适配器时 fail-closed 返回 `data_source_unavailable`。 |
| 2 | `ext_finance_mcp` | 金融 MCP 凭据 | 债券数据接口（若账号开通） | 依厂商返回 | 需金融 MCP 有效令牌与债券工具权限。 |

---

### get_bond_issuer_info

```python
get_bond_issuer_info(
    request_id: str,
    question: str | None = None,
    lang: Literal['中文', 'English'] = '中文',
    windcode: str | None = None,
    asset: str | None = None,
    code: str | None = None,
    dataset: str | None = None,
    start_date: str | None = None,
    end_date: str | None = None,
    periods: list[str] | None = None,
    statements: list[str] | None = None,
) -> dict
```

获取发债主体基本资料（需已配置债券供应商，未配置时显式不可用）。 具体数据源与凭据约束见下方「底层已接入数据源」。

#### 输入参数（get_bond_issuer_info）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识；同键同参复用原查询，改参拒绝。 |
| `question` | `string \| null` | 可选，默认 `None` | 长度 `<= 500` 非空字符串 | 自然语言筛选/查询条件；仅路由至已配置的 `wind` / `ext_finance_mcp` 适配器，未配置时拒绝。 |
| `lang` | `string` | 可选，默认 `'中文'` | 枚举：`"中文"` / `"English"`（部分工具含 `"CNS"` / `"ENS"`） | 自然语言查询或返回语言设置。 |
| `windcode` | `string \| null` | 条件必填（默认 `None`） | 单只规范代码，禁止逗号或空格拼接多代码 | Wind 规范证券/指数/基金/债券代码（如 `600519.SH`）。 |
| `asset` | `string \| null` | 条件必填（默认 `None`） | 沪深 `^[0-9]{6}\.(SH\|SZ)$` 或美股 `*.US`（视工具） | 单个规范证券代码，如 `600519.SH`。 |
| `code` | `string \| null` | 条件必填（默认 `None`） | 6 位数字代码（基金/东财代码）或规范代码 | 证券或基金代码（如 `110022`）。 |
| `dataset` | `string \| null` | 条件必填（默认 `None`） | 各工具允许的子数据集枚举（长度 `<= 64`） | 指定要读取的数据集切片。 |
| `start_date` | `string \| null` | 条件必填（默认 `None`） | ISO 日期 `YYYY-MM-DD`（或 `yyyyMMdd`） | 起始日期（含），须满足 `start_date <= end_date`。 |
| `end_date` | `string \| null` | 条件必填（默认 `None`） | ISO 日期 `YYYY-MM-DD`（或 `yyyyMMdd`） | 截止日期（含）。 |
| `periods` | `list[str] \| int \| null` | 可选，默认 `None` | 报告期字符串列表或整数期数 | 财务报告期或返回期数上限。 |
| `statements` | `list[str] \| null` | 可选，默认 `None` | 报表类别名称列表 | 指定财务报表类型（如 `indicators`）。 |

#### 返回字段（get_bond_issuer_info）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | 查询 ID | 已配置债券源时返回债券记录；未配置时 `data_success=false` 且 `limitations` 为 `data_source_unavailable`。 |
| `manifest.fields` | `object` | 依配置源声明 | 各字段名称、单位与币种元数据。 |
| `as_of` / `retrieved_at` | `string \| null` | ISO 8601 | 数据时点与采集时间。 |

#### 调用示例（get_bond_issuer_info）

```json
{
  "name": "get_bond_issuer_info",
  "arguments": {
    "request_id": "get-bond-issuer-info-001",
    "windcode": "240001.IB"
  }
}
```

#### 底层已接入数据源（get_bond_issuer_info）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 1 | `wind` | 本机 Wind Excel / 债券适配器 | 债券档案、主体信息、估值与财务 | 依请求数据集 | 未配置债券适配器时 fail-closed 返回 `data_source_unavailable`。 |
| 2 | `ext_finance_mcp` | 金融 MCP 凭据 | 债券数据接口（若账号开通） | 依厂商返回 | 需金融 MCP 有效令牌与债券工具权限。 |

---

### get_bond_market_data

```python
get_bond_market_data(
    request_id: str,
    question: str | None = None,
    lang: Literal['中文', 'English'] = '中文',
    windcode: str | None = None,
    asset: str | None = None,
    code: str | None = None,
    dataset: str | None = None,
    start_date: str | None = None,
    end_date: str | None = None,
    periods: list[str] | None = None,
    statements: list[str] | None = None,
) -> dict
```

获取债券行情与估值数据（需已配置债券供应商，未配置时显式不可用）。 具体数据源与凭据约束见下方「底层已接入数据源」。

#### 输入参数（get_bond_market_data）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识；同键同参复用原查询，改参拒绝。 |
| `question` | `string \| null` | 可选，默认 `None` | 长度 `<= 500` 非空字符串 | 自然语言筛选/查询条件；仅路由至已配置的 `wind` / `ext_finance_mcp` 适配器，未配置时拒绝。 |
| `lang` | `string` | 可选，默认 `'中文'` | 枚举：`"中文"` / `"English"`（部分工具含 `"CNS"` / `"ENS"`） | 自然语言查询或返回语言设置。 |
| `windcode` | `string \| null` | 条件必填（默认 `None`） | 单只规范代码，禁止逗号或空格拼接多代码 | Wind 规范证券/指数/基金/债券代码（如 `600519.SH`）。 |
| `asset` | `string \| null` | 条件必填（默认 `None`） | 沪深 `^[0-9]{6}\.(SH\|SZ)$` 或美股 `*.US`（视工具） | 单个规范证券代码，如 `600519.SH`。 |
| `code` | `string \| null` | 条件必填（默认 `None`） | 6 位数字代码（基金/东财代码）或规范代码 | 证券或基金代码（如 `110022`）。 |
| `dataset` | `string \| null` | 条件必填（默认 `None`） | 各工具允许的子数据集枚举（长度 `<= 64`） | 指定要读取的数据集切片。 |
| `start_date` | `string \| null` | 条件必填（默认 `None`） | ISO 日期 `YYYY-MM-DD`（或 `yyyyMMdd`） | 起始日期（含），须满足 `start_date <= end_date`。 |
| `end_date` | `string \| null` | 条件必填（默认 `None`） | ISO 日期 `YYYY-MM-DD`（或 `yyyyMMdd`） | 截止日期（含）。 |
| `periods` | `list[str] \| int \| null` | 可选，默认 `None` | 报告期字符串列表或整数期数 | 财务报告期或返回期数上限。 |
| `statements` | `list[str] \| null` | 可选，默认 `None` | 报表类别名称列表 | 指定财务报表类型（如 `indicators`）。 |

#### 返回字段（get_bond_market_data）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | 查询 ID | 已配置债券源时返回债券记录；未配置时 `data_success=false` 且 `limitations` 为 `data_source_unavailable`。 |
| `manifest.fields` | `object` | 依配置源声明 | 各字段名称、单位与币种元数据。 |
| `as_of` / `retrieved_at` | `string \| null` | ISO 8601 | 数据时点与采集时间。 |

#### 调用示例（get_bond_market_data）

```json
{
  "name": "get_bond_market_data",
  "arguments": {
    "request_id": "get-bond-market-data-001",
    "windcode": "240001.IB"
  }
}
```

#### 底层已接入数据源（get_bond_market_data）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 1 | `wind` | 本机 Wind Excel / 债券适配器 | 债券档案、主体信息、估值与财务 | 依请求数据集 | 未配置债券适配器时 fail-closed 返回 `data_source_unavailable`。 |
| 2 | `ext_finance_mcp` | 金融 MCP 凭据 | 债券数据接口（若账号开通） | 依厂商返回 | 需金融 MCP 有效令牌与债券工具权限。 |

---

### get_bond_financial_data

```python
get_bond_financial_data(
    request_id: str,
    question: str | None = None,
    lang: Literal['中文', 'English'] = '中文',
    windcode: str | None = None,
    asset: str | None = None,
    code: str | None = None,
    dataset: str | None = None,
    start_date: str | None = None,
    end_date: str | None = None,
    periods: list[str] | None = None,
    statements: list[str] | None = None,
) -> dict
```

获取发债主体财务数据（需已配置债券供应商，未配置时显式不可用）。 具体数据源与凭据约束见下方「底层已接入数据源」。

#### 输入参数（get_bond_financial_data）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识；同键同参复用原查询，改参拒绝。 |
| `question` | `string \| null` | 可选，默认 `None` | 长度 `<= 500` 非空字符串 | 自然语言筛选/查询条件；仅路由至已配置的 `wind` / `ext_finance_mcp` 适配器，未配置时拒绝。 |
| `lang` | `string` | 可选，默认 `'中文'` | 枚举：`"中文"` / `"English"`（部分工具含 `"CNS"` / `"ENS"`） | 自然语言查询或返回语言设置。 |
| `windcode` | `string \| null` | 条件必填（默认 `None`） | 单只规范代码，禁止逗号或空格拼接多代码 | Wind 规范证券/指数/基金/债券代码（如 `600519.SH`）。 |
| `asset` | `string \| null` | 条件必填（默认 `None`） | 沪深 `^[0-9]{6}\.(SH\|SZ)$` 或美股 `*.US`（视工具） | 单个规范证券代码，如 `600519.SH`。 |
| `code` | `string \| null` | 条件必填（默认 `None`） | 6 位数字代码（基金/东财代码）或规范代码 | 证券或基金代码（如 `110022`）。 |
| `dataset` | `string \| null` | 条件必填（默认 `None`） | 各工具允许的子数据集枚举（长度 `<= 64`） | 指定要读取的数据集切片。 |
| `start_date` | `string \| null` | 条件必填（默认 `None`） | ISO 日期 `YYYY-MM-DD`（或 `yyyyMMdd`） | 起始日期（含），须满足 `start_date <= end_date`。 |
| `end_date` | `string \| null` | 条件必填（默认 `None`） | ISO 日期 `YYYY-MM-DD`（或 `yyyyMMdd`） | 截止日期（含）。 |
| `periods` | `list[str] \| int \| null` | 可选，默认 `None` | 报告期字符串列表或整数期数 | 财务报告期或返回期数上限。 |
| `statements` | `list[str] \| null` | 可选，默认 `None` | 报表类别名称列表 | 指定财务报表类型（如 `indicators`）。 |

#### 返回字段（get_bond_financial_data）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | 查询 ID | 已配置债券源时返回债券记录；未配置时 `data_success=false` 且 `limitations` 为 `data_source_unavailable`。 |
| `manifest.fields` | `object` | 依配置源声明 | 各字段名称、单位与币种元数据。 |
| `as_of` / `retrieved_at` | `string \| null` | ISO 8601 | 数据时点与采集时间。 |

#### 调用示例（get_bond_financial_data）

```json
{
  "name": "get_bond_financial_data",
  "arguments": {
    "request_id": "get-bond-financial-data-001",
    "windcode": "240001.IB"
  }
}
```

#### 底层已接入数据源（get_bond_financial_data）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 1 | `wind` | 本机 Wind Excel / 债券适配器 | 债券档案、主体信息、估值与财务 | 依请求数据集 | 未配置债券适配器时 fail-closed 返回 `data_source_unavailable`。 |
| 2 | `ext_finance_mcp` | 金融 MCP 凭据 | 债券数据接口（若账号开通） | 依厂商返回 | 需金融 MCP 有效令牌与债券工具权限。 |

---

## `financial_docs` · 公告、新闻与研究文档

状态：`available` · 覆盖上市公司公告、财经电报与快讯、东财公告列表/正文、Golddata 关联资讯与情报雷达流（`ext_golddata_intel`）、岗底斯内资研报。

| 工具 | 一句话用途 |
| --- | --- |
| `get_company_announcements` | 按关键词、股票代码或日期范围检索上市公司公告（岗底斯） |
| `get_financial_news` | 获取最近 1–100 条财经电报快讯快照（支持可选关键词与 `top_k`） |
| `get_stock_disclosure` | 分页读取东财公告列表或按公告编号读取正文首页 HTML |
| `search_announcements` | 按沪深 A 股与北京时间发布日查询岗底斯公告列表 |
| `get_stock_news` | 按沪深 A 股代码读取 Golddata 当前关联资讯快照 |
| `search_research_reports` | 按沪深 A 股与北京时间发布日查询岗底斯内资研报列表 |
| `get_intel_feed` | 读取 Golddata 情报雷达、精选事件、报告、雷达及财经快讯流 |

### get_company_announcements

```python
get_company_announcements(
    request_id: str,
    query: str | None = None,
    top_k: int | None = None,
    asset: str | None = None,
    start_date: str | None = None,
    end_date: str | None = None,
    offset: int = 0,
) -> dict
```

按关键词、股票代码或日期范围检索上市公司公告。 具体数据源与凭据约束见下方「底层已接入数据源」。

#### 输入参数（get_company_announcements）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识；同键同参复用原查询，改参拒绝。 |
| `query` | `string \| null` | 条件必填（默认 `None`） | 字符串（长度上限见模型，通常 `<= 128` 或 `<= 256`） | 证券代码、名称关键词或检索词。 |
| `top_k` | `integer \| null` | 可选，默认 `None` | 整数 `1..100` | 关键词检索返回条数上限。 |
| `asset` | `string \| null` | 条件必填（默认 `None`） | 沪深 `^[0-9]{6}\.(SH\|SZ)$` 或美股 `*.US`（视工具） | 单个规范证券代码，如 `600519.SH`。 |
| `start_date` | `string \| null` | 条件必填（默认 `None`） | ISO 日期 `YYYY-MM-DD`（或 `yyyyMMdd`） | 起始日期（含），须满足 `start_date <= end_date`。 |
| `end_date` | `string \| null` | 条件必填（默认 `None`） | ISO 日期 `YYYY-MM-DD`（或 `yyyyMMdd`） | 截止日期（含）。 |
| `offset` | `integer` | 可选，默认 `0` | 整数 `>= 0`（部分上限 `100000`） | 分页起始偏移。 |

#### 返回字段（get_company_announcements）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | 查询 ID | 提交后用 `rwb_datahub_status` 读取冻结行与清单（HTTP `/tools/{tool_name}/execute` 直接返回 `rows`）。 |
| `manifest.fields` | `object` | 依 `source` 与 `dataset` 声明 | 返回每一列的单位、币种及口径字典，未知项保持 `null`。 |
| `as_of` / `retrieved_at` | `string \| null` | ISO 8601 | 源观测/截止日期与实际取得时间（不自动代表 PIT）。 |
| `limitations` / `missing` | `list[str]` | 状态清单 | 如实记录缺口、采样截断或权限不足原因。 |

#### 调用示例（get_company_announcements）

```json
{
  "name": "get_company_announcements",
  "arguments": {
    "request_id": "get-company-announcements-001",
    "asset": "600519.SH",
    "start_date": "2026-11-01",
    "end_date": "2026-11-30",
    "top_k": 10
  }
}
```

#### 底层已接入数据源（get_company_announcements）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 1 | `ext_finance_mcp`（岗底斯） | 金融 MCP Bearer 令牌 | 沪深 A 股公告检索 | `id`, `asset`, `title`, `document_date`, `published_at`, `url`, `summary` | 支持 `query` 关键词或 `asset`+日期范围（最多 31 天）；受账号权限约束。 |

---

### get_financial_news

```python
get_financial_news(
    request_id: str,
    query: str | None = None,
    top_k: int | None = None,
    limit: int = 30,
) -> dict
```

获取最近 1–100 条财经电报快讯快照，附原始链接与发布时间；支持可选关键词与 top_k。 具体数据源与凭据约束见下方「底层已接入数据源」。

#### 输入参数（get_financial_news）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识；同键同参复用原查询，改参拒绝。 |
| `query` | `string \| null` | 条件必填（默认 `None`） | 字符串（长度上限见模型，通常 `<= 128` 或 `<= 256`） | 证券代码、名称关键词或检索词。 |
| `top_k` | `integer \| null` | 可选，默认 `None` | 整数 `1..100` | 关键词检索返回条数上限。 |
| `limit` | `integer \| null` | 可选，默认 `30` | 正整数有界上限（如 `1..50`、`1..100`、`1..500` 或 `1..5000`） | 单次返回条数上限。 |

#### 返回字段（get_financial_news）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | `provider_document_id` | 上游电报唯一编号。 |
| `content` | `string` | `plain_text` | 去除 HTML 标签后的快讯正文。 |
| `published_at` | `string` | `iso8601_utc` | UTC 发布时间。 |
| `source_url` | `string` | `url` | 原始电报详情页链接。 |
| `doc_type` | `string` | `canonical_document_type` | 固定为 `"news_flash"`。 |
| `source` | `string` | `provider_id` | 默认 `"cls"`。 |

#### 调用示例（get_financial_news）

```json
{
  "name": "get_financial_news",
  "arguments": {
    "request_id": "get-financial-news-001",
    "limit": 10
  }
}
```

#### 底层已接入数据源（get_financial_news）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 1 | `cls`（财联社电报） | 免费免配置 | 最近 1–100 条实时电报 | `id`, `content`, `published_at`, `source_url`, `doc_type`, `source` | 非完整历史，不具备回测 PIT 资格。 |

---

### get_stock_disclosure

```python
get_stock_disclosure(
    request_id: str,
    dataset: Literal['list', 'body'],
    asset: str | None = None,
    page: int | None = None,
    article_id: str | None = None,
) -> dict
```

按沪深 A 股代码分页读取东财公告列表，或按列表中的公告编号读取正文首页 HTML。 具体数据源与凭据约束见下方「底层已接入数据源」。

#### 输入参数（get_stock_disclosure）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识；同键同参复用原查询，改参拒绝。 |
| `dataset` | `string \| null` | 必填 | 各工具允许的子数据集枚举（长度 `<= 64`） | 指定要读取的数据集切片。 |
| `asset` | `string \| null` | 条件必填（默认 `None`） | 沪深 `^[0-9]{6}\.(SH\|SZ)$` 或美股 `*.US`（视工具） | 单个规范证券代码，如 `600519.SH`。 |
| `page` | `integer \| null` | 可选，默认 `None` | 整数 `1..9999` | 分页页码（从 1 开始）；翻页须用新的 `request_id`。 |
| `article_id` | `string \| null` | 可选，默认 `None` | 正则 `^[A-Z]{1,4}[0-9]{8,30}$` | 东财公告编号 `art_code`；仅 `dataset="body"` 接受。 |

#### 返回字段（get_stock_disclosure）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | 查询 ID | 提交后用 `rwb_datahub_status` 读取冻结行与清单（HTTP `/tools/{tool_name}/execute` 直接返回 `rows`）。 |
| `manifest.fields` | `object` | 依 `source` 与 `dataset` 声明 | 返回每一列的单位、币种及口径字典，未知项保持 `null`。 |
| `as_of` / `retrieved_at` | `string \| null` | ISO 8601 | 源观测/截止日期与实际取得时间（不自动代表 PIT）。 |
| `limitations` / `missing` | `list[str]` | 状态清单 | 如实记录缺口、采样截断或权限不足原因。 |

#### 调用示例（get_stock_disclosure）

```json
{
  "name": "get_stock_disclosure",
  "arguments": {
    "request_id": "get-stock-disclosure-001",
    "dataset": "list",
    "asset": "600519.SH",
    "page": 1
  }
}
```

#### 底层已接入数据源（get_stock_disclosure）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 固定 | `ext_eastmoney` | 公开接口 | 沪深公告列表与正文首页 | `art_code`, `notice_date`, `title`, `notice_content` | 列表每页最多 20 条；正文只取首页 HTML。 |

---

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

按沪深 A 股与北京时间发布日查询岗底斯公告列表，范围最多31天，含公告日与发布方。 具体数据源与凭据约束见下方「底层已接入数据源」。

#### 输入参数（search_announcements）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识；同键同参复用原查询，改参拒绝。 |
| `asset` | `string \| null` | 必填 | 沪深 `^[0-9]{6}\.(SH\|SZ)$` 或美股 `*.US`（视工具） | 单个规范证券代码，如 `600519.SH`。 |
| `start_date` | `string \| null` | 必填 | ISO 日期 `YYYY-MM-DD`（或 `yyyyMMdd`） | 起始日期（含），须满足 `start_date <= end_date`。 |
| `end_date` | `string \| null` | 必填 | ISO 日期 `YYYY-MM-DD`（或 `yyyyMMdd`） | 截止日期（含）。 |
| `offset` | `integer` | 可选，默认 `0` | 整数 `>= 0`（部分上限 `100000`） | 分页起始偏移。 |
| `limit` | `integer \| null` | 可选，默认 `10` | 正整数有界上限（如 `1..50`、`1..100`、`1..500` 或 `1..5000`） | 单次返回条数上限。 |

#### 返回字段（search_announcements）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | 查询 ID | 提交后用 `rwb_datahub_status` 读取冻结行与清单（HTTP `/tools/{tool_name}/execute` 直接返回 `rows`）。 |
| `manifest.fields` | `object` | 依 `source` 与 `dataset` 声明 | 返回每一列的单位、币种及口径字典，未知项保持 `null`。 |
| `as_of` / `retrieved_at` | `string \| null` | ISO 8601 | 源观测/截止日期与实际取得时间（不自动代表 PIT）。 |
| `limitations` / `missing` | `list[str]` | 状态清单 | 如实记录缺口、采样截断或权限不足原因。 |

#### 调用示例（search_announcements）

```json
{
  "name": "search_announcements",
  "arguments": {
    "request_id": "search-announcements-001",
    "asset": "600519.SH",
    "start_date": "2026-11-01",
    "end_date": "2026-11-30",
    "limit": 5
  }
}
```

#### 底层已接入数据源（search_announcements）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 1 | `ext_finance_mcp`（岗底斯） | 金融 MCP 凭据 | 沪深 A 股公告 / 内资研报 | `id`, `asset`, `title`, `document_date`, `published_at`, `publisher`, `summary`, `url` | 单次区间最多 31 天；无历史时点保证。 |

---

### get_stock_news

```python
get_stock_news(
    request_id: str,
    asset: str,
    limit: int = 10,
) -> dict
```

按沪深 A 股代码读取 Golddata 当前关联资讯快照，可能包含提及该股票的行业或市场报道。 具体数据源与凭据约束见下方「底层已接入数据源」。

#### 输入参数（get_stock_news）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识；同键同参复用原查询，改参拒绝。 |
| `asset` | `string \| null` | 必填 | 沪深 `^[0-9]{6}\.(SH\|SZ)$` 或美股 `*.US`（视工具） | 单个规范证券代码，如 `600519.SH`。 |
| `limit` | `integer \| null` | 可选，默认 `10` | 正整数有界上限（如 `1..50`、`1..100`、`1..500` 或 `1..5000`） | 单次返回条数上限。 |

#### 返回字段（get_stock_news）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | 查询 ID | 提交后用 `rwb_datahub_status` 读取冻结行与清单（HTTP `/tools/{tool_name}/execute` 直接返回 `rows`）。 |
| `manifest.fields` | `object` | 依 `source` 与 `dataset` 声明 | 返回每一列的单位、币种及口径字典，未知项保持 `null`。 |
| `as_of` / `retrieved_at` | `string \| null` | ISO 8601 | 源观测/截止日期与实际取得时间（不自动代表 PIT）。 |
| `limitations` / `missing` | `list[str]` | 状态清单 | 如实记录缺口、采样截断或权限不足原因。 |

#### 调用示例（get_stock_news）

```json
{
  "name": "get_stock_news",
  "arguments": {
    "request_id": "get-stock-news-001",
    "asset": "600519.SH",
    "limit": 10
  }
}
```

#### 底层已接入数据源（get_stock_news）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 1 | `ext_golddata`（Golddata） | 免费免配置 | 沪深 A 股关联资讯快照 | `asset`, `title`, `published_at`, `publisher`, `summary`, `url` | 可能含仅提及该证券的市场报道；无 PIT 保证。 |

---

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

按沪深 A 股与北京时间发布日查询岗底斯内资研报，范围最多31天，含机构及来源摘要。 具体数据源与凭据约束见下方「底层已接入数据源」。

#### 输入参数（search_research_reports）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识；同键同参复用原查询，改参拒绝。 |
| `asset` | `string \| null` | 必填 | 沪深 `^[0-9]{6}\.(SH\|SZ)$` 或美股 `*.US`（视工具） | 单个规范证券代码，如 `600519.SH`。 |
| `start_date` | `string \| null` | 必填 | ISO 日期 `YYYY-MM-DD`（或 `yyyyMMdd`） | 起始日期（含），须满足 `start_date <= end_date`。 |
| `end_date` | `string \| null` | 必填 | ISO 日期 `YYYY-MM-DD`（或 `yyyyMMdd`） | 截止日期（含）。 |
| `offset` | `integer` | 可选，默认 `0` | 整数 `>= 0`（部分上限 `100000`） | 分页起始偏移。 |
| `limit` | `integer \| null` | 可选，默认 `10` | 正整数有界上限（如 `1..50`、`1..100`、`1..500` 或 `1..5000`） | 单次返回条数上限。 |

#### 返回字段（search_research_reports）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | 查询 ID | 提交后用 `rwb_datahub_status` 读取冻结行与清单（HTTP `/tools/{tool_name}/execute` 直接返回 `rows`）。 |
| `manifest.fields` | `object` | 依 `source` 与 `dataset` 声明 | 返回每一列的单位、币种及口径字典，未知项保持 `null`。 |
| `as_of` / `retrieved_at` | `string \| null` | ISO 8601 | 源观测/截止日期与实际取得时间（不自动代表 PIT）。 |
| `limitations` / `missing` | `list[str]` | 状态清单 | 如实记录缺口、采样截断或权限不足原因。 |

#### 调用示例（search_research_reports）

```json
{
  "name": "search_research_reports",
  "arguments": {
    "request_id": "search-research-reports-001",
    "asset": "600519.SH",
    "start_date": "2026-11-01",
    "end_date": "2026-11-30",
    "limit": 5
  }
}
```

#### 底层已接入数据源（search_research_reports）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 1 | `ext_finance_mcp`（岗底斯） | 金融 MCP 凭据 | 沪深 A 股公告 / 内资研报 | `id`, `asset`, `title`, `document_date`, `published_at`, `publisher`, `summary`, `url` | 单次区间最多 31 天；无历史时点保证。 |

---

### get_intel_feed

```python
get_intel_feed(
    request_id: str,
    feed: Literal['overview', 'story_focus', 'breakfast_focus', 'event_detail', 'reports', 'report_detail', 'radar', 'wsc', 'social', 'news', 'announcements'],
    impact: Literal['all', 'medium_high', 'high'] = 'medium_high',
    limit: int = 20,
    offset: int = 0,
    cursor: str | None = None,
    code: str | None = None,
    event_id: str | None = None,
    report_id: str | None = None,
) -> dict
```

读取 Golddata 情报雷达、精选事件、报告、雷达及财经快讯流。 具体数据源与凭据约束见下方「底层已接入数据源」。

#### 输入参数（get_intel_feed）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识；同键同参复用原查询，改参拒绝。 |
| `feed` | `string` | 必填 | 枚举：`overview`/`story_focus`/`breakfast_focus`/`event_detail`/`reports`/`report_detail`/`radar`/`wsc`/`social`/`news`/`announcements` | Golddata 情报源栏目标识。 |
| `impact` | `string` | 可选，默认 `'medium_high'` | 枚举：`"all"` / `"medium_high"` / `"high"` | 情报重要性过滤级别。 |
| `limit` | `integer \| null` | 可选，默认 `20` | 正整数有界上限（如 `1..50`、`1..100`、`1..500` 或 `1..5000`） | 单次返回条数上限。 |
| `offset` | `integer` | 可选，默认 `0` | 整数 `>= 0`（部分上限 `100000`） | 分页起始偏移。 |
| `cursor` | `string \| null` | 可选，默认 `None` | 长度 `<= 256` | 华尔街见闻等流式分页游标。 |
| `code` | `string \| null` | 条件必填（默认 `None`） | 6 位数字代码（基金/东财代码）或规范代码 | 证券或基金代码（如 `110022`）。 |
| `event_id` | `string \| null` | 可选，默认 `None` | 正则 `^[A-Za-z0-9_-]{1,160}$` | 事件 ID（`feed="event_detail"` 使用）。 |
| `report_id` | `string \| null` | 可选，默认 `None` | 正则 `^[A-Za-z0-9_-]{1,160}$` | 情报报告 ID（`feed="report_detail"` 使用）。 |

#### 返回字段（get_intel_feed）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | 查询 ID | 通过 `rwb_datahub_status` 或执行响应的 `rows`/`payload` 读取完整情报。 |
| `payload` | `object \| list` | Golddata 原生结构 | 情报概览、精选事件、报告、雷达或快讯明细。 |
| `cache_stale` | `boolean \| null` | 仅 `/radar` | 上游明确报告的缓存陈旧标记。 |
| `as_of` | `string` | ISO 8601 UTC | 本次快照观测时间。 |

#### 调用示例（get_intel_feed）

```json
{
  "name": "get_intel_feed",
  "arguments": {
    "request_id": "get-intel-feed-001",
    "feed": "overview",
    "impact": "medium_high",
    "limit": 20
  }
}
```

#### 底层已接入数据源（get_intel_feed）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 固定 | `ext_golddata_intel` | 免费公开 HTTP | Golddata 情报总览、焦点、事件、报告、雷达、华尔街见闻与社交 | 原生情报 JSON `payload` 与 `/radar` 的 `cache_stale` | 实时快照，非完整历史；20s/16 MiB 有界读取，禁止重定向。 |

---

## `economic_data` · 宏观与行业数据

状态：`available` · 覆盖 Wind 宏观 EDB/外部宏观数据集、中美与世界银行标准宏观序列、Forex Factory 跨市场财经日历与美联储 FOMC / 美国 BLS 官方发布日程。

| 工具 | 一句话用途 |
| --- | --- |
| `get_economic_data` | 获取 Wind 宏观 EDB 指标、中美/全球宏观序列或官方外部宏观数据集 |
| `get_economic_series` | 获取中国 CPI/GDP/PMI/M2、美国 FRED/SOFR/TGA 或世界银行全球 CPI 序列 |
| `get_economic_calendar` | 筛选 Forex Factory 跨市场经济事件或 FOMC / BLS 官方发布日程 |

### get_economic_data

```python
get_economic_data(
    request_id: str,
    metricIdsStr: str | None = None,
    beginDate: str | None = None,
    endDate: str | None = None,
    freq: str | None = None,
    magnitude: str | None = None,
    currency: str | None = None,
    series: str | None = None,
    start_date: str | None = None,
    end_date: str | None = None,
    source: str | None = None,
    dataset: str | None = None,
    arguments_json: str | dict | None = None,
) -> dict
```

获取 Wind 宏观 EDB 指标、标准中美/全球宏观序列或官方外部宏观数据集。 具体数据源与凭据约束见下方「底层已接入数据源」。

#### 输入参数（get_economic_data）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识；同键同参复用原查询，改参拒绝。 |
| `metricIdsStr` | `string \| null` | 条件必填（默认 `None`） | 长度 `<= 500` | Wind EDB 指标 ID 字符串（逗号分隔）。 |
| `beginDate` | `string \| null` | 可选，默认 `None` | Wind 格式 `yyyyMMdd` 或 `YYYY-MM-DD` | EDB 起始日期。 |
| `endDate` | `string \| null` | 可选，默认 `None` | Wind 格式 `yyyyMMdd` 或 `YYYY-MM-DD` | EDB 截止日期。 |
| `freq` | `string \| null` | 可选，默认 `None` | 长度 `<= 16` | Wind EDB 频率参数。 |
| `magnitude` | `string \| null` | 可选，默认 `None` | 长度 `<= 16` | Wind EDB 量纲参数。 |
| `currency` | `string \| null` | 可选，默认 `None` | 长度 `<= 16` | Wind EDB 币种参数。 |
| `series` | `string \| null` | 条件必填（默认 `None`） | 宏观序列 ID（`cn_cpi`..`world_cpi`） | 标准宏观时间序列标识。 |
| `start_date` | `string \| null` | 条件必填（默认 `None`） | ISO 日期 `YYYY-MM-DD`（或 `yyyyMMdd`） | 起始日期（含），须满足 `start_date <= end_date`。 |
| `end_date` | `string \| null` | 条件必填（默认 `None`） | ISO 日期 `YYYY-MM-DD`（或 `yyyyMMdd`） | 截止日期（含）。 |
| `source` | `string \| null` | 条件必填（默认 `None`） | 正则 `^[a-z0-9_]{1,64}$`（`get_financial_data` 限 `ext_finance_mcp`/`ext_daole`） | 外部来源 ID。 |
| `dataset` | `string \| null` | 条件必填（默认 `None`） | 各工具允许的子数据集枚举（长度 `<= 64`） | 指定要读取的数据集切片。 |
| `arguments_json` | `string \| dict \| null` | 可选，默认 `None` | JSON 字符串或字典（`<= 16384` 字节） | 外部数据集查询参数包。 |

#### 返回字段（get_economic_data）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | 查询 ID | 提交后用 `rwb_datahub_status` 读取冻结行与清单（HTTP `/tools/{tool_name}/execute` 直接返回 `rows`）。 |
| `manifest.fields` | `object` | 依 `source` 与 `dataset` 声明 | 返回每一列的单位、币种及口径字典，未知项保持 `null`。 |
| `as_of` / `retrieved_at` | `string \| null` | ISO 8601 | 源观测/截止日期与实际取得时间（不自动代表 PIT）。 |
| `limitations` / `missing` | `list[str]` | 状态清单 | 如实记录缺口、采样截断或权限不足原因。 |

#### 调用示例（get_economic_data）

```json
{
  "name": "get_economic_data",
  "arguments": {
    "request_id": "get-economic-data-001",
    "series": "us_sofr",
    "start_date": "2024-03-01",
    "end_date": "2024-03-10"
  }
}
```

#### 底层已接入数据源（get_economic_data）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 1（`series`） | `akshare` / `ext_fred` / `ext_nyfed` / `ext_treasury` / `ext_worldbank` | 免费免配置 | 标准中美及全球宏观序列 | 同 `get_economic_series` 原生列 | 直接复用标准序列通道。 |
| 2（`source`+`dataset`） | `ext_wgc` / `ext_spdr` / `ext_kapsarc` / `bea_archive` 等 | 按外部目录 | 大宗黄金、GDP 发布版本等外部宏观集 | 依外部源声明字段 | 仅接受 `external_sources.json` 已登记数据集。 |
| 3（`metricIdsStr`） | `wind` / `ext_finance_mcp` | 需已配置 EDB 凭据 | Wind 宏观 EDB 指标 | EDB 序列值与口径 | 未配置 EDB 供应商时返回 `data_capability_unavailable`。 |

---

### get_economic_series

```python
get_economic_series(
    request_id: str,
    series: Literal['cn_cpi', 'cn_gdp', 'cn_pmi', 'cn_m2', 'us_dff', 'us_dgs10', 'us_cpi', 'us_unrate', 'us_sofr', 'us_tga', 'world_cpi'],
    start_date: str,
    end_date: str,
) -> dict
```

获取中国 CPI/GDP/PMI/M2，美国 FRED/NYFed SOFR/财政部 TGA 或世界银行全球 CPI 序列；必填起止日期。 具体数据源与凭据约束见下方「底层已接入数据源」。

#### 输入参数（get_economic_series）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识；同键同参复用原查询，改参拒绝。 |
| `series` | `string \| null` | 必填 | 宏观序列 ID（`cn_cpi`..`world_cpi`） | 标准宏观时间序列标识。 |
| `start_date` | `string \| null` | 必填 | ISO 日期 `YYYY-MM-DD`（或 `yyyyMMdd`） | 起始日期（含），须满足 `start_date <= end_date`。 |
| `end_date` | `string \| null` | 必填 | ISO 日期 `YYYY-MM-DD`（或 `yyyyMMdd`） | 截止日期（含）。 |

#### 返回字段（get_economic_series）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | 查询 ID | 提交后用 `rwb_datahub_status` 读取冻结行与清单（HTTP `/tools/{tool_name}/execute` 直接返回 `rows`）。 |
| `manifest.fields` | `object` | 依 `source` 与 `dataset` 声明 | 返回每一列的单位、币种及口径字典，未知项保持 `null`。 |
| `as_of` / `retrieved_at` | `string \| null` | ISO 8601 | 源观测/截止日期与实际取得时间（不自动代表 PIT）。 |
| `limitations` / `missing` | `list[str]` | 状态清单 | 如实记录缺口、采样截断或权限不足原因。 |

#### 调用示例（get_economic_series）

```json
{
  "name": "get_economic_series",
  "arguments": {
    "request_id": "get-economic-series-001",
    "series": "us_sofr",
    "start_date": "2024-03-01",
    "end_date": "2024-03-10"
  }
}
```

#### 底层已接入数据源（get_economic_series）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 专用（`cn_*`） | `akshare` | 免费 + `akshare` SDK | 中国 CPI/GDP/PMI/M2 | `NATIONAL_SAME`, `SUM_SAME`, `MAKE_INDEX`, `BASIC_CURRENCY_SAME` | 不提供历史修订 PIT。 |
| 专用（`us_dff`..`unrate`） | `ext_fred` | 免费免 Key | 美国联邦基金利率、10 年美债、CPI、失业率 | `observation_date` + 对应序列列 | 单次最多 366 自然日。 |
| 专用（`us_sofr`） | `ext_nyfed` | 免费免 Key | 纽约联储 SOFR / SOFRAI | `effectiveDate`, `percentRate`, `volumeInBillions` | 单次最多 366 自然日。 |
| 专用（`us_tga`） | `ext_treasury` | 免费免 Key | 美国财政部 TGA 现金余额 | `record_date`, `open_today_bal`, `close_today_bal`（百万美元） | 单页上限 100 行。 |
| 专用（`world_cpi`） | `ext_worldbank` | 免费免 Key | 全球年度 CPI 通胀率 | `date`, `value`（%）, `country`, `indicator` | 固定 `WLD` / `FP.CPI.TOTL.ZG`。 |

---

### get_economic_calendar

```python
get_economic_calendar(
    request_id: str,
    start_date: str | None = None,
    end_date: str | None = None,
    scope: Literal['forexfactory', 'official_schedule'] = 'forexfactory',
    source_id: Literal['fed_fomc', 'bls_cpi', 'bls_jobs'] | None = None,
) -> dict
```

筛选 Forex Factory 跨市场经济事件或美联储 FOMC / 美国 BLS 官方发布日程。 具体数据源与凭据约束见下方「底层已接入数据源」。

#### 输入参数（get_economic_calendar）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识；同键同参复用原查询，改参拒绝。 |
| `start_date` | `string \| null` | 条件必填（默认 `None`） | ISO 日期 `YYYY-MM-DD`（或 `yyyyMMdd`） | 起始日期（含），须满足 `start_date <= end_date`。 |
| `end_date` | `string \| null` | 条件必填（默认 `None`） | ISO 日期 `YYYY-MM-DD`（或 `yyyyMMdd`） | 截止日期（含）。 |
| `scope` | `string` | 可选，默认 `'forexfactory'` | 枚举：`"forexfactory"` / `"official_schedule"` | 财经日历通道选择。 |
| `source_id` | `string \| null` | 可选，默认 `None` | 枚举：`"fed_fomc"` / `"bls_cpi"` / `"bls_jobs"` | 官方发布日程源 ID。 |

#### 返回字段（get_economic_calendar）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `date` | `string` | `YYYY-MM-DD` | 排期或发布日期。 |
| `scheduled_at` | `string \| null` | ISO 8601 | 带时区偏移的发布时间（官方日程按源精度）。 |
| `title` | `string` | — | 事件或发布会议标题。 |
| `currency` / `source_id` | `string \| null` | — | Forex Factory 币种或官方日程源标识。 |
| `impact` / `forecast` / `previous` | `string \| null` | 源原值 | 影响级别、预期值与前值（官方日程无预期/前值）。 |

#### 调用示例（get_economic_calendar）

```json
{
  "name": "get_economic_calendar",
  "arguments": {
    "request_id": "get-economic-calendar-001",
    "scope": "official_schedule",
    "source_id": "fed_fomc"
  }
}
```

#### 底层已接入数据源（get_economic_calendar）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 1（`forexfactory`） | `ext_forexfactory` | 免费免配置 | 本周跨市场经济事件 | `date`, `scheduled_at`, `title`, `currency`, `impact`, `forecast`, `previous` | 仅本周排期，不含历史周或公布实际值。 |
| 2（`official_schedule`） | `ext_official_schedule` | 免费免配置 | Fed FOMC / BLS CPI / BLS 就业官方日程 | `title`, `occurrence_start`, `occurrence_end`, `source_id` | 仅表示公开排期记录，不含实际发布正文。 |

---

## `analytics_data` · 通用结构化取数

状态：`available` · 覆盖受严格参数校验约束的只读单表/库表结构查询（`mysql`）、自然语言结构化取数及已配置外部结构化取数（`ext_finance_mcp` / `ext_daole`）。

| 工具 | 一句话用途 |
| --- | --- |
| `get_financial_data` | 受严格参数校验约束的只读单表/库表结构查询或已配置外部结构化取数 |

### get_financial_data

```python
get_financial_data(
    request_id: str,
    question: str | None = None,
    lang: Literal['CNS', 'ENS', '中文', 'English'] = '中文',
    database: str | None = None,
    table: str | None = None,
    columns: list[str] | None = None,
    filters: list[TableFilter] | None = None,
    order_by: list[TableOrder] | None = None,
    offset: int = 0,
    limit: int = 100,
    source: Literal['ext_finance_mcp', 'ext_daole'] | None = None,
    dataset: str | None = None,
    arguments_json: str | dict | None = None,
) -> dict
```

受严格参数校验约束的只读单表/库表结构查询、自然语言结构化取数或外部已配置分析数据。 具体数据源与凭据约束见下方「底层已接入数据源」。

#### 输入参数（get_financial_data）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识；同键同参复用原查询，改参拒绝。 |
| `question` | `string \| null` | 可选，默认 `None` | 长度 `<= 500` 非空字符串 | 自然语言筛选/查询条件；仅路由至已配置的 `wind` / `ext_finance_mcp` 适配器，未配置时拒绝。 |
| `lang` | `string` | 可选，默认 `'中文'` | 枚举：`"中文"` / `"English"`（部分工具含 `"CNS"` / `"ENS"`） | 自然语言查询或返回语言设置。 |
| `database` | `string \| null` | 条件必填（默认 `None`） | 长度 `1..128` | 已配置只读 MySQL 数据库名称。 |
| `table` | `string \| null` | 可选，默认 `None` | 长度 `1..128`（需配合 `database`） | 目标只读数据表或视图名称。 |
| `columns` | `list[str] \| null` | 可选，默认 `None` | 长度 `1..200`（需配合 `database` 与 `table`） | 受白名单约束的查询列名列表。 |
| `filters` | `list[TableFilter] \| null` | 可选，默认 `None` | 最多 20 条参数化过滤条件 | 参数化 `WHERE` 条件列表（禁止原始 SQL）。 |
| `order_by` | `list[TableOrder] \| null` | 可选，默认 `None` | 最多 5 条排序规则 | 排序字段与方向列表。 |
| `offset` | `integer` | 可选，默认 `0` | 整数 `>= 0`（部分上限 `100000`） | 分页起始偏移。 |
| `limit` | `integer \| null` | 可选，默认 `100` | 正整数有界上限（如 `1..50`、`1..100`、`1..500` 或 `1..5000`） | 单次返回条数上限。 |
| `source` | `string \| null` | 条件必填（默认 `None`） | 正则 `^[a-z0-9_]{1,64}$`（`get_financial_data` 限 `ext_finance_mcp`/`ext_daole`） | 外部来源 ID。 |
| `dataset` | `string \| null` | 条件必填（默认 `None`） | 各工具允许的子数据集枚举（长度 `<= 64`） | 指定要读取的数据集切片。 |
| `arguments_json` | `string \| dict \| null` | 可选，默认 `None` | JSON 字符串或字典（`<= 16384` 字节） | 外部数据集查询参数包。 |

#### 返回字段（get_financial_data）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `rows` | `list[object]` | 依库表或外部源 | 仅包含白名单列与参数化过滤后的只读行记录。 |
| `manifest.fields` | `object` | 源声明字典 | 列类型、单位与来源备注。 |
| `row_count` / `pagination_complete` | `integer / boolean` | 行 | 返回行数与有界分页完整性标记。 |

#### 调用示例（get_financial_data）

```json
{
  "name": "get_financial_data",
  "arguments": {
    "request_id": "get-financial-data-001",
    "database": "research",
    "table": "market_daily",
    "columns": [
      "date",
      "close"
    ],
    "limit": 20
  }
}
```

#### 底层已接入数据源（get_financial_data）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 1（库表结构/只读表） | `mysql` | 已配置本机 MySQL 凭据 | 用户授权 MySQL 数据库与单表 | 白名单 `columns`、排序与分页结果 | 严格参数化只读查询，禁止任意 SQL 字符串。 |
| 2（外部结构化） | `ext_finance_mcp` / `ext_daole` | 对应供应商凭据 | 金融 MCP `alpha_query` 或外部结构化源 | 依上游返回结构 | 未配置对应凭据时 fail-closed 返回 `data_capability_unavailable`。 |

---

## 后续工具与数据源接入规划（Roadmap）

以下为 DataHub 面向 Wind 七域统一底座的演进状态与后续规划（**未配置外部厂商凭据的接口均保持 fail-closed，不虚构实时可用性**）：

| 阶段 | 所属域 / 底座 | 规划目标与交付内容 | 当前状态 |
| --- | --- | --- | --- |
| **Phase 1–6** | 核心行情、`index_data`、`financial_docs`、`economic_data` | A 股日 K/快照/F10/股东/龙虎榜/涨停池、OpenBB 美股、九指数 `global-v1`、岗底斯公告/研报、Golddata 资讯与情报雷达、中美及官方宏观日历。 | **已完成源码并统一经 DataHub 执行** |
| **七域统一与旧通道退出** | 全七域（52 工具）+ `/api/research/data/*` | 激活 `bond_data`（4 工具）与 `analytics_data`（`get_financial_data`），补齐 `stock_data`/`fund_data`/`index_data`/`financial_docs`/`economic_data` 全 52 工具契约；退出 `/api/research/intel/*` 与旧市场取数接口。 | **本轮交付（待同候选 CI 与真实供应商按账号验权）** |
| **后续持续增强** | 复权因子、PIT 与跨源对拍 | 扩大 Wind/iFinD/天软债券与风险指标实源覆盖、完善 `DuckDB + Parquet` 历史缓存及付费源 vs 公开源自动化对拍。 | **规划中（不宣称已具备回测 PIT）** |

---

## 异步任务控制与目录（配套工具）

七域业务工具均返回异步查询 `id`，经以下 3 个配套工具读取结果、取消任务或查看当前账号已配置来源（需 `rwb.read` + `rwb.data.query` + `rwb.data.configured`）：

| 工具 | 输入概要 | 效果 |
| --- | --- | --- |
| `rwb_datahub_status` | `query_id`、`offset=0`、`limit=100` | 读取状态与冻结快照；`completed` 后仍须核对 `data_success`、单位与缺失。 |
| `rwb_datahub_cancel` | `query_id` | 取消待完成查询，保留已完成数据。 |
| `rwb_datahub_catalog` | 无参数 | 列出当前账号可调用来源、绑定与 `business_domains` 七域分组；不取源。 |

同一个 `request_id` 仅用于相同输入；超时先查 `rwb_datahub_status`，不盲目重复提交。旧底层 raw 查询接口已彻底退出并从工具集移除。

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

- [连接 MCP 客户端并读取已授权资料](../../../outputs/research-web-architecture/guide-mcp.html)
- [数据字段与口径](../../../outputs/research-web-architecture/reference-data.html)
- [HTTP API · DataHub 与交接](../../../outputs/research-web-architecture/reference-api-datahub.html)
- [HTTP API · MCP Registry](../../../outputs/research-web-architecture/reference-api-mcp.html)
