# Research Web CI 并行与验收精简

适用基线为 `7a65a7723aa6ff651d1cdcc83b716d6e430ce4fc`。本轮在 macOS 开发，涉及仓库 CI、预检及 08 迭代图。

<!-- architecture-review {"group":"verification-workflow","structure":"changed","reason":"按真实候选树选择精确范围，完整合同拆为主作业与并行作业，由汇总作业验证两者的结果。","diagrams":["08-iteration-docs"]} -->
<!-- architecture-review {"group":"documentation","structure":"changed","reason":"08 的内部 CI 拓扑按完整 Git 变更集和旧图实施同哈希 CODE REVIEW 例外，保留原记录。","diagrams":["08-iteration-docs"]} -->

<!-- architecture-review {"group":"documentation-governance","structure":"unchanged","reason":"Python 文档入口继续调用同一个 Node 检查器，并转发真实 Git 基线。","diagrams":[]} -->

默认保护、正式平台验收和部署入口按项目既有合同执行。自动视觉证据及精确候选独立审阅分别由相应检查记录。

## 本机验证

- 固定 Node 24.19.0 运行 `node --test`，覆盖 `actions_quota_governance`、`verification_policy`、`research_web_architecture`、`documentation_governance`、`repository_cross_platform_contract`、`verification_receipt` 和 `research_web_tabbit_workflow`，350 项通过。
- `node .agents/project-constraints.mjs --project . --base 7a65a7723aa6ff651d1cdcc83b716d6e430ce4fc`、`node scripts/check_documentation_governance.mjs --project .`、`python3 scripts/generate_py_file_index.py --check` 通过。完整工作树路由选中 CI 预检、项目约束、文档治理和 Python 索引，远端门为 Project Constraints 与 Research Web Checks。
- 对照基线，79 条专项 Python 选择器和 225 条完整选择器计数一致。两条完整 Python lane 分配 107、111 个不重叠的 Research Web 模块，unit 测试由主 lane 执行。Ruby YAML 解析和 `bash -n` 通过，最长 `run` 为 20,749 字符。
- Archify 3.2 `deliver --quality showcase --json` 记录 9/9 通过、零错误和告警。`visual-check` 用当前交付回执检查四种视口并捕获两种尺寸的明暗主题。HTML 保留生成器输出字节以保持同哈希证据，`git diff --check` 仅标出该生成文件的行尾空白，手写文件检查通过。
- 预检初轮发现路由排除前缀必须是目录，随后修正精确工作流列表。更新约束调用后改用真实 CLI 复测缺失基线和 NUL 分割路径。最终套件及基线选择器对照已通过。

独立审查发现 Python 文档入口未向 Node 传基线。已修正并运行 `python scripts/check_doc_sync.py --project . --base 7a65a7723aa6ff651d1cdcc83b716d6e430ce4fc`，用受管 pytest 批次实际运行 `test_doc_sync.py` 四项测试。路由保持 CI-only，Research Web Checks 在两条完整 lane 中执行原有 Python 测试清单。

首个远端候选的 [Checks 46565022448](https://github.com/Leon-Huang001208/ResearchWorkbench/actions/runs/46565022448) 在创建作业前被 GitHub 拒绝。Python `run` 的解码长度是 20,749 字符，插值处理会额外转义引号，GitHub 判定超过 21,000 字符。按插值转义估算，修复前后分别为 21,223 和 9,452 字符。完整 lane 的选择器移入 `scripts/research_web_full_ci_selectors.sh`，远端订阅与强制完整范围均覆盖此文件。回归按插值转义后的长度核对限制，并从 workflow 运行真实 shell 选择器。

本机未跑完整产品 pytest。本轮未执行或更改部署，平台验收状态由实际远端运行和对应平台任务提供。
