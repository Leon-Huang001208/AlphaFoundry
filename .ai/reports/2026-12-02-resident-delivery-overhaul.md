# 2026-12-02 Resident Service & Local Delivery Overhaul (F7-F10)

Product-Progress: not-required — 本次交付为 CI 与 Mac mini 本地常驻服务发布基础设施重构（不可变 release-slot、`rwb resident {deploy,rollback,recover,status}` 与服务/网关解耦），不涉及新增面向终端研究员的用户功能、策略模块或数据源产品面。

<!-- architecture-review {"group":"dual-runtime","structure":"unchanged","diagrams":[],"reason":"在 dual-runtime 组内新增 research_workbench_entrypoint/resident/deploy.py 及 <home>/releases/<sha8>-<ts>/、current/previous 符号链接与 resident/service.json 不可变槽位部署流，原有双进程健康边界与准入锁架构保持不变，已同步更新架构与安装/升级文档。"} -->
<!-- architecture-review {"group":"research-api","structure":"unchanged","diagrams":[],"reason":"WebServiceManager、/api/research/resident 与 admission.py 改为优先读取 resident/service.json、.rwb-release.json 与 deploy-journal.json 进行维护围栏和版本识别，消除隐藏 REVISION 环境变量耦合，API 契约与服务边界保持不变。"} -->
<!-- architecture-review {"group":"private-multiuser","structure":"unchanged","diagrams":[],"reason":"multiuser/resident.py、LegacyBinding 与 gateway.py 支持解析 <home>/current 符号链接、resident/service.json 与 deploy-journal.json 维护围栏，保留现有代理路由集合与端口绑定模型，架构结构不变。"} -->
<!-- architecture-review {"group":"verification-workflow","structure":"unchanged","diagrams":[],"reason":"在 select_ci_pytest_shard.py 与 ci_pytest_weights.json 纳入 tests/research_web/test_resident_deploy.py，并同步 docs/modules/scripts.md、py_file_index.md 与相关架构文档，不改变验证工作流拓扑。"} -->
<!-- architecture-review {"group":"automations","structure":"unchanged","diagrams":[],"reason":"automation/service.py 仅在 _is_resident_maintenance_active 扩展识别 deploy-journal.json 维护围栏，原有 Automation 调度、任务与能力拓扑保持不变。"} -->
<!-- architecture-review {"group":"runtime","structure":"unchanged","diagrams":[],"reason":"放宽 launch_runtime.py validate_research_python 子进程冷启动探测超时至 45s，避免 macOS 克隆释放槽首启导入超时，运行边界不变。"} -->
<!-- architecture-review {"group":"workbench","structure":"unchanged","diagrams":[],"reason":"asset_history_jobs.py 启动恢复兼容缺少显式 id 字段的历史任务条目（回退为字典键），不改变资产观察拓扑或任务生命周期契约。"} -->

## Scope

- **F7 (Immutable Release-Slot & Single-Source Config)**:
  - `<home>/releases/<sha8>-<ts>/` via `git clone --no-local --no-checkout` + detached `HEAD`, `.rwb-release.json` (excluded via `.gitignore` and `.git/info/exclude`), `qa-dist` assets, and `.venv`.
  - Atomic `<home>/current` and `<home>/previous` symlink switching via `os.replace`.
  - `<home>/resident/service.json` as single-source operator configuration synchronized into `install/manifest.json` and `server/resident.json` (omitting unset empty `weknora_origin`/`weknora_oauth_origin`).
- **F8 (`rwb resident {deploy,rollback,recover,status}`)**:
  - Added `research_workbench_entrypoint/resident/deploy.py` and wired `deploy`, `rollback`, `recover`, `status` subparsers in `research_workbench_entrypoint/resident/controller.py` alongside `RESEARCH_HOME` override in `research_workbench_entrypoint/bootstrap.py`.
  - Phase 1 online pre-staging (clean source check, `private_root()`, `deploy-journal.json` fail-closed guard, fast `.venv` reuse or full `SetupWebInstaller`, `qa-dist`, hot/AI-news deps, DSH reuse/provision, Node 24 discovery, `PIP_CACHE_DIR`, smoke-import) followed by Phase 2 fenced cutover (`supervisor.lock`, `admission.lock`, idle check / `--wait`, `deploy-journal.json`, stop/start `8089`/`8088`/`3081`, auto-rollback, release pruning).
- **F9 (`WebServiceManager` & Gateway Decoupling)**:
  - Decoupled `app/research_web/service_manager.py`, `app/research_web/main.py` (`/api/research/resident`), `research_workbench_entrypoint/resident/admission.py`, `app/research_web/automation/service.py`, `app/research_web/multiuser/resident.py`, `app/research_web/multiuser/resident_binding.py`, and `app/research_web/multiuser/gateway.py` from `RESEARCH_RESIDENT_REVISION` env coupling while honoring `service.json`, `<home>/current`, and `deploy-journal.json`.
- **F10 (Tests, Governance & Docs)**:
  - Added `tests/research_web/test_resident_deploy.py`, registered in CI shard/weights and architecture map, regenerated `docs/generated/py_file_index.md`, and updated operational/architecture docs.
