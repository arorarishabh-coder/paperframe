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
