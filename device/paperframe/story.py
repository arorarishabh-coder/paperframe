"""Story time: follow the phone's page turns, so a tap flips the frame in about a second.

While a story is open the server's manifest carries `config.story` ({seq, item_id, wait_url, idle_sec}).
From 0.2.6, when the frame has its quiet Sync-now line (wake.py), turns arrive over that line as
{seq, page, item_id} and nothing is held open on the server; the frame closes an untouched book
itself (a sync after idle_sec). Without the line it falls back to the waiting request: it holds
GET <wait_url>?seq=N open (the server answers the moment the page changes, or after ~25 s).
Every page is already in the cache (the manifest lists the whole book), so the agent only draws it.
"""

from __future__ import annotations

import logging
import queue
import threading
import time
from typing import Any, Callable

import requests

log = logging.getLogger("paperframe.story")

WAIT_TIMEOUT_SEC = 40  # the server holds at most ~25 s
RETRY_SEC = (1, 2, 5, 10)
IDLE_SLACK_SEC = 30  # the server closes the book after idle_sec; sync a little later


class StoryListener:
    def __init__(
        self,
        server_url: str,
        token: Callable[[], str | None],
        events: "queue.Queue[str]",
        session: requests.Session | None = None,
        quiet: Callable[[], bool] = lambda: False,
        monotonic: Callable[[], float] = time.monotonic,
    ):
        self.server_url = server_url.rstrip("/")
        self.token = token
        self.events = events
        self.session = session or requests.Session()  # its own: the agent's session isn't shared across threads
        self.lock = threading.Lock()
        self.seq = 0
        self.item_id: str | None = None
        self.wait_url = ""
        # Each thread has its own stop flag: stopping one (still inside a 25 s wait) never blocks
        # the next from starting, e.g. when the owner switches books.
        self._stop = threading.Event()
        self._thread: threading.Thread | None = None
        # Quiet mode (0.2.6): turns come from the wake line; an idle timer closes the book.
        self.quiet = quiet
        self.mono = monotonic
        self.active = False
        self.idle_sec = 0
        self.last_turn = 0.0
        self._idle_stop = threading.Event()
        self._idle_thread: threading.Thread | None = None

    @property
    def running(self) -> bool:
        return bool(self._thread and self._thread.is_alive() and not self._stop.is_set())

    def follow(self, story: dict[str, Any] | None) -> None:
        """Called after every manifest: start, update or stop following."""
        if not story:
            self.stop()
            return
        with self.lock:
            seq = int(story.get("seq") or 0)
            if seq >= self.seq:  # never step back to an older page the listener already passed
                self.seq, self.item_id = seq, story.get("item_id")
            self.wait_url = str(story.get("wait_url") or "/api/device/story/wait")
            self.idle_sec = int(story.get("idle_sec") or 0)
            self.last_turn = self.mono()
        if not self.active:
            log.info("story time: following page turns")
        self.active = True
        self.reselect()

    def reselect(self) -> None:
        """Follow turns over the quiet line while it's joined, else with the waiting request.
        Called on every manifest and whenever the line goes up or down. Turns arriving both ways
        are harmless: older or repeated seqs are dropped."""
        if not self.active:
            return
        if self.quiet():
            self._stop.set()  # no waiting request: turns arrive over the wake line
            self._start_idle()
            return
        self._idle_stop.set()
        if not self.running:
            self._stop = threading.Event()
            self._thread = threading.Thread(target=self._loop, args=(self._stop,), name="story", daemon=True)
            self._thread.start()

    def stop(self) -> None:
        if self.active:
            log.info("story time over")
        self.active = False
        self._stop.set()
        self._idle_stop.set()
        with self.lock:
            self.seq, self.item_id = 0, None

    def on_turn(self, turn: Any) -> None:
        """A page turn from the wake line: {seq, page, item_id}. Older or repeated turns are ignored."""
        if not self.active or not isinstance(turn, dict):
            return
        try:
            seq = int(turn.get("seq") or 0)
        except (TypeError, ValueError):
            return
        item = turn.get("item_id")
        with self.lock:
            if seq <= self.seq or not isinstance(item, str):
                return
            self.seq, self.item_id = seq, item
            self.last_turn = self.mono()
        self.events.put("story")

    def _start_idle(self) -> None:
        if self.idle_sec <= 0 or (self._idle_thread and self._idle_thread.is_alive() and not self._idle_stop.is_set()):
            return
        self._idle_stop = threading.Event()
        self._idle_thread = threading.Thread(target=self._idle_loop, args=(self._idle_stop,), name="story-idle", daemon=True)
        self._idle_thread.start()

    def _idle_loop(self, stop: threading.Event) -> None:
        """An untouched book closes on the server after idle_sec: sync then to get the pages back."""
        while not stop.is_set():
            with self.lock:
                due = self.last_turn + self.idle_sec + IDLE_SLACK_SEC
            left = due - self.mono()
            if left > 0:
                stop.wait(min(left, 5))
                continue
            self.events.put("sync_now")
            with self.lock:
                self.last_turn = self.mono() + 60 - self.idle_sec - IDLE_SLACK_SEC  # still open? ask again in a minute

    def latest(self) -> str | None:
        with self.lock:
            return self.item_id

    def _loop(self, stop: threading.Event) -> None:
        fails = 0
        while not stop.is_set():
            with self.lock:
                seq, path = self.seq, self.wait_url
            token = self.token()
            try:
                r = self.session.get(
                    f"{self.server_url}{path}",
                    params={"seq": seq},
                    headers={"Authorization": f"Bearer {token}"} if token else {},
                    timeout=WAIT_TIMEOUT_SEC,
                )
                body = r.json() if r.ok else {}
                if r.status_code == 429:
                    stop.wait(float(body.get("retry_sec", 30)) if isinstance(body, dict) else 30)
                    continue
                if not r.ok:
                    raise requests.RequestException(f"HTTP {r.status_code}")
                fails = 0
            except (requests.RequestException, ValueError) as e:
                fails += 1
                log.debug("story wait failed: %s", e)
                stop.wait(RETRY_SEC[min(fails, len(RETRY_SEC)) - 1])
                continue
            if stop.is_set():
                return
            if not body.get("active"):
                # The story ended (or went idle): fetch the normal pages now.
                stop.set()
                self.events.put("sync_now")
                return
            new_seq = int(body.get("seq") or 0)
            with self.lock:
                changed = new_seq != self.seq
                if changed:
                    self.seq, self.item_id = new_seq, body.get("item_id")
            if changed:
                self.events.put("story")
