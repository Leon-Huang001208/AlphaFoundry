"""Project Sina US daily data and supplier adjustment factors without running source scripts."""

import asyncio
import json
import math
import os
import re
import sys
from bisect import bisect_right
from pathlib import Path

from core.observability import get_logger

from .providers import DEADLINE, ProviderError
from .stock_capabilities import SINA_US_DAILY, US_SYMBOL_PATTERN, validate_daily_window

log = get_logger(__name__)
DATASETS = {
    profile["dataset"]: adjustment for adjustment, profile in SINA_US_DAILY["adjustments"].items()
}
PRICE_FIELDS = ("open", "high", "low", "close")


def daily_request(args, query):
    if query.as_of is not None or query.purpose == "backtest" or query.required_semantics:
        raise ProviderError("stock_source_historical_semantics_unsupported")
    try:
        params = args["params"]
        dates = args.pop("query")
        if (
            set(params) != {"symbol"}
            or set(dates) != {"start_date", "end_date"}
            or args.get("body")
        ):
            raise ValueError("unsupported_parameters")
        symbol = params["symbol"]
        if not re.fullmatch(US_SYMBOL_PATTERN, symbol):
            raise ValueError("invalid_us_stock_symbol")
        start, end = dates["start_date"], dates["end_date"]
        validate_daily_window(start, end)
    except (AttributeError, KeyError, TypeError, ValueError):
        log.warning("datahub_sina_daily_request_invalid")
        raise ProviderError("stock_source_arguments_invalid") from None
    return symbol, start, end


def factor_url(adjustment, symbol):
    pattern = SINA_US_DAILY["adjustments"][adjustment].get("factor_url")
    return pattern.format(symbol=symbol) if pattern else None


def _variable(symbol):
    # Sina encodes dots in class tickers as dollar signs in its wrapper variable.
    return re.escape(symbol.replace(".", "$"))


def _encoded_history(raw, symbol):
    pattern = rf'\s*var\s+KLC_K2_{_variable(symbol)}\s*=\s*"([A-Za-z0-9+/=]+)"\s*;\s*'
    match = re.fullmatch(pattern, raw.decode("ascii"), flags=re.ASCII)
    if match is None:
        raise ValueError("invalid_history_wrapper")
    return match.group(1).encode("ascii")


def _factors(raw, symbol):
    payload = raw.decode("ascii")
    prefix = re.match(rf"\s*var\s+{_variable(symbol)}_qfq\s*=\s*", payload, flags=re.ASCII)
    if prefix is None:
        raise ValueError("invalid_factor_wrapper")
    data, end = json.JSONDecoder().raw_decode(payload, prefix.end())
    if not re.fullmatch(r"\s*;?\s*(?:/\*(?:[^*]|\*(?!/))*\*/\s*)?", payload[end:]):
        raise ValueError("invalid_factor_suffix")
    entries = data["data"]
    if not isinstance(entries, list) or not entries or type(data["total"]) is not int:
        raise ValueError("invalid_factor_rows")
    if len(entries) != data["total"]:
        raise ValueError("invalid_factor_count")
    factors = {}
    for entry in entries:
        day = entry["d"]
        validate_daily_window(day, day)
        if not all(type(entry[key]) in (str, int, float) for key in ("f", "c")):
            raise ValueError("invalid_factor_value")
        factor, cash = float(entry["f"]), float(entry["c"])
        if day in factors or factor <= 0 or not (math.isfinite(factor) and math.isfinite(cash)):
            raise ValueError("invalid_factor")
        factors[day] = factor, cash
    return factors


async def _decode(encoded, start, end):
    decoder = Path(__file__).with_name("sina_history_decoder.py").resolve()
    # Windows needs SystemRoot for loading DLLs. Do not forward application secrets.
    environment = {"SYSTEMROOT": os.environ["SYSTEMROOT"]} if "SYSTEMROOT" in os.environ else {}
    try:
        child = await asyncio.create_subprocess_exec(
            sys.executable,
            "-I",
            "-B",
            str(decoder),
            start,
            end,
            stdin=asyncio.subprocess.PIPE,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.DEVNULL,
            env=environment,
        )
    except OSError:
        log.warning("datahub_sina_daily_decoder_start_failed")
        raise ProviderError("stock_source_decoder_unavailable") from None
    try:
        async with asyncio.timeout(DEADLINE):
            output, _ = await child.communicate(encoded)
    except (asyncio.CancelledError, TimeoutError):
        try:
            if child.returncode is None:
                child.kill()
        except ProcessLookupError:
            pass
        await child.wait()
        raise
    if child.returncode != 0:
        raise ValueError("invalid_decoded_history")
    return json.loads(output)


async def daily_projection(raw, window, factor_raw):
    symbol, start, end = window
    try:
        factors = _factors(factor_raw, symbol) if factor_raw is not None else None
        factor_days = sorted(factors) if factors is not None else []
        rows = await _decode(_encoded_history(raw, symbol), start, end)
        for row in rows:
            row["asset"] = f"{symbol}.US"
            if factors is not None:
                index = bisect_right(factor_days, row["date"]) - 1
                if index < 0:
                    raise ValueError("factor_date_uncovered")
                factor, cash = factors[factor_days[index]]
                for field in PRICE_FIELDS:
                    adjusted = row[field] * factor + cash
                    if not math.isfinite(adjusted):
                        raise ValueError("invalid_adjusted_price")
                    row[field] = adjusted
        return rows
    except (KeyError, OverflowError, RecursionError, TypeError, ValueError):
        log.warning("datahub_sina_daily_payload_invalid")
        raise ProviderError("stock_source_payload_invalid") from None
