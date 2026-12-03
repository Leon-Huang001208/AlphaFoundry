# Phase 2 任务报告：DataHub 四通道 52 工具统一与 `./rwb data` CLI 迁移

- **任务标识**：`datahub-channels-phase2-20261203`
- **宿主平台与任务类型**：macOS（24GB Mac mini），功能开发（M1–M4 分层协作）
- **基线提交**：`a270f02320de8e401db10ed870caff14d0eaa66f`

## 变更范围摘要

1. **M1 — DSH 运行时 52 工具收敛与内部查询管道**：
   - `app/research_web/datahub/task_contracts.py` 新增 `dsh_schema_document`、`dsh_tool_definitions` 与 `export_runtime_tool_manifest`，导出 `app/research_web/runtime/datahub-tools-schema.json`（裁剪 DSH `assertSupportedJsonSchema` 不支持关键字并转 `anyOf` 为 `oneOf`，服务端仍保留完整 Pydantic 校验）；对声明业务 `source` 的 `get_economic_data`/`get_financial_data` 通过 `datahub_source` 隔离路由覆盖，对 `get_stock_price_indicators`/`get_index_price_indicators` 的 `refresh` 同时透传参数与刷新覆盖。
   - `datahub/snapshots.py` 新增 `"cli"` 至 `SYSTEM_SCOPES`，`datahub/__init__.py` 与 `datahub/routes.py` 扩展 `InternalToolQuery` 与 `as_of` 覆盖透传并更新 `NativeSearchActivity` 白名单。
   - `runtime/public-data.mjs`、`guard.mjs`、`research-tools.mjs`、`research.cordis.yml`、`launch_runtime.py`、`projection.py`、`research_evidence.py` 与 `research_workbench_entrypoint/fingpt_compare_node.mjs` 统一收敛至 52 规范工具（`rwb_query_latest_cls_news` 改由 `get_financial_news` 门控；验收工具切换为 `get_fund_detail`）。
2. **M2 — 能力中心、预检、Automation、QA 工具、目录 UI 与内置技能同步**：
   - `capabilities/models.py::data_preflight` 对 52 工具、`rwb_query_latest_cls_news` 与历史 `datahub_*` 保持一致的 `data_contract_missing` 门控（保留 22 项内置 Skill `unverified` 与 `RECEIPT_GATED_SKILLS` 禁用态）。
   - `capabilities/tools.py`、`seeds.py`、`catalog.py`（`_migrate_datahub_canonical_tools` 按 Skill 先于 Workflow 迁移内置依赖并保留历史自定义草稿兼容）、`qa_tools.py`（`READ_CAPABILITIES` + `LEGACY_QA_TOOL_CAPABILITIES` 只读重放兼容）、`report_workflows/weekly_execution.py`、`specialists/registry.py`、`scenarios/{contracts.json,catalog.py,native_argument_adapters.py}` 与 `app/research_web/skills/**`（`SKILL.md` 与 18 份 `field-mapping.json`，未修改受哈希锁定的脚本 `.py`）同步收敛。
   - `datahub/catalog.py` 增加 `CAPABILITY_PRIMARY_TOOL` 与 `canonical_tools`；`ui/{data-catalog,capability-actions,capability-workspace}.mjs` 对空 `tool_id`（如 `database_schema`）禁用加入研究草稿并隐藏空 `<code>`；`service.py` 与 `automation/service.py` 拒绝新建旧 `datahub_*` 工具，同时保持已保存锁定任务与历史会话只读重放兼容。
3. **M3 — `./rwb data` CLI 迁移**：
   - `app/cli/commands/data.py` 移除旧 `core.connectors.registry` 子命令，实现进程内执行 `Store` + `DataHub` 的 `rwb data domains|tools|describe|run|catalog`（支持 `--json`、零前缀代码保护、`datahub_system/cli/` 隔离快照及 fail-closed 报错）。
4. **M4 — 文档中心 SSOT、模块/架构文档与治理同步**：
   - 更新 `scripts/documentation_center.py`（`sync_skill_reference_readiness` 同步 `required_tools`/`steps` 并保留默认构建 100% 标准库纯离线执行）、`docs/manual/**`、`docs/DATA_SOURCES.md`、`docs/modules/app_cli.md`、`docs/REFERENCE.md`、`docs/research-web-*.md`、`docs/architecture/research-web/*.md`、`docs/DEVELOPMENT_MAP.md`、`docs/ARCHITECTURE.md`、`.agents/skills/{data-connector-development,cls,cnstock}/SKILL.md`、`app/research_web/ui/progress-data.json`、`docs/CHANGELOG.md`、`docs/generated/py_file_index.md`、`outputs/research-web-architecture/*` 与 `tests/research_web/test_documentation_center.py`。

## 架构评审回执（Architecture Reviews）

<!-- architecture-review {"group":"datahub","structure":"unchanged","reason":"DataHub 在既有 Broker/Provider/Snapshot 架构内增加 cli 系统快照作用域、dsh_schema_document 投影与 InternalToolQuery 覆盖透传，未新增独立服务、数据库表或改变数据流拓扑。","diagrams":[]} -->
<!-- architecture-review {"group":"runtime","structure":"unchanged","reason":"DSH 运行时（public-data.mjs、guard.mjs、launch_runtime.py、research-tools.mjs、skills）由旧 datahub_* 收敛为 datahub-tools-schema.json 导出的 52 个规范工具与 get_fund_detail 验收，既有沙箱、私有控制回环与进程模型保持不变。","diagrams":[]} -->
<!-- architecture-review {"group":"capabilities","structure":"unchanged","reason":"capabilities/{models,tools,seeds,catalog}.py 将工具目录、preflight 与内置种子依赖迁移至 52 个规范工具并兼容历史持久化目录，未改变能力包版本模型、receipt 门禁或执行器边界。","diagrams":[]} -->
<!-- architecture-review {"group":"alphadesk-qa","structure":"unchanged","reason":"qa_tools.py 将 READ_CAPABILITIES 切换至 TASKS 规范读工具并保留 LEGACY_QA_TOOL_CAPABILITIES 只读兼容，未新增运行时或改变 Host/QA 执行边界。","diagrams":[]} -->
<!-- architecture-review {"group":"research-api","structure":"unchanged","reason":"service.py 与 projection.py 同步 52 工具状态投影与新建 SELECTABLE 校验（保留历史会话只读兼容），未新增公开 HTTP 路由或改变 OpenAPI 454 操作总数。","diagrams":[]} -->
<!-- architecture-review {"group":"automations","structure":"unchanged","reason":"automation/service.py 与 service.py 拒绝新建旧 datahub_* 工具并保留已锁定 SHA256 任务的只读启用重放，调度与锁定边界不变。","diagrams":[]} -->
<!-- architecture-review {"group":"files","structure":"unchanged","reason":"research_evidence.py 仅扩展可信检索活动标题白名单以兼容规范工具与历史别名，文件归档、SHA-256 校验与质量门未变。","diagrams":[]} -->
<!-- architecture-review {"group":"report-workflows","structure":"unchanged","reason":"report_workflows/weekly_execution.py 仅同步 TOOLS 元组至规范新闻/公告/研报/检索工具，周报准入协议与报告渲染链不变。","diagrams":[]} -->
<!-- architecture-review {"group":"workbench","structure":"unchanged","reason":"scenarios/{contracts.json,catalog.py,native_argument_adapters.py} 与 specialists/registry.py 同步 52 工具家族与新闻适配器映射，保持 8 场景/62 技能/78 工具基线与交付交接边界不变。","diagrams":[]} -->
<!-- architecture-review {"group":"ui","structure":"unchanged","reason":"data-catalog.mjs、capability-actions.mjs、capability-workspace.mjs 对空 tool_id 禁用放入研究草稿与空标签渲染，progress-data.json 新增 Phase 2 进展条目，壳层、路由与鉴权不变。","diagrams":[]} -->
<!-- architecture-review {"group":"verification-workflow","structure":"unchanged","reason":"research_workbench_entrypoint/fingpt_compare_node.mjs 仅更新检索预算工具名匹配集合以涵盖规范 52 工具，CI 分层选择与约束门不变。","diagrams":[]} -->
<!-- architecture-review {"group":"documentation","structure":"unchanged","reason":"documentation_center.py 在保持默认标准库纯离线构建前提下扩展 --sync 同步 Skill 工具依赖并补齐四通道与 ./rwb data CLI 文档及离线测试，输出目录、白名单与 CSP 不变。","diagrams":[]} -->
