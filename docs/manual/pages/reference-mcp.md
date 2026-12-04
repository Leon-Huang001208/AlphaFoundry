**数据工具（DataHub Tools）**是 Research Workbench 的统一金融数据契约底座：**HTTP API**（`GET /api/research/data/tools`、`POST /api/research/data/tools/{tool_name}/execute`）、**入站 MCP**（`/mcp`）、**内部 DSH Agent**（`runtime/public-data.mjs` + `datahub-tools-schema.json`）与 **`./rwb data` CLI**（`app/cli/commands/data.py`）四条通道共用同一套 **7 个 Wind 业务域共 52 个业务工具**契约（`rwb.business_directory.v1`）；另有 **7 个 `rwb_*` MCP 协议配套工具**仅用于入站 MCP 的只读材料发现、快照读取、状态查询与取消。

按任务选择入口：

- **读取已授权冻结材料（MCP `rwb.read`）**。持有基础只读权限时，使用 `rwb_capabilities_list`、`rwb_datasets_list`、`rwb_dataset_read`、`rwb_source_read` 读取批准共享的数据行、清单或原文（不触发外部数据源调用）。操作见[连接 MCP 客户端并读取已授权资料](../../../outputs/research-web-architecture/guide-mcp.html)。
- **发起新的数据查询（四通道统一 52 工具）**。按 Wind 七个业务域选择 52 个数据工具之一：
  - **HTTP API**：调用 `POST /api/research/data/tools/{tool_name}/execute` 直接提交并取得冻结结果与 `rows`。
  - **MCP `/mcp`**：提交业务工具后保存返回的查询 `id`，再调用 `rwb_datahub_status(query_id=id)` 读取状态、分页与冻结快照，或用 `rwb_datahub_catalog` 查看当前账号可调用来源与可用性，用 `rwb_datahub_cancel(query_id=id)` 取消在途查询。
  - **内部 DSH Agent（研究会话 / QA）**：研究运行时直接通过 `app/research_web/runtime/datahub-tools-schema.json`（由 `task_contracts.py::dsh_schema_document` 导出且不含 `$defs`/`anyOf`）注册全部 52 个规范工具并经 `POST /api/research/internal/data/business-query` 执行（`get_economic_data`/`get_financial_data` 通过 `datahub_source` 区分路由覆盖与业务 `source` 参数）；另有内部 DSH 专属 CLS 快照包装工具作为 `get_financial_news` 的窄封装在内部运行时保留兼容（不作为外部 MCP 工具暴露，内置能力参考见[内置技能与研究方法目录](../../../outputs/research-web-architecture/reference-skills.html)）。
  - **`./rwb data` CLI**：无需启动 Web 服务，在终端通过 `./rwb data domains|tools|describe|run|catalog` 进程内直接执行（快照写入隔离 `datahub_system/cli/` 作用域），详细示例见下方 [CLI 调用入口（./rwb data）](#cli-调用入口rwb-data)。

旧版粗粒度 `datahub_*` 业务工具名、旧 `/api/research/intel/*`、旧 `/api/research/market/*` 取数接口及旧 `rwb data` connector 子命令均已下线或迁移（仅保留历史会话、Automation 与 QA 的只读兼容）。每个业务工具的静态四态可用性（`available` 35 项、`credential_required` 11 项、`qa_only` 5 项、`planned` 1 项）由源码 `app/research_web/datahub/task_contracts.py` 与 `catalog.py` 自动派生，当前实例实际权限仍以 `tools/list`、`GET /api/research/data/tools` 与 `./rwb data catalog --json` 返回为准。

## `stock_data` · 股票数据

状态：`available` · 覆盖沪深京 A 股与美股（`.US`）条件筛选、行情指标、日/分/复权 K 线、快照、公司档案、财务基本面、股东、事件、资金流/技术面、风险度量与交易日历（16 项 `available`，3 项 `credential_required`）。

| 工具 | 一句话用途 |
| --- | --- |
| `search_stocks` | 按自然语言条件或交易所/板块筛选沪深京股票池，或按关键字检索标的 |
| `get_stock_price_indicators` | 获取指定股票的截面行情与估值指标（支持 `windcode`+`indexes` 或 `assets`+`fields`） |
| `get_stock_kline` | 获取单只沪深 A 股（不复权/分钟 K/近端样本）或美股（`.US`）K 线 |
| `get_stock_quote` | 获取 1–20 只沪深 A 股快照、交易所/板块分页快照、分钟线或新浪报价原文 |
| `get_stock_basicinfo` | 获取东财 F10 基本档案/经营要点，或经自然语言 `question` 走金融 MCP 问答 |
| `get_stock_fundamentals` | 获取股票多期财务基本面与业绩指标，支持结构化参数或自然语言提问 |
| `get_stock_equity_holders` | 获取股东户数、最新前十名股东或历史前十大流通股东（支持自然语言） |
| `get_stock_events` | 获取停复牌、分红送转等股票事件数据（`credential_required`，需天软 CJPY 或 `question`） |
| `get_stock_technicals` | 默认取近 60 个日历日内个股资金流向（`dataset="fund_flow"`，必填 `start_date`/`end_date`）；技术指标（MACD/RSI/BOLL）待接入 |
| `get_risk_metrics` | 获取股票波动率、回撤、Beta 等风险度量（`credential_required`，需 `ext_finance_mcp`） |
| `get_stock_financials` | 获取 A 股财务摘要/利润表/比率/东财主要指标，或美股 `.US` 报表与比率 |
| `get_stock_market_snapshot` | 分页获取新浪沪深 A 股全市场行情快照原生字段 |
| `get_stock_limit_up_pool` | 获取指定交易日的东财沪深 A 股涨停池 |
| `get_stock_billboard` | 按证券分页获取东财个股龙虎榜上榜日期、原因与净买入 |
| `get_stock_company_profile` | 获取东财 F10 公司概况或经营要点 |
| `get_stock_fund_flow` | 获取沪深个股资金流（区间少于 60 天） |
| `get_stock_margin_trading` | 获取沪深个股融资融券（`credential_required`，区间少于 60 天） |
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
| `question` | `string \| null` | 可选，默认 `None` | 长度 `<= 500` 非空字符串 | 自然语言筛选/查询条件；仅路由至已配置的 `ext_finance_mcp`（`alpha_query`），未配置时拒绝。 |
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
| 问答（`question`） | `ext_finance_mcp` | 金融 MCP Bearer 令牌 | 自然语言 `question` 选股（`alpha_query`） | 依上游问答返回 | 仅传 `question` 时路由至 `alpha_query`；未配置时返回 `data_capability_unavailable`。 |

---

### get_stock_price_indicators

```python
get_stock_price_indicators(
    request_id: str,
    windcode: str | None = None,
    indexes: str | list[str] | None = None,
    assets: list[str] | None = None,
    fields: list[str] | None = None,
    refresh: bool = False,
) -> dict
```

获取指定股票的截面行情与估值指标（支持 `windcode`+`indexes` 或 `assets`+`fields`；独立使用 `StockPriceIndicators` 契约，不接受指数专用的 `index_set` 参数）。 具体数据源与凭据约束见下方「底层已接入数据源」。

#### 输入参数（get_stock_price_indicators）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识；同键同参复用原查询，改参拒绝。 |
| `windcode` | `string \| null` | 条件必填（默认 `None`） | 单只规范代码，禁止逗号或空格拼接多代码 | Wind 规范证券代码（如 `600519.SH`），须与 `indexes` 搭配使用。 |
| `indexes` | `string \| list[str] \| null` | 条件必填（默认 `None`） | 逗号分隔字符串或字符串列表 | 待读取的指标名称列表（与 `windcode` 搭配使用）。 |
| `assets` | `list[str] \| null` | 条件必填（默认 `None`） | 长度 `1..20`、不重复的证券代码列表 | 批量查询的证券代码列表。 |
| `fields` | `list[str] \| null` | 可选，默认 `None` | 受支持的标准化行情字段列表 | 请求返回的快照字段子集（默认 `["price"]`）。 |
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
| 1（公开优先） | `eastmoney_market` | 免费公开接口 | 沪深北 A 股（`quotes`） | `price`, `change_pct`, `volume`, `turnover`, `pe_ttm`, `pb`, `total_shares` | 免费公开优先源，支持实时/延迟估值快照；非完整历史 PIT。 |
| 2（账户） | `tinysoft` | `CJ_KEY` + `cjpy` | 单只沪深 A 股快照 | `price`, `change_pct`, `volume`, `turnover`, `pe_ttm`, `pb`, `total_shares` | 单只支持；多股自动跳过。 |
| 3（账户） | `wind` | 本机 Wind Excel | 1–20 只沪深 A 股 | `price`（映射 `close`）, `pe_ttm`, `pb`, `total_shares` | 不提供成交额 `turnover`。 |
| 4（公开回退） | `akshare` | 免费 + `akshare` SDK | 1–20 只沪深 A 股 | `price`, `change_pct`, `volume`, `turnover` | **不提供 `pe_ttm` / `pb`**；取最近日线报价。 |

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
| 专用（`sina_recent`） | `ext_sina` | 公开接口 | 单股新浪近端日线样本 | 近端 `date`, `open`, `high`, `low`, `close`, `volume` | 仅单股近端样本；复权锚点未认证。 |
| 专用（`tencent_qfq_recent`） | `ext_tencent` | 公开接口 | 单股腾讯近端前复权日线 | 腾讯 `qfqday` 原生列 | 仅单股近端样本；复权锚点未认证。 |
| 扩展 | `ext_gjresearch` | GJ-Research MCP Bearer 令牌 | 国金金工 GJ-Research MCP（港股/中债可转债/衍生品/财联社历史新闻/研报全文） | 原生字段 | 非 PIT。 |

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
| 1（结构化） | `ext_eastmoney` | 免费公开接口 | 东财 F10 概况与经营要点（`stock-company-profile` / `stock-company-operations`） | `ORG_PROFILE`, `KEYWORD`, `MAINPOINT_CONTENT` | 当前快照，历史 PIT 未认证；`wind`/`tinysoft` 尚未接入 `company_profile`。 |
| 问答（`question`） | `ext_finance_mcp` | 金融 MCP Bearer 令牌 | 自然语言 `question` 查询（`alpha_query`） | 依上游问答返回 | 仅传 `question` 时路由至 `alpha_query`；未配置时返回 `data_capability_unavailable`。 |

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
| 1 | `tinysoft` | `CJ_KEY` + `cjpy` | A 股财务摘要 | 依 `manifest.fields` 声明 | 需有效天软配置，仅摘要非完整三大表。 |
| 2 | `wind` | 本机 Wind Excel | A 股财务指标 | 依 `manifest.fields` 声明 | 仅支持最新或单期。 |
| 3 | `akshare` | 免费 + `akshare` SDK | A 股利润表与财务摘要 | 依 `manifest.fields` 声明 | 受上游公开接口限流影响。 |
| 4 | `baostock` | 免费 + `baostock` SDK | 季末盈利能力与现金流比率 | `roeAvg`, `netProfit`, `MBRevenue` 等 | 现金流仅原生比率，不保证 PIT。 |
| 问答（`question`） | `ext_finance_mcp` | 金融 MCP Bearer 令牌 | 自然语言 `question` 问答（`alpha_query`） | 依上游问答返回 | 传 `question` 且未传 `statements` 时路由至 `alpha_query`。 |
| 扩展 | `ext_gjresearch` | GJ-Research MCP Bearer 令牌 | 国金金工 GJ-Research MCP（港股/中债可转债/衍生品/财联社历史新闻/研报全文） | 原生字段 | 非 PIT。 |
| 扩展 | `ext_sec_edgar` | 免费公开 HTTPS | SEC EDGAR 官方 10-K/10-Q/XBRL/13F | SEC 原始字段 | 非 PIT。 |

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

获取停复牌、分红送转等股票事件数据（`credential_required`，需已配置 `tinysoft` CJPY，或传 `question` 走 `ext_finance_mcp` 问答）。未传 `start_date`/`end_date` 时默认回填最近 30 个日历日（以 `Asia/Shanghai` 当日为基准，单次跨度严格少于 60 天）。 具体数据源与凭据约束见下方「底层已接入数据源」。

#### 输入参数（get_stock_events）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识；同键同参复用原查询，改参拒绝。 |
| `question` | `string \| null` | 可选，默认 `None` | 长度 `<= 500` 非空字符串 | 自然语言查询；路由至已配置的 `ext_finance_mcp`（`alpha_query`），未配置时拒绝。 |
| `lang` | `string` | 可选，默认 `'中文'` | 枚举：`"中文"` / `"English"`（部分工具含 `"CNS"` / `"ENS"`） | 自然语言查询或返回语言设置。 |
| `windcode` | `string \| null` | 条件必填（默认 `None`） | 单只规范代码，禁止逗号或空格拼接多代码 | Wind 规范证券代码（如 `600519.SH`）。 |
| `asset` | `string \| null` | 条件必填（默认 `None`） | 沪深 `^[0-9]{6}\.(SH\|SZ\|BJ)$` | 单个规范证券代码，如 `600519.SH`。 |
| `code` | `string \| null` | 条件必填（默认 `None`） | 规范证券代码 | 证券代码。 |
| `dataset` | `string \| null` | 可选，默认 `"events"` | 固定 `"events"` | 指定读取事件切片。 |
| `start_date` | `string \| null` | 可选，默认近 30 个日历日 | ISO 日期 `YYYY-MM-DD`（或 `yyyyMMdd`） | 起始日期（含）；省略时按 `Asia/Shanghai` 近 30 日自动补全，跨度须 `< 60` 天。 |
| `end_date` | `string \| null` | 可选，默认当日（`Asia/Shanghai`） | ISO 日期 `YYYY-MM-DD`（或 `yyyyMMdd`） | 截止日期（含），不得晚于上海今日，跨度须 `< 60` 天。 |
| `periods` | `list[str] \| int \| null` | 可选，默认 `None` | 保留兼容字段 | 结构化事件不使用此字段。 |
| `statements` | `list[str] \| null` | 可选，默认 `None` | 保留兼容字段 | 结构化事件不使用此字段。 |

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
| 1（结构化） | `tinysoft` | `CJ_KEY` + `cjpy`（`credential_required`） | 沪深 A 股停复牌、分红送转等公告事件（`events`） | 依 `manifest.fields` 声明 | 起止跨度 `< 60` 天（省略时默认近 30 天）；`wind` 与 `akshare` 均不支持 `events`。 |
| 问答（`question`） | `ext_finance_mcp` | 金融 MCP Bearer 令牌 | 自然语言 `question` 问答（`alpha_query`） | 依上游问答返回 | 仅传 `question` 时路由至 `alpha_query`。 |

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

默认取近 60 个日历日内个股资金流向（`dataset="fund_flow"`，结构化调用必填 `start_date`/`end_date` 且跨度 `< 60` 天）；技术指标（如 MACD/RSI/BOLL）尚待接入（规划中）；也可传 `question` 走已配置的金融 MCP 问答。 具体数据源与凭据约束见下方「底层已接入数据源」。

#### 输入参数（get_stock_technicals）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识；同键同参复用原查询，改参拒绝。 |
| `question` | `string \| null` | 可选，默认 `None` | 长度 `<= 500` 非空字符串 | 自然语言查询；路由至已配置的 `ext_finance_mcp`（`alpha_query`），未配置时拒绝。 |
| `lang` | `string` | 可选，默认 `'中文'` | 枚举：`"中文"` / `"English"`（部分工具含 `"CNS"` / `"ENS"`） | 自然语言查询或返回语言设置。 |
| `windcode` | `string \| null` | 条件必填（默认 `None`） | 单只规范代码，禁止逗号或空格拼接多代码 | Wind 规范证券代码（如 `600519.SH`）。 |
| `asset` | `string \| null` | 条件必填（默认 `None`） | 沪深 `^[0-9]{6}\.(SH\|SZ\|BJ)$` | 单个规范证券代码，如 `600519.SH`。 |
| `code` | `string \| null` | 条件必填（默认 `None`） | 规范证券代码 | 证券代码。 |
| `dataset` | `string \| null` | 可选，默认 `"fund_flow"` | 当前支持 `"fund_flow"`（技术指标待接入） | 指定要读取的数据集切片。 |
| `start_date` | `string \| null` | 结构化必填（默认 `None`） | ISO 日期 `YYYY-MM-DD`（或 `yyyyMMdd`） | 起始日期（含），结构化调用必填且跨度 `< 60` 天。 |
| `end_date` | `string \| null` | 结构化必填（默认 `None`） | ISO 日期 `YYYY-MM-DD`（或 `yyyyMMdd`） | 截止日期（含），结构化调用必填且 `start_date <= end_date`。 |
| `periods` | `list[str] \| int \| null` | 可选，默认 `None` | 保留兼容字段 | 当前资金流查询不使用此字段。 |
| `statements` | `list[str] \| null` | 可选，默认 `None` | 保留兼容字段 | 当前资金流查询不使用此字段。 |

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
    "asset": "600519.SH",
    "start_date": "2026-11-01",
    "end_date": "2026-11-20"
  }
}
```

#### 底层已接入数据源（get_stock_technicals）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 1 | `akshare` | 免费 + `akshare` SDK | 东财个股资金流（`fund_flow`） | 日期及主力/分档净流入额与占比 | 需起止日期且跨度 `< 60` 天；受上游限流影响；技术指标（MACD/RSI/BOLL）尚未接入。 |
| 2 | `wind` | 本机 Wind Excel | 沪深资金流（`fund_flow`） | 资金流指标 | 受 Excel 会话与 `< 60` 天区间限制。 |
| 问答（`question`） | `ext_finance_mcp` | 金融 MCP Bearer 令牌 | 自然语言 `question` 问答（`alpha_query`） | 依上游问答返回 | 传 `question` 且未传 `dataset` 时路由至 `alpha_query`。 |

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

获取股票波动率、回撤、Beta 等风险度量（`credential_required`，仅接入 `ext_finance_mcp`，未配置时显式返回 `data_capability_unavailable`）。 具体数据源与凭据约束见下方「底层已接入数据源」。

#### 输入参数（get_risk_metrics）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识；同键同参复用原查询，改参拒绝。 |
| `question` | `string \| null` | 可选，默认 `None` | 长度 `<= 500` 非空字符串 | 自然语言筛选/查询条件；路由至已配置的 `ext_finance_mcp`，未配置时拒绝。 |
| `lang` | `string` | 可选，默认 `'中文'` | 枚举：`"中文"` / `"English"`（部分工具含 `"CNS"` / `"ENS"`） | 自然语言查询或返回语言设置。 |
| `windcode` | `string \| null` | 条件必填（默认 `None`） | 单只规范代码，禁止逗号或空格拼接多代码 | Wind 规范证券代码（如 `600519.SH`）。 |
| `asset` | `string \| null` | 条件必填（默认 `None`） | 沪深 `^[0-9]{6}\.(SH\|SZ)$` 或美股 `*.US`（视工具） | 单个规范证券代码，如 `600519.SH`。 |
| `code` | `string \| null` | 条件必填（默认 `None`） | 规范证券代码 | 证券代码。 |
| `dataset` | `string \| null` | 可选，默认 `None` | 长度 `<= 64` | 保留兼容字段。 |
| `start_date` | `string \| null` | 可选，默认 `None` | ISO 日期 `YYYY-MM-DD`（或 `yyyyMMdd`） | 起始日期（含），须满足 `start_date <= end_date`。 |
| `end_date` | `string \| null` | 可选，默认 `None` | ISO 日期 `YYYY-MM-DD`（或 `yyyyMMdd`） | 截止日期（含）。 |
| `periods` | `list[str] \| int \| null` | 可选，默认 `None` | 报告期字符串列表或整数期数 | 保留兼容字段。 |
| `statements` | `list[str] \| null` | 可选，默认 `None` | 报表类别名称列表 | 保留兼容字段。 |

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
| 1 | `ext_finance_mcp` | 金融 MCP Bearer 令牌（`credential_required`） | 沪深 A 股风险指标（`risk_metrics`）及 `alpha_query` | Beta、波动率、Sharpe 等风险字段 | `wind`/`tinysoft`/`akshare` 未接入；未配置金融 MCP 令牌时 fail-closed 返回 `data_capability_unavailable`。 |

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
| 专用（`income_statement`） | `akshare` | 免费 + `akshare` SDK | 新浪利润表（最多 8 期） | `report_period`, `item_title`, `item_value` | 单位与累计口径未知，不得换算。 |
| 专用（`profitability`/`cash_flow`） | `baostock` | 免费 + `baostock` SDK | 季末盈利能力与现金流比率 | `roeAvg`, `netProfit`, `MBRevenue`, `CFOToOR` 等 | 现金流仅原生比率，不可当作元。 |
| 独立（美股） | `openbb` | `RWB_OPENBB_PYTHON` | 美股 `.US` 四类基本面 | `equity_income`/`balance`/`cash`/`ratios` | 币种与 PIT 未认证；约 8–10s。 |
| 专用 | `ext_eastmoney` | 免费公开接口 | `financial_highlights` | `REPORTDATE`、营收、归母净利、ROE | 每页最多 20 行。 |
| 扩展 | `ext_gjresearch` | GJ-Research MCP Bearer 令牌 | 国金金工 GJ-Research MCP（港股/中债可转债/衍生品/财联社历史新闻/研报全文） | 原生字段 | 非 PIT。 |
| 扩展 | `ext_sec_edgar` | 免费公开 HTTPS | SEC EDGAR 官方 10-K/10-Q/XBRL/13F | SEC 原始字段 | 非 PIT。 |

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
| 固定 | `ext_eastmoney` | 免费公开接口 | 东财 F10 概况（`profile`）与经营要点（`operations`） | `ORG_PROFILE`, `KEYWORD`, `MAINPOINT_CONTENT` | 当前快照，历史 PIT 未认证；`tinysoft`/`wind` 未接入 `company_profile`。 |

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

状态：`available` · 覆盖中国公募基金（6 位代码）净值、档案、分红、披露持仓（`eastmoney_fund`，6 项 `available`）、仅自然语言问答（`search_funds`、`get_fund_performance`、`get_fund_holders`、`get_fund_company_info`，4 项 `qa_only`）以及规划待接入（`get_fund_price_indicators`，1 项 `planned`）。

| 工具 | 一句话用途 |
| --- | --- |
| `search_funds` | 基金筛选（`qa_only`，当前仅支持 `question` 走 `ext_finance_mcp` 问答） |
| `get_fund_price_indicators` | 基金行情截面指标（`planned`，结构化与问答均尚未接入） |
| `get_fund_kline` | 获取基金日线或历史净值走势（`eastmoney_fund`，支持 6 位基金代码） |
| `get_fund_quote` | 获取基金最新净值快照（`eastmoney_fund`，支持 6 位基金代码） |
| `get_fund_info` | 获取基金基本档案、管理人/托管人与费率结构（`eastmoney_fund` 或 `question` 问答） |
| `get_fund_financials` | 获取基金单位净值、累计净值与分红拆分记录（`eastmoney_fund` 或 `question` 问答） |
| `get_fund_holdings` | 获取基金定期披露的重仓股票与持仓明细（`eastmoney_fund` 或 `question` 问答） |
| `get_fund_performance` | 基金业绩与排名（`qa_only`，当前仅支持 `question` 走 `ext_finance_mcp` 问答） |
| `get_fund_holders` | 基金持有人户数与份额结构（`qa_only`，当前仅支持 `question` 走 `ext_finance_mcp` 问答） |
| `get_fund_company_info` | 基金管理公司档案与管理规模（`qa_only`，当前仅支持 `question` 走 `ext_finance_mcp` 问答） |
| `get_fund_detail` | 获取单只公募基金净值、档案、分红或已披露持仓（`eastmoney_fund`） |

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

按自然语言条件筛选基金（当前可用状态为 **`qa_only`**：结构化基金筛选尚未接入供应商，仅支持传 `question` 路由至已配置的 `ext_finance_mcp` `alpha_query` 问答）。 具体数据源与凭据约束见下方「底层已接入数据源」。

#### 输入参数（search_funds）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识；同键同参复用原查询，改参拒绝。 |
| `question` | `string \| null` | 条件必填（默认 `None`） | 长度 `<= 500` 非空字符串 | 自然语言基金筛选问题；路由至已配置的 `ext_finance_mcp`（`alpha_query`），未配置时拒绝。 |
| `lang` | `string` | 可选，默认 `'中文'` | 枚举：`"中文"` / `"English"`（部分工具含 `"CNS"` / `"ENS"`） | 自然语言查询或返回语言设置。 |
| `version` | `string \| null` | 可选，默认 `None` | 长度 `<= 64` | 保留兼容字段。 |
| `exchange` | `string \| null` | 可选，默认 `None` | 枚举：`"ALL"` / `"SH"` / `"SZ"` / `"BJ"` | 结构化基金筛选尚未接入（仅校验占位）。 |
| `board` | `string \| null` | 可选，默认 `None` | 枚举：`"all"` / `"main"` / `"chinext"` / `"star"` / `"bse"` | 结构化基金筛选尚未接入（仅校验占位）。 |
| `query` | `string \| null` | 可选，默认 `None` | 长度 `<= 128` | 结构化关键字筛选尚未接入（仅校验占位）。 |
| `limit` | `integer \| null` | 可选，默认 `None` | 整数 `1..500` | 保留兼容字段。 |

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
    "question": "筛选近一年收益表现较好的沪深300指数增强基金",
    "lang": "中文"
  }
}
```

#### 底层已接入数据源（search_funds）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 问答（`qa_only`） | `ext_finance_mcp` | 金融 MCP Bearer 令牌 | 自然语言 `question` 筛选基金（`alpha_query`） | 依上游问答返回 | 结构化基金检索尚未接入；未配置金融 MCP 令牌时 fail-closed 返回 `data_capability_unavailable`。 |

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

获取基金净值/二级市场行情截面指标（当前可用状态为 **`planned`**：结构化 `fund_data/price_indicators` 尚未接入任何数据源，且 schema 不包含 `question` 字段，执行将返回 `data_capability_not_integrated`）。 具体数据源与凭据约束见下方「底层已接入数据源」。

#### 输入参数（get_fund_price_indicators）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识；同键同参复用原查询，改参拒绝。 |
| `windcode` | `string \| null` | 条件必填（默认 `None`） | 单只规范代码，禁止逗号或空格拼接多代码 | Wind 规范基金代码（如 `510300.SH`）。 |
| `indexes` | `string \| list[str] \| null` | 可选，默认 `None` | 逗号分隔字符串或字符串列表 | 待读取的指标名称列表。 |
| `assets` | `list[str] \| null` | 条件必填（默认 `None`） | 长度 `1..20`、不重复的代码列表 | 批量查询的基金代码列表。 |
| `index_set` | `string \| null` | 可选，默认 `None` | 枚举：`"core-v1"` / `"terminal-v2"` / `"global-v1"` | 复用 `PriceIndicators` 契约保留字段。 |
| `fields` | `list[str] \| null` | 可选，默认 `None` | 受支持的标准化行情字段列表 | 请求返回的快照字段子集。 |
| `refresh` | `boolean` | 可选，默认 `False` | 布尔值（严格 `bool`） | 是否跳过缓存强制从源刷新。 |

#### 返回字段（get_fund_price_indicators）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | 查询 ID | 当前为 `planned`，执行时 fail-closed 返回 `data_capability_not_integrated`。 |
| `manifest.fields` | `object` | 依 `source` 与 `dataset` 声明 | 尚未接入，保留未知占位。 |
| `as_of` / `retrieved_at` | `string \| null` | ISO 8601 | 源观测/截止日期与实际取得时间。 |
| `limitations` / `missing` | `list[str]` | 状态清单 | 如实记录未接入状态。 |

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
| 规划待接入 | `planned` | — | 尚未接入（`fund_data` `price_indicators`） | — | 结构化来源与自然语言问答均尚未接入，执行显式返回 `data_capability_not_integrated`。 |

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
| 1 | `eastmoney_fund` | 免费免配置 | 中国公募基金历史净值（`nav`） | `date`, `unit_nav`, `cumulative_nav`, `daily_return` | 仅支持 6 位基金 `code`；场内分钟线及 `windcode` 尚未接入结构化源。 |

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
| 1 | `eastmoney_fund` | 免费免配置 | 中国公募基金最新净值快照（`nav`） | `date`, `unit_nav`, `cumulative_nav` | 仅支持 6 位基金 `code`（不传 `begin`/`end`）；场内分钟行情尚未接入。 |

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
| 1（结构化） | `eastmoney_fund` | 免费免配置 | 中国公募基金基本档案（`profile`） | `code`, `name`, `manager`, `custodian`, `fee_structure` | 仅支持 6 位 `code` 结构化查询；同时传 `code` 时不走问答。 |
| 问答（`question`） | `ext_finance_mcp` | 金融 MCP Bearer 令牌 | 自然语言 `question` 问答（`alpha_query`） | 依上游问答返回 | 仅传 `question`（不传 `code`）时路由至 `alpha_query`。 |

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
| 1（结构化） | `eastmoney_fund` | 免费免配置 | 中国公募基金净值与分红（`nav` / `distributions`） | `date`, `unit_nav`, `cumulative_nav`, `dividend` | 仅支持 6 位 `code` 结构化查询；未认证 PIT。 |
| 问答（`question`） | `ext_finance_mcp` | 金融 MCP Bearer 令牌 | 自然语言 `question` 问答（`alpha_query`） | 依上游问答返回 | 仅传 `question`（不传 `code`）时路由至 `alpha_query`。 |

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
| 1（结构化） | `eastmoney_fund` | 免费免配置 | 中国公募基金定期披露持仓（`holdings`） | `stock_code`, `stock_name`, `weight`, `report_period` | 仅支持 6 位 `code` 结构化查询；持仓按披露报告期返回。 |
| 问答（`question`） | `ext_finance_mcp` | 金融 MCP Bearer 令牌 | 自然语言 `question` 问答（`alpha_query`） | 依上游问答返回 | 仅传 `question`（不传 `code`）时路由至 `alpha_query`。 |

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

获取基金阶段收益、业绩排名与风控表现（当前可用状态为 **`qa_only`**：结构化 `performance` 数据集尚未接入任何数据源，仅支持不传 `code` 时通过 `question` 路由至已配置的 `ext_finance_mcp` `alpha_query` 问答）。 具体数据源与凭据约束见下方「底层已接入数据源」。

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
    "question": "易方达消费行业(110022)近三年阶段收益与同类排名表现如何？",
    "lang": "中文"
  }
}
```

#### 底层已接入数据源（get_fund_performance）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 问答（`qa_only`） | `ext_finance_mcp` | 金融 MCP Bearer 令牌 | 自然语言 `question` 问答（`alpha_query`） | 依上游问答返回 | 结构化 `code` 业绩查询尚未接入；未配置金融 MCP 令牌时 fail-closed 返回 `data_capability_unavailable`。 |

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

获取基金持有人户数与份额结构（当前可用状态为 **`qa_only`**：结构化 `holders` 数据集尚未接入任何数据源，仅支持不传 `code` 时通过 `question` 路由至已配置的 `ext_finance_mcp` `alpha_query` 问答）。 具体数据源与凭据约束见下方「底层已接入数据源」。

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
    "question": "易方达消费行业(110022)最新机构与个人持有人份额占比是多少？",
    "lang": "中文"
  }
}
```

#### 底层已接入数据源（get_fund_holders）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 问答（`qa_only`） | `ext_finance_mcp` | 金融 MCP Bearer 令牌 | 自然语言 `question` 问答（`alpha_query`） | 依上游问答返回 | 结构化 `code` 持有人查询尚未接入；未配置金融 MCP 令牌时 fail-closed 返回 `data_capability_unavailable`。 |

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

获取基金管理公司档案与管理规模信息（当前可用状态为 **`qa_only`**：结构化 `company_info` 数据集尚未接入任何数据源，仅支持不传 `code` 时通过 `question` 路由至已配置的 `ext_finance_mcp` `alpha_query` 问答）。 具体数据源与凭据约束见下方「底层已接入数据源」。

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
    "question": "易方达基金最新的公募管理规模和核心投研团队概况如何？",
    "lang": "中文"
  }
}
```

#### 底层已接入数据源（get_fund_company_info）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 问答（`qa_only`） | `ext_finance_mcp` | 金融 MCP Bearer 令牌 | 自然语言 `question` 问答（`alpha_query`） | 依上游问答返回 | 结构化 `code` 基金公司查询尚未接入；未配置金融 MCP 令牌时 fail-closed 返回 `data_capability_unavailable`。 |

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

状态：`available` · 覆盖沪深指数、`core-v1` / `terminal-v2` / `global-v1` 九指数快照与历史 K 线、东方财富行业/概念板块列表与成分/资金流、新浪行业分组（6 项 `available`，1 项 `qa_only`：`get_index_fundamentals`）。

| 工具 | 一句话用途 |
| --- | --- |
| `get_index_price_indicators` | 获取 `core-v1`/`terminal-v2`/`global-v1` 指数集快照或指定指数指标 |
| `get_index_kline` | 获取单个沪深指数或全球指数不复权历史日 K 线 |
| `get_index_quote` | 获取单个沪深指数或全球九指数最新可得快照，或沪深指数分钟线 |
| `get_index_basicinfo` | 获取东财行业/概念板块列表及成分股（`board_id`），或 `question` 问答 |
| `get_index_fundamentals` | 指数基本面与估值指标（`qa_only`，结构化估值未接入，支持 `question` 问答） |
| `get_index_technicals` | 获取东财行业/概念板块资金流向，或 `question` 问答 |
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
| 2（`core-v1`/`terminal-v2`） | `eastmoney_market` | 免费公开接口 | 核心 12 指数 / 终端 24 指数快照及指定指数集合 | `asset`, `name`, `price`, `change_pct`, `daily_bars` | 公开行情快照；依赖网络可达性。 |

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
| 2（A 股指数） | `tinysoft` | `CJ_KEY` + `cjpy` | 沪深指数不复权日 K | `date`, `open`, `high`, `low`, `close`, `volume` | 需有效天软账户配置。 |
| 3（A 股指数） | `wind` | 本机 Wind Excel | 沪深指数不复权日 K | `date`, `open`, `high`, `low`, `close`, `volume` | 受本机 Wind 会话与 60 日区间限制。 |
| 4（A 股指数） | `ext_finance_mcp` | 金融 MCP Bearer 令牌 | 沪深指数/市场日线（`market_bars`） | `date`, `open`, `high`, `low`, `close`, `volume` | 需配置金融 MCP 令牌。 |
| 5（A 股指数） | `akshare` | 免费 + `akshare` SDK | 沪深指数不复权日 K | `date`, `open`, `high`, `low`, `close`, `volume` | 受上游公开接口限流影响。 |
| 6（A 股指数） | `baostock` | 免费 + `baostock` SDK | 沪深指数不复权日 K | `date`, `open`, `high`, `low`, `close`, `volume` | 偶发连接超时（12s 预算）。 |
| 扩展 | `ext_gjresearch` | GJ-Research MCP Bearer 令牌 | 国金金工 GJ-Research MCP（港股/中债可转债/衍生品/财联社历史新闻/研报全文） | 原生字段 | 非 PIT。 |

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

获取单个沪深指数（`000/93*.SH`、`399*.SZ`）或全球九指数（`global-v1`：`SSE`、`CSI300`、`CHINEXT`、`SP500`、`NASDAQ`、`DJI`、`HSI`、`HSCEI`、`HSTECH`）最新可得快照；传 `begin`/`end` 时取沪深指数分钟线（**`begin`/`end` 分时仅支持沪深指数，全球指数传 `begin`/`end` 会返回 `global_index_intraday_unsupported`**）。 具体数据源与凭据约束见下方「底层已接入数据源」。

#### 输入参数（get_index_quote）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识；同键同参复用原查询，改参拒绝。 |
| `index` | `string \| null` | 条件必填（默认 `None`） | 沪深指数 `000/93*.SH`/`399*.SZ` 或全球九指数 ID（`SSE`/`CSI300`/`CHINEXT`/`SP500`/`NASDAQ`/`DJI`/`HSI`/`HSCEI`/`HSTECH`） | 指数标识（与 `windcode` 二选一）。 |
| `windcode` | `string \| null` | 条件必填（默认 `None`） | 沪深指数 `000/93*.SH`/`399*.SZ` 或全球九指数 ID，禁止逗号或空格拼接 | Wind 规范指数代码或全球指数 ID（与 `index` 二选一）。 |
| `begin` | `string \| null` | 可选，默认 `None` | 时间戳/日期字符串（仅沪深指数支持） | 分时或分钟行情起始时间，须与 `end` 成对提供；全球指数禁传。 |
| `end` | `string \| null` | 可选，默认 `None` | 时间戳/日期字符串（仅沪深指数支持） | 分时或分钟行情截止时间，须与 `begin` 成对提供；全球指数禁传。 |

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
    "index": "SP500"
  }
}
```

#### 底层已接入数据源（get_index_quote）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 1（`global-v1`） | `global_indices` | 免费公开接口（腾讯） | 全球九指数快照（`SSE`/`CSI300`/`CHINEXT`/`SP500`/`NASDAQ`/`DJI`/`HSI`/`HSCEI`/`HSTECH`） | `price`, `previous_close`, `change`, `change_pct` | 不支持 `begin`/`end` 分钟线（传则报 `global_index_intraday_unsupported`）。 |
| 2（A 股指数） | `tinysoft` | `CJ_KEY` + `cjpy` | 沪深指数最新快照与分钟线（`market_intraday`） | 指数代码、名称、点位、涨跌幅或分时 | 传 `begin`/`end` 时转 `market_intraday`。 |
| 3（A 股指数） | `wind` | 本机 Wind Excel | 沪深指数快照（`quotes`）与分时 | 指数代码、点位、涨跌幅 | 需本机 Wind Excel 会话。 |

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
| 1（板块/成分） | `eastmoney_market` | 免费公开接口 | 东财行业/概念板块及成分股（`boards` / `members`） | 板块代码、名称、领涨股与成分股列表 | 传 `kind`/`board_id` 时直达东财市场接口。 |
| 问答（`question`） | `ext_finance_mcp` | 金融 MCP Bearer 令牌 | 自然语言 `question` 查询（`alpha_query`） | 依上游问答返回 | 仅传 `question`（且未传 `kind`/`board_id`）时路由至 `alpha_query`。 |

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

获取指数基本面与估值指标（当前可用状态为 **`qa_only`**：结构化 `index_data/fundamentals` 尚未接入任何数据源，调用时应传 `question` 路由至已配置的 `ext_finance_mcp` `alpha_query` 问答；规范代码字段为 `windcode`，不接受 `index`）。 具体数据源与凭据约束见下方「底层已接入数据源」。

#### 输入参数（get_index_fundamentals）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识；同键同参复用原查询，改参拒绝。 |
| `question` | `string \| null` | 条件必填（默认 `None`） | 长度 `<= 500` 非空字符串 | 自然语言指数估值查询；路由至已配置的 `ext_finance_mcp`（`alpha_query`），未配置时拒绝。 |
| `lang` | `string` | 可选，默认 `'中文'` | 枚举：`"中文"` / `"English"`（部分工具含 `"CNS"` / `"ENS"`） | 自然语言查询或返回语言设置。 |
| `windcode` | `string \| null` | 条件可选（默认 `None`） | 单只规范代码，禁止逗号或空格拼接多代码 | 规范指数代码（如 `"000300.SH"`）；不可传 `index`。 |
| `asset` | `string \| null` | 可选，默认 `None` | 规范证券/指数代码 | 目标代码别名。 |
| `code` | `string \| null` | 可选，默认 `None` | 代码字符串 | 代码别名。 |
| `dataset` | `string \| null` | 可选，默认 `None` | 长度 `<= 64` | 指定读取切片（结构化 `fundamentals` 尚未接入）。 |
| `start_date` | `string \| null` | 可选，默认 `None` | ISO 日期 `YYYY-MM-DD`（或 `yyyyMMdd`） | 起始日期（含）。 |
| `end_date` | `string \| null` | 可选，默认 `None` | ISO 日期 `YYYY-MM-DD`（或 `yyyyMMdd`） | 截止日期（含）。 |
| `periods` | `list[str] \| int \| null` | 可选，默认 `None` | 报告期列表 | 保留兼容字段。 |
| `statements` | `list[str] \| null` | 可选，默认 `None` | 报表类别列表 | 保留兼容字段。 |
| `kind` | `string \| null` | 可选，默认 `None` | 枚举：`"industry"` / `"concept"` | 板块分类。 |
| `period` | `string \| null` | 可选，默认 `None` | 枚举：`"today"` / `"5d"` / `"10d"` | 板块资金周期。 |
| `board_id` | `string \| null` | 可选，默认 `None` | 正则 `^BK[0-9]{4,6}$` | 东方财富板块代码（传则转查 `members` 成分股）。 |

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
    "windcode": "000300.SH",
    "question": "沪深300当前滚动市盈率 PE-TTM 与近五年分位数是多少？",
    "lang": "中文"
  }
}
```

#### 底层已接入数据源（get_index_fundamentals）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 问答（`qa_only`） | `ext_finance_mcp` | 金融 MCP Bearer 令牌 | 自然语言 `question` 指数基本面/估值问答（`alpha_query`） | 依上游问答返回 | 结构化 `index_data/fundamentals` 尚未接入（不可传 `index`）；未配置金融 MCP 令牌时 fail-closed 返回 `data_capability_unavailable`。 |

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
| 1（板块资金流） | `eastmoney_market` | 免费公开接口 | 东财行业/概念板块资金流（`flows`） | 板块名称、今日/5日/10日主力净流入与涨跌幅 | 传 `kind`/`period` 时直达东财市场接口；指数技术指标尚未接入。 |
| 问答（`question`） | `ext_finance_mcp` | 金融 MCP Bearer 令牌 | 自然语言 `question` 问答（`alpha_query`） | 依上游问答返回 | 仅传 `question`（且未传 `kind`/`period`/`board_id`）时路由至 `alpha_query`。 |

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

状态：`credential_required` · 覆盖债券基本档案、发债主体信息、债券行情估值与发债主体财务数据（4 项均需已配置 `ext_finance_mcp` 金融 MCP 凭据），未配置时执行显式 fail-closed 返回 `data_capability_unavailable`。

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
| 1 | `ext_finance_mcp` | 金融 MCP Bearer 令牌（`credential_required`） | 债券基本档案（`bond_data`）及 `alpha_query` | 依上游债券接口返回 | `wind` 尚未接入 `bond_data`；未配置金融 MCP 令牌时 fail-closed 返回 `data_capability_unavailable`。 |
| 扩展 | `ext_gjresearch` | GJ-Research MCP Bearer 令牌 | 国金金工 GJ-Research MCP（港股/中债可转债/衍生品/财联社历史新闻/研报全文） | 原生字段 | 非 PIT。 |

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
| 1 | `ext_finance_mcp` | 金融 MCP Bearer 令牌（`credential_required`） | 发债主体基本资料（`bond_data`）及 `alpha_query` | 依上游债券接口返回 | `wind` 尚未接入 `bond_data`；未配置金融 MCP 令牌时 fail-closed 返回 `data_capability_unavailable`。 |
| 扩展 | `ext_gjresearch` | GJ-Research MCP Bearer 令牌 | 国金金工 GJ-Research MCP（港股/中债可转债/衍生品/财联社历史新闻/研报全文） | 原生字段 | 非 PIT。 |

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
| 1 | `ext_finance_mcp` | 金融 MCP Bearer 令牌（`credential_required`） | 债券行情与估值（`bond_data`）及 `alpha_query` | 依上游债券接口返回 | `wind` 尚未接入 `bond_data`；未配置金融 MCP 令牌时 fail-closed 返回 `data_capability_unavailable`。 |
| 扩展 | `ext_gjresearch` | GJ-Research MCP Bearer 令牌 | 国金金工 GJ-Research MCP（港股/中债可转债/衍生品/财联社历史新闻/研报全文） | 原生字段 | 非 PIT。 |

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
| 1 | `ext_finance_mcp` | 金融 MCP Bearer 令牌（`credential_required`） | 发债主体财务数据（`bond_data`）及 `alpha_query` | 依上游债券接口返回 | `wind` 尚未接入 `bond_data`；未配置金融 MCP 令牌时 fail-closed 返回 `data_capability_unavailable`。 |
| 扩展 | `ext_gjresearch` | GJ-Research MCP Bearer 令牌 | 国金金工 GJ-Research MCP（港股/中债可转债/衍生品/财联社历史新闻/研报全文） | 原生字段 | 非 PIT。 |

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
| 1 | `ext_finance_mcp` | 金融 MCP Bearer 令牌（`credential_required`） | 岗底斯沪深 A 股公告检索 | `id`, `asset`, `title`, `document_date`, `published_at`, `url`, `summary` | 支持 `query` 关键词或 `asset`+日期范围（最多 31 天）；受账号权限约束。 |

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

获取最近 1–100 条财经电报快讯快照，附原始链接与发布时间；当传入 `query` 时，对本次拉取的财联社电报快照（最多 100 条）执行**本地不区分大小写关键词过滤**，并用 `top_k` / `limit` 限制最终返回条数（**不代表服务端全库或历史日期检索**）。 具体数据源与凭据约束见下方「底层已接入数据源」。

#### 输入参数（get_financial_news）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识；同键同参复用原查询，改参拒绝。 |
| `query` | `string \| null` | 可选，默认 `None` | 字符串（长度 `<= 256`） | 本地关键词过滤词；传则先取最多 100 条财联社电报快照再在本地做不区分大小写匹配，非服务端历史全库搜索。 |
| `top_k` | `integer \| null` | 可选，默认 `None` | 整数 `1..100` | 返回条数上限；与 `limit` 同时传入时取两者较小值。 |
| `limit` | `integer \| null` | 可选，默认 `30` | 整数 `1..100` | 单次返回条数上限（未传 `query` 时同步作为拉取批次大小）。 |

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
    "query": "降准",
    "top_k": 10,
    "limit": 30
  }
}
```

#### 底层已接入数据源（get_financial_news）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 1 | `cls` | 免费免配置 | 最近 1–100 条财联社实时电报快照 | `id`, `content`, `published_at`, `source_url`, `doc_type`, `source` | `query` 仅在本次拉取的最多 100 条快照内做本地过滤，非完整历史检索，不具备回测 PIT 资格。 |
| 扩展 | `ext_fed_text` | 免费公开 HTTPS | 美联储与欧央行官方声明/演讲 RSS | 标题、链接、发布时间 | 非 PIT。 |
| 扩展 | `ext_gjresearch` | GJ-Research MCP Bearer 令牌 | 国金金工 GJ-Research MCP（港股/中债可转债/衍生品/财联社历史新闻/研报全文） | 原生字段 | 非 PIT。 |
| 扩展 | `ext_rss_feeds` | 免费公开 HTTPS | 受白名单约束的公开财经/央行 RSS | 标题、链接、摘要 | 非 PIT。 |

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
| 1 | `ext_finance_mcp` | 金融 MCP Bearer 令牌（`credential_required`） | 岗底斯沪深 A 股公告（`gangtise_documents`） | `id`, `asset`, `title`, `document_date`, `published_at`, `publisher`, `summary`, `url` | 单次区间最多 31 天；无历史时点保证。 |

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
| 1 | `ext_golddata` | 免费免配置 | Golddata 沪深 A 股关联资讯快照 | `asset`, `title`, `published_at`, `publisher`, `summary`, `url` | 可能含仅提及该证券的市场报道；无 PIT 保证。 |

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
| 1 | `ext_finance_mcp` | 金融 MCP Bearer 令牌（`credential_required`） | 岗底斯沪深 A 股内资研报（`gangtise_documents`） | `id`, `asset`, `title`, `document_date`, `published_at`, `publisher`, `summary`, `url` | 单次区间最多 31 天；无历史时点保证。 |
| 扩展 | `ext_gjresearch` | GJ-Research MCP Bearer 令牌 | 国金金工 GJ-Research MCP（港股/中债可转债/衍生品/财联社历史新闻/研报全文） | 原生字段 | 非 PIT。 |

---

### read_research_report

```python
read_research_report(
    request_id: str,
    report_id: str,
    report_source: Literal['domestic', 'foreign'] = 'domestic',
) -> dict
```

按研报编号读取国内研报全文 Markdown 或外资研报长摘要（通过 GJ-Research MCP）。具体数据源与凭据约束见下方「底层已接入数据源」。

#### 输入参数（read_research_report）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识。 |
| `report_id` | `string` | 必填 | 长度 `1..160` | 研报唯一编号。 |
| `report_source` | `string` | 可选，默认 `'domestic'` | 枚举：`domestic` / `foreign` | 国内研报或外资研报。 |

#### 返回字段（read_research_report）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `content` | `string` | Markdown | 国内研报正文全文；外资研报正文为空时显式标记 `partial`。 |

#### 调用示例（read_research_report）

```json
{
  "name": "read_research_report",
  "arguments": {
    "request_id": "read-research-report-001",
    "report_id": "849310980222",
    "report_source": "domestic"
  }
}
```

#### 底层已接入数据源（read_research_report）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 1 | `ext_gjresearch` | GJ-Research MCP Bearer 令牌（`credential_required`） | 国内研报全文 Markdown 与外资研报摘要 | `content`, `status`, `total_chars` | 部分外资研报仅提供长摘要无正文；非 PIT。 |

---

### get_earnings_transcript

```python
get_earnings_transcript(
    request_id: str,
    asset: str,
    limit: int = 10,
) -> dict
```

免密钥检索美股或港股上市公司业绩电话会纪要公开内容。具体数据源与凭据约束见下方「底层已接入数据源」。

#### 输入参数（get_earnings_transcript）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识。 |
| `asset` | `string` | 必填 | 美股或港股代码（如 `AAPL.US` / `00700.HK`） | 目标股票代码。 |
| `limit` | `integer` | 可选，默认 `10` | `1..50` | 返回条数上限。 |

#### 返回字段（get_earnings_transcript）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `excerpt` | `string` | 文本 | 公开业绩电话会纪要列表或正文片段。 |

#### 调用示例（get_earnings_transcript）

```json
{
  "name": "get_earnings_transcript",
  "arguments": {
    "request_id": "get-earnings-transcript-001",
    "asset": "AAPL.US",
    "limit": 5
  }
}
```

#### 底层已接入数据源（get_earnings_transcript）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 1 | `ext_earnings_transcripts` | 免费公开 HTTPS | 美股与港股公开业绩电话会纪要 | `source`, `url`, `excerpt` | 公开网页抓取，受上游页面结构变化影响；非 PIT。 |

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

状态：`available` · 覆盖中美与世界银行标准宏观序列、BEA 官方发布档案、外部公开宏观数据集（`ext_*`）、Forex Factory 跨市场财经日历与美联储 FOMC / 美国 BLS 官方发布日程，以及经 `tinysoft` 接入的复权因子序列。

| 工具 | 一句话用途 |
| --- | --- |
| `get_economic_data` | 获取标准中美/全球宏观序列、官方外部宏观数据集（`source`+`dataset`）或 `factor_macro` 指标 |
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

获取标准中美/全球宏观序列（`series`）、官方外部宏观数据集（`source`+`dataset`，含 `ext_fred`/`ext_nyfed`/`ext_treasury`/`ext_worldbank` 等）或已接入的 `factor_macro` 指标（`akshare`/`bea_archive`/`tinysoft`；注：Wind EDB 尚未接入，调用将 fail-closed）。 具体数据源与凭据约束见下方「底层已接入数据源」。

#### 输入参数（get_economic_data）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识；同键同参复用原查询，改参拒绝。 |
| `metricIdsStr` | `string \| null` | 条件必填（默认 `None`） | 长度 `<= 500` | 指标 ID 字符串（经 `factor_macro` 路由；Wind EDB 尚未接入）。 |
| `beginDate` | `string \| null` | 可选，默认 `None` | 格式 `yyyyMMdd` 或 `YYYY-MM-DD` | 起始日期。 |
| `endDate` | `string \| null` | 可选，默认 `None` | 格式 `yyyyMMdd` 或 `YYYY-MM-DD` | 截止日期。 |
| `freq` | `string \| null` | 可选，默认 `None` | 长度 `<= 16` | 频率参数。 |
| `magnitude` | `string \| null` | 可选，默认 `None` | 长度 `<= 16` | 量纲参数。 |
| `currency` | `string \| null` | 可选，默认 `None` | 长度 `<= 16` | 币种参数。 |
| `series` | `string \| null` | 条件必填（默认 `None`） | 宏观序列 ID（`cn_cpi`..`world_cpi`） | 标准宏观时间序列标识。 |
| `start_date` | `string \| null` | 条件必填（默认 `None`） | ISO 日期 `YYYY-MM-DD`（或 `yyyyMMdd`） | 起始日期（含），须满足 `start_date <= end_date`。 |
| `end_date` | `string \| null` | 条件必填（默认 `None`） | ISO 日期 `YYYY-MM-DD`（或 `yyyyMMdd`） | 截止日期（含）。 |
| `source` | `string \| null` | 条件必填（默认 `None`） | 正则 `^[a-z0-9_]{1,64}$` | 外部来源 ID（如 `ext_fred`、`ext_nyfed`、`ext_wgc` 等）。 |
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
| 1（`series`） | `akshare` | 免费 + `akshare` SDK | 中国 CPI/GDP/PMI/M2（`cn_*`） | `NATIONAL_SAME`, `SUM_SAME`, `MAKE_INDEX`, `BASIC_CURRENCY_SAME` | 不提供历史修订 PIT。 |
| 1（`series`） | `ext_fred` | 免费免 Key | 美国 FRED 序列（`us_dff`/`us_dgs10`/`us_cpi`/`us_unrate`） | `observation_date` + 对应序列列 | 单次最多 366 自然日。 |
| 1（`series`） | `ext_nyfed` | 免费免 Key | 纽约联储 SOFR / SOFRAI（`us_sofr`） | `effectiveDate`, `percentRate`, `volumeInBillions` | 单次最多 366 自然日。 |
| 1（`series`） | `ext_treasury` | 免费免 Key | 美国财政部 TGA 现金余额（`us_tga`） | `record_date`, `open_today_bal`, `close_today_bal` | 单页上限 100 行。 |
| 1（`series`） | `ext_worldbank` | 免费免 Key | 世界银行全球年度 CPI（`world_cpi`） | `date`, `value`, `country`, `indicator` | 固定 `WLD` / `FP.CPI.TOTL.ZG`。 |
| 2（`factor_macro`） | `bea_archive` | 免费官方档案 | 2024Q2 美国实际 GDP 初值与二版 | `us_real_gdp_qoq_saar` | 限定历史截止区间，不代表终值。 |
| 3（`factor_macro`） | `tinysoft` | `CJ_KEY` + `cjpy` | 沪深 A 股复权因子、上市日期（`factor_macro`） | 复权定义与指定日复权因子 | 仅封闭复权因子与上市日，**不支持 Wind EDB**（Wind `factor_macro` 未接入）。 |
| 扩展 | `ext_gjresearch` | GJ-Research MCP Bearer 令牌 | 国金金工 GJ-Research MCP（港股/中债可转债/衍生品/财联社历史新闻/研报全文） | 原生字段 | 非 PIT。 |

另可通过 `source` + `dataset` 显式调用 `external_sources.json` 中已登记的其他公开外部数据集（如 `ext_wgc`、`ext_spdr`、`ext_kapsarc`、`ext_wallstreetcn` 等）。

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
| 扩展 | `ext_gjresearch` | GJ-Research MCP Bearer 令牌 | 国金金工 GJ-Research MCP（港股/中债可转债/衍生品/财联社历史新闻/研报全文） | 原生字段 | 非 PIT。 |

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
| 扩展 | `ext_trading_economics` | 免费公开 HTTPS | Trading Economics 财经日历 | 财经事件摘要 | 非 PIT。 |

---

## `analytics_data` · 通用结构化取数

状态：`credential_required` · 覆盖受严格参数校验约束的只读单表/库表结构查询（`mysql`）、自然语言结构化取数（`ext_finance_mcp`）及已配置外部结构化取数（`ext_daole`），均需本机数据库或外部供应商凭据。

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
| 1（库表结构/只读表） | `mysql` | 已配置本机 MySQL 凭据（`credential_required`） | 用户授权 MySQL 数据库与单表 | 白名单 `columns`、排序与分页结果 | 严格参数化只读查询，禁止任意 SQL 字符串。 |
| 2（问答/外部结构化） | `ext_finance_mcp` | 金融 MCP Bearer 令牌（`credential_required`） | `alpha_query` 问答或 `source="ext_finance_mcp"` | 依上游返回结构 | 未配置对应凭据时 fail-closed 返回 `data_capability_unavailable`。 |
| 3（外部结构化） | `ext_daole` | Daole 外部凭据（`credential_required`） | `source="ext_daole"` 结构化取数 | 依上游返回结构 | 未配置对应凭据时 fail-closed 返回 `data_capability_unavailable`。 |
| 扩展 | `ext_gjresearch` | GJ-Research MCP Bearer 令牌 | 国金金工 GJ-Research MCP（港股/中债可转债/衍生品/财联社历史新闻/研报全文） | 原生字段 | 非 PIT。 |

---

## CLI 调用入口（./rwb data）

`./rwb data` 在进程内构造 `Store` 与 `DataHub`（无需启动 Web 服务），支持与 HTTP API、MCP `/mcp` 及内部 DSH Agent 完全一致的 7 域 52 工具契约；所有子命令均支持 `--json` 机器输出（`--data-home` / `RESEARCH_DATA_HOME` 指定数据根，默认 `~/.research-workbench/research-web`，不泄露凭据或本地绝对路径）：

```bash
# 1. 查看 7 大 Wind 业务域目录
./rwb data domains --json

# 2. 按业务域或四态可用性离线筛选 52 个工具（零网络探测）
./rwb data tools --domain stock_data --status available --json

# 3. 查看指定工具的域归属、可用来源与完整输入 Schema
./rwb data describe get_fund_detail --json

# 4. 进程内执行 DataHub 查询（--param 自动保留 000001 等前导零字符串）
./rwb data run get_stock_kline --params '{"asset":"600519.SH","start_date":"2026-11-10","end_date":"2026-11-13"}' --limit 20 --json
./rwb data run get_fund_detail --param code=000001 --param dataset=nav --limit 10 --json

# 5. 只读检查本地数据源配置、凭据就绪态与 52 工具可用性摘要
./rwb data catalog --json
```

> **提示**：未配置商业凭据的 `credential_required` / `qa_only` 工具及处于 `planned` 状态的 `get_fund_price_indicators` 会按 `data_capability_unavailable` / `data_capability_not_integrated` fail-closed 报错并退出非零状态码。

---

## 后续工具与数据源接入规划（Roadmap）

以下为 DataHub 面向 Wind 七域统一底座的演进状态与后续规划（**四态可用性严格区分 `available` / `credential_required` / `qa_only` / `planned`，未配置外部厂商凭据的接口均保持 fail-closed**）：

| 阶段 | 所属域 / 底座 | 规划目标与交付内容 | 当前状态 |
| --- | --- | --- | --- |
| **Phase 1–6** | 核心行情、`index_data`、`financial_docs`、`economic_data` | A 股日 K/快照/F10/股东/龙虎榜/涨停池、OpenBB 美股、九指数 `global-v1`、岗底斯公告/研报、Golddata 资讯与情报雷达、中美及官方宏观日历。 | **已完成源码并统一经 DataHub 执行** |
| **Phase 1（SSOT 收敛）** | 全七域 52 工具 + `datahub/{domains,task_contracts,public_data}.py` | 契约所有权收敛至 `app/research_web/datahub/`，启用代码派生四态可用性与 OAuth 两级主 scope（`rwb.read` + `rwb.data.configured`），补齐 6 项工具契约与 WorkDisk `local_store` 路由登记。 | **已合入主线** |
| **Phase 2（四通道统一）** | HTTP API + MCP + 内部 DSH Agent + `./rwb data` CLI | 内部 DSH 运行时（`public-data.mjs`、`guard.mjs`）、能力中心、`qa_tools.py` 与 `./rwb data` CLI 全部收敛至同一 7 域 52 工具契约；退役旧 `datahub_*` 主动工具注册与旧 connector CLI 子命令（保留历史只读回放兼容）。 | **本轮交付（待同候选 CI 门禁核验）** |
| **后续持续增强** | `get_fund_price_indicators`、`qa_only` 结构化化、PIT 对拍 | 补齐基金截面/业绩/持有人/基金公司与指数估值结构化来源、扩大 Wind/iFinD/天软债券与风险指标实源覆盖、完善 `local_store` 与付费源自动化对拍。 | **规划中（不宣称已具备回测 PIT）** |

---

## `derivatives_data` · 衍生品与大宗商品

状态：`available` · 覆盖中国期货合约、日线与结算价、会员持仓与仓单、期权链与隐含波动率（IV），以及大宗商品现货与官方供需库存数据。

| 工具 | 一句话用途 |
| --- | --- |
| `search_derivatives` | 搜索期货与期权合约、主力映射、到期日及行权价信息 |
| `get_futures_kline` | 获取股指、国债或商品期货日线行情与结算价 |
| `get_futures_positions` | 获取期货持仓、会员龙虎榜、仓单及基差数据 |
| `get_option_chain` | 获取期权日行情、隐含波动率（IV）、希腊字母与 PCR 数据 |
| `get_commodity_spot` | 获取大宗商品与黄金现货价格行情数据 |
| `get_commodity_fundamentals` | 免密钥获取全球大宗商品官方价格指标、CFTC 持仓与供需库存数据 |

### search_derivatives

```python
search_derivatives(
    request_id: str,
    asset_type: Literal['futures', 'options', 'all'] = 'all',
    underlying: str | None = None,
    exchange: str | None = None,
    limit: int = 100,
) -> dict
```

搜索期货与期权合约、主力映射、到期日及行权价信息。

#### 输入参数（search_derivatives）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识。 |
| `asset_type` | `string` | 可选，默认 `'all'` | `'futures' \| 'options' \| 'all'` | 合约类别筛选。 |
| `underlying` | `string \| null` | 可选，默认 `None` | 标的代码或品种代码 | 期货/期权标的代码。 |
| `exchange` | `string \| null` | 可选，默认 `None` | 交易所代码 | 交易所筛选（如 `CFFEX`、`SHFE`）。 |
| `limit` | `integer` | 可选，默认 `100` | `1..500` | 返回条数上限。 |

#### 返回字段（search_derivatives）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | 查询 ID | 经 DataHub 冻结后的查询标识。 |
| `manifest.fields` | `object` | 依源声明 | 合约代码、交易所、到期日等字段定义。 |
| `as_of` / `retrieved_at` | `string \| null` | ISO 8601 | 观测日期与实际采集时间。 |

#### 调用示例（search_derivatives）

```json
{
  "name": "search_derivatives",
  "arguments": {
    "request_id": "search-derivatives-001",
    "asset_type": "futures",
    "limit": 50
  }
}
```

#### 底层已接入数据源（search_derivatives）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 1 | `ext_gjresearch` | GJ-Research MCP Bearer 令牌 | 中国期货与期权合约目录 | 合约代码、交易所、到期日等原生字段 | 非 PIT。 |
| 扩展 | `ext_global_commodity` | 免费公开 HTTPS | 世界银行/CFTC 大宗商品供需与库存 | 官方原始字段 | 非 PIT。 |

---

### get_futures_kline

```python
get_futures_kline(
    request_id: str,
    asset: str,
    start_date: str | None = None,
    end_date: str | None = None,
    limit: int = 200,
) -> dict
```

获取股指、国债或商品期货日线行情与结算价。

#### 输入参数（get_futures_kline）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识。 |
| `asset` | `string` | 必填 | 期货合约代码 | 如 `IF2612`、`AU2606`。 |
| `start_date` | `string \| null` | 可选，默认 `None` | `YYYY-MM-DD` | 起始日期。 |
| `end_date` | `string \| null` | 可选，默认 `None` | `YYYY-MM-DD` | 截止日期。 |
| `limit` | `integer` | 可选，默认 `200` | `1..500` | 返回条数上限。 |

#### 返回字段（get_futures_kline）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | 查询 ID | 经 DataHub 冻结后的查询标识。 |
| `manifest.fields` | `object` | 依源声明 | 开高低收、结算价、成交量、持仓量字段元数据。 |
| `as_of` / `retrieved_at` | `string \| null` | ISO 8601 | 观测日期与实际采集时间。 |

#### 调用示例（get_futures_kline）

```json
{
  "name": "get_futures_kline",
  "arguments": {
    "request_id": "get-futures-kline-001",
    "asset": "IF2612",
    "start_date": "2026-11-01",
    "end_date": "2026-11-30"
  }
}
```

#### 底层已接入数据源（get_futures_kline）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 1 | `ext_gjresearch` | GJ-Research MCP Bearer 令牌 | 中国期货日线与结算价 | 开高低收、结算价、成交量、持仓量 | 非 PIT。 |
| 扩展 | `ext_global_commodity` | 免费公开 HTTPS | 世界银行/CFTC 大宗商品供需与库存 | 官方原始字段 | 非 PIT。 |

---

### get_futures_positions

```python
get_futures_positions(
    request_id: str,
    asset: str,
    start_date: str | None = None,
    end_date: str | None = None,
    limit: int = 200,
) -> dict
```

获取期货持仓、会员龙虎榜、仓单及基差数据。

#### 输入参数（get_futures_positions）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识。 |
| `asset` | `string` | 必填 | 期货合约或品种代码 | 如 `IF2612`。 |
| `start_date` | `string \| null` | 可选，默认 `None` | `YYYY-MM-DD` | 起始日期。 |
| `end_date` | `string \| null` | 可选，默认 `None` | `YYYY-MM-DD` | 截止日期。 |
| `limit` | `integer` | 可选，默认 `200` | `1..500` | 返回条数上限。 |

#### 返回字段（get_futures_positions）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | 查询 ID | 经 DataHub 冻结后的查询标识。 |
| `manifest.fields` | `object` | 依源声明 | 会员多空持仓、增减变化字段元数据。 |
| `as_of` / `retrieved_at` | `string \| null` | ISO 8601 | 观测日期与实际采集时间。 |

#### 调用示例（get_futures_positions）

```json
{
  "name": "get_futures_positions",
  "arguments": {
    "request_id": "get-futures-positions-001",
    "asset": "IF2612",
    "start_date": "2026-11-01",
    "end_date": "2026-11-30"
  }
}
```

#### 底层已接入数据源（get_futures_positions）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 1 | `ext_gjresearch` | GJ-Research MCP Bearer 令牌 | 期货会员持仓与龙虎榜 | 多空持仓、增减变化 | 非 PIT。 |
| 扩展 | `ext_global_commodity` | 免费公开 HTTPS | 世界银行/CFTC 大宗商品供需与库存 | 官方原始字段 | 非 PIT。 |

---

### get_option_chain

```python
get_option_chain(
    request_id: str,
    underlying: str | None = None,
    trade_date: str | None = None,
    dataset: Literal['option_chain', 'option_iv'] = 'option_chain',
    limit: int = 200,
) -> dict
```

获取期权日行情、隐含波动率（IV）、希腊字母与 PCR 数据。

#### 输入参数（get_option_chain）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识。 |
| `underlying` | `string \| null` | 可选，默认 `None` | 期权标的代码 | 如 `510050.SH`。 |
| `trade_date` | `string \| null` | 可选，默认 `None` | `YYYY-MM-DD` | 交易日截面。 |
| `dataset` | `string` | 可选，默认 `'option_chain'` | `'option_chain' \| 'option_iv'` | 切片类型。 |
| `limit` | `integer` | 可选，默认 `200` | `1..500` | 返回条数上限。 |

#### 返回字段（get_option_chain）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | 查询 ID | 经 DataHub 冻结后的查询标识。 |
| `manifest.fields` | `object` | 依源声明 | 合约代码、收盘价、IV、希腊字母字段元数据。 |
| `as_of` / `retrieved_at` | `string \| null` | ISO 8601 | 观测日期与实际采集时间。 |

#### 调用示例（get_option_chain）

```json
{
  "name": "get_option_chain",
  "arguments": {
    "request_id": "get-option-chain-001",
    "trade_date": "2026-11-27",
    "dataset": "option_chain"
  }
}
```

#### 底层已接入数据源（get_option_chain）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 1 | `ext_gjresearch` | GJ-Research MCP Bearer 令牌 | 期权日行情与隐含波动率 | 合约代码、收盘价、IV、希腊字母 | 非 PIT。 |
| 扩展 | `ext_global_commodity` | 免费公开 HTTPS | 世界银行/CFTC 大宗商品供需与库存 | 官方原始字段 | 非 PIT。 |

---

### get_commodity_spot

```python
get_commodity_spot(
    request_id: str,
    asset: str | None = None,
    start_date: str | None = None,
    end_date: str | None = None,
    limit: int = 200,
) -> dict
```

获取大宗商品与黄金现货价格行情数据。

#### 输入参数（get_commodity_spot）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识。 |
| `asset` | `string \| null` | 可选，默认 `None` | 现货合约代码 | 如 `AU9999`。 |
| `start_date` | `string \| null` | 可选，默认 `None` | `YYYY-MM-DD` | 起始日期。 |
| `end_date` | `string \| null` | 可选，默认 `None` | `YYYY-MM-DD` | 截止日期。 |
| `limit` | `integer` | 可选，默认 `200` | `1..500` | 返回条数上限。 |

#### 返回字段（get_commodity_spot）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | 查询 ID | 经 DataHub 冻结后的查询标识。 |
| `manifest.fields` | `object` | 依源声明 | 交易日、开高低收、成交量字段元数据。 |
| `as_of` / `retrieved_at` | `string \| null` | ISO 8601 | 观测日期与实际采集时间。 |

#### 调用示例（get_commodity_spot）

```json
{
  "name": "get_commodity_spot",
  "arguments": {
    "request_id": "get-commodity-spot-001",
    "start_date": "2026-11-01",
    "end_date": "2026-11-30"
  }
}
```

#### 底层已接入数据源（get_commodity_spot）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 1 | `ext_gjresearch` | GJ-Research MCP Bearer 令牌 | 黄金等现货行情 | 交易日、开高低收、成交量 | 非 PIT。 |
| 扩展 | `ext_global_commodity` | 免费公开 HTTPS | 世界银行/CFTC 大宗商品供需与库存 | 官方原始字段 | 非 PIT。 |

---

### get_commodity_fundamentals

```python
get_commodity_fundamentals(
    request_id: str,
    dataset: Literal['worldbank_pink_sheet', 'cftc_disaggregated'] = 'worldbank_pink_sheet',
    commodity: str | None = None,
    indicator: str | None = None,
    limit: int = 100,
) -> dict
```

免密钥获取全球大宗商品官方价格指标、CFTC 持仓与供需库存数据。

#### 输入参数（get_commodity_fundamentals）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识。 |
| `dataset` | `string` | 可选，默认 `'worldbank_pink_sheet'` | `'worldbank_pink_sheet' \| 'cftc_disaggregated'` | 官方数据集标识。 |
| `commodity` | `string \| null` | 可选，默认 `None` | 品种关键词 | 如 `GOLD`、`CRUDE`。 |
| `indicator` | `string \| null` | 可选，默认 `None` | 指标代码 | 世界银行或 CFTC 指标代码。 |
| `limit` | `integer` | 可选，默认 `100` | `1..500` | 返回条数上限。 |

#### 返回字段（get_commodity_fundamentals）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | 查询 ID | 经 DataHub 冻结后的查询标识。 |
| `manifest.fields` | `object` | 依源声明 | 官方大宗商品价格、持仓与供需字段元数据。 |
| `as_of` / `retrieved_at` | `string \| null` | ISO 8601 | 观测日期与实际采集时间。 |

#### 调用示例（get_commodity_fundamentals）

```json
{
  "name": "get_commodity_fundamentals",
  "arguments": {
    "request_id": "get-commodity-fundamentals-001",
    "dataset": "cftc_disaggregated",
    "commodity": "GOLD"
  }
}
```

#### 底层已接入数据源（get_commodity_fundamentals）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 1 | `ext_global_commodity` | 免费公开 HTTPS | 世界银行 Pink Sheet 与 CFTC 持仓 | 官方原始 JSON 字段 | 非 PIT。 |

---

## `industry_alt_data` · 产业链与另类数据

状态：`available` · 覆盖 AI 与半导体七层供应链景气度指标、Polymarket 预测市场事件概率及美国 ICI 基金资金流。

| 工具 | 一句话用途 |
| --- | --- |
| `get_industry_chain_metrics` | 免密钥获取 AI 与半导体七层供应链及行业景气度中观指标 |
| `get_prediction_market_odds` | 免密钥获取 Polymarket 预测市场事件概率与隐含预期 |
| `get_global_fund_flows` | 免密钥获取美国 ICI 共同基金与 ETF 资金流公开统计 |

### get_industry_chain_metrics

```python
get_industry_chain_metrics(
    request_id: str,
    metric: str = 'semi_ip',
    start_date: str | None = None,
    end_date: str | None = None,
    limit: int = 200,
) -> dict
```

免密钥获取 AI 与半导体七层供应链及行业景气度中观指标。

#### 输入参数（get_industry_chain_metrics）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识。 |
| `metric` | `string` | 可选，默认 `'semi_ip'` | 产业链指标别名 | 如 `semi_ip`、`computer_orders`、`datacenter_power`。 |
| `start_date` | `string \| null` | 可选，默认 `None` | `YYYY-MM-DD` | 起始日期。 |
| `end_date` | `string \| null` | 可选，默认 `None` | `YYYY-MM-DD` | 截止日期。 |
| `limit` | `integer` | 可选，默认 `200` | `1..500` | 返回条数上限。 |

#### 返回字段（get_industry_chain_metrics）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | 查询 ID | 经 DataHub 冻结后的查询标识。 |
| `manifest.fields` | `object` | 依源声明 | `DATE` 及产业链指标原值字段元数据。 |
| `as_of` / `retrieved_at` | `string \| null` | ISO 8601 | 观测日期与实际采集时间。 |

#### 调用示例（get_industry_chain_metrics）

```json
{
  "name": "get_industry_chain_metrics",
  "arguments": {
    "request_id": "get-industry-chain-metrics-001",
    "metric": "semi_ip"
  }
}
```

#### 底层已接入数据源（get_industry_chain_metrics）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 1 | `ext_tech_industry` | 免费公开 HTTPS | FRED 科技产业链序列与 SEC 资本开支 | `DATE`、指标原值 | 非 PIT。 |

---

### get_prediction_market_odds

```python
get_prediction_market_odds(
    request_id: str,
    dataset: Literal['markets', 'events'] = 'markets',
    category: str | None = None,
    query: str | None = None,
    limit: int = 50,
) -> dict
```

免密钥获取 Polymarket 预测市场事件概率与隐含预期。

#### 输入参数（get_prediction_market_odds）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识。 |
| `dataset` | `string` | 可选，默认 `'markets'` | `'markets' \| 'events'` | 市场或事件维度。 |
| `category` | `string \| null` | 可选，默认 `None` | 分类关键词 | 如 `macro`、`geopolitics`。 |
| `query` | `string \| null` | 可选，默认 `None` | 搜索词 | 关键词筛选。 |
| `limit` | `integer` | 可选，默认 `50` | `1..200` | 返回条数上限。 |

#### 返回字段（get_prediction_market_odds）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | 查询 ID | 经 DataHub 冻结后的查询标识。 |
| `manifest.fields` | `object` | 依源声明 | `question`、`outcomePrices`、`volume` 等字段元数据。 |
| `as_of` / `retrieved_at` | `string \| null` | ISO 8601 | 观测日期与实际采集时间。 |

#### 调用示例（get_prediction_market_odds）

```json
{
  "name": "get_prediction_market_odds",
  "arguments": {
    "request_id": "get-prediction-market-odds-001",
    "dataset": "markets",
    "category": "macro"
  }
}
```

#### 底层已接入数据源（get_prediction_market_odds）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 1 | `ext_polymarket` | 免费公开 HTTPS | Polymarket Gamma API 活跃市场与事件 | `question`, `outcomePrices`, `volume` | 仅反映市场预期概率；非 PIT。 |

---

### get_global_fund_flows

```python
get_global_fund_flows(
    request_id: str,
    dataset: Literal['weekly_flows'] = 'weekly_flows',
    limit: int = 50,
) -> dict
```

免密钥获取美国 ICI 共同基金与 ETF 资金流公开统计。

#### 输入参数（get_global_fund_flows）

| 参数名 | 类型 | 必填 / 默认值 | 输入格式与约束 | 说明 |
| --- | --- | --- | --- | --- |
| `request_id` | `string` | 必填 | 正则 `^[A-Za-z0-9_.:-]{1,64}$` | 幂等请求标识。 |
| `dataset` | `string` | 可选，默认 `'weekly_flows'` | `'weekly_flows'` | 资金流统计切片。 |
| `limit` | `integer` | 可选，默认 `50` | `1..200` | 返回条数上限。 |

#### 返回字段（get_global_fund_flows）

| 字段名 | 类型 | 单位 / 口径 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | 查询 ID | 经 DataHub 冻结后的查询标识。 |
| `manifest.fields` | `object` | 依源声明 | `source`、`url`、`excerpt` 等字段元数据。 |
| `as_of` / `retrieved_at` | `string \| null` | ISO 8601 | 观测日期与实际采集时间。 |

#### 调用示例（get_global_fund_flows）

```json
{
  "name": "get_global_fund_flows",
  "arguments": {
    "request_id": "get-global-fund-flows-001",
    "dataset": "weekly_flows"
  }
}
```

#### 底层已接入数据源（get_global_fund_flows）

| 优先级 | 来源 ID | 凭据 / 依赖 | 覆盖范围 | 实际提供的字段 | 已知限制 |
| --- | --- | --- | --- | --- | --- |
| 1 | `ext_ici_fund_flows` | 免费公开 HTTPS | 美国 ICI 共同基金与 ETF 周度/月度资金流 | `source`, `url`, `excerpt` | 公开统计页抓取；非 PIT。 |

---

## 入站 MCP 协议配套工具与 OAuth 权限分级

入站 MCP（`/mcp`）对外暴露两级主 OAuth scope（不再在发现元数据中主动广告已废弃的 `rwb.data.query`；为保持已有授权兼容，服务端继续识别旧 `rwb.data.query` 别名用于 `rwb_datahub_status` / `rwb_datahub_cancel`，但旧 `rwb.data.query` 令牌不会静默升级为 `rwb.data.configured`）。除 63 个九域业务工具外，协议层固定提供以下 **10 个 `rwb_*` 配套工具**：

| 工具 | 所需 Scope | 参数概要 | 返回与效果 |
| --- | --- | --- | --- |
| `rwb_capabilities_list` | `rwb.read` | 无参数 | 返回 `tools`、`scope`、`execution=false`、`contexts` 与已批准资料能力元数据（不触发外部取数）。 |
| `rwb_datasets_list` | `rwb.read` | `context_id` | 列出指定授权上下文内已获准分享的冻结数据集 `object_id` 列表。 |
| `rwb_dataset_read` | `rwb.read` | `context_id`、`dataset_id`、`offset=0`、`limit=100`、`view="rows"` | 读取已冻结行或 `manifest`（`limit` 最多 500），读取前校验原件与行文件 SHA-256。 |
| `rwb_source_read` | `rwb.read` | `context_id`、`file_id`（可选）、`offset=0`、`limit=12000` | 省略 `file_id` 列批准原文；传入时读取已校验冻结 UTF-8 原文片段。 |
| `rwb_datahub_catalog` | `rwb.read` + `rwb.data.configured` | 无参数 | 列出当前账号 `callable` 且 `allowed` 的来源、已实现绑定与 `business_domains` 九域目录（超预算时自动折叠 Schema 并指引 `rwb_datahub_describe_tool`）。 |
| `rwb_datahub_status` | `rwb.read` + `rwb.data.configured`（兼容旧别名 `rwb.data.query`） | `query_id`、`offset=0`、`limit=100` | 读取当前授权查询状态与冻结结果分页；`status=completed` 仅代表执行结束，须单独核对 `data_success`、单位与缺失。 |
| `rwb_datahub_cancel` | `rwb.read` + `rwb.data.configured`（兼容旧别名 `rwb.data.query`） | `query_id` | 取消当前授权的准确在途查询，保留已完成数据且不自动重取。 |
| `rwb_datahub_browse_domains` | `rwb.read` + `rwb.data.configured` | `domain_id`（可选） | 按九域浏览精简业务目录与核心直出标记（混合发现模式）。 |
| `rwb_datahub_describe_tool` | `rwb.read` + `rwb.data.configured` | `tool_name` | 按需获取单个业务工具的完整 JSON Schema 与所属域元数据。 |
| `rwb_datahub_execute_tool` | `rwb.read` + `rwb.data.configured` | `tool_name`、`arguments` | 在相同 OAuth 与冻结快照门禁下按名称执行任意已注册业务工具。 |

同一个 `request_id` 仅用于完全相同的输入参数；超时先查 `rwb_datahub_status`，不盲目重复提交。旧版 raw 查询入口已彻底移除。以下以 `rwb_dataset_read` 作为只读冻结档案读取契约样本：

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

读取一个已获准数据集的冻结行或 manifest（所需 Scope：`rwb.read`）；返回 `items`、`offset`、`limit`、`total`、`partial`（只要 `offset > 0` 即可能为 `true`，不等同于 `has_more`）、`manifest`、`manifest_sha256`、`rows_sha256`、`fragment_sha256`、`fragment_encoding`（`utf8_json_compact`）。原件损坏或变更时返回 `frozen_rows_changed` / `frozen_rows_invalid`，不降级。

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
