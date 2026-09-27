"""Quiet hours: a local-time window (may wrap midnight) with no automatic refreshes."""

from __future__ import annotations

from datetime import datetime, time


def _parse(hhmm: str) -> time:
    h, m = hhmm.strip().split(":")
    return time(int(h), int(m))


def in_quiet_hours(now_local: datetime, window: dict | None) -> bool:
    if not window or not window.get("start") or not window.get("end"):
        return False
    try:
        start, end = _parse(window["start"]), _parse(window["end"])
    except (ValueError, AttributeError):
        return False
    t = now_local.time()
    if start == end:
        return False
    if start < end:
        return start <= t < end
    return t >= start or t < end  # wraps midnight, e.g. 23:00–07:00
