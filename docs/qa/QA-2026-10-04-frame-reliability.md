# QA — Frame reliability (clock sync, offline badge, netd Wi-Fi keeper, app Wi-Fi) — 2026-10-04

Scope: the uncommitted diff (`git status`): device `agent.py`, `api.py`, `overlay.py`, `screens.py`, `netstatus.py` (new), `netd.py` (new), `systemd/paperframe-netd.service` (new), `install.sh`, tests, and the mock server; web `lib/device/wifi.ts`, `api/device/{sync,ack}`, the `app/` frame card, actions and page; migrations 0025/0026; e2e scripts.
None of this has run on the real Pi, which is currently offline. Everything about nmcli and brcmfmac below is analysis, and still needs proving on the glass.

## 1. Verdict

**Do not deploy to the Pi yet. The build passes, but there are 4 P1s.** Two of them are security holes: another account can obtain a user's Wi-Fi password, and netd (running as root) follows symlinks the agent controls. The other two are reliability bugs that bring back the exact symptom the user complained about: the clock shows the wrong time, and the frame shows the wrong screen after an ordinary router outage. There is also a P1 process gap: the rollout isn't opt-in on the glass.

| | P0 | P1 | P2 | P3 |
|---|---|---|---|---|
| Count | 0 | 5 | 9 | 10 |

PRD traceability is unchanged by this diff. The feature is a user-requested addition and isn't in the PRD or PLAN yet (see §6).

## 2. Checks run

| Command | Result | Notes |
|---|---|---|
| `cd device && python -m pytest -q` | **66 passed** (87 s) | Includes the new `test_net.py` (10) and `test_netd.py` (9). |
| `python -m compileall -q device/paperframe` | ok | |
| `cd web && npx tsc --noEmit` | ok | |
| `cd web && npm run lint` | 0 errors, 4 warnings | Pre-existing unused vars in `scripts/e2e-ui/*.mjs`. |
| `cd web && npm run build` | ok (exit 0) | |
| Ad-hoc repro of the agent + netd clock interplay (temporary pytest, deleted) | **FAIL** | After netd's `date -s`, `local_now()` is off by the whole skew: `offset 1089666 err_before 0 err_after_netd_date_s 1089666`. |
| Rendered `wifi_setup_screen` and badge × 10 pages → `docs/qa/img/qa-*` | 1-bit, 800×480 | Badge collides with content on weather, portfolio and photos (black px under the badge box: 183, 567 and 379). |
| Viewed `web/out/e2e-frame-card-offline-wifi.png` | ok | Wording below. |
| Not run: `e2e:device`, `e2e:ui`, `db:rls-check` | — | The caller reports these ran during the build. The :3002 server was left alone. |

## 3. Findings

| ID | Sev | Area | Evidence | Failure scenario | Recommended change |
|---|---|---|---|---|---|
| F1 | **P1** | Security: Wi-Fi password across accounts | `web/src/lib/device/wifi.ts:17-21` (`pendingWifi` filters on `device_id` only); `api/device/unclaim/route.ts:23` and `api/device/register/route.ts:30-41` keep the same `devices.id` and never touch `wifi_requests` | User A adds "Lake House" + password before moving, and the frame sits in a box for days. Someone who knows the Pi serial (hw_id) calls `/register`, which returns a claim code, then claims the frame into their own account. Their frame's sync now returns A's pending `{ssid, psk}` in plaintext. The same happens on any resale or hand-over within 7 days. `devices.net` (A's `known` SSIDs, power) also carries over to the new owner's app. | `pendingWifi(deviceId, userId)` → add `.eq("user_id", device.user_id)`. On unclaim, register-upsert and account delete: `delete from wifi_requests where device_id = …` and set `net = null, time_ok = null`. Add an rls-check / e2e case: unclaim → reclaim by B → no `wifi_add`. |
| F2 | **P1** | Security: root netd follows agent-controlled paths | `device/paperframe/netd.py:345-366`. The requests dir `/var/lib/paperframe/wifi-requests` is owned by the unprivileged `paperframe` user. netd does `glob`, `read_text`, `unlink`, then `res.write_text(...)` and `os.chown(res, …)`, all following symlinks. | A compromised agent (e.g. a Pillow bug, or a malicious server) pre-creates `<uuid>.result.json` → `/etc/passwd` (or `/boot/firmware/config.txt`) and drops a request with that uuid. Root overwrites the target with JSON, which bricks the device, then **chowns it to `paperframe`**. Separately, replacing `wifi-requests` with a symlink to any directory makes root delete every `*.json` in it. This defeats the agent's `ProtectSystem=strict` / `NoNewPrivileges` sandbox. | Treat the directory as hostile. `os.lstat` the dir and require `S_ISDIR`, not a link, owner = paperframe uid. Open requests with `os.open(p, O_RDONLY\|O_NOFOLLOW)` and `fstat` that it's a regular file under 4 KB. Write results with `os.open(res, O_WRONLY\|O_CREAT\|O_EXCL\|O_NOFOLLOW, 0o600)` + `os.fchown(fd, …)`, or better, put results in a root-owned `/run/paperframe/wifi-results/` (0755, files 0644, no secrets) that the agent reads, and have netd expire them. Add a test with a symlink planted in the dir. |
| F3 | **P1** | Clock (the user's original bug) | `agent.py:144-146` (`local_now = wall + offset`), `agent.py:151-164`; `netd.py:277-279` (`date -u -s` when NTP isn't synced). The repro above confirms it. | After a boot without NTP, the agent's first sync sets `offset = +skew`, which is correct. Within 15 s netd also sets the **system** clock to server time, so the frame now shows wall + skew = wrong by the full skew (e.g. 1 h ahead). It self-corrects at the next agent sync (≤60 s), but if the internet drops between those two events, the wrong time stays on the glass **for the whole outage**. Two independent correctors double-apply. | Make the agent's correction immune to wall-clock jumps: on a server answer, store `anchor = server_epoch − monotonic()`, and when `not ntp_synced()` use `local_now = fromtimestamp(anchor + monotonic())`. Alternatively, make netd the only corrector and drop the offset, but the agent must still work without netd. Add a test: a server sync, then a jump of the wall clock by the skew → `local_now` unchanged. |
| F4 | **P1** | Wrong screen after a router outage / quiet hours | `netd.py:285-293` (setup after 240 s offline, regardless of history), `netd.py:320-331`; `agent.py:447-463` (setup screen replaces the page, full refresh, ignores quiet hours) | A power cut hits the house. The Pi boots in about 40 s, but many ISP gateways and mesh systems need 4–10 min. At 4 min the frame swaps the user's page for "Connect this frame to Wi-Fi" with a flashing full refresh, at 3 am too. The user did nothing wrong, yet the frame tells them to reconfigure. While in setup, the hotspot also drops every 180 s for the known-network retry (up to ~70 s of scan + `up`), which kicks a phone that's mid-setup off the setup page. | Enter setup immediately only when there are **no known profiles** (first boot). With known profiles, wait much longer (e.g. 30 min), keep the cached page + "Offline since …" badge meanwhile, and keep trying known networks. Offer setup mode on a button long-press instead (the device has buttons). Defer the setup-screen draw during quiet hours. Pause the known-network retry while a 10.42.0.x client has hit the portal in the last ~5 min. |
| F5 | **P1** | Process: CLAUDE.md / memory rule (device behaviour changes need an opt-in test on the glass and the user's OK before rollout) | `install.sh:86-105` enables and restarts `paperframe-netd` and changes NM powersave/dnsmasq on every `deploy.sh` run. No flag gates netd's setup hotspot, radio cycling, reboot or `date -s`. | The next routine `deploy.sh` silently turns on root-level Wi-Fi management (radio off/on, hotspot takeover, reboot) on the user's only frame, untested on brcmfmac. If the hotspot or nmcli steps misbehave, the frame can take itself off the Wi-Fi while nobody can SSH in. | Ship netd with `/etc/paperframe/netd.toml` → `setup_mode=false, radio_cycle=false, reboot=false, set_clock=true` by default. Run an on-glass test script (below), get the user's OK, then flip the defaults. Document a recovery path (e.g. a USB-keyboard-free way: `paperframe-netd` honours `/boot/firmware/paperframe-nonetd`). |
| F6 | P2 | Security: password at rest on the SD card | `agent.py:238-242` persists the whole manifest (incl. `config.wifi_add[].psk`) into `state.json` | The plaintext home Wi-Fi password sits in `/var/lib/paperframe/state.json` until the next manifest (≥ one poll after the ack), and longer if the ack fails. The SD card may keep the old blocks. This contradicts the "netd deletes before acting" design. | Pop `wifi_add` out of the config before `self.state.manifest = manifest` is saved (keep it in memory only for `_apply`). |
| F7 | P2 | Results lost on ack failure | `agent.py:305` calls `take_results()`, which deletes the files **before** `api.ack` | When an ack fails, the result is gone. The server keeps re-sending the request, so netd deletes and re-adds the profile again (churn), and the app sits at "waiting for the frame". | Read the results without deleting them; delete only after `api.ack` returns 2xx. |
| F8 | P2 | Server load / cost | `netd.py:183-188` sends a GET to `/api/device/sync` every 15 s (5,760 serverless invocations per device per day, 4× the agent's own 60 s sync) | On the Vercel Hobby invocation quota this caps the fleet at a handful of frames, and it fills the logs with 401s. | Probe a static/edge asset (e.g. `HEAD /favicon.ico` or a cached `/api/health` with `Cache-Control`) and only every 60 s while online. Or read the agent's last-ok timestamp from a file the agent writes to `/run`. |
| F9 | P2 | Setup hotspot dependency and failure loop | `install.sh` doesn't install `dnsmasq-base`; `netd.py:292-301` | NM's shared mode needs `dnsmasq-base`. If it's missing on Pi OS Lite, `start_hotspot` fails, and then every 15 s tick rescans (≤40 s) and retries, with no backoff and no message on the glass. | `apt-get install … dnsmasq-base network-manager`. Back off hotspot retries (e.g. 5 min), and report `error="Setup network failed"` in the status so the agent can say so. |
| F10 | P2 | Rescan right after the hotspot goes down | `netd.py:324-325` | On brcmfmac, `--rescan yes` immediately after `connection down` often fails with "Scanning not allowed…" or returns stale/empty results, so known networks look out of range and the frame returns to setup for another 180 s. | After `stop_hotspot`, wait until the `device` state is `disconnected` (≤10 s), then rescan. Or just let NM autoconnect for 30 s and check `device()`. |
| F11 | P2 | Badge hides page content | `overlay.py` `badge_box` (bottom-right 562–794 × 456–478). Crops: `docs/qa/img/qa-badge-weather-zoom.png`, `qa-badge-portfolio-zoom.png`, `qa-badge-photos-zoom.png` | Weather: covers "42 Good"/sunset. Portfolio: covers "Updated 10:45 AM", which is the very staleness cue. Photos: overlaps the dithered photo edge. `test_badge_is_drawn_inside_the_bottom_margin` only checks pages that have that margin. | Give each page type a badge anchor (an `overlays`-style `badge` box from the server manifest), or draw it top-right over the header hairline. Extend the test to every `web/out/*.png` page type and assert zero base-ink under the box. |
| F12 | P2 | App: hydration / wrong time zone | `frame-card.tsx` `when()` uses `Intl.DateTimeFormat` with no `timeZone` in a client component that is server-rendered | The SSR (UTC on Vercel) says "Sun 5:02 PM" and the client says local time: a hydration mismatch, and a wrong time flashes. | Pass `settings.timezone` and format with `timeZone`, or format in `useEffect`. |
| F13 | P2 | Frame transfer keeps old networks | No path removes `pf-*` / user NM profiles on unclaim | The previous owner's Wi-Fi profiles (with passwords) stay on the Pi and are reported to the new owner as `known`. | On `claimed:false` after having been claimed, the agent asks netd (request type `forget_all_app`) to delete `pf-*` profiles. Decide whether the factory profile stays. |
| F14 | P2 | Hidden networks | `netd.py:140-145` | "Other (type below)" for a hidden SSID fails with "isn't in range". | Pass `hidden yes` when the typed SSID isn't in `scan_cache`. |
| F15 | P3 | Busy loop in setup mode | `agent.py:425-439` + `step()` returns early in setup | `next_sync_at` is in the past, so `next_wake` = 0.5 s, and the agent wakes twice a second for as long as setup lasts. | In setup mode return `next_net_check`, or skip past `next_sync_at` candidates. |
| F16 | P3 | Password in argv | `netd.py:142-161` (`password`, `wifi-sec.psk` as args) | Visible in `/proc/*/cmdline` to local users while nmcli runs. (Not shell-injectable: the arguments are a list.) | Write a keyfile with 0600 to `/etc/NetworkManager/system-connections/` + `nmcli connection load`, or use `nmcli --ask` with stdin. |
| F17 | P3 | Portal robustness | `netd.py:452` | A negative `Content-Length` → `rfile.read(-n)` reads to EOF (hangs the thread). There's no socket timeout. | `max(0, min(...))`, and set `timeout = 10` on the handler. |
| F18 | P3 | netd hardening | `systemd/paperframe-netd.service` | Full root, no sandbox. If port 80 is taken, `main()` raises at bind and systemd restarts it forever with no Wi-Fi keeping. | Add `ProtectHome=yes`, `PrivateTmp=yes`, `ProtectSystem=full`, `ReadWritePaths=/run/paperframe /var/lib/paperframe-net /var/lib/paperframe/wifi-requests`, `CapabilityBoundingSet=CAP_NET_ADMIN CAP_NET_BIND_SERVICE CAP_SYS_TIME CAP_CHOWN CAP_DAC_OVERRIDE`. Catch the bind error and run without the portal. |
| F19 | P3 | Reboot rate-limit uses the wall clock | `netd.py:382-393` | If the clock is behind the stamp (no NTP after a reboot), `time.time() - last` is negative and the frame never reboots. | Use `abs()`, or count via the stamp's mtime vs `/proc/uptime` boots. |
| F20 | P3 | Setup screen type | `screens.py` `wifi_setup_screen` | 20 px and 16 px lines at weight 400 (rule: under 24 px is medium). The error is cut mid-word by `error[:70]` ("…Check the passwor", see `qa-wifi-setup-error.png`). The step numbers in the tuple are never drawn. | Weight 500 for the 16–20 px lines. Wrap the error on two lines at a word boundary (≤2 × 60 chars). |
| F21 | P3 | App wording / staleness | `frame-card.tsx` | The power warning ("dipped since the last restart") persists from the last report while offline, and it stays until a reboot even after the charger is fixed. `time_ok` and `net.state` (`setup`, `no_internet`) are fetched but never shown. A request picked up by the frame can still be "Removed" in the app, with no effect on the frame. | Show "Frame is in setup mode: join Paperframe-XXXX" / "on Wi-Fi but no internet". Hide Remove once the frame has acknowledged (or label it "remove from list"). Show the vcgencmd "since restart" bit with that qualifier. |
| F22 | P3 | `known()` cost | `netd.py:115-125`, `371` | Every 15 s: 1 + N nmcli processes on a Pi 3B. | Cache the result for 5 min, or refresh on change only. |
| F23 | P3 | First boot waits 4 min | `netd.py:285-293` | A fresh frame with no profiles waits 90 s for the radio cycle and 240 s before setup. | No known profiles → setup immediately (pairs with F4). |
| F24 | P3 | Badge 12 h only | `agent.py:186` | Ignores any 24 h preference. | Follow the clock overlay's format. |

Checked and found **OK**:
- The ack `recordWifiResults` is scoped `.eq("device_id")`.
- The sync ETag is a sha1 over the body including the psk. It goes only to the owning device, and it's a one-way hash.
- The PSK is AES-256-GCM at rest, and the `wifi_requests` grants are revoked from anon/authenticated.
- `addFrameWifi` goes through `requireUser` (which checks `isAllowed`) and an RLS ownership check.
- The portal is gated to `state=="setup"` + 10.42.0.x, SSIDs and errors are `html.escape`d, and the body is capped at 4 KB. CSRF is moot (no other origin is reachable on the setup network), and a neighbour needs the on-glass password.
- nmcli arguments are list-form, so there's no shell injection.
- The `date -s` source is TLS-verified (`urllib` over https, and `config.py:56` enforces https).
- The agent reads `/run/paperframe/net.json` read-only under `ProtectSystem=strict`, and root can read the 0700 state dir.
- NM reads `/etc/NetworkManager/dnsmasq-shared.d/` for shared-mode connections (NM ≥1.28; Bookworm has 1.42). `address=/#/10.42.0.1` + 200 on every path triggers the iOS CNA and the Android "sign in" prompt (Android with strict Private DNS won't; the screen's 10.42.0.1 hint covers it).
- `band bg`, `--wait`, `802-11-wireless.powersave 2` and `wifi.powersave = 2` are valid syntax.
- `_report_if_needed` acks only on a change in state/ssid/known/power or on results (signal is excluded), so it doesn't ack every sync.
- The badge appears once at 10 min (a whole-screen partial, no flash) and doesn't change until the outage ends.
- When NTP syncs mid-run, the offset is ignored as it should be (apart from F3).

### On-glass test plan (needed for F5)

Run each step with the user watching the glass:
1. Install netd with setup/radio/reboot disabled. Confirm the online status, `known`, power, and that the clock is untouched.
2. Unplug the router for 6 min and confirm the badge, then recovery.
3. Enable setup mode and remove the home profile. Join the hotspot from iPhone and from Android, confirm the captive pop-up, enter a wrong password, then the right one.
4. Add a network from the app and confirm it's "saved", there's no password in `state.json` or the logs, and the result reaches the app.
5. Reboot with the router off, check for `--:--`, turn the router on, and check that the clock is correct within 1 min with no double jump (F3).

## 4. Decisions needed from the user

1. **When should the frame show the Wi-Fi setup screen?** (F4)
   - (a) As built: after 4 min with no Wi-Fi.
   - (b) Immediately when the frame knows no network; after 30 min when it does; and always on a button long-press.
   - (c) Only on a button long-press, plus first boot.
   - *Recommend (b).*
2. **Rollout:** confirm the opt-in flags and the on-glass test above before netd's hotspot, radio cycling and reboot are enabled on the frame (F5).
3. **Transferring a frame:** should the previous owner's Wi-Fi profiles be wiped on unclaim (F13)? *Recommend yes, keeping the network the frame was first set up with only if the same owner re-claims.*

## 5. Traceability

There's no PRD change. This is a user-directed reliability feature (2026-10-04), not yet recorded in PLAN.md "Decisions". PRD device requirements (offline operation, quiet hours, clock overlay) remain Done, with F3, F4 and F11 as regressions against "the device must never show a wrong frame/time".

## 6. Docs drift (P3, all to do)

- `docs/CONTRACTS.md`:
  - Device API: `config.wifi_add[] {id, ssid, psk}` (only to the owning device; never persisted by the agent).
  - Ack fields `net {state, ssid, signal, known, power}`, `time_ok`, `wifi_results[] {id, ok, error}`.
  - Agent → netd files: `/run/paperframe/net.json` and the requests/results directory, with ownership and modes.
  - The server `Date` header as the time source.
  - Schema: `devices.net`, `devices.time_ok`, `wifi_requests`.
- `docs/PLAN.md`: a "Frame reliability" section with checkboxes, plus a Decision entry (setup-mode policy, opt-in rollout).
- `device/README.md`:
  - netd service, what it does as root, NM/dnsmasq-base requirement, setup hotspot UX.
  - Recovery/opt-out, logs (`journalctl -u paperframe-netd`).
- `docs/WORK_LOG.md`: the session entry.
- `docs/STATUS.md`: note that netd has not run on the real Pi yet.
