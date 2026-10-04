# QA 2026-10-04: Calendar integration (7.9)

**Scope:** the uncommitted 7.9 Calendar work (migration 0020, `lib/data/calendar*.ts`, the job, the Agenda page, Today on Morning, the Settings card, page lists, tests), plus a regression check on the render outputs.
**Auditor:** prd-qa. Read-only on code. The probes used throwaway scripts under `web/scripts/zz-qa-*.ts`, which were deleted afterwards. Crops are in `docs/qa/img/cal-*.png`.

## 1. Verdict

**Calendar: pass with 2 P1s.** Security is sound: the link stays server-side, SSRF is closed, the feed owner is checked on remove, and RLS is correct. There are two correctness bugs that show the wrong agenda: a day is silently skipped when space runs out, and long-running recurring series vanish. There are also several P2 time-zone and display edge cases. Rendering is 1-bit and crisp, and the crisp-text rules are met. The only rendering problem is that "…" still appears for long locations and titles.

## 2. Checks run

| Command | Result | Notes |
|---|---|---|
| `npx tsc --noEmit` | PASS (exit 0) | |
| `npm run lint` | PASS (0 errors, 4 warnings) | Warnings are pre-existing unused vars in e2e scripts |
| `npm run render:samples` + `render:stress` | PASS | |
| Pixel-value check on `out/*.png` | PASS | `agenda`, `stress-agenda-busy`, `stress-agenda-quiet`, `morning` and `stress-morning-*` are all 800×480 with values {0,255}. (`live-photos-02070981/69dab98c.png` contain 128/192, but they are stale leftovers from the rejected grey-mode experiment and were not regenerated. P3 cleanup.) |
| `scripts/check-calendar.ts` (local TZ, `TZ=UTC`, `TZ=Asia/Tokyo`) | PASS in all three | The fixture carries its own VTIMEZONE, so this check does not exercise the floating-time or missing-VTIMEZONE paths (see C-P2-1) |
| Parser probes (temp script) | 5 defects reproduced | See C-P1-2, C-P2-1, C-P2-2, C-P2-3, C-P2-4 |
| Agenda layout probes (temp script) | 2 defects reproduced | `img/cal-agenda-skipped-day.png`, `img/cal-agenda-gap.png` |
| rls-check, e2e:ui calendar/settings, e2e:live, device pytest | Not re-run | The developer reports 121/121, 16/16, 20/20 and 45 passed. Device code is untouched by this change. The :3002 server was left alone. |

## 3. Findings

| ID | Sev | Area | Evidence | Failure scenario | Recommended change |
|---|---|---|---|---|---|
| C-P1-1 | **P1** | Agenda fit | `web/src/render/pages/agenda.tsx:21-24` (day loop `continue`), `:29-31` (event loop `continue`); `docs/qa/img/cal-agenda-skipped-day.png` | Tomorrow has 4 events with locations, Wednesday's first event has a 3-line title, and Thursday has a 1-line event. Wednesday is dropped and Thursday is drawn, so the frame implies Wednesday is free. The same thing happens within one day: a long event is hidden and a later short one is shown, so the list is out of order. "and N more" does not reveal which day is missing. | Stop at the first thing that does not fit. In both loops, replace `continue` with "count every remaining event in this day and in all later days into `hidden`, then stop". Add a stress fixture for this case (the four days above). |
| C-P1-2 | **P1** | ICS recurrence | `web/src/lib/data/calendar-ics.ts:41` (`guard++ < 2000` counts iterations from DTSTART) | Probes: `FREQ=DAILY` since 2018-01-01 returns **0 events**, and `FREQ=WEEKLY;BYDAY=MO..FR` since 2019-01-07 returns **0 events**. Long-lived daily or weekday series ("Meds", "School run", "Standup") disappear entirely from Agenda and Morning with no error. | Do not cap by iteration count from DTSTART. Iterate cheaply while `next < from` with a much higher cap (for example 200k) and keep a small cap on emitted occurrences (for example 500). Alternatively, add a per-parse time budget. Add a check-calendar case: daily since 2015 must yield about 15 occurrences in the window. |
| C-P2-1 | P2 | Time zones | `calendar-ics.ts:25-26` (`toJSDate()` on floating or unregistered-TZID times) | `toJSDate()` uses the **server process** zone for floating times (no `Z`, no TZID) and for a `TZID=` that has no VTIMEZONE in the file. Under `TZ=UTC`, which is what Vercel uses, a "9:00 AM" `TZID=America/Chicago` event with no VTIMEZONE was stored as 09:00Z, so it shows as **4:00 AM** for a Chicago user. Windows TZIDs (`Central Standard Time`) behave the same way. The dev machine is America/Chicago, so this bug is invisible in local testing. | Pass the owner's `settings.timezone` (or the feed's `X-WR-TIMEZONE`) into `parseIcs`. Treat floating times as wall time in that zone. For an unregistered TZID, resolve the IANA name (plus a small Windows-to-IANA map) using an `Intl.DateTimeFormat` offset lookup. Add `TZ=UTC` to the check-calendar run, plus cases for floating time and for a TZID with no VTIMEZONE. |
| C-P2-2 | P2 | Cross-user integrity | `calendar-ics.ts:11-17` (`ICAL.TimezoneService.register` is process-global) | Probe: one feed's VTIMEZONE redefined `America/New_York` as +12:00. The *next* parse of a different feed that relies on NY without its own VTIMEZONE then put "9:00 AM NY" at 21:00Z on the previous day. On a warm serverless instance, one user's feed (malicious or just quirky Outlook definitions) shifts other users' events. The comment "duplicate… falls back" is also wrong: `register` silently overwrites. | Call `ICAL.TimezoneService.reset()` at the start of `parseIcs`, and again in a `finally` block. Register only this file's zones. |
| C-P2-3 | P2 | ICS recurrence | `calendar-ics.ts:19-21` | A VEVENT with `RECURRENCE-ID` and no master in the file is dropped. Probe: 0 events. Google exports exactly this shape when you are invited to a single instance of someone else's recurring meeting. | After `relateException`, push every exception whose master was not found as a normal single event, honouring `STATUS:CANCELLED`. |
| C-P2-4 | P2 | Multi-day events | `web/src/lib/data/inputs.ts:334` (`gte start_at now−2d`), `:337` (`keyOf` = start day only) | A vacation running Oct 2–8 (all-day) is shown only under Oct 2. On Oct 4 it is neither "Today" nor on Morning. A timed 3-day conference shows only on day 1. Anything that started more than 2 days ago is not even queried. | Expand each event into every local day it overlaps: for all-day events, `day … end−1`; for timed events, each day until `end_at`. Label later days "All day" or "Until 5:00 PM". Query with `end_at >= now` OR `start_at >= now−2d` (the fetch window already keeps events whose end is at or after now−1d). |
| C-P2-5 | P2 | Rendering / ellipsis | `agenda.tsx:46` (`lineClamp: 3`), `:47` (location `lineClamp: 1`), `morning.tsx:101`; `docs/qa/img/cal-agenda-gap.png` | Google locations are usually full addresses ("Coppell Middle School North, 120 Natches Trace, …"), so they render as "Coppell Middle School Nort…". Titles longer than 3 lines also end in "…". The user dislikes ellipses, and the 7.6 contract states "Nothing is cut with '…'". | Shorten locations server-side in `inputs.ts` to the first comma segment and to whole words within about 30 chars, with no ellipsis. For titles, let `rowHeight` budget the real line count (up to 4), or trim at a word boundary in `inputs.ts` with no "…". Add a stress fixture with a real-address location and a 120-char title. |
| C-P3-1 | P3 | DST day keys | `inputs.ts:340` (`localDate(now + i·24h)`) | Between 23:00 and 24:00 on the Saturday before spring-forward, the keys skip Sunday: "Tomorrow" shows Monday and Sunday's events vanish. In the first hour of fall-back Sunday, two keys hold the same date: Today and Tomorrow list the same events, and day 7 is lost. The page is corrected within an hour. | Build the keys from `todayKey` using `Date.UTC(y, m−1, d+i)` and format them in UTC. |
| C-P3-2 | P3 | Refresh atomicity | `web/src/lib/data/calendar.ts:38-45` | Events are deleted and then re-inserted. If the insert fails, the feed has 0 events, which contradicts "a failing feed keeps its last events". An `addCalendar` running concurrently with the job can double-insert, which duplicates events for up to 15 min. | Do the replace in one transaction: an RPC `replace_calendar_events(feed, jsonb)`. Or insert with a generation id first, then delete the old generation. |
| C-P3-3 | P3 | Error text | `calendar.ts:68`, `calendar-actions.ts:28` | An ical.js parse error echoes a raw ICS line (`invalid line … "<line>"`) into `calendar_feeds.last_error` and into `job_runs.last_error`, where the admin can see it. That could expose a private event line to the admin. The link itself never leaks (verified). | Map parse exceptions to a fixed message, for example "That link isn't a readable calendar (iCal/ICS) file." |
| C-P3-4 | P3 | Settings counts | `web/src/app/app/settings/page.tsx:60` | Up to 5×400 = 2000 events, but the PostgREST default caps the select at 1000 rows, so per-feed "N upcoming" undercounts. | Count per feed with `{ count: "exact", head: true }`, or use a grouped RPC. |
| C-P3-5 | P3 | Job budget | `calendar.ts:58-72`, tick `maxDuration 300` | Feeds are fetched sequentially with a 15 s timeout each, inside the same tick as render. About 20 dead or slow feeds would starve `render`. This is fine at the current invite count. | Fetch with bounded concurrency (for example 4) and an overall budget of about 60 s. Back off feeds that keep failing. |
| C-P3-6 | P3 | Types comment | `web/src/render/types.ts:67` | The comment says time is `"9:00"`, but the data is `"9:00 AM"` (`hm` is en-US 12h). | Fix the comment. |

**Verified OK (no finding):**
- **Link secrecy.** `calendar_feeds` has `revoke all` and no policies, and rls-check covers it. Only the admin client reads it. The Settings page sends only label, source, count, sync time and error (`page.tsx:59-64`). The form clears the URL after adding. Job errors carry the feed id only. `attempt()` logs only non-user errors, and `safeFetch` swallows fetch errors, so no URL appears in any message.
- **SSRF.** `safeFetch` uses `redirect: "manual"` and re-checks every hop against `CAL_HOSTS` (`safe-fetch.ts:42-45`). It requires https, port 443 and no userinfo. It allows at most 4 hops, caps the body at 5 MB while streaming, and checks the content type.
- **Invite gate.** The job checks `isAllowed` per user (`calendar.ts:59-63`). The actions call `requireUser`, which also checks `isAllowed`. RLS `owner_read` also requires `is_invited()`.
- **Input validation.** Labels go through `cleanNoteText(…,30)`. URLs are normalised against the allow-list, and duplicates and the 5-feed cap are checked before the fetch. Remove checks the id regex plus `.eq("user_id", user.id)`.
- **Ended events today.** Ended events are dropped (`inputs.ts:345`), and in-progress ones stay. The Today key uses the owner's tz. All-day events are keyed by the stored `day`, so they never shift.
- **Window.** The 7-day Agenda inside the 14-day fetch is consistent: the query covers now−2d to now+8d.
- **Fit.** The Morning Today fit always leaves room for at least one 3-line event, even with the worst-case 140-char note.
- **Crisp-text rules.** All are met: minimum 16 px text, 14 px caps labels (13 px floor), italic only at 22 px weight 400. Crops are in `img/cal-busy-smalltype-zoom.png` and `img/cal-morning-today-zoom.png`. The "10:30 AM" column fits its 82/86 px width.
- **Page lists.** Agenda is added consistently in migration 0020, `settings-options`, the push route, the manifest, the frame card, the home labels and the e2e cleanup.

## 4. Unapproved deviations needing a user decision
None. "Morning replaces the top story with Today on days with events" is recorded in PLAN.md 7.9 as part of the user-picked feature.

## 5. Traceability (7.9 only)
| Requirement (PLAN 7.9 / CONTRACTS "Calendar") | Status |
|---|---|
| Google/iCloud/Outlook by private ICS link, up to 5, server-only | Done (`calendar.ts:14-15`, 0020) |
| 15-min refresh, failing feed keeps last events | Partial: fetch failures are handled; a DB failure wipes the events (C-P3-2) |
| Recurrence, EXDATE, moved instances, cancelled, time zones, all-day | Partial: C-P1-2, C-P2-1, C-P2-2, C-P2-3 |
| Agenda page (Today \| next days, only with events in 7 days) after Morning | Done, with defects C-P1-1, C-P2-4, C-P2-5 |
| Morning Today block above the note, story only on days with no events | Done (`morning.tsx:95-112`) |
| RENDER_VERSION bump | Done (r15) |
| Tests: rls, e2e calendar, parser check | Done. The parser check needs TZ=UTC plus floating, long-series and orphan cases. |

## 6. Docs drift
- `docs/CONTRACTS.md:101` still says "Deviation from the original plan: no calendar block yet". Remove it, or point it to 7.9.
- `docs/PLAN.md:107` (7.6) still says "**No calendar** (deviation…)". Mark it as closed by 7.9.
- `docs/CONTRACTS.md:114` should add that Morning's top story is replaced by Today when there are events (PLAN says this; CONTRACTS doesn't). It should also say the Agenda shows how many more events there are when they don't fit ("and N more in your calendar"), and that times are formatted "9:00 AM" / "All day".
- `docs/CONTRACTS.md:113` says "a failing feed keeps its last events". Either make this true (C-P3-2) or qualify it.
- After the fixes, document the parser's time-zone rule: floating times and missing VTIMEZONEs are resolved in the owner's zone.
