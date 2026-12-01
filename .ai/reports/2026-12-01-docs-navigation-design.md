# RWB 文档中心导航与 DataHub 设计导览

<!-- architecture-review {"group":"documentation","structure":"unchanged","reason":"在现有固定 HTML 阅读器中注册数据源清单，复用既有文档生成器、文档路由和五个栏目。把架构图、API 兼容页和设计导览接入栏目导航，保留旧锚点；图源、服务拓扑和授权规则维持现有合同。","diagrams":[]} -->

<!-- architecture-review {"group":"verification-workflow","structure":"unchanged","reason":"在现有文档 CI 分类闭包中登记数据源清单固定页。选择逻辑、作业及测试范围沿用已有合同。","diagrams":[]} -->

macOS 上的文档功能维护。任务保留旧设计 URL 与全部 104 个正文标题锚点，并以六个主题引导至现行工具、选源、股票数据、架构与运维文档。17 节设计快照完整保存在原 Markdown。数据源清单由唯一维护源生成，原阅读器仅登记这一个固定名称。

验收覆盖完整导航白名单、旧锚点目标、同站文档链接与数据源目录中的本地锚点。Remote CI 和部署证据分别记录在交付回执与运行环境。
