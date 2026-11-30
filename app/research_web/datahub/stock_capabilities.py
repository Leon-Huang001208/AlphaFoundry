"""Reviewed stock route dimensions and fixed source field mappings."""

import json
import re
from datetime import date
from pathlib import Path

_MATRIX = json.loads(Path(__file__).with_suffix(".json").read_text(encoding="utf-8"))
CANONICAL_DAILY = _MATRIX["canonical_daily"]
HK_DAILY = _MATRIX["hk_daily"]
US_DAILY = _MATRIX["us_daily"]
SINA_US_DAILY = _MATRIX["sina_us_daily"]
US_SYMBOL_PATTERN = SINA_US_DAILY["symbol_pattern"]
OVERSEAS_QUOTE = _MATRIX["overseas_quote"]
FINANCIALS = _MATRIX["financials"]


def validate_daily_window(start: str, end: str, max_days: int | None = None) -> None:
    first, last = date.fromisoformat(start), date.fromisoformat(end)
    if first.isoformat() != start or last.isoformat() != end:
        raise ValueError("invalid_date_range")
    if last < first or (max_days is not None and (last - first).days >= max_days):
        raise ValueError("invalid_date_range")


def quote_symbol(asset: str) -> str:
    ticker, _, market = asset.rpartition(".")
    profile = OVERSEAS_QUOTE["markets"].get(market)
    if profile is None or not re.fullmatch(profile["symbol"], ticker):
        raise ValueError("invalid_overseas_quote_asset")
    return profile["prefix"] + ticker


def quote_identity(symbol: str) -> tuple[str, str, dict]:
    for market, profile in OVERSEAS_QUOTE["markets"].items():
        ticker = symbol.removeprefix(profile["prefix"])
        if ticker != symbol and re.fullmatch(profile["symbol"], ticker):
            return f"{ticker}.{market}", ticker, profile
    raise ValueError("invalid_overseas_quote_symbol")
