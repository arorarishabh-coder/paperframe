"""paperframe-netd: keeps the frame on Wi-Fi (runs as root; the agent can't touch networking).

Every TICK_SEC:
  * online: associated with a Wi-Fi network and the Paperframe server answers.
  * no_internet: on Wi-Fi but the server doesn't answer (router or ISP down). Never starts setup:
    the frame stays on the network and keeps retrying.
  * offline: not on any Wi-Fi. After RADIO_CYCLE_SEC the Wi-Fi radio is restarted once (fixes the
    Pi 3 driver getting stuck). **Setup mode** starts only when needed: the frame knows no network
    (SETUP_NO_KNOWN_SEC), none of its networks has been in range for SETUP_UNSEEN_SEC (moved), or
    one is in range but won't connect for SETUP_STUCK_SEC (password changed). A router rebooting
    after a power cut (a few minutes) never triggers it.
  * setup: the frame runs its own network "Paperframe-XXXX" (password shown on the glass) with a
    captive page at http://10.42.0.1 to pick a network and enter its password. Every
    RETRY_KNOWN_SEC it looks for its known networks again, never while a phone is connected.

Observe mode (the default until /etc/paperframe/netd.toml says `actions = true`): nothing
disruptive happens (no radio restarts, hotspot, clock changes or reboots); netd only reports what
it would do. Changes to the frame's behaviour are approved on the glass first (CLAUDE.md).

Also: Wi-Fi power saving off (a common cause of Pi drop-outs), the system clock set from the
server when NTP hasn't synced, networks sent from the app added without disconnecting, and a
reboot (at most every REBOOT_EVERY_SEC) if the Wi-Fi device itself disappears.
Nothing here logs a Wi-Fi password.
"""

from __future__ import annotations

import html
import json
import logging
import os
import re
import secrets
import stat
import subprocess
import threading
import time
import tomllib
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass, field
from email.utils import parsedate_to_datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any, Callable

from .netstatus import valid_psk, valid_ssid

log = logging.getLogger("paperframe.netd")

TICK_SEC = 15
RADIO_CYCLE_SEC = 90
SCAN_EVERY_SEC = 60  # while offline: look for saved networks in range
SETUP_NO_KNOWN_SEC = 60  # knows no network at all (new frame, or after a reset): setup almost at once
SETUP_UNSEEN_SEC = 900  # none of its networks in range for 15 min: moved, or the router is gone
SETUP_STUCK_SEC = 1800  # a saved network is in range but won't connect for 30 min (password changed?)
RETRY_KNOWN_SEC = 300  # in setup: look for saved networks again (never while a phone is connected)
HOTSPOT_RETRY_SEC = 300
# While offline with a saved network in range, ask NetworkManager to join it ourselves. NM gives up on
# a network after one failed handshake ("no-secrets") and never auto-retries it, so without this one
# bad handshake (seen 2026-10-05: router RSNXE mismatch) keeps the frame offline until a reboot.
REJOIN_AFTER_SEC = 45  # let NM's own reconnect (a rekey, a roam) finish first
REJOIN_FAST_SEC = 60  # first 10 minutes offline
REJOIN_SLOW_SEC = 180  # after that
REACH_EVERY_SEC = 24 * 3600  # 0.2.4: once a day while it answers (every tick while it doesn't)
REBOOT_EVERY_SEC = 6 * 3600
SETUP_CON = "paperframe-setup"
SETUP_IP = "10.42.0.1"
IFACE = "wlan0"
PSK_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789"  # no l/1/o/0: read off the glass, typed on a phone

STATUS = Path("/run/paperframe/net.json")
RESULTS_DIR = Path("/run/paperframe/wifi-results")
NETD_CONFIG = Path("/etc/paperframe/netd.toml")
STATE_DIR = Path("/var/lib/paperframe-net")
REQUESTS_DIR = Path("/var/lib/paperframe/wifi-requests")
COMMANDS_DIR = Path("/var/lib/paperframe/commands")
CMD_RESULTS_DIR = Path("/var/lib/paperframe-net/command-results")
AGENT_CONFIG = Path("/etc/paperframe/agent.toml")


def split_terse(line: str) -> list[str]:
    """nmcli -t output: fields split on ':' with '\\:' and '\\\\' escaped."""
    out, cur, i = [], "", 0
    while i < len(line):
        c = line[i]
        if c == "\\" and i + 1 < len(line):
            cur += line[i + 1]
            i += 2
            continue
        if c == ":":
            out.append(cur)
            cur = ""
        else:
            cur += c
        i += 1
    out.append(cur)
    return out


class Nmcli:
    """The few NetworkManager operations netd needs. Swapped for a fake in tests."""

    def __init__(self, run: Callable[..., subprocess.CompletedProcess] = subprocess.run):
        self._run = run

    def _nm(self, *args: str, timeout: float = 30) -> subprocess.CompletedProcess:
        try:
            return self._run(["nmcli", *args], capture_output=True, text=True, timeout=timeout, check=False)
        except subprocess.TimeoutExpired:  # a hung nmcli counts as a failure, never an exception
            return subprocess.CompletedProcess(["nmcli", *args], 124, stdout="", stderr="timed out")

    def ok(self, *args: str, timeout: float = 30) -> bool:
        return self._nm(*args, timeout=timeout).returncode == 0

    def device(self) -> tuple[str, str] | None:
        """(state, connection) of wlan0, or None if the Wi-Fi device is missing."""
        r = self._nm("-t", "-f", "DEVICE,TYPE,STATE,CONNECTION", "device")
        for line in r.stdout.splitlines():
            f = split_terse(line)
            if len(f) >= 4 and f[0] == IFACE:
                return f[2], f[3]
        return None

    def visible(self, rescan: bool = True) -> list[tuple[str, int, bool]]:
        """(ssid, signal %, in use) of networks in range, strongest first, de-duplicated."""
        r = self._nm("-t", "-f", "IN-USE,SSID,SIGNAL", "device", "wifi", "list", "--rescan", "yes" if rescan else "no", timeout=40)
        best: dict[str, tuple[int, bool]] = {}
        for line in r.stdout.splitlines():
            f = split_terse(line)
            if len(f) < 3 or not f[1]:
                continue
            sig = int(f[2]) if f[2].isdigit() else 0
            inuse = f[0].strip() == "*"
            if f[1] not in best or sig > best[f[1]][0]:
                best[f[1]] = (sig, inuse or best.get(f[1], (0, False))[1])
        return sorted(((s, v[0], v[1]) for s, v in best.items()), key=lambda x: -x[1])

    def known(self) -> dict[str, str]:
        """Saved Wi-Fi profiles: ssid → connection name (the setup hotspot excluded)."""
        r = self._nm("-t", "-f", "NAME,TYPE", "connection", "show")
        out: dict[str, str] = {}
        for line in r.stdout.splitlines():
            f = split_terse(line)
            if len(f) >= 2 and f[1] == "802-11-wireless" and f[0] != SETUP_CON:
                ssid = self._nm("-g", "802-11-wireless.ssid", "connection", "show", f[0]).stdout.strip()
                if ssid:
                    out[ssid] = f[0]
        return out

    def powersave_off(self, names: list[str]) -> None:
        for n in names:
            self.ok("connection", "modify", n, "802-11-wireless.powersave", "2")
        self._run(["iw", "dev", IFACE, "set", "power_save", "off"], capture_output=True, text=True, timeout=10, check=False)

    def radio_cycle(self) -> None:
        self.ok("radio", "wifi", "off")
        time.sleep(3)
        self.ok("radio", "wifi", "on")

    def up(self, name: str) -> bool:
        return self.ok("--wait", "30", "connection", "up", name, timeout=45)

    def stations(self) -> int:
        """Phones connected to the setup hotspot right now."""
        r = self._run(["iw", "dev", IFACE, "station", "dump"], capture_output=True, text=True, timeout=10, check=False)
        return sum(1 for line in (r.stdout or "").splitlines() if line.startswith("Station "))

    def connect(self, ssid: str, psk: str, hidden: bool = False) -> tuple[bool, str]:
        """Join a network the user picked; the password goes to nmcli as an argument, never a log."""
        args = ["--wait", "40", "device", "wifi", "connect", ssid, "ifname", IFACE]
        if psk:
            args += ["password", psk]
        if hidden:
            args += ["hidden", "yes"]  # typed by hand: it may not broadcast its name
        r = self._nm(*args, timeout=60)
        if r.returncode == 0:
            return True, ""
        err = (r.stderr or r.stdout or "").lower()
        if "secrets were required" in err or "password" in err or "802-1x" in err:
            return False, f'Couldn\'t join "{ssid}". Check the password and try again.'
        if "no network with ssid" in err:
            return False, f'"{ssid}" isn\'t in range. Move closer or check the name.'
        return False, f'Couldn\'t join "{ssid}". Try again.'

    def add_profile(self, ssid: str, psk: str) -> tuple[bool, str]:
        """Save a network for later (moving house): added, not activated."""
        name = f"pf-{ssid}"[:60]
        self.ok("connection", "delete", "id", name)
        args = ["connection", "add", "type", "wifi", "ifname", IFACE, "con-name", name, "ssid", ssid, "connection.autoconnect", "yes", "802-11-wireless.powersave", "2"]
        if psk:
            args += ["wifi-sec.key-mgmt", "wpa-psk", "wifi-sec.psk", psk]
        r = self._nm(*args)
        return (True, "") if r.returncode == 0 else (False, "The frame couldn't save that network.")

    def start_hotspot(self, ssid: str, psk: str) -> bool:
        # Built by hand rather than `nmcli device wifi hotspot`: the Pi 3's BCM43430 rejects that
        # profile's keys ("key setting validation failed", 2026-10-05). Plain WPA2-PSK/CCMP, no PMF.
        self.ok("connection", "delete", "id", SETUP_CON)
        if not self.ok(
            "connection", "add", "type", "wifi", "ifname", IFACE, "con-name", SETUP_CON, "ssid", ssid,
            "connection.autoconnect", "no", "802-11-wireless.mode", "ap", "802-11-wireless.band", "bg",
            "802-11-wireless.channel", "6", "802-11-wireless.powersave", "2",
            "ipv4.method", "shared", "ipv6.method", "disabled",  # NM's shared mode serves 10.42.0.1
            "wifi-sec.key-mgmt", "wpa-psk", "wifi-sec.proto", "rsn", "wifi-sec.pairwise", "ccmp",
            "wifi-sec.group", "ccmp", "wifi-sec.pmf", "disable", "wifi-sec.psk", psk,
        ):
            return False
        if self.ok("--wait", "30", "connection", "up", SETUP_CON, timeout=45):
            return True
        self.ok("connection", "down", SETUP_CON)  # never leave a half-started access point behind
        return False

    def stop_hotspot(self) -> None:
        self.ok("connection", "down", SETUP_CON)


def server_url() -> str:
    try:
        return str(tomllib.loads(AGENT_CONFIG.read_text(encoding="utf-8")).get("server_url", "")).rstrip("/")
    except (OSError, ValueError):
        return ""


def reach_server(url: str) -> float | None:
    """The server's time (epoch) if it answers at all, else None. Any HTTP status counts as reachable."""
    if not url:
        return None
    try:
        with urllib.request.urlopen(urllib.request.Request(url + "/api/device/sync", method="GET"), timeout=10) as r:
            date = r.headers.get("Date")
    except urllib.error.HTTPError as e:  # 401 without a token: the server is there
        date = e.headers.get("Date") if e.headers else None
    except (urllib.error.URLError, OSError, ValueError):
        return None
    try:
        return parsedate_to_datetime(date).timestamp() if date else time.time()
    except (TypeError, ValueError):
        return time.time()


@dataclass
class NetD:
    nm: Nmcli
    reach: Callable[[], float | None]
    actions: bool = False  # observe-only until enabled in /etc/paperframe/netd.toml (on-glass rule)
    ntp_synced: Callable[[], bool] = lambda: Path("/run/systemd/timesync/synchronized").exists()
    set_clock: Callable[[float], None] = lambda t: None
    power: Callable[[], str | None] = lambda: None  # "Weak power supply" when the Pi saw undervoltage
    reboot: Callable[[], None] = lambda: None
    sleep: Callable[[float], None] = time.sleep
    mono: Callable[[], float] = time.monotonic
    status_path: Path = STATUS
    results_dir: Path = RESULTS_DIR
    state_dir: Path = STATE_DIR
    requests_dir: Path = REQUESTS_DIR
    commands_dir: Path = COMMANDS_DIR
    cmd_results_dir: Path = CMD_RESULTS_DIR
    updater: Any = None  # updater.Updater on the device; None in most tests
    exit_requested: bool = False
    hw_suffix: str = "0000"
    state: str = "starting"
    offline_since: float | None = None
    known_seen: float | None = None  # last time a saved network was in range while offline
    radio_cycled: bool = False
    last_scan: float = -1e9
    last_reach: float = -1e9
    reach_ok: bool = False
    setup_started: float = 0.0
    last_known_try: float = 0.0
    last_submit: float = -1e9
    last_rejoin: float = -1e9
    hotspot_failed_at: float = -1e9
    error: str | None = None
    pending: tuple[str, str] | None = None  # (ssid, password) submitted on the setup page
    scan_cache: list[tuple[str, int, bool]] = field(default_factory=list)
    ssid: str | None = None
    signal: int | None = None
    known_ssids: list[str] = field(default_factory=list)
    missing_since: float | None = None
    would: str | None = None  # observe mode: what netd would have done (shown in the app)
    lock: threading.Lock = field(default_factory=threading.Lock)

    # ---------------------------------------------------------------- setup network identity
    @property
    def setup_ssid(self) -> str:
        return f"Paperframe-{self.hw_suffix.upper()}"

    @property
    def setup_password(self) -> str:
        p = self.state_dir / "setup_psk"
        try:
            v = p.read_text().strip()
            if len(v) == 8:
                return v
        except OSError:
            pass
        v = "".join(secrets.choice(PSK_ALPHABET) for _ in range(8))
        self.state_dir.mkdir(parents=True, exist_ok=True)
        p.write_text(v)
        os.chmod(p, 0o600)
        return v

    def _act(self, what: str) -> bool:
        """Every disruptive action goes through here: in observe mode it's only recorded."""
        if self.actions:
            return True
        if self.would != what:
            log.info("observe mode: would %s", what)
        self.would = what
        return False

    # ---------------------------------------------------------------- one pass
    def tick(self) -> None:
        now = self.mono()
        self.apply_requests()
        self.apply_commands()
        if self.exit_requested:
            return
        if self.state == "setup":
            self._setup_tick(now)
        else:
            self._normal_tick(now)
        self.write_status()

    def _normal_tick(self, now: float) -> None:
        dev = self.nm.device()
        if dev is None:
            self.state = "offline"
            self.missing_since = self.missing_since or now
            if now - self.missing_since > 300:
                self._maybe_reboot("Wi-Fi device missing")
            return
        self.missing_since = None
        dev_state, con = dev
        on_wifi = dev_state.startswith("connected") and con not in ("", "--", SETUP_CON)
        if on_wifi:
            # The server is checked every REACH_EVERY_SEC while online (each check is a request), every tick otherwise.
            if not self.reach_ok or now - self.last_reach >= REACH_EVERY_SEC:
                server_time = self.reach()
                self.last_reach, self.reach_ok = now, server_time is not None
                if server_time is not None and not self.ntp_synced() and abs(server_time - time.time()) > 10 and self._act("set the clock from the server"):
                    log.info("setting the clock from the server (NTP not synced)")
                    self.set_clock(server_time)
            vis = self.nm.visible(rescan=False)
            cur = next(((s, sig) for s, sig, inuse in vis if inuse), None)
            self.ssid, self.signal = (cur[0], cur[1]) if cur else (con, None)
            self.offline_since, self.known_seen, self.radio_cycled = None, None, False
            self.state = "online" if self.reach_ok else "no_internet"  # no internet: stay; the router/ISP comes back
            if self.reach_ok:
                self.error = None
            return

        self.ssid, self.signal, self.reach_ok = None, None, False
        self.state = "offline"
        if self.offline_since is None:
            self.offline_since = self.known_seen = now
        down = now - self.offline_since
        if now - self.last_scan >= SCAN_EVERY_SEC:
            self.last_scan = now
            known = self.nm.known()
            self.scan_cache = self.nm.visible(rescan=True)
            if any(s in known for s, _, _ in self.scan_cache):
                self.known_seen = now
            if not known:
                self.known_seen = None  # a frame that knows no network goes to setup quickly
            in_range = [s for s, _, _ in self.scan_cache if s in known]  # strongest first
            every = REJOIN_FAST_SEC if down < 600 else REJOIN_SLOW_SEC
            nm_trying = dev_state.startswith("connecting")
            if in_range and not nm_trying and down >= REJOIN_AFTER_SEC and now - self.last_rejoin >= every and self._act("rejoin a saved network"):
                self.last_rejoin = now
                # One network per try (the strongest), so a tick never blocks for minutes.
                if self.nm.up(known[in_range[0]]):
                    log.info("rejoined a saved network after %ds offline", int(down))
                    self._back_online()
                    return
        if down >= RADIO_CYCLE_SEC and not self.radio_cycled and self._act("restart the Wi-Fi radio"):
            log.info("no Wi-Fi for %ds: restarting the radio", int(down))
            self.nm.radio_cycle()
            self.radio_cycled = True
        knows_none = self.known_seen is None
        unseen = now - (self.known_seen or self.offline_since)
        # Setup only when it's really needed: no saved network at all (1 min), none of them in range
        # (15 min: moved, or the router is gone), or one in range that won't connect (30 min).
        if (knows_none and down >= SETUP_NO_KNOWN_SEC) or unseen >= SETUP_UNSEEN_SEC or down >= SETUP_STUCK_SEC:
            if now - self.hotspot_failed_at >= HOTSPOT_RETRY_SEC and self._act("start the Wi-Fi setup network"):
                self.start_setup(now)

    def start_setup(self, now: float, error: str | None = None) -> None:
        if not self.scan_cache or now - self.last_scan > 60:
            self.scan_cache = self.nm.visible(rescan=True)  # scan before the radio becomes an access point
            self.last_scan = now
        if self.nm.start_hotspot(self.setup_ssid, self.setup_password):
            log.info("setup mode: hotspot %s", self.setup_ssid)
            self.state, self.setup_started, self.last_known_try, self.error = "setup", now, now, error
        else:
            self.hotspot_failed_at = now
            log.warning("couldn't start the setup hotspot; retrying in %ds", HOTSPOT_RETRY_SEC)

    def _back_online(self) -> None:
        self.state, self.offline_since, self.known_seen, self.radio_cycled, self.error = "online", None, None, False, None
        self.reach_ok, self.last_reach = False, -1e9  # check the server on the next tick

    def _setup_tick(self, now: float) -> None:
        with self.lock:
            pending, self.pending = self.pending, None
        if pending:
            ssid, psk = pending
            before = self.nm.known()
            hidden = ssid not in {s for s, _, _ in self.scan_cache}
            self.nm.stop_hotspot()
            self.sleep(5)  # the Pi 3 radio needs a moment after leaving access-point mode
            ok, err = self.nm.connect(ssid, psk, hidden=hidden)
            if ok:
                log.info("joined the network picked on the setup page")
                self.nm.powersave_off(list(self.nm.known().values()))
                self._back_online()
                return
            if ssid not in before:
                self.nm.ok("connection", "delete", "id", ssid)  # don't keep retrying a wrong password
            self.start_setup(now, err)
            return
        # Look for the frame's known networks again (a router back after a power cut) — but never
        # while a phone is on the setup network or someone just used the page.
        busy = self.nm.stations() > 0 or now - self.last_submit < 300
        if now - self.last_known_try >= RETRY_KNOWN_SEC and not busy:
            self.last_known_try = now
            known = self.nm.known()
            if known:
                self.nm.stop_hotspot()
                self.sleep(5)
                self.scan_cache = self.nm.visible(rescan=True)
                self.last_scan = now
                for s in [s for s, _, _ in self.scan_cache if s in known]:
                    if self.nm.up(known[s]):
                        log.info("a known network is back; leaving setup mode")
                        self._back_online()
                        return
                self.start_setup(now, self.error)

    def submit(self, ssid: str, psk: str) -> str | None:
        """From the setup page. Returns an error to show, or None when accepted."""
        if not valid_ssid(ssid):
            return "Pick a network or type its name."
        if not valid_psk(psk):
            return "Wi-Fi passwords are 8 to 63 characters."
        with self.lock:
            self.pending = (ssid, psk)
            self.last_submit = self.mono()
        return None

    # ---------------------------------------------------------------- files from the agent
    def _take_files(self, folder: Path) -> list[tuple[str, dict[str, Any] | None]]:
        """Read and delete the agent's queued files without trusting its folder: no symlinks are
        followed, only regular `<uuid>.json` files are opened, all relative to one opened directory."""
        out: list[tuple[str, dict[str, Any] | None]] = []
        try:
            st = os.lstat(folder)
        except OSError:
            return out
        if not stat.S_ISDIR(st.st_mode):
            log.warning("%s isn't a plain directory; ignoring it", folder.name)
            return out
        if os.name == "nt":  # dev machines only (Windows can't open a directory): same checks by path
            for p in sorted(folder.iterdir()):
                if not re.fullmatch(r"[0-9a-f-]{36}\.json", p.name) or p.is_symlink() or not p.is_file():
                    continue
                try:
                    data = json.loads(p.read_text(encoding="utf-8")[:4096])
                except (OSError, ValueError):
                    data = None
                p.unlink(missing_ok=True)
                out.append((p.name[:-5], data if isinstance(data, dict) else None))
            return out
        try:
            dfd = os.open(folder, os.O_RDONLY | getattr(os, "O_DIRECTORY", 0) | getattr(os, "O_NOFOLLOW", 0))
        except OSError:
            return out
        try:
            for name in sorted(os.listdir(dfd)):
                if not re.fullmatch(r"[0-9a-f-]{36}\.json", name):
                    continue
                data = self._read_request(dfd, name)
                try:
                    os.unlink(name, dir_fd=dfd)  # may hold a password: gone before anything else happens
                except OSError:
                    pass
                out.append((name[:-5], data))
        finally:
            os.close(dfd)
        return out

    # ---------------------------------------------------------------- networks from the app
    def apply_requests(self) -> None:
        for rid, req in self._take_files(self.requests_dir):
            if req is None or str(req.get("id", "")) != rid:
                continue
            ssid, psk = req.get("ssid"), req.get("psk", "")
            ok, err = self.nm.add_profile(ssid, psk) if valid_ssid(ssid) and valid_psk(psk) else (False, "That network's name or password isn't valid.")
            self._write_result(rid, ok, err)
            log.info("saved a network from the app (%s)", "ok" if ok else "failed")
        self._prune_results()

    # ---------------------------------------------------------------- remote commands (owner's request)
    def apply_commands(self) -> None:
        """reboot / wifi_setup / update from the app. The owner asked for each one, so they run
        even in observe mode (observe mode only stops netd acting on its own)."""
        for cid, cmd in self._take_files(self.commands_dir):
            kind = (cmd or {}).get("kind") if cmd and str(cmd.get("id", "")) == cid else None
            if kind == "reboot":
                last = self._stamp("last_cmd_reboot")
                if time.time() - last < 600:
                    self._command_result(cid, False, "rebooted less than 10 minutes ago; try again shortly")
                    continue
                self._stamp("last_cmd_reboot", time.time())
                self._command_result(cid, True, "rebooted")
                log.warning("rebooting: asked from the app")
                self.reboot()
            elif kind == "wifi_setup":
                if self.state != "setup":
                    self.start_setup(self.mono())
                ok = self.state == "setup"
                self._command_result(cid, ok, "setup network is on" if ok else "couldn't start the setup network")
            elif kind == "update":
                if self.updater is None:
                    self._command_result(cid, False, "updates aren't available on this frame")
                    continue
                try:
                    ok, msg, restarting = self.updater.install(cid)
                except Exception as e:  # never leave the frame half-updated without saying so
                    ok, msg, restarting = False, f"update failed: {str(e)[:150]}", False
                if restarting:
                    self.exit_requested = True  # systemd restarts netd on the new code; it confirms or rolls back
                else:
                    self._command_result(cid, ok, msg)
                    self._remember_update(msg)
            else:
                self._command_result(cid, False, "unknown command")

    def _command_result(self, cid: str, ok: bool, msg: str) -> None:
        self.cmd_results_dir.mkdir(parents=True, exist_ok=True)
        os.chmod(self.cmd_results_dir, 0o755)
        tmp = self.cmd_results_dir / f".{cid}.tmp"
        tmp.write_text(json.dumps({"id": cid, "ok": ok, "result": msg}), encoding="utf-8")
        os.chmod(tmp, 0o644)
        os.replace(tmp, self.cmd_results_dir / f"{cid}.json")
        cutoff = time.time() - 7 * 86400
        for f in self.cmd_results_dir.glob("*.json"):
            try:
                if f.stat().st_mtime < cutoff:
                    f.unlink()
            except OSError:
                pass

    def _remember_update(self, msg: str) -> None:
        self.state_dir.mkdir(parents=True, exist_ok=True)
        (self.state_dir / "last-update.txt").write_text(msg[:200], encoding="utf-8")

    def _stamp(self, name: str, value: float | None = None) -> float:
        f = self.state_dir / name
        if value is not None:
            self.state_dir.mkdir(parents=True, exist_ok=True)
            f.write_text(str(value))
            return value
        try:
            return float(f.read_text())
        except (OSError, ValueError):
            return 0.0

    @staticmethod
    def _read_request(dfd: int, name: str) -> dict[str, Any] | None:
        try:
            fd = os.open(name, os.O_RDONLY | getattr(os, "O_NOFOLLOW", 0), dir_fd=dfd)
        except OSError:
            return None
        try:
            if not stat.S_ISREG(os.fstat(fd).st_mode):
                return None
            with os.fdopen(fd, "r", encoding="utf-8") as f:
                fd = -1
                data = json.loads(f.read(4096))
            return data if isinstance(data, dict) else None
        except (OSError, ValueError):
            return None
        finally:
            if fd != -1:
                os.close(fd)

    def _write_result(self, rid: str, ok: bool, err: str) -> None:
        self.results_dir.mkdir(parents=True, exist_ok=True)
        os.chmod(self.results_dir, 0o755)  # root-owned: the agent reads, only netd writes
        tmp = self.results_dir / f".{rid}.tmp"
        tmp.write_text(json.dumps({"id": rid, "ok": ok, "error": err or None}), encoding="utf-8")
        os.chmod(tmp, 0o644)
        os.replace(tmp, self.results_dir / f"{rid}.json")

    def _prune_results(self) -> None:
        if not self.results_dir.exists():
            return
        cutoff = time.time() - 3600
        for p in self.results_dir.glob("*.json"):
            try:
                if p.stat().st_mtime < cutoff:
                    p.unlink()
            except OSError:
                pass

    # ---------------------------------------------------------------- reporting
    def write_status(self) -> None:
        known = list(self.nm.known().keys()) if self.state != "setup" else self.known_ssids
        self.known_ssids = known
        body: dict[str, Any] = {"state": self.state, "ssid": self.ssid, "signal": self.signal, "known": known[:20], "error": self.error, "power": self.power(), "actions": self.actions, "would": self.would, "update": self._last_update(), "updated": int(time.time())}
        if self.state == "setup":
            body.update(setup_ssid=self.setup_ssid, setup_password=self.setup_password)
        self.status_path.parent.mkdir(parents=True, exist_ok=True)
        tmp = self.status_path.with_suffix(".tmp")
        tmp.write_text(json.dumps(body), encoding="utf-8")
        os.chmod(tmp, 0o644)
        os.replace(tmp, self.status_path)

    def _last_update(self) -> str | None:
        try:
            return (self.state_dir / "last-update.txt").read_text(encoding="utf-8")[:200] or None
        except OSError:
            return None

    def _maybe_reboot(self, why: str) -> None:
        stamp = self.state_dir / "last_reboot"
        try:
            last = float(stamp.read_text())
        except (OSError, ValueError):
            last = 0.0
        if time.time() - last < REBOOT_EVERY_SEC or not self._act(f"reboot ({why})"):
            return
        self.state_dir.mkdir(parents=True, exist_ok=True)
        stamp.write_text(str(time.time()))
        log.warning("rebooting: %s", why)
        self.reboot()


# ---------------------------------------------------------------- the setup page (captive portal)
PAGE = """<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Paperframe Wi-Fi</title><style>
body{{font:17px/1.45 Georgia,serif;margin:0;background:#f3f1ec;color:#111}}main{{max-width:440px;margin:0 auto;padding:28px 18px}}
h1{{font-weight:400;font-size:28px;margin:0 0 6px}}p{{color:#444}}label{{display:block;margin:16px 0 6px;font-weight:600}}
select,input{{width:100%;box-sizing:border-box;font:inherit;padding:12px;border:1px solid #111;border-radius:6px;background:#fff}}
button{{margin-top:20px;width:100%;font:inherit;padding:14px;border:0;border-radius:6px;background:#111;color:#fff}}
.err{{border-left:3px solid #111;padding-left:10px;font-style:italic}}.ok{{font-style:italic}}
</style></head><body><main><h1>Paperframe Wi-Fi</h1>
<p>Choose the Wi-Fi network this frame should use. The frame will leave this setup network and connect.</p>
{message}
<form method="post" action="/connect">
<label for="ssid">Network</label><select id="ssid" name="ssid">{options}<option value="">Other (type below)</option></select>
<label for="other">Other network name</label><input id="other" name="other" autocomplete="off" placeholder="Only if it isn't listed">
<label for="psk">Password</label><input id="psk" name="psk" type="password" autocomplete="off">
<button type="submit">Connect</button></form></main></body></html>"""

DONE = """<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Connecting</title>
<style>body{font:17px/1.45 Georgia,serif;margin:0;background:#f3f1ec;color:#111}main{max-width:440px;margin:0 auto;padding:28px 18px}</style></head>
<body><main><h1 style="font-weight:400">Connecting…</h1><p>The frame is joining your Wi-Fi. This setup network will disappear; your phone goes back to its usual Wi-Fi.</p>
<p>If the password was wrong, the frame shows this setup network again in about a minute, with a message on the glass.</p></main></body></html>"""


def make_portal(netd: NetD) -> type[BaseHTTPRequestHandler]:
    class Portal(BaseHTTPRequestHandler):
        def log_message(self, fmt: str, *args: Any) -> None:  # never log form bodies
            pass

        def _send(self, body: str, code: int = 200) -> None:
            data = body.encode("utf-8")
            self.send_response(code)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def _allowed(self) -> bool:
            # Only in setup mode, and only for phones on the frame's own setup network: never
            # reachable from the home LAN once the frame is online.
            if netd.state != "setup" or not self.client_address[0].startswith(SETUP_IP.rsplit(".", 1)[0] + "."):
                self.send_response(404)
                self.end_headers()
                return False
            return True

        def do_GET(self) -> None:  # every path (captive-portal checks included) gets the setup page
            if not self._allowed():
                return
            opts = "".join(f'<option value="{html.escape(s)}">{html.escape(s)} ({sig}%)</option>' for s, sig, _ in netd.scan_cache[:30])
            msg = f'<p class="err">{html.escape(netd.error)}</p>' if netd.error else ""
            self._send(PAGE.format(options=opts, message=msg))

        def do_POST(self) -> None:
            if not self._allowed():
                return
            length = min(int(self.headers.get("Content-Length") or 0), 4096)
            form = urllib.parse.parse_qs(self.rfile.read(length).decode("utf-8", "replace"))
            ssid = (form.get("other", [""])[0].strip() or form.get("ssid", [""])[0]).strip()
            err = netd.submit(ssid, form.get("psk", [""])[0])
            if err:
                netd.error = err
                return self.do_GET()
            self._send(DONE)

    return Portal


def power_warning() -> str | None:
    """From the Pi firmware: undervoltage now or since boot (a weak charger or laptop USB port)."""
    try:
        out = subprocess.run(["vcgencmd", "get_throttled"], capture_output=True, text=True, timeout=5, check=False).stdout
        flags = int(out.strip().split("=")[1], 16)
    except (OSError, ValueError, IndexError, subprocess.SubprocessError):
        return None
    if flags & 0x1:
        return "Power supply too weak right now"
    if flags & 0x10000:
        return "Power supply dipped since the last restart"
    return None


def main() -> int:
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
    serial = ""
    try:
        serial = Path("/sys/firmware/devicetree/base/serial-number").read_text().strip("\x00 \n")
    except OSError:
        pass
    url = server_url()
    nm = Nmcli()

    def set_clock(t: float) -> None:
        subprocess.run(["date", "-u", "-s", f"@{int(t)}"], capture_output=True, timeout=10, check=False)

    try:
        actions = bool(tomllib.loads(NETD_CONFIG.read_text(encoding="utf-8")).get("actions", False))
    except (OSError, ValueError):
        actions = False
    from .updater import Updater

    updater = Updater(server_url=url) if url else None
    netd = NetD(nm=nm, reach=lambda: reach_server(url), actions=actions, set_clock=set_clock, power=power_warning, updater=updater, reboot=lambda: subprocess.run(["systemctl", "reboot"], check=False), hw_suffix=(serial[-4:] or "0000"))
    if actions:
        nm.powersave_off(list(nm.known().values()))
    log.info("actions %s", "ON" if actions else "OFF (observe only: set actions = true in /etc/paperframe/netd.toml)")
    portal = ThreadingHTTPServer(("0.0.0.0", 80), make_portal(netd))  # only reachable on the setup network
    threading.Thread(target=portal.serve_forever, daemon=True).start()
    log.info("paperframe-netd running (server %s)", url or "unknown")

    def check_update() -> None:
        done = updater.finish_pending() if updater else None
        if done:
            cid, ok, msg = done
            netd._command_result(cid, ok, msg)
            netd._remember_update(msg)
            if not ok:
                netd.exit_requested = True  # restart netd on the restored (old) code

    threading.Thread(target=check_update, daemon=True).start()
    while not netd.exit_requested:
        try:
            netd.tick()
        except Exception as e:  # never die: the frame depends on this loop
            log.exception("netd tick failed: %s", e)
        time.sleep(TICK_SEC if netd.state != "setup" else 3)
    log.info("restarting netd (software update)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
