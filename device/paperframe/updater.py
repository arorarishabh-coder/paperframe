"""Over-the-air updates, run by paperframe-netd (root) when the owner taps "Update" in the app.

1. Ask the server (https, with the frame's own token) for the current release: version, bundle path, sha256.
2. Download the bundle from the same server (never another host); check size and sha256.
3. Unpack into a staging folder ourselves: only regular files under paperframe/ and systemd/ (no
   links, no path tricks, capped total size), so it works on any Python 3.11+.
4. Write update-pending.json FIRST, then swap (old → paperframe.prev, unit files backed up). A power
   cut at any point leaves either the old code, or new code with a pending check, never nothing.
5. After restart, netd checks the agent stays up for HEALTH_SEC; if not, it swaps the old one back.
   If netd itself can't start, paperframe-rollback.service (systemd OnFailure) swaps back.
"""

from __future__ import annotations

import hashlib
import io
import json
import logging
import os
import re
import shutil
import stat
import subprocess
import tarfile
import time
import urllib.request
from dataclasses import dataclass
from pathlib import Path, PurePosixPath
from typing import Callable

log = logging.getLogger("paperframe.updater")

APP = Path("/opt/paperframe")
AGENT_STATE = Path("/var/lib/paperframe/state.json")
MAX_BUNDLE = 10_000_000
MAX_UNPACKED = 40_000_000
HEALTH_SEC = 90
VERSION_RE = re.compile(r"^\d+(\.\d+){1,3}$")
UNITS = {"paperframe.service", "paperframe-netd.service", "paperframe-rollback.service"}  # the only unit files an update may touch
SCRIPTS = {"paperframe-rollback.sh": "/usr/local/sbin/paperframe-rollback"}


class UpdateError(Exception):
    pass


def installed_version(app: Path = APP) -> str | None:
    try:
        m = re.search(r'__version__\s*=\s*"([^"]+)"', (app / "paperframe" / "__init__.py").read_text(encoding="utf-8"))
        return m.group(1) if m else None
    except OSError:
        return None


def _token(state: Path = AGENT_STATE) -> str:
    """The frame's token from the agent's state file. That file is the unprivileged agent's, so it's
    opened without following symlinks and read with a size cap."""
    try:
        fd = os.open(state, os.O_RDONLY | getattr(os, "O_NOFOLLOW", 0))
        try:
            if not stat.S_ISREG(os.fstat(fd).st_mode):
                raise UpdateError("the frame's state file isn't a regular file")
            raw = os.read(fd, 65536)
        finally:
            os.close(fd)
        tok = json.loads(raw.decode("utf-8")).get("token")
    except (OSError, ValueError):
        tok = None
    if not isinstance(tok, str) or not re.fullmatch(r"[A-Za-z0-9_\-]{20,200}", tok):
        raise UpdateError("the frame isn't registered yet")
    return tok


def _get(url: str, token: str | None, limit: int) -> bytes:
    req = urllib.request.Request(url, headers={"Authorization": f"Bearer {token}"} if token else {})
    with urllib.request.urlopen(req, timeout=60) as r:
        data = r.read(limit + 1)
    if len(data) > limit:
        raise UpdateError("download too large")
    return data


def unpack(blob: bytes, dest: Path) -> None:
    """Only regular files under paperframe/ or systemd/, written by us (no tarfile.extractall)."""
    total = 0
    with tarfile.open(fileobj=io.BytesIO(blob), mode="r:gz") as tar:
        members = tar.getmembers()
        for m in members:
            parts = PurePosixPath(m.name).parts
            if not m.isfile() or m.name.startswith("/") or ".." in parts or not parts or parts[0] not in ("paperframe", "systemd") or "\\" in m.name:
                raise UpdateError(f"unexpected entry in the bundle: {m.name[:60]}")
            total += m.size
            if total > MAX_UNPACKED:
                raise UpdateError("bundle too large when unpacked")
        for m in members:
            target = dest.joinpath(*PurePosixPath(m.name).parts)
            target.parent.mkdir(parents=True, exist_ok=True)
            src = tar.extractfile(m)
            if src is None:
                raise UpdateError(f"unreadable entry: {m.name[:60]}")
            with open(target, "wb") as f:
                shutil.copyfileobj(src, f)
            os.chmod(target, 0o644)


@dataclass
class Updater:
    server_url: str
    app: Path = APP
    state_dir: Path = Path("/var/lib/paperframe-net")
    systemd_dir: Path = Path("/etc/systemd/system")
    fetch: Callable[[str, str | None, int], bytes] = _get
    token: Callable[[], str] = _token
    run: Callable[..., subprocess.CompletedProcess] = subprocess.run
    sleep: Callable[[float], None] = time.sleep
    install_scripts: bool = True

    @property
    def pending_file(self) -> Path:
        return self.state_dir / "update-pending.json"

    def install(self, command_id: str) -> tuple[bool, str, bool]:
        """Returns (ok, message, restarting). On restarting=True the result is written after the health check."""
        if not self.server_url.startswith("https://") and not self.server_url.startswith("http://127.0.0.1"):
            raise UpdateError("updates need an https server")
        token = self.token()
        info = json.loads(self.fetch(self.server_url + "/api/device/update", token, 10_000))
        version, path, sha = str(info.get("version", "")), str(info.get("url", "")), str(info.get("sha256", ""))
        if not VERSION_RE.match(version) or not re.fullmatch(r"/device/[A-Za-z0-9._-]+\.tar\.gz", path) or not re.fullmatch(r"[0-9a-f]{64}", sha):
            raise UpdateError("the server's release info looks wrong")
        current = installed_version(self.app)
        if current == version:
            return True, f"already up to date ({version})", False
        if shutil.disk_usage(self.app).free < 3 * MAX_UNPACKED // 4:
            raise UpdateError("not enough free space on the SD card")
        blob = self.fetch(self.server_url + path, None, MAX_BUNDLE)  # same origin only: server_url + /device/…
        if hashlib.sha256(blob).hexdigest() != sha:
            raise UpdateError("download didn't match its checksum; nothing was changed")
        staging = self.app / f".staging-{version}"
        shutil.rmtree(staging, ignore_errors=True)
        try:
            staging.mkdir(parents=True)
            unpack(blob, staging)
            if installed_version(staging) != version:
                raise UpdateError("the bundle's version doesn't match")
            units = [u for u in sorted((staging / "systemd").glob("*.service")) if u.name in UNITS]
            # Pending first: whatever happens next, the next netd start checks or rolls back.
            self.state_dir.mkdir(parents=True, exist_ok=True)
            self.pending_file.write_text(json.dumps({"id": command_id, "from": current, "to": version, "at": time.time()}), encoding="utf-8")
            backup = self.state_dir / "units.prev"
            shutil.rmtree(backup, ignore_errors=True)
            backup.mkdir()
            for u in units:
                if (self.systemd_dir / u.name).exists():
                    shutil.copyfile(self.systemd_dir / u.name, backup / u.name)
            prev = self.app / "paperframe.prev"
            shutil.rmtree(prev, ignore_errors=True)
            if (self.app / "paperframe").exists():
                os.replace(self.app / "paperframe", prev)
            os.replace(staging / "paperframe", self.app / "paperframe")
            for u in units:
                shutil.copyfile(u, self.systemd_dir / u.name)
            if self.install_scripts:
                for name, dest in SCRIPTS.items():
                    src = staging / "systemd" / name
                    if src.exists():
                        shutil.copyfile(src, dest)
                        os.chmod(dest, 0o755)
        except Exception:
            if not (self.app / "paperframe").exists() and (self.app / "paperframe.prev").exists():
                os.replace(self.app / "paperframe.prev", self.app / "paperframe")  # never leave the frame with no code
            self.pending_file.unlink(missing_ok=True)
            raise
        finally:
            shutil.rmtree(staging, ignore_errors=True)
        self.run(["chown", "-R", "root:root", str(self.app / "paperframe")], check=False)
        self.run(["chmod", "-R", "u=rwX,go=rX", str(self.app / "paperframe")], check=False)
        self._ensure_packages()
        self.run(["systemctl", "daemon-reload"], check=False)
        self.run(["systemctl", "restart", "paperframe.service"], check=False)
        log.info("update %s → %s installed; restarting", current, version)
        return True, f"installing {version}", True

    def _ensure_packages(self) -> None:
        """Debian packages a newer agent needs that frames updated over the air never got from
        install.sh (0.2.5: python3-websocket for Sync now). Best effort: without it the frame
        still works and syncs once a day."""
        try:
            if self.run(["python3", "-c", "import websocket"], capture_output=True, check=False).returncode == 0:
                return
            self.run(["apt-get", "install", "-y", "-qq", "python3-websocket"], capture_output=True, check=False, timeout=600, env={**os.environ, "DEBIAN_FRONTEND": "noninteractive"})
        except Exception as e:  # never fail an update over an optional package
            log.warning("could not install python3-websocket: %s", e)

    def _restarts(self) -> int:
        r = self.run(["systemctl", "show", "-p", "NRestarts", "--value", "paperframe.service"], capture_output=True, text=True, check=False)
        try:
            return int((r.stdout or "0").strip() or 0)
        except ValueError:
            return 0

    def _active(self) -> bool:
        return self.run(["systemctl", "is-active", "--quiet", "paperframe.service"], check=False).returncode == 0

    def finish_pending(self) -> tuple[str, bool, str] | None:
        """At netd start: confirm a fresh update stays up, or roll it back. Returns (id, ok, message)."""
        try:
            p = json.loads(self.pending_file.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return None
        if not (self.app / "paperframe").exists():  # power cut mid-swap
            self.rollback()
            self.pending_file.unlink(missing_ok=True)
            return str(p.get("id")), False, f"{p.get('to')} didn't install completely; went back to {p.get('from')}"
        before = self._restarts()
        self.sleep(HEALTH_SEC)
        healthy = self._active() and self._restarts() == before
        self.pending_file.unlink(missing_ok=True)
        if healthy:
            log.info("update to %s is healthy (paperframe.prev kept for a manual rollback)", p.get("to"))
            return str(p.get("id")), True, f"updated {p.get('from')} → {p.get('to')}"
        self.rollback()
        return str(p.get("id")), False, f"{p.get('to')} didn't stay up; went back to {p.get('from')}"

    def rollback(self) -> bool:
        prev = self.app / "paperframe.prev"
        if not prev.exists():
            return False
        broken = self.app / "paperframe.broken"
        shutil.rmtree(broken, ignore_errors=True)
        if (self.app / "paperframe").exists():
            os.replace(self.app / "paperframe", broken)
        os.replace(prev, self.app / "paperframe")
        backup = self.state_dir / "units.prev"
        for u in sorted(backup.glob("*.service")) if backup.exists() else []:
            if u.name in UNITS:
                shutil.copyfile(u, self.systemd_dir / u.name)
        self.run(["systemctl", "daemon-reload"], check=False)
        self.run(["systemctl", "restart", "paperframe.service"], check=False)
        log.warning("rolled back to the previous frame software")
        return True
