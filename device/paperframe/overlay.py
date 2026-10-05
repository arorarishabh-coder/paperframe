"""Regions the device redraws locally between syncs. Currently only the clock."""

from __future__ import annotations

import logging
from datetime import datetime
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError
from functools import lru_cache
from pathlib import Path
from typing import Any

from PIL import Image, ImageDraw, ImageFont

log = logging.getLogger(__name__)

ASSETS = Path(__file__).parent / "assets"
THRESHOLD = 190  # same cut as the server renderer, so glyphs match the rest of the page


@lru_cache(maxsize=16)
def font(size: int, weight: int = 400) -> ImageFont.FreeTypeFont:
    name = "Literata-500-normal.ttf" if weight >= 500 else "Literata-400-normal.ttf"  # same files as the server (opsz 12)
    return ImageFont.truetype(str(ASSETS / name), size)


def draw_tracked(draw: ImageDraw.ImageDraw, x: float, baseline: float, text: str, f: ImageFont.FreeTypeFont, tracking: float) -> float:
    """Draw with letter-spacing (Pillow has none built in). Returns the x after the last glyph."""
    for ch in text:
        draw.text((x, baseline), ch, font=f, fill=0, anchor="ls")
        x += f.getlength(ch) + tracking
    return x - tracking if text else x


def tracked_width(text: str, f: ImageFont.FreeTypeFont, tracking: float) -> float:
    return sum(f.getlength(ch) for ch in text) + tracking * max(len(text) - 1, 0)


def clock_strings(now: datetime) -> tuple[str, str]:
    hour = now.hour % 12 or 12
    return f"{hour}:{now.minute:02d}", "AM" if now.hour < 12 else "PM"


def _clock(img: Image.Image, ov: dict[str, Any], now: datetime, ok: bool = True) -> None:
    x0, y0, w, h = (int(v) for v in ov["box"])
    size = int(ov.get("size", 56))
    weight = int(ov.get("weight", 500))
    tracking = float(ov.get("tracking", 0))
    ampm_size = int(ov.get("ampm_size", 0))
    gap = float(ov.get("ampm_gap", 6))
    baseline = float(ov["baseline"])
    ampm_baseline = float(ov.get("ampm_baseline", baseline))

    # World clock: a clock may name its own zone ("tz"); otherwise it's the frame's local time.
    if ov.get("tz"):
        try:
            now = now.astimezone(ZoneInfo(str(ov["tz"])))
        except (ZoneInfoNotFoundError, ValueError):
            ok = False  # an unknown zone shows dashes, never a wrong time
    # Without a confirmed time (offline since boot, no NTP), never show a wrong one.
    time_s, ampm = clock_strings(now) if ok else ("--:--", "")
    f_time = font(size, weight)
    f_ampm = font(ampm_size, int(ov.get("ampm_weight", 500))) if ampm_size and ampm else None  # medium: matches the server pages

    width = tracked_width(time_s, f_time, tracking)
    if f_ampm:
        width += gap + f_ampm.getlength(ampm)
    if ov.get("align") == "center":
        x = x0 + (w - width) / 2
    else:
        x = float(ov.get("x", x0))

    # Draw anti-aliased in greyscale, then threshold like the server does.
    layer = Image.new("L", (w, h), 255)
    d = ImageDraw.Draw(layer)
    end = draw_tracked(d, x - x0, baseline - y0, time_s, f_time, tracking)
    if f_ampm:
        d.text((end + gap, ampm_baseline - y0), ampm, font=f_ampm, fill=0, anchor="ls")
    img.paste(layer.point(lambda v: 255 if v >= THRESHOLD else 0).convert("1"), (x0, y0))


BADGE_SIZE = 16
BADGE_PAD_X = 10
BADGE_H = 22
BADGE_MARGIN = 6


def badge_box(text: str, width: int, height: int) -> tuple[int, int, int, int]:
    """Top-right corner, inside the pages' 26 px top margin (nothing is drawn there): (x0, y0, x1, y1)."""
    w = int(font(BADGE_SIZE, 500).getlength(text)) + BADGE_PAD_X * 2
    x1 = width - BADGE_MARGIN
    y0 = 2
    return (x1 - w, y0, x1, y0 + BADGE_H)


def _badge(img: Image.Image, text: str) -> None:
    """A small reversed label ("Offline since 11:10 AM"), drawn crisp: white type on black."""
    x0, y0, x1, y1 = badge_box(text, img.width, img.height)
    layer = Image.new("L", (x1 - x0, y1 - y0), 0)
    d = ImageDraw.Draw(layer)
    d.text((BADGE_PAD_X, (y1 - y0) - 6), text, font=font(BADGE_SIZE, 500), fill=255, anchor="ls")
    img.paste(layer.point(lambda v: 255 if v >= 256 - THRESHOLD else 0).convert("1"), (x0, y0))


def apply_overlays(base: Image.Image, overlays: list[dict[str, Any]], now: datetime, clock_ok: bool = True, badge: str | None = None) -> Image.Image:
    if not overlays and not badge:
        return base
    img = base.copy()
    for ov in overlays:
        try:
            if ov.get("kind") == "clock":
                _clock(img, ov, now, clock_ok)
        except (KeyError, ValueError, TypeError, OSError) as e:
            # A bad overlay spec must not blank the frame; show the server's bitmap as-is.
            log.warning("skipping overlay %s: %s", ov.get("kind"), e)
    if badge:
        try:
            _badge(img, badge)
        except OSError as e:
            log.warning("skipping badge: %s", e)
    return img


def has_clock(overlays: list[dict[str, Any]]) -> bool:
    return any(o.get("kind") == "clock" for o in overlays)


def clock_region(overlays: list[dict[str, Any]], width: int) -> tuple[int, int, int, int] | None:
    """The area a clock tick redraws (union of clock boxes), x widened to byte boundaries."""
    boxes = [tuple(int(v) for v in o["box"]) for o in overlays if o.get("kind") == "clock" and len(o.get("box", ())) == 4]
    if not boxes:
        return None
    x0 = min(b[0] for b in boxes)
    y0 = min(b[1] for b in boxes)
    x1 = max(b[0] + b[2] for b in boxes)
    y1 = max(b[1] + b[3] for b in boxes)
    return (x0 // 8 * 8, y0, min(width, -(-x1 // 8) * 8), y1)
