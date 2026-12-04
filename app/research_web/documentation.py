"""Serve only reviewed architecture HTML names, never a repository file browser."""

import os
import stat
from pathlib import Path

from fastapi import APIRouter
from fastapi.responses import JSONResponse, Response

from core.observability import get_logger
from research_workbench_entrypoint.platform_capabilities import (
    documentation_reader_available,
)

log = get_logger(__name__)
router = APIRouter(prefix="/api/research")
ARTIFACT_ROOT = Path(__file__).absolute().parents[2] / "outputs" / "research-web-architecture"
DOCUMENT_NAMES = frozenset(
    f"{name}.html"
    for name in (
        "index",
        "api-atlas",
        "api-manual",
        "architecture",
        "getting-started",
        "guide-data",
        "guide-skills",
        "guide-mcp",
        "reference-data",
        "reference-data-sources",
        "reference-skills",
        "reference-skills-document-research",
        "reference-skills-company",
        "reference-skills-industry",
        "reference-skills-fund",
        "reference-skills-market",
        "reference-skills-factor-research",
        "reference-skills-reports-and-materials",
        "reference-skills-events-and-policy",
        "reference-skills-industries-and-themes",
        "reference-skills-corporate-earnings",
        "reference-skills-macro-and-assets",
        "reference-skills-research-frameworks",
        "reference-skills-market-monitoring",
        "reference-skills-portfolio",
        "reference-skills-quantitative-research",
        "reference-skills-investors-international",
        "reference-skills-investors-domestic",
        "reference-skills-research-packs",
        "reference-skills-workflows",
        "reference-skills-methods",
        "reference-mcp",
        "reference-mcp-stock",
        "reference-mcp-fund",
        "reference-mcp-index",
        "reference-mcp-bond",
        "reference-mcp-docs",
        "reference-mcp-economic",
        "reference-mcp-analytics",
        "reference-mcp-derivatives",
        "reference-mcp-industry-alt",
        "reference-mcp-search-stocks",
        "reference-mcp-get-stock-price-indicators",
        "reference-mcp-get-stock-kline",
        "reference-mcp-get-stock-quote",
        "reference-mcp-get-stock-basicinfo",
        "reference-mcp-get-stock-fundamentals",
        "reference-mcp-get-stock-equity-holders",
        "reference-mcp-get-stock-events",
        "reference-mcp-get-stock-technicals",
        "reference-mcp-get-risk-metrics",
        "reference-mcp-get-stock-financials",
        "reference-mcp-get-stock-market-snapshot",
        "reference-mcp-get-stock-limit-up-pool",
        "reference-mcp-get-stock-billboard",
        "reference-mcp-get-stock-company-profile",
        "reference-mcp-get-stock-fund-flow",
        "reference-mcp-get-stock-margin-trading",
        "reference-mcp-search-assets",
        "reference-mcp-get-trading-calendar",
        "reference-mcp-search-funds",
        "reference-mcp-get-fund-price-indicators",
        "reference-mcp-get-fund-kline",
        "reference-mcp-get-fund-quote",
        "reference-mcp-get-fund-info",
        "reference-mcp-get-fund-financials",
        "reference-mcp-get-fund-holdings",
        "reference-mcp-get-fund-performance",
        "reference-mcp-get-fund-holders",
        "reference-mcp-get-fund-company-info",
        "reference-mcp-get-fund-detail",
        "reference-mcp-get-index-price-indicators",
        "reference-mcp-get-index-kline",
        "reference-mcp-get-index-quote",
        "reference-mcp-get-index-basicinfo",
        "reference-mcp-get-index-fundamentals",
        "reference-mcp-get-index-technicals",
        "reference-mcp-get-industry-classification-snapshot",
        "reference-mcp-get-bond-basicinfo",
        "reference-mcp-get-bond-issuer-info",
        "reference-mcp-get-bond-market-data",
        "reference-mcp-get-bond-financial-data",
        "reference-mcp-get-company-announcements",
        "reference-mcp-get-financial-news",
        "reference-mcp-get-stock-disclosure",
        "reference-mcp-search-announcements",
        "reference-mcp-get-stock-news",
        "reference-mcp-search-research-reports",
        "reference-mcp-read-research-report",
        "reference-mcp-get-earnings-transcript",
        "reference-mcp-get-intel-feed",
        "reference-mcp-get-economic-data",
        "reference-mcp-get-economic-series",
        "reference-mcp-get-economic-calendar",
        "reference-mcp-get-financial-data",
        "reference-mcp-search-derivatives",
        "reference-mcp-get-futures-kline",
        "reference-mcp-get-futures-positions",
        "reference-mcp-get-option-chain",
        "reference-mcp-get-commodity-spot",
        "reference-mcp-get-commodity-fundamentals",
        "reference-mcp-get-industry-chain-metrics",
        "reference-mcp-get-prediction-market-odds",
        "reference-mcp-get-global-fund-flows",
        "reference-api",
        "architecture-guide",
        "design-weknora-datahub",
        "operations-guide",
        "troubleshooting",
        "glossary",
        "documentation-version",
        "reference-api-sessions",
        "reference-api-datahub",
        "reference-api-assets",
        "reference-api-capabilities",
        "reference-api-mcp",
        "reference-api-events",
        "reference-api-ai-news",
        "reference-api-report-workflows",
        "reference-api-legacy-reports",
        "reference-api-automation",
        "reference-api-hot",
        "reference-api-knowledge",
        "reference-api-frameworks",
        "reference-api-operations",
        "reference-api-integrations",
        "reference-api-local-integrations",
        "reference-api-strategy",
        "reference-api-documentation",
        "00-system-overview",
        "01-deployment",
        "02-module-dependencies",
        "03-research-sequence",
        "04-data-file-flow",
        "05-capability-flow",
        "06-run-state",
        "07-delivery-state",
        "08-iteration-docs",
        "09-report-workflow-sequence",
        "10-excel-report-dataflow",
        "11-hot-events",
        "12-ai-news",
        "13-market-overview",
        "14-event-research",
        "15-inbound-mcp",
    )
)
DOCUMENT_CSP = (
    "sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline'; "
    "style-src 'unsafe-inline'; img-src data:; connect-src 'none'; "
    "base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
)
MAX_HTML_BYTES = 4 * 1024 * 1024
DOCUMENT_NAVIGATION = (
    '<nav aria-label="文档导航" '
    'style="position:fixed;bottom:8px;left:8px;z-index:1000;'
    'padding:6px 10px;background:#142238;border-radius:8px;font:13px system-ui">'
    '<a href="index.html" style="color:#e5edf8">文档首页</a> / '
    '<a href="architecture.html#modules" style="color:#e5edf8">架构目录</a> / '
    '<a href="reference-api.html" style="color:#e5edf8">API 参考</a> / '
    '<a href="api-atlas.html" style="color:#e5edf8">接口与源码索引</a> / '
    '<a href="/" style="color:#e5edf8">返回 Research Web</a></nav>'
    '<script>(()=>{let theme=new URLSearchParams(location.search).get("theme"),manual=false;'
    'if(!["auto","light","dark"].includes(theme))theme="auto";'
    'for(const link of document.querySelectorAll("nav[aria-label=文档导航] a")){'
    'const url=new URL(link.getAttribute("href"),location.href);'
    'if(url.pathname.endsWith(".html")){url.searchParams.set("theme",theme);'
    'link.setAttribute("href",url.pathname+url.search+url.hash);}}'
    'document.addEventListener("click",event=>{'
    'if(event.target.closest("#btn-theme"))manual=true;'
    'const link=event.target.closest("nav[aria-label=文档导航] a");'
    "if(!link||!manual)return;const selected=document.documentElement.dataset.theme;"
    'if(!["light","dark"].includes(selected))return;'
    'const url=new URL(link.getAttribute("href"),location.href);'
    'if(url.pathname.endsWith(".html")){url.searchParams.set("theme",selected);'
    'link.setAttribute("href",url.pathname+url.search+url.hash);}},true);'
    'document.addEventListener("keydown",event=>{'
    'if(event.key.toLowerCase()==="t"&&!event.ctrlKey&&!event.metaKey&&'
    "!/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName))manual=true;});"
    "})();</script>"
).encode()


class DocumentationPlatformUnsupported(RuntimeError):
    """The required directory-relative no-follow reader is unavailable."""


def read_document(name: str) -> bytes:
    """Open every directory and the final file without following links (POSIX only)."""
    if name not in DOCUMENT_NAMES:
        raise ValueError("unknown documentation name")
    if not documentation_reader_available():
        raise DocumentationPlatformUnsupported("documentation_platform_unsupported")
    flags = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW
    directory = os.open(ARTIFACT_ROOT.anchor, flags)
    try:
        for component in ARTIFACT_ROOT.parts[1:]:
            next_directory = os.open(component, flags, dir_fd=directory)
            os.close(directory)
            directory = next_directory
        descriptor = os.open(name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=directory)
        with os.fdopen(descriptor, "rb") as stream:
            metadata = os.fstat(stream.fileno())
            if (
                not stat.S_ISREG(metadata.st_mode)
                or metadata.st_nlink != 1
                or metadata.st_size > MAX_HTML_BYTES
            ):
                raise ValueError("invalid documentation artifact")
            content = stream.read(MAX_HTML_BYTES + 1)
            if len(content) > MAX_HTML_BYTES:
                raise ValueError("documentation artifact too large")
            return content
    finally:
        os.close(directory)


@router.get("/documentation/{name}")
def architecture_document(name: str):
    try:
        content = read_document(name)
    except DocumentationPlatformUnsupported:
        log.warning("research_documentation_platform_unsupported")
        return JSONResponse(
            {
                "error": {
                    "code": "documentation_platform_unsupported",
                    "message": "当前平台尚未提供安全的架构文档读取实现",
                }
            },
            status_code=501,
        )
    except (OSError, ValueError, AttributeError) as exc:
        log.warning("research_documentation_unavailable", error_type=type(exc).__name__)
        return JSONResponse(
            {
                "error": {
                    "code": "documentation_unavailable",
                    "message": "架构文档不可用或路径不受支持",
                }
            },
            status_code=404,
        )
    log.info("research_documentation_read", document=name, bytes=len(content))
    if name[:2].isdigit() and name[2:3] == "-":
        content = content.replace(b"<body>", b"<body>" + DOCUMENT_NAVIGATION, 1)
    return Response(
        content,
        media_type="text/html",
        headers={"Content-Security-Policy": DOCUMENT_CSP},
    )
