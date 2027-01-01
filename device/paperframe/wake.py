"""Sync now: wait for the app's "sync" signal on one idle Supabase Realtime connection.

The frame checks in once a day (0.2.4). To let the app's Sync now button (and new notes, a story
starting, a routine opening) reach it in between, the manifest carries `config.wake`
({url, key, topic}): a websocket to the backend's own Supabase Realtime, never Vercel, joined to
the frame's secret topic. Nothing but "sync" arrives on it; the agent then syncs over its own token
as usual. A ~30 s heartbeat keeps the line open. If websocket-client isn't installed, or the line
keeps failing, the frame simply waits for its daily check-in.
"""

from __future__ import annotations

import json
import logging
import queue
import threading
import time
from typing import Any, Callable

log = logging.getLogger("paperframe.wake")

HEARTBEAT_SEC = 25
RECV_TIMEOUT_SEC = 5
CONNECT_TIMEOUT_SEC = 15
RETRY_SEC = (5, 15, 60, 300)
MIN_GAP_SEC = 10  # several signals at once (note + push) cause one sync
MAX_PER_HOUR = 20  # a leaked topic can never turn into a stream of syncs
MAX_STORY_PER_HOUR = 600  # page turns: generous for reading, still bounded
STABLE_SEC = 60  # a line counts as healthy (backoff resets) once it has stayed up this long

try:  # Debian: python3-websocket (installed by install.sh from 0.2.5)
    import websocket  # type: ignore[import-not-found]
except ImportError:  # pragma: no cover - depends on the Pi's packages
    websocket = None  # type: ignore[assignment]


def parse_wake(cfg: Any) -> tuple[str, str, str] | None:
    if not isinstance(cfg, dict):
        return None
    url, key, topic = cfg.get("url"), cfg.get("key"), cfg.get("topic")
    if not (isinstance(url, str) and url.startswith("wss://") and isinstance(key, str) and key and isinstance(topic, str) and topic.startswith("wake:")):
        return None
    return url, key, topic


class WakeListener:
    def __init__(self, events: "queue.Queue[str]", connect: Callable[..., Any] | None = None, monotonic: Callable[[], float] = time.monotonic):
        self.events = events
        self.connect = connect or (websocket.create_connection if websocket else None)
        self.mono = monotonic
        self.target: tuple[str, str, str] | None = None
        self.last_signal = -1e9
        self.recent: list[float] = []
        self.story_recent: list[float] = []
        # Set by the agent: story page turns (0.2.6) and "the line came back" (catch up if a story is open).
        self.on_story: Callable[[Any], None] | None = None
        # Called when the line comes up (joined) or goes down: the story listener switches between
        # the line and the waiting request, and a story catches up on turns sent while it was down.
        self.on_up: Callable[[], None] | None = None
        self.on_down: Callable[[], None] | None = None
        self.joined = False
        self._stop = threading.Event()
        self._thread: threading.Thread | None = None
        self._warned = False

    @property
    def available(self) -> bool:
        """Joined right now: story turns can come over the line."""
        return self.joined

    @property
    def running(self) -> bool:
        return bool(self._thread and self._thread.is_alive() and not self._stop.is_set())

    def follow(self, cfg: Any) -> None:
        """Called after every manifest: start, restart (new topic) or stop listening."""
        target = parse_wake(cfg)
        if target == self.target and (self.running or target is None):
            return
        self.stop()
        self.target = target
        if target is None:
            return
        if self.connect is None:
            if not self._warned:
                log.warning("sync now unavailable: websocket-client not installed (apt install python3-websocket)")
                self._warned = True
            return
        self._stop = threading.Event()
        self._thread = threading.Thread(target=self._loop, args=(self._stop, target), name="wake", daemon=True)
        self._thread.start()

    def stop(self) -> None:
        self._stop.set()

    def request_sync(self) -> None:
        self._signal()

    def _signal(self) -> None:
        now = self.mono()
        if now - self.last_signal < MIN_GAP_SEC:
            return
        self.recent = [t for t in self.recent if now - t < 3600]
        if len(self.recent) >= MAX_PER_HOUR:
            log.warning("sync now: too many requests this hour; ignoring")
            return
        self.recent.append(now)
        self.last_signal = now
        log.info("sync now requested")
        self.events.put("sync_now")

    def _story(self, turn: Any) -> None:
        now = self.mono()
        self.story_recent = [t for t in self.story_recent if now - t < 3600]
        if len(self.story_recent) >= MAX_STORY_PER_HOUR or self.on_story is None:
            return
        self.story_recent.append(now)
        self.on_story(turn)

    def _loop(self, stop: threading.Event, target: tuple[str, str, str]) -> None:
        url, key, topic = target
        fails = 0
        while not stop.is_set():
            ws = None
            try:
                ws = self.connect(f"{url}?apikey={key}&vsn=1.0.0", timeout=CONNECT_TIMEOUT_SEC)
                ws.settimeout(RECV_TIMEOUT_SEC)
                ref = 1
                join_ref = str(ref)
                ws.send(json.dumps({
                    "topic": f"realtime:{topic}",
                    "event": "phx_join",
                    "payload": {"config": {"broadcast": {"ack": False, "self": False}, "presence": {"key": ""}, "postgres_changes": [], "private": False}},
                    "ref": join_ref,
                    "join_ref": join_ref,
                }))
                beat = self.mono()
                joined_at: float | None = None
                while not stop.is_set():
                    if joined_at is not None and fails and self.mono() - joined_at >= STABLE_SEC:
                        fails = 0  # only a line that stays up resets the backoff
                    if self.mono() - beat >= HEARTBEAT_SEC:
                        ref += 1
                        ws.send(json.dumps({"topic": "phoenix", "event": "heartbeat", "payload": {}, "ref": str(ref)}))
                        beat = self.mono()
                    try:
                        raw = ws.recv()
                    except Exception as e:  # recv timeout: loop to the heartbeat check
                        if type(e).__name__ in ("WebSocketTimeoutException", "TimeoutError", "timeout"):
                            continue
                        raise
                    if not raw:
                        raise ConnectionError("closed")
                    msg = json.loads(raw)
                    event = msg.get("event")
                    if event == "phx_reply" and msg.get("ref") == join_ref:
                        status = (msg.get("payload") or {}).get("status")
                        if status != "ok":
                            raise ConnectionError(f"join refused: {msg.get('payload')}")
                        if fails or not getattr(self, "_joined_once", False):
                            log.info("sync now: listening")
                        self._joined_once = True
                        self.joined = True
                        if self.on_up:
                            self.on_up()
                        joined_at = self.mono()
                    elif event == "broadcast" and (msg.get("payload") or {}).get("event") == "sync":
                        self._signal()
                    elif event == "broadcast" and (msg.get("payload") or {}).get("event") == "story":
                        self._story((msg.get("payload") or {}).get("payload"))
                    elif event in ("phx_error", "phx_close", "system") and msg.get("topic") == f"realtime:{topic}":
                        if event == "system" and (msg.get("payload") or {}).get("status") == "ok":
                            continue
                        raise ConnectionError(f"{event}: {msg.get('payload')}")
            except Exception as e:
                fails += 1
                log.debug("wake line dropped: %s", e)
                if fails == 3:
                    log.warning("sync now line keeps dropping (%s); retrying", e)
            finally:
                if self.joined:
                    self.joined = False
                    if self.on_down:
                        self.on_down()
                if ws is not None:
                    try:
                        ws.close()
                    except Exception:
                        pass
            stop.wait(RETRY_SEC[min(fails, len(RETRY_SEC)) - 1] if fails else 1)
