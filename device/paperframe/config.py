"""Local agent settings: /etc/paperframe/agent.toml, overridable by PAPERFRAME_* env vars.

Everything about *what* to show comes from the server; this file only says how to reach
it and what hardware is attached.
"""

from __future__ import annotations

import os
import tomllib
from dataclasses import dataclass, field
from pathlib import Path
from urllib.parse import urlsplit

DEFAULT_PATH = Path("/etc/paperframe/agent.toml")

# Free GPIOs on a Pi with the Waveshare HAT attached (the HAT uses 8, 10, 11, 17, 18, 24, 25).
DEFAULT_BUTTONS = {"up": 5, "down": 6, "left": 13, "right": 19}
LOCAL_HOSTS = {"localhost", "127.0.0.1", "::1"}


@dataclass
class AgentConfig:
    server_url: str
    state_dir: Path = Path("/var/lib/paperframe")
    display: str = "waveshare_7in5_v2"  # or "mock"
    mock_out: Path = Path("frames")
    width: int = 800
    height: int = 480
    panel: str = "ws75v2"
    buttons: dict[str, int] | None = field(default_factory=lambda: dict(DEFAULT_BUTTONS))
    keyboard: bool = False  # mock-mode navigation from stdin (w/a/s/d)
    log_level: str = "INFO"


def load(path: Path | None = None) -> AgentConfig:
    path = path or Path(os.environ.get("PAPERFRAME_CONFIG", DEFAULT_PATH))
    raw: dict = {}
    if path.exists():
        raw = tomllib.loads(path.read_text(encoding="utf-8"))

    env = {
        "server_url": os.environ.get("PAPERFRAME_SERVER"),
        "state_dir": os.environ.get("PAPERFRAME_STATE_DIR"),
        "display": os.environ.get("PAPERFRAME_DISPLAY"),
        "mock_out": os.environ.get("PAPERFRAME_MOCK_OUT"),
        "log_level": os.environ.get("PAPERFRAME_LOG_LEVEL"),
    }
    raw.update({k: v for k, v in env.items() if v})

    if not raw.get("server_url"):
        raise SystemExit(f"server_url is not set (add it to {path} or set PAPERFRAME_SERVER)")

    server_url = str(raw["server_url"]).rstrip("/")
    parts = urlsplit(server_url)
    if parts.scheme != "https" and parts.hostname not in LOCAL_HOSTS and not raw.get("allow_insecure"):
        raise SystemExit(
            f"server_url {server_url!r} is not https: the device token would travel in cleartext. "
            "Use https, or set allow_insecure = true for a trusted LAN test server."
        )

    buttons = raw.get("buttons", DEFAULT_BUTTONS)
    if buttons in (False, {}):
        buttons = None

    return AgentConfig(
        server_url=server_url,
        state_dir=Path(raw.get("state_dir", "/var/lib/paperframe")),
        display=raw.get("display", "waveshare_7in5_v2"),
        mock_out=Path(raw.get("mock_out", "frames")),
        width=int(raw.get("width", 800)),
        height=int(raw.get("height", 480)),
        panel=raw.get("panel", "ws75v2"),
        buttons=buttons,
        keyboard=bool(raw.get("keyboard", False)),
        log_level=str(raw.get("log_level", "INFO")).upper(),
    )
