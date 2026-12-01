# RWB 文档中心编写与持续维护规范（PyTorch 参考标准）

本规范是 Research Workbench 文档中心（`docs/manual/pages/*.md`、`scripts/documentation_center.py` 与 `outputs/research-web-architecture/*.html`）的**强制编写与维护标准**。任何新增或修改 DataHub 工具、数据源 Provider、路由优先级、参数契约或 HTTP 接口的迭代，都必须严格按本规范同步更新文档中心。

参考对象为 PyTorch 2.15 的[首页](https://docs.pytorch.org/docs/2.15/index.html)、[模块目录](https://docs.pytorch.org/docs/2.15/mtia.memory.html)与[单个接口](https://docs.pytorch.org/docs/2.15/generated/torch.mtia.memory_stats.html)。

---

## 一、视觉与布局铁律

1. **三栏全宽布局（消除左侧大白边）**：参考页 `.layout` 铺满视口宽度，左侧导航栏紧贴视口最左边缘，正文区 `main` 限制合理阅读宽度（`max-width: 980px`），右侧保留本页目录（`page-toc`）。首页无左侧章节树，展示产品与完整目录树。
2. **PyTorch 风格单行折叠侧栏与三级子页面**：
   - 有子项的模块（如 `API 参考手册`、`MCP 工具参考`）与业务域（如 `stock_data · 股票数据`）在左侧栏占**一行**：左侧是可点击的链接文字，右侧是固定 24×24 内联 SVG 细线箭头（展开旋转 180°，零纵向跳动），**严禁在模块下方多塞一行冗余的“XX 业务域 / XX 工具”中间折叠层**。
   - `.sidebar` 必须声明 `scrollbar-gutter: stable; overflow-x: hidden;`，确保展开/收起触发滚动条时箭头按钮与栏宽**绝不横向抖动**。
   - MCP 工具参考采用 PyTorch 三级页面结构：`reference-mcp.html`（总览）→ `reference-mcp-<domain>.html`（域索引页，表内工具名均为可点击链接）→ `reference-mcp-<tool>.html`（单工具详情页，带完整面包屑与干净右侧 TOC）。新增 MCP 工具或域时，需同步登记 `scripts/build_documentation_center.mjs`（`MCP_SUBPAGES`）、`scripts/documentation_ci_scope.py`、`app/research_web/documentation.py`（`DOCUMENT_NAMES`）与 `tests/research_web/test_documentation_center.py`。
   - Skill 参考的父页 `reference-skills.html` 保留分类索引和通用参考。`reference-skills-<category>.html` 每页收录一个类别，分类顺序维护在 `docs/manual/pages/reference-skills.md`，逐项详情按能力 ID 维护在 `docs/manual/skill-reference.md` 的 JSON 数据块。每项需包含独立用途、所需资料、真实使用入口的示例、输出与核对、适用限制。字段、工具、默认格式、数据合同及流程步骤与内置种子同步，计算器字段与对应 `input-schema.json` 同步，测试会逐项核对。能力 ID 也是可直接访问的详情锚点。增删类别时同步生成器的分类和产物清单、只读路由白名单及 `scripts/documentation_ci_scope.py`。研究流程和推理方法分别按 Workflow、Method 维护条目。
3. **深色模式品牌图标纯白**：深色模式（含 `@media(prefers-color-scheme:dark)` 与 `:root[data-theme=dark]`）下，左上角品牌图标必须使用 `filter: brightness(0) invert(1)` 渲染为纯白，禁止仅用 `invert(1)` 导致蓝标变黄。
4. **表格标识绝不乱折行**：表格中的代码标识（`td code`）必须 `white-space: nowrap`，由外层 `.tw` 容器提供横向滚动，禁止把 `get_stock_kline` 或 `available` 拆断换行。
5. **零外部运行时依赖与严格 CSP**：保持纯静态 HTML 和页内压缩搜索索引（`#search-data`），由浏览器原生 `DecompressionStream` 解码，无需浏览器端网络请求。

---

## 二、MCP 业务工具文档强制 6 段式模板

在 `docs/manual/pages/reference-mcp.md` 中，**严禁把多个业务域堆砌在一张重复大总表里**。必须按 Wind 七域分章（`## <domain_id> · <中文名>`），每域开头给一张 2 列速查表（`工具 | 一句话用途`），随后**每个工具必须按以下固定顺序与表格逐行写透**（缺项视为不合格）：

1. **函数签名**（Python 代码块，完整类型注解与默认值）
2. **功能说明与适用边界**（1–2 句说清做什么、不做什么）
3. **输入参数表（必须逐行单列，严禁把两个参数合在一行）**：
   - 固定 5 列：`参数名` | `类型` | `必填 / 默认值` | `输入格式与约束` | `说明`
   - 必须写明正则、枚举、区间上限、条件必填关系。
4. **返回字段表（逐行单列）**：
   - 固定 4 列：`字段名` | `类型` | `单位 / 口径` | `说明`
   - 未知单位或未认证 PIT 必须如实标注，不得猜值或由示例反推 schema。
5. **JSON 调用示例**（可直接参考的 MCP `tools/call` 请求对象）
6. **底层已接入数据源表（必须放在每个工具节的最后，按优先级逐行写清）**：
   - 固定 6 列：`优先级` | `来源 ID` | `凭据 / 依赖` | `覆盖范围` | `实际提供的字段` | `已知限制`
   - 每一个底层源实际返回哪些字段、缺什么字段、有什么窗口或限流限制，必须一行行写明白。

---

## 三、内容治理与状态诚实原则

1. **三态分离**：设计目标、源码已注册候选、常驻服务已部署必须明确区分；不得把未验收或未部署的规划项写成已上线能力。
2. **持续维护 Roadmap**：文末保留「后续工具与数据源接入规划（Roadmap）」，每完成一个阶段同步推进阶段状态。
3. **标题 ID 全局唯一**：同一 Markdown 页内所有 `h2`/`h3`/`h4` 标题必须全局唯一（`test_documentation_center.py` 强制校验）；避免在同一页内多个工具下重复使用相同的裸标题 `#### 输入参数`（应带工具名如 `#### 输入参数（get_stock_kline）`）。
4. **独立文档 PR 隔离 CI 范围**：为避免 30+ 静态 HTML 触发全仓 45 分钟 Python 检查，源码变更 PR 走 `mcp_datahub_only`，文档中心 HTML 重建走独立 `docs/*` PR 命中快速校验。

---

## 四、每次更新文档中心的强制验证清单

修改 `docs/manual/pages/*.md` 或 `scripts/documentation_center.py` 后，必须按顺序执行并全部 0 violations 通过：

1. 重建静态页面：`node scripts/build_research_web_api_atlas.mjs`
2. 校验产物一致：`node scripts/build_research_web_api_atlas.mjs --check`
3. 刷新文件索引（若改了 `.py`）：`python3 scripts/generate_py_file_index.py --check`
4. 运行文档中心合同测试：`pytest tests/research_web/test_documentation_center.py tests/research_web/test_documentation.py --confcutdir=tests/research_web -q`
5. 运行架构与文档治理门禁：`node scripts/check_research_architecture.mjs` 与 `node scripts/check_documentation_governance.mjs --project .`
6. 如获用户授权同步常驻服务：先备份，再以原子临时文件 `mv` 替换常驻 release 的 `outputs/research-web-architecture/*.html`，不重启进程。

---

REA 受控浏览器观察父证据：`ev_3170e9a4690926b403bb45b7c8c197d46b2567a7d5edc7967b76bcff6a670c49`。
