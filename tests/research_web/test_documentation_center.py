"""Content, compatibility and offline lookup contracts for the static docs."""

import ast
import base64
import json
import re
import subprocess
import sys
import zlib
from collections import defaultdict
from html import unescape
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parents[2]
ARTIFACTS = ROOT / "outputs/research-web-architecture"
DOCUMENT_PREFIX = "/api/research/documentation/"


def search_entries(content):
    match = re.search(
        r'<script type="application/octet-stream" id="search-data">([A-Za-z0-9+/=]+)</script>',
        content,
    )
    assert match
    return json.loads(zlib.decompress(base64.b64decode(match.group(1), validate=True)))


class Document(HTMLParser):
    def __init__(self):
        super().__init__()
        self.ids = []
        self.links = []
        self.operations = []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if "id" in attrs:
            self.ids.append(attrs["id"])
        if tag == "a" and "href" in attrs:
            self.links.append(attrs["href"])
        if tag == "h3" and "ep" in attrs.get("class", "").split():
            self.operations.append(attrs["id"])


def approved_names():
    source = ast.parse((ROOT / "app/research_web/documentation.py").read_text())
    declaration = next(
        node
        for node in source.body
        if isinstance(node, ast.Assign)
        and any(
            isinstance(target, ast.Name) and target.id == "DOCUMENT_NAMES"
            for target in node.targets
        )
    )
    return {node.value + ".html" for node in declaration.value.args[0].generators[0].iter.elts}


MCP_SUBPAGES = (
    "stock",
    "fund",
    "index",
    "bond",
    "docs",
    "economic",
    "analytics",
    "search-stocks",
    "get-stock-price-indicators",
    "get-stock-kline",
    "get-stock-quote",
    "get-stock-basicinfo",
    "get-stock-fundamentals",
    "get-stock-equity-holders",
    "get-stock-events",
    "get-stock-technicals",
    "get-risk-metrics",
    "get-stock-financials",
    "get-stock-market-snapshot",
    "get-stock-limit-up-pool",
    "get-stock-billboard",
    "get-stock-company-profile",
    "get-stock-fund-flow",
    "get-stock-margin-trading",
    "search-assets",
    "get-trading-calendar",
    "search-funds",
    "get-fund-price-indicators",
    "get-fund-kline",
    "get-fund-quote",
    "get-fund-info",
    "get-fund-financials",
    "get-fund-holdings",
    "get-fund-performance",
    "get-fund-holders",
    "get-fund-company-info",
    "get-fund-detail",
    "get-index-price-indicators",
    "get-index-kline",
    "get-index-quote",
    "get-index-basicinfo",
    "get-index-fundamentals",
    "get-index-technicals",
    "get-industry-classification-snapshot",
    "get-bond-basicinfo",
    "get-bond-issuer-info",
    "get-bond-market-data",
    "get-bond-financial-data",
    "get-company-announcements",
    "get-financial-news",
    "get-stock-disclosure",
    "search-announcements",
    "get-stock-news",
    "search-research-reports",
    "get-intel-feed",
    "get-economic-data",
    "get-economic-series",
    "get-economic-calendar",
    "get-financial-data",
)


def skill_category_names():
    from scripts.documentation_ci_scope import documentation_paths

    return {
        Path(path).name
        for path in documentation_paths()
        if Path(path).name.startswith("reference-skills-")
    }


def center_names():
    registry = json.loads((ROOT / "docs/manual/navigation.json").read_text())
    snapshot = json.loads((ROOT / "docs/manual/api-reference.json").read_text())
    return (
        {"index.html", "api-manual.html", "architecture.html"}
        | {page["slug"] + ".html" for page in registry["pages"]}
        | {"reference-api-" + domain["slug"] + ".html" for domain in snapshot["domains"]}
        | {"reference-mcp-" + name + ".html" for name in MCP_SUBPAGES}
        | skill_category_names()
    )


def document(name):
    parsed = Document()
    parsed.feed((ARTIFACTS / name).read_text())
    return parsed


def test_center_pages_are_finite_readable_and_registered():
    assert center_names() <= approved_names()
    for name in center_names():
        content = (ARTIFACTS / name).read_text()
        assert len(content.encode()) <= 4 * 1024 * 1024
        if name != "architecture.html":
            assert 'aria-label="面包屑"' in content
            assert 'aria-label="本页目录"' in content
            assert 'href="/"' in content
            ids = document(name).ids
            assert len(ids) == len(set(ids)), name


def test_header_and_sidebar_follow_document_sections():
    content = (ARTIFACTS / "glossary.html").read_text()
    header = content.split('<header class="top">', 1)[1].split("</header>", 1)[0]
    sidebar = content.split('<aside class="sidebar"', 1)[1].split("</aside>", 1)[0]
    sections = header.split('aria-label="文档栏目">', 1)[1].split("</nav>", 1)[0]
    shortcuts = header.split('aria-label="文档快捷入口">', 1)[1].split("</nav>", 1)[0]
    assert '<nav class="top-links" id="doc-sections"' in header
    assert 'aria-controls="doc-sections"' in header
    assert re.findall(r"<summary>(.*?)</summary>", sections) == [
        "快速开始",
        "使用指南",
        "参考手册",
        "系统架构",
        "安装与排错",
    ]
    reference_section = '<details class="current-section"><summary>参考手册</summary>'
    reference = sections.split(reference_section, 1)[1].split("</details>", 1)[0]
    assert re.findall(r"<a [^>]+>([^<]+)</a>", reference) == [
        "HTTP API",
        "数据字段与口径",
        "数据源清单",
        "研究技能",
        "MCP 工具",
        "术语表",
    ]
    assert 'href="glossary.html" aria-current="page">术语表</a>' in reference
    assert 'aria-current="page" href="glossary.html">术语表</a>' in sidebar
    assert " / 参考手册 / 术语表</nav>" in content
    assert shortcuts.count("<a ") == 1
    assert 'href="/">返回 Research Web</a>' in shortcuts
    assert 'href="documentation-version.html"' in header
    assert 'href="documentation-version.html"' in sections
    assert 'href="design-weknora-datahub.html"' in sections


def test_home_lists_task_entry_points_without_reference_subpages():
    homepage = (ARTIFACTS / "index.html").read_text()
    body = homepage.split('<ul class="catalogue">', 1)[1].split("<footer", 1)[0]
    assert '<h2 id="reference">参考手册</h2>' in body
    for slug in (
        "getting-started",
        "guide-data",
        "guide-skills",
        "guide-mcp",
        "reference-api",
        "reference-data",
        "reference-data-sources",
        "reference-skills",
        "reference-mcp",
        "glossary",
        "architecture-guide",
        "operations-guide",
        "troubleshooting",
    ):
        assert f'href="{slug}.html"' in body
    assert not re.search(r'href="reference-(?:api|skills|mcp)-[^"#]+\.html"', body)
    assert 'href="design-weknora-datahub.html"' in body
    assert 'href="documentation-version.html"' in body


def test_rewritten_guides_keep_published_heading_fragments():
    fragments = {
        "architecture-guide.html": {
            "从哪个问题开始",
            "保留的设计资料",
            "接口与源码定位",
            "系统与流程",
            "设计限制",
        },
        "documentation-version.html": {"如何更新", "本版内容", "正在开发的接口", "结构定义的来源"},
        "getting-started.html": {"一个小任务示例", "前置条件", "最短路径", "要完成什么"},
        "guide-data.html": {"前置条件", "最小可运行示例", "要完成什么", "预期结果"},
        "guide-mcp.html": {"前置条件", "最小工具调用", "要完成什么", "连接步骤", "预期结果"},
        "guide-skills.html": {
            "使用路径",
            "前置条件",
            "常见错误",
            "最小可运行示例",
            "要完成什么",
            "预期结果",
        },
        "operations-guide.html": {"安装前确认", "相关内容"},
    }
    for name, anchors in fragments.items():
        missing = anchors - set(document(name).ids)
        assert not missing, (name, sorted(missing))


def test_mcp_pages_publish_complete_tool_contracts():
    all_tools = MCP_SUBPAGES[7:]
    assert len(all_tools) == 52
    for slug in all_tools:
        content = (ARTIFACTS / f"reference-mcp-{slug}.html").read_text()
        for section in ("输入参数", "返回字段", "调用示例", "底层已接入数据源"):
            assert section in content, (slug, section)
        assert content.count("<table>") == 3, slug
        assert content.count("<pre>") == 2, slug
        columns = [
            header.count("</th>")
            for header in re.findall(r"<table>\s*<tr>(.*?)</tr>", content, re.DOTALL)
        ]
        assert columns == [5, 4, 6], slug


def test_skill_categories_open_from_index_sidebar_search_and_direct_reader():
    from fastapi.testclient import TestClient

    from app.research_web.capabilities.seeds import seed_packages
    from app.research_web.main import create_app

    expected = defaultdict(dict)
    source = (ROOT / "docs/manual/skill-reference.md").read_text()
    entries = json.loads(source.split("```json\n", 1)[1].rsplit("```", 1)[0])
    packages = seed_packages()
    assert entries.keys() == {cid for cid, _ in packages}
    for cid, package in packages:
        metadata = package["metadata"]
        entry = entries[cid]
        assert entry["kind"] == package["kind"], cid
        for key in (
            "name",
            "category",
            "inputs",
            "required_tools",
            "default_formats",
            "data_requirements",
        ):
            assert entry[key] == metadata.get(key, []), (cid, key)
        schema = ROOT / "app/research_web/skills" / cid / "references/input-schema.json"
        if schema.is_file():
            contract = json.loads(schema.read_text())
            assert entry["file_fields"] == contract["required"], cid
            params = contract["properties"].get("parameters", {}).get("properties", {})
            assert entry["parameters"] == list(params), cid
        if "method_spec" in package:
            assert entry["procedure"] == package["method_spec"]["procedure"], cid
        if package["steps"]:
            assert entry["steps"] == [
                {key: step[key] for key in ("title", "tools", "skill_id") if key in step}
                for step in package["steps"]
            ], cid
        expected[metadata["category"]][cid] = entry

    parent = "reference-skills.html"
    index = (ARTIFACTS / parent).read_text()
    assert "75 项，其中投资大师 33 项" in index
    assert {
        "内置技能分类",
        "skill-的输入与依赖",
        "状态与版本",
        "输出与质量判断",
        "开发与管理入口",
        "相关指南",
    } <= set(document(parent).ids)
    main = index.split('<main id="content">', 1)[1].split("</main>", 1)[0]
    rows = dict(re.findall(r'<td><a href="(reference-skills-[^"]+)">([^<]+)</a></td>', main))
    assert rows.keys() == skill_category_names()
    assert len(rows) == len(expected) and set(rows.values()) == expected.keys()
    by_href = {entry["href"]: entry["text"] for entry in search_entries(index)}
    oneil = by_href["reference-skills-investors-international.html#william-oneil-perspective"]
    assert "CAN SLIM" in oneil and "欧奈尔" in oneil
    client = TestClient(create_app())
    for filename, title in rows.items():
        response = client.get(f"/api/research/documentation/{filename}")
        assert response.status_code == 200, filename
        assert "sandbox allow-scripts;" in response.headers["content-security-policy"]
        content = response.text
        assert f"<h1>{title}</h1>" in content
        assert f'aria-current="page" href="{filename}">{title}</a>' in content
        assert (
            '<details class="nav-branch" open><summary><a href="reference-skills.html">' in content
        )
        assert f'<a href="{parent}">研究技能</a> / {title}' in content
        body = content.split('<h2 id="分类条目">', 1)[1].split('<nav class="pager"', 1)[0]
        listing, *sections = re.split(r'<h2 id="([-a-z0-9]+)">', body)
        assert dict(re.findall(r'<a href="#([-a-z0-9]+)">([^<]+)</a>', listing)) == {
            cid: entry["name"] for cid, entry in expected[title].items()
        }, filename
        assert set(sections[::2]) == expected[title].keys(), filename
        for cid, detail in zip(sections[::2], sections[1::2]):
            entry = expected[title][cid]
            assert unescape(detail.split("</h2>", 1)[0]) == entry["name"], cid
            for label in ("用途", "输入字段", "使用示例", "输出与核对", "工具依赖", "适用限制"):
                assert f"<strong>{label}</strong>" in detail, (cid, label)
            for key in [
                *entry["required_tools"],
                *entry["default_formats"],
                *entry.get("parameters", []),
            ]:
                assert f"<code>{key}</code>" in detail, (cid, key)
            indexed = by_href[f"{filename}#{cid}"]
            assert entry["name"] in indexed and cid in indexed and entry["example"] in indexed, cid


def test_retired_stock_mcp_pages_are_unpublished():
    retired = {
        "reference-mcp-get-stock-market-sample.html",
        "reference-mcp-get-stock-research-data.html",
        "reference-mcp-get-stock-activity.html",
        "reference-mcp-get-industry-snapshot.html",
    }
    assert retired.isdisjoint(approved_names())
    assert retired.isdisjoint(center_names())
    for name in retired:
        assert not (ARTIFACTS / name).exists()


def test_every_fixed_document_has_a_navigation_path_from_home():
    homepage = (ARTIFACTS / "index.html").read_text()
    sections = homepage.split('id="doc-sections"', 1)[1].split("</nav>", 1)[0]
    first_level = Document()
    first_level.feed(sections)
    # Desktop home hides the sidebar. Each first-level link is visible through
    # the global section menu. Its sidebar exposes that section's descendants.
    start_pages = {urlsplit(href).path for href in first_level.links}
    reached = {"index.html"} | start_pages
    for name in start_pages:
        page = (ARTIFACTS / name).read_text()
        sidebar = page.split('id="doc-sidebar"', 1)[1].split("</aside>", 1)[0]
        section_links = Document()
        section_links.feed(sidebar)
        reached.update(
            urlsplit(href).path.removeprefix(DOCUMENT_PREFIX) for href in section_links.links
        )
    assert reached == approved_names()


def test_center_links_and_legacy_fragments_have_destinations():
    failures = []
    for name in center_names():
        for target in document(name).links:
            url = urlsplit(target)
            if url.scheme or url.netloc:
                continue
            path = unquote(url.path)
            if path.startswith("/") and not path.startswith(DOCUMENT_PREFIX):
                continue
            filename = path.removeprefix(DOCUMENT_PREFIX) or name
            if filename not in approved_names():
                failures.append((name, target, "unregistered"))
            elif not (ARTIFACTS / filename).is_file():
                failures.append((name, target, "missing"))
            elif url.fragment and unquote(url.fragment) not in document(filename).ids:
                failures.append((name, target, "fragment"))
    assert failures == []
    aliases = {
        "overview",
        "deployment",
        "subsystems",
        "flows",
        "details",
        "modules",
        "module-frameworks",
        "module-integrations",
    }
    assert aliases <= set(document("index.html").ids) & set(document("architecture.html").ids)


def test_one_snapshot_preserves_all_operation_anchors():
    snapshot = json.loads((ROOT / "docs/manual/api-reference.json").read_text())
    operations = []
    for domain in snapshot["domains"]:
        anchors = document("reference-api-" + domain["slug"] + ".html").operations
        assert len(anchors) == domain["operations"]
        operations.extend(anchors)
    assert len(operations) == 446
    assert operations == document("api-manual.html").operations


def test_design_routes_legacy_anchors_to_short_topics():
    snapshot = (ROOT / "docs/manual/design-weknora-datahub.md").read_text()
    source = subprocess.run(
        [
            sys.executable,
            "-c",
            "import sys; from documentation_markdown import render; print(render(sys.stdin.read()))",
        ],
        input=snapshot.split("\n", 1)[1],
        text=True,
        cwd=ROOT / "scripts",
        capture_output=True,
        check=True,
    ).stdout
    old_headings = set(re.findall(r'<h[2-6] id="([^"]+)">', source))
    assert len(old_headings) == 104
    content = (ARTIFACTS / "design-weknora-datahub.html").read_text()
    body = content.split('<main id="content">', 1)[1].split("</main>", 1)[0]
    headings = re.findall(r'<h2 id="([^"]+)">', body)
    assert len(headings) == 6
    assert old_headings <= set(document("design-weknora-datahub.html").ids)
    for anchor, topic in (
        ("41-工具面", "工具目录与技能"),
        ("12-工具输入契约12-个", "工具目录与技能"),
        ("17-资产观察首条接入的源码候选", "架构与职责"),
    ):
        assert re.search(rf'<a id="{anchor}"></a>(?:<a id="[^"]+"></a>)*<h2 id="{topic}">', body)
    assert "docs/manual/design-weknora-datahub.md" in body
    assert "get_stock_activity" not in re.sub(r"<[^>]+>", "", body)


def test_data_source_page_uses_repository_inventory_and_maintenance_rules():
    name = "reference-data-sources.html"
    page = document(name)
    assert {"怎么选源", "行情数据", "文本数据", "维护规则"} <= set(page.ids)
    assert {"#行情数据", "#文本数据"} <= set(page.links)
    assert (
        "https://github.com/Leon-Huang001208/ResearchWorkbench/blob/master/"
        "docs/research-web-datahub.md#查询与来源"
    ) in page.links
    assert name in document("guide-data.html").links
    assert name in document("reference-data.html").links


def test_data_source_catalog_has_offline_filters_and_responsive_table_css():
    artifact = (ARTIFACTS / "reference-data-sources.html").read_text()
    catalog = json.loads((ROOT / "docs/manual/data-sources-catalog.json").read_text())
    assert 'id="ds-catalog"' in artifact
    assert 'id="ds-toolbar"' in artifact
    assert 'id="ds-filter-input"' in artifact
    assert 'class="ds-legacy-group" id="ds-legacy-group"' in artifact
    assert artifact.count('<article class="ds-card"') == len(catalog["items"])
    assert ".nw,.nw code{white-space:nowrap;overflow-wrap:normal}" in artifact
    assert "td:first-child{white-space:nowrap" not in artifact
    script = artifact.split("<script>")[-1].split("</script>")[0]
    assert "applyDsFilter" in script
    for network_call in ("fetch(", "XMLHttpRequest", "WebSocket", "localStorage"):
        assert network_call not in script


def test_search_is_inline_and_includes_body_fields_and_tools():
    content = (ARTIFACTS / "index.html").read_text()
    entries = search_entries(content)
    for query in ("rwb_dataset_read", "idempotency-key", "query_id", "callable"):
        assert any(query in entry["text"].lower() for entry in entries), query
    assert all(urlsplit(entry["href"]).path in center_names() for entry in entries)
    script = content.split("<script>")[-1].split("</script>")[0]
    for network_call in ("fetch(", "XMLHttpRequest", "WebSocket", "localStorage"):
        assert network_call not in script


def test_guide_routes_match_registered_http_operations():
    from app.research_web.main import create_app

    paths = create_app().openapi()["paths"]
    for path in (
        "/api/research/data/catalog",
        "/api/research/capabilities",
        "/api/research/capabilities/{cid}",
    ):
        assert "get" in paths[path]
    data = (ROOT / "docs/manual/pages/guide-data.md").read_text()
    skills = (ROOT / "docs/manual/pages/guide-skills.md").read_text()
    assert 'fetch("/api/research/data/catalog")' in data
    assert 'fetch("/api/research/capabilities?kind=skill")' in skills


def test_a_share_source_table_links_to_the_business_tool_pages():
    artifact = (ARTIFACTS / "reference-data.html").read_text()
    for slug in (
        "get-stock-market-snapshot",
        "get-stock-kline",
        "get-stock-quote",
        "get-stock-limit-up-pool",
        "get-stock-financials",
        "get-stock-company-profile",
        "get-stock-equity-holders",
        "get-stock-billboard",
        "get-industry-classification-snapshot",
        "get-stock-disclosure",
    ):
        assert f'href="reference-mcp-{slug}.html"' in artifact
    for text in ("view=sina_recent", "dataset=count_history", "东财 F10 经营分析", "微信文章"):
        assert text in artifact


def test_mcp_reference_names_match_the_released_tool_definitions():
    source = ast.parse((ROOT / "app/research_web/mcp_facade/tools.py").read_text())
    names = {
        node.name
        for node in ast.walk(source)
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef))
        and node.name.startswith("rwb_")
    }
    reference = (ROOT / "docs/manual/pages/reference-mcp.md").read_text()
    documented = set(re.findall(r"\b(rwb_[a-z_]+)\b", reference))
    assert documented == names


def test_builder_consumes_one_json_line_without_waiting_for_pipe_eof(tmp_path):
    legacy = {"outputs/research-web-architecture/index.html": '<h1 id="overview">Architecture</h1>'}
    with (tmp_path / "generated.json").open("wb") as output:
        process = subprocess.Popen(
            [sys.executable, str(ROOT / "scripts/documentation_center.py"), str(ROOT)],
            stdin=subprocess.PIPE,
            stdout=output,
            stderr=subprocess.PIPE,
            text=True,
        )
        try:
            process.stdin.write(json.dumps(legacy) + "\n")
            process.stdin.flush()
            assert process.wait(timeout=20) == 0, process.stderr.read()
        finally:
            if process.poll() is None:
                process.terminate()
                process.wait(timeout=5)
            process.stdin.close()
            process.stderr.close()
    generated = json.loads((tmp_path / "generated.json").read_text())
    assert "guide-data.html" in generated
