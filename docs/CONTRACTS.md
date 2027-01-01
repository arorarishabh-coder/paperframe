# Data contracts

## Panel profile
```json
{ "id": "ws75v2", "width": 800, "height": 480, "mode": "1bit", "partial": true, "full_refresh_every": 8 }
```

## Device API (header `Authorization: Bearer <device_token>`)

`POST /api/device/register` (no auth) — body `{ "hw_id": "pi-serial", "panel": "ws75v2", "agent_version": "0.1.0" }`
→ `{ "device_id": "uuid", "device_token": "…", "claim_code": "482913", "claimed": false }`
The token is returned once, and the server stores only its sha256 hash. Registering an `hw_id` that already exists issues a new token, invalidates the old one, **and unclaims the device**: `user_id = null`, a fresh `claim_code`, `claimed: false`. The owner must claim it again. So knowing a Pi's serial number never grants access to anyone's data.
- Claim codes are 6 random digits and expire after 15 minutes (`claim_expires_at`). `POST /api/device/claim` locks a code after 5 wrong attempts.
- `/register` and `/claim` are rate-limited per IP (e.g. 5 per minute).
- Endpoints as built: `/api/device/{register,sync,ack}`, images at `/api/device/image/<page>/<item_id>` (bearer token, owner-only). App-side (user session): `POST /api/device/claim {code}`, `POST /api/device/unclaim {id}`, `POST /api/device/push {id, page?}`, `GET /api/device/log?id=`.
- Status codes: register returns `200`. Item `etag` = lowercase hex sha1 of the PNG. An `image_url` on our own origin requires the bearer token.

`GET /api/device/sync` — send `If-None-Match` with the last response's `ETag` header; the reply is `304` if nothing changed. A `401` means the token was revoked, so the device registers again.

Unclaimed:
```json
{ "claimed": false, "claim_code": "482913" }
```

Claimed:
```json
{
  "claimed": true,
  "config": {
    "timezone": "America/Chicago",
    "auto_advance": true,
    "page_dwell_sec": 60,
    "manual_hold_sec": 300,
    "quiet_hours": { "start": "23:00", "end": "07:00" },
    "full_refresh_every": 8,
    "poll_sec": 60,
    "push_id": "2026-09-27T10:31:00Z",
    "push_page": "photos",
    "pinned": { "page": "photos", "item_id": "photo-uuid" }
  },
  "pages": [
    {
      "type": "home",
      "dwell_sec": 60,
      "item_interval_sec": 0,
      "items": [
        {
          "id": "home",
          "image_url": "/api/device/image/abc.png",
          "etag": "sha1",
          "overlays": [
            { "kind": "clock", "box": [40, 36, 328, 92], "x": 40, "baseline": 116, "ampm_baseline": 118,
              "size": 104, "weight": 500, "tracking": -3, "ampm_size": 24, "ampm_gap": 6, "align": "left" }
          ]
        }
      ]
    },
    { "type": "photos", "item_interval_sec": 780, "items": [{ "id": "photo-uuid", "image_url": "https://…", "etag": "…" }] }
  ]
}
```
- `pages` order = vertical navigation, and each page's `items` = horizontal navigation (news: each item is one screen of 3 stories).
- `dwell_sec` (optional) overrides `config.page_dwell_sec` for that page.
- `item_interval_sec` > 0 rotates that page's items on wall time, even while the page is hidden. Photos use the photo interval. `0` = manual only.
- `pinned` (nullable) freezes one item on its page and turns off rotation there.
- `image_url` may be relative to the server URL. The device sends its token only to the server's own origin, never to presigned storage URLs (Supabase Storage signed URLs).
- `overlays` (optional): regions the device redraws locally. `clock` = erase `box` [x, y, w, h] to paper, then draw the local time (`h:mm`, 12-hour) plus AM/PM in Literata (the same opsz-12 files as the server), in pure black/white. With `align: "left"` the text starts at `x`; with `"center"` it is centred in the box. The time's baseline is at `baseline`, and AM/PM sits on `ampm_baseline` (defaults to `baseline`). Ticks each minute via a partial refresh of just the box (x widened to byte boundaries); page bitmaps are 1-bit (0/255) PNGs; the device also accepts 4-shade greyscale (0x00/0x80/0xC0/0xFF, drawn with a full 4-grey refresh) for a future grey mode.
- Overlay geometry for each page lives in `web/src/render/overlays.json` (the single source, also read by the mock server).
- `push_id` (nullable): changes when the owner taps **Push now**; on a new value the device re-syncs and redraws the current page with a full refresh, even in quiet hours. Each id acts once (the device remembers the last one).
- `push_page` (nullable): set when the owner taps a page under **Show on frame** (same push, so it acts once with its `push_id`). The device jumps to that page and holds it for `manual_hold_sec`, like a button press, then rotation resumes. Only sent for pages that are enabled and have a bitmap; older agents ignore it and just redraw. If that page's bitmap fails to download, the device keeps the push for the next sync instead of spending it. In quiet hours the pushed page stays until quiet hours end (pages don't change then). Registering or disconnecting a frame clears any pending push.
- `quiet_hours` (the window may wrap midnight): pages don't change and sync redraws are deferred. The clock keeps ticking with partial refreshes only; any full (flashing) refresh that comes due waits for the first refresh after quiet hours, or a button press. Buttons still work.

`POST /api/device/ack` — `{ "page": "weather", "item_id": "w", "etag": "…", "battery": null, "agent_version": "0.1.0", "log_tail": "…" }` → `204`
Sent after each content change on the glass (not on clock ticks), best effort.

## Tables (see `supabase/migrations/0001_init.sql`)
settings · devices · photos · caption_history · portfolio_lots · quotes · news_items · news_prefs · ai_cache · rendered_pages

## Notes (7.2, 2026-10-04)
- `notes` (RLS owner-only + invite gate): `body` 1–140 chars, `author` ≤30, `via_link`, `created_at`, `expires_at` (null = until removed). Text is cleaned server-side (`cleanNoteText`): emoji, control and format characters are removed, because Literata has no glyphs for them.
- **Family links (0035, 2026-10-06, replaces `note_links`): one per person.** `family_members` (server-only): `name`, `token_hash` (lookup), `token_enc` (AES-256-GCM with CALENDAR_TOKEN_KEY, so the owner can Copy/Share the link again), `revoked_at` (off: hash and token cleared, conversation kept), `visible_from` (0036: people migrated from the old shared link see only notes from then on). Notes from a link carry `member_id` (set by the server only, trigger `notes_member_guard`) and are signed with the person's name. Family conversations are not pruned. Max 20 people per frame.
- **Drawings + history (0021, 2026-10-04):** a note can be a drawing (`doodle_path` = `photos/<user>/doodles/<note id>.png`), with optional text (`notes_has_content`: text or a drawing). The pad (`doodle-pad.tsx`, in the app and on the family link) draws black on white at 750×450 (5:3); the server accepts only a PNG data URL of exactly that size (≤700 KB, decoded after the family-link rate limits), thresholds it to pure black/white and stores it. "Remove" sets `removed_at` (the note goes to **History**); History offers Save (`saved`, kept for good), Show again (back on the frame as the newest, for 1 day) and Delete (row + file). Unsaved notes are pruned 90 days after leaving the frame (on each new post). On the frame, a drawing fills its cell above its caption (whole words, 2 lines) and byline.
- Frame page `notes`: the newest 4 unexpired, not-removed notes. The page exists only while there is at least one; the byline is "author · 5:12 PM / Fri / Sep 22" in the owner's time zone. A new note re-renders the frame and then sets `push_page = "notes"` (Show on frame), in that order.

## Briefing (news) on the frame (2026-10-04)
- Fully AI-written for the frame: `news_items.frame_title` (at most 44 characters) and `extract` (at most 130 characters, whole sentences) are sized to the column, so the frame never shows "…". If the model overshoots, it is asked to rewrite, up to twice, with the measured length. Text is never cut mid-sentence, and a stub ending ("…on a Tel.") falls back to the first full sentence.
- Manifest page field `rotate_on_visit` (true for `news`): the device shows the **next** screen of three stories each time the page comes round in the rotation (and on button or Show-on-frame arrival). Older agents ignore it.

## Commute (7.4, 2026-10-04)
- `places` (RLS owner-only + invite gate): one `home` plus up to 3 `place` rows (`label` 1 to 20 characters, `address`). Home addresses are visible only to the owner. The frame only ever gets the labels.
- `commute_times` (owner read, server write): the latest drive per place, with `minutes` (traffic), `typical_minutes` (no traffic), `distance_m`, `via` and `error` (an address problem, shown in Settings only).
- Job `commute`: Google Routes `computeRoutes` with `TRAFFIC_AWARE` (the Pro SKU; env `GOOGLE_MAPS_API_KEY`, server-only, sent in a header). It runs every 20 min from 6 AM to 10 PM in the owner's time zone, for invited users with the page on, with a 15-min floor per place. Key, quota and billing errors keep the last good times; only address errors are stored as `error`.
- **Hard cap:** every lookup, including Settings checks, first takes one call from `use_api('routes-pro', 4800)` (migration 0016, atomic, server-only). That stays under Google's 5,000 free calls a month; at the cap, lookups stop until the next month.
- Settings save changes only what changed: an unchanged address keeps its row and drive time, and only new or changed routes are looked up.
- Frame page `commute`: up to 3 rows, shown only while times are fresher than 90 min, so it drops out overnight.

## Morning briefing (7.6, 2026-10-04)
- Frame page `morning` (migration 0017), first in the default order. It is rendered only from **5 to 9 AM** in the owner's time zone: it appears and disappears within one 5-minute render tick.
- Blocks, each drawn only when its data exists: the weather now plus high/low and the AI outlook; drive times (up to 3, with traffic delay); the top story (AI headline and summary); the newest note (type sized by length, so 140 characters fit). Nothing is cut with "…" at maximum lengths.
- **Daily jump:** the first time it renders each day outside quiet hours, the server sets `push_page = "morning"` on the owner's frames and records `devices.morning_pushed_on` (0018). It runs once per local day, so a later Show-on-frame tap wins, and it never fires during quiet hours, so nothing flashes at night.
- The commute job starts at 5 AM so drive times are there from the start (about 4,650 lookups a month, inside the 4,800 cap).
- Calendar (7.9): when today has events, a **Today** block replaces the top story at the top of the right column (height-fitted above the note, then "and N more"). The top story shows only on days with no events. A drawing note with no caption reads "Sent you a drawing. It's on the Notes page."

## iPhone: sleep + reminders (2026-10-04)
- `POST /api/apple/ingest` with `Authorization: Bearer <key>` and JSON `{ sleep_raw?, reminders_list?, reminders_raw? }`. Lines are `START|END|STAGE` (ISO 8601 with time; stage as a name or HK number 0–5) and `TITLE|DUE` (split on the last "|"; DUE is ISO with time, a date-only all-day value, or empty). The reply says what was understood, which the shortcut can show.
- `apple_links` (server-only; sha256 of the 192-bit key; shown once, replaceable). `sleep_nights` (one row per local wake date: asleep, in bed, stage minutes, bedtime and wake). `reminder_lists` (latest snapshot of one list). Owners can read; only the server writes. Disconnecting deletes all three, and so does account deletion (cascade).
- Sleep maths: Watch stages are preferred over the phone's coarse "Asleep"; overlaps are merged. The main sleep is the latest stretch of 3 h or more (gaps under 2 h join). iPhone-only "In Bed" nights are kept as time in bed. A later sync never replaces a fuller night. Health data is never logged, sent to the AI, or shared.
- Limits: 60 requests/h per IP, 30 syncs/h per key, 200 KB per sync.
- Frame: a sleep block on Morning (tonight's night only), and a page `reminders` (fills by height, "and N more"; hidden when empty or more than 3 days stale).

## Calendar, connected accounts, My Day (7.9 + 7.11, 2026-10-04)
- **No pasted links (0024, user decision):** calendars come only from signing in with **Google** (`calendar.readonly`) or **Microsoft 365** (`Calendars.Read`, plus `Mail.Read` only when email tasks are turned on). iCloud isn't supported (Apple has no sign-in API for this).
- `oauth_links` (0023, **server-only**): `user_id, provider ('google'|'microsoft'), account_email, refresh_token_enc, mail_enabled, connected_at, last_ok_at, last_error`; PK (user_id, provider). The refresh token is **AES-256-GCM encrypted** with `CALENDAR_TOKEN_KEY` (`v1.iv.tag.ct`). Microsoft rotates refresh tokens; each new one is stored.
- Round trip: `GET /api/connect/<provider>/start[?mail=1]` (signed-in + invited, 20/h) sets a one-time httpOnly state cookie (sha256 of the state, user id, provider, mail flag, 10 min) and redirects to the provider. `GET /api/connect/<provider>/callback` checks the state against the cookie **and** the current session user, exchanges the code, requires the calendar scope, saves the link, switches on the main calendar on a first connect and fetches it. Redirect URI: `NEXT_PUBLIC_SITE_URL` on Vercel, else the browser's Host. Results come back as `/app/settings?connect=<result>`.
- `calendar_feeds`: `kind ('google'|'microsoft'), remote_id` (unique per user + kind), `label`, status. Server-only. Toggling a calendar checks the id against the account's live calendar list. `calendar_events` as before (owner-readable, server-written; insert-then-delete refresh). Google: `singleEvents=true`; declined and cancelled skipped. Microsoft: `calendarView` with `Prefer: outlook.timezone="UTC"`; all-day events keep their date. Locations: first comma segment.
- Jobs: `calendar` every 15 min (all connections of invited users; a lost connection records `last_error` and Settings shows "Connect again"); `mail` every 30 min.
- **Email → tasks (`mail_tasks`, owner-read, server-written):** Microsoft only, opt-in. The job reads the last 2 days of inbox mail (`from`, `subject`, `bodyPreview` ≤300 chars, flags; Outlook's "Other" tab skipped; max 40), hashes the message ids, and only when they changed asks Claude Haiku (`mailTasks`) for up to 6 tasks `{ task ≤7 words, from, due | null }`. The prompt treats emails as untrusted data. **Only the tasks are stored, never email text.** Turning email off or disconnecting deletes the tasks. Gmail isn't offered (restricted scope: paid security assessment).
- Frame: `agenda` page (`AgendaData { clock, days: { label, events: { time, title, location }[] }[] }`, 7 calendar days by date arithmetic (DST-safe), labels Today/Tomorrow/"Thursday, Oct 8"; drawn only when there are events). Multi-day events appear on every day they span: start time on the first day, "All day" between, "Until 5:00 PM" (two lines: "Until" / time) on the last. Columns (Today | the rest) fill in order by estimated height and **stop at the first row that doesn't fit**, then "and N more in your calendar", so a hidden day never looks free. Titles wrap to 3 lines and are trimmed at a word boundary, never with "…".
- **`day` / My Day** (`DayData { clock, today, next, mail }`): left, today's events; right, "From your email" tasks with an empty box each and a one-line "Sender · due Fri" (the due date always stays; a long sender shortens to whole words; the sender comes from the email, not the AI) (or, without email tasks, the next day with events); "and N more" and "From N emails · 8:30 AM" in the footer. Drawn only when today has events or there are tasks; tasks show only while email tasks are on. A calendar deleted at the provider (404/410) is removed with its events; lost access (401/403, or a token that can't be decrypted) records "Connect again". Settings loads both providers in parallel and gives up after 8 s. Morning gains `today: { time, title }[]`.
- Env: `GOOGLE_CLIENT_ID/SECRET`, `MICROSOFT_CLIENT_ID/SECRET`, `CALENDAR_TOKEN_KEY` (32 bytes, base64). A provider stays hidden ("not set up") until its pair is set. `OAUTH_TEST_BASE` (ignored on Vercel) points both providers at the e2e mock.

## Frame reliability: time, offline, Wi-Fi (2026-10-04)
- **Time:** the Pi has no battery clock. The agent trusts the system clock once timesyncd has synced this boot (`/run/systemd/timesync/synchronized`); until then it uses the server's `Date` header anchored to the **monotonic** clock (so nothing that changes the wall clock can make it wrong twice). With neither, the clock overlay draws **"--:--"**, never a wrong time.
- **Offline:** no server answer for 10 min → a reversed badge **"Offline since 11:10 AM"** in the top-right corner (inside every page's 26 px top margin), "Wi-Fi has no internet" when netd says so. Sync retries back off to at most **120 s** (was 30 min). The app's frame card says how long it's been offline and what to check.
- **paperframe-netd** (root, `device/paperframe/netd.py`, `systemd/paperframe-netd.service`): NetworkManager via nmcli. States `online | no_internet | offline | setup`. Offline: one radio restart at 90 s; from 45 s offline (never while NM is still `connecting`) netd itself runs `nmcli connection up` on the strongest saved network in range, every 60 s for 10 min then every 180 s (0.2.2: NM gives up on a profile after one failed handshake, 'no-secrets'); setup hotspot is an explicit `mode ap` profile, WPA2-PSK/CCMP, PMF off (the BCM43430 rejected `nmcli device wifi hotspot`); setup only when needed: knows no network (1 min), none of its networks in range for 15 min (moved / router gone), or one in range that won't connect for 30 min. A router outage never triggers it. **Setup mode:** hotspot `Paperframe-<last 4 of serial>` with an 8-character password (shown only on the glass), captive page on :80 (answers only in setup mode and only to 10.42.0.x), NM shared-mode DNS `address=/#/10.42.0.1` so phones pop the page; hidden networks supported; a wrong password shows on the glass; known networks retried every 5 min but never while a phone is connected. Also: Wi-Fi power saving off, the clock set from the server when NTP hasn't synced, undervoltage reported (`vcgencmd get_throttled`), reboot only if the Wi-Fi device disappears (max once per 6 h). **Observe mode by default**: `/etc/paperframe/netd.toml` `actions = false` means nothing disruptive happens (status reports `would`); switched on after an on-glass test.
- **agent ↔ netd:** netd writes `/run/paperframe/net.json` (state, ssid, signal, known, power, actions, would; plus setup_ssid/setup_password in setup). The agent drops app networks into `/var/lib/paperframe/wifi-requests/<id>.json` (0600, its own 0700 state dir); netd reads them without following symlinks (dir fd + O_NOFOLLOW, regular files only), deletes them first, saves an NM profile (not activated), and writes results to root-owned `/run/paperframe/wifi-results/<id>.json` (pruned after 1 h). The agent never writes Wi-Fi passwords into `state.json`.
- **Device API:** sync `config.wifi_add: [{id, ssid, psk}]` (pending networks for this frame **and its current owner**, decrypted; omitted when none). Ack gains `net` (whitelisted: state, ssid ≤64, signal 0–100, known ≤20, power ≤80), `time_ok`, `wifi_results: [{id, ok, error}]` (the frame can only answer for its own requests); an ack only replaces the fields it carries. The agent also acks after a sync when results or its connection changed.
- **Tables (0025, 0026):** `devices.net jsonb`, `devices.time_ok` (owner-readable); `wifi_requests` (server-only): `ssid`, `psk_enc` (AES-256-GCM, CALENDAR_TOKEN_KEY), `status pending|saved|failed`, wiped on result (`check (status = 'pending' or psk_enc is null)`), 7-day expiry, deleted with the frame's report when a frame is disconnected or re-registered.

## Remote management + over-the-air updates (7.13, 2026-10-04)
- **Commands** (`device_commands`, 0027, server-only): `kind ∈ refresh | restart | reboot | wifi_setup | send_logs | update`, `status pending → sent → done | failed | expired` (24 h). Queued by the owner (server action `sendFrameCommand`: own frame via RLS, one of each kind in flight, 30/h). Sync `config.commands: [{id, kind}]` carries the current owner's pending commands (re-offered after 5 min unanswered; the agent runs each id once, `cmd_seen` saved first). Ack `command_results: [{id, ok, result}]` (scoped to the reporting frame). Sync also carries `config.latest_version`.
- **Who runs what:** the agent: refresh (clean full redraw), restart (reports, then exits; systemd restarts it), send_logs. netd (root): reboot (at most every 10 min), wifi_setup (setup network now), update. Owner commands run even when netd is in observe mode. Agent → netd: `/var/lib/paperframe/commands/<id>.json` = `{id, kind}` only; netd → agent: `/var/lib/paperframe-net/command-results/<id>.json` (root-owned, persistent so a reboot's result survives, pruned after 7 days).
- **Health:** ack `health {uptime_s, netd: on|observe, update}` → `devices.health` (owner-readable). The app's Manage panel shows version, clock, uptime, Wi-Fi keeper, last update, and the last 6 commands; frames older than 0.2.0 get an explanation instead of buttons.
- **OTA:** `GET /api/device/update` (device token, claimed frames) → `{version, url: /device/paperframe-<v>.tar.gz, sha256, size}` from `web/src/lib/device/release.json`; the bundle is a static file built by `npm run device:bundle` (deterministic tar.gz of `device/paperframe` + `device/systemd`). netd (root) reads `server_url` from root-owned `agent.toml` (https only), the token from the agent's `state.json` (no symlinks, 64 KB cap), downloads from the same origin only, checks sha256, unpacks itself (regular files under paperframe/ and systemd/ only, 40 MB cap), writes `update-pending.json` **before** swapping (`paperframe` → `paperframe.prev`, allow-listed unit files backed up to `units.prev`), restarts the agent and itself. On start, netd waits 90 s: agent active and no new restarts → "updated a → b"; else it swaps back (code + units) → "b didn't stay up; went back to a". If netd can't start (5 failures in 5 min), `paperframe-rollback.service` (`/usr/local/sbin/paperframe-rollback`) swaps back when an update is pending, otherwise restarts netd after 60 s (it never stays dead).
- **Rule:** any change under `device/` bumps `device/paperframe/__init__.py` `__version__` and rebuilds the bundle (`npm run device:bundle`); `tests/test_remote.py::test_the_committed_bundle_matches_the_source` fails otherwise.

## World Clock (2026-10-04)
- `settings.world_clocks` (0028): `[{label ≤30, tz IANA}]`, at most 6; page type `world` (after Home; drawn only with places). `WorldData { clock, places: [{label, tz, time, ampm, date, offset}] }`; offset relative to the owner's zone ("+10 h 30 m", "−2 h", "Same time", "Home").
- Layout (`render/world-layout.ts`) is shared by the page and the manifest: 1 / 2 / 2×2 / 3×2 grids; each place gets a **clock overlay with `tz`** so the frame ticks every place itself (device `overlay.py` draws `now` in that zone; an unknown zone draws "--:--"). Digit baseline measured at 0.95 × size below the text top (lineHeight 1).

## Portfolio page (redesign 2026-10-06, user: "make it like Apple would", from their Schwab screenshots)
- Frame page (render/pages/portfolio.tsx), RENDER_VERSION r20. Header "PORTFOLIO" + top-right "<note> · <time> · 1 of 2" (the alert, e.g. a Schwab reconnect, replaces note+time). Summary: Accounts value (Schwab liquidation value; the holdings total without Schwab), Cash (cash balance + margin balance + money market, summed over accounts; "—" without Schwab), Day change ($ and %), Gain/loss ($ and %, only when every holding has a cost). Table, exactly the user's columns: Symbol, Qty, Price (change % pill: filled up, outlined down), Market value, Today ($), Gain/loss ($). No chart, sparklines, allocation strip, names or markets.
- `PORTFOLIO_ROWS` = 12 positions per page; inputs.ts makes items "portfolio", "portfolio-2", … and the frame cycles through them. Every page repeats the summary. Shorts (negative shares, Schwab only, 0034) are included like in Schwab's totals. The fingerprint covers only drawn data.
- Schwab balances: `oauth_links.account_value`, `oauth_links.cash` (0033), written on each sync.

## Charles Schwab holdings (7.5, 2026-10-06)
- Trader API, read-only (`scope=readonly`); nothing ever places orders. Routes `/api/connect/schwab/{start,callback}` (static, beside `[provider]`); callback URL registered at Schwab: `https://paperframe-ten.vercel.app/api/connect/schwab/callback`. Env `SCHWAB_CLIENT_ID`/`SCHWAB_CLIENT_SECRET` (+ `CALENDAR_TOKEN_KEY` for the encrypted refresh token). `OAUTH_TEST_BASE` → `/schwab/...` mock (never on Vercel).
- Connection: `oauth_links` provider `'schwab'`, `expires_at` = connect + 7 days (Schwab can't extend it). `schwabStatus`: off | ok | soon (<2 days) | expired (past `expires_at`, or a "reconnect" error). Expired links are skipped by the job until the user reconnects.
- Sync (`lib/data/schwab.ts`): `GET /trader/v1/accounts?fields=positions` → `portfolio_lots` rows with `connection_provider='schwab'`, one per account + ticker, `account_label` "Schwab ··<last 3>" (never the full number), `cost_basis` = average price per share. Kept: EQUITY, COLLECTIVE_INVESTMENT, MUTUAL_FUND, ETF, INDEX; options/bonds/cash skipped. `/` in symbols → `.`. Rows are updated in place (hidden flag + created_at survive), sold ones deleted. Job `schwab` every 60 min, before `quotes`; also at connect and "Refresh from Schwab" (6/h).
- While connected, the frame (and Home's total) uses only Schwab rows; manual rows stay saved and come back on disconnect. Disconnect deletes the link and synced rows. Frame note: expired → "Schwab sign-in expired · reconnect in the app"; <24 h left → "Reconnect Schwab in the app by <Wed>".
- 0031: provider check on `portfolio_lots`; owner policies split — users may only hide/show synced rows (trigger `portfolio_lots_guard`), can't insert or delete them, can't convert a manual row.

## Story time (2026-10-06, user: a picture book on the frame, pages turned from the phone "like a Kindle")
- Stories live in `web/src/render/story/` (`STORIES`, looked up only via `storyById`: own keys, `^[a-z0-9-]{1,40}$`). First book: "Plum and the Runaway Hat" (original text and art, 11 pages, weather-cat drawing language). Page type `story`; `npx tsx --tsconfig tsconfig.scripts.json scripts/story/plum.tsx` renders it to out/story/.
- `story_sessions` (0037): one open book per account (`story_id`, `page`, `seq`, `updated_at`, `frame_seen_at`); idle after 30 min. Start renders every page once into rendered_pages (`story/<id>-NN`, never touched by ensureRendered), saves the session, then removes another book's pages, then nudges the frame. Turn: only `page` and `seq` change. End: session + renders deleted, frame nudged.
- Manifest while a book is open: only the book, `auto_advance:false`, `quiet_hours:null`, `full_refresh_every:6`, `pinned` = current page, `config.story {seq, page, item_id, wait_url}`.
- Frame 0.2.3: `StoryListener` (device/paperframe/story.py) holds `GET /api/device/story/wait?seq=N` (server checks every 300 ms, answers on a new seq or after ~25 s; 120/min per device); a new seq → event "story" → that page with a partial refresh (no SD write, no ack). MIN_POLL_SEC 10. Older frames get the book but follow turns only at check-ins (the app says so).
- Check-ins: `poll_sec` 20 while `devices.fast_poll_until` (0038) is in the future (set for 15 min whenever the owner opens the Story screen), else 60.
- Library (0039 `story_library`, owner-read, server-written, never deleted by the app): first/last read, times read, last page; Story tab = Library (cover, blurb, record, Read on the frame / Read here). Story pages are kept after End story and when switching books; `STORY_ART_VERSION` (render/story/parts.tsx) is in their hash and in the phone URLs. `/api/story/page/[id]/[n]` serves the frame's saved page or renders it.
- App: Story tab. Phone turns at once (optimistic, taps merged, only the latest page is sent); Next/Back buttons, tap the picture (left third = back), swipe, arrow keys.

## Two-way notes (7.15, 2026-10-05)
- No button on the frame. `notes.seen_at` (0029) is set when the frame acks page `notes` **with the etag of the current Notes bitmap** (`markNotesSeen(owner, etag)`); it marks the newest four active notes created before that bitmap was rendered. An older cached picture doesn't count. Shown as "On the frame since 9:41 PM".
- `note_replies` (0029): `note_id, user_id, body ≤140, author ≤30 (the replier's first name)`; RLS owner-only, and only on the owner's own notes. The app shows replies under each note; "Reply" appears on family-link notes.
- Family side: `/n/<token>` greets the person and shows their whole conversation from the server (`conversation({token})`: their notes since `visible_from`, newest 60, seen time, replies), polled every 30 s; 240 checks/h per IP. App side: Notes → **Messages** (one thread per person, Reply on every message) and **Family** (add person, Copy link, Share, New link, Turn off).

## Weather picture (7.16, 2026-10-05)
- `settings.weather_art` (0030): `'cat'` (default) or `'icon'`. `WeatherData.art`; the Weather page draws `WeatherCat` (render/weather-cat.tsx, 120×105 viewBox at 128 px, ~2.4 px strokes) or the classic 120 px icon. Conditions: clear (sunglasses), clear night (asleep, moon), partly (sun peeking; at night the moon), cloudy, fog, drizzle (rain hat), rain (umbrella), snow (scarf), storm (wide eyes, ears flat, bolt). Home and Morning keep the outline icon (the cat's face is too small there). Contact sheet: `npx tsx --tsconfig tsconfig.scripts.json scripts/cat-sheet.tsx` → out/cat-sheet.png. RENDER_VERSION r19.

## News categories (2026-10-04)
- `NEWS_CATEGORIES` (business, world, us, technology, science); every source belongs to one. Settings shows a switch per category over its sources (the `news_prefs` per-source rows are unchanged), and everything downstream filters by enabled sources.
- The news job keeps 30 stories per category, and fetches and AI-digests only sources that at least one frame owner has on.


## Local events (2026-10-07, Ticketmaster Discovery API)
- Settings (0047/0048/0050): `events_place` jsonb `{label ≤40, lat, lon}` or null (= the weather city), `events_radius` 5–100 mi, `events_when` weekend|week|fortnight, `events_types` ⊆ music/sports/arts/family/comedy/film, `events_keywords` ≤5 × 40 chars (favourites, any type, searched first), `events_family` (drops crude/“18+”/“21+” titles and Ticketmaster `legalAgeEnforced` events). DB checks mirror `saveEvents`.
- `events_cache` (server-only, `revoke all`): key = sha256 of the whole choice; refreshed every 6 h by the jobs tick (5 calls/s spacing, a 429 never gets cached), right after a save (`after()`, ≤10 saves/h/user), rows older than 2 days deleted.
- Frame `events` page (`EventsData { title, source, events: { weekday, day, name, where, kind }[] }`, ≤8, two columns): only events still ahead; hidden when the cache is older than 24 h or empty. Credit "Events from Ticketmaster". New frames start with Events off (Settings → Pages); key `TICKETMASTER_API_KEY`.

## Kids' routine results (2026-10-07)
- `routines.results_time` (null = off, opt-in), `child_age`, `ai_messages` (default false, 0049). The results time must fall outside the routine's window and by 23:00.
- `routine_messages` one per routine + day, regenerated when `done_key` (the ticked steps) changes. AI (Haiku, 8 s, no retries) only when `ai_messages`; it gets age, morning/evening, step labels with the child's name removed, and counts; never the name. Every message passes `kidSafe`, else the vetted bank.

## Sync now (2026-12-31, device 0.2.5)
- Sync manifest `config.wake = {url, key, topic}` (only when `WAKE_SECRET` is set): `url` = the project's Supabase Realtime websocket, `key` = the public anon key, `topic` = `wake:` + first 40 hex of HMAC-SHA256(`WAKE_SECRET`, `paperframe-wake:<device id>`) (`web/src/lib/device/wake.ts`). The frame never saves `wake` to the SD card.
- Frame (`device/paperframe/wake.py`): joins `realtime:<topic>` (Phoenix vsn 1.0.0, public broadcast), heartbeats every 25 s, and on a broadcast with event `sync` queues `sync_now` (at most one every 10 s, 20 an hour). Backoff 5/15/60/300 s; it resets only after the line stays up 60 s. Without `python3-websocket` it just syncs daily (OTA updates install the package).
- Server: `wakeFrames(ids)` POSTs `/realtime/v1/api/broadcast` with the service key (4 s timeout, never throws). Callers: `POST /api/device/push` (answers `{ok, woken}`), story start/stop, new note (in `after()`), routine jump (only frames whose row changed).
- Nothing but "sync" goes over the line: content still comes from `GET /api/device/sync` over the frame's own token, so someone who learned a topic could at most trigger capped syncs.
- **Story turns (0.2.6):** `turnStory` (atomic: updates only if `seq` is unchanged, retries) broadcasts event `story` `{seq, page, item_id}` on the same topic. The frame follows turns over the line only while it is joined (`WakeListener.available`); when the line drops it switches back to the waiting request (`/api/device/story/wait`, kept for older frames), and when it joins mid-story it syncs once to catch up. Manifest `config.story.idle_sec` (30 min): an untouched book closes itself on the frame with a sync 30 s after that. `story_sessions.frame_seen_at` is set the first time the frame syncs the book ("The frame has the book" in the app).
