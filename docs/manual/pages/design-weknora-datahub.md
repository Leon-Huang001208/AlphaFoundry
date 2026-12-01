按需要查工具、选来源或理解执行链。判断当前实例可用性时，先核对账号授权和来源配置，再看实际工具发现或取数结果。

## 工具目录与技能

- [MCP 工具参考](../../../outputs/research-web-architecture/reference-mcp.html)按七个业务域组织，列出已发布工具的输入、返回和调用样例。跨域公共工具、保留域和接入规划也从这里查。
- [连接 MCP 并发现已授权工具](../../../outputs/research-web-architecture/guide-mcp.html#发现当前授权的工具)说明如何取得当前令牌可见的目录。
- [研究技能参考](../../../outputs/research-web-architecture/reference-skills.html)和[使用技能](../../../outputs/research-web-architecture/guide-skills.html)说明工作流如何选用工具及需要哪些输入。

## 选源与数据口径

- [数据源清单](../../../outputs/research-web-architecture/reference-data-sources.html)列出行情和文本来源、覆盖边界、访问条件以及清单维护规则。
- [当前账号的数据目录](../../../outputs/research-web-architecture/guide-data.html)用于检查绑定、配置、授权及来源是否可调用。[数据字段与口径](../../../outputs/research-web-architecture/reference-data.html)说明单位、数据时点、PIT 与缺失结果。

## 股票 K 线与快照

- [股票工具目录](../../../outputs/research-web-architecture/reference-mcp-stock.html)汇集 K 线、快照、财务、股东、公告等股票工具。
- 查[股票 K 线](../../../outputs/research-web-architecture/reference-mcp-get-stock-kline.html)或[股票行情快照](../../../outputs/research-web-architecture/reference-mcp-get-stock-quote.html)的当前参数与返回字段。比较不同来源时同时核对[数据集语义](../../../outputs/research-web-architecture/reference-data.html#数据集语义)。

## 架构与职责

- [DataHub 查询、资产观察与 MCP](../../../outputs/research-web-architecture/architecture-guide.html#datahub-查询资产观察与-mcp)说明来源、查询、任务、快照及各入口授权的关系。
- 查 [DataHub HTTP API](../../../outputs/research-web-architecture/reference-api-datahub.html)或[资产观察 HTTP API](../../../outputs/research-web-architecture/reference-api-assets.html)的实际接口。

## 运行与验收

- [安装和日常检查](../../../outputs/research-web-architecture/operations-guide.html#日常检查)及[常见问题排查](../../../outputs/research-web-architecture/troubleshooting.html)用于确认服务、授权、来源和结果。
- [文档版本与覆盖范围](../../../outputs/research-web-architecture/documentation-version.html)说明参考手册包含哪些契约。执行完成和数据覆盖分别依据[查询完成与数据成功](../../../outputs/research-web-architecture/reference-data.html#查询完成与数据成功)核对。

## 历史设计与实施记录

[阅读完整的 17 节设计快照](https://github.com/Leon-Huang001208/ResearchWorkbench/blob/master/docs/manual/design-weknora-datahub.md)。其中保留早期候选工具、厂商比较、阶段计划、验收记录和当时的部署状态。
