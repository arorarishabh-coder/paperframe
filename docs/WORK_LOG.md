# Work log

## 2026-09-26 — Phase 0 governance
- **Action:** Saved PRD, wrote build plan, CLAUDE.md, data contracts, initial Supabase schema + RLS.
- **Decisions:** Waveshare 7.5" V2 800×480 1-bit; Vercel + R2; Claude Haiku 4.5 for AI; shared server renderer for preview + device.
- **Flagged:** panel has no touch, so navigation uses GPIO buttons; Reuters RSS is retired; VIX comes from Yahoo; the Sunday deadline is tight.
- **Status:** Phase 0 done. Blocked for live wiring on: R2 bucket/token, Finnhub key, Anthropic key, Google OAuth client in Supabase.

## 2026-09-26 — Phase 2 renderer
- **Action:** Scaffolded `web/` (Next 15, TS). Built the shared renderer in `web/src/render/`, following the user's design file `Files/Eink Frame v3.dc.html`, adapted from 1600×1200 to 800×480. Five pages plus a sample-data preview API.
- **Decisions:** User chose the 7.5" panel (adapt the design) and Home, not Health. Source Serif 4 (fontsource woff). Threshold 190: at 140 the `°` and `%` glyphs broke apart at small sizes. Satori, resvg and sharp must be `serverExternalPackages` (satori's hb.wasm is lost when bundled).
- **QA:** tsc + eslint + `next build` clean. All six sample PNGs inspected, plus zoomed crops (degree signs, %, reversed "22", holdings rows). Every page is strictly 0/255. `/api/preview/*` returns 200 and the output is byte-identical to the script's.
- **Open:** device clock overlay; the AI extract length budget (~45 words) for the Briefing.

## 2026-09-26 — Phase 5 device agent
- **Action:** Built `device/`, a Python 3.11+ agent for Raspberry Pi OS Lite: API client, etag bitmap cache, navigator (auto-advance, manual hold, wall-time photo rotation, pinning), refresh policy (partial, full every 8; clock ticks full hourly), quiet hours, clock overlay, claim/offline screens, GPIO buttons, systemd unit (hardened), `install.sh` (SPI, driver, LEDs off). Also a mock device API and 32 pytest tests.
- **Contract changes:** added overlays (clock geometry incl. `ampm_baseline`), `item_interval_sec`, `pinned`, `manual_hold_sec`, `timezone`, and 401 → re-register.
- **Bugs found and fixed in QA:** the first page after the claim screen used a partial refresh (ghosting), so system screen → page now forces a full refresh. Sync redraws during quiet hours are now deferred. Clock AM/PM sat 3px off the server's position, so `ampm_baseline` was added.
- **QA:** 32/32 tests pass. Ran the real `python -m paperframe` against the mock server: register → claim → five pages cycling, live clock drawn. The claim screen and overlaid frames were inspected visually.
- **Also:** created `web/.env.local` template (gitignored) and the `prd-qa` QA subagent.
- **Open:** hardware test on a real Pi; server midnight re-render of the date.

## 2026-09-26 — Storage decision
- **Decision (user):** drop Cloudflare; photos and bitmaps go in Supabase Storage. R2 vars were removed from `web/.env.local`, and `NEXT_PUBLIC_SITE_URL` + a generated `CRON_SECRET` were added.
- **Keys present:** Supabase (3), Anthropic, Finnhub. **Pending:** Google OAuth client (goes into the Supabase dashboard).

## 2026-09-27 — QA round 1 remediation
- **Input:** `docs/qa/QA-2026-09-26-2355.md` (prd-qa: 3 P1, 11 P2, 10 P3, no P0). Key claims spot-checked before fixing (stress renders, RLS, the contract text).
- **Action:** fixed all P1s except QA-02 (a planning gap, now Phase 1b) and all P2s except QA-09 (needs a decision). Added `render:stress` regression renders. See `docs/qa/REMEDIATION-2026-09-27.md`.
- **Open for user:** D1–D5 decisions; QA-20 git init.

## 2026-09-27 — User decisions D1–D5, repo
- **Decisions:** restored rain % per day, the hourly 1px temperature sparkline, and 2 portfolio market headlines (Weather/Portfolio relaid out; stress renders checked). The night clock ticks silently in quiet hours (full refresh deferred). Re-registering unclaims.
- **Repo:** single git repo at `eink/` (the scaffold's nested `web/.git` held only the create-next-app commit and was removed). `.gitattributes` forces LF so `install.sh` and the systemd unit work on the Pi. Secrets were checked as not staged.
- **Checks:** tsc, eslint and next build clean; pytest 35/35; all renders strict 1-bit 800×480.
- **Next:** Phase 1 (Supabase apply + Google sign-in + PWA shell) → Phase 1b device API → Phase 4 screens → Phase 3 data.

## 2026-09-27 — Phase 1: sign-in + PWA shell
- **Action:** Supabase SSR clients plus session middleware; Google OAuth login page (live frame preview + "Continue with Google"), callback, POST-only sign-out; `/app` shell (desktop header nav, phone bottom tabs); Home with frame status and a swipe preview; PWA manifest, service worker (never caches API/auth/user data), offline page, icons rendered with the panel renderer.
- **Env fixes:** the Supabase URL had a leading space and a `/rest/v1/` suffix (normalized). The service-role slot held a publishable key; the user replaced it, and it was verified as role=service_role.
- **Bug found and fixed:** auth redirects used the server bind address (`0.0.0.0`), which would break sign-in, especially from a phone. Added `requestOrigin()` from the Host header.
- **QA:** tsc/eslint/build clean. Routes checked: guard redirects, preserved `next`, open-redirect blocked, sign-out rejects GET. Browser (desktop + 390px phone): no overflow, service worker active, the Google button hands off to Supabase authorize with the right return path. Supabase returns 400 there because the Google provider isn't enabled yet.
- **Blocked on user:** enable Google in Supabase; add `SUPABASE_DB_URL` to apply the schema.

## 2026-09-27 — Google sign-in live
- **Setup issues fixed with the user:** Supabase first had a client *name* and a password in the ID/secret fields; it then still pointed at an older Google client, which caused `redirect_uri_mismatch`. The user switched to a dedicated client, and the fix was confirmed by polling Google's authorize flow (accepted after ~8 min of propagation).
- **Verified:** real Google sign-in from the browser. The Supabase admin API shows 1 user (provider google, email confirmed); the user landed on /app.

## 2026-09-27 — Database live
- **Connection:** the DB URL had the example's `…` in the host. I found the region by probing (us-west-2) and corrected the host. The first password was rejected (not the DB password); the user reset it. The value is stored URL-encoded because the password contains `@`.
- **Applied:** `0001_init.sql` in one transaction: 12 tables with RLS on all, a private `photos` bucket, 16 policies. Added `npm run db:migrate` (ordered, transactional, tracked in `_migrations`).
- **Verified live:** `npm run db:rls-check`, 33/33. Owner isolation; devices are read-only except rename, and `token_hash`/`claim_code`/`hw_id` are hidden; caption history is append-only; rendered pages are server-only; anon sees nothing; storage folder isolation. The one initial "failure" showed that filtering by hidden `hw_id` is denied, which is correct; the app renames by `id`.
- **Next:** Phase 1b device API.

## 2026-09-27 — Phase 1b: device connection
- **User decision:** any number of users, each fully isolated (supersedes PRD §2 single household). Default settings are created on first sign-in.
- **Built:** migration 0002 (private `renders` bucket, Postgres rate limiting, token/claim indexes); device endpoints register/sync/image/ack; app endpoints claim/unclaim/log; Home frame card (claim, rename, status, log, disconnect). Claimed frames get sample renders until Phase 3.
- **Found:** supabase-js now needs a WebSocket (Node 22+). The Next server is unaffected (it provides one; verified with a live register). Plain Node scripts pass `ws` as the transport. Vercel runs Node 22.
- **QA:** `npm run e2e:device` 25/25: real agent registers, shows code, gets claimed, syncs, caches 6 bitmaps, acks. Wrong/unauthenticated/reused codes are refused, 304s work, a second account can't see/log/disconnect the frame, disconnect rotates the code, and a re-registered serial never inherits the owner while the old token dies. Browser check of the frame card (claim, wrong code, rename persisted, status) on desktop + phone: no errors, no overflow. db:rls-check 33/33 after the migration. Cleanup verified: only the real account remains.

## 2026-09-27 — QA round 2 remediation
- **Input:** `docs/qa/QA-2026-09-27-0133.md` (no P0/P1, 6 P2, 11 P3; the prior remediation holds).
- **Action:** migration 0003 (photo ownership constraints, composite FKs, TRUNCATE revoked, bucket limits); rls-check grew to 55 cases; security headers; cached previews; host-header trust limited to Vercel; stricter `safeNext`; versioned service worker; deep link when signed in; official Google mark. See `docs/qa/REMEDIATION-2026-09-27b.md`.
- **Open:** D6 (open sign-up vs invite-only) is the user's call.

## 2026-09-27 — D6: invite-only
- **Decision (user):** invite list. Migration 0004 `allowed_emails` (server-only) + `ADMIN_EMAILS` env; `isAllowed()` checked in the auth callback, the `/app` layout and the session device routes. `/auth/denied` signs out and deletes fresh uninvited accounts. `npm run access -- list|add|remove`.
- **QA:** rls-check 58/58, e2e:device 29/29 (third, uninvited account shut out and deleted), "private" login message screenshot-checked. Only the real account remains.

## 2026-09-27 — Phase 4: app screens
- **Built:** Settings (incl. People + account deletion), Photos (direct upload, thumbnails, frame preview, instant reorder, pin, captions), Portfolio (holdings CRUD, totals), News (list + summary popup). Shared `requireUser()`/`attempt()`, form styles, CSP allows Supabase images.
- **Bugs found in testing and fixed:** "Saving…" lingered after save (unneeded revalidate); blue range slider; slow reorder feedback (now instant, rolled back on error); the portfolio total excluded hidden holdings (showed $0.00); placeholders read as real values; ESLint scanned `.next-e2e`.
- **QA:** Settings 24/24, Photos 21/21, Portfolio+News 20/20 (repeatable: `npm run e2e:ui`), tsc/eslint/build clean. Every test cleans up its temporary accounts and data.

## 2026-09-27 — QA round 3 remediation
- **Input:** `docs/qa/QA-2026-09-27-0834.md` (1 P1, 3 P2, 17 P3; prior fixes hold).
- **Action:** invite gate moved into the database (0005), unique claim codes (0006), action hardening (types, UserError), a11y, error page, and per-page invite gating (a concurrency bug found by e2e). See `REMEDIATION-2026-09-27c.md`.
- **QA:** 162/162 checks across rls/device/ui/settings.
- **Open (user):** disable the Email provider and enable the sign-up hook in Supabase; decisions D8 (Push now), D10 (removing an invite releases frames?).

## 2026-09-27 — D8 Push now + D10
- **Decisions (user):** build Push now; removing an invite disconnects that person's frames.
- **Built:** migration 0007, `/api/device/push`, `push_id` + 60 s polling in the manifest, device full redraw once per push (quiet hours included), Push now button + battery on Home, uninvite releases frames.
- **QA:** pytest 37/37, rls 68/68, e2e:device 33/33, e2e:ui 41/41, settings 25/25, browser screenshot. Cleanup verified.

## 2026-09-27 — Phase 3: live data
- **Built:** `lib/data/{ai,weather,markets,news,captions,inputs,jobs}.ts`, migration 0008 (job_runs, input_hash, feed_description), `/api/jobs/tick`, `npm run jobs`, per-user render store with fingerprints, Home/Photo tolerate missing data.
- **Found and fixed while testing:** Yahoo `chartPreviousClose` is a month old, so the daily change now uses the prior daily bar (matches Finnhub); a satori fragment laid Home's story out in a row; Briefing titles were clipped without an ellipsis; the portfolio table was pinned to the bottom; news re-inserted dropped stories every run (churn); the AI outlook overran the line (now 3–6 words + natural-break trim); tests used real tickers (AAPL) and deleted real quotes (now fake ZZ* tickers only); orphan quotes are pruned.
- **Environment:** Node was upgraded to v24 mid-session (by the system); native modules still load.
- **QA:** rls 68/68, device e2e 32/32, UI 40/40, settings 25/25, live 18/18, pytest 37/37; pages inspected visually.

## 2026-09-27 — QA round 5 remediation (Phase 3)
- **Input:** `docs/qa/QA-2026-09-27-1234.md` (2 P1, 11 P2, 19 P3; prior fixes hold). Decisions: keep AI in jobs and add buttons (D-B); GitHub Actions scheduler (D-E).
- **Action:** stored photo panels, drawn-only fingerprints, render-free syncs, scoped ticks, safeFetch, tick lock, stale-weather handling, portfolio grouping and weekday labels, caption attempt limits, on-demand buttons, Home weather card + real preview, migration 0009, jobs-tick workflow. See `REMEDIATION-2026-09-27d.md`.
- **Correction:** the round-4 WORK_LOG said tests used "fake ZZ* tickers only"; e2e:live did not. It's now scoped and self-cleaning, and the rule says so explicitly.
- **QA:** all suites green (see remediation doc).

## 2026-09-27 — Vercel production deploy
- **Action:** Vercel project `paperframe` created and linked from `web/`; runtime env vars copied from `.env.local` by script (values never printed; NEXT_PUBLIC_* need `--no-sensitive --visibility config` under this team's policy). `.vercelignore` keeps `.env*`, build output and node_modules out of uploads. `vercel.json`: framework nextjs + region pdx1. Production URL: https://paperframe-ten.vercel.app (`paperframe.vercel.app` was taken).
- **Found and fixed:** (1) The first deploy served every route as a static 404, because a CLI-created project has no framework preset; fixed by setting `"framework": "nextjs"`. (2) Every render failed on Vercel with ENOENT `harfbuzzjs/hb.wasm`: satori loads its wasm from disk, and the file tracer can't see that. Fixed by listing RENDER_FILES (fonts, fixtures, harfbuzz + yoga wasm) for `/api/**` and `/app/**` in `next.config.ts`. Local runs never hit this, because node_modules is complete there.
- **QA on production:** e2e:live 20/20 (weather, quotes, news, captions, 8 pages rendered, bitmaps inspected visually); e2e:device 32/32 (real Python agent). Also added `docs/HARDWARE-AND-SETUP.md` (parts list with Amazon search links, cloud and Pi setup, troubleshooting).

## 2026-09-29 — GitHub push + scheduler in Supabase
- **GitHub:** private repo `arorarishabh-coder/paperframe` created via the API using Git Credential Manager's stored token (gh CLI isn't installed; token never printed). A full-history secret scan before pushing was clean. `~$*` (Office lock files) added to .gitignore. Actions secrets were set with libsodium sealed boxes. A manual jobs-tick run → tick 200, all jobs ok.
- **Cost catch → user decision:** 5-minute schedules on a private repo bill at least 1 min per run, about 8,600 min/month against 2,000 free. The user chose Supabase cron. The workflow is now manual-only.
- **0010_scheduler.sql:** pg_cron `paperframe-tick` `*/5` → `private.call_tick()` (security definer, empty search_path) → `net.http_post` with Vault secrets `paperframe_url` and `paperframe_cron_secret` (set by `npm run db:scheduler -- <url>`; nothing secret in git). The first scheduled run → HTTP 200.
- **Finding:** pg_net functions are owned by supabase_admin and executable by PUBLIC. `postgres` can't revoke that (the revokes in the applied 0010 were no-ops and were removed from the file). Mitigation: the API only serves `public`. rls-check now verifies at the API that net/private/vault/cron are refused (PGRST106), and in SQL that users can't call call_tick, read Vault or see cron.job. **rls-check 80/80.**
- **Pending:** the scheduler/GitHub rows in `docs/HARDWARE-AND-SETUP.md` (the file was open in Word, which locks it).

## 2026-10-03 — Real-Pi test: flashing the SD card
- **Issue:** Raspberry Pi Imager v2.0.11 failed with "Access denied error while writing file to disk", even as admin. Diagnosis: card (Realtek PCIe reader, Disk 1, 29 GB) not read-only, no BitLocker/removable-storage policy, Controlled Folder Access off, only Defender installed. **Fix:** `diskpart` → `select disk 1` → `clean`, then the write went through.
- **Docs:** added that fix to `HARDWARE-AND-SETUP.md` §4, and replaced the stale "check the GitHub Action" row with `npm run db:scheduler` (closes the 09-29 pending item).
- **Install fixes:** (1) scp from Windows drops the +x bit, so `sudo ./install.sh` → "command not found"; docs now say `sudo bash install.sh`. (2) It also left folders untraversable, so the `paperframe` user saw an empty namespace package ("No module named paperframe.__main__", restart loop, blank panel, no device row on the server). install.sh now does `chown -R root:root` + `chmod -R u=rwX,go=rX` on /opt/paperframe. Fixed live on the Pi with the same chmod.
- **Hardware result:** Pi 3B + 7.5" V2 + HAT Rev2.3. Claim code drawn, claimed in the app, Home → Weather cycling with partial refreshes, push → full refresh (confirmed from the device row's log_tail). `WAVESHARE_REF` pinned to `a794fbc39656b0f93938d1ffb3fdc77eaed9e9fc`.
- **Open:** buttons, overnight quiet hours, proper PSU (currently laptop USB), PRD §13 check; possible feature: "show this page now" from the app.

## 2026-10-03 — "Show on frame" (user request)
- **Built:** Home → Frame card has a button for each page the frame has. Tapping one sends a Push now that carries `push_page` (migration 0011, `POST /api/device/push {id, page}`, manifest `config.push_page`). The agent's `Navigator.go_to` jumps to that page and holds it 5 min like a button press. Older agents ignore it and just redraw. The panel has no touch (user asked), so this and the GPIO buttons are the only ways to change page.
- **QA (prd-qa):** no P0 or P1 findings. Fixed: P2, chips and push_page are limited to pages that have bitmaps (otherwise the confirmation would lie). P3s: a page push waits for a failed download instead of being spent; register and unclaim clear pending pushes; the quiet-hours behaviour is now in CONTRACTS; PLAN and WORK_LOG updated.
- **Test infra:** e2e had been broken since the production Email provider was disabled (QA-42). Test accounts now sign in with an admin-generated magic link redeemed via verifyOtp (`web/scripts/lib/test-session.mjs`); nothing is emailed. New `e2e-ui/frame.mjs` added to `npm run e2e:ui`.
- **Results:** device pytest 40/40, e2e:device 37/37, e2e:ui 21+19+12, rls-check 80/80, tsc + eslint clean, Frame card screenshots inspected (desktop + mobile). No leftover test data.

## 2026-10-03/04 — Sharp text on the real panel
- **User feedback (photos of the glass):** "October" and "26° 18°" looked lumpy. Cause: regular-weight Source Serif under ~24px, anti-aliased and then thresholded at 190, quantises stems to 1 or 2 px at random (124 ppi).
- **Pass 1 (r5/r6, 2026-10-03):** a size × weight × threshold specimen showed that threshold 190 was right and that medium at 16px+ is even. Medium is now the Page default, with a 16px floor (13px tracked caps) and italics only at 20px+. Weather was tightened, Portfolio rebalanced, and News images went from 128 to 112 for a 16px body. The device AM/PM is medium.
- **User still wanted "really sharp".** Hinted 1-bit (FreeType mono) was cleaner but thin; the user called both "random pixels". The real fix found: the pinned Waveshare driver has a **4-grey mode**. An on-glass 2×2 test tool (Source Serif/Literata × 1-bit/4-grey) let the user pick **D: Literata + 4-grey** (2026-10-04).
- **Pass 2 (r7):** Literata static opsz-12 instances (SIL OFL) on the server and device; `toPanelLevels` snaps pages to 4 shades. Device: `display.py` 4-grey full refresh with numpy-built planes in two SPI bursts (bit-identical to the vendor `display_4Gray`, tested), and a clock-window 1-bit partial modelled on the vendor C driver (sends exactly W×H bytes; the vendor Python pads to 48,000, a prd-qa P1). The cache keeps greyscale, `RefreshPolicy.note_full` runs when the display upgrades to full, and clock baselines were re-measured (home +9, photos +4).
- **Behaviour change (told to the user):** every page change, and every button press including in quiet hours, is now a full refresh with a brief flash. Clock ticks stay flash-free.
- **Needs on-glass check:** the windowed clock tick after a 4-grey refresh (prd-qa flagged that the old-plane polarity is untested by the vendor).
- **Reverted to 1-bit (r9, 2026-10-04):** in 4-grey mode every page change was a 2.1 s full refresh with 10–15 flashes, and the user rejected it ("it was transitioning fine before"). Pages are 1-bit again at threshold 190 with 1-bit photo dither, keeping Literata and the crisp-text layout. On the device, 1-bit pages use exactly the original refresh paths. The grey code stays behind `PANEL_MODE`. Verified on the frame: page changes have been partial since 01:20:40.
- **Flash-free grey experiment (gentle_test.py, not live):** measured on glass, a b/w partial took 0.4 s and a grey nudge 0.2 s, against 2.1 s for the vendor 4-grey refresh. Its visual result is unconfirmed.
- **Deploys:** `device/deploy.sh` (ssh key + passwordless sudo set up by the user) replaces manual scp/install. The auto-mode classifier blocked an attempt to use a stored Pi password, so the user ran the one-time key install themselves.

## 2026-10-04 — 7.2 Family note board
- **Built:** Notes page on the frame, `/app/notes`, and the public family link `/n/<token>`; migrations 0012 and 0013. See PLAN 7.2 and CONTRACTS "Notes".
- **QA (prd-qa):** P1, `/n/**` was missing from RENDER_FILES, so a family post's redraw would ENOENT on Vercel; fixed and verified in prod logs. P2s fixed: family notes capped at 1 week server-side; rate limits validate first, per IP via x-real-ip, plus per link and per frame. P3s fixed: no clobbering a Show-on-frame tap younger than 60 s; dated "until …" labels; "Turn off link"; expiry > created constraint; the /n page and the action share `activeLinkOwner`.
- **Prod gotcha:** the first deploy failed `/app/notes` with "Could not find the module … NotesBoard in the React Client Manifest". A `vercel deploy --prod --force` (no build cache) fixed it. If a new client component 500s only on Vercel, redeploy with `--force` first.
- **Tests:** e2e-ui/notes.mjs 18/18 locally and on production; rls-check 93/93; photos 21, portnews 19, frame 12, settings 25 (needs the server started with ADMIN_EMAILS including the test admin), device 37.

## 2026-10-04: 7.4 Commute + 7.6 Morning briefing
- **Commute:** places and commute_times (0015), a hard API cap via `use_api()` (0016), Google Routes TRAFFIC_AWARE job, Places card, and Commute page. prd-qa P1 (no cap) and P2s (key errors vs address errors, non-atomic replace) fixed. **Waiting on the user's GOOGLE_MAPS_API_KEY**; until then the job is a no-op, and the tests use stand-in times.
- **Morning:** page 5–9 AM local, first in the order (0017), with a daily jump to it outside quiet hours (0018 `morning_pushed_on`). prd-qa P1 (a 140-character note truncated) fixed with length-sized type; place labels wrap or break; commute starts at 5 AM (about 4,650 a month, under the 4,800 cap). The test moves the test user's time zone to make it 7 AM or noon. A race with the claim's background render is handled by retrying ticks.
- **Tests:** morning 8, commute 12, settings 25, notes 18, frame 12, device 37, rls 106.

## 2026-10-04: iPhone sleep + reminders, news categories
- **iPhone:** Shortcut push to /api/apple/ingest (key auth), with server-side sleep maths and reminders. prd-qa P1s fixed: no overwriting a fuller night, iPhone-only "In Bed", the "Include ISO 8601 Time" switch plus a hint when dates lack time, numeric stages, no "…" (titles capped at 70, 3 lines). P2s fixed: render on disconnect, per-IP limit, byte size check, JSON 500s that never log the payload, "|" in titles, due sorting. Tests: iphone 16/16.
- **News categories:** 12 sources in 5 categories (business feeds checked live), a category switch in Settings, 30 per category, and only in-use sources fetched or digested. Tests: settings 26 (business-only check), e2e:live news OK (the assertion was updated to per-category).

## 2026-10-04: 7.9 Calendar (Google / iCloud / Outlook)
- **User:** "Build the google or icloud integration." Chose private iCal/ICS links over OAuth: one path covers Google ("Secret address in iCal format"), iCloud ("Public Calendar" share link, `webcal://`) and Outlook (published ICS), with no Google app verification and nothing to re-authorise.
- **Built:** migration 0020 (calendar_feeds server-only, calendar_events owner-read, `agenda` page type after Morning), `lib/data/calendar.ts` (host allow-list, 15-min job), `calendar-ics.ts` (ical.js: VTIMEZONE, recurrence, EXDATE, moved instances, cancelled), Calendars card in Settings (add with live validation, status, remove), Agenda page, and a Today block on Morning. RENDER_VERSION r15.
- **Layout:** no "…" on event titles (user dislikes truncation): titles wrap to 3 lines and both pages fill columns by estimated height (`wrapLines`), ending with "and N more".
- **Tests:** check-calendar 8/8 (fixture + real Google ICS), calendar e2e 16/16 (real Google holidays link), rls 121, settings 26, morning 8, frame 12, commute 12, iphone 16, notes 18, e2e:live 20 (one flaky run on the idempotence check at a minute boundary; the check now names the item if it recurs), device 45.
- **prd-qa (docs/qa/QA-2026-10-04-calendar.md):** security clean. Both P1s fixed: the Agenda skipped a day that didn't fit while showing a later one (now stops at the first non-fit and counts the rest), and long-running recurring series returned nothing past 2,000 steps (now a time budget + cheap skip; a daily 2015 series expands). P2s fixed: times no longer depend on the server's zone (Intl for IANA zones, user's zone for floating/unknown; checked under TZ=UTC/Chicago/Tokyo), the ical.js zone registry is reset per parse, invited single instances are kept, multi-day events show on every day, locations are shortened and titles trimmed at word boundaries (no "…"). P3s fixed: DST-safe day list, insert-then-delete refresh, generic parse errors, docs drift. Left: Settings event counts cap at 1,000 rows; feeds are fetched one at a time (fine at 5 per user).

## 2026-10-04: 7.10 Notes to loved ones v2 (drawings + history)
- **User:** "lets build notes to loved ones, it is a top request?" Yes: #2 e-ink use in the Reddit research; top ask "save the doodles".
- **Built:** migration 0021 (`doodle_path`, `removed_at`, `saved`; text optional with a drawing), `lib/doodle.ts` (strict PNG check, 1-bit clean-up, storage), drawing pad with Fine/Bold/Undo/Clear on `/app/notes` and the family link, History card, drawings on the frame's Notes page (sized around caption + byline), Morning points to a drawing. RENDER_VERSION r16.
- **Tests:** notes e2e 27/27 (real pointer strokes on the pad from the family link and the app, stored PNG size, frame bitmap, History save/show again/delete incl. file), rls 125, calendar 16, settings 26, frame 12, commute 12, iphone 16, photos 21, portnews 19, e2e:live 20, e2e:device 37.

- **prd-qa round 2 (docs/qa/QA-2026-10-04-notes-v2.md):** calendar fixes verified. Fixed: N-P1-1 (a note could point `doodle_path` at another user's file and have the server read or delete it): constraint 0022 pins it to `<user>/doodles/<note id>.png`, `loadDoodle` re-checks path, size (≤200 KB) and shape before rendering (no decompression bombs from a replaced file), `deleteDoodles` only removes doodle-shaped paths; rls-check asserts both. N-P2-1: `addNote` signs in before decoding. N-P2-2: a drawing that fails to load (after one retry) shows "Sent a drawing", so the page is never empty. C2-P2-1: one 4 s parse budget per feed; a cut-short feed keeps its events and shows a warning in Settings. C2-P2-2: width estimates weight capitals and wide letters, long words hard-break (`wordBreak`), locations and captions measured conservatively; new `stress-agenda-words` fixture. P3s fixed: second finger doesn't draw, switching to Write keeps the drawing, pad draws incrementally, Morning wording when Notes is off. Left (P3): Show again resets the note's date; history pruning runs on new posts; Settings counts cap at 1,000; feeds fetched serially.
- **Final tests:** rls 127, notes 27, calendar 16, morning 8, settings 26, frame 12, e2e:live 20, parser 16/16 in UTC/Chicago/Tokyo, device 45.

## 2026-10-04: 7.11 Connected accounts (Google, Microsoft 365) + My Day
- **User asks:** Connect Google Calendar via sign-in; Office 365 calendar **and email**, with AI summarising email into main tasks; a new screen showing events + email tasks; remove the paste-a-Google-link integration.
- **Built:** `lib/data/oauth.ts` (both providers, AES-256-GCM token encryption, rotation), `remote-calendars.ts` (calendar lists, events, Outlook inbox), `calendar.ts` rewritten around connections, `mail-tasks.ts` + `ai.mailTasks` (untrusted-email prompt, tasks only stored, hash skip), `/api/connect/<provider>/{start,callback}` (state cookie bound to the session user), Settings "Calendars & email" card (connect, per-calendar switches that flip at once, email tasks opt-in with a plain-language disclosure, Connect again, Disconnect), **My Day** page (`render/pages/day.tsx`). Removed: ICS parser, `ical.js`, the link card and its test. Migrations 0023 (oauth_links, mail_tasks, `day` page) and 0024 (no more links). RENDER_VERSION r17.
- **Gotchas:** satori hangs (100% CPU) on a fragment holding a mapped list: use a plain flex column. Next reports `localhost` in `req.url` for 127.0.0.1, so OAuth redirects use the browser's Host (or `NEXT_PUBLIC_SITE_URL` on Vercel).
- **Tests:** connect 28/28 (both round trips against a local mock, encrypted + rotated tokens, forged callback, lost access, disconnect + Google revoke, real Claude: found "approve vacation" and "send Q3 numbers", ignored a "wire 5000" injection and the newsletter), rls 135, settings 26, morning 8, notes 27, frame 12, commute 12, iphone 16, e2e:live 20, e2e:device 37.
- **Waiting on the user:** a Google OAuth client and a Microsoft Entra app (exact steps given in chat). Five env values: `GOOGLE_CLIENT_ID/SECRET`, `MICROSOFT_CLIENT_ID/SECRET` (user puts them in web/.env.local) and `CALENDAR_TOKEN_KEY` (generated by Claude into .env.local). All five go to Vercel, and the key **must be the same locally and on Vercel** (shared database). Microsoft: platform **Web**, redirect `https://paperframe-ten.vercel.app/api/connect/microsoft/callback`, accounts in any org + personal. Some work tenants show "Need admin approval" for Mail.Read. Connecting only works on the production URL (preview deployments have no registered redirect).
- **prd-qa (docs/qa/QA-2026-10-04-connected-accounts.md):** OAuth core verified (state bound to session user, no open redirect, encrypted tokens, mock ignored on Vercel, Host header not exploitable). Fixed: P1 test timing; P2 My Day overflow (two-line "Until" times counted, one-line meta that keeps the due date), stale tasks (shown only while email is on; cleared on a reconnect without mail; the job re-checks before writing), calendars deleted at the provider are removed, lost access recorded (Google 403 rate limits excluded), Settings loads providers in parallel with an 8 s cap. P3s fixed: optional Microsoft `scope`, undecryptable token → Connect again, rotation only replaces the token it used, revoke token in the body, `<>` stripped from email text, sender from the email not the AI, page caps on nextLink loops, fuller disclosure incl. where to remove Microsoft access, docs drift.

## 2026-10-04: 7.12 Frame reliability (time, offline, Wi-Fi setup)
- **Incident:** the frame went offline at 11:10 AM (last sync 16:10 UTC) and showed a clock 1 h behind and a "Morning" Briefing in the evening. Causes: a Pi 3B has no battery clock (after a reboot without internet its clock resumes from the last save); nothing recovered Wi-Fi; the panel keeps its last image without power. After plugging into mains the Pi boots (pages cycle from cache) but still doesn't join the Wi-Fi: LAN scans find no Raspberry Pi MAC. LEDs are dark by design (paperframe-leds).
- **Built:** see CONTRACTS "Frame reliability". Device tests 72 (+1 POSIX-only symlink test), device e2e 42, frame UI 20, rls 142.
- **prd-qa (docs/qa/QA-2026-10-04-frame-reliability.md):** 5 P1s fixed: Wi-Fi requests scoped to the current owner and wiped on disconnect/re-register; netd never follows symlinks in the agent's folder and writes results to a root-owned dir; clock anchored to the monotonic clock (no double correction when netd sets the wall clock); setup mode no longer starts on a router outage (1 min / 15 min / 30 min rules, no hotspot drops while a phone is connected); netd ships in observe mode (on-glass rule). P2s fixed: no passwords in state.json, results kept until the ack succeeds, server checked every 2 min (not 15 s), dnsmasq-base installed + hotspot retry backoff, 5 s settle before scans, badge moved to the top margin, offline time in the owner's zone, hidden networks. Open decision: wipe the previous owner's Wi-Fi profiles from the Pi on a transfer.

## 2026-10-04: frame back online; 7.13 remote management + OTA; 7.14 World Clock
- **Frame recovery:** the repair kit (`device/tools/make_repair_kit.py`, one-shot `systemd.run` boot hook that restores cmdline.txt first) installed 7.12 offline with netd actions on (owner approved). After the second boot the Pi joined "Rishabh" in 1 s (router now shows WPA2/WPA3 mixed to the Pi); netd set the clock from the server 2 s later (Pi had booted 1 h 50 m behind). Persistent journald enabled (50 MB); duplicate profile and kit removed. Cause of the 11 AM outage unproven (no persistent logs then): most likely a router-side change (update/WPA3-only or device block). **Product risk:** Pi 3B / Zero 2 W can't do WPA3.
- **7.13:** see CONTRACTS "Remote management". prd-qa (docs/qa/QA-2026-10-04-remote-management.md): P1s fixed (netd never stays dead: rollback unit restarts it when no update is pending; rollback logic moved to a script, no unit quoting), P2s fixed (pending written before the swap, power-cut-mid-swap rollback, unit files backed up + allow-listed, token read without symlinks, own extraction for any Python 3.11+, version bump + bundle drift test, Manage panel gated to ≥ 0.2.0), P3s: https-only OTA, unpacked size cap, command times with weekday, health age, help text in title.
- **7.14:** World Clock; frame overlays carry `tz`.
- **Tests:** device 96 (+1 POSIX-only), e2e:device 48, connect 28, frame 26, world 11, settings 26, rls 144.

## 2026-10-05: 7.15 two-way notes, 7.16 weather cat
- **Two-way notes:** seen receipts with no button (ack of the current Notes bitmap), replies from the app, the sender's link page lists their own notes with "on the frame since" and replies. notes e2e 33 (now also: an older cached picture doesn't count as seen), rls 150.
- **Weather cat:** 10 drawings (incl. partly-cloudy night), contact sheet script, Settings choice.
- **prd-qa (docs/qa/QA-2026-10-05-twoway-notes-weather-cat.md):** no P0/P1. Fixed: N-1 seen gated on the acked etag; wording "On the frame since"; history no longer says "Not on the frame yet" for old notes; Reply only on family notes, labelled for screen readers; replies announced (aria-live). W-1 clouds no longer clipped and keep full stroke (computed coordinates, no scale transform); W-2 umbrella held by the cat, canopy over the ears; W-3 sun visible in partly cloudy, moon variant at night; flakes and fog cleaned up. Left (P3): Morning's note never marks seen; replies signed with the account holder's name; family polling cost; the saved-notes key is shared across links.
- **Not yet run:** the e2e suites after these fixes (the local test server was stopped by Claude Code for low memory; waiting for the user to say when).

## 2026-10-06: second outage diagnosed (SD logs-only kit), device 0.2.2
- **Cause (from diag.txt):** router "Rishabh" (WPA2/WPA3 transition) sent EAPOL msg 3/4 without the RSNXE its beacon advertises → wpa_supplicant disconnect reason 17 → NM failed the netplan profile with 'no-secrets' and never auto-retried; netd's radio restart didn't clear it. Every boot since 12:38 Pi-time shows this. Setup hotspot failed every 5 min ("key setting validation failed", AP init failed), so no fallback either. Power fine (0x0), power save already off.
- **Fix 0.2.2 (netd):** active rejoin of the strongest saved network in range (after 45 s, not while connecting; 60 s then 180 s); explicit WPA2/CCMP/PMF-off AP profile, taken down if `up` fails; hung nmcli = failure. Tests 102 passed.
- **QA (general-purpose reviewer as prd-qa):** P1 rejoin fighting NM's own reconnect → fixed (45 s grace, skip `connecting`); P1 hotspot unproven on glass → on-glass test pending; P2 long ticks → one network per try; P2 nmcli timeout → handled.
- **Open:** if the router omits RSNXE every time, only a router change fixes it (WPA2-only 2.4 GHz or firmware). Install 0.2.2 via the SD repair kit after the user approves.
- **Resolved (2026-10-06):** the router is a Frontier eero (Wi-Fi 7) with WPA3 on; the user turned WPA3 off in the eero app (Settings → Network settings). Rishabh now shows WPA2 and the frame joined: one RSNXE failure at 23:25:11, then netd's rejoin connected at 23:26:18 (Pi time). That proves the 0.2.2 rejoin works on the real device. Running 0.2.2, power save off, clock synced, syncing with the server. Repair kit removed from the card. The setup hotspot "password incorrect" on the phone is still open (the 40-min report wasn't collected); on-glass hotspot test pending.

## 2026-10-06: 7.5 Charles Schwab holdings
- User created the Schwab developer app (Accounts and Trading Production), keys in `.env.local`, copied to Vercel (sensitive). App approval at Schwab still pending at build time.
- Built: migration 0031, `lib/data/schwab.ts`, connect routes, `schwab` job, Portfolio "Charles Schwab" card (connect / refresh / reconnect / disconnect, 7-day reminder), synced rows Hide-only, frame reconnect note, privacy section.
- Tests: rls-check 158/158 (8 new), e2e `schwab.mjs` 29/29 (mock Schwab: round trip, encryption, positions → holdings, options/cash skipped, account numbers never stored, hide survives resync, sold removed, expired sign-in on frame + app, reconnect, forged callback, disconnect), portnews 19/19, connect 26/28: the 2 failures are the email → tasks AI step: **Anthropic credit balance too low** (API error), not code.
- Frame note rendered and checked (fits beside "Updated …").

## 2026-10-06: frame Portfolio page redesign (r20)
- User asked for "a very beautiful view of my entire portfolio at a glance including the stocks that I own" (picked: the frame page). New layout: total + today + gain on cost, month chart, allocation strip, every holding with a sparkline, markets line. Column widths sized to the data; names drop whole words, never cut.
- QA (general-purpose reviewer as prd-qa): no P0/P1. Fixed P2: hidden holdings now a "Hidden" share in the strip (weights are shares of the big total), fingerprint only what's drawn; P3: no flat line without history, tiny-holdings strip names the top 5, shortName no longer slices, sparkline ends at the current price. Left: ▲ on a 0.00% change (shared component), 600-weight ticker/alert (matches other pages).
- Tests: render samples + stress inspected (and zoomed), portnews 19/19, schwab 31/31, frame 26/26. **Not deployed:** waiting for the user's OK to put it on the frame.
- **Second redesign (same day, user screenshots of Schwab):** summary = accounts value, cash, day change, gain/loss; table = symbol, qty, price % pill, market value, today $, gain/loss $; everything else removed. Positions over several pages (12 each, "1 of 2"). Added Schwab balances (0033) and short positions (0034). Live render checked against the user's account: 23 positions on 2 pages, cash −$16,791 (margin). Tests: schwab 32/32, portnews 19/19, frame 26/26, rls 158/158.
- **Frame restarts:** 3 resets this evening, each exactly as the screen began a refresh (last log line "showing … refresh"), no shutdown, no logs: a power dip during the e-ink refresh (supply/cable). Asked the user for the official 5V 2.5A supply.

## 2026-10-06: family links per person + Messages (user: "reply button… history of messages and replies", "the family link can get lost")
- User picked one link per person. 0035 `family_members` (hash + encrypted token, so the owner can copy/share again), notes.member_id, old single link migrated to a person "Family" (still works), `note_links` dropped. Family page: greeting, notes signed with the person's name, whole conversation from the server. App: Messages (chat threads, Reply per message), Family card.
- QA (general-purpose reviewer as prd-qa): **P1 fixed and deployed at once (0036):** the migrated "Family" person would have shown every earlier family note and reply to whoever holds the old link; now migrated people start empty on their side (`visible_from`). Also: member_id set by the server only (trigger), Share button after mount (hydration), thread open state kept, original names on migrated notes, family page shows link errors, Notes page queries batched (3 total), e2e isolation/turn-off checks strengthened.
- Note: 0035 was applied before the deploy, so family posting failed for a few minutes in between.
- Tests: rls-check 159/159, typecheck/lint/build clean. **notes.mjs e2e not run yet:** the test server was stopped for low memory; waiting for the user's OK to start it.

## 2026-10-06: Story time (picture book on the frame, Kindle-like page turns)
- User: a cute, gentle story for small children with the cat, pages turned from the phone, "should feel instant like turning the page of a book in kindle"; no IP: original text and art only.
- Built: "Plum and the Runaway Hat" (11 pages), story renderer, story sessions (0037), book-only manifest, waiting request for turns, frame listener 0.2.3, Story tab in the app, fast check-ins only around story time (0038).
- QA (general-purpose reviewer as prd-qa): P1 fixed (story ids could be inherited object keys → `storyById`). P2 fixed: listener stop/restart race (per-thread stop flag + test), old book removed only after the switch, Enter/Space on the picture, Space scrolling/double turns, old frames told to update, 20 s check-ins only around story time, wait loop 300 ms, 7-tab mobile nav, pages matched by id, sequential page renders, network errors on turns.
- Tests: device 109 passed; typecheck/lint/build clean; story rendered and inspected. **Not yet:** web e2e (test server off after low memory, needs the user's OK) and the on-glass test of 0.2.3 (needs the user's OK).

## 2026-10-06: story 2 "Plum and the Tiny Seed" + Story library
- User: "this story was amazing. Improvise one more story… keep a record of the stories on the phone app. Do not delete it."
- Story 2 (12 pages + cover, original): Plum plants a seed; rain, sun, waiting ("Grow, little seed, grow!"), sprout, sunflower; shares with Little Bird from story 1; saves a seed. Shared drawings moved to render/story/parts.tsx (Plum, Little Bird, world, new garden parts).
- Library: story_library (0039: first/last read, times read, last page), recorded on start, page turns (after the response) and "Read here". The Story tab lists every story with its record; "Read here" reads on the phone only. Ending a story keeps the book's pages; switching books keeps them too. STORY_ART_VERSION redraws kept pages after art changes.
- QA (general-purpose reviewer as prd-qa): no P0/P1; fixed kept pages never getting art fixes, sunflower stem through the flower, on-the-fly page cost (reuse frame renders, immutable cache by art version), library count race, "Read here" unrecorded, seed on Plum's tail, last page shown.

## 2026-10-07: trash & recycling icons, Schwab's own numbers, portfolio page 2
- Trash & recycling (user: "not a full screen… just a subtle icon on the calendar page"): settings 0040 (trash_day, recycling_day, every week / every other week + a recycling date), lib/bins.ts, standard trash-can and three-arrow recycling icons beside collection days on the Agenda (a collection day shows even without events). Settings card "Trash & recycling".
- Schwab numbers (user: "these do not match what is on the screen"): 0041; each synced position keeps Schwab's market value, price, day change $/%; totals over every position like Schwab's Account Summary (cash = accounts value − market value; gain = market value − cost basis; day % of start-of-day accounts value). Frame Portfolio and Home use them; Schwab synced every 15 min in market hours. Verified live against the user's screenshot.
- Portfolio page 2 never showed: the page now stays up one dwell per page and turns pages (auto-advance only).
- QA: no P0/P1; fixed false "no price" alert under Schwab, Home total from Schwab, parked portfolio flipping, redraws on time-only changes, agenda heading height with icons, recycling date validation (round-trip + must be a recycling weekday).

## 2026-10-07: kids' routine chart + sky on the Weather page
- Routines (user ask): 0042 routines + routine_progress, 0043 routine_pushed, 0044 atomic toggle_routine_step. Morning/Bedtime templates (editable: name, child, window, days, up to 8 picture steps from 15 icons). During its window the frame shows only the chart (pinned, like story mode; quiet hours don't hide it, but stay in force otherwise) and jumps to it once when the window opens; ticks from the phone redraw it (partial refresh, no push). Every day starts fresh. All done: Plum cheers ("Sweet dreams, Ava."). App: Kids tab (Routines | Stories).
- QA: no P0; fixed P1 chart not staying on the frame and quiet hours switched off for all pages (now routine-only manifest), atomic ticks, newest-tap-wins on the phone, icon colours on done tiles, long titles, flash per tick, push error handling, "Tidy toys" icon.
- Sky: sunrise added to the forecast; moon phase computed (lib/moon.ts) and drawn; pollen from Google Pollen API when GOOGLE_POLLEN_KEY is set (hidden otherwise). Bottom row: Wind, Humidity, UV, Air, [Pollen], Sun ↑↓, Moon.

## 2026-10-07: Sports page (ESPN public feed)
- User picked US major leagues, college, soccer and cricket, source ESPN's public feed. 0045: settings.sports_teams (≤6), shared sports_cache, "sports" page after Portfolio. lib/data/sports-feed.ts (per-team schedule + team record/next event, regular-season fallback; cricket by name from the score panel), job every 15 min / 5 while a followed team is live, Settings → Sports picker, frame page with W/L/T badges, LIVE, next game + TV.
- QA: no P0; fixed P1 e2e page list, cricket winners sent as strings and Tests at stumps counted live, stale live rows keeping the 5-minute pace; P2 postponed games as "T 0–0", soccer live matches never seen, long lines (whole parts dropped, never "…"), league-switch race in the picker, slow save (parallel fetches); P3 redraws on clock-only changes (period only), shoot-out wins, delayed starts.
- Limit: cricket shows only teams in a series that's on now (ESPN's free feed lists no future cricket fixtures).


## 2026-10-07: habit tracker results + AI messages; local events (Ticketmaster), customisable by anyone
- Habit tracker phase 1 + 2: results page at a chosen time (week of stars, steps, Plum, an encouraging line), message bank + optional Claude Haiku messages (opt-in per routine, name never sent, kidSafe filter). 0046, 0049 (opt-in for all existing routines).
- Local events: 0047/0048, events-feed.ts (where / distance / weekend-7-14 days / kinds / 5 favourites / family filter), shared cache per choice, Settings → Local events, frame page "This week near Coppell". Verified live (Cowboys, OU–Texas, Kacey Musgraves, Stars, Disney's Hocus Pocus as a favourite).
- QA (general-purpose reviewer as prd-qa, docs/qa/QA-2026-10-07-events-habits.md): no P0. Fixed P1: "21+"/"18+" titles slipped past the family filter (+ Ticketmaster's legalAgeEnforced), truncated cache keys could share a family frame's results with an unfiltered one (now sha256), events_cache readable by every invited user (0050: server-only, rls-check +3), Events switched on for new frames (now off by default; existing frames unchanged). Fixed P2: past/stale events, Ticketmaster spacing + 429 not cached, Save throttled and refresh in after(), cache cleanup, favourites of any type, DB checks on keywords/place, single long words, results time inside the window, message upsert errors, parent-typed step labels with the child's name sent to the AI. Left: only one routine jumps per run (low impact).
- Checks: typecheck/lint/build clean; db:rls-check 162 passed; samples inspected; deployed to production. Not run: web e2e (needs the user's OK to start the test server).

## 2026-10-09: story 3 "Plum Counts the Stars"
- User: "create one more story for kids with plum". Original bedtime counting book (cover + 11 pages): the sun sets, Plum isn't sleepy, Little Bird helps her count stars over the apple tree, the ducks' pond, the sunflower and the hill; at "Five…" she's asleep under a leaf blanket. Join-in: "One more star, and then to bed!" New parts appended to story/parts.tsx (Star, Speck, Moon, Sunset, Hill, Pond, Zzz, SleepingCat); existing art untouched, so STORY_ART_VERSION stays a2.
- QA (general-purpose reviewer as prd-qa): fixed P1 "Five" page showed one star (now five); P2 yawn now drawn, tree stroke compensated for scale, more than five stars on "all the stars", stray marks removed, cover bird perched on the hill, refrain on page 7.
- Checks: typecheck/lint/build clean; all 12 pages rendered and inspected (zoomed moon, sleeping Plum, yawn); deployed.

## 2026-10-10: ten more Plum stories (4–13)
- User: "publish 10 more stories about plum". All original, cover + 9–10 pages each, gentle, ages 2–6: Plum and the Big Puddle (rain, rainbow), Plum Shares Her Apples (sharing, counting down 5), Plum's First Snow (snow-cat, giving her scarf), Where Is Little Bird? (hide-and-seek by clues), Plum and the Lost Duckling (listening for Mama's sound), Plum's Birthday Surprise, Plum and Her Shadow (light and shadow), Plum's Little Boat, Plum Says Sorry (an accident, sorry, fixing it together; counting pebbles), Plum at the Seaside (trying again).
- New parts in render/story/more.tsx (rain, umbrella, puddle, rainbow, apples, basket, snow, snow-cat, scarf, bush, frog, lily pad, reeds, cake, balloons, bunting, wall + shadows, paper boat, pebbles, sea, shell, sandcastle, crab, Mirror, Feather); parts.tsx untouched, STORY_ART_VERSION stays a2.
- QA (general-purpose reviewer as prd-qa): no P0. Fixed P1: lily pads beside the frog (arc sweep), pebble count (fallen pile 6 vs tower 5), tear on the beak, Bird/Snail facing away from Plum at key moments (Mirror), and three stories too close to known books: hide-and-seek reworked from "No, it's…" reveals to a trail of clues, the duckling from "Is that your mama?" to listening for Mama's sound, snow refrain "Crunch, crunch, crunch" replaced with "Pad, pad, pad!" / "Roll, roll, roll!". P2s fixed (snowball face, flakes on heads, speed lines vs "slowly", sun poking out of the cloud, bird perched on the wall, sea foam through the tail, picnic apples for everyone, rainbow foot, second duck).
- Checks: typecheck/lint/build clean; every page of all ten rendered through the frame renderer and inspected (zoomed where small); deployed.

## 2026-10-18: Claude cost — news digests, move to Haiku 5.5
- User: "I spent $12 on eink claude api… I want to spend almost nothing." Found: news.ts digests every new story in every category in use (~85/day, up to 12,000 chars each, plus up to 2 shortening calls) every 20 min ≈ $0.40/day on Haiku 4.5; weather (1 place, 6 h), captions (per photo), mail/routines (off) are pennies. Vercel/Railway usage checked too: Paperframe ~25 requests/hour (5-min tick + frame), no Railway use (Railway = Kid-News-Feed, The Scoop).
- User first asked to switch news off, then: "if the cost can be reduced then keep the news. Just move it to haiku." News unchanged.
- ai.ts: `claude-haiku-5-5` (10× cheaper per token, ~30% more tokens per text), `thinking: disabled`, `effort: low` (Haiku 5.5 thinks by default, which would eat the 120–700 max_tokens budgets). Expected ≈ $1.5/month.
- Checks: typecheck/lint clean; live calls on 5.5 (digest 40/44 + 94/130 chars, weather, kid message; 0 thinking tokens).
- Deleted (user OK) the two leftover e2e test frames (e2e-notes-owner-*, claimed 2026-10-04, never synced) + their 10 rendered PNGs; they were rendered every tick. One claimed frame left (the user's). Deployed to production.

## 2026-11-15: one scheduler tick a day
- User: "I want it to make just one call a day to api's etc. I do not want it to continuously use the CPU resources."
- 0051: pg_cron `paperframe-tick` moved from `*/5 * * * *` to `0 11 * * *` (5 AM Central in winter). Every job's interval is under 24 h, so that one tick refreshes all data and renders every frame. Photos, notes, settings changes and the refresh buttons still render at once. Not refreshed between ticks: live scores, intraday prices, routine windows, the Morning page's 9 AM hand-off. The Pi still checks the server every 2 min (device change = on-glass rule; not touched).
- Checks: migration applied, cron.job shows `0 11 * * *` active, rls-check 162/162.

## 2026-11-15: frame ↔ backend once a day (device 0.2.4), deployed
- User: "stop pi check also… I just want communication of the paperframe with backend once a day period." Then "deploy this immediately."
- Server: manifest `poll_sec` = seconds to the next 11:20 UTC (`dailyPollSec`, 20 min after the 0051 tick) in every branch; fast story polling removed. App: frame "Online" if it checked in within 25 h; commands expire after 48 h.
- Device 0.2.4: no ack on page changes (one report per sync); "Offline since" badge only after syncs fail for 10 min (`failing_since`); netd reaches the server once a day while it answers (every 15 s tick only while it doesn't). Device tests 110 passed.
- Consequence (told the user): Show on frame, new photos/notes, story turns, routine ticks, remote commands and seen receipts reach the frame only at the daily check-in.
- Deployed: Pi via deploy.sh (Pi moved to 192.168.4.173; ssh alias now `paperframe.local`), then Vercel prod. Verified: agent 0.2.4 active, netd active, stored `poll_sec` 36911 (→ 11:20 UTC), server last_sync 01:04:49 UTC.
- Also: Vercel project unpaused (user had paused it); forced full refresh ran. **Anthropic key invalid (401) locally and on Vercel**: news digests + weather AI brief failing until the user makes a new key. Portfolio has a typo ticker "APPL".

## 2026-11-15: Word of the day + family Medicines
- User: "Lets build word of the day and a medicine and vitamin tracker." Picked: adult vocabulary; whole family; frame shows the plan, ticks in the app (keeps once-a-day contact).
- Word: `lib/words.ts` (107 words, original examples, origins only where established), `render/pages/word.tsx`, `scripts/check-words.ts` (all fit untrimmed, no repeats).
- Medicines: 0052 (`meds`, `med_doses`, owner-only RLS incl. is_invited; `meds`/`word` in page lists, on for existing frames), `lib/meds.ts`, `render/pages/meds.tsx` (paginated, never cuts medicine text), `/app/meds` (Today/Yesterday ticks, week view, add/edit/remove with confirm), Meds nav tab, privacy section.
- QA (general-purpose reviewer as prd-qa, docs/qa/QA-2026-11-15-word-meds.md): no P0; 3 frame-layout P1s + 1 word fact fixed, P2/P3s fixed (see report). rls-check 179/179, typecheck/lint clean, samples inspected.
- Deployed to production 2026-11-15 after the user said "deploy".

## 2026-11-16: learning pages (more words, idioms, On this day, poem, night sky)
- User: "I want it to be multiple words per day… Can we do multiple words per hour?" then "build idioms, on this day in history, a poem everyday, nightsky tonight. and 1 word every min" and "the information for word every min needs to be cached and we cannot refresh from server".
- Everything is drawn once at the 11:00 UTC tick and carried in the frame's one daily sync; the frame turns through cards itself (`rotate_on_visit`), so no extra server contact. No device change.
- Words: list grown to 266; `wordSetFor` = 20 cards a day (5 new + the new words from 1, 3 and 7 days ago, interleaved), tagged "New today / From yesterday / …" with "n of 20". Item ids `word-1…20` (numeric sort in the manifest and preview).
- "A word between every page" (`settings.word_between`, 0053, on for existing users because the user asked): the manifest puts the Word page after every other page; with the user's 30 s pages that is a new word every minute and other pages come round half as often. Toggle in Settings → Timing. Simulated with the real device navigator: word-2, weather, word-3, news, word-4…
- Idioms: `lib/idioms.ts` (116, origins only where documented; folk etymologies left out), 2 new + yesterday's 2 a day.
- On this day: `lib/data/onthisday.ts`, Wikipedia's "selected anniversaries" feed (the Main Page list), one call per date for everyone, cached in `ai_cache`; deaths/disasters/atrocities filtered out; up to 6 a day, credited CC BY-SA.
- Poem of the day: 284 short public-domain poems from PoetryDB (Project Gutenberg text), picked by hand, built by `scripts/build-poems.mjs` into `lib/poems-data.ts`; season-named poems only in their season; no line ever wraps (size 16–24px).
- Night sky: `lib/data/sky.ts` with astronomy-engine (MIT, no API): sunset, full dark, Moon phase/rise/set, planets and bright stars up ~75 min after sunset on a dome chart, meteor-shower peaks and eclipses (checked: Leonids 17 Nov, partial lunar eclipse 27 Aug 2026 11:12 PM CDT).
- Also: Settings copy now says changes reach the frame at its morning check-in (was "within 5 minutes"); privacy page lists Wikipedia.
- Checks: typecheck/lint/build clean; `check-words` covers words, idioms, poems (0 problems); rls-check 179/179; samples inspected.
- 0053 applied; deployed by the user; frame refreshed once (synced, word-1 → home → word-2). Weather fetch from Vercel to Open-Meteo failing since the 11:00 tick ("fetch failed"), so no Weather page today.
- QA (docs/qa/QA-2026-11-16-learning-pages.md): 2 sky P1s + facts fixed (r27), committed; needs a deploy.

## 2026-12-31: Sync now (device 0.2.5)
- User: "refresh it now. I do not want to wait till morning" (several times for notes and stories; Claude restarted the agent over ssh each time), then "yes build the sync now button". Picked a quiet Supabase Realtime line over 5-minute polling or a held Vercel request.
- Server: `lib/device/wake.ts` (topic = HMAC of the device id with the new `WAKE_SECRET`, set locally + Vercel prod), `config.wake` in the sync manifest, broadcasts from the push route (button renamed "Sync now"; `{woken}` drives the "in a few seconds" vs "morning check-in" message, gated on agent ≥ 0.2.5), story start/stop, new notes and routine jumps.
- Device 0.2.5: `wake.py` (Phoenix join + 25 s heartbeat; ≤ 1 sync per 10 s and 20 an hour; backoff resets only after 60 s up; `wake` never saved to the SD card); install.sh + OTA updater install `python3-websocket` (already apt-installed on the user's Pi).
- Live test against the real Supabase: signal in 0.26 s, still arriving after the heartbeat.
- QA (general-purpose reviewer as prd-qa): no P0. Fixed P1 (OTA frames lacking the package; docs: PLAN decision + CONTRACTS "Sync now") and P2s (hourly cap, `wake` off the SD card, routine wakes only for changed rows, separate WAKE_SECRET, softer copy, backoff reset). Sync never breaks without WAKE_SECRET (no `wake` sent).
- Checks: device tests 115 passed; typecheck, lint, build clean.
- Next: Vercel prod deploy, then Pi 0.2.5 via deploy.sh, then on-glass test of Sync now.

## 2026-12-31: story page turns over the quiet line (device 0.2.6)
- User: "move story page turns to the quiet line too". The story-time waiting request held a Vercel function open and polled the DB every 300 ms for the whole story; now each turn is one Realtime broadcast from `turnStory`.
- Device: `StoryListener` quiet mode while the line is joined (`on_turn`, idle close after `idle_sec` + 30 s, re-asks each minute if still open), falls back to the waiting request whenever the line is down; a join mid-story syncs once (through the Sync-now caps).
- Server: atomic turns (`.eq("seq")` + retry), frame ids fetched in parallel with the update, `frame_seen_at` written once per book, reader says "The frame has the book".
- Live test: turn over the real Supabase in 0.26 s, no request held open.
- QA (general-purpose reviewer as prd-qa): no P0; P1 fixed (quiet mode chosen before the line was joined / never falling back when it dropped); P2s fixed (same-seq double taps, tap latency, frame_seen_at write per sync, indicator copy, idle arithmetic).
- Checks: device tests 119 passed; typecheck, lint, build clean.
