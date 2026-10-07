"""Story time: follow the phone's page turns with a waiting request, so a tap flips the frame in about a second.

While a story is open the server's manifest carries `config.story` ({seq, item_id, wait_url}). The
listener holds GET <wait_url>?seq=N open (the server answers the moment the page changes, or after
~25 s with nothing new) and hands each new page to the agent's event queue as "story". Every page is
already in the cache (the manifest lists the whole book), so the agent only has to draw it.
"""

from __future__ import annotations

import logging
import queue
import threading
from typing import Any, Callable

import requests

log = logging.getLogger("paperframe.story")

WAIT_TIMEOUT_SEC = 40  # the server holds at most ~25 s
RETRY_SEC = (1, 2, 5, 10)


class StoryListener:
    def __init__(self, server_url: str, token: Callable[[], str | None], events: "queue.Queue[str]", session: requests.Session | None = None):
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
        if not self.running:
            self._stop = threading.Event()
            self._thread = threading.Thread(target=self._loop, args=(self._stop,), name="story", daemon=True)
            self._thread.start()
            log.info("story time: following page turns")

    def stop(self) -> None:
        if self.running:
            log.info("story time over")
        self._stop.set()
        with self.lock:
            self.seq, self.item_id = 0, None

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
