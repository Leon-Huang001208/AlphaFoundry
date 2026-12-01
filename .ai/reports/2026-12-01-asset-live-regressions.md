# 资产观察真实查询故障修复

macOS Web 功能修复，独立工作树及临时账号数据根。生产基线 `7a65a772` 下，个股报价可取，但指数 SDK 失败触发的 `market_bars` 共享熔断会阻止个股日线。指数两路 SDK 都失败时返回 `vendor_unreachable`。基金先前快照的会话已不存在，提交被拒，显式新会话可读取东方财富真实净值。

<!-- architecture-review {"group":"datahub","structure":"unchanged","reason":"通过既有 DataHub 熔断、AKShare 公共子进程及快照入口分别处理股票和指数日线。","diagrams":[]} -->
<!-- architecture-review {"group":"workbench","structure":"unchanged","reason":"在原查询受理入口区分失效会话，页面只对未受理请求使用既有新会话入口重试。","diagrams":[]} -->
<!-- architecture-review {"group":"ui","structure":"unchanged","reason":"复用原研究台查询表单及轮询，保持分类路由、现有账号会话权限与交接机制。","diagrams":[]} -->

回归先失败后通过。隔离 Mac Web 页面使用真实公开来源及临时研究存储验证：贵州茅台不复权日 K 经 AKShare 返回 484 行，末日 2026-11-30，图表已绘制；沪深 300 2026-11-24 至 2026-11-30 返回 5 行，并单独在禁用 SDK 主接口时通过新浪端点取回相同区间；基金旧会话返回 404，页面自动用新会话提交并取得 20 行真实东方财富净值，末日 2026-11-30。隔离实例不调用研究模型或生产凭据。常驻版本的修复验收须在切换后另行执行。
