# JUnit 留存合同与 CI 范围

PR #386 的 `84f37a20` 通过 Project Constraints。Research Web Checks 运行 `46541650779` 在全量 Python 回归中被取消，证据暂存报告 `worker-1/pytest.log` 身份变化。

资源留存夹具补齐与租约节点对应的 JUnit 类名。Research Web Checks 专项允许配套的资源迭代测试夹具。Node 回归在修正前复现 `retention_only=false`，修正后覆盖工具与夹具同改、夹具独立改动和混入产品源码。Project Constraints 继续运行资源留存与再生成两组测试。

<!-- architecture-review {"group":"verification-workflow","structure":"unchanged","reason":"原 Research Web Checks 专项在工具锚点成立时接纳同一留存合同调用方的测试夹具。Project Constraints 保留资源留存与再生成用例，现有作业、runner、触发器及测试执行入口保持。","diagrams":[]} -->
