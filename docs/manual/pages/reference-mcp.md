## Wind 七域业务工具（唯一取数入口）

RWB 入站 MCP 以 **Wind 七域目录**（`rwb.business_directory.v1`）作为统一的对外取数门面：调用方不直接选择底层数据源或厂商端点，所有公开源、付费终端、OpenBB 与上游金融 MCP 均由 DataHub 按域路由并生成冻结快照。完整演进背景见[DataHub 工具与技能层设计](../../../outputs/research-web-architecture/design-weknora-datahub.html#41-工具面)。

> **收口说明**：启用 `rwb.data.configured` 后，旧底层 raw 取数入口（`rwb_datahub_query`、`rwb_datahub_business_query`）已从默认 `tools/list` 隐藏并进入逐步退出周期，对外仅暴露下方 **10 个七域业务工具 + 3 个任务控制工具 + 4 个只读档案工具（共 17 个）**。源码已注册与常驻已部署分开标注，具体可见工具以当前令牌的 `tools/list` 为准。

| 域 ID | 域名称 | 域状态 | 已注册工具 | 内部 capability | 核心覆盖与边界 |
| --- | --- | --- | --- | --- | --- |
| stock_data | 股票数据 | available | `get_stock_kline` | `market_bars` | 沪深 A 股（截至昨日不复权日 K）及美股（`.US` 经 OpenBB `cboe` 日 K）；当日走快照，未验证复权拒绝。 |
| stock_data | 股票数据 | available | `get_stock_quote` | `market_snapshot` | 1–20 只 A 股最新可得行情快照；默认仅 `price`，源缺字段时拒绝。 |
| stock_data | 股票数据 | available | `get_stock_financials` | `financials` | A 股 `summary`/`income_statement`/`profitability`/`cash_flow`；美股 `.US` 经 OpenBB `income_statement`/`balance_sheet`/`cash_flow`/`ratios`。 |
| stock_data | 股票数据 | available | `get_stock_activity` | `market_activity` | 资金流/两融（起止 < 60 天）、`holder_count`、`holder_data`/`holder_details`（仅最新期）。 |
| stock_data | 股票数据 | available | `search_assets` | `search_assets` | 按名称或代码查 CN A 股身份；不支持基金/指数或条件选股。 |
| stock_data | 股票数据 | available | `get_trading_calendar` | `trading_calendar` | 查询 CN 已发布开闭市日历，展开每日 `is_trading_day`。 |
| fund_data | 基金数据 | available | `get_fund_detail` | `fund_data` | 6 位基金代码，`dataset` 限 `nav`/`profile`/`distributions`/`holdings`。 |
| index_data | 指数与板块数据 | available | `get_index_quote` | `index_data` | 单只沪深指数最新快照（`000`/`93` 开头 `.SH` 或 `399` 开头 `.SZ`）；无历史区间。 |
| bond_data | 债券数据 | reserved | — | — | 保留域，不注册占位工具。 |
| financial_docs | 公告、新闻与研究文档 | available | `get_financial_news` | `search_news` | 最近 1–100 条财联社电报快讯快照；不支持关键词或日期过滤。 |
| economic_data | 宏观与行业数据 | available | `get_economic_series` | `factor_macro` | 中国 `cn_cpi`/`cn_gdp`/`cn_pmi`/`cn_m2` 及美国官方 FRED `us_dff`/`us_dgs10`/`us_cpi`/`us_unrate`（最多 366 天），起止日期必填。 |
| analytics_data | 通用结构化取数 | reserved | — | — | 保留域，不开放自然语言通用取数兜底。 |

## 异步任务控制与目录（配套工具）

所有七域业务工具均采用异步提交：先返回 `id`，再通过以下配套工具读取冻结结果、取消任务或查询当前账号可调用来源（需要 `rwb.read` + `rwb.data.query` + `rwb.data.configured`）：

| 工具 | 输入概要 | 效果 |
| --- | --- | --- |
| `rwb_datahub_status` | `query_id`、`offset=0`、`limit=100` | 读取本次 grant 的状态与冻结结果；`completed` 后仍需核对 `data_success`。 |
| `rwb_datahub_cancel` | `query_id` | 取消准确的待完成查询，保留已完成数据。 |
| `rwb_datahub_catalog` | 无参数 | 列当前账号可调用来源、绑定与 `business_domains` 分组；不取源。 |

## `get_financial_news`

```python
get_financial_news(request_id, limit=30) -> dict
```

提交一条 `financial_docs` 域的财经电报快讯快照查询，经既有 `BusinessQuery(capability="search_news", source="auto")` 路由至 `cls` 财联社电报并创建冻结快照。

### 输入参数

| 参数 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| request_id | string（1–64 字符） | 必填 | 幂等请求标识；同键同参复用原查询，改参拒绝。 |
| limit | integer，1–100 | 30 | 返回最近电报条数；当前不支持关键词或日期区间参数。 |

### 返回字段

提交返回异步查询标识 `id`。经 `rwb_datahub_status(query_id=id)` 读取冻结结果后，每条记录保留以下规范字段（`manifest.fields` 同步声明字段字典）：

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| id | string | 上游电报唯一编号（`provider_document_id`）。 |
| content | string | 去除 HTML 标签后的快讯纯文本正文。 |
| published_at | string | ISO-8601 UTC 发布时间。 |
| source_url | string | 财联社原始详情链接。 |
| doc_type | string | 固定为 `news_flash`（规范文档类型）。 |
| source | string | 固定为 `cls`（数据来源标识）。 |

### 调用示例

```json
{
  "name": "get_financial_news",
  "arguments": {
    "request_id": "news-snapshot-001",
    "limit": 10
  }
}
```

### 权限与边界

需要 `rwb.read`、`rwb.data.query` 与 `rwb.data.configured` 三项 scope。传入未声明参数（如 `query`、`start_date`）或 `limit` 超出 `1–100` 会被严格 schema 校验拒绝；财联社电报属于公开快讯快照，非完整历史且不具备回测 PIT 资格。

## 角色与授权边界

| 角色 | 作用 | 阅读路径 |
| --- | --- | --- |
| RWB 入站 MCP | 外部客户端调用 RWB 的获准能力。 | 从本页与 MCP 使用指南开始。 |
| 上游金融 MCP | RWB 通过 DataHub 调用外部供应商。 | 查看数据来源目录与绑定。 |
| 客户端 / Registry / 安装 | 发现、配置并连接工具服务器。 | 查看 MCP Registry API；注册不等于调用成功。 |

`rwb.read` 仅能读取明确批准的 `public`/`synthetic` 冻结材料；额外取数能力需 `rwb.data.query` 与 `rwb.data.configured`，并受客户端登记、来源白名单及当前账号配置约束；旧令牌不会因升级或刷新自动增权。外部客户端不能选择账号目录、任意 URL、SQL 或主机命令，也不能取得厂商凭据。

## 幂等、异步和失败

同一个 `request_id` 只用于相同输入。保存返回的查询 `id`，再使用 `rwb_datahub_status` / `rwb_datahub_cancel`；超时后先查状态，不盲目重复取数。维护中、后端缺失、范围无权、原件校验失败或返回过大均需保留错误，不降级成任意读取或自动扩大授权。

## 只读冻结档案共享工具（`rwb.read` 场景）

以下 4 个工具不触发任何联网取数，仅用于在最低只读权限下把 RWB 中已批准分享的冻结快照与研究原文提供给外部客户端：

| 工具 | 输入 | 返回与效果 |
| --- | --- | --- |
| rwb_capabilities_list | 无参数 | 返回 tools、scope、execution、contexts 与批准能力元数据；不分配后端。 |
| rwb_datasets_list | context_id | 返回该上下文的 context_id 和 items；只列获准数据集。 |
| rwb_dataset_read | context_id、dataset_id、offset=0、limit=100、view=rows | 读取已冻结行或 manifest；limit 最多500，不重新取源。 |
| rwb_source_read | context_id、可选 file_id、offset=0、limit=12000 | 不给 file_id 时列批准来源；给定时读取已冻结文本。 |

读取行默认 100、最多 500；文本最多 12000 字符。材料列表中的标识叫 `object_id`；传给 `dataset_id` 或 `file_id` 时使用该值，不能按显示名称自行拼造。

## `rwb_dataset_read`

```python
rwb_dataset_read(context_id, dataset_id, offset=0, limit=100, view="rows") -> dict
```

读取一个已获准数据集的冻结行或 manifest。读取前校验原件哈希，不重新向供应商取数。

### 参数

| 参数 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| context_id | UUID 字符串 | 必填 | 当前授权返回的上下文标识。 |
| dataset_id | UUID 字符串 | 必填 | 数据集列表中该条材料的 object_id。 |
| offset | integer，≥0 | 0 | rows 视图跳过的记录数。 |
| limit | integer，1–500 | 100 | rows 视图本页最多返回的记录数。 |
| view | rows / manifest | rows | rows 返回分页数据；manifest 返回冻结清单。 |

### 返回值

返回字典。rows 视图包含以下字段；这张表描述已知返回字段，不排除额外元数据。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| items | array | 本页记录。字段结构取决于所读取的数据集。 |
| offset、limit | integer | 本次分页起点与上限。 |
| total | integer | 冻结行文件中的总记录数。 |
| partial | boolean | offset 大于0或本页未覆盖全部冻结行时为 true。 |
| manifest | object | 对应的冻结 manifest。 |
| manifest_sha256、rows_sha256 | string | 完整 manifest 与冻结行文件的校验值。 |
| fragment_sha256 | string | 本页记录片段的校验值。 |
| fragment_encoding | string | 固定为 utf8_json_compact。 |

`partial` 不能简单当成“还有下一页”：只要 `offset` 大于 0，即使已到最后一页，它仍可能为 `true`。

### 示例

```json
{
  "name": "rwb_dataset_read",
  "arguments": {
    "context_id": "<本次授权的 context_id>",
    "dataset_id": "<材料的 object_id>",
    "offset": 0,
    "limit": 10,
    "view": "rows"
  }
}
```

### 错误与限制

需要 `rwb.read` 及该上下文/材料的批准权限。原件发生变化或不可校验时读取失败（如 `frozen_rows_changed`、`frozen_rows_invalid`）；完整授权步骤见[MCP使用指南](../../../outputs/research-web-architecture/guide-mcp.html)，字段业务含义见[数据参考](../../../outputs/research-web-architecture/reference-data.html)。

## 相关指南

- [完成一次获准只读调用](../../../outputs/research-web-architecture/guide-mcp.html)
- [查询结果与字段语义](../../../outputs/research-web-architecture/reference-data.html)
- [Registry 和安装 API](../../../outputs/research-web-architecture/reference-api-mcp.html)
