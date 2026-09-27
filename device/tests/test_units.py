from __future__ import annotations

import io
from datetime import datetime

import pytest
from PIL import Image

from paperframe.cache import ImageCache, InvalidImage
from paperframe.navigator import Navigator, NavConfig, parse_pages
from paperframe.overlay import clock_strings
from paperframe.quiet import in_quiet_hours
from paperframe.refresh import RefreshPolicy


# ---------------- refresh policy
def test_first_draw_is_full_then_every_n():
    p = RefreshPolicy(full_every=3)
    assert p.decide("content") is True
    assert [p.decide("content") for _ in range(6)] == [False, False, True, False, False, True]


def test_clock_ticks_counted_separately():
    p = RefreshPolicy(full_every=3, overlay_full_every=5)
    p.decide("content")
    assert [p.decide("overlay") for _ in range(5)] == [False, False, False, False, True]
    assert p.decide("content") is False  # counters reset by the full refresh


def test_quiet_hours_defer_full_refresh():
    p = RefreshPolicy(full_every=8, overlay_full_every=3)
    p.decide("content")
    assert [p.decide("overlay", allow_full=False) for _ in range(10)] == [False] * 10
    assert p.decide("overlay") is True  # the deferred ghost-clearing refresh happens at the first chance
    assert p.decide("overlay") is False


def test_force_full_resets():
    p = RefreshPolicy(full_every=2)
    p.decide("content")
    assert p.decide("content", force_full=True) is True
    assert p.decide("content") is False


# ---------------- quiet hours
@pytest.mark.parametrize(
    "hhmm,expected",
    [("22:59", False), ("23:00", True), ("02:00", True), ("06:59", True), ("07:00", False), ("12:00", False)],
)
def test_quiet_hours_wrapping_midnight(hhmm, expected):
    h, m = map(int, hhmm.split(":"))
    assert in_quiet_hours(datetime(2026, 9, 22, h, m), {"start": "23:00", "end": "07:00"}) is expected


def test_quiet_hours_same_day_and_invalid():
    assert in_quiet_hours(datetime(2026, 9, 22, 13, 0), {"start": "12:00", "end": "14:00"})
    assert not in_quiet_hours(datetime(2026, 9, 22, 13, 0), None)
    assert not in_quiet_hours(datetime(2026, 9, 22, 13, 0), {"start": "nope", "end": "14:00"})


# ---------------- navigator
MANIFEST = {
    "pages": [
        {"type": "home", "items": [{"id": "h", "etag": "e1", "image_url": "/h"}]},
        {"type": "photos", "item_interval_sec": 600, "items": [
            {"id": "p1", "etag": "e2", "image_url": "/p1"},
            {"id": "p2", "etag": "e3", "image_url": "/p2"},
            {"id": "p3", "etag": "e4", "image_url": "/p3"},
        ]},
        {"type": "news", "dwell_sec": 90, "items": [{"id": "n1", "etag": "e5", "image_url": "/n"}]},
    ]
}


def nav_at(now=0.0, **cfg) -> Navigator:
    n = Navigator()
    n.load(parse_pages(MANIFEST), NavConfig(**cfg), now)
    return n


def test_auto_advance_uses_page_and_default_dwell():
    n = nav_at(page_dwell_sec=60)
    assert n.current_ids() == ("home", "h")
    assert not n.tick(59)
    assert n.tick(60) and n.current_ids()[0] == "photos"
    assert n.tick(120) and n.current_ids()[0] == "news"
    assert not n.tick(200)  # news dwells 90s
    assert n.tick(210) and n.current_ids()[0] == "home"


def test_auto_advance_off():
    n = nav_at(auto_advance=False)
    assert not n.tick(10_000) or n.current_ids()[0] == "home"
    assert n.current_ids()[0] == "home"


def test_manual_press_holds_auto_advance():
    n = nav_at(page_dwell_sec=60, manual_hold_sec=300)
    assert n.move_page(1, now=10)
    assert not n.tick(100)  # would have advanced after 60s without the hold
    assert n.tick(311) and n.current_ids()[0] == "news"


def test_photos_rotate_while_hidden_and_resume():
    n = nav_at(page_dwell_sec=60)
    n.tick(1250)  # two photo intervals pass
    assert n.item_idx["photos"] == 2


def test_pinned_photo_never_rotates():
    n = nav_at(page_dwell_sec=60, pinned_page="photos", pinned_item="p2")
    n.tick(5000)
    assert n.pages[1].items[n.item_idx["photos"]].id == "p2"


def test_item_navigation_wraps():
    n = nav_at()
    n.move_page(1, 0)
    assert n.move_item(-1, 1) and n.current_ids() == ("photos", "p3")
    assert n.move_item(1, 2) and n.current_ids() == ("photos", "p1")
    n.move_page(1, 3)
    assert not n.move_item(1, 4)  # single-item page


def test_reload_keeps_position_and_drops_missing_items():
    n = nav_at()
    n.move_page(1, 0)
    n.move_item(1, 0)
    assert n.current_ids() == ("photos", "p2")
    n.load(parse_pages(MANIFEST, available={"e1", "e3", "e5"}), NavConfig(), 5)
    assert n.current_ids() == ("photos", "p2")
    assert [i.id for i in n.pages[1].items] == ["p2"]


def test_next_deadline():
    n = nav_at(page_dwell_sec=60)
    assert n.next_deadline(0) == 60


# ---------------- cache
def png(w=800, h=480) -> bytes:
    buf = io.BytesIO()
    Image.new("1", (w, h), 1).save(buf, "PNG")
    return buf.getvalue()


def test_cache_validates(tmp_path):
    c = ImageCache(tmp_path, 800, 480)
    c.put("abc", png())
    assert c.has("abc") and c.get("abc").mode == "1"
    with pytest.raises(InvalidImage):
        c.put("small", png(400, 240))
    with pytest.raises(InvalidImage):
        c.put("junk", b"not a png")
    with pytest.raises(InvalidImage):
        c.put("../escape", png())
    assert not c.has("small") and not c.has("junk")
    assert c.prune({"zzz"}) == 1 and not c.has("abc")


# ---------------- clock text
@pytest.mark.parametrize("h,m,expected", [(0, 5, ("12:05", "AM")), (9, 30, ("9:30", "AM")), (12, 0, ("12:00", "PM")), (23, 59, ("11:59", "PM"))])
def test_clock_strings(h, m, expected):
    assert clock_strings(datetime(2026, 1, 1, h, m)) == expected


# ---------------- config
def test_config_refuses_cleartext_remote_server(tmp_path, monkeypatch):
    from paperframe.config import load

    monkeypatch.delenv("PAPERFRAME_SERVER", raising=False)
    cfg = tmp_path / "agent.toml"
    cfg.write_text('server_url = "http://paperframe.example.com"\n')
    with pytest.raises(SystemExit):
        load(cfg)
    cfg.write_text('server_url = "http://192.168.1.20:8787"\nallow_insecure = true\n')
    assert load(cfg).server_url == "http://192.168.1.20:8787"
    cfg.write_text('server_url = "http://127.0.0.1:8787/"\n')
    assert load(cfg).server_url == "http://127.0.0.1:8787"
    cfg.write_text('server_url = "https://paperframe.example.com"\n')
    assert load(cfg).server_url == "https://paperframe.example.com"
