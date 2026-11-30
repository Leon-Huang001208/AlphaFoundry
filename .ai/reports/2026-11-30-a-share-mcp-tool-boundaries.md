# A 股 MCP 工具拆分

macOS Web 功能开发。按用途拆分 A 股工具，保留四个旧直接调用入口及参考 URL。源码与自动化验证以本地候选为准。

<!-- architecture-review {"group":"inbound-mcp-readonly","structure":"unchanged","reason":"七域发现目录和直接调用列表采用各自的工具集合；两者沿用原 OAuth scope、账户上下文、查询提交和冻结快照读取。","diagrams":[]} -->
<!-- architecture-review {"group":"documentation","structure":"unchanged","reason":"沿用原 Markdown 拆页、HTML 构建、固定允许列表及只读提供器，旧 URL 用于迁移说明。","diagrams":[]} -->
<!-- architecture-review {"group":"verification-workflow","structure":"unchanged","reason":"新增参考页进入既有文档及 MCP/DataHub 范围，回归纳入原测试模块。","diagrams":[]} -->
