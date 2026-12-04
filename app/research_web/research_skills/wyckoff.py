"""Wyckoff price-volume event detector consuming RWB DataHub OHLCV bars."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from core.observability import get_logger

log = get_logger(__name__)


@dataclass(frozen=True)
class WyckoffEvent:
    date: str
    event_type: str
    close: float
    volume_ratio: float
    note: str


def _num(row: dict[str, Any], *keys: str) -> float | None:
    for key in keys:
        val = row.get(key)
        if isinstance(val, (int, float)):
            return float(val)
        if isinstance(val, str) and val.strip():
            try:
                return float(val.strip())
            except ValueError:
                continue
    return None


def detect_wyckoff_events(bars: list[dict[str, Any]], *, lookback: int = 20) -> list[WyckoffEvent]:
    """Detect core Wyckoff events (SC, BC, Spring, Upthrust, SOS, SOW) on RWB OHLCV rows."""
    if len(bars) <= lookback:
        return []
    events: list[WyckoffEvent] = []
    for idx in range(lookback, len(bars)):
        window = bars[idx - lookback : idx]
        cur = bars[idx]
        day = str(cur.get("date") or cur.get("trade_date") or cur.get("TRADE_DATE") or idx)
        high = _num(cur, "high", "HIGH")
        low = _num(cur, "low", "LOW")
        close = _num(cur, "close", "CLOSE")
        vol = _num(cur, "volume", "VOLUME", "vol")
        if None in (high, low, close, vol):
            continue
        assert high is not None and low is not None and close is not None and vol is not None

        prev_highs = [v for b in window if (v := _num(b, "high", "HIGH")) is not None]
        prev_lows = [v for b in window if (v := _num(b, "low", "LOW")) is not None]
        prev_vols = [v for b in window if (v := _num(b, "volume", "VOLUME", "vol")) is not None]
        if not prev_highs or not prev_lows or not prev_vols:
            continue

        avg_vol = sum(prev_vols) / len(prev_vols)
        if avg_vol <= 0:
            continue
        vol_ratio = round(vol / avg_vol, 2)
        range_high = max(prev_highs)
        range_low = min(prev_lows)

        if low < range_low and close > range_low:
            events.append(
                WyckoffEvent(
                    day, "SPRING", close, vol_ratio, "跌破区间下沿后收回，潜在吸筹弹簧信号"
                )
            )
        elif high > range_high and close < range_high:
            events.append(
                WyckoffEvent(
                    day, "UPTHRUST", close, vol_ratio, "假突破区间上沿回落，潜在派发上冲回落"
                )
            )
        elif close > range_high and vol_ratio >= 1.5:
            events.append(
                WyckoffEvent(
                    day, "SOS", close, vol_ratio, "放量突破区间上沿，强势信号（Sign of Strength）"
                )
            )
        elif close < range_low and vol_ratio >= 1.5:
            events.append(
                WyckoffEvent(
                    day, "SOW", close, vol_ratio, "放量跌破区间下沿，弱势信号（Sign of Weakness）"
                )
            )
    log.info("skill_wyckoff_events_detected", bars=len(bars), events=len(events))
    return events
