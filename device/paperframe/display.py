"""Panel drivers. Every driver takes a full-frame 1-bit image; partial vs full is the caller's call."""

from __future__ import annotations

import logging
from pathlib import Path
from typing import Protocol

from PIL import Image

log = logging.getLogger(__name__)


class Display(Protocol):
    width: int
    height: int
    supports_partial: bool

    def show(self, image: Image.Image, partial: bool) -> None: ...
    def close(self) -> None: ...


class MockDisplay:
    """Writes each refresh to disk (frame.png = what's on the glass). Used for development and tests."""

    supports_partial = True

    def __init__(self, out_dir: Path, width: int, height: int, keep_history: bool = False):
        self.out = out_dir
        self.width = width
        self.height = height
        self.keep_history = keep_history
        self.frames: list[tuple[Image.Image, bool]] = []  # (image, partial)
        self.out.mkdir(parents=True, exist_ok=True)

    def show(self, image: Image.Image, partial: bool) -> None:
        img = image.convert("1")
        self.frames.append((img.copy(), partial))
        img.save(self.out / "frame.png")
        if self.keep_history:
            img.save(self.out / f"frame-{len(self.frames):04d}-{'partial' if partial else 'full'}.png")
        log.info("mock display: %s refresh #%d", "partial" if partial else "full", len(self.frames))

    def close(self) -> None:
        pass


class WaveshareDisplay:
    """Waveshare 7.5" V2 (800×480 B/W) via the vendor `waveshare_epd` package.

    The panel is put to sleep after every refresh: this is the vendor's advice to avoid
    damage from sustained high voltage, and it keeps idle power near zero. The image stays
    on the glass while it sleeps, and after a power cut.
    """

    def __init__(self, width: int = 800, height: int = 480):
        from waveshare_epd import epd7in5_V2  # imported lazily: only exists on the Pi

        self.epd = epd7in5_V2.EPD()
        self.width = width
        self.height = height
        # Older driver releases lack partial refresh; fall back to full refreshes.
        self.supports_partial = hasattr(self.epd, "init_part") and hasattr(self.epd, "display_Partial")
        if not self.supports_partial:
            log.warning("waveshare driver has no partial refresh; every update will be a full refresh")

    def show(self, image: Image.Image, partial: bool) -> None:
        img = image.convert("1")
        if img.size != (self.epd.width, self.epd.height):
            raise ValueError(f"image {img.size} does not match panel {self.epd.width}x{self.epd.height}")
        try:
            if partial and self.supports_partial:
                self.epd.init_part()
                # Full-frame partial update: no flash, fast; the driver diffs against the old frame.
                self.epd.display_Partial(self.epd.getbuffer(img), 0, 0, self.epd.width, self.epd.height)
            else:
                self.epd.init()
                self.epd.display(self.epd.getbuffer(img))
        finally:
            self.epd.sleep()

    def clear(self) -> None:
        self.epd.init()
        self.epd.Clear()
        self.epd.sleep()

    def close(self) -> None:
        try:
            from waveshare_epd import epdconfig

            epdconfig.module_exit(cleanup=True)
        except Exception:  # best effort on shutdown
            pass


def open_display(kind: str, width: int, height: int, mock_out: Path) -> Display:
    if kind == "mock":
        return MockDisplay(mock_out, width, height, keep_history=True)
    if kind == "waveshare_7in5_v2":
        return WaveshareDisplay(width, height)
    raise SystemExit(f"unknown display {kind!r} (use waveshare_7in5_v2 or mock)")
