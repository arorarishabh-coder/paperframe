"""Sync now listener (wake.py): joins the frame's topic, turns "sync" broadcasts into one sync_now."""

import json
import queue
import time

from paperframe.wake import WakeListener, parse_wake

CFG = {"url": "wss://x.supabase.co/realtime/v1/websocket", "key": "anon", "topic": "wake:abc"}


class FakeWS:
    def __init__(self, incoming):
        self.incoming = list(incoming)
        self.sent = []
        self.closed = False

    def settimeout(self, _):
        pass

    def send(self, s):
        self.sent.append(json.loads(s))

    def recv(self):
        if self.incoming:
            return json.dumps(self.incoming.pop(0))
        time.sleep(0.05)
        raise TimeoutError()

    def close(self):
        self.closed = True


def test_parse_wake_rejects_bad_config():
    assert parse_wake(CFG) == (CFG["url"], "anon", "wake:abc")
    assert parse_wake(None) is None
    assert parse_wake({**CFG, "url": "ws://insecure"}) is None
    assert parse_wake({**CFG, "topic": "realtime:other"}) is None


def test_sync_broadcast_becomes_one_sync_now():
    ws = FakeWS([
        {"event": "phx_reply", "ref": "1", "topic": "realtime:wake:abc", "payload": {"status": "ok"}},
        {"event": "broadcast", "topic": "realtime:wake:abc", "payload": {"event": "sync", "payload": {}}},
        {"event": "broadcast", "topic": "realtime:wake:abc", "payload": {"event": "sync", "payload": {}}},  # within MIN_GAP
        {"event": "broadcast", "topic": "realtime:wake:abc", "payload": {"event": "other", "payload": {}}},
    ])
    urls = []
    q: "queue.Queue[str]" = queue.Queue()
    w = WakeListener(q, connect=lambda url, timeout: (urls.append(url), ws)[1])
    w.follow(CFG)
    assert q.get(timeout=2) == "sync_now"
    time.sleep(0.3)
    w.stop()
    assert q.empty()
    assert urls[0] == CFG["url"] + "?apikey=anon&vsn=1.0.0"
    join = ws.sent[0]
    assert join["event"] == "phx_join" and join["topic"] == "realtime:wake:abc"


def test_follow_same_config_keeps_line_and_none_stops():
    calls = []
    q: "queue.Queue[str]" = queue.Queue()
    w = WakeListener(q, connect=lambda url, timeout: (calls.append(url), FakeWS([]))[1])
    w.follow(CFG)
    time.sleep(0.1)
    w.follow(CFG)
    time.sleep(0.1)
    assert len(calls) == 1 and w.running
    w.follow(None)
    assert not w.running


def test_no_websocket_library_means_daily_sync_only():
    q: "queue.Queue[str]" = queue.Queue()
    w = WakeListener(q)
    w.connect = None
    w.follow(CFG)
    assert not w.running


def test_hourly_cap_on_sync_requests():
    t = [0.0]
    q: "queue.Queue[str]" = queue.Queue()
    w = WakeListener(q, connect=None, monotonic=lambda: t[0])
    for _ in range(40):
        w._signal()
        t[0] += 11
    assert q.qsize() == 20
    t[0] += 3600
    w._signal()
    assert q.qsize() == 21


# ---------------------------------------------------------------- story turns over the line (0.2.6)
from paperframe.story import StoryListener  # noqa: E402


def quiet_listener(clock):
    q: "queue.Queue[str]" = queue.Queue()
    s = StoryListener("http://unused.invalid", lambda: "t", q, quiet=lambda: True, monotonic=lambda: clock[0])
    return s, q


def test_quiet_story_holds_no_request_and_takes_turns_from_the_line():
    clock = [0.0]
    s, q = quiet_listener(clock)
    s.follow({"seq": 5, "item_id": "seed-00", "idle_sec": 0})
    assert s.active and not s.running  # no waiting request to the server
    s.on_turn({"seq": 6, "page": 1, "item_id": "seed-01"})
    assert q.get_nowait() == "story" and s.latest() == "seed-01"
    s.on_turn({"seq": 6, "page": 1, "item_id": "seed-01"})  # repeat: ignored
    s.on_turn({"seq": 4, "page": 0, "item_id": "seed-00"})  # older: ignored
    assert q.empty()
    s.follow(None)
    s.on_turn({"seq": 9, "page": 2, "item_id": "seed-02"})  # book closed: ignored
    assert q.empty() and not s.active


def test_untouched_quiet_story_syncs_after_idle():
    clock = [0.0]
    s, q = quiet_listener(clock)
    s.follow({"seq": 1, "item_id": "seed-00", "idle_sec": 1})
    clock[0] = 100.0  # past idle_sec + slack
    assert q.get(timeout=8) == "sync_now"
    s.stop()


def test_story_broadcast_reaches_the_story_listener():
    ws = FakeWS([
        {"event": "phx_reply", "ref": "1", "topic": "realtime:wake:abc", "payload": {"status": "ok"}},
        {"event": "broadcast", "topic": "realtime:wake:abc", "payload": {"event": "story", "payload": {"seq": 2, "page": 1, "item_id": "b-01"}}},
    ])
    got = []
    w = WakeListener(queue.Queue(), connect=lambda url, timeout: ws)
    w.on_story = got.append
    w.follow(CFG)
    end = time.time() + 2
    while not got and time.time() < end:
        time.sleep(0.05)
    assert w.available  # joined
    w.stop()
    assert got == [{"seq": 2, "page": 1, "item_id": "b-01"}]
    time.sleep(0.3)
    assert not w.available  # the line is gone


def test_story_falls_back_to_waiting_request_when_the_line_drops():
    up = [True]
    q: "queue.Queue[str]" = queue.Queue()
    s = StoryListener("http://127.0.0.1:9", lambda: "t", q, quiet=lambda: up[0])
    s.follow({"seq": 1, "item_id": "b-00", "idle_sec": 1800})
    assert s.active and not s.running
    up[0] = False
    s.reselect()  # what the agent does when the line goes down
    assert s.running  # following with the waiting request again
    up[0] = True
    s.reselect()
    time.sleep(0.1)
    assert not s.running
    s.stop()
