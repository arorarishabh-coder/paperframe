"""The two screens the device draws itself: claim code, and "can't connect" before any page is cached."""

from __future__ import annotations

from PIL import Image, ImageDraw

from .overlay import THRESHOLD, draw_tracked, font, tracked_width


def _finish(img: Image.Image) -> Image.Image:
    return img.point(lambda v: 255 if v >= THRESHOLD else 0).convert("1")


def _center(d: ImageDraw.ImageDraw, width: int, baseline: int, text: str, size: int, weight: int = 400, tracking: float = 0) -> None:
    f = font(size, weight)
    x = (width - tracked_width(text, f, tracking)) / 2
    draw_tracked(d, x, baseline, text, f, tracking)


def claim_screen(code: str, server_url: str, width: int = 800, height: int = 480) -> Image.Image:
    img = Image.new("L", (width, height), 255)
    d = ImageDraw.Draw(img)
    host = server_url.split("://", 1)[-1].rstrip("/")
    spaced = f"{code[:3]} {code[3:]}" if len(code) == 6 else code

    _center(d, width, 88, "PAPERFRAME", 16, 500, tracking=3)
    d.line([(width // 2 - 160, 118), (width // 2 + 160, 118)], fill=0, width=1)
    _center(d, width, 172, "Connect this frame", 30)
    _center(d, width, 300, spaced, 104, 500, tracking=4)
    _center(d, width, 366, "Open the Paperframe app, choose Device,", 19)
    _center(d, width, 394, "and enter this code.", 19)
    _center(d, width, 446, host, 15)
    return _finish(img)


def message_screen(title: str, lines: list[str], width: int = 800, height: int = 480) -> Image.Image:
    img = Image.new("L", (width, height), 255)
    d = ImageDraw.Draw(img)
    _center(d, width, 88, "PAPERFRAME", 16, 500, tracking=3)
    d.line([(width // 2 - 160, 118), (width // 2 + 160, 118)], fill=0, width=1)
    _center(d, width, 220, title, 36)
    for i, line in enumerate(lines):
        _center(d, width, 280 + i * 30, line, 19)
    return _finish(img)


def wifi_setup_screen(ssid: str, password: str, error: str | None = None, width: int = 800, height: int = 480) -> Image.Image:
    """Shown while the frame runs its own Wi-Fi network for setup (no known network in reach)."""
    img = Image.new("L", (width, height), 255)
    d = ImageDraw.Draw(img)
    _center(d, width, 70, "PAPERFRAME", 16, 500, tracking=3)
    d.line([(width // 2 - 160, 96), (width // 2 + 160, 96)], fill=0, width=1)
    _center(d, width, 146, "Connect this frame to Wi-Fi", 32)
    steps = [
        ("1", "On your phone, join the Wi-Fi network"),
        ("2", "A setup page opens (or go to 10.42.0.1)."),
        ("3", "Pick your Wi-Fi and enter its password."),
    ]
    _center(d, width, 196, steps[0][1], 20)
    _center(d, width, 244, ssid, 34, 500)
    _center(d, width, 286, f"password  {password}", 26, 500, tracking=2)
    _center(d, width, 334, steps[1][1], 20)
    _center(d, width, 364, steps[2][1], 20)
    if error:
        _center(d, width, 418, error[:70], 20)
    _center(d, width, 452, "The frame keeps looking for its known networks too.", 16)
    return _finish(img)
