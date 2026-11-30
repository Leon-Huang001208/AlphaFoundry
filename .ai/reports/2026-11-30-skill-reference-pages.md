# Skill 参考分类子页

宿主为 macOS Mac mini。本次 Web 文档交付核验范围包含分类索引、静态页面、文档路由、搜索和链接。

<!-- architecture-review {"group":"documentation","structure":"unchanged","reason":"Skill 分类沿静态文档中心构建，以固定页面名接入原只读路由、导航和搜索。","diagrams":[]} -->

<!-- architecture-review {"group":"verification-workflow","structure":"unchanged","reason":"原文档中心 CI 范围仅增加固定 Skill 分类 HTML，通过原合同脚本和现有作业验证。","diagrams":[]} -->

父页保留原有 URL 和锚点，20 个子页对应 18 个内置 Skill 分类、研究流程和推理方法。分类内容使用同一份 Markdown 维护，并与能力种子核对。能力是否可用继续以当前账号的版本、依赖及准入为准。全站正文索引压缩后内联在各页，在浏览器本地解码。
