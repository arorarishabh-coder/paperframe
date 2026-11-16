"""End-to-end: the real agent against the mock device API, with a fake clock and mock display."""

from __future__ import annotations

from datetime import datetime, timezone

from PIL import Image, ImageChops, ImageFilter

from paperframe.overlay import apply_overlays
from mock_server import HOME_CLOCK, PHOTO_CLOCK


def boot_claimed(server, make_agent):
    state, url = server
    agent, display = make_agent(url)
    agent.boot()
    agent.step()  # registers, shows the claim screen
    state.claimed = True
    agent.next_sync_at = 0
    agent.step()
    return state, agent, display


def test_claim_flow_then_first_page(server, make_agent):
    state, url = server
    agent, display = make_agent(url)
    agent.boot()
    agent.step()

    assert state.registrations == 1
    assert agent.state.claim_code == state.claim_code and len(state.claim_code) == 6
    assert len(display.frames) == 1 and display.frames[0][1] is False  # claim screen, full refresh
    assert agent.next_sync_at - agent.mono() == 10  # unclaimed devices poll fast

    agent.step()  # not due yet: nothing redraws
    assert len(display.frames) == 1

    state.claimed = True
    agent.next_sync_at = 0
    agent.step()
    assert agent.nav.current_ids() == ("home", "home")
    assert display.frames[-1][1] is False  # first page after the claim screen: full
    assert state.acks[-1]["page"] == "home"
    assert state.acks[-1]["etag"] == agent.nav.current()[1].etag


def test_auto_advance_partial_and_full_cadence(server, make_agent, clock):
    state, agent, display = boot_claimed(server, make_agent)
    start = len(display.frames)
    kinds = []
    for _ in range(9):
        clock.advance(60)
        agent.step()
        kinds.append(display.frames[-1][1])
    assert len(display.frames) - start == 9
    # 1-bit pages (live mode): seven partial page changes, then a ghost-clearing full one
    assert kinds == [True] * 7 + [False, True]
    # 0.2.4: page changes are not reported; the next sync sends one ack for what's on the glass.
    acks = len(state.acks)
    agent.next_sync_at = 0
    agent.step()
    assert len(state.acks) == acks + 1 and state.acks[-1]["page"] == agent.nav.current()[0].type


def test_clock_ticks_are_partial_and_not_acked(server, make_agent, clock):
    state, agent, display = boot_claimed(server, make_agent)
    acks = len(state.acks)
    frames = len(display.frames)
    clock.advance(55)  # crosses into 10:31, still inside the 60s dwell
    agent.step()
    assert len(display.frames) == frames + 1
    assert display.frames[-1][1] is True  # partial
    x0, y0, x1, y1 = display.regions[-1]  # ...of the clock window only, byte-aligned
    assert x0 % 8 == 0 and x1 % 8 == 0 and (x1 - x0) < 400 and (y1 - y0) < 120
    assert len(state.acks) == acks
    clock.advance(1)
    agent.step()
    assert len(display.frames) == frames + 1  # same minute: no redraw


def test_etag_304_avoids_refetch(server, make_agent):
    state, agent, display = boot_claimed(server, make_agent)
    manifest_etag = agent.state.manifest_etag
    assert manifest_etag
    before = {p.name: p.stat().st_mtime_ns for p in agent.cache.dir.glob("*.png")}
    agent.next_sync_at = 0
    agent.step()
    assert agent.state.manifest_etag == manifest_etag
    assert {p.name: p.stat().st_mtime_ns for p in agent.cache.dir.glob("*.png")} == before


def test_revoked_token_reregisters_and_needs_new_claim(server, make_agent):
    state, agent, display = boot_claimed(server, make_agent)
    old = agent.state.token
    state.tokens.clear()
    agent.next_sync_at = 0
    agent.step()
    assert state.registrations == 2 and agent.state.token != old
    # Re-registering unclaims: the frame shows a fresh code and forgets the owner's pages.
    assert agent.nav.current() is None
    assert agent.on_glass[0][0] == "claim" and agent.on_glass[0][1] == state.claim_code
    assert not list(agent.cache.dir.glob("*.png"))


def test_hijack_by_serial_gets_no_data_and_owner_sees_new_code(server, make_agent, tmp_path):
    """Someone who knows the Pi serial registers it: they get an unclaimed device, not the owner's pages."""
    import requests

    state, agent, display = boot_claimed(server, make_agent)
    url = f"http://127.0.0.1:{requests.utils.urlparse(agent.cfg.server_url).port}"
    body = requests.post(url + "/api/device/register", json={"hw_id": "same-serial", "panel": "ws75v2", "agent_version": "x"}).json()
    sync = requests.get(url + "/api/device/sync", headers={"Authorization": f"Bearer {body['device_token']}"}).json()
    assert sync == {"claimed": False, "claim_code": state.claim_code}  # no pages, no config

    agent.next_sync_at = 0
    agent.step()  # the real frame's token is dead → it re-registers and shows a new claim code
    assert agent.on_glass[0][0] == "claim"


def test_offline_boot_uses_cache(server, make_agent, tmp_path):
    state, agent, display = boot_claimed(server, make_agent)
    # New process, server gone: the cached manifest still drives the frame.
    agent2, display2 = make_agent("http://127.0.0.1:9", state_dir=agent.cfg.state_dir)
    agent2.boot()
    assert display2.frames and display2.frames[0][1] is False
    agent2.step()  # sync fails, backoff scheduled, frame keeps showing the page
    assert agent2.backoff == 15
    assert agent2.nav.current() is not None


def test_offline_first_boot_shows_message(make_agent):
    agent, display = make_agent("http://127.0.0.1:9")
    agent.boot()
    agent.step()
    assert len(display.frames) == 1
    agent.step()
    assert len(display.frames) == 1  # no repeated flashing while offline


def test_quiet_hours_freeze_pages_clock_ticks_without_flashing(server, make_agent, clock):
    state, url = server
    state.quiet = {"start": "10:00", "end": "13:00"}
    agent, display = make_agent(url)
    agent.boot()
    agent.step()  # registers → claim screen
    state.claimed = True
    agent.next_sync_at = 0
    agent.step()  # first page draws even in quiet hours: the glass isn't showing a page yet
    assert agent.nav.current_ids()[0] == "home"
    frames = len(display.frames)
    # Two hours of quiet: the clock ticks every minute, pages never change, nothing flashes.
    for _ in range(120):
        clock.advance(60)
        agent.step()
    night = display.frames[frames:]
    assert len(night) == 120 and all(partial for _, partial in night)
    assert agent.nav.current_ids()[0] == "home"
    assert agent.next_wake(quiet=True) <= 60.1  # still waking for the clock
    # Buttons still work in quiet hours. The ghost-clearing full refresh that came due overnight
    # happens on this first refresh that's allowed to flash (someone is at the frame anyway).
    agent.handle("page_next")
    assert agent.nav.current_ids()[0] == "weather"
    assert display.frames[-1][1] is False
    agent.handle("page_prev")
    assert display.frames[-1][1] is True  # counters were reset by that full refresh


def _ink(img: Image.Image) -> Image.Image:
    """Ink as white-on-black mask (255 = ink)."""
    return img.convert("L").point(lambda v: 255 if v < 128 else 0)


def _stray(a: Image.Image, b: Image.Image) -> int:
    """Ink pixels in `a` more than 1px away from any ink in `b`."""
    near_b = _ink(b).filter(ImageFilter.MaxFilter(3))
    return sum(1 for v in ImageChops.subtract(_ink(a), near_b).get_flattened_data() if v)


def test_clock_overlay_matches_server_rendering(pages_dir):
    """Device-drawn time must land where the server drew it (same font, size, baseline, alignment).

    FreeType and resvg anti-alias edges differently, so exact pixels differ; we assert no ink
    is misplaced by more than 1px in either direction.
    """
    for name, ov, t in (("home", HOME_CLOCK, (10, 30)), ("photos", PHOTO_CLOCK, (9, 30))):
        base = Image.open(pages_dir / f"{name}.png").convert("1")
        drawn = apply_overlays(base, [ov], datetime(2026, 9, 22, *t, tzinfo=timezone.utc))
        x, y, w, h = ov["box"]
        region = (x, y, x + w, y + h)
        a, b = base.crop(region), drawn.crop(region)
        ink = sum(1 for v in _ink(a).get_flattened_data() if v)
        assert ink > 200
        stray = _stray(a, b) + _stray(b, a)
        assert stray / ink < 0.02, f"{name}: {stray} misplaced px vs {ink} ink px"

        later = apply_overlays(base, [ov], datetime(2026, 9, 22, 12, 5, tzinfo=timezone.utc))
        assert ImageChops.difference(later.crop(region).convert("L"), a.convert("L")).getbbox() is not None


def test_push_now_forces_a_full_redraw_once(server, make_agent, clock):
    state, agent, display = boot_claimed(server, make_agent)
    frames = len(display.frames)
    state.push_id = "2026-09-27T10:31:00Z"
    agent.next_sync_at = 0
    agent.step()
    assert len(display.frames) == frames + 1 and display.frames[-1][1] is False  # full refresh
    assert agent.state.extra["push_id"] == state.push_id
    agent.next_sync_at = 0
    agent.step()  # same push id again: nothing extra
    assert len(display.frames) == frames + 1


def test_push_now_works_during_quiet_hours(server, make_agent, clock):
    state, url = server
    state.quiet = {"start": "10:00", "end": "13:00"}
    agent, display = make_agent(url)
    agent.boot()
    agent.step()
    state.claimed = True
    agent.next_sync_at = 0
    agent.step()
    frames = len(display.frames)
    state.push_id = "push-1"
    agent.next_sync_at = 0
    agent.step()
    assert len(display.frames) == frames + 1 and display.frames[-1][1] is False


def test_show_on_frame_jumps_to_the_page_and_holds_it(server, make_agent, clock):
    state, agent, display = boot_claimed(server, make_agent)
    assert agent.nav.current_ids()[0] == "home"
    frames = len(display.frames)
    state.push_id, state.push_page = "push-photo", "photos"
    agent.next_sync_at = 0
    agent.step()
    assert agent.nav.current_ids()[0] == "photos"
    assert len(display.frames) == frames + 1 and display.frames[-1][1] is False  # full refresh
    assert state.acks[-1]["page"] == "photos"
    clock.advance(state.dwell + 5)  # past the normal dwell, inside the 300 s hold
    agent.step()
    assert agent.nav.current_ids()[0] == "photos"
    clock.advance(300)  # hold over: rotation resumes
    agent.step()
    assert agent.nav.current_ids()[0] == "portfolio"


def test_show_on_frame_unknown_page_just_redraws(server, make_agent, clock):
    state, agent, display = boot_claimed(server, make_agent)
    frames = len(display.frames)
    state.push_id, state.push_page = "push-x", "nope"
    agent.next_sync_at = 0
    agent.step()
    assert agent.nav.current_ids()[0] == "home"
    assert len(display.frames) == frames + 1


def test_show_on_frame_waits_for_a_failed_download(server, make_agent, clock):
    state, url = server
    state.failing_images = {"portfolio"}
    agent, display = make_agent(url)
    agent.boot()
    agent.step()
    state.claimed = True
    agent.next_sync_at = 0
    agent.step()
    state.push_id, state.push_page = "push-port", "portfolio"
    agent.next_sync_at = 0
    agent.step()  # portfolio bitmap still failing: the push is kept, not spent
    assert agent.state.extra.get("push_id") != "push-port"
    assert agent.nav.current_ids()[0] == "home"
    state.failing_images = set()
    agent.next_sync_at = 0
    agent.step()  # retry succeeds: now it jumps
    assert agent.state.extra["push_id"] == "push-port"
    assert agent.nav.current_ids()[0] == "portfolio"
