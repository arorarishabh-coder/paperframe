# QA 2026-10-05: two-way notes (520f4d4) + weather cat (uncommitted)

## 1. Verdict
**Two-way notes: pass with 1 P2 (false "seen" receipts). Weather cat: pass with 3 P2 visual defects. No P0/P1.** The privacy model holds: a family-link holder can only read notes they posted, plus the replies to those notes. Docs have not been updated for either feature.

Scope was a static review plus the light checks below. Because the machine is low on memory, I did not run `next build`, e2e or db scripts (the caller asked me not to). The earlier runs reported notes.mjs at 33/33 and rls-check at 150 passing.

## 2. Checks run
| Command | Result | Notes |
|---|---|---|
| `npx tsc --noEmit` | pass (exit 0) | |
| `npx next lint` | pass, no warnings | `next lint` deprecation notice only |
| `npm run render:stress` | pass, all pages rendered | |
| `npx tsx scripts/cat-sheet.tsx` | pass, `out/cat-sheet.png` | draws at **140 px**; the page uses 128 (see W-6) |
| Ad-hoc render: weather page × 10 conditions (incl. night "partly"), long outlook + 104°, `art:"icon"` | all 800×480, values `{0,255}` only | `docs/qa/img/cat-page-*.png`, 3× nearest-neighbour zoom `docs/qa/img/cat-zoom-grid.png`; temp script removed |
| `npm run build`, e2e, `db:rls-check`, pytest | not run | memory constraint (instructed) |

## 3. Findings

### Two-way notes
| ID | Sev | Area | Evidence | Failure scenario | Recommended change |
|---|---|---|---|---|---|
| N-1 | **P2** | Seen receipts are wrong | `web/src/lib/notes.ts:100-117`, `web/src/app/api/device/ack/route.ts:31` | `markNotesSeen` trusts `rendered_pages.rendered_at`, but the frame may still be showing an **older** Notes bitmap. Example: Grandma posts at 10:00:00. `showNewNote` re-renders right away (new etag E2, rendered_at 10:00:02). The frame polls every 60 s (`manifest.ts:60`). If rotation lands on Notes before the next poll, the frame draws its cached E1 and acks `page:"notes", etag:E1`, and Grandma's note is marked "seen" although it isn't on the glass. `_report_if_needed` (agent.py:381-388) re-acks the on-glass key on Wi-Fi or command results, which re-runs the same check. | The ack already sends `etag` (agent.py:297-301). Select `etag, rendered_at` in `markNotesSeen(owner, etag)` and return early unless `b.etag === page.etag`. Pass `b.etag` from the ack route. Update `e2e-ui/notes.mjs:129`, which currently posts `etag:"x"`: read the real etag from `rendered_pages`, and add a negative case where a stale etag does not mark the note seen. |
| N-2 | P3 | Seen: edge cases | `notes.ts:104-113` | (a) If one of the four drawn notes is removed or expires after the render, the query now picks up the 5th-newest note, which was never drawn. (N-1's etag match fixes this whenever a re-render has happened since.) (b) A note shown on **Morning** (`inputs.ts:415-422`) is never marked seen. With the Notes page off, nothing is ever "seen". (c) A family push at 2 AM shows the note during quiet hours (by design, CONTRACTS:69), so it reads "seen on the frame 2:14 AM" when nobody saw it. | (a) is covered by N-1. (b) Optionally also mark the newest note seen on a `morning` ack, with the same etag rule. (c) Rename the label to **"On the frame since …"** / "shown on the frame", which is honest for a frame with no button. Owner: `notes-board.tsx:155`; family: `n/[token]/form.tsx:66`. |
| N-3 | P3 | Owner UI wording | `notes-board.tsx:155`, `:263` | History shows "Not on the frame yet" for notes that expired unseen and for **every note posted before 0029** (seen_at is null for all of them). That reads as a bug. | In `PastItem`, show "Never shown on the frame" or nothing. Or hide the receipt when `created_at` is before the 0029 deploy date. |
| N-4 | P3 | Reply UX | `notes/actions.ts:30-36`, `notes-board.tsx:183` | (a) "Add a reply" appears on the owner's own (non-link) notes, but those replies show up nowhere else: not on the frame, not on any family page. (b) The reply author is always the account holder's Google first name. If the account is shared by the household, a partner's reply is signed with the account holder's name. The note form has a "From" field; replies don't. | (a) Show the reply box only when `note.viaLink`. (b) Default the author to `defaultAuthor` and add an editable "From" field, as for notes. |
| N-5 | P3 | Family page polling cost / limits | `n/[token]/form.tsx:39-42`, `actions.ts:63-67` | Each visible tab polls every 30 s forever: about 120/h × (rate-limit RPC + note_links + `auth.admin.getUserById` + isAllowed + settings + notes + replies). The per-IP limit of 240/h is shared by every phone behind one home NAT. Two tabs or phones hit it, and `SentNotes` drops `r.error` silently, so the page goes stale with no message. | Stop polling once every listed note is seen and no reply has arrived for 10 min, or back off 30 s → 2 min → 10 min. Raise the limit or key it by `ip+tokenhash`. Show a small "couldn't refresh" note on error. |
| N-6 | P3 | localStorage key | `form.tsx:14` | `paperframe-sent-notes` is shared across every family link opened on the same phone. A grandparent with two children's links shares one 20-id cap between both. No leak: the server filters by owner. | Key it per link: `paperframe-sent-notes:` + the first 8 characters of a SHA-256 of the token. |
| N-7 | P3 | Accessibility | `notes-board.tsx:182-184`, `form.tsx:50-81` | Several buttons are all named "Reply", with no context for screen-reader users. Replies that arrive by polling on the family page aren't announced. | Add `aria-label={`Reply to ${note.author ?? "note"}: ${label}`}`. Put `aria-live="polite"` on the "Your recent notes" list. |

**Privacy and security review (no defect found):**
- Reading through the link requires a valid token (`activeLinkOwner`) **and** `user_id = owner` **and** `via_link = true` **and** an id in the 20 the phone kept **and** a note under 30 days old (`n/[token]/actions.ts:71-78`).
- Ids are UUIDv4 (`randomUUID`, 122 bits) and are never shown to other family members. Doodle paths contain the id but are owner-signed only. So a co-holder of the link can't enumerate or read another relative's notes or replies. e2e covers the fake-id case (`notes.mjs:144-147`).
- Replies RLS (`0029:21-25`): only the frame owner can insert, and only on their own notes. rls-check covers cross-user writes, cross-user reads, anon, uninvited users and the 140-character cap (`rls-check.mjs:142-148`).
- The owner can set any `author` on their own reply rows, but only inside their own conversation, so this is accepted.
- XSS: all text renders as React text nodes.
- Showing the owner's first name on family pages is intended (family audience). It falls back to "Reply" when the profile has no name.

### Weather cat
| ID | Sev | Area | Evidence | Failure scenario | Recommended change |
|---|---|---|---|---|---|
| W-1 | **P2** | Clipped art | `weather-cat.tsx:99` (`Cloud x:74 y:0 s:0.8`), `:150` (`Cloud x:70 y:0`); `cat-zoom-grid.png` "cloudy", "storm" | The cloud path rises above y=0 (the `a11 11 … -21-3` arc), so the right-hand cloud's top is cut flat at the edge of the viewBox on the panel. | Move these clouds to `y: 4`–`6`, or give the cloud path a top margin. Re-check that nothing touches row 0. |
| W-2 | **P2** | Rain scene reads wrong | `weather-cat.tsx:127-130`; `cat-page-rain.png` | The cat is drawn after the umbrella, so its ears poke **through** the canopy. The pole is hidden behind the head and body (both PAPER-filled), so the umbrella floats and the cat isn't holding it. At 128 px it reads as a cat with a scalloped line across its ears. | Raise the canopy above the ears (canopy bottom ≤ y 17) or draw it after the cat. Draw the pole and hook to one side (e.g. x≈84, from canopy to the paw at y≈75) after the cat so it shows. |
| W-3 | **P2** | Partly-cloudy sun hidden; night mapping | `weather-cat.tsx:85-93`, `weather-codes.ts:7`; `cat-page-partly*.png` | The cloud covers almost all of the sun, leaving a stray stalk that looks like an apple. `describeWeather(2, isDay=false)` still returns `partly`, so at night (e.g. 11 PM, code 2) the cat sits wide awake under a sun. The classic icon has the same night gap (pre-existing), but the cat makes it far more obvious. | Draw the sun's disc and rays clear of the cloud (sun at ~(98,14), cloud at ~(64,14)). Add a `partly-night` icon (moon behind a cloud, cat asleep) to `WeatherIcon` and use it for code 2 when `!isDay`. Optionally also map night cloudy/fog/drizzle to closed eyes. |
| W-4 | P3 | Fog reads as motion | `weather-cat.tsx:108`; `cat-zoom-grid.png` "fog" | The fog lines are drawn over the body and tail, so they read as speed lines (a running cat), not fog. | Draw the lines before the cat (so the PAPER body hides them), or limit them to x<36 and x>86. Optionally use dashed lines. |
| W-5 | P3 | Snowflakes become blobs | `weather-cat.tsx:59`; zoom "snow" | 8-unit asterisks with 2.25-unit strokes fill in at 1-bit and read as black dots. | Use a 3-arm flake at 12 units, or drop the diagonals. |
| W-6 | P3 | Contact sheet size doesn't match | `web/scripts/cat-sheet.tsx:17` | The sheet draws at 140 px while the page uses 128, so it overstates legibility. The script also lacks a `package.json` script entry. | Use `width={128}`. Add `"render:cat": "tsx --tsconfig tsconfig.scripts.json scripts/cat-sheet.tsx"`. |
| W-7 | P3 | Thin scaled strokes | `weather-cat.tsx:56-58` | `Cloud` uses `scale(s)`, which thins its stroke: s=0.7 gives about 1.7 px on the panel, against about 2.4 px elsewhere. It still survives at threshold 190 but sits below the ≥2 px goal. | Pass `strokeWidth={sw/s}` into `Cloud` (thread `sw` through), or use `vectorEffect="non-scaling-stroke"` if satori/resvg honours it. |
| W-8 | P3 | Consistency | `pages/home.tsx:90`, `pages/morning.tsx:56` | Home (80 px) and Morning (56–72 px) still use the outline icon, so with the setting on "cat" the frame mixes styles. At 56–72 px the cat's face details (4.7 px eyes, whiskers) are too small. | Keep icons on Home and Morning, and record that decision in PLAN. Or show a cat on Home only when width ≥ 96. Ask the user. |
| W-9 | P3 | Coverage | `e2e-ui/settings.mjs` | Nothing exercises the new "Weather picture" select. `saveSettings` has a single caller (`settings-form.tsx:43`), so the `assertShape` change breaks nothing. Existing users get `cat` from the migration default, and `RENDER_VERSION r19` redraws every frame: each existing frame switches to the cat without the owner choosing it (the user asked for the cat, so this is acceptable). | Add `selectOption("icon")`, then assert `settings.weather_art === "icon"`, then restore. |

**What checked out fine:**
- Output is strictly 1-bit `{0,255}`.
- The main stroke is about 2.4 px (`sw = 2.4*120/128` user units).
- At 128 px on the 124-ppi panel the cat is about 26 mm wide; eyes, nose, sunglasses, scarf and hat read clearly in the zoom.
- No overlap with the temperature or outlook: the long outlook ellipsizes correctly and the 104° case clears it (`cat-page-long-outlook.png`).
- Day/night `clear` → sleeping cat is correct.
- The fingerprint includes `art`, and `saveSettings` triggers `queueRender(...,{weather:true})` (`settings/actions.ts:100`), so changing the setting redraws the frame.

## 4. Unapproved deviations needing a user decision
1. **Weather cat vs the design file's outline icons:** the user requested it (2026-10-05). Record it in PLAN "Where the build differs" together with the default (`cat` for everyone).
2. **Cat on Home/Morning too? (W-8)** Options: (a) Weather page only (recommended: too small elsewhere); (b) also Home at ≥96 px.
3. **Wording of "seen" (N-2c).** Recommendation: "On the frame since …", because there is no button and quiet-hours pushes happen.

## 5. Traceability
Neither feature is in the PRD: both are Phase 7 user picks from the Reddit research (A5 two-way notes, A9 weather cat). Status:
- Two-way notes: **Done** (receipt accuracy is Partial, see N-1).
- Weather cat: **Done** (visual polish is Partial, see W-1–W-3).
- No physical button: honoured. Receipts come from the device ack, and replies come from the app.

## 6. Docs drift
- **CONTRACTS.md** needs these additions:
  - Under the notes bullet (~line 83): `notes.seen_at` (0029), set when an ack reports `page:"notes"` (state the etag rule after N-1).
  - The `note_replies` table (0029): owner-only RLS, body 1–140, author ≤30.
  - The family `sentNoteStatus` contract: ≤20 ids, `via_link` only, 30 days, 240/h/IP.
  - `postViaLink` now returns `id`.
  - `settings.weather_art` (0030, `'cat'|'icon'`, default `'cat'`) and `WeatherData.art`.
- **PLAN.md**: Phase 7 has no entries for two-way notes or the weather cat. Add 7.15 and 7.16 with checkboxes, tests, migrations 0029 and 0030, and the approved deviation (cat vs outline icons). Update the "Next" line (~116), whose Reddit-research list now has two items done.
- **WORK_LOG.md**: the last entry is "2026-10-04: … 7.14 World Clock". Add a 2026-10-05 entry for 520f4d4 (already pushed with no log entry) and for the weather cat, including RENDER_VERSION r19.
- **STATUS.md**: no mention of either feature.
