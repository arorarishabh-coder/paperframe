"""Main loop: register → sync → cache → navigate → draw → ack, with offline and quiet-hours handling."""

from __future__ import annotations

import collections
import logging
import queue
import time
import uuid
from datetime import datetime, timezone, tzinfo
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
from .netstatus import CMD_RESULTS_DIR, RESULTS_DIR, ROOT_COMMANDS, read_command_results, read_results, read_status, write_command, write_request
from .overlay import apply_overlays, clock_region, has_clock
from .quiet import in_quiet_hours
from .story import StoryListener
from .wake import WakeListener
from .refresh import RefreshPolicy
from .screens import claim_screen, message_screen, wifi_setup_screen
from .state import StateStore

log = logging.getLogger(__name__)

UNCLAIMED_POLL_SEC = 10
MIN_POLL_SEC = 10  # the server asks for 20 s (a story started from the phone opens quickly); 304s are tiny
MAX_BACKOFF_SEC = 120  # back online → in sync within 2 minutes (was 30)
OFFLINE_AFTER_SEC = 600  # syncs failing for 10 minutes → "Offline since …" on the glass
NET_CHECK_SEC = 30  # how often netd's status (setup mode) is looked at
LAST_OK_SAVE_SEC = 1800  # persist "last in touch" at most this often (SD-card wear)
NTP_FLAG = Path("/run/systemd/timesync/synchronized")  # timesyncd: synced since this boot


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
        ntp_synced: Callable[[], bool] | None = None,
        net_status: Callable[[], dict[str, Any]] | None = None,
        story_listener: Any = None,
        wake_listener: Any = None,
    ):
        self.cfg = cfg
        self.display = display
        self.store = StateStore(cfg.state_dir)
        self.state = self.store.load()
        self.cache = ImageCache(cfg.state_dir / "cache", cfg.width, cfg.height)
        self.wall = wallclock or (lambda tz: datetime.now(tz))
        self.api = api or Api(cfg.server_url, self.state.token)
        self.api.token = self.state.token
        self.events: queue.Queue[str] = events or queue.Queue()
        self.mono = monotonic
        self.api.mono = self.mono
        self.ntp_synced = ntp_synced or NTP_FLAG.exists
        self.net_status = net_status or read_status
        self.requests_dir = cfg.state_dir / "wifi-requests"
        self.results_dir = RESULTS_DIR
        self.commands_dir = cfg.state_dir / "commands"
        self.cmd_results_dir = CMD_RESULTS_DIR
        # Time: the Pi has no battery clock, so after a boot without internet its clock is wrong.
        # It's trusted once NTP has synced this boot; until then, time = the server's Date anchored
        # to the monotonic clock (so nothing that changes the wall clock can make it wrong twice).
        self.server_anchor: float | None = None  # server epoch − monotonic at the last answer
        # Connection: when the server last answered (monotonic), and as a wall time for the badge.
        self.boot_mono = self.mono()
        self.last_ok_mono: float | None = None
        self.last_ok_epoch: float | None = None
        self.last_ok_saved = 0.0
        # 0.2.4: the frame talks to the server once a day, so "offline" means a sync is failing
        # (monotonic time of the first failure), not "no answer for 10 minutes".
        self.failing_since: float | None = None
        self.net: dict[str, Any] = {}
        self.next_net_check = 0.0
        self.reported_net: dict[str, Any] | None = None  # last connection report sent to the server
        self.ring = ring
        self.nav = Navigator()
        self.policy = RefreshPolicy()
        self.config: dict[str, Any] = {}
        self.tz: tzinfo = self._tz(None)
        self.on_glass: tuple[Any, str | None] | None = None  # (content key, clock minute)
        self.next_sync_at = 0.0
        self.backoff = 0.0
        self.running = True
        # Story time: a waiting request follows the phone's page turns (see story.py).
        # Sync now: one idle Supabase Realtime line; a "sync" signal makes the frame check in (see wake.py).
        self.wake = wake_listener or WakeListener(self.events)
        self.story = story_listener or StoryListener(cfg.server_url, lambda: self.state.token, self.events, quiet=lambda: bool(getattr(self.wake, "available", False)))
        # 0.2.6: page turns come over the same line; a line that comes back mid-story catches up with one sync.
        self.wake.on_story = self.story.on_turn if hasattr(self.story, "on_turn") else None
        self.wake.on_up = self._line_up
        self.wake.on_down = lambda: getattr(self.story, "reselect", lambda: None)()

    def _line_up(self) -> None:
        """The quiet line joined: a story switches to it and catches up on turns it may have missed."""
        if getattr(self.story, "active", False):
            getattr(self.story, "reselect", lambda: None)()
            self.wake.request_sync()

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
        if self.ntp_synced() or self.server_anchor is None:
            return self.wall(self.tz)
        return datetime.fromtimestamp(self.server_anchor + self.mono(), self.tz)

    def time_ok(self) -> bool:
        return self.ntp_synced() or self.server_anchor is not None

    def _note_server_time(self) -> None:
        """After a server answer: anchor the time to the server's Date (used while NTP hasn't synced)."""
        st = self.api.server_epoch
        if not st:
            return
        server, mono = st
        anchor = server - mono
        if self.server_anchor is None and not self.ntp_synced():
            skew = server - self.wall(timezone.utc).timestamp() + (self.mono() - mono)
            if abs(skew) > 5:
                log.info("clock off by %ds without NTP; using the server's time", round(skew))
        self.server_anchor = anchor

    def _note_online(self) -> None:
        now = self.mono()
        self.last_ok_mono = now
        self.last_ok_epoch = self.local_now().timestamp() if self.time_ok() else None
        if self.last_ok_epoch and now - self.last_ok_saved >= LAST_OK_SAVE_SEC:
            self.state.extra["last_ok_epoch"] = self.last_ok_epoch  # so a reboot can still say "since 11:10 AM"
            self._save()
            self.last_ok_saved = now

    def offline_label(self) -> str | None:
        """ "Offline since 11:10 AM" once syncs have been failing for OFFLINE_AFTER_SEC."""
        if self.failing_since is None or self.mono() - self.failing_since < OFFLINE_AFTER_SEC:
            return None
        if self.net.get("state") == "no_internet":
            return "Wi-Fi has no internet"
        epoch = self.last_ok_epoch or self.state.extra.get("last_ok_epoch")
        if not epoch or not self.time_ok():
            return "Offline"
        since = datetime.fromtimestamp(float(epoch), self.tz)
        hm = f"{since.hour % 12 or 12}:{since.minute:02d} {'AM' if since.hour < 12 else 'PM'}"
        return f"Offline since {hm}" if since.date() == self.local_now().date() else f"Offline since {since:%a} {hm}"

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
        config = manifest.get("config") or {}
        self._run_commands(config.pop("commands", None) or [])
        handled = set(self.state.extra.get("wifi_reported", [])) | {r["id"] for r in read_results(self.results_dir)}
        for req in config.pop("wifi_add", None) or []:  # popped: the manifest is saved to the SD card
            if isinstance(req, dict) and req.get("id") not in handled:
                write_request(self.requests_dir, req)
        self.state.claim_code = None
        # Saved to the SD card without the Sync-now topic (it arrives again with every sync).
        self.state.manifest = {**manifest, "config": {k: v for k, v in config.items() if k != "wake"}}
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
        story = self.config.get("story")
        self.wake.follow(self.config.get("wake"))  # first: the story listener asks whether the line is there
        self.story.follow(story if isinstance(story, dict) else None)

    def _ack(self, page: str, item_id: str, etag: str) -> bool:
        payload = {
            "page": page,
            "item_id": item_id,
            "etag": etag,
            "battery": None,
            "agent_version": __version__,
            "log_tail": self.ring.tail() if self.ring else "",
            # Wi-Fi health for the app (no passwords), and results of networks the app sent.
            "net": {k: self.net.get(k) for k in ("state", "ssid", "signal", "known", "power") if k in self.net} or None,
            "time_ok": self.time_ok(),
            "wifi_results": self._new_results(),
            "command_results": self._new_command_results(),
            "health": self._health(),
        }
        try:
            self.api.ack(payload)
        except Unauthorized:
            self.next_sync_at = 0  # the next sync re-registers
            return False
        except ApiError as e:
            log.debug("ack failed: %s", e)
            return False
        # Only now are the results delivered: never lose one to a failed ack.
        done = self.state.extra.setdefault("wifi_reported", [])
        for r in payload["wifi_results"]:
            done.append(r["id"])
        cdone = self.state.extra.setdefault("cmd_reported", [])
        for r in payload["command_results"]:
            cdone.append(r["id"])
        if payload["wifi_results"] or payload["command_results"]:
            del done[:-50]
            del cdone[:-50]
            self.state.extra["cmd_local"] = [r for r in self.state.extra.get("cmd_local", []) if r["id"] not in cdone]
            self._save()
        return True

    def _new_command_results(self) -> list[dict[str, Any]]:
        done = set(self.state.extra.get("cmd_reported", []))
        mine = [r for r in self.state.extra.get("cmd_local", []) if r["id"] not in done]
        return mine + [r for r in read_command_results(self.cmd_results_dir) if r["id"] not in done]

    def _health(self) -> dict[str, Any]:
        up = None
        try:
            up = float(Path("/proc/uptime").read_text().split()[0])
        except (OSError, ValueError, IndexError):
            pass
        actions = self.net.get("actions")
        return {"uptime_s": up, "netd": None if actions is None else ("on" if actions else "observe"), "update": self.net.get("update")}

    # ------------------------------------------------------------------ remote commands
    def _run_commands(self, commands: list[Any]) -> None:
        """Commands from the app, once each (by id). Root ones go to netd; the rest run here."""
        seen = self.state.extra.setdefault("cmd_seen", [])
        for c in commands:
            if not isinstance(c, dict) or not isinstance(c.get("id"), str) or c["id"] in seen:
                continue
            cid, kind = c["id"], c.get("kind")
            seen.append(cid)
            del seen[:-50]
            log.info("remote command: %s", kind)
            if kind in ROOT_COMMANDS:
                write_command(self.commands_dir, c)  # netd answers in its results dir
                continue
            ok, result = True, None
            if kind == "refresh":
                self.next_sync_at = 0
                self.on_glass = None  # forces a clean full redraw
                result = "redrawn"
            elif kind == "send_logs":
                result = "log sent"
            elif kind == "restart":
                result = "restarting"
                self.running = False  # systemd starts the agent again (Restart=always)
            else:
                ok, result = False, "this frame's software doesn't know that command; update it first"
            self.state.extra.setdefault("cmd_local", []).append({"id": cid, "ok": ok, "result": result})
        self._save()

    def _new_results(self) -> list[dict[str, Any]]:
        done = set(self.state.extra.get("wifi_reported", []))
        return [r for r in read_results(self.results_dir) if r["id"] not in done]

    def _report_if_needed(self) -> None:
        """One report per sync (0.2.4: page changes no longer report): what's on the glass, health,
        Wi-Fi and command results. With once-a-day syncs that's one ack a day."""
        if self.state.page_type and self.on_glass and self.on_glass[0][0] == "page":
            self.reported_net = {k: self.net.get(k) for k in ("state", "ssid", "known", "power")}
            key = self.on_glass[0]
            self._ack(str(key[1]), str(key[2]), str(key[3]))

    def _poll_interval(self) -> float:
        if self.state.manifest is None:
            return UNCLAIMED_POLL_SEC
        return max(MIN_POLL_SEC, float(self.config.get("poll_sec", 300)))

    def do_sync(self) -> None:
        try:
            self.sync_once()
            self._note_server_time()
            self._note_online()
            self._report_if_needed()
            self.backoff = 0
            self.failing_since = None
            self.next_sync_at = self.mono() + self._poll_interval()
        except ApiError as e:
            if self.failing_since is None:
                self.failing_since = self.mono()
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
        clock_ok = self.time_ok()
        badge = self.offline_label()
        minute = (now.strftime("%Y-%m-%d %H:%M") if clock_ok else "--") if has_clock(item.overlays) else None
        key = ("page", page.type, item.id, item.etag)
        look = (minute, badge)
        if not force_full and self.on_glass == (key, look):
            return False

        content_changed = self.on_glass is None or self.on_glass[0] != key
        badge_changed = self.on_glass is not None and (self.on_glass[1] or (None, None))[1] != badge
        if clock_only and content_changed:
            return False
        if self.on_glass is None or self.on_glass[0][0] != "page":
            force_full = True  # leaving a system screen (claim/offline): start from a clean panel
        try:
            base = self.cache.get(item.etag)
        except (OSError, InvalidImage) as e:
            log.error("cached bitmap for %s/%s unreadable: %s", page.type, item.id, e)
            return False
        image = apply_overlays(base, item.overlays, now, clock_ok=clock_ok, badge=badge)
        full = self.policy.decide("content" if content_changed else "overlay", force_full, allow_full=not clock_only)
        if not self.display.supports_partial:
            full = True
        # A clock-only change refreshes just the clock window: no flash, and the grey page around it stays.
        region = None if content_changed or badge_changed else clock_region(item.overlays, self.cfg.width)
        did_full = self.display.show(image, partial=not full, region=region)
        if did_full and not full:
            self.policy.note_full()  # the display upgraded it (grey page): don't stack a ghost-clearing flash on top
        full = did_full
        self.on_glass = (key, look)
        log.info("showing %s/%s (%s, %s refresh)", page.type, item.id, reason, "full" if full else "partial")

        if content_changed:
            self.state.page_type, self.state.item_id = page.type, item.id
            if page.type != "story":  # story turns: no SD write between pages
                self._save()  # only on content changes: avoid SD-card writes every minute
            # 0.2.4: no ack here. The server hears what's on the glass once per sync (_report_if_needed).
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
        elif event == "story":
            item = self.story.latest()
            if item and self.nav.show_item("story", item, now):
                self.render(reason="story")  # a fast partial flip; every few turns a clean full refresh
            return
        elif event == "sync_now":
            self.next_sync_at = 0
        elif event == "quit":
            self.running = False
        if moved:
            self.render(reason="button")  # buttons work during quiet hours too

    def next_wake(self, quiet: bool) -> float:
        now = self.mono()
        candidates = [self.next_sync_at, self.next_net_check]
        if self.failing_since is not None and now < self.failing_since + OFFLINE_AFTER_SEC:
            candidates.append(self.failing_since + OFFLINE_AFTER_SEC + 0.5)  # the badge appears on time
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

    def check_net(self) -> bool:
        """Read netd's state. In setup mode the glass shows how to connect; returns True then."""
        if self.mono() >= self.next_net_check:
            self.net = self.net_status()
            self.next_net_check = self.mono() + NET_CHECK_SEC
        if self.net.get("state") != "setup":
            return False
        self._show_screen(
            ("setup", self.net.get("setup_ssid"), self.net.get("setup_password"), self.net.get("error")),
            wifi_setup_screen(str(self.net.get("setup_ssid") or "Paperframe"), str(self.net.get("setup_password") or ""), self.net.get("error"), self.cfg.width, self.cfg.height),
        )
        return True

    def step(self) -> None:
        """One pass of the loop, without waiting."""
        if self.check_net():
            return  # setup mode: netd owns Wi-Fi; pages come back (full refresh) once it's connected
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
