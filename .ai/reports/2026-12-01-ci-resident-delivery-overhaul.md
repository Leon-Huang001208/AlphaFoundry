# Research Web CI 与已审常驻升级

<!-- architecture-review {"group":"verification-workflow","structure":"unchanged","reason":"迭代总览图的通用验证和自托管升级关系仍适用。Research Web Checks 在原 scope、四路合同和 check 汇总内区分 PR 定点和 master 全量，macOS Bootstrap 延用同一工作流。","diagrams":[]} -->
<!-- architecture-review {"group":"dual-runtime","structure":"unchanged","reason":"原 Native 操作员用已合入源码验证完整主线作业和同树 macOS 安装证据，随后进入原联合升级、维护围栏和恢复事务。产品运行时和安装入口仍沿用原有流程。","diagrams":[]} -->
<!-- architecture-review {"group":"private-multiuser","structure":"unchanged","reason":"新证据在联合升级进入停机和切换前核验。原 Host 和私有网关的锁、账号数据保全、凭据边界及恢复职责在原事务内执行。","diagrams":[]} -->

Mac mini 负责本机开发验收和 `macos-15` 干净安装证据。验证时绑定完整改动、独评的 PR head、合入树和实际 CI 作业。Windows 对应门由设备侧交接。实际常驻更新通过受审源码入口单独执行并核验。
