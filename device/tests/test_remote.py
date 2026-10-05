"""Remote management (2026-10-04): commands from the app, and over-the-air updates with rollback."""

from __future__ import annotations

import hashlib
import io
import json
import subprocess
import tarfile
from pathlib import Path

import pytest

from paperframe import netd as N
from paperframe.updater import Updater, UpdateError, installed_version, unpack

CID = "0b8f5c1a-1111-4222-8333-944455556666"
CID2 = "0b8f5c1a-1111-4222-8333-944455556667"


def bundle(version: str, extra: dict[str, bytes] | None = None, broken: bool = False) -> bytes:
    files = {
        "paperframe/__init__.py": f'__version__ = "{version}"\n'.encode(),
        "paperframe/agent.py": b"# agent\n" if not broken else b"raise SystemExit(1)\n",
        "systemd/paperframe.service": b"[Service]\n",
    }
    files.update(extra or {})
    raw = io.BytesIO()
    with tarfile.open(fileobj=raw, mode="w:gz") as tar:
        for name, data in files.items():
            ti = tarfile.TarInfo(name)
            ti.size = len(data)
            tar.addfile(ti, io.BytesIO(data))
    return raw.getvalue()


class FakeSystemd:
    def __init__(self, healthy: bool = True):
        self.healthy = healthy
        self.calls: list[list[str]] = []
        self.restarts = 0

    def __call__(self, args, **kw):
        self.calls.append(list(args))
        if args[:2] == ["systemctl", "restart"]:
            self.restarts += 0 if self.healthy else 3  # an unhealthy agent crash-loops
        if args[:3] == ["systemctl", "show", "-p"]:
            return subprocess.CompletedProcess(args, 0, stdout=str(self.restarts), stderr="")
        if args[:2] == ["systemctl", "is-active"]:
            return subprocess.CompletedProcess(args, 0 if self.healthy else 3, stdout="", stderr="")
        return subprocess.CompletedProcess(args, 0, stdout="", stderr="")


@pytest.fixture
def app(tmp_path):
    a = tmp_path / "opt"
    (a / "paperframe").mkdir(parents=True)
    (a / "paperframe" / "__init__.py").write_text('__version__ = "0.2.0"\n')
    (tmp_path / "units").mkdir()
    return a


def updater(app: Path, tmp_path: Path, blob: bytes, *, sha: str | None = None, version: str = "0.3.0", path: str = "/device/paperframe-0.3.0.tar.gz", systemd: FakeSystemd | None = None):
    info = {"version": version, "url": path, "sha256": sha or hashlib.sha256(blob).hexdigest(), "size": len(blob)}
    fetched: list[str] = []

    def fetch(url, token, limit):
        fetched.append(url)
        return json.dumps(info).encode() if url.endswith("/api/device/update") else blob

    u = Updater(server_url="https://frame.example", app=app, state_dir=tmp_path / "netd", systemd_dir=tmp_path / "units", fetch=fetch, token=lambda: "tok", run=systemd or FakeSystemd(), sleep=lambda s: None, install_scripts=False)
    return u, fetched


def test_update_installs_swaps_and_confirms(app, tmp_path):
    u, fetched = updater(app, tmp_path, bundle("0.3.0"))
    ok, msg, restarting = u.install(CID)
    assert ok and restarting and installed_version(app) == "0.3.0" and installed_version(app / "paperframe.prev") is None
    assert (app / "paperframe.prev" / "__init__.py").read_text().count("0.2.0") == 1
    assert fetched == ["https://frame.example/api/device/update", "https://frame.example/device/paperframe-0.3.0.tar.gz"]  # same origin only
    assert (tmp_path / "units" / "paperframe.service").exists()
    done = u.finish_pending()
    assert done == (CID, True, "updated 0.2.0 → 0.3.0")


def test_a_crashing_update_rolls_back(app, tmp_path):
    sysd = FakeSystemd(healthy=False)
    u, _ = updater(app, tmp_path, bundle("0.3.0", broken=True), systemd=sysd)
    u.install(CID)
    cid, ok, msg = u.finish_pending()
    assert cid == CID and not ok and "went back to 0.2.0" in msg
    assert installed_version(app) == "0.2.0" and (app / "paperframe.broken").exists()


def test_tampered_download_changes_nothing(app, tmp_path):
    u, _ = updater(app, tmp_path, bundle("0.3.0"), sha="0" * 64)
    with pytest.raises(UpdateError, match="checksum"):
        u.install(CID)
    assert installed_version(app) == "0.2.0" and not (app / "paperframe.prev").exists()


def test_bundle_from_another_host_is_refused(app, tmp_path):
    u, _ = updater(app, tmp_path, bundle("0.3.0"), path="https://evil.example/x.tar.gz")
    with pytest.raises(UpdateError):
        u.install(CID)


def test_already_current_is_a_no_op(app, tmp_path):
    u, fetched = updater(app, tmp_path, bundle("0.2.0"), version="0.2.0", path="/device/paperframe-0.2.0.tar.gz")
    assert u.install(CID) == (True, "already up to date (0.2.0)", False)
    assert len(fetched) == 1  # never downloaded


@pytest.mark.parametrize("name", ["../etc/passwd", "/etc/passwd", "other/thing.py"])
def test_bundles_with_path_tricks_are_refused(tmp_path, name):
    with pytest.raises(UpdateError):
        unpack(bundle("0.3.0", {name: b"x"}), tmp_path / "out")


def test_bundle_with_a_symlink_is_refused(tmp_path):
    raw = io.BytesIO()
    with tarfile.open(fileobj=raw, mode="w:gz") as tar:
        ti = tarfile.TarInfo("paperframe/link")
        ti.type, ti.linkname = tarfile.SYMTYPE, "/etc/shadow"
        tar.addfile(ti)
    with pytest.raises(UpdateError):
        unpack(raw.getvalue(), tmp_path / "out")


def test_the_real_bundle_unpacks_and_matches_its_manifest(tmp_path):
    root = Path(__file__).resolve().parents[2]
    rel = json.loads((root / "web" / "src" / "lib" / "device" / "release.json").read_text())
    blob = (root / "web" / "public" / rel["file"].lstrip("/")).read_bytes()
    assert hashlib.sha256(blob).hexdigest() == rel["sha256"]
    unpack(blob, tmp_path / "x")
    assert installed_version(tmp_path / "x") == rel["version"]


# ---------------------------------------------------------------- netd: commands from the app
class Nm:
    def device(self):
        return ("connected", "Home")

    def visible(self, rescan=True):
        return [("Home", 70, True)]

    def known(self):
        return {"Home": "Home"}

    def start_hotspot(self, ssid, psk):
        return True

    def stations(self):
        return 0


def make_netd(tmp_path, **kw):
    reboots: list[int] = []
    d = N.NetD(
        nm=Nm(),  # type: ignore[arg-type]
        reach=lambda: 1_790_000_000.0,
        actions=False,  # observe mode: owner commands still run
        reboot=lambda: reboots.append(1),
        sleep=lambda s: None,
        status_path=tmp_path / "run" / "net.json",
        results_dir=tmp_path / "run" / "wifi-results",
        state_dir=tmp_path / "netd",
        requests_dir=tmp_path / "req",
        commands_dir=tmp_path / "cmds",
        cmd_results_dir=tmp_path / "netd" / "command-results",
        **kw,
    )
    return d, reboots


def queue(d, cid, kind):
    d.commands_dir.mkdir(exist_ok=True)
    (d.commands_dir / f"{cid}.json").write_text(json.dumps({"id": cid, "kind": kind}))


def result(d, cid):
    return json.loads((d.cmd_results_dir / f"{cid}.json").read_text())


def test_owner_reboot_runs_even_in_observe_mode_and_is_rate_limited(tmp_path):
    d, reboots = make_netd(tmp_path)
    queue(d, CID, "reboot")
    d.tick()
    assert reboots == [1] and result(d, CID) == {"id": CID, "ok": True, "result": "rebooted"}
    queue(d, CID2, "reboot")
    d.tick()
    assert reboots == [1] and result(d, CID2)["ok"] is False


def test_owner_wifi_setup_starts_the_setup_network_now(tmp_path):
    d, _ = make_netd(tmp_path)
    d.tick()
    assert d.state == "online"
    queue(d, CID, "wifi_setup")
    d.tick()
    assert d.state == "setup" and result(d, CID)["ok"] is True


def test_update_command_hands_over_to_the_updater(tmp_path, app):
    u, _ = updater(app, tmp_path, bundle("0.3.0"))
    d, _ = make_netd(tmp_path, updater=u)
    queue(d, CID, "update")
    d.tick()
    assert d.exit_requested and installed_version(app) == "0.3.0"
    assert not (d.cmd_results_dir / f"{CID}.json").exists()  # answered after the health check


def test_failed_update_is_reported_and_nothing_changes(tmp_path, app):
    u, _ = updater(app, tmp_path, bundle("0.3.0"), sha="0" * 64)
    d, _ = make_netd(tmp_path, updater=u)
    queue(d, CID, "update")
    d.tick()
    r = result(d, CID)
    assert not d.exit_requested and r["ok"] is False and "checksum" in r["result"] and installed_version(app) == "0.2.0"
    assert "checksum" in (status := json.loads(d.status_path.read_text()))["update"]


def test_unknown_commands_are_refused(tmp_path):
    d, _ = make_netd(tmp_path)
    queue(d, CID, "format_disk")
    d.tick()
    assert result(d, CID)["ok"] is False


# ---------------------------------------------------------------- agent: commands in the manifest
def claimed(server, make_agent, **kw):
    state, url = server
    agent, display = make_agent(url, **kw)
    agent.boot()
    agent.step()
    state.claimed = True
    agent.next_sync_at = 0
    agent.step()
    return state, agent, display


def test_agent_runs_its_commands_once_and_hands_root_ones_to_netd(server, make_agent, tmp_path, monkeypatch):
    state, url = server
    state.commands = [{"id": CID, "kind": "refresh"}, {"id": CID2, "kind": "reboot"}]
    _, agent, display = claimed(server, make_agent)
    agent.cmd_results_dir = tmp_path / "none"
    assert (agent.commands_dir / f"{CID2}.json").exists()  # for netd
    acked = [r for a in state.acks for r in a.get("command_results", [])]
    assert {"id": CID, "ok": True, "result": "redrawn"} in acked
    n = len(display.frames)
    agent.next_sync_at = 0
    agent.step()  # the same command id again: ignored
    assert [r["id"] for a in state.acks for r in a.get("command_results", [])].count(CID) == 1
    assert "commands" not in json.dumps(agent.state.manifest)


def test_restart_command_stops_the_agent_after_reporting(server, make_agent):
    state, url = server
    state.commands = [{"id": CID, "kind": "restart"}]
    _, agent, _ = claimed(server, make_agent)
    assert agent.running is False
    assert {"id": CID, "ok": True, "result": "restarting"} in [r for a in state.acks for r in a.get("command_results", [])]


def test_health_is_reported(server, make_agent):
    state, _, _ = claimed(server, make_agent, net_status=lambda: {"state": "online", "actions": True, "update": "updated 0.2.0 → 0.3.0"})
    h = state.acks[-1]["health"]
    assert h["netd"] == "on" and h["update"].startswith("updated")


def test_world_clock_overlays_draw_their_own_zone():
    from datetime import datetime, timezone

    from PIL import Image, ImageChops

    from paperframe.overlay import apply_overlays

    base = Image.new("1", (800, 480), 1)
    spec = {"kind": "clock", "box": [40, 40, 300, 80], "x": 40, "baseline": 100, "size": 56, "weight": 500, "ampm_size": 17, "align": "left"}
    now = datetime(2026, 10, 5, 2, 30, tzinfo=timezone.utc)
    tokyo = apply_overlays(base, [{**spec, "tz": "Asia/Tokyo"}], now)  # 11:30 AM
    same = apply_overlays(base, [spec], now.astimezone(__import__("zoneinfo").ZoneInfo("Asia/Tokyo")))
    assert ImageChops.difference(tokyo.convert("L"), same.convert("L")).getbbox() is None
    bad = apply_overlays(base, [{**spec, "tz": "Mars/Olympus"}], now)
    dashes = apply_overlays(base, [spec], now, clock_ok=False)
    assert ImageChops.difference(bad.convert("L"), dashes.convert("L")).getbbox() is None


def test_a_rollback_restores_the_unit_files_too(app, tmp_path):
    (tmp_path / "units" / "paperframe.service").write_text("[Service]\nold\n")
    sysd = FakeSystemd(healthy=False)
    u, _ = updater(app, tmp_path, bundle("0.3.0"), systemd=sysd)
    u.install(CID)
    assert (tmp_path / "units" / "paperframe.service").read_text() == "[Service]\n"
    u.finish_pending()
    assert (tmp_path / "units" / "paperframe.service").read_text() == "[Service]\nold\n"


def test_power_cut_mid_swap_is_rolled_back(app, tmp_path):
    u, _ = updater(app, tmp_path, bundle("0.3.0"))
    u.install(CID)
    import shutil
    shutil.rmtree(app / "paperframe")  # as if the second rename never happened
    cid, ok, msg = u.finish_pending()
    assert not ok and installed_version(app) == "0.2.0"


def test_unknown_unit_files_in_a_bundle_are_ignored(app, tmp_path):
    u, _ = updater(app, tmp_path, bundle("0.3.0", {"systemd/ssh.service": b"[Service]\nExecStart=/bin/evil\n"}))
    u.install(CID)
    assert not (tmp_path / "units" / "ssh.service").exists()


def test_updates_refuse_plain_http(app, tmp_path):
    u, _ = updater(app, tmp_path, bundle("0.3.0"))
    u.server_url = "http://frame.example"
    with pytest.raises(UpdateError, match="https"):
        u.install(CID)


def test_the_committed_bundle_matches_the_source():
    """A device change without rebuilding the bundle (and bumping the version) fails here."""
    import importlib.util
    import sys

    root = Path(__file__).resolve().parents[2]
    spec = importlib.util.spec_from_file_location("make_bundle", root / "device" / "tools" / "make_bundle.py")
    mb = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mb)  # type: ignore[union-attr]
    rel = json.loads((root / "web" / "src" / "lib" / "device" / "release.json").read_text())
    assert hashlib.sha256(mb.build()).hexdigest() == rel["sha256"], "device code changed: bump __version__ and run `npm run device:bundle`"
