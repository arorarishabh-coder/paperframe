"""paperframe-netd decisions, against a fake NetworkManager (no root, no radio needed)."""

from __future__ import annotations

import json
import subprocess
from pathlib import Path

import pytest

from paperframe import netd as N

RID = "6f1c2b9e-3a4d-4e5f-8a7b-1c2d3e4f5a6b"


class FakeNm:
    def __init__(self):
        self.dev: tuple[str, str] | None = ("connected", "Home")
        self.in_range = {"Home": 70, "Neighbour": 40}
        self.saved = {"Home": "Home"}
        self.passwords = {"Home": "homepass1", "Lake House": "lakepass1"}
        self.calls: list[str] = []
        self.hotspot = False
        self.phones = 0
        self.refuse: set[str] = set()  # networks whose handshake keeps failing

    def device(self):
        return ("connected", "paperframe-setup") if self.hotspot else self.dev

    def visible(self, rescan=True):
        cur = self.dev[1] if self.dev and self.dev[0] == "connected" else None
        return sorted(((s, v, s == cur) for s, v in self.in_range.items()), key=lambda x: -x[1])

    def known(self):
        return dict(self.saved)

    def powersave_off(self, names):
        self.calls.append("powersave")

    def radio_cycle(self):
        self.calls.append("radio_cycle")

    def stations(self):
        return self.phones

    def up(self, name):
        self.calls.append(f"up:{name}")
        if name in self.saved.values() and name in self.in_range and name not in self.refuse:
            self.dev = ("connected", name)
            self.hotspot = False
            return True
        return False

    def connect(self, ssid, psk, hidden=False):
        self.calls.append(f"connect:{ssid}")
        if ssid in self.in_range and self.passwords.get(ssid) == psk:
            self.saved[ssid] = ssid
            self.dev = ("connected", ssid)
            return True, ""
        return False, f'Couldn\'t join "{ssid}". Check the password and try again.'

    def ok(self, *args, timeout=30):
        self.calls.append(" ".join(args))
        return True

    def add_profile(self, ssid, psk):
        self.saved[ssid] = f"pf-{ssid}"
        self.calls.append(f"add:{ssid}")
        return True, ""

    def start_hotspot(self, ssid, psk):
        self.hotspot = True
        self.calls.append(f"hotspot:{ssid}")
        return True

    def stop_hotspot(self):
        self.hotspot = False


class Clock:
    def __init__(self):
        self.t = 0.0

    def __call__(self):
        return self.t


@pytest.fixture
def env(tmp_path):
    nm, clock = FakeNm(), Clock()
    server = {"up": True}
    clocks: list[float] = []
    d = N.NetD(
        nm=nm,  # type: ignore[arg-type]
        reach=lambda: 1_790_000_000.0 if server["up"] else None,
        actions=True,
        sleep=lambda s: None,
        results_dir=tmp_path / "run" / "wifi-results",
        ntp_synced=lambda: False,
        set_clock=clocks.append,
        mono=clock,
        status_path=tmp_path / "run" / "net.json",
        state_dir=tmp_path / "netd",
        requests_dir=tmp_path / "req",
        hw_suffix="6cb1",
    )
    return d, nm, clock, server, clocks


def status(d):
    return json.loads(d.status_path.read_text())


def run_for(d, clock, seconds, step=15):
    for _ in range(int(seconds // step)):
        clock.t += step
        d.tick()


def test_online_reports_network_and_fixes_the_clock(env):
    d, nm, clock, _, clocks = env
    d.tick()
    s = status(d)
    assert s["state"] == "online" and s["ssid"] == "Home" and s["signal"] == 70 and "setup_password" not in s
    assert clocks == [1_790_000_000.0]  # NTP not synced and the Pi's clock is off: set from the server


def test_router_without_internet_never_starts_setup(env):
    d, nm, clock, server, _ = env
    server["up"] = False
    run_for(d, clock, 3600)
    assert status(d)["state"] == "no_internet" and not nm.hotspot and "radio_cycle" not in nm.calls


def test_wifi_drop_restarts_radio_then_opens_setup_when_moved(env):
    d, nm, clock, _, _ = env
    d.tick()
    nm.dev = ("disconnected", "--")
    del nm.in_range["Home"]  # moved house: the old network is gone
    run_for(d, clock, 120)  # 90 s down (first tick only notices it)
    assert nm.calls.count("radio_cycle") == 1 and not nm.hotspot
    run_for(d, clock, 600)
    assert not nm.hotspot  # 12 minutes: still waiting (a router can take this long)
    run_for(d, clock, 300)
    s = status(d)
    assert s["state"] == "setup" and s["setup_ssid"] == "Paperframe-6CB1" and len(s["setup_password"]) == 8
    assert set(s["setup_password"]) <= set(N.PSK_ALPHABET)
    assert s["setup_password"] == d.setup_password  # stable: what's on the glass keeps working


def test_router_power_cut_never_shows_setup(env):
    # The router is off for 10 minutes (its network is gone too), then comes back.
    d, nm, clock, _, _ = env
    d.tick()
    nm.dev = ("disconnected", "--")
    home = nm.in_range.pop("Home")
    run_for(d, clock, 600)
    assert not nm.hotspot and d.state == "offline"
    nm.in_range["Home"] = home
    nm.dev = ("connected", "Home")
    run_for(d, clock, 30)
    assert d.state == "online"


def test_one_failed_handshake_never_strands_the_frame(env):
    # 2026-10-05: one bad handshake and NetworkManager stopped trying the home network for good.
    # netd now asks it to join again itself, every minute at first, then every three minutes.
    d, nm, clock, _, _ = env
    d.tick()
    nm.dev = ("disconnected", "--")
    nm.refuse.add("Home")
    run_for(d, clock, 600)
    tries = nm.calls.count("up:Home")
    assert 8 <= tries <= 11 and d.state == "offline" and not nm.hotspot
    run_for(d, clock, 900)
    assert 4 <= nm.calls.count("up:Home") - tries <= 6
    nm.refuse.clear()  # the router behaves again
    run_for(d, clock, 180)
    assert d.state == "online" and status(d)["ssid"] == "Home"


def test_rejoin_is_observe_only_until_actions_are_on(env):
    d, nm, clock, _, _ = env
    d.actions = False
    d.tick()
    nm.dev = ("disconnected", "--")
    run_for(d, clock, 300)
    assert "up:Home" not in nm.calls and status(d)["would"]


def test_setup_hotspot_is_plain_wpa2_without_pmf():
    seen: list[list[str]] = []

    def run(args, **kw):
        seen.append(args)
        return subprocess.CompletedProcess(args, 0, stdout="", stderr="")

    assert N.Nmcli(run).start_hotspot("Paperframe-6CB1", "abcd2345")
    add = next(a for a in seen if "add" in a)
    val = lambda k: add[add.index(k) + 1]  # noqa: E731
    assert val("802-11-wireless.mode") == "ap" and val("wifi-sec.key-mgmt") == "wpa-psk"
    assert val("wifi-sec.pmf") == "disable" and val("ipv4.method") == "shared"
    assert val("connection.autoconnect") == "no" and val("802-11-wireless.band") == "bg"
    assert seen[-1][-2:] == ["up", "paperframe-setup"]


def test_a_hotspot_that_fails_to_come_up_is_taken_down():
    seen: list[list[str]] = []

    def run(args, **kw):
        seen.append(args)
        if "up" in args:
            raise subprocess.TimeoutExpired(args, 45)  # nmcli hung
        return subprocess.CompletedProcess(args, 0, stdout="", stderr="")

    assert not N.Nmcli(run).start_hotspot("Paperframe-6CB1", "abcd2345")
    assert seen[-1][-3:] == ["connection", "down", "paperframe-setup"]


def test_rejoin_waits_while_networkmanager_is_still_connecting(env):
    d, nm, clock, _, _ = env
    d.tick()
    nm.dev = ("connecting (configuring)", "Home")
    run_for(d, clock, 300)
    assert "up:Home" not in nm.calls
    nm.dev = ("connected", "Home")  # NM got there by itself
    run_for(d, clock, 15)
    nm.dev = ("disconnected", "--")  # a fresh, short drop
    run_for(d, clock, 30)
    assert "up:Home" not in nm.calls  # a short drop: NM gets the first 45 s


def test_rejoin_tries_only_the_strongest_saved_network_per_try(env):
    d, nm, clock, _, _ = env
    nm.saved["Neighbour"] = "Neighbour"
    nm.refuse.update({"Home", "Neighbour"})
    d.tick()
    nm.dev = ("disconnected", "--")
    run_for(d, clock, 120)
    assert "up:Home" in nm.calls and "up:Neighbour" not in nm.calls


def test_a_frame_that_knows_no_network_offers_setup_within_two_minutes(env):
    d, nm, clock, _, _ = env
    nm.saved = {}
    nm.dev = ("disconnected", "--")
    run_for(d, clock, 120)
    assert d.state == "setup"


def test_observe_mode_changes_nothing(env):
    d, nm, clock, _, clocks = env
    d.actions = False
    clocks.clear()
    d.tick()
    nm.dev = ("disconnected", "--")
    nm.in_range = {}
    run_for(d, clock, 3600)
    assert not nm.hotspot and "radio_cycle" not in nm.calls and clocks == []
    s = status(d)
    assert s["actions"] is False and s["would"] == "start the Wi-Fi setup network"


def test_setup_page_wrong_then_right_password(env):
    d, nm, clock, _, _ = env
    nm.dev = ("disconnected", "--")
    nm.in_range = {"Lake House": 80}
    run_for(d, clock, 960)
    assert d.state == "setup"
    assert d.submit("Lake House", "wrongpass1") is None
    clock.t += 3
    d.tick()
    assert d.state == "setup" and "Check the password" in (status(d)["error"] or "")
    assert d.submit("Lake House", "short") == "Wi-Fi passwords are 8 to 63 characters."
    d.submit("Lake House", "lakepass1")
    clock.t += 3
    d.tick()
    assert status(d)["state"] in ("online",) and nm.dev == ("connected", "Lake House") and not nm.hotspot


def test_known_network_coming_back_ends_setup_by_itself(env):
    d, nm, clock, _, _ = env
    nm.dev = ("disconnected", "--")
    saved_range = dict(nm.in_range)
    nm.in_range = {}
    run_for(d, clock, 960)
    assert d.state == "setup"
    nm.phones = 1  # someone is on the setup page: never pulled away from it
    run_for(d, clock, N.RETRY_KNOWN_SEC + 15, step=3)
    assert d.state == "setup"
    nm.phones = 0
    nm.in_range = saved_range  # the router is back
    run_for(d, clock, N.RETRY_KNOWN_SEC + 15, step=3)
    assert d.state == "online" and nm.dev == ("connected", "Home")


def test_networks_from_the_app_are_saved_and_the_password_file_removed(env):
    d, nm, clock, _, _ = env
    d.requests_dir.mkdir()
    (d.requests_dir / f"{RID}.json").write_text(json.dumps({"id": RID, "ssid": "Lake House", "psk": "lakepass1"}))
    d.tick()
    assert "add:Lake House" in nm.calls and nm.dev == ("connected", "Home")  # saved, not switched to
    assert not (d.requests_dir / f"{RID}.json").exists()
    assert json.loads((d.results_dir / f"{RID}.json").read_text()) == {"id": RID, "ok": True, "error": None}
    assert not list(d.requests_dir.glob("*.result.json"))  # netd never writes into the agent's folder
    assert "Lake House" in status(d)["known"]


def test_missing_wifi_device_reboots_at_most_every_six_hours(env):
    d, nm, clock, _, _ = env
    reboots: list[int] = []
    d.reboot = lambda: reboots.append(1)
    nm.dev = None
    run_for(d, clock, 400)
    run_for(d, clock, 400)
    assert len(reboots) == 1


def test_terse_split_handles_escaped_colons():
    assert N.split_terse(r"*:Cafe\:Guest:57") == ["*", "Cafe:Guest", "57"]
    assert N.split_terse(r" :Back\\slash:30") == [" ", "Back\\slash", "30"]


def test_nmcli_wrapper_parses_real_output():
    out = {
        ("device",): "wlan0:wifi:connected:Home\nlo:loopback:unmanaged:\n",
        ("wifi",): "*:Home:72\n :Home:40\n :Cafe\\:Guest:55\n :::\n",
    }

    def run(args, **kw):
        key = ("wifi",) if "wifi" in args and "list" in args else ("device",)
        return subprocess.CompletedProcess(args, 0, stdout=out[key], stderr="")

    nm = N.Nmcli(run)
    assert nm.device() == ("connected", "Home")
    assert nm.visible() == [("Home", 72, True), ("Cafe:Guest", 55, False)]


def test_portal_refuses_everyone_outside_setup_mode(env):
    import threading
    import urllib.error
    import urllib.request
    from http.server import ThreadingHTTPServer

    d, *_ = env
    srv = ThreadingHTTPServer(("127.0.0.1", 0), N.make_portal(d))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    try:
        with pytest.raises(urllib.error.HTTPError) as e:
            urllib.request.urlopen(f"http://127.0.0.1:{srv.server_port}/", timeout=5)
        assert e.value.code == 404
        d.state = "setup"  # even in setup mode: a client not on 10.42.0.x is refused
        with pytest.raises(urllib.error.HTTPError):
            urllib.request.urlopen(f"http://127.0.0.1:{srv.server_port}/", timeout=5)
    finally:
        srv.shutdown()


@pytest.mark.skipif(not hasattr(__import__("os"), "symlink") or __import__("os").name == "nt", reason="symlinks need POSIX")
def test_symlinks_in_the_agents_folder_are_never_followed(env, tmp_path):
    import os

    d, nm, clock, _, _ = env
    victim = tmp_path / "victim.json"
    victim.write_text("keep me")
    d.requests_dir.mkdir()
    os.symlink(victim, d.requests_dir / f"{RID}.json")  # a compromised agent points at a root file
    d.tick()
    assert victim.read_text() == "keep me" and "add:" not in " ".join(nm.calls)
    # and a requests folder that is itself a symlink is ignored entirely
    d.requests_dir.rmdir() if d.requests_dir.exists() and not any(d.requests_dir.iterdir()) else None
    other = tmp_path / "elsewhere"
    other.mkdir()
    (other / f"{RID}.json").write_text("{}")
    link = tmp_path / "linked-req"
    os.symlink(other, link)
    d.requests_dir = link
    d.tick()
    assert (other / f"{RID}.json").exists()


def test_server_checked_once_a_day_when_online(env):
    d, nm, clock, _, _ = env
    calls = []
    d.reach = lambda: calls.append(1) or 1_790_000_000.0
    run_for(d, clock, 6 * 3600)
    assert len(calls) == 1  # 0.2.4: once a day while it answers, not every 2 minutes
