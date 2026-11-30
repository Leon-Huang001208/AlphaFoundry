"""Decode a bounded Sina stock-history literal in an owned Python process."""

import json
import math
import re
import sys
from datetime import date


def decode(encoded: str, start: str, end: str) -> list[dict]:
    from akshare.stock.cons import zh_js_decode
    from py_mini_racer import MiniRacer

    # The source supplies data only. The executable decoder is installed by the Web lock.
    decoder = MiniRacer()
    decoder.eval(zh_js_decode, timeout=1000)
    history = decoder.call("d", encoded, timeout=1000)
    if not isinstance(history, list) or not 1 <= len(history) <= 50_000:
        raise ValueError("invalid_sina_history")

    rows = []
    previous = ""
    for item in history:
        timestamp = item["date"]
        if not isinstance(timestamp, str) or not re.fullmatch(
            r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z", timestamp
        ):
            raise ValueError("invalid_sina_date")
        day = date.fromisoformat(timestamp[:10]).isoformat()
        if day <= previous:
            raise ValueError("invalid_sina_date_order")
        previous = day
        if not start <= day <= end:
            continue
        bar = {key: item[key] for key in ("open", "high", "low", "close", "volume")}
        if any(
            type(value) not in (int, float) or not math.isfinite(value) for value in bar.values()
        ):
            raise ValueError("invalid_sina_price")
        if (
            bar["low"] <= 0
            or bar["low"] > min(bar["open"], bar["close"])
            or bar["high"] < max(bar["open"], bar["close"])
            or bar["volume"] < 0
        ):
            raise ValueError("invalid_sina_bar")
        rows.append({"date": day, **bar})
    return rows


if __name__ == "__main__":
    limit = 1024 * 1024
    encoded_bytes = sys.stdin.buffer.read(limit + 1)
    if not 0 < len(encoded_bytes) <= limit:
        raise SystemExit(1)
    print(json.dumps(decode(encoded_bytes.decode("ascii"), *sys.argv[1:]), allow_nan=False))
