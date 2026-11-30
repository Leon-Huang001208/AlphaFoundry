# A 股研究来源接入

Mac mini，macOS Web 功能开发。沿原 DataHub 外部来源目录、Provider、账号查询与快照链，
增补东方财富八个端点及新浪三个端点。历史股东户数可从原股票活动工具读取。文档中心通过
现有阅读页提供仓库维护清单入口。Wind 34 个工具逐项对照及全部来源状态分别维护在
[业务工具合同](../../docs/research-web-business-tools.md#七域工具缺口)和
[数据源清单](../../docs/DATA_SOURCES.md)。

2026-11-30 实调全部 11 个新增 Provider 端点，取到涨停池 226 行、九阳股东户数第一
页 20/65 行、九阳公告列表第一页 20/1,686 行及单页公告 HTML 等。
核对日期和结果计数，未将原生或复权未知日线加入标准不复权行情链。
东财单股和市场行情入口重测失败。公众号原始 HTML 超过现有正文读取上限，保留出处。
实取范围限上述样本，常驻服务与外部客户授权发现待验收。

<!-- architecture-review {"group":"datahub","structure":"unchanged","reason":"新增公开数据集和源字段校验，沿固定出站 Provider、Broker、快照及原件留存，无新服务或存储。","diagrams":[]} -->
<!-- architecture-review {"group":"inbound-mcp-readonly","structure":"unchanged","reason":"原股票活动工具增加有界东财户数分页，沿原授权、查询和状态读取。","diagrams":[]} -->
<!-- architecture-review {"group":"ui","structure":"unchanged","reason":"原研发进展页面读取新静态条目，文档中心复用现有参考页和链接。","diagrams":[]} -->

独立评审后补充报表必需日期和值校验。缺少覆盖的报表响应不会记为零记录。
东财公告正文固定读取首页，供应商显式返回其他页时拒绝。
