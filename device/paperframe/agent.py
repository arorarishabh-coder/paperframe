"""Main loop: register → sync → cache → navigate → draw → ack, with offline and quiet-hours handling."""

from __future__ import annotations

import collections
import logging
import queue
import time
import uuid
from datetime import datetime, tzinfo
from pathlib import Path
from typing import Any, Callable
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from PIL import Image

from . import __version__
from .api import Api, ApiError, Unauthorized
from .cache import ImageCache, InvalidImage
from .config import AgentConfig
from .display import Display
from .navigator import Navigator, parse_nav_config, parse_pages
from .overlay import apply_overlays, clock_region, has_clock
from .quiet import in_quiet_hours
from .refresh import RefreshPolicy
from .screens import claim_screen, message_screen
from .state import StateStore

log = logging.getLogger(__name__)

UNCLAIMED_POLL_SEC = 10
MIN_POLL_SEC = 30
MAX_BACKOFF_SEC = 1800


class RingLog(logging.Handler):
    """Keeps the last lines of the agent's log for /api/device/ack (the PWA's "download last logs")."""

    def __init__(self, size: int = 200):
        super().__init__()
        self.lines: collections.deque[str] = collections.deque(maxlen=size)
        self.setFormatter(logging.Formatter("%(asctime)s %(levelname)s %(name)s: %(message)s"))

    def emit(self, record: logging.LogRecord) -> None:
        try:
            self.lines.append(self.format(record))
        except Exception:
            pass

    def tail(self, n: int = 60) -> str:
        return "\n".join(list(self.lines)[-n:])


def read_hw_id(fallback: Callable[[], str]) -> str:
    """Stable hardware id: the Pi's serial number, else machine-id, else a stored random id."""
    for path in ("/sys/firmware/devicetree/base/serial-number",):
        try:
            v = Path(path).read_text().strip("\x00 \n")
            if v:
                return f"pi-{v}"
        except OSError:
            pass
    try:
        for line in Path("/proc/cpuinfo").read_text().splitlines():
            if line.startswith("Serial"):
                return "pi-" + line.split(":", 1)[1].strip()
    except OSError:
        pass
    try:
        v = Path("/etc/machine-id").read_text().strip()
        if v:
            return f"mid-{v}"
    except OSError:
        pass
    return fallback()


class Agent:
    def __init__(
        self,
        cfg: AgentConfig,
        display: Display,
        *,
        api: Api | None = None,
        events: "queue.Queue[str] | None" = None,
        monotonic: Callable[[], float] = time.monotonic,
        wallclock: Callable[[tzinfo], datetime] | None = None,
        ring: RingLog | None = None,
    ):
        self.cfg = cfg
        self.display = display
        self.store = StateStore(cfg.state_dir)
        self.state = self.store.load()
        self.cache = ImageCache(cfg.state_dir / "cache", cfg.width, cfg.height)
        self.api = api or Api(cfg.server_url, self.state.token)
        self.api.token = self.state.token
        self.events: queue.Queue[str] = events or queue.Queue()
        self.mono = monotonic
        self.wall = wallclock or (lambda tz: datetime.now(tz))
        self.ring = ring
        self.nav = Navigator()
        self.policy = RefreshPolicy()
        self.config: dict[str, Any] = {}
        self.tz: tzinfo = self._tz(None)
        self.on_glass: tuple[Any, str | None] | None = None  # (content key, clock minute)
        self.next_sync_at = 0.0
        self.backoff = 0.0
        self.running = True

    # ------------------------------------------------------------------ helpers
    @staticmethod
    def _tz(name: str | None) -> tzinfo:
        if name:
            try:
                return ZoneInfo(name)
            except (ZoneInfoNotFoundError, ValueError):
                log.warning("unknown timezone %r; using the system zone", name)
        return datetime.now().astimezone().tzinfo  # type: ignore[return-value]

    def local_now(self) -> datetime:
        return self.wall(self.tz)

    def _save(self) -> None:
        self.store.save(self.state)

    def _hw_id(self) -> str:
        def stored() -> str:
            hid = self.state.extra.get("hw_id") or f"rnd-{uuid.uuid4().hex}"
            self.state.extra["hw_id"] = hid
            return hid

        return read_hw_id(stored)

    # ------------------------------------------------------------------ server
    def _register(self) -> None:
        body = self.api.register(self._hw_id(), self.cfg.panel, __version__)
        self.state.device_id = body.get("device_id")
        self.state.token = body["device_token"]
        self.state.claim_code = body.get("claim_code")
        self.state.manifest = None
        self.state.manifest_etag = None
        self.api.token = self.state.token
        self._save()
        log.info("registered as %s (claim code %s)", self.state.device_id, self.state.claim_code)

    def sync_once(self) -> None:
        if not self.state.token:
            self._register()
        try:
            res = self.api.sync(self.state.manifest_etag)
        except Unauthorized:
            log.warning("token rejected; registering again")
            self.state.token = None
            self._register()
            res = self.api.sync(None)

        if not res.changed:
            return
        manifest = res.manifest or {}

        if not manifest.get("claimed"):
            self.state.claim_code = manifest.get("claim_code") or self.state.claim_code
            self.state.manifest = None
            self.state.manifest_etag = res.etag
            self._save()
            self.nav.load([], parse_nav_config({}), self.mono())
            self.cache.prune(set())  # unclaimed: don't keep the previous owner's photos on the SD card
            self._show_screen(("claim", self.state.claim_code), claim_screen(self.state.claim_code or "------", self.cfg.server_url, self.cfg.width, self.cfg.height))
            return

        failures = self._download(manifest)
        self.state.claim_code = None
        self.state.manifest = manifest
        # With missing bitmaps, forget the etag so the next poll refetches and retries them.
        self.state.manifest_etag = None if failures else res.etag
        self._save()
        self._apply(manifest)
        keep = {str(i["etag"]) for p in manifest.get("pages", []) for i in p.get("items", []) if i.get("etag")}
        self.cache.prune(keep)

        # "Push now" from the app: a new push id means redraw right away with a clean full refresh,
        # even in quiet hours (someone just asked for it). Each push id acts once. With push_page
        # ("Show on frame") it first jumps to that page and holds it like a button press.
        push_id = (manifest.get("config") or {}).get("push_id")
        push_page = (manifest.get("config") or {}).get("push_page")
        # A page push whose bitmap failed to download waits for the retry (next sync) instead of being spent.
        waiting = bool(push_page and failures and push_page not in {p.type for p in self.nav.pages})
        if push_id and push_id != self.state.extra.get("push_id") and not waiting:
            self.state.extra["push_id"] = push_id
            self._save()
            if push_page and self.nav.go_to(str(push_page), self.mono()):
                log.info("push received; showing %s", push_page)
            else:
                log.info("push received; redrawing")
            self.render(reason="push", force_full=True)
            return

        # Quiet hours defer sync redraws, unless the glass isn't showing a page yet (first boot, just claimed).
        showing_page = bool(self.on_glass and self.on_glass[0][0] == "page")
        if not (self.quiet() and showing_page):
            self.render(reason="sync")

    def _download(self, manifest: dict[str, Any]) -> int:
        failures = 0
        for page in manifest.get("pages", []):
            for item in page.get("items", []):
                etag, url = str(item.get("etag", "")), item.get("image_url")
                if not etag or not url or self.cache.has(etag):
                    continue
                try:
                    self.cache.put(etag, self.api.fetch_image(url))
                except (ApiError, InvalidImage) as e:
                    failures += 1
                    log.warning("could not fetch %s/%s: %s", page.get("type"), item.get("id"), e)
        return failures

    def _apply(self, manifest: dict[str, Any], prefer: tuple[str | None, str | None] = (None, None)) -> None:
        self.config = manifest.get("config") or {}
        self.tz = self._tz(self.config.get("timezone"))
        self.policy.set_full_every(self.config.get("full_refresh_every", 8))
        available = {p.stem for p in self.cache.dir.glob("*.png")}
        self.nav.load(parse_pages(manifest, available), parse_nav_config(self.config), self.mono(), prefer=prefer)

    def _ack(self, page: str, item_id: str, etag: str) -> None:
        payload = {
            "page": page,
            "item_id": item_id,
            "etag": etag,
            "battery": None,
            "agent_version": __version__,
            "log_tail": self.ring.tail() if self.ring else "",
        }
        try:
            self.api.ack(payload)
        except Unauthorized:
            self.next_sync_at = 0  # the next sync re-registers
        except ApiError as e:
            log.debug("ack failed: %s", e)

    def _poll_interval(self) -> float:
        if self.state.manifest is None:
            return UNCLAIMED_POLL_SEC
        return max(MIN_POLL_SEC, float(self.config.get("poll_sec", 300)))

    def do_sync(self) -> None:
        try:
            self.sync_once()
            self.backoff = 0
            self.next_sync_at = self.mono() + self._poll_interval()
        except ApiError as e:
            self.backoff = min(max(self.backoff * 2, 15), MAX_BACKOFF_SEC)
            self.next_sync_at = self.mono() + self.backoff
            log.warning("sync failed (%s); retrying in %ds", e, self.backoff)
            if self.on_glass is None and not self.nav.pages:
                self._show_screen(
                    ("offline",),
                    message_screen("Can't reach Paperframe", ["Check the Wi-Fi connection.", "The frame will keep trying on its own."], self.cfg.width, self.cfg.height),
                )

    # ------------------------------------------------------------------ drawing
    def _show_screen(self, key: tuple[Any, ...], image: Image.Image) -> None:
        if self.on_glass and self.on_glass[0] == key:
            return
        self.policy.decide("content", force_full=True)
        self.display.show(image, partial=False)
        self.on_glass = (key, None)

    def render(self, reason: str = "tick", force_full: bool = False, clock_only: bool = False) -> bool:
        """Draw what the navigator says should be on the glass.

        clock_only (quiet hours): only redraw the clock on the page already showing; never change
        content and never flash — a due full refresh waits until quiet hours end.
        """
        cur = self.nav.current()
        if not cur:
            return False
        page, item = cur
        now = self.local_now()
        minute = now.strftime("%Y-%m-%d %H:%M") if has_clock(item.overlays) else None
        key = ("page", page.type, item.id, item.etag)
        if not force_full and self.on_glass == (key, minute):
            return False

        content_changed = self.on_glass is None or self.on_glass[0] != key
        if clock_only and content_changed:
            return False
        if self.on_glass is None or self.on_glass[0][0] != "page":
            force_full = True  # leaving a system screen (claim/offline): start from a clean panel
        try:
            base = self.cache.get(item.etag)
        except (OSError, InvalidImage) as e:
            log.error("cached bitmap for %s/%s unreadable: %s", page.type, item.id, e)
            return False
        image = apply_overlays(base, item.overlays, now)
        full = self.policy.decide("content" if content_changed else "overlay", force_full, allow_full=not clock_only)
        if not self.display.supports_partial:
            full = True
        # A clock-only change refreshes just the clock window: no flash, and the grey page around it stays.
        region = None if content_changed else clock_region(item.overlays, self.cfg.width)
        did_full = self.display.show(image, partial=not full, region=region)
        if did_full and not full:
            self.policy.note_full()  # the display upgraded it (grey page): don't stack a ghost-clearing flash on top
        full = did_full
        self.on_glass = (key, minute)
        log.info("showing %s/%s (%s, %s refresh)", page.type, item.id, reason, "full" if full else "partial")

        if content_changed:
            self.state.page_type, self.state.item_id = page.type, item.id
            self._save()  # only on content changes: avoid SD-card writes every minute
            self._ack(page.type, item.id, item.etag)
        return True

    # ------------------------------------------------------------------ loop
    def quiet(self) -> bool:
        return in_quiet_hours(self.local_now(), self.config.get("quiet_hours"))

    def handle(self, event: str) -> None:
        now = self.mono()
        moved = False
        if event == "page_next":
            moved = self.nav.move_page(1, now)
        elif event == "page_prev":
            moved = self.nav.move_page(-1, now)
        elif event == "item_next":
            moved = self.nav.move_item(1, now)
        elif event == "item_prev":
            moved = self.nav.move_item(-1, now)
        elif event == "sync_now":
            self.next_sync_at = 0
        elif event == "quit":
            self.running = False
        if moved:
            self.render(reason="button")  # buttons work during quiet hours too

    def next_wake(self, quiet: bool) -> float:
        now = self.mono()
        candidates = [self.next_sync_at]
        if not quiet:
            d = self.nav.next_deadline(now)
            if d is not None:
                candidates.append(d)
        cur = self.nav.current()
        if cur and has_clock(cur[1].overlays):  # ticks continue through quiet hours
            t = self.local_now()
            candidates.append(now + 60 - t.second - t.microsecond / 1e6 + 0.05)
        return min(max(min(candidates) - now, 0.5), 3600.0)

    def boot(self) -> None:
        """Resume from the cached manifest so the frame works offline right away."""
        if self.state.manifest and self.state.manifest.get("claimed"):
            self._apply(self.state.manifest, prefer=(self.state.page_type, self.state.item_id))
            self.render(reason="boot", force_full=True)

    def step(self) -> None:
        """One pass of the loop, without waiting."""
        if self.mono() >= self.next_sync_at:
            self.do_sync()
        if self.quiet():
            self.render(reason="clock", clock_only=True)  # the clock keeps ticking silently overnight
        else:
            self.nav.tick(self.mono())
            self.render()

    def run(self) -> None:
        log.info("paperframe agent %s starting (server %s)", __version__, self.cfg.server_url)
        self.boot()
        while self.running:
            self.step()
            try:
                event = self.events.get(timeout=self.next_wake(self.quiet()))
            except queue.Empty:
                continue
            self.handle(event)
        log.info("agent stopped")
