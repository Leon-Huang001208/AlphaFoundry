# Mac mini 常驻基线修复

<!-- architecture-review {"group":"dual-runtime","structure":"unchanged","reason":"受管 Native 联合升级沿原进程和 wheel 切换，显式记录旧验收基线并复用恢复事务，不新增运行节点或依赖。","diagrams":[]} -->
<!-- architecture-review {"group":"private-multiuser","structure":"unchanged","reason":"沿原 BirthFence 和双端健康检查切换，识别本机已存在的 T3 私网路由，仍由原网关和账户存储提供服务。","diagrams":[]} -->
<!-- architecture-review {"group":"datahub","structure":"unchanged","reason":"Phase 6 新闻在调用时读取原验收模式，消除常驻网关冷启动的循环导入，数据和权限合同沿原 DataHub。","diagrams":[]} -->
<!-- architecture-review {"group":"verification-workflow","structure":"unchanged","reason":"复用原联合升级检查及干净安装工作流，在精确文件集合中纳入引起网关冷启动问题的 Phase 6 适配器。","diagrams":[]} -->

Mac mini 上 Web 和私网网关均运行 `4b7c610f`。安装清单与两端一致，受管验收记录仍为
`df4efefa`。两份验收候选记录相同，原验收 wheel 的 SHA-256 已复验。
只读预检另复现了网关冷启动循环导入和已存在的 T3 私网 8443 路由不匹配，修复后
原常驻绑定与私网检查均通过。两端实际升级、生产文档和四项取数须在合并后验证。
