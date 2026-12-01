按研究任务查找内置技能，再到能力中心核对当前账号能用的版本、所需资料和工具。本页也列出步骤模板（Workflow）和研究方法（Method）。需要开始使用时，见[把一个研究技能加入草稿](../../../outputs/research-web-architecture/guide-skills.html)。

## 内置技能分类

能力中心的「分类」读取已发布版本的类别。「状态 → 当前可用」按当前账号的执行准入筛选。快览显示数据源、模型工具、关联版本和场景入口等使用条件。按类别进入手册子页可查阅该类条目。

| 分类 | 内置 Skill |
| --- | --- |
| 资料研究 | 资料解读、公司资料核验、新闻事实与条件传导、调研材料准备 |
| 公司 | 公司研究 |
| 行业 | 行业研究、行业景气度、行业象限监控、行业拥挤度 |
| 基金 | 基金评价、ETF 资金流监控、基金匹配、基金持仓穿透 |
| 市场 | 市场解读 |
| 因子研究 | 因子库研究 |
| 研报与资料 | 研报增量分析 |
| 事件与政策 | 金融事件研究、政策哨兵、事件复盘 |
| 行业与主题 | 产业链与主题研究 |
| 公司与业绩 | 业绩与一致预期、财报披露监控、业绩预告监控 |
| 宏观与资产 | 宏观与跨资产 |
| 研究框架 | 框架深度验证 |
| 市场监控 | 每日市场简报 |
| 组合 | 组合重合度、组合基准偏离 |
| 量化研究 | 利率均线择时研究、股权风险溢价择时研究、风格轮动研究、平台突破研究、缠论确认分型与笔研究 |
| 投资大师 · 国外 | Benjamin Graham、Bill Ackman、Chris Hohn、David Tepper、George Soros、Howard Marks、Jesse Livermore、Jim Simons、Joel Greenblatt、John Bogle、John Templeton、Michael Burry、Charlie Munger、Paul Tudor Jones、Peter Lynch、Philip Fisher、Prem Watsa、Ray Dalio、Seth Klarman、Stanley Druckenmiller、Nassim Nicholas Taleb、Walter Schloss、Warren Buffett |
| 投资大师 · 国内 | 但斌、邓晓峰、段永平、冯柳、蒋锦志、李录、邱国鹭、张磊、周金涛 |
| 研究组合包 | 持仓排雷（确定性核验）、预期差（确定性核验）、短线情绪（确定性核验）、调研前置（确定性核验）、事件复盘（确定性核验）、海内外舆情（确定性核验）、估值体检（确定性核验）、筹码结构（确定性核验）、财报季前瞻（确定性核验） |

本版内置 Skill 共 74 项，其中投资大师 32 项。

## 研究流程与推理方法

通用步骤模板和推理方法也在能力中心的技能页，可按分类筛选。模型和依赖条件请查看对应能力详情。这两类分别为 Workflow 和 Method，独立于上面的 74 项内置 Skill 统计。

| 分类 | 条目 |
| --- | --- |
| 研究流程 | 市场资料筛选与解读交付、基金资料准备与受限评价、公司资料研究与报告交付、报告项目资料准备与文件交付 |
| 推理方法 | 苏格拉底澄清、双层解释、逆向拆解、横纵分析、事实核查、专家视角、第一性原理、跨域迁移、钢人比较、最小实验 |

## 使用条件

资料解读、公司研究、市场解读和因子库研究当前种子仍有未声明的 DataHub 依赖，不能仅凭已发布状态运行。研究组合包、原件核验和框架深度验证从对应场景或框架入口进入。需要真实对照回执的计算技能默认停用，相关数据源仍按当前账号重新检查。

投资大师 Skill 含原稿的判断步骤、案例、引语及来源资料，默认交付文字研究。选择前确认当前模型已验证工具调用。执行时通过 `research_run_script` 读取锁定版本的案例，当前事实依据本次获准的资料和来源。

## Skill 的输入与依赖

Skill 是任务方法，不是数据源。每个版本都应说明用途、适用范围、输入参数、所需资料/数据、执行步骤和输出。
实际字段定义从 [HTTP API · 能力中心](../../../outputs/research-web-architecture/reference-api-capabilities.html) 的 DraftInput、VersionInput 等模型查阅，避免另写一套冲突的参数表。

## 状态与版本

| 状态或字段 | 如何理解 |
| --- | --- |
| draft | 尚未发布的草稿。 |
| invalid | 检查未通过，先查看 checks。 |
| blocked_dependencies | 依赖不足，不能仅靠启用开关视为可执行。 |
| enabled / disabled | 当前发布能力的启用状态。 |
| has_draft | 已发布版本之外还有未发布编辑。 |
| checks / readiness | 分别查看包检查结果和当前使用条件。 |

已发布版本与草稿分开。内置能力可以复制修改，不能把修改过的草稿冒充原内置版本。

## 输出与质量判断

不同技能的默认格式不同：资料解读没有默认文件格式，公司研究的内置种子列出 docx、html、xlsx。
具体实例仍以所选发布版本的 default_formats、用户请求和当前工具能力为准。
CPU 有界计算器只处理声明的输入和字段映射；缺少必要资料时不能生成看似完整的业务结论。

查看输出时至少核对：输入是否对应本次对象与时点、来源是否明确、缺失是否保留、结果文件是否真实可下载。

## 开发与管理入口

内置“公司研究”可以作为理解元数据的例子，以下是代码中的种子定义，不代替实例当前版本：

| 项 | 已声明内容 |
| --- | --- |
| 用途 | 基于实际材料开展公司研究，保留来源、口径和缺失，按需交付文件。 |
| 输入 | question：研究问题与资料，text，必填。 |
| 工具依赖 | research_run_script、datahub_search_news。 |
| 文件格式 | docx、html、xlsx。 |
| 数据约束 | 种子未声明完整 data_requirements，执行准入返回 data_contract_missing。 |

编写新技能可从能力中心复制已有技能开始：修改草稿的说明、输入和指令，执行检查，解决依赖后
发布一个版本，再决定是否启用。复制会创建新草稿，不修改原内置技能；发布与启用是明确的写操作。

| 操作 | 现有接口 |
| --- | --- |
| 列表与详情 | GET /capabilities；GET /capabilities/{cid} |
| 创建与编辑草稿 | POST /capabilities；PATCH /capabilities/{cid}/draft |
| 复制、检查与版本发布 | 按对应能力的 copy、check、versions 接口查阅。 |
| 由专用创建会话产物导入 | POST /capabilities/from-artifact |

以上路径均以 /api/research 为前缀。开发者先查真实请求模型、包检查和版本接口；本页不引入新的加载或执行流程。

## 相关指南

- [把一个研究技能加入草稿](../../../outputs/research-web-architecture/guide-skills.html)
- [数据字段与口径](../../../outputs/research-web-architecture/reference-data.html)
- [HTTP API · 能力中心](../../../outputs/research-web-architecture/reference-api-capabilities.html)
