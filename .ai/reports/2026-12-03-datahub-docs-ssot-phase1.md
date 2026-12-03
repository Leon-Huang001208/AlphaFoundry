# Phase 1 任务报告：DataHub 契约归位、四态可用性与文档中心 SSOT 收敛

- **任务标识**：`datahub-docs-ssot-phase1-20261203`
- **宿主平台与任务类型**：macOS（24GB Mac mini），功能开发（M1–M4 分层协作）
- **基线提交**：`459522c7`

## 变更范围摘要

1. **M1 — DataHub 契约归位与 6 项工具契约修复**：
   - 将 `domains.py`、`public_data.py` 与 `task_contracts.py` 规范所有权迁入 `app/research_web/datahub/`，在 `app/research_web/mcp_facade/` 保留向后兼容的薄重导出包装，消除 `datahub -> mcp_facade` 反向依赖。
   - 修复 `get_index_quote`（支持 `_GLOBAL_INDEX_IDS` 并拒绝跨市场分时）、`get_stock_price_indicators`（引入无 `index_set` 的 `StockPriceIndicators`）、`get_stock_technicals`（默认 `fund_flow` 与 `<60` 日窗口校验）、`get_stock_events`（主动 30 日默认窗口与 `<60` 日守卫）、`cls_telegraph`（`get_financial_news` 本地关键词过滤与 100 条快照说明）。
   - 上线代码派生的四态可用性规则（`available` 35 / `credential_required` 11 / `qa_only` 5 / `planned` 1）与七域状态收敛（`bond_data`、`analytics_data` 为 `credential_required`，其余 5 域为 `available`）。
2. **M2 — OAuth Scope 两级收敛与死代码清理**：
   - 主发现元数据收敛为 `rwb.read` 与 `rwb.data.configured` 两级；保留 `rwb.data.query` 仅作历史授权只读别名兼容（不得静默升级），移除 `DataHubBackend.query` 死方法。
3. **M3 — 文档与术语表对齐**：
   - 统一导航命名（「数据工具（DataHub Tools）」与「Skills（研究技能）」），清理 12 处虚假数据源声明与 `reference-data.md` 路由归属错误，重写 `glossary.md`，补齐 7 个 `rwb_*` 协议配套工具说明并清理不存在的 `rwb.job.*` / `rwb_job_*` 引用，同步 5A 22 项 `data_contract_missing` 与 89 项能力包口径。
4. **M4 — SSOT 自动化、产物重建与回归门禁**：
   - `scripts/documentation_center.py` 保持默认 `build` 路径 100% 标准库只读构建，新增 `--sync <root>` 从实态 `create_app().openapi()`（454 操作 / 433 参数 / 9 命名 2xx 响应 / 445 未登记，含 `local-store` 3 条路由与 UI Phase 2 新增路由）、`DOMAINS`/`tool_availability_detail()`（生成 `docs/manual/datahub-tools-catalog.json`）及 `seed_packages()` + `builtin_initial_status()` + `data_preflight()`（同步 `docs/manual/skill-reference.md`）生成单一真源快照。
   - `scripts/documentation_center.py` 改用 `datahub-tools-catalog.json` 与 `skill-reference.md` 渲染四态徽章与逐项 Skill 状态徽章，移除误导性的整页计算器停用横幅，修复侧栏锚点并动态计算 `api-manual.html` 缺口统计。
   - `scripts/documentation_ci_scope.py` 纳入 `docs/manual/datahub-tools-catalog.json`。
   - 更新 `tests/research_web/test_documentation_center.py`、`app/research_web/ui/progress-data.json`、`docs/CHANGELOG.md`、`docs/research-web-ui.md`、`docs/modules/scripts.md`、`docs/generated/py_file_index.md`、`outputs/research-web-architecture/*` 与 `docs/architecture/research-web/readme-review.json`。

## 架构评审回执（Architecture Reviews）

<!-- architecture-review {"group":"datahub","structure":"unchanged","reason":"契约模块由 mcp_facade 归位至 datahub 消除了反向依赖并统一四态可用性派生，未新增外部服务、数据库迁移或改变现有拓扑图，原有 HTTP 路由与数据源边界保持不变。","diagrams":[]} -->
<!-- architecture-review {"group":"inbound-mcp-readonly","structure":"unchanged","reason":"入站 OAuth 主 scope 收敛为 rwb.read 与 rwb.data.configured 并保留 rwb.data.query 历史别名兼容，mcp_facade 保留薄兼容重导出并移除 DataHubBackend.query 死代码，15-inbound-mcp 拓扑与认证边界保持不变。","diagrams":[]} -->
<!-- architecture-review {"group":"workbench","structure":"unchanged","reason":"workbench.py 仅将任务契约导入路径切换至 datahub.task_contracts，原有资产观察、场景交接与研究工作台业务流程和接口边界保持不变。","diagrams":[]} -->
<!-- architecture-review {"group":"ui","structure":"unchanged","reason":"仅更新 progress-data.json 的投资大师计数与 Phase 1 进展快照条目，未修改壳层组件、样式系统、状态管理或路由结构。","diagrams":[]} -->
<!-- architecture-review {"group":"documentation","structure":"unchanged","reason":"documentation_center.py 保持默认标准库只读构建路径并新增显式 --sync 单一真源同步逻辑，HTML 输出目录、CSP 沙箱与固定文件名清单保持不变。","diagrams":[]} -->
<!-- architecture-review {"group":"verification-workflow","structure":"unchanged","reason":"documentation_ci_scope.py 仅补充登记 docs/manual/datahub-tools-catalog.json，CI 分层选择逻辑、门禁规则与发布流程未改变。","diagrams":[]} -->
