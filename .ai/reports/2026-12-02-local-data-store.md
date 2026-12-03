# WorkDisk Local Data Store Architecture Review (2026-12-02)

本记录说明 `app/research_web/local_store/`（含 `LocalDataReader`、HTTP 管理端点、宿主调度 wiring 与 `rwb local-data` CLI）对既有架构分组的结构影响评审结论。

## Architecture Review Decisions

<!-- architecture-review {"group":"datahub","structure":"unchanged","reason":"LocalDataReader fits inside DataHub._query between ResearchWarehouse and Session Cache under existing _authorize_query and source_configuration_digest gates without altering top-level runtime boundaries.","diagrams":[]} -->

<!-- architecture-review {"group":"research-api","structure":"unchanged","reason":"Three /api/research/data/local-store/* routes mount cleanly on the existing BFF router with X-Research-User-Action and service_only guards, preserving resident and auth contracts.","diagrams":[]} -->

<!-- architecture-review {"group":"automations","structure":"unchanged","reason":"LocalSyncScheduler reuses the shared ResearchService APScheduler instance with bounded close() drain and resident observations.local_data_sync without adding a new scheduler service.","diagrams":[]} -->

<!-- architecture-review {"group":"dual-runtime","structure":"unchanged","reason":"rwb local-data registers as a lazy Click command group in app/cli/main.py without altering Native/Docker dual-runtime startup or DSH bridge boundaries.","diagrams":[]} -->

<!-- architecture-review {"group":"verification-workflow","structure":"unchanged","reason":"Register five new test_local_store_*.py modules in scripts/select_ci_pytest_shard.py and map local_store and market_service importers in scripts/ci_scope.py without altering CI topology or budgets.","diagrams":[]} -->
