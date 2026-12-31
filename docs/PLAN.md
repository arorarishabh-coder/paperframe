# Paperframe v1 — Build Plan

Source of truth: [PRD.md](PRD.md). Deadline: Sun 2026-09-27 night.

## Decisions (2026-09-26)
- Panel: **Waveshare 7.5" V2, 800×480**, driven **1-bit B/W** (4-grey mode was tried on 2026-10-04 and rejected by the user for its 10–15-flash page changes; the code stays behind `PANEL_MODE`). The profile stays configurable so a 10.3" panel can be added later.
- Text (user decision 2026-10-04, picked on the real panel from a 2×2 test): **Literata + 4-grey**. Pages snap to 0x00/0x80/0xC0/0xFF so the greys anti-alias text edges; page changes are full 4-grey refreshes; the clock ticks as a 1-bit partial refresh of its window only. Before that (2026-10-03): medium weight, 16px floor, no small italics.
- Hosting: **Vercel** (Next.js, Node runtime). Scheduled jobs are triggered by a free external cron (GitHub Actions) calling `/api/jobs/*` with `CRON_SECRET`, because Vercel Hobby cron runs only once a day.
- Storage: **Supabase Storage** (private `photos` bucket, per-user RLS). This replaces Cloudflare R2 (decided 2026-09-26: one fewer account; 1 GB free is ~200+ phone photos). Revisit R2 if the library outgrows it.
- Design: **`Files/Eink Frame v3.dc.html`** adapted to 800×480. Pages: **Home, Weather, Photo, Portfolio, Briefing** (Health screen dropped — needs iOS).
- Accounts (user decisions 2026-09-27): **invite-only** (D6), enforced in the app AND the database (`is_invited()` in every policy, sign-up hook). `ADMIN_EMAILS` (env) are always allowed; others are added with `npm run access -- add <email>` (Settings UI in Phase 4). Uninvited Google sign-ins are signed out and their auto-created account deleted. Each account is fully isolated: own data, photos, settings, frame. Enforced by RLS + storage folder policies and proven live by `npm run db:rls-check`. This supersedes PRD §2 "single household user". Every new user gets default settings on first sign-in.
- Push now (D8, user decision 2026-09-27): built. Claimed frames poll every 60 s; `push_id` triggers a full redraw. Removing an invite releases that person's frames (D10).
- Show on frame (user request 2026-10-03): built. Home → Frame card has a button per page the frame has; it's a Push now carrying `push_page` (migration 0011). The frame jumps there and holds it 5 min like a button press. The panel has no touch, so this and the optional GPIO buttons are the only ways to change page.
- AI: **Claude** (`claude-haiku-5-5`, moved from Haiku 4.5 on 2026-10-18 to cut cost) server-side only.
- Keys in `web/.env.local`: Supabase (URL, anon, service role), Anthropic, Finnhub, `NEXT_PUBLIC_SITE_URL`, `CRON_SECRET`. **Still needed:** a Google OAuth client, entered in the Supabase dashboard (not the env file).

- **2026-12-31 Sync now:** the frame still syncs once a day (2026-11-15), but from device 0.2.5 it keeps one idle Supabase Realtime line (not Vercel; ~25 s heartbeat) on a per-frame secret topic. The app's Sync now / Show on frame, new notes, a story starting or ending and a routine opening broadcast "sync" on it, and the frame syncs at once. User picked this over 5-minute polling or a held Vercel request.

## PRD gaps / risks (resolve before or during build)
- [x] **Panel input** (resolved: GPIO buttons, `device/paperframe/buttons.py`): most Waveshare/IT8951 panels have no touch. "Swipe on panel" → GPIO buttons (up/down/left/right) or auto-advance only. Confirm hardware.
- [ ] **Reuters RSS** (Phase 3) public feeds were retired in 2020 — treat as fallback-only; primary = BBC, NPR, Guardian, TechCrunch, Ars. AP has no official RSS.
- [x] **VIX** (moot: the design dropped VIX; Yahoo covers indices) isn't on Finnhub free tier → pull `^VIX` from Yahoo chart API.
- [x] **Server-side PNG rendering** (resolved: Vercel) on Cloudflare Pages/Workers can't run Pillow/canvas natively → Vercel (Node, `@vercel/og`/satori + sharp for dithering) is the simpler fit.
- [x] **Caption "never reuse"** (resolved: PK + append-only RLS) needs a per-user `caption_history` unique constraint.
- [ ] **Sunday-night target** is ~1.5 days: v1 cut = web + renderer + device agent; polish after.

## Phase 0 — Governance
- [x] CLAUDE.md (stack, conventions, guardrails, QA rule)
- [x] Data contracts: DB schema + `/api/device/sync` JSON schema
- [x] docs/WORK_LOG.md

## Phase 1 — Foundation
- [x] Next.js app + PWA manifest/service worker (installable; offline screen; icons from the panel renderer)
- [x] Google sign-in flow: `/login`, `/auth/callback` (PKCE code exchange, safe `next`), POST-only `/auth/signout`, session middleware guarding `/app`
- [x] App shell: header nav / phone tab bar, Home with frame status + swipe preview of the 5 pages; section stubs
- [x] Google provider enabled; real sign-in verified end to end 2026-09-27 (user created via Google, email confirmed)
- [x] Applied `0001_init.sql` to Supabase (2026-09-27) via `npm run db:migrate` (tracked in `_migrations`)
- [x] Supabase Storage `photos` bucket (private) + per-user folder policies
- [ ] Signed upload flow (Phase 4 Photos screen)

## Phase 1b — Device API (server side) ✅ 2026-09-27
- [x] `POST /api/device/register`: sha256-hashed token, **always unclaims**, random 6-digit code (15 min, rotates on sync), 5/min/IP rate limit (Postgres-backed)
- [x] `POST /api/device/claim` (session): 5 tries / 15 min / account, can't take a claimed frame, creates default settings
- [x] `GET /api/device/sync`: manifest from the owner's settings + `rendered_pages`, clock overlays, `item_interval_sec`, `pinned`, ETag/304
- [x] `GET /api/device/image/[page]/[item]`: owner's bitmap only, from the private `renders` bucket
- [x] `POST /api/device/ack`, `POST /api/device/unclaim`, `GET /api/device/log` (owner-checked)
- [x] Home frame card: claim by code, rename (RLS column grant), status, download log, disconnect
- [x] `npm run e2e:device`: the real Pi agent against the real API + DB, 25/25 (2 throwaway accounts, fully cleaned up)
- [ ] INTERIM: claimed frames show **sample** renders; Phase 3 renders per-user live data and marks rows dirty

## Phase 2 — Renderer (shared by preview + device) ✅ 2026-09-26
- [x] Panel profile 800×480 (1-bit, then 4-grey from 2026-10-04)
- [x] satori → resvg → 4-shade snap (`toPanelLevels`); Floyd–Steinberg 1-bit dither for photos
- [x] Home, Weather, Photo, Portfolio, Briefing templates (from design file)
- [x] `/api/preview/[page]` (sample data) + `npm run render:samples`
- [x] Device clock overlay (device side done; geometry in `web/src/render/overlays.json`, attached to items by the sync endpoint in Phase 1b)

### Where the build differs from the PRD (the design file wins)
- Weather: 8 hours + 7 days (PRD: 12 h + 10 days). The AI brief is a one-line italic outlook; the full brief moves to the PWA. AQI is shown in the details row. Rain % and the sparkline are back per user decision.
- Photo: caption in a 220px sidebar with clock + weather (PRD: 25% bottom band).
- Portfolio: 1-month value chart, 6 markets (S&P, Nasdaq, Dow, Russell, 10-yr, Bitcoin), 8 holdings (PRD: 15 tickers + VIX), 2 market headlines (the job should cap them at ~60 chars). Needs price history → Yahoo chart API.
- News → "The Briefing": 3 stories per screen with a kicker (section); horizontal nav = next 3. Body text is clamped at 7 lines, so extracts should be written to about 45 words.
- PRD §11 "grotesque + serif": the design uses Source Serif 4 only (design wins).
- **User decisions 2026-09-27 (QA D1–D5):** restored the PRD items the design dropped: daily rain % ("80% rain" under each wet day), the hourly 1px-bar temperature sparkline under the hourly icons, and 2 market headlines under the portfolio chart (chart shortened). Re-registering unclaims the device. The clock keeps ticking silently in quiet hours (partial only; the full refresh is deferred).
- Dropped from the panel: "Read more ›" / "AI summary ›" affordances — the panel has no touch; the summary modal stays in the PWA.

## Phase 3 — Live data ✅ 2026-09-27
- [x] Weather + AQI (Open-Meteo) per location + units; snapshot every 30 min; AI outlook (3–6 words, trimmed at a natural break) + ≤60-word brief, cached 6 h
- [x] Quotes: Finnhub for holdings, Yahoo chart for history/indices/fallback (previous close = prior daily bar, verified against Finnhub); 30 min intraday, once after 16:10 ET, immediately for new holdings; orphan tickers pruned
- [x] Market headlines (Finnhub general news) on the portfolio page
- [x] RSS ingest (5 sources) + URL/headline-similarity dedup, newest 40, no churn; article text → Claude extract (~45 words, frame) + summary (120–180 words, app)
- [x] AI photo captions (Claude vision, style/tone from settings), never reused (caption_history PK + retry), locked captions untouched; captioned right after upload
- [x] Per-user renders from live data with data fingerprints (redraw only on change; date rolls at midnight; stale items removed); pages without content are skipped
- [x] `/api/jobs/tick` (CRON_SECRET, timing-safe) + `npm run jobs` local runner; job_runs log
- [x] `npm run e2e:live` 18/18 (real APIs + Claude), full regression green
- [x] Production scheduler: D-E (GitHub Actions) was revised 2026-09-29 by the user to **Supabase pg_cron + pg_net** (`0010_scheduler.sql`, every 5 min; URL + secret in Vault via `npm run db:scheduler`), because a private repo's 5-minute runs would use ~8,600 of 2,000 free Actions minutes a month. `.github/workflows/jobs-tick.yml` stays as a manual trigger.
- [x] PRD §10 `/api/ai/*` endpoints → background jobs + on-demand buttons (user decision D-B, recorded deviation): Refresh weather (Home), New caption (Photos), Refresh prices (Portfolio); the longer weather brief is shown on Home
- Model: `claude-haiku-4-5` (user's choice). PRD "pool of ≥200 caption templates" replaced by AI + never-reuse history (recorded deviation).

## Phase 4 — PWA screens ✅ 2026-09-27
- [x] Home: frame status + claim + swipe preview (Phase 1b)
- [x] Settings: city search (Open-Meteo geocoding), units, time zone, page order/enable, auto-advance + dwell, photo interval, quiet hours, caption style/tone, news sources, People (invite list, owner only), sign out, delete account (wipes storage + rows, releases frame)
- [x] Photos: direct-to-Storage multi-upload (20 MB, format check, unreadable HEIC rejected with guidance), server thumbnails, instant reorder, pin (→ frame), caption edit + lock, delete, owner-only frame preview
- [x] Portfolio: holdings add/edit/hide/delete, totals + daily change once quoted, "not advice" note
- [x] News: stories from enabled sources, summary popup (cached AI summary or extract), empty states
- [x] `npm run e2e:ui` (Photos 21, Portfolio+News 20) + Settings suite (24, needs a test admin)
- [ ] AI caption "regenerate" and live quotes/news arrive with Phase 3

## Phase 5 — Device agent (Pi) ✅ 2026-09-26 (code + tests; not yet run on real hardware)
- [x] register → sync → display → ack loop (systemd unit, `install.sh`)
- [x] etag caching (manifest 304 + per-item bitmap cache), offline resume, backoff
- [x] partial/full refresh policy, clock overlay ticks, quiet hours, panel sleep, LEDs off
- [x] GPIO buttons (up/down/left/right) + manual hold; claim-code screen; offline screen
- [x] Mock device API (`device/tools/mock_server.py`) + 32 tests
- [ ] Run on a real Pi + Waveshare 7.5" V2 (verify driver partial refresh, button wiring)
- [ ] Server: re-render Home/Photo at local midnight (the date isn't overlaid, only the time)

## Phase 6 — QA + ship
- [x] `prd-qa` subagent (`.claude/agents/prd-qa.md`): audits against PRD/design/contracts, writes `docs/qa/` reports
- [ ] Headless QA of every page + preview screenshots
- [ ] Deploy; claim Pi; success criteria from PRD §13

## Phase 7 — Integrations & features (user picks 2026-10-04)
- [x] **7.1 Grey-shaded photos (2026-10-04):** dither photo panels to the 4 panel shades instead of 1-bit; re-dither stored photos (RENDER_VERSION bump).
- [x] **7.2 Family note board (2026-10-04):** a Notes page on the frame (newest 4, adaptive layout); `/app/notes` (post, remove, 1 day / 1 week / until removed); a **family link** `/n/<token>` lets family post with no sign-in (hash-only token, rate-limited, resettable). A new note redraws and jumps the frame to Notes for 5 min. Migration 0012; tests in `e2e-ui/notes.mjs`.
- [ ] **7.3 Air quality + pollen:** AQI is already on Weather. US pollen needs Google Pollen API (free monthly tier, billing account); Open-Meteo pollen is Europe-only.
- [x] **7.4 Commute (2026-10-04, built; live once GOOGLE_MAPS_API_KEY is set):** drive times to 2–3 saved places (user: "several saved places", all day) via a traffic-aware routing API (Google Routes); places set in Settings.
- [x] **7.5 Charles Schwab holdings (built 2026-10-06; live once Schwab marks the app Ready For Use):** user chose the **direct Schwab Trader API** over SnapTrade. Constraints: individual developer app at developer.schwab.com (approval lead time), OAuth with 30-min access and **7-day refresh tokens that can't be extended**, so the user must re-authorise weekly. Needs a re-auth reminder and a "Reconnect Schwab" button. Read-only use; never place orders. Holdings replace the manually entered ones.
- [x] **7.6 Morning briefing (2026-10-04):** a 'Good morning' page from 5 to 9 AM local, first in the order, that jumps to the front once a day outside quiet hours. It shows weather and outlook, drive times, the top story and the newest note. Since 7.9, today's calendar events replace the top story on days that have events. Migrations 0017 and 0018; tests in `e2e-ui/morning.mjs`.
- [x] **7.7 iPhone sleep + reminders (2026-10-04, user pick):** an Apple Shortcut pushes sleep samples and one Reminders list to `/api/apple/ingest` (Apple has no cloud API). Sleep is on Morning; Reminders is a page. Migration 0019; tests in `e2e-ui/iphone.mjs`. The guide wording still needs checking on a real iPhone.
- [x] **7.8 News categories (2026-10-04, user: "only business news"):** categories in Settings, per-category retention, and only in-use sources are fetched or digested.
- [x] **7.9 Calendar (2026-10-04, user pick; the top e-ink ask in our Reddit research):** *(link-based input replaced by sign-in in 7.11)* Google, iCloud and Outlook calendars added in Settings by their **private iCal (ICS) link** (no OAuth: works the same for all three and needs no Google app review). Up to 5 links, server-only, refreshed every 15 min; events from 1 day back to 14 days ahead. An **Agenda** page (Today | next days; only when there are events in the next 7 days) sits right after Morning, and Morning gets a **Today** block above the note (the top story shows only on days with no events, which closes the 7.6 "no calendar" deviation). Migration 0020; tests in `e2e-ui/calendar.mjs` (real Google holidays ICS), `scripts/check-calendar.ts` (recurrence, EXDATE, moved instances, time zones, all-day, cancelled).
- [x] **7.10 Notes to loved ones v2 (2026-10-04, user: "lets build notes to loved ones"; research: #2 e-ink use, top ask "save the doodles"):** draw on the phone (app and family link) and the drawing shows on the frame; notes that leave the frame go to History (Save / Show again / Delete; unsaved kept 90 days). Migration 0021; tests in `e2e-ui/notes.mjs` (draws real strokes on the pad).
- [x] **7.11 Connected accounts + My Day (2026-10-04, user: "build connect google calendar", "connect for Office 365 … calendar and also their emails … AI summarise … main tasks", "design a new screen", "remove the integration that requires a google calendar link"):** sign in with Google (calendar) or Microsoft 365 (calendar + opt-in email tasks via Claude); pasted iCal links removed (0024; iCloud no longer supported). New **My Day** page: today's events + tasks from email. Migrations 0023, 0024; tests in `e2e-ui/connect.mjs` (mock Google + Microsoft, real Claude on fake emails incl. a prompt injection). **Live once the user registers the Google and Microsoft apps** (see WORK_LOG for the steps).
- [ ] **7.12 Frame reliability (2026-10-04, user: "build a mechanism to sync the time and the entire app", "if i ship this product i cannot have this issue", "a way for the Pi to connect to any other wifi network when a user changes location"):** server-anchored clock with "--:--" fallback, offline badge, 2-min retry cap, paperframe-netd (Wi-Fi keeper, setup hotspot + captive page, clock, power report; observe mode first), app Wi-Fi panel ("add before you move") and offline warning. Migrations 0025, 0026. **Built and tested off-device; waiting for the Pi to be reachable, then an on-glass test before `actions = true`.**
- [x] **7.13 Remote management + OTA (2026-10-04, user: "there has to be a way to manage pi board", "build remote management first"):** Manage frame panel (health; refresh, restart, reboot, Wi-Fi setup, send logs), owner-triggered over-the-air updates with automatic rollback. Migration 0027. Frame software 0.2.1. **Needs one SSH install + on-glass test, then every later update goes through the app.**
- [x] **7.14 World Clock (2026-10-04, user ask):** up to 6 places in Settings; a page where every place's clock ticks on the frame. Migration 0028.
- [x] **7.15 Two-way notes (2026-10-05, user pick from the Reddit research, "there is not going to be any physical button"):** seen receipts from the frame itself + replies from the app, shown to the sender on their family-link page. Migration 0029.
- [x] **7.16 Weather cat (2026-10-05, user pick, Reddit A9):** the Weather page's picture dresses for the weather; Settings → Weather picture (cat default, classic icon). Approved departure from the design file's outline icon on the Weather page only. Migration 0030.
- Next (user asks, 2026-10-04): a simpler Apple Health connection than the Shortcut (options: one-tap shortcut link, Health Auto Export, wearable APIs, a Paperframe iPhone app); revisit every feature from the Reddit research with build status.
- Backlog (not picked yet): OTA device updates, offline alerts, countdowns, big-move alerts, shared lists, Home Assistant, shared albums, easy setup image, battery build, 7.8" 300 dpi panel.
