"""Reviewed stock route dimensions and fixed source field mappings."""

import json
import re
from pathlib import Path

_MATRIX = json.loads(Path(__file__).with_suffix(".json").read_text(encoding="utf-8"))
CANONICAL_DAILY = _MATRIX["canonical_daily"]
US_DAILY = _MATRIX["us_daily"]
OVERSEAS_QUOTE = _MATRIX["overseas_quote"]
FINANCIALS = _MATRIX["financials"]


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
