# A 股 MCP 工具拆分

macOS Web 功能开发。按用途拆分 A 股工具，退役四个旧直接调用入口和对应文档地址。源码与自动化验证以本地候选为准。

<!-- architecture-review {"group":"inbound-mcp-readonly","structure":"unchanged","reason":"七域发现目录和直接调用共用正式工具集合，沿用原 OAuth scope、账户上下文、查询提交和冻结快照读取。","diagrams":[]} -->
<!-- architecture-review {"group":"documentation","structure":"unchanged","reason":"沿用原 Markdown 拆页、HTML 构建、固定允许列表及只读提供器，已退役旧 URL 的构建产物和服务登记同步移除。","diagrams":[]} -->
<!-- architecture-review {"group":"verification-workflow","structure":"unchanged","reason":"新增参考页进入既有文档及 MCP/DataHub 范围，回归纳入原测试模块。","diagrams":[]} -->

四个旧工具的 17 个分支及参数转换收录于 [A 股工具迁移表](../../docs/research-web-mcp-facade.md#a-股工具迁移)。仓库内的客户端、Agent、Skill 注册和现役示例没有硬编码旧名称。使用动态发现的客户端通过现有授权查询 `tools/list` 或 `rwb_datahub_catalog`。静态绑定的外部客户端在切换前需更新工具名和参数。

本地通过 MCP HTTP 入口和测试 OAuth 授权验证目录 30/23 个条目及四个旧名称的 `tool_not_found`。用记录提交的夹具核对 17 个迁移分支、3 个可选参数变体和 2 个公告分支的上游查询 JSON 与原合同逐字相同。五个互斥或空值调用均在提交前被拒绝。线上客户端与实际供应商取数尚未验证。
