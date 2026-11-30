# 文档中心 PyTorch 布局升级与 MCP 七域分章详解

<!-- architecture-review {"group":"documentation","structure":"unchanged","reason":"在 scripts/documentation_center.py 中取消大屏三栏居中导致的左侧大白边、防止表格标识词拆行，并为左侧栏 MCP 工具参考增加 Wind 七域展开子树；在 reference-mcp.md 按 7 个域分章编写全部 10 个工具的签名、底层数据源、参数与示例。路由、CSP、页面清单与依赖均未改变。","diagrams":[]} -->

宿主：macOS arm64 Mac mini；任务类型：文档中心布局优化与七域工具文档完善。
本地验证：`build_research_web_api_atlas.mjs --check`（0 violations）、`pytest test_documentation_center.py test_documentation.py`（36 passed）、`check_research_architecture.mjs`（0 violations）。
