# QA 2026-11-15: Word of the day + Medicines (commit 9b2ad40)

## 1. Verdict
**Word of the day: pass with 1 doubtful-fact P1 (plus small wording fixes). Medicines: not ready. 3 P1s on the frame page (long medicine names overlap, a full row hides a whole person, the footer cuts the missed-dose list mid-entry), 5 P2s, no P0s.** Security is solid: RLS, ownership checks in the server actions, no AI path, and no family-link path.

Scope: only the 2026-11-15 asks (Word and Medicines). The full PRD matrix was not repeated (no PRD sections changed). Traceability for the two asks is in §5.

## 2. Checks run
| Command | Result | Notes |
|---|---|---|
| `git show 9b2ad40` (full diff read) | done | 21 files, +1019/-10 |
| tsc, lint, `db:rls-check` 175/175, render:samples | **not re-run** | The caller already verified these. The machine is low on memory, so no dev server or e2e. |
| `npx tsx scripts/check-words.ts` | 107 words, 0 problems | Every word fits untrimmed and the cycle has no early repeats |
| Ad-hoc renders of meds edge cases through `renderPage` + `fitMeds` (scratch script, deleted afterwards) | **3 defects reproduced** | Images in `docs/qa/img/qa-2026-11-15-meds-{longword,oneperson12,longfoot}.png` |
| Fact check of all 107 words (meaning, pronunciation, origin) against standard dictionary knowledge (M-W/Oxford) | 1 doubtful + 3 soft | See W-1 to W-4 |
| Grep: meds in `lib/data/ai.ts`, `/n/[token]` (family link), privacy page | No AI or family-link use | The privacy page doesn't mention health data (M-7) |

## 3. Findings (sorted by severity)

| ID | Sev | Area | Requirement | Evidence | Recommended change |
|---|---|---|---|---|---|
| M-1 | **P1** | meds frame | "Medicine name/dose must never be cut", legible frame | `web/src/render/pages/meds.tsx:80` (and the dose/note Texts at :81-82). Image `qa-2026-11-15-meds-longword.png`: "Hydroxychloroquine" runs into the next column over "Amoxicillin-". With 4 columns the cell is about 134px (about 13 average letters at 18px). Satori doesn't break long words, but `wrapLines` assumes they hard-break, so the height estimate and the rendering disagree. In the last column the word would run off the panel. | Add `wordBreak: "break-word"` (supported by satori) to the three entry `Text`s and to the person-name `Text` (:78), so the rendering matches `wrapLines`' hard-break estimate. Alternatively, when any single word is wider than the column, drop to `ENTRY = 16`. Add a stress fixture with "Hydroxychloroquine" / "Amoxicillin-clavulanate" in 4 columns. |
| M-2 | **P1** | meds frame | Today's plan must show | `meds.tsx:42` (`if (y + h > BOTTOM) break;`). Image `qa-2026-11-15-meds-oneperson12.png`: when one person's row is taller than 320px (TOP 112 → BOTTOM 432), they are dropped and the page shows only column headers plus "and 1 more person in the app". It takes as few as **5 morning medicines with dose + note in the 4-column layout** (each entry ≈75px). That's realistic for a grandparent, and if they are the first person, the page shows no medicines at all. | Never drop a person for height. (a) Make `pageItems` emit **several `meds` items** (`item_id: "meds-1"`, `"meds-2"`…), splitting people across pages, and splitting a single tall person by slot onto a continuation page. Or (b) step `ENTRY`/`NOTE` down to 16/16 and remove the 8px gaps before splitting. At minimum, always draw the first person and say "continued in the app" for that person's overflow. |
| M-3 | **P1** | meds frame text | Wrong or misleading text on the frame | `meds.tsx:91` `fitWords(foot, 82, 1)`, built from `inputs.ts:634-637`. Image `qa-2026-11-15-meds-longfoot.png` ends "…Omega-3 (Mom" with no closing parenthesis. The cut drops Magnesium and Kids multivitamin without saying so, and also drops the "and N more people" part. | Build the line by whole entries: add `"Name (Person, slot)"` items while they fit, then "+N more", and keep `more people` in its own segment that is reserved first. E.g. `Not ticked yesterday: Vitamin D (Dad, morning), Iron (Mom, evening) +3 more`. Do this in `inputs.ts` using `wrapLines`, so the renderer never trims. |
| W-1 | **P1** | word facts | User rule: no unsourced or doubtful facts | `web/src/lib/words.ts:25` sesquipedalian: "From the Roman poet Horace's **joke** about words 'a foot and a half long'". Horace's *sesquipedalia verba* (Ars Poetica 97) is a critique of bombastic diction, not a joke. | Change it to: `From Horace's phrase sesquipedalia verba, "words a foot and a half long", in his Ars Poetica.` |
| M-4 | P2 | meds app (time zone) | Ticks land on the day shown | `board.tsx:52-60` sends only `"today" \| "yesterday"`. `actions.ts:68-70` resolves that against the server's *current* local date. If the page is opened before midnight and tapped after it (a bedtime dose at 12:10 AM), the tick goes to the new day: tonight's bedtime then shows as already taken, and the UI still shows the old day's state. | Pass the ISO `day` the board was rendered for (from `page.tsx`'s `today`/`week[5]`). On the server, accept it only if it equals the local today or yesterday, and otherwise return "The day changed: reload." Optionally, let a bedtime tick before about 3 AM count for the previous day. |
| M-5 | P2 | meds app (correctness) | Idempotent ticks | `actions.ts:73-77` toggles with delete-then-insert. Two quick taps run as concurrent transitions, and the result follows server order, not the user's intent. A retried request also flips the state back. | Send the desired state: `setDose(id, slot, day, taken: boolean)`, then `upsert` when true and `delete` when false. That's idempotent, and the client's "latest ticket" logic then matches the user's intent. |
| M-6 | P2 | meds frame wording | Frame text (caller asked) | `inputs.ts:636` "Yesterday: nothing was ticked". A family that doesn't tick every day sees this nag every morning, and it reads like "no medicines were taken". | Use `Yesterday: none of the ${y.due} doses ticked`. Show it only if any dose was ticked in the last 7 days (the family uses ticking), and otherwise show nothing. |
| M-7 | P2 | privacy | Health data disclosure | `web/src/app/privacy/page.tsx:35` "What you add" lists settings, photos and notes, but not medicines. The app promises privacy at `meds/page.tsx` (lede). | Add: "medicines and vitamins you list for your family, with the doses you tick. They're visible only to your account, never sent to AI, and never on family links. Removing a medicine deletes its history." |
| M-8 | P2 | meds app (data loss) | No accidental deletion of health history | `board.tsx:236`: "Remove" deletes at once, and `on delete cascade` (0052:47) wipes every dose for that medicine. | Ask for confirmation first, either inline ("Remove Iron for Mom and its history? Remove / Keep") or with `window.confirm`. |
| M-9 | P2 | app home preview | Existing page broken by the new pages | `web/src/app/app/page.tsx:14` `LABELS` has no `word`/`meds` (nor `sports`/`events`, which was already the case), so preview slides are labelled "undefined" (`aria-label="1 of 9: undefined"`). | Import `PAGE_LABELS` from `lib/settings-options` (or add `word: "Word of the day", meds: "Medicines", sports, events`). |
| M-10 | P3 | meds logic | `addedOn` consistency | `lib/meds.ts:57` counts yesterday only if `addedOn < day`, so a medicine added yesterday morning and missed that evening is never reported. `meds/page.tsx:33` counts the added day (`addedOn > day` → off), and `page.tsx:31` and `actions.ts:72` let you tick "yesterday" for a medicine added **today**. | Use one rule: a dose counts from the day it was added. In `yesterdaySummary` use `addedOn(m) <= day`, in `on.yesterday` use `scheduledOn && addedOn <= week[5]`, and reject in `toggleDose` when `addedOn > day`. |
| M-11 | P3 | meds frame | Late ticks don't show | `toggleDose` doesn't `queueRender`, and the frame syncs once a day anyway, so "Not ticked yesterday: X" stays all day after a late tick at 7 AM. | That's acceptable for a morning snapshot. Make it explicit with `Not ticked by 5 AM:` (the tick time in local time), or keep it and say "as of this morning". |
| M-12 | P3 | meds app (a11y) | Screen readers | `board.tsx:112-114` puts `aria-pressed` and "taken / not taken" in the `aria-label`, so the state is read twice and the note ("with food") isn't read. `:163` `aria-label` on a `<td>` is unreliable, and readers say "black circle". `:98` person names aren't headings. Opening Edit doesn't move focus to the form. | Change the label to `${medLabel}, ${note}, ${p}, ${slot}` and leave the state to `aria-pressed`. In week cells, render `<span aria-hidden>●</span><span className="sr-only">all taken</span>`. Make the person names `<h3>`. Focus the "Who" input when the form opens. |
| M-13 | P3 | meds app | Can't fix a name's capitalisation | `actions.ts:39` `same` includes the medicine being edited, so changing "dad" to "Dad" on someone's only medicine keeps "dad". | Use `have.find(m => m.id !== mid && …)`. |
| M-14 | P3 | meds frame | Minor layout | `fitMeds(…, width = 800)` in `inputs.ts:635` ignores the profile width that the page uses. When a split happens, the dose line starts with "·" ("· 200 mg", see the longword image). Non-Latin person names (e.g. Devanagari) would show as tofu in Literata. | Pass `DEFAULT_PROFILE.width`. Break before the separator or move the dose onto its own line once the text wraps. Validate person and medicine names as Latin script in `saveMed`, or document the limit. |
| M-15 | P3 | tests | RLS coverage | `scripts/db/rls-check.mjs` has no "B cannot read/delete A's dose" checks for `med_doses`. | Add `select … from med_doses` → rows:0 and `delete from med_doses where med_id=$1` → ok:0 as B. |
| M-16 | P3 | rollout | Settings save breaks between deploy and migration | `settings/actions.ts:55` requires `page_order` to be exactly `PAGES`. If the migration runs before the deploy, or the other way round, every settings save fails with "Page order is incomplete" until both are live. | Apply 0052 and deploy back to back, as one step. |
| W-2 | P3 | word facts (soft) | Accuracy | `words.ts:34` recalcitrant: "as a stubborn **mule** does". The Latin *recalcitrare* is "to kick back with the heels", said of horses, so the mule is an embellishment. `words.ts:30` hiraeth: "a home you **can't return to**" is the popular gloss. Welsh dictionaries give "longing, yearning, homesickness, nostalgia". | Change to "to kick back with the heels, as a horse does" and "A deep longing for home or a place you miss." |
| W-3 | P3 | word facts (note) | Source variance | `words.ts:117` kowtow "kētóu": Oxford gives kētóu (磕头), and Merriam-Webster gives kòutóu (叩头). Both are attested, so this is not an error. `words.ts:19` apricity: OED derives it from *apricitas* (from *apricus*, sunny). "From Latin apricari" is loose but defensible. | Optional: "From Latin apricus, warmed by the sun." |
| W-4 | P3 | word text | Part of speech vs gloss | `words.ts:71` quintessential (adj.) "**The** most perfect example…" and `:95` cerulean (adj.) "A deep, clear sky blue" are noun-style glosses for adjectives. | Use "Being the most perfect example of something." and "Deep, clear sky blue in colour." |
| W-5 | P3 | word code | Maintainability | `web/src/render/pages/word.tsx:13-16` repeats the doc comment at :37-40. `RENDER_VERSION` (`inputs.ts:30`) wasn't bumped for the two new layouts. The project rule is to bump it after any layout change. | Delete the first copy of the comment. Bump to `r25: Word + Medicines pages`. |
| D-1 | P3 | docs drift | CLAUDE.md, the work log | `docs/CONTRACTS.md` has no `meds`/`med_doses`, `MedsData`/`WordData`, or 0052. `docs/PLAN.md` and `docs/WORK_LOG.md` have no entry. CLAUDE.md's page list is stale. | Add a CONTRACTS bullet (schema, RLS, frame data and the "ticks only in the app" rule), a WORK_LOG entry, and PLAN checkboxes. |

### Verified OK (no finding)
- **Authorization:** `toggleDose` checks ownership through `listMeds(user.id)` (admin client, filtered by the session user's id) before it writes, and the writes use the user's RLS client. `saveMed` updates through RLS and fails on 0 rows, so another user's id gives "Couldn't save". `deleteMed` deletes through RLS. The `med_doses` insert/update `with check` also requires the medicine to be the caller's. `requireUser` and `requirePageUser` check `isAllowed`.
- **No AI and no family link:** `lib/data/ai.ts` and `/n/[token]` never touch meds. Meds PNGs reach only the device and the owner's Home preview, both filtered by user.
- **Dates:** `addDays` and `weekdayOf` work at noon UTC, so DST and month or year boundaries are safe. `localParts` gives the local `YYYY-MM-DD`. The word changes at local midnight and the 107-word cycle doesn't repeat early.
- **Settings and wiring:** `PAGES`, `PAGE_LABELS`, `PAGE_TYPES`, the push route, the push_page check and the settings e2e expectations are all updated. 0052 inserts `meds` after `day` and `word` after `news` in existing `page_order`s and enables both. The completeness check at `settings/actions.ts:55` stays satisfied once the code and the migration are both live (see M-16).
- **Word layout:** type sizes follow the rules (italics at 22px, weight 400; 13px caps label; body ≥16px), and all 107 words fit untrimmed.
- **Word facts checked and accurate:** the other 103 entries' meanings and pronunciations are in line with standard dictionaries, including petrichor (Bear & Thomas, 1964), serendipity (Walpole, 1754), defenestration (Prague, 1618), cynosure, desultory, nadir/zenith, juggernaut, gossamer, maudlin, quintessential and abstemious.

## 4. Decisions needed from the user
1. **When medicines don't fit on one page (M-2):** (a) add continuation pages, `Medicines 2` (recommended: nothing hidden); (b) use smaller type on one page; (c) show the first N people and say "more in the app" (the current approach, but it must never drop the only person).
2. **Yesterday line when nobody ticks (M-6):** hide it unless the family ticked anything this week (recommended), or always show "none of N ticked".
3. **Bedtime after midnight (M-4):** should a bedtime tick before about 3 AM count for the previous day? (Recommended: yes.)

## 5. Traceability (the 2026-11-15 asks)
| Requirement | Status | Evidence |
|---|---|---|
| Word: uncommon adult words, fixed list, no AI | Done | `lib/words.ts` (107 entries), `inputs.ts:612-617` |
| Word: accurate definitions, pronunciations and origins | Partial | W-1 (P1), W-2 to W-4 |
| Word frame page fits 800×480 | Done | `check-words.ts` 0 problems |
| Meds: whole family, owner-only, RLS | Done | 0052 policies, rls-check 13 new checks (gap M-15) |
| Meds: frame = today's plan by person and time of day | Partial | M-1, M-2 |
| Meds: yesterday's unticked doses on the frame | Partial | M-3, M-6, M-10 |
| Meds: tick only in the app, today or yesterday | Done, with defects | M-4, M-5 |
| Never to AI, never on family links | Done | grep: no references |
| Medicine name/dose/note never truncated | **Deviates** | M-1 (overlap), M-3 (footer cut) |
| Page lists and settings unbroken | Partial | M-9 (Home preview labels), M-16 (rollout order) |

## 6. Docs drift
See D-1: CONTRACTS.md, PLAN.md, WORK_LOG.md and CLAUDE.md's page list are missing Word and Medicines.

## Fixes applied (same day)
- M-1: `wordBreak: break-word` on every medicine/person text; long-name stress sample added.
- M-2: `paginateMeds` replaces `fitMeds`: continuation pages (`meds`, `meds-2`… up to 4, rotated like Portfolio), a tall person split over several rows, nobody dropped; "N more people in the app" only past 4 pages.
- M-3: the "not ticked" line is built from whole entries, then "+N more"; room reserved for the people note.
- W-1/W-2/W-4: sesquipedalian (Ars Poetica), recalcitrant (kick back with the heels), hiraeth (homesickness/longing), apricity (apricus), quintessential/cerulean defined as adjectives.
- M-4/M-5: `setDose(id, slot, day, taken)`: the screen sends the day it shows and the wanted state; the server accepts only today/yesterday ("The day has changed: reload").
- M-6: "Yesterday: none of the N doses ticked", shown only if something was ticked in the past 7 days.
- M-7 privacy section; M-8 inline "Remove … and its history?" confirm; M-9 Home preview labels from PAGE_LABELS.
- M-10 `<=` everywhere + ticks before the add date rejected; M-12 person headings, no duplicate button labels, week cells with hidden text, focus to the form; M-13 rename case fix; M-15 four dose RLS checks (179/179); W-5 doc comment, RENDER_VERSION r25.
- Left: M-11 (by design with one sync a day), M-14 non-Latin names (Literata has no Devanagari), M-16 handled by deploying right after the migration.
