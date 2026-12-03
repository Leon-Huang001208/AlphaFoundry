"""Public inventory contract builder for fixed external macro sources."""

from __future__ import annotations

import json
import re
from datetime import date

from core.observability import get_logger

from .contracts import BusinessQuery

log = get_logger(__name__)

PUBLIC_DATA_SOURCES = frozenset({"ext_fred", "ext_bls"})


def public_data_query(source: str, series_id: str, start_date: str, end_date: str) -> BusinessQuery:
    """Build the two public inventory contracts, never accept caller URL or secrets."""
    start, end = date.fromisoformat(start_date), date.fromisoformat(end_date)
    if (
        source not in PUBLIC_DATA_SOURCES
        or not isinstance(series_id, str)
        or not re.fullmatch(r"[A-Za-z0-9_]{1,64}", series_id)
        or start > end
        or (end - start).days > 366
    ):
        log.warning("public_data_query_rejected", source=source)
        raise ValueError("unsupported_public_data_query")
    arguments = (
        {
            "params": {"series": series_id},
            "query": {"cosd": start.isoformat(), "coed": end.isoformat()},
        }
        if source == "ext_fred"
        else {
            "body": {
                "seriesid": [series_id],
                "startyear": str(start.year),
                "endyear": str(end.year),
            }
        }
    )
    return BusinessQuery(
        capability="external_data",
        source=source,
        allow_fallback=False,
        parameters={"dataset": "series", "arguments_json": json.dumps(arguments), "limit": 500},
        purpose="research",
        quality="strict",
        refresh=True,
    )
