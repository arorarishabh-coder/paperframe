"""Panel drivers. Every driver takes a full-frame greyscale image in the panel's four shades.

Shades (4-grey mode, user choice 2026-10-04): 0x00 black, 0x80 dark grey, 0xC0 light grey, 0xFF white.
Grey can only be drawn by a full 4-grey refresh. A partial refresh is 1-bit, so it is used only
for the clock window (pure black/white) or for pages that happen to have no grey at all.
"""

from __future__ import annotations

import logging
from pathlib import Path
from typing import Protocol

import numpy as np
from PIL import Image

log = logging.getLogger(__name__)

LEVELS = np.array([0x00, 0x80, 0xC0, 0xFF], dtype=np.int16)

Region = tuple[int, int, int, int]  # x0, y0, x1, y1 (x0/x1 multiples of 8)


def to_levels(image: Image.Image) -> np.ndarray:
    """Greyscale array snapped to the four panel shades."""
    a = np.asarray(image.convert("L"), dtype=np.int16)
    return LEVELS[np.abs(a[..., None] - LEVELS).argmin(axis=-1)].astype(np.uint8)


def has_grey(levels: np.ndarray) -> bool:
    return bool(((levels != 0) & (levels != 0xFF)).any())


def buffer_4gray(levels: np.ndarray) -> list[int]:
    """Same bytes as the driver's getbuffer_4Gray (2 bits per pixel, MSB first), but vectorised:
    the vendor's pure-Python loop takes seconds per frame on a Pi 3."""
    code = np.select([levels == 0xFF, levels == 0xC0, levels == 0x80], [3, 2, 1], 0).astype(np.uint8)
    q = code.reshape(-1, 4)
    return ((q[:, 0] << 6) | (q[:, 1] << 4) | (q[:, 2] << 2) | q[:, 3]).tolist()


def planes_4gray(levels: np.ndarray) -> tuple[bytes, bytes]:
    """The two RAM planes the vendor display_4Gray sends (0x10, 0x13), 1 bit per pixel, MSB first.

    Same bits as its nested per-pixel loops: 0x10 is set for black and light grey, 0x13 for
    black and dark grey. Built with numpy and sent in one SPI burst per plane instead of
    96,000 single-byte writes.
    """
    p10 = (levels == 0x00) | (levels == 0xC0)
    p13 = (levels == 0x00) | (levels == 0x80)
    return np.packbits(p10, axis=1).tobytes(), np.packbits(p13, axis=1).tobytes()


def align_region(box: Region, width: int) -> Region:
    """Widen a region so its x edges sit on byte boundaries (the partial window is byte-addressed)."""
    x0, y0, x1, y1 = box
    return (max(0, x0 // 8 * 8), y0, min(width, -(-x1 // 8) * 8), y1)


class Display(Protocol):
    width: int
    height: int
    supports_partial: bool

    def show(self, image: Image.Image, partial: bool, region: Region | None = None) -> bool:
        """Draw; returns True if it was a full refresh."""
        ...

    def close(self) -> None: ...


def _effective_partial(partial: bool, region: Region | None, grey: bool, supports: bool) -> bool:
    # Grey needs a full 4-grey refresh, except inside a clock window (1-bit by construction).
    return bool(supports and partial and (region is not None or not grey))


class MockDisplay:
    """Writes each refresh to disk (frame.png = what's on the glass). Used for development and tests."""

    supports_partial = True

    def __init__(self, out_dir: Path, width: int, height: int, keep_history: bool = False):
        self.out = out_dir
        self.width = width
        self.height = height
        self.keep_history = keep_history
        self.frames: list[tuple[Image.Image, bool]] = []  # (image, partial)
        self.regions: list[Region | None] = []
        self.out.mkdir(parents=True, exist_ok=True)

    def show(self, image: Image.Image, partial: bool, region: Region | None = None) -> bool:
        levels = to_levels(image)
        partial = _effective_partial(partial, region, has_grey(levels), self.supports_partial)
        img = Image.fromarray(levels, "L")
        self.frames.append((img.copy(), partial))
        self.regions.append(region if partial else None)
        img.save(self.out / "frame.png")
        if self.keep_history:
            img.save(self.out / f"frame-{len(self.frames):04d}-{'partial' if partial else 'full'}.png")
        log.info("mock display: %s refresh #%d", "partial" if partial else "full", len(self.frames))
        return not partial

    def close(self) -> None:
        pass


class WaveshareDisplay:
    """Waveshare 7.5" V2 (800×480) via the vendor `waveshare_epd` package.

    1-bit pages (the live mode) use exactly the original paths: quiet full-frame partial refreshes
    for page changes and clock ticks, and the vendor's full refresh when the policy asks for one.
    Pages with grey (4-grey mode, currently off on the server) use the grey paths below.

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
        if not hasattr(self.epd, "init_4Gray"):
            raise SystemExit("waveshare driver has no 4-grey mode; pin a newer WAVESHARE_REF")

    def show(self, image: Image.Image, partial: bool, region: Region | None = None) -> bool:
        if image.size != (self.epd.width, self.epd.height):
            raise ValueError(f"image {image.size} does not match panel {self.epd.width}x{self.epd.height}")
        levels = to_levels(image)
        grey = has_grey(levels)
        partial = _effective_partial(partial, region, grey, self.supports_partial)
        try:
            if not grey:
                img = Image.fromarray(levels, "L").convert("1")
                if partial:
                    self.epd.init_part()
                    self.epd.display_Partial(self.epd.getbuffer(img), 0, 0, self.epd.width, self.epd.height)
                else:
                    self.epd.init()
                    self.epd.display(self.epd.getbuffer(img))
            elif partial and region is not None:
                # Clock tick: refresh only its window, without a flash. The grey page around it is untouched.
                self.epd.init_part()
                self._display_window(levels, align_region(region, self.epd.width))
            elif partial:
                self.epd.init_part()
                img = Image.fromarray(levels, "L").convert("1")
                self.epd.display_Partial(self.epd.getbuffer(img), 0, 0, self.epd.width, self.epd.height)
            else:
                self.epd.init_4Gray()
                self._display_4gray(levels)
        finally:
            self.epd.sleep()
        return not partial

    def _display_4gray(self, levels: np.ndarray) -> None:
        """Vendor display_4Gray, with the planes built by numpy and sent in two bursts."""
        from waveshare_epd import epdconfig

        p10, p13 = planes_4gray(levels)
        self.epd.send_command(0x10)
        self.epd.send_data2(p10)
        self.epd.send_command(0x13)
        self.epd.send_data2(p13)
        self.epd.send_command(0x12)
        epdconfig.delay_ms(100)
        self.epd.ReadBusy()

    def _display_window(self, levels: np.ndarray, region: Region) -> None:
        """Partial refresh of one byte-aligned window, like the vendor's C driver (EPD_7IN5_V2_Display_Part).

        Same command sequence as the vendor Python display_Partial, but that pads its buffer to a full
        frame (48,000 bytes) whatever the window, which could overrun a small window; this sends
        exactly width/8 × height bytes, as the C driver does.
        """
        from waveshare_epd import epdconfig

        x0, y0, x1, y1 = region
        e = self.epd
        e.send_command(0x50)
        e.send_data(0xA9)
        e.send_data(0x07)
        e.send_command(0x91)  # enter partial mode
        e.send_command(0x90)  # window: x0, x1-1, y0, y1-1 (inclusive ends), then "scan inside window only"
        for v in (x0 // 256, x0 % 256, (x1 - 1) // 256, (x1 - 1) % 256, y0 // 256, y0 % 256, (y1 - 1) // 256, (y1 - 1) % 256):
            e.send_data(v)
        e.send_data(0x01)
        e.send_command(0x13)
        e.send_data2(self._window_bits(levels, region))
        e.send_command(0x12)
        epdconfig.delay_ms(100)
        e.ReadBusy()

    @staticmethod
    def _window_bits(levels: np.ndarray, region: Region) -> bytes:
        """1 bit per pixel, 1 = white: the bytes the vendor's display_Partial ends up sending (~getbuffer)."""
        x0, y0, x1, y1 = region
        return np.packbits(levels[y0:y1, x0:x1] >= 0x80, axis=1).tobytes()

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
