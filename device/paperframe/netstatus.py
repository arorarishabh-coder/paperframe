"""The hand-off between the agent (unprivileged) and paperframe-netd (root, owns Wi-Fi).

netd writes its state to STATUS (world-readable, no secrets except the setup hotspot's password,
which is shown on the glass anyway). The agent drops Wi-Fi networks sent from the app into
REQUESTS_DIR (inside its own state dir); netd adds them to NetworkManager, deletes the request
(it holds a password), and leaves a small result file the agent reports back to the server.
"""

from __future__ import annotations

import json
import logging
import os
import re
from pathlib import Path
from typing import Any

log = logging.getLogger(__name__)

RUN_DIR = Path(os.environ.get("PAPERFRAME_NET_RUN", "/run/paperframe"))  # netd's (root) runtime dir; tests point it elsewhere
STATUS = RUN_DIR / "net.json"
RESULTS_DIR = RUN_DIR / "wifi-results"  # root-owned; the agent only reads
NETD_STATE = Path(os.environ.get("PAPERFRAME_NETD_STATE", "/var/lib/paperframe-net"))
CMD_RESULTS_DIR = NETD_STATE / "command-results"  # root-owned and persistent (a reboot's result survives it)
ROOT_COMMANDS = {"reboot", "wifi_setup", "update"}  # done by netd (root); the agent does the rest
REQUEST_ID = re.compile(r"^[0-9a-f-]{36}$")


def read_status(path: Path = STATUS) -> dict[str, Any]:
    """netd's latest state, or {} if netd isn't running (then the agent behaves as before)."""
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except (OSError, ValueError):
        return {}


def valid_ssid(ssid: Any) -> bool:
    return isinstance(ssid, str) and 1 <= len(ssid.encode("utf-8")) <= 32 and "\x00" not in ssid


def valid_psk(psk: Any) -> bool:
    """WPA2/3 personal: 8–63 printable characters, or 64 hex digits; "" means an open network."""
    if not isinstance(psk, str):
        return False
    if psk == "":
        return True
    if len(psk) == 64:
        return bool(re.fullmatch(r"[0-9a-fA-F]{64}", psk))
    return 8 <= len(psk) <= 63 and psk.isprintable()


def write_request(requests_dir: Path, req: dict[str, Any]) -> bool:
    """Queue one network from the app for netd. Returns False for anything malformed."""
    rid, ssid, psk = str(req.get("id", "")), req.get("ssid"), req.get("psk", "")
    if not REQUEST_ID.match(rid) or not valid_ssid(ssid) or not valid_psk(psk):
        log.warning("ignoring a malformed Wi-Fi request")
        return False
    requests_dir.mkdir(parents=True, exist_ok=True)
    target = requests_dir / f"{rid}.json"
    if target.exists():
        return True
    tmp = requests_dir / f".{rid}.tmp"
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)  # the password: owner-only
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        json.dump({"id": rid, "ssid": ssid, "psk": psk}, f)
    os.replace(tmp, target)
    return True


def write_command(commands_dir: Path, cmd: dict[str, Any]) -> bool:
    """Queue a root command (reboot, wifi_setup, update) for netd. Only the id and kind travel."""
    cid, kind = str(cmd.get("id", "")), cmd.get("kind")
    if not REQUEST_ID.match(cid) or kind not in ROOT_COMMANDS:
        return False
    commands_dir.mkdir(parents=True, exist_ok=True)
    target = commands_dir / f"{cid}.json"
    if not target.exists():
        tmp = commands_dir / f".{cid}.tmp"
        tmp.write_text(json.dumps({"id": cid, "kind": kind}), encoding="utf-8")
        os.replace(tmp, target)
    return True


def read_command_results(results_dir: Path = CMD_RESULTS_DIR) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    for p in sorted(results_dir.glob("*.json")) if results_dir.exists() else []:
        try:
            r = json.loads(p.read_text(encoding="utf-8"))
            if REQUEST_ID.match(str(r.get("id", ""))):
                out.append({"id": r["id"], "ok": bool(r.get("ok")), "result": str(r.get("result") or "")[:300] or None})
        except (OSError, ValueError):
            pass
    return out


def read_results(results_dir: Path = RESULTS_DIR) -> list[dict[str, Any]]:
    """Results netd left for the server (id, ok, error). netd removes them after an hour."""
    out: list[dict[str, Any]] = []
    for p in sorted(results_dir.glob("*.json")) if results_dir.exists() else []:
        try:
            r = json.loads(p.read_text(encoding="utf-8"))
            if REQUEST_ID.match(str(r.get("id", ""))):
                out.append({"id": r["id"], "ok": bool(r.get("ok")), "error": str(r.get("error") or "")[:200] or None})
        except (OSError, ValueError):
            pass
    return out
