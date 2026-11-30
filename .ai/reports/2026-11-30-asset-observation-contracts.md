# 资产观察分类和行情合同

macOS Web 功能开发。个股调用共享行情快照构造。指数页面沿现有 DataHub 查询、账号权限和冻结结果接口展示实际数据。基金沿现有入口，债券的数据能力单独验收。商品规划见 [商品数据接入](../../docs/plans/2026-11-30-commodity-data.md)。

<!-- architecture-review {"group":"ui","structure":"unchanged","reason":"资产观察沿原 Web 壳、导航目录与研究台表单及现有快照渲染路径增补分类。","diagrams":[]} -->
<!-- architecture-review {"group":"datahub","structure":"unchanged","reason":"天软适配器沿原取数入口保留个股默认字段，并从指数原始行填写快照观测日期。","diagrams":[]} -->
<!-- architecture-review {"group":"workbench","structure":"unchanged","reason":"指数沿现有研究台查询路由和快照权限；个股仍沿现有资产 API 与同一 DataHub 服务。","diagrams":[]} -->
<!-- architecture-review {"group":"verification-workflow","structure":"unchanged","reason":"资产观察沿原 macOS 作业补齐静态资源校验，超时后以完整差异选择既有 DataHub 测试分支，保留原作业、完整变更范围校验与平台分工。","diagrams":[]} -->

本机定点验证使用合成 Wind 与基金响应。个股概览校验 MCP 与资产观察使用相同参数，并保留实际估值字段。指数报价覆盖提交、按分类读取和冻结快照回读。首轮定位到构造放错区块，修正后另发现 Wind 测试夹具需要显式就绪状态，已补齐。真实厂商和常驻实例单独验收。

候选 be5f7070 的 Project Constraints 发现 macOS 安装范围修改缺少 verification-workflow 架构复核；本记录补齐该复核。基线更新至包含 Phase 6 和共享 Web 工作流修复的 master。

候选 `5ee5114a` 的全量 Python 回归在 GitHub 作业上限取消，未取得全量通过证据。现有 MCP/DataHub 回归覆盖本次工作台和数据接口，按明确的三处入口源码及完整差异选择。

对 `1aeaae4` 的独立评审发现，个股共享快照请求的默认 price 字段会改变天软原生列，指数报价的日期也会退化为读取时刻。现保留原生字段并使用观测日期，增加对应 SDK 夹具断言。
