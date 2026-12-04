# Skills & Institute Taxonomy Batch 2：5+6 研究所分组与大师视角统一（2026-12-04）

<!-- architecture-review {"group":"capabilities","structure":"unchanged","reason":"新增纯结构化分组映射模块 institute.py 并在 CapabilityCatalog.summary/list 投影 institute_group 与 catalog_visibility，不改变既有包版本存储、权限门禁或执行语义。","diagrams":[]} -->
<!-- architecture-review {"group":"runtime","structure":"unchanged","reason":"仅统一 33 位投资大师 SKILL.md 第三人称口径并移除 industry-research 中不存在的 web_fetch 提及，不改变 Runtime 路由或执行管线。","diagrams":[]} -->
<!-- architecture-review {"group":"verification-workflow","structure":"unchanged","reason":"仅在 scripts/select_ci_pytest_shard.py 登记新增单元测试 test_institute_taxonomy.py，不改变 CI 分片策略或工作流拓扑。","diagrams":[]} -->

## 宿主平台与验收范围

- 宿主平台：macOS（Mac mini）
- 任务类型：功能开发（Batch 2 研究所分组与内置 Skill 一致性重整）
- 本平台验收范围：macOS 本地 pytest（`test_institute_taxonomy.py`、`test_capabilities_native.py`、`test_documentation_center.py`）、静态规范（`black`/`isort`/`ruff`）、文档中心重建与 `--check`、`generate_py_file_index.py --check`、架构与文档治理/项目约束门禁及 GitHub 通用 CI；Windows / Linux 原生验收保持 `NOT_RUN`。

## 变更摘要

1. 新增 `app/research_web/capabilities/institute.py`：定义「5 总量（宏观经济 / 地缘政治与政策 / 策略研究 / 固定收益 / 金工量化）+ 6 产业（大科技 / 大制造与新能源 / 大消费 / 医药保健 / 能源材料与基建公用 / 大金融与地产）+ 公共研究底座 + 买方大师视角库」13 组标准目录，并将 9 项 `research-pack-*`、3 项 `owned-*`、4 项空壳 Workflow 与 10 项推理方法（共 26 项）标记为 `catalog_visibility="internal"`。
2. 在 `app/research_web/capabilities/catalog.py` 的 `summary()` 与 `list()` 中投影 `institute_group`、`institute_group_label`、`institute_division`、`catalog_visibility` 与 `institute_groups`。
3. 在 `app/research_web/capabilities/seeds.py` 为 `industry-research` 补齐漏报的 `get_stock_financials`，同步 `docs/manual/skill-reference.md` 并重建文档中心静态产物；删除 `industry-research/SKILL.md` 中不存在的 `web_fetch` 提及。
4. 全部 33 位投资大师视角（`app/research_web/skills/investor-perspectives/*/SKILL.md`）统一第三人称框架口径（消除 32 处第一人称角色扮演冲突）并补充只读 DataHub 业务工具调用指引。
5. 新增回归测试 `tests/research_web/test_institute_taxonomy.py` 并登记 CI 分片表。
