"""Persistent device state (credentials, last manifest, position), written atomically."""

from __future__ import annotations

import json
import os
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Any


@dataclass
class DeviceState:
    device_id: str | None = None
    token: str | None = None
    claim_code: str | None = None
    manifest: dict[str, Any] | None = None
    manifest_etag: str | None = None
    page_type: str | None = None
    item_id: str | None = None
    extra: dict[str, Any] = field(default_factory=dict)


class StateStore:
    def __init__(self, state_dir: Path):
        self.dir = state_dir
        self.path = state_dir / "state.json"
        self.dir.mkdir(parents=True, exist_ok=True)

    def load(self) -> DeviceState:
        try:
            raw = json.loads(self.path.read_text(encoding="utf-8"))
        except FileNotFoundError:
            return DeviceState()
        except (OSError, ValueError):
            # Corrupt state: start fresh rather than crash-loop. Re-registering is harmless.
            return DeviceState()
        known = {k: raw[k] for k in DeviceState.__dataclass_fields__ if k in raw}
        return DeviceState(**known)

    def save(self, state: DeviceState) -> None:
        tmp = self.path.with_suffix(".tmp")
        tmp.write_text(json.dumps(asdict(state), indent=2), encoding="utf-8")
        os.replace(tmp, self.path)  # atomic on POSIX, so a power cut never leaves half a file
        try:
            os.chmod(self.path, 0o600)  # holds the device token
        except OSError:
            pass
