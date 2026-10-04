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
    assert c.has("abc") and c.get("abc").mode == "L"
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


def _vendor_getbuffer_4gray(image, width, height):
    """Verbatim logic of waveshare_epd.epd7in5_V2.getbuffer_4Gray (commit a794fbc), for comparison."""
    buf = [0xFF] * (int(width / 4) * height)
    px = image.convert("L").load()
    i = 0
    for y in range(height):
        for x in range(width):
            if px[x, y] == 0xC0:
                px[x, y] = 0x80
            elif px[x, y] == 0x80:
                px[x, y] = 0x40
            i += 1
            if i % 4 == 0:
                buf[int((x + (y * width)) / 4)] = (px[x - 3, y] & 0xC0) | (px[x - 2, y] & 0xC0) >> 2 | (px[x - 1, y] & 0xC0) >> 4 | (px[x, y] & 0xC0) >> 6
    return buf


def test_fast_4gray_buffer_matches_the_vendor_driver():
    import random

    from paperframe.display import buffer_4gray, to_levels

    w, h = 64, 24
    img = Image.new("L", (w, h))
    rnd = random.Random(7)
    img.putdata([rnd.choice((0x00, 0x80, 0xC0, 0xFF)) for _ in range(w * h)])
    assert buffer_4gray(to_levels(img)) == _vendor_getbuffer_4gray(img.copy(), w, h)


def test_levels_snap_and_grey_detection():
    from paperframe.display import has_grey, to_levels

    img = Image.new("L", (8, 1))
    img.putdata([0, 60, 100, 128, 170, 200, 240, 255])
    lv = to_levels(img)
    assert lv.tolist() == [[0, 0, 0x80, 0x80, 0xC0, 0xC0, 0xFF, 0xFF]]  # nearest shade, as the server snaps
    assert has_grey(lv) and not has_grey(to_levels(Image.new("L", (8, 1), 255)))


def test_clock_region_is_byte_aligned_union():
    from paperframe.overlay import clock_region

    assert clock_region([{"kind": "clock", "box": [581, 36, 219, 52]}], 800) == (576, 36, 800, 88)
    assert clock_region([], 800) is None


def _vendor_display_4gray_planes(buf):
    """Verbatim bit logic of waveshare_epd.epd7in5_V2.display_4Gray (commit a794fbc): the bytes it sends
    after commands 0x10 and 0x13, for a getbuffer_4Gray buffer."""
    planes = []
    for table in ({0xC0: 0, 0x00: 1, 0x80: 1, 0x40: 0}, {0xC0: 0, 0x00: 1, 0x80: 0, 0x40: 1}):
        out = []
        for i in range(len(buf) // 2):
            temp3 = 0
            for j in range(2):
                temp1 = buf[i * 2 + j]
                for k in range(2):
                    temp3 |= table[temp1 & 0xC0]
                    temp3 <<= 1
                    temp1 <<= 2
                    temp3 |= table[temp1 & 0xC0]
                    if j != 1 or k != 1:
                        temp3 <<= 1
                    temp1 <<= 2
            out.append(temp3 & 0xFF)
        planes.append(bytes(out))
    return tuple(planes)


def test_fast_4gray_planes_match_the_vendor_driver():
    import random

    from paperframe.display import buffer_4gray, planes_4gray, to_levels

    w, h = 64, 24
    img = Image.new("L", (w, h))
    rnd = random.Random(11)
    img.putdata([rnd.choice((0x00, 0x80, 0xC0, 0xFF)) for _ in range(w * h)])
    lv = to_levels(img)
    assert planes_4gray(lv) == _vendor_display_4gray_planes(buffer_4gray(lv))


def test_rotate_on_visit_shows_the_next_item_each_time():
    from paperframe.navigator import Navigator, parse_nav_config, parse_pages

    manifest = {
        "pages": [
            {"type": "home", "items": [{"id": "home", "etag": "h", "image_url": "/h"}]},
            {"type": "news", "rotate_on_visit": True, "items": [{"id": f"news-{i}", "etag": f"n{i}", "image_url": f"/n{i}"} for i in (1, 2, 3)]},
        ]
    }
    nav = Navigator()
    nav.load(parse_pages(manifest), parse_nav_config({"page_dwell_sec": 60}), 0)
    seen = []
    t = 0
    for _ in range(6):
        t += 61
        nav.tick(t)
        seen.append(nav.current_ids())
    news = [i for p, i in seen if p == "news"]
    assert news == ["news-2", "news-3", "news-1"]  # a new trio on every visit, wrapping round
    nav.load(parse_pages(manifest), parse_nav_config({"page_dwell_sec": 60}), t)
    assert nav.current_ids() == seen[-1]  # a re-sync doesn't skip ahead
