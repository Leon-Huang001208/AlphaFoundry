# JUnit 留存合同与 CI 范围

PR #386 的 `84f37a20` 通过 Project Constraints。Research Web Checks 运行 `46541650779` 在全量 Python 回归中被取消，证据暂存报告 `worker-1/pytest.log` 身份变化。

资源留存夹具补齐与租约节点对应的 JUnit 类名。Research Web Checks 专项允许配套的资源迭代测试夹具。Node 回归在修正前复现 `retention_only=false`，修正后覆盖工具与夹具同改、夹具独立改动和混入产品源码。Project Constraints 继续运行资源留存与再生成两组测试。

合入 PR #387 后，修改 CI 工作流的候选走四路完整检查。专项用例保留工具与夹具同改的覆盖，并验证工作流改动强制走完整检查。

`978ff0fd` 的 `contracts-tertiary`（`46585418072`）在 `test_refresh_timeout_budget_is_shared_across_provider_phases` 出现一项断言失败。CI 保留了测试名称和断言类型，具体断言未保留。本机在独立临时目录模拟共享 Excel 锁被占用，旧用例在等待后未返回 `ready`。测试改用私有锁路径和可控单调时钟，精确断言三阶段收到 0.5、0.45 和 0.4 秒预算。复用原四路检查和实际跨进程锁用例。

<!-- architecture-review {"group":"verification-workflow","structure":"unchanged","reason":"原 Research Web Checks 专项在工具锚点成立时接纳同一留存合同调用方的测试夹具。Project Constraints 保留资源留存与再生成用例，以 PR #387 的四路结构为基线，工作流变更继续触发完整范围。","diagrams":[]} -->
