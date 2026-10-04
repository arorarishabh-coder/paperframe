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
- `note_links` (server-only): one family link per user, **only the sha256 of the token is stored**. The link `/n/<token>` lets anyone post a note to that user's frame without signing in. It is rate-limited per IP (20/h, Vercel's `x-real-ip`), per link (30/h) and per frame (60/h), with validation before any limit is charged. It dies when the owner makes a new link, turns it off, or loses access (invite list). Family notes last at most 1 week (`FAMILY_LIFETIMES`, enforced server-side). A new note's push doesn't overwrite a Show-on-frame tap from the last 60 s. `notes_expiry_after_created` (0013) rejects backdated expiry.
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

## Calendar (7.9, 2026-10-04)
- `calendar_feeds` (0020): `id, user_id, label (1–30), url (private ICS link), last_ok_at, last_error`. **Server-only** (`revoke all` from anon/authenticated): the link is a secret. The Settings page shows label, source (Google/iCloud/Outlook from the host), event count, last sync and error, never the link.
- `calendar_events`: `feed_id, user_id, title, location, start_at, end_at, all_day, day`. All-day events store their calendar date in `day` and UTC-midnight bounds (end exclusive), so they never shift across time zones. `location` is the first comma segment ("Main St Dental", not the full address). Owner-readable; written only by the server. On each refresh the new rows are inserted first and the older ids deleted after, so a failed insert keeps the previous events. Window now−1 day … now+14 days; at most 400 per feed.
- Parsing (`calendar-ics.ts`, ical.js) never depends on the server's zone: IANA TZIDs convert with Intl, non-IANA TZIDs (Outlook's "Central Standard Time") use the file's VTIMEZONE, floating times and unknown zones are read in the owner's `settings.timezone`. The zone registry is reset per parse. Recurring series expand with a time budget (1 s) and cheap skipping, so old daily series work; a single invited instance without its series is kept; CANCELLED is dropped. Tested by `scripts/check-calendar.ts` under TZ=UTC, America/Chicago and Asia/Tokyo.
- Links are accepted only from `calendar.google.com`, `icloud.com` (incl. `p*-caldav.icloud.com`), `outlook.live.com`, `outlook.office365.com`, `outlook.office.com`; `webcal://` becomes `https://`. Fetch via `safeFetch` (host allow-list, 5 MB cap, 15 s). Job `calendar` every 15 min; a failing feed (fetch or parse) keeps its last events and records a generic `last_error` (never the link or file contents).
- Frame: `agenda` page type (`AgendaData { clock, days: { label, events: { time, title, location }[] }[] }`, 7 calendar days by date arithmetic (DST-safe), labels Today/Tomorrow/"Thursday, Oct 8"); drawn only when there are events. Multi-day events appear on every day they span: start time on the first day, "All day" between, "Until 5:00 PM" on the last. `time` is "All day", "9:00 AM" or "Until 5:00 PM". Columns (Today | the rest) fill in order by estimated height and **stop at the first row that doesn't fit**, then "and N more in your calendar", so a hidden day never looks free. Titles wrap to 3 lines and are trimmed at a word boundary, never with "…". Morning gains `today: { time, title }[]` (all-day first; timed events drop off once they've ended).

## News categories (2026-10-04)
- `NEWS_CATEGORIES` (business, world, us, technology, science); every source belongs to one. Settings shows a switch per category over its sources (the `news_prefs` per-source rows are unchanged), and everything downstream filters by enabled sources.
- The news job keeps 30 stories per category, and fetches and AI-digests only sources that at least one frame owner has on.

