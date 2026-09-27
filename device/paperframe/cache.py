"""On-disk cache of page bitmaps keyed by etag, so the frame keeps working offline and across reboots."""

from __future__ import annotations

import io
import os
import re
from pathlib import Path

from PIL import Image

_SAFE = re.compile(r"^[A-Za-z0-9_-]{1,128}$")


class InvalidImage(ValueError):
    pass


class ImageCache:
    def __init__(self, directory: Path, width: int, height: int):
        self.dir = directory
        self.width = width
        self.height = height
        self.dir.mkdir(parents=True, exist_ok=True)

    def _path(self, etag: str) -> Path:
        if not _SAFE.match(etag):
            raise InvalidImage(f"unsafe etag {etag!r}")
        return self.dir / f"{etag}.png"

    def has(self, etag: str) -> bool:
        try:
            return self._path(etag).exists()
        except InvalidImage:
            return False

    def put(self, etag: str, data: bytes) -> None:
        """Validate before storing: a truncated download must never reach the glass."""
        try:
            with Image.open(io.BytesIO(data)) as img:
                img.load()
                size = img.size
        except Exception as e:  # PIL raises a zoo of exception types for bad data
            raise InvalidImage(f"{etag}: not a readable image ({e})") from e
        if size != (self.width, self.height):
            raise InvalidImage(f"{etag}: {size[0]}x{size[1]}, panel is {self.width}x{self.height}")
        path = self._path(etag)
        tmp = path.with_suffix(".tmp")
        tmp.write_bytes(data)
        os.replace(tmp, path)

    def get(self, etag: str) -> Image.Image:
        with Image.open(self._path(etag)) as img:
            # Pages arrive as strict 0/255 PNGs; the midpoint cut just normalises the mode to 1-bit.
            return img.convert("L").point(lambda v: 255 if v >= 128 else 0).convert("1")

    def prune(self, keep: set[str]) -> int:
        removed = 0
        for p in self.dir.glob("*.png"):
            if p.stem not in keep:
                p.unlink(missing_ok=True)
                removed += 1
        return removed
