# PyTorch 风格文档中心同步与深色模式纯白图标修复

<!-- architecture-review {"group":"documentation","structure":"unchanged","reason":"仅将 scripts/documentation_center.py 深色模式媒体查询与 data-theme 下的左上角品牌图标滤镜统一为 brightness(0) invert(1) 纯白色，并同步 docs/manual/pages/*.md 内容重建静态 HTML；页面清单、路由、CSP、阅读器与依赖均未改变。","diagrams":[]} -->

宿主：macOS arm64 Mac mini；任务类型：文档中心内容同步与深色模式图标修复。
本平台验证：`build_research_web_api_atlas.mjs --check`、`pytest test_documentation_center.py test_documentation.py`（36 passed）、`check_research_architecture.mjs`、`check_documentation_governance.mjs`。
