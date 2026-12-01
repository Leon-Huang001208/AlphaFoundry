# Research Web CI 并行与验收精简

适用基线为 `7a65a7723aa6ff651d1cdcc83b716d6e430ce4fc`。本轮在 macOS 开发，涉及仓库 CI、预检、文档治理及 resident 测试。

<!-- architecture-review {"group":"verification-workflow","structure":"unchanged","reason":"完整合同分片和聚合属于工作流内部实现，验收入口和受保护检查名称保持。","diagrams":[]} -->
<!-- architecture-review {"group":"documentation","structure":"unchanged","reason":"架构检查器改为复用现役模块文档中的本次复核，逐图用户审阅与架构文档入口保持。","diagrams":[]} -->

<!-- architecture-review {"group":"documentation-governance","structure":"unchanged","reason":"Python 文档入口继续调用同一个 Node 检查器，并转发真实 Git 基线。","diagrams":[]} -->

默认保护、正式平台验收和部署入口按项目既有合同执行。逐图复核沿用真实基线附带的原产物及记录，候选独立审阅绑定实际提交。

## 本机验证

- 固定 Node 24.19.0 运行 `node --test`，覆盖 `actions_quota_governance`、`verification_policy`、`research_web_architecture`、`documentation_governance`、`repository_cross_platform_contract`、`verification_receipt` 和 `research_web_tabbit_workflow`，350 项通过。
- `node .agents/project-constraints.mjs --project . --base 7a65a7723aa6ff651d1cdcc83b716d6e430ce4fc`、`node scripts/check_documentation_governance.mjs --project .`、`python3 scripts/generate_py_file_index.py --check` 通过。完整工作树路由选中 CI 预检、项目约束、文档治理和 Python 索引，远端门为 Project Constraints 与 Research Web Checks。
- 对照基线，79 条专项 Python 选择器和 225 条完整选择器计数一致。两条完整 Python lane 分配 107、111 个不重叠的 Research Web 模块，unit 测试由主 lane 执行。Ruby YAML 解析和 `bash -n` 通过，最长 `run` 为 20,749 字符。
- 历史候选曾运行 Archify 3.2 `deliver --quality showcase --json` 记录 9/9 通过、零错误和告警。`visual-check` 用当前交付回执检查四种视口并捕获两种尺寸的明暗主题。HTML 保留生成器输出字节以保持同哈希证据，`git diff --check` 仅标出该生成文件的行尾空白，手写文件检查通过。
- 预检初轮发现路由排除前缀必须是目录，随后修正精确工作流列表。更新约束调用后改用真实 CLI 复测缺失基线和 NUL 分割路径。最终套件及基线选择器对照已通过。

独立审查发现 Python 文档入口未向 Node 传基线。已修正并运行 `python scripts/check_doc_sync.py --project . --base 7a65a7723aa6ff651d1cdcc83b716d6e430ce4fc`，用受管 pytest 批次实际运行 `test_doc_sync.py` 四项测试。路由保持 CI-only，Research Web Checks 在两条完整 lane 中执行原有 Python 测试清单。

首个远端候选的 [Checks 46565022448](https://github.com/Leon-Huang001208/ResearchWorkbench/actions/runs/46565022448) 在创建作业前被 GitHub 拒绝。Python `run` 的解码长度是 20,749 字符，插值处理会额外转义引号，GitHub 判定超过 21,000 字符。按插值转义估算，修复前后分别为 21,223 和 9,452 字符。完整 lane 的选择器移入 `scripts/research_web_full_ci_selectors.sh`，远端订阅与强制完整范围均覆盖此文件。回归按插值转义后的长度核对限制，并从 workflow 运行真实 shell 选择器。

## 双路结果与四路修复

[Checks 46565825469](https://github.com/Leon-Huang001208/ResearchWorkbench/actions/runs/46565825469) 两个合同作业均到达 45 分钟时限并取消，`checks` 正确失败。工作流墙钟 46 分 20 秒，两合同作业占用 91 分 53 秒。主作业暂存的 6,741 个 Research Web 用例和 112 个 unit 用例均由各自 scheduler 通过，JavaScript 和编辑引擎未运行。另一作业的进度证据未完成冻结，stager 拒绝身份变化的日志，完整覆盖未知。相同候选的 [Project Constraints 46565825427](https://github.com/Leon-Huang001208/ResearchWorkbench/actions/runs/46565825427) 与 [macOS Bootstrap 46565825484](https://github.com/Leon-Huang001208/ResearchWorkbench/actions/runs/46565825484) 通过。

四路按模块分别分配 52、54、53、59 个 Research Web 文件，同一文件的 node 级选择留在原文件组。`test_model_provider_upgrade.py` 在双路主作业有 4,038 个用例，包括 real Git 和间接 fixture。旧的专项时长只提供量级参考。初始权重使用源码测试定义、Git/子进程及等待调用数，将 provider upgrade、gateway upgrade、service manager 和 resident 分开，并为 `primary` 的 unit、JavaScript 和固定编辑引擎保留空间。四路与十路按约 87 分钟双路已观测 Python 时间均分时约为 22 分钟与 9 分钟，尚需加重复准备、排队、收集和尾部步骤。这些是情景估计，双路被取消后的剩余工作量未知。

专项仍只选 `primary`，完整范围四作业保持 45 分钟上限和合计 100 MiB 证据预算。JUnit 为已验证 node ID 保留 0 至 2,700 秒的毫秒级 `time`，用于比较下一候选的模块负载。清洗继续丢弃原始测试输出、错误正文和非法时间值。

本机核对 `59090afa` 的选择器多重集和 workflow 内联 Python 选择器，220 条完整 Web 选择器、5 条 unit 选择器与全部专项选择器一致。Bash 与 YAML 语法、43 项工作流回归、34 路径 Project Constraints、Python 索引通过。该历史候选的 Archify `finalize` 四门及同哈希的四种截图自动检查通过。

`test_ci_pytest_evidence_staging.py` 的本机 WIP 运行实际 18 项通过且 pytest 退出 0。受管工具因登记的 13 条函数选择器展开为 18 个用例而拒绝回收，按真实 `batch_result_not_passed` 和后续 `task_root_active` 保留现场。本机精确 pytest 未执行，四路候选由实际 GitHub CI 验收。

## CI 工作流与架构文档

本候选保留基线的图 08 源文件、HTML、自动证据、截图、架构图映射与既有用户复核记录。专项和完整四路的详细合同以工作流及流程文档为准。架构门允许在真实基线与候选中均已登记的测试路径免重复文档记录；结构未变的小修可将本次说明与结构判断放入现役模块文档。

## 四路首轮的 resident 合同修补

[Checks 46574031404](https://github.com/Leon-Huang001208/ResearchWorkbench/actions/runs/46574031404) 的 tertiary Python 步骤退出 1，清洗与上传均成功。清洗 JUnit 的 1,698 个用例中只有 `test_multiuser_resident.py::test_embedded_resident_registers_weknora_without_acquiring_primary_storage` 失败。基线的 `d8b67e70` 已给注册的 WeKnora 客户端新增授权 scope `rwb.data.configured`，resident 用例仍期待两个 scope。

macOS 使用隔离目录和 FastAPI TestClient 调用同一网关的授权元数据接口，并读取用例原断言作为预期。修补前接口返回 200 和三个 scope，比较退出 1。更新该用例的精确三项预期后，同一诊断退出 0，并核对了 issuer 和注册回调。原测试继续覆盖嵌入模式的主存储隔离。该诊断独立于 pytest 批次，完整用例待修正候选的 CI 运行。

## 四路实测与再分配

首个四路候选 `152c6f2d` 的 Checks 墙钟 41 分 56 秒，四个合同作业合计 97 分 58 秒。Primary、secondary、quaternary 通过，分别用时 15:11、41:21、25:01。Tertiary 用时 16:25，resident 断言失败，汇总正确失败。相同候选的 [Project Constraints](https://github.com/Leon-Huang001208/ResearchWorkbench/actions/runs/46574031522) 和 [macOS Bootstrap](https://github.com/Leon-Huang001208/ResearchWorkbench/actions/runs/46574031452) 通过。对比双路取消的实测墙钟，四路早结束 4 分 24 秒，两轮均未通过。

清洗 JUnit 共记录 10,340 个唯一 node。Secondary 的 `test_api.py` 229 个用例累计 3,378 测试秒，约占该路 72.2%。修订保留此整文件，将 `test_model_profiles.py` 移至 primary，将 `test_report_workflow_integration.py` 移至 tertiary。首次本机集成发现把 provider upgrade 同时移至 primary 会与原 resident 共用 runner，触发现有隔离断言，于是 provider upgrade 保留在 secondary。以双 worker 和近似固定开销估算，secondary 的 Python 步骤由 39:34 降至约 33:01，实际耗时以最终 CI 为准。

本机未跑完整产品 pytest。本轮未执行或更改部署，平台验收状态由实际远端运行和对应平台任务提供。
