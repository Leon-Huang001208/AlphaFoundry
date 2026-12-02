"""Fail-closed DataHub provider for risk_metrics and structured analytics fallbacks."""

from __future__ import annotations

import json
from typing import Any

import httpx

from core.observability import get_logger

from .contracts import BusinessQuery
from .providers import Result

log = get_logger(__name__)


def _analytics_alpha_prompt(query: BusinessQuery) -> tuple[str, str]:
    params = query.parameters
    lang = str(params.get("lang") or "中文")
    question = params.get("question")
    if isinstance(question, str) and question.strip():
        return question.strip(), lang
    asset = params.get("asset") or ""
    parts = [f"查询 {asset} 的风险度量指标"]
    if params.get("start_date") and params.get("end_date"):
        parts.append(f"区间 {params['start_date']} 至 {params['end_date']}")
    return "，".join(parts), lang


async def fetch(
    query: BusinessQuery,
    *,
    transport: httpx.AsyncBaseTransport | None = None,
    connections: Any = None,
) -> Result:
    """Execute analytics_data / risk_metrics via configured adapters or fail closed."""
    source = query.source or "analytics_data"
    if source == "ext_finance_mcp" and connections is not None:
        from .providers_finance_mcp import fetch as finance_fetch

        question, lang = _analytics_alpha_prompt(query)
        translated = BusinessQuery(
            capability="external_data",
            source="ext_finance_mcp",
            allow_fallback=False,
            parameters={
                "dataset": "alpha_query",
                "arguments_json": json.dumps({"query": question, "lang": lang}, ensure_ascii=False),
            },
            refresh=query.refresh,
            purpose=query.purpose,
            quality=query.quality,
        )
        return await finance_fetch(translated, transport=transport, connections=connections)
    log.info("datahub_analytics_capability_unavailable", source=source, capability=query.capability)
    return Result(
        provider_id=source,
        status="failed",
        limitations=["data_capability_unavailable"],
    )
