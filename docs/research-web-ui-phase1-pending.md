# Research Web UI Phase 1 待确认后端与产品事项清单

本文档记录 Research Web 第一阶段磨砂玻璃工作台（M1–M5）改造后，受后端接口或权限边界限制、尚未开放或仍待确认的功能清单，区分「前端已完成接入的现役能力」与「待后端/产品确认的后续项」。

## 一、第一阶段已交付的设置工作台能力（零后端改动）

| 模块 / 设置页签 | 已交付前端能力 | 对应后端契约 / 本地持久化 |
| --- | --- | --- |
| 通用设置 (`#/settings/general`) | 主题（跟随系统/浅色/深色）、玻璃质感（磨砂/通透/不透明）、界面动效、界面密度、对比度、字号缩放、主导航栏模式、恢复默认外观 | 浏览器本地 `localStorage`（`theme.js` + `rwb-appearance-change` 跨组件同步） |
| 通用设置 · 运行与发现诊断 (`#/settings/general`) | 单机模式（未登录多用户会话）直接显示「单机运行模式」，不发起无效请求且零控制台报错；多用户模式读取 `/api/server/discovery-tracking-status`（并兼容 `404`/`401`/`403` 降级） | `GET /api/server/discovery-tracking-status`（仅多用户网关挂载） |
| 模型连接与 Runtime 诊断 (`#/settings/model`) | `Research Runtime` 诊断卡片（连接状态、版本、执行引擎/模式、归属、服务商/模型、凭据与保存状态、联网/Bot 开关）与 `[data-model-profiles-root]` 连接管理 | `GET /api/research/runtime`、`GET/PUT /api/research/runtime/model`、`/api/research/model-profiles` |
| 数据源中心 (`#/settings/data`) | 补齐 `ext_finance_mcp` 单秘密 `api_key` 配置、只读状态探测（`probe`）与清除（`verify` 仍仅限 `ext_ths`） | `GET/PUT/DELETE /api/research/data/sources/{id}/configuration` |
| 本机集成与 Tabbit CLI (`#/settings/local`) | 将 Tabbit CLI 从折叠 `<details>` 提升为显式诊断与配置卡片，展示 `saved_config` / `applied_config` 与 `restart_required` 提示，兼容租户模式 `403` | `GET/PUT /api/research/runtime/tabbit` |
| 渠道与偏好 (`#/settings/channels`) | 外发交付渠道列表、新建、按 `id` 编辑、启用开关与 5 类渠道字段校验（`webhook`/`smtp`/`feishu`/`wecom`/`dingtalk`），优雅处理 `404 automation_disabled` 与 `403` 租户模式；账号级资产图表默认偏好编辑与校验 | `GET/PUT /api/research/delivery-channels`、`GET/PUT /api/research/assets/chart-preferences` |
| 热点与事件 (`#/settings/hot`) | 保留独立 `[data-hot-workspace]` 原生插槽宿主与设置导航接入，沿用 Hot 非秘密配置与开关边界 | `GET/PUT /api/research/hot/*`（仅启用 Hot 时） |
| 账户管理 (`#/settings/users`) | 保持管理员专属门控（`adminOnly`）及 `[data-account-management-slot]` | `/api/server/accounts*`（多用户网关模式） |
| 架构文档 (`#/settings/docs`) | 只读查看当前架构中心与实现文档入口，不修改后端或运行时配置 | `/api/research/documentation/{name}`（只读静态产物） |

## 二、待确认事项清单（Pending Confirmation）

| 序号 | 项目 | 当前边界与限制 | 待确认内容 |
| --- | --- | --- | --- |
| 1 | 交付渠道删除与测试发送 (`#/settings/channels`) | 后端仅提供 `GET/PUT /api/research/delivery-channels`；UI 已显式标注仅支持新增、编辑与启停 | 确认是否新增 `DELETE /api/research/delivery-channels/{id}` 以及测试发送接口（需明确 SSRF 校验、限流、幂等与审计日志规范） |
| 2 | 浏览器外观偏好跨设备同步 (`#/settings/general`) | 玻璃质感、动效、密度、对比度、字号与主导航模式仅保存在当前浏览器 `localStorage` | 确认是否需要升级为账号级持久化接口，及与多设备不同屏幕尺寸的合并优先级策略 |
| 3 | 运行环境与发现追踪写操作 (`#/settings/general`, `#/settings/model`) | 当前诊断卡片仅提供只读状态查询（`GET /api/research/runtime`、`GET /api/server/discovery-tracking-status`） | 如需在设置页直接触发 Runtime 重启或发现追踪开关切换，请确认权限级别、并发任务保护与审计范围 |
| 4 | 历史 `app/web/` 工作台退场 | M1 + M5 已完成 34 项全量盘点并删除 2 个零引用 Class A 死文件（`static/script.js`、`static/js/closed-loop.js`）；其余 32 项（21 Class B + 11 Class C）仍服务 `app/api/main.py`、桌面 sidecar（`scripts/desktop/build_sidecar.py`）与 18+ 回归测试。详见 [app_web 模块文档](modules/app_web.md#legacy-appweb-inventory-34-original-files-class-a-b-c) | 确认 Phase 2（裁撤 `ARCHIVED_SECTIONS` 与过渡模块）及 Phase 3（桌面 sidecar 迁往 Research Web 后整体退役 `app/web/`）的执行时间表 |
| 5 | 外部 MCP 数据源在线校验（`ext_finance_mcp`） | 后端当前仅对 `ext_ths` 开放 `verify` 校验能力，`ext_finance_mcp` 仅支持保存 `api_key` 与探测 | 如需为 `ext_finance_mcp` 增加凭据在线校验按钮，请先确认后端 `verify` 接口与错误码契约 |
| 6 | 第二阶段业务页面组件化迁移 (`app/research_web/ui/*.mjs`) | 第一阶段已完成核心壳层、导航、设计 Token、基础组件库与设置工作台迁移；FinGPT、Claw、全市场概览、资产观察、研究情报、研究框架、策略模拟、能力中心、定时任务、运行与用量等仍通过插槽宿主兼容运行 | 确认第二阶段各业务模块的 React 组件化迁移优先级与排期 |
