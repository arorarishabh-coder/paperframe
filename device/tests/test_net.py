"""Frame reliability (2026-10-04): trusted time, the offline badge, Wi-Fi setup mode, networks from the app."""

from __future__ import annotations

import json
import os
import time
from datetime import timezone

from paperframe.netstatus import read_results, valid_psk, valid_ssid, write_request

RID = "6f1c2b9e-3a4d-4e5f-8a7b-1c2d3e4f5a6b"


def claimed(server, make_agent, **kw):
    state, url = server
    agent, display = make_agent(url, **kw)
    agent.boot()
    agent.step()
    state.claimed = True
    agent.next_sync_at = 0
    agent.step()
    return state, agent, display


def test_without_ntp_the_clock_takes_the_servers_time(server, make_agent):
    # The fake wall clock says 2026-09-22; the server's Date header says "now": the frame must show the server's.
    _, agent, _ = claimed(server, make_agent, ntp_synced=lambda: False)
    assert agent.time_ok()
    assert abs(agent.local_now().timestamp() - time.time()) < 5
    assert agent.on_glass[1][0] != "--"


def test_with_ntp_the_system_clock_wins(server, make_agent, clock):
    _, agent, _ = claimed(server, make_agent)
    assert agent.local_now() == clock.wall(agent.tz)


def test_a_wall_clock_jump_never_corrects_twice(server, make_agent, clock):
    # QA-P1: netd sets the system clock from the server too; the agent's time must not move with it.
    _, agent, _ = claimed(server, make_agent, ntp_synced=lambda: False)
    before = agent.local_now().timestamp()
    clock._start = clock._start.replace(year=2030)  # the wall clock jumps (netd's `date -s`)
    clock.advance(60)
    assert abs(agent.local_now().timestamp() - (before + 60)) < 2


def test_no_time_source_shows_dashes_not_a_wrong_time(make_agent, server, tmp_path):
    # A cached frame boots with no internet and no NTP: the clock reads --:--.
    state, url = server
    sd = tmp_path / "state-offline"
    a1, _ = make_agent(url, state_dir=sd)
    a1.boot()
    a1.step()
    state.claimed = True
    a1.next_sync_at = 0
    a1.step()
    a2, display = make_agent("http://127.0.0.1:9", state_dir=sd, ntp_synced=lambda: False)
    a2.boot()
    assert not a2.time_ok()
    assert a2.on_glass[0][0] == "page" and a2.on_glass[1][0] in ("--", None)


def test_offline_badge_appears_after_ten_minutes_and_clears(server, make_agent, clock):
    state, agent, display = claimed(server, make_agent)
    assert agent.offline_label() is None
    good = agent.api.server_url
    agent.api.server_url = "http://127.0.0.1:9"  # the network goes away
    agent.next_sync_at = 0  # 0.2.4: the badge counts from the first failed sync
    agent.step()
    for _ in range(9):
        clock.advance(60)
        agent.step()
    assert agent.offline_label() is None  # not yet: blips don't flash a badge
    clock.advance(120)
    agent.step()
    label = agent.offline_label()
    assert label and label.startswith("Offline since ")
    assert agent.on_glass[1][1] == label
    # Back online: within the 2-minute retry cap, the badge is gone.
    agent.api.server_url = good
    clock.advance(121)
    agent.step()
    assert agent.offline_label() is None and agent.on_glass[1][1] is None


def test_backoff_never_exceeds_two_minutes(server, make_agent, clock):
    _, agent, _ = claimed(server, make_agent)
    agent.api.server_url = "http://127.0.0.1:9"
    for _ in range(12):
        agent.next_sync_at = 0
        agent.do_sync()
    assert agent.backoff == 120


def test_setup_mode_shows_instructions_then_pages_return(server, make_agent):
    status = {}
    _, agent, display = claimed(server, make_agent, net_status=lambda: status)
    status.update({"state": "setup", "setup_ssid": "Paperframe-6CB1", "setup_password": "k7m4p2qx", "error": None})
    agent.next_net_check = 0
    agent.step()
    assert agent.on_glass[0][0] == "setup" and display.frames[-1][1] is False  # full refresh
    n = len(display.frames)
    agent.step()
    assert len(display.frames) == n  # no redraw while nothing changes
    status.clear()
    agent.next_net_check = 0
    agent.step()
    assert agent.on_glass[0][0] == "page" and display.frames[-1][1] is False  # clean full refresh back


def test_networks_from_the_app_are_queued_privately(server, make_agent, tmp_path):
    state, url = server
    state.wifi_add = [{"id": RID, "ssid": "Lake House", "psk": "s3cret-pass"}, {"id": "bad", "ssid": "x", "psk": "short"}]
    _, agent, _ = claimed(server, make_agent)
    req = agent.requests_dir / f"{RID}.json"
    assert req.exists() and json.loads(req.read_text())["ssid"] == "Lake House"
    if os.name != "nt":
        assert (req.stat().st_mode & 0o777) == 0o600
    assert len(list(agent.requests_dir.glob("*.json"))) == 1  # the malformed one was dropped


def test_results_are_reported_until_the_server_has_them(server, make_agent, tmp_path):
    state, agent, _ = claimed(server, make_agent)
    agent.results_dir = tmp_path / "results"
    agent.results_dir.mkdir()
    (agent.results_dir / f"{RID}.json").write_text(json.dumps({"id": RID, "ok": False, "error": "Wrong password"}))
    assert read_results(agent.results_dir) == [{"id": RID, "ok": False, "error": "Wrong password"}]
    good = agent.api.server_url
    agent.api.server_url = "http://127.0.0.1:9"
    agent._ack("home", "home", "x")
    assert agent._new_results()  # a failed ack keeps the result for next time
    agent.api.server_url = good
    agent._ack("home", "home", "x")
    assert not agent._new_results() and state.acks[-1]["wifi_results"][0]["id"] == RID


def test_wifi_passwords_never_reach_state_json(server, make_agent):
    state, url = server
    state.wifi_add = [{"id": RID, "ssid": "Lake House", "psk": "s3cret-pass"}]
    _, agent, _ = claimed(server, make_agent)
    saved = (agent.cfg.state_dir / "state.json").read_text()
    assert "s3cret-pass" not in saved and "wifi_add" not in saved


def test_wifi_field_validation():
    assert valid_ssid("Home") and not valid_ssid("") and not valid_ssid("x" * 33)
    assert valid_psk("") and valid_psk("12345678") and valid_psk("a" * 63) and valid_psk("A" * 64 if False else "0" * 64)
    assert not valid_psk("1234567") and not valid_psk("a\nb" * 4)


def test_write_request_is_idempotent(tmp_path):
    d = tmp_path / "r"
    assert write_request(d, {"id": RID, "ssid": "Home", "psk": "12345678"})
    assert write_request(d, {"id": RID, "ssid": "Home", "psk": "12345678"})
    assert len(list(d.glob("*.json"))) == 1


def test_badge_is_drawn_inside_the_bottom_margin(pages_dir):
    from PIL import Image

    from paperframe.overlay import apply_overlays, badge_box

    base = Image.open(pages_dir / "weather.png").convert("1")
    out = apply_overlays(base, [], __import__("datetime").datetime.now(timezone.utc), badge="Offline since 11:10 AM")
    x0, y0, x1, y1 = badge_box("Offline since 11:10 AM", 800, 480)
    assert y1 <= 26 and x1 <= 800 and out.getpixel((x0 + 2, y0 + 2)) == 0  # black label, top-right margin


def test_no_badge_between_once_a_day_syncs(server, make_agent, clock):
    """0.2.4: a long gap between syncs is normal, not 'offline'; nothing is sent in between."""
    state, agent, display = claimed(server, make_agent)
    agent.config["poll_sec"] = 86400
    agent.next_sync_at = agent.mono() + 86400
    acks, syncs = len(state.acks), state.syncs if hasattr(state, "syncs") else None
    for _ in range(23):
        clock.advance(3600)
        agent.step()
    assert agent.offline_label() is None
    assert len(state.acks) == acks  # page changes don't report to the server
