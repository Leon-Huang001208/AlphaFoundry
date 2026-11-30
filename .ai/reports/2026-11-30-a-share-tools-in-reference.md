# A 股数据源的七域工具入口

Mac mini，macOS Web 功能开发。四个具名业务工具覆盖现有 A 股取数来源及新增东财 F10 经营分析，文档中心提供逐来源调用表和独立工具详情。仍由原七域接入协议授权、提交和读取冻结结果。东财不稳定的旧行情端点及微信正文状态在表中显式记录。

<!-- architecture-review {"group":"datahub","structure":"unchanged","reason":"F10 经营要点沿原有固定 URL、原始响应和快照链，已有数据集从具名七域工具调用。","diagrams":[]} -->
<!-- architecture-review {"group":"inbound-mcp-readonly","structure":"unchanged","reason":"现有七域注册与权限内增加四个明确输入的工具，使用原账户查询、状态读取及快照合同。","diagrams":[]} -->
<!-- architecture-review {"group":"documentation","structure":"unchanged","reason":"沿原文档中心拆页及固定白名单增加工具参考页，数据参考页提供直达链接。","diagrams":[]} -->
<!-- architecture-review {"group":"verification-workflow","structure":"unchanged","reason":"原 MCP/DataHub CI 路径纳入固定文档入口及现有文档合同测试，无新增作业。","diagrams":[]} -->
<!-- architecture-review {"group":"ui","structure":"unchanged","reason":"更新现有 A 股研发进展文本，保留原静态展示。","diagrams":[]} -->
