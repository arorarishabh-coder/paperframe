# QA 2026-11-16: Learning pages (commit 4207507)

Scope: the word set and `word_between`, idioms, On this day, poem of the day, night sky, inputs wiring, migration 0053, settings, and the privacy text. Read-only review: no deploy, no DB writes, no Pi.

## Checks run

| Check | Result |
|---|---|
| `npx tsc --noEmit -p .` | clean (exit 0) |
| `scripts/check-words.ts` | `266 words, 116 idioms, 284 poems (223 different in a year), 0 problems` |
| `render-samples --stress --only=word,idiom,history,poem,sky` | 15 PNGs, all inspected |
| Throwaway sweep (script deleted afterwards) | Sky every 10 days through 2026 at Coppell (32.95,-97.0), Seattle (47.6,-122.3) and Anchorage (61.2,-149.9): 111 renders, plus moon times checked against astronomy-engine searched from the drawn time. Poems: the 12 widest titles, the 12 smallest-size poems and the widest lines. The longest words and idioms. Every contact sheet inspected. |
| `cd device && python -m pytest -q` | 110 passed, 1 skipped |

## P0

None.

## P1

### P1-1: Moon rise/set times on the sky page are often wrong ("Up all night" for a first-quarter moon)
`web/src/lib/data/sky.ts:149-151` (`rise`/`set` searched from `startOfDay`) and `web/src/render/pages/sky.tsx:91` (`moonLine`).
Rise and set are searched from local midnight for one day, but the page describes the moon at `at` (about 7 to 11 PM). The results:
- If the moon is up at `at` and sets after the next midnight, the search finds no set and the page prints **"Up all night"**. Around every first quarter the moon really sets about 12:00 to 1:00 AM. Coppell examples: 2026-03-22 (21% crescent, sets 12:12 AM), 07-20, 08-19, 09-18, 10-18 and **11-17, Leonid night** (sets 12:40 AM). The same happens in Seattle and Anchorage.
- Otherwise the page often shows *this morning's* event: Coppell 01-01 says "sets 5:49 AM" (true 6:59 AM next day); Coppell 01-11 says "Rises 1:22 AM" (true 2:20 AM tonight). At Anchorage 07-10 the page says "Up now, sets 8:52 PM" at 1 AM, a time that has already passed.

Fix: search from the drawn instant. `const t0 = MakeTime(at)`; if `mh.altitude > 0`, use `set = SearchRiseSet(Moon, observer, -1, t0, 1)`; otherwise use `rise = SearchRiseSet(Moon, observer, +1, t0, 1)`. Print "Up all night" only when the set is after the next sunrise. Also word "Up now" as "Up at 7 PM", since the page is on the glass all day.

### P1-2: The eclipse or meteor note is pushed off the bottom of the sky page (the solar-eclipse safety line gets cut)
`web/src/render/pages/sky.tsx:87-90`.
The "Look for" row budget assumes 30 px per row. A real row is about 33 px (20 px text plus `marginTop: 6`), so with 6 rows and an event the column overflows. The footer is clipped or disappears:
- Coppell 2026-03-02: the "Total lunar eclipse, deepest Tue 5:33 AM" note is not visible at all.
- Anchorage 2026-08-09: "Partial solar eclipse … Never look at the Sun without eclipse glasses" is cut through its second line. The eye-safety sentence is unreadable.

This breaks the "never cut text" rule, on the most important line of the page. Fix: budget 34 px per row (or measure `20*1.3+6`), reserve the event height first, and drop list rows before the event. Add a render-time assert, or a check-words-style check, that `fixed + rows*rowH <= COLUMN_H`. Add the 2026-03-02 Coppell and 2026-08-09 Anchorage fixtures to the stress set.

## P2

### P2-1: Planets lose their dome label while nearby stars keep theirs
`web/src/render/pages/sky.tsx:53-79` (`placeLabels`).
A label is rejected if it touches *any* marker. A planet surrounded by stars (Jupiter among Pollux, Capella, Betelgeuse and Aldebaran in Jan–Apr) finds no free spot, so it renders as an unlabeled ring. Seen at Coppell 02-20, 03-02, 03-12, 04-21, Seattle 03-02 and Anchorage 02-20 and 03-02/03-12. Stars are also dropped silently (Aldebaran and Pollux show as bare dots).
Fix: place planet and moon labels against planet/moon markers only, then place star labels against everything. Add four diagonal tries. If a star still can't be labeled, drop its marker too (it is still in the list) rather than leave a bare dot.

### P2-2: "A Calendar of Sonnets: November" is tagged winter, so it only shows Dec–Feb
`web/scripts/build-poems.mjs` (SEASON table: `/winter|snow|thaw|january|november|christmas/`) gives `season: "winter"` in `poems-data.ts:263`. `seasonOf` treats November as autumn, so a poem that opens "This is the treacherous month when autumn days…" never appears in November.
Fix: move `november` to the autumn regex (and `september|october` if those are ever added), then regenerate. Better still, for month-titled poems, show them only in that month.

### P2-3: Garbled poem texts (Gutenberg/PoetryDB artefacts)
`web/src/lib/poems-data.ts`
- `:215` Edward Thomas, "July": the source's overflow wraps became separate lines: `"Long hours since dawn grew,—spread,—and passed"`, `"  on high"`, `"And deep below,—I have watched the cool reeds"`, `"  hung"`. These should be two lines: "Long hours since dawn grew,—spread,—and passed on high / And deep below,—I have watched the cool reeds hung". Merge them in the builder (an indented line of 1 or 2 words that starts lowercase continues the previous line), or drop the poem.
- `:263` Helen Hunt Jackson, "November": "**Willidly** shine upon and slowly melt" is not a word. Check it against the 1891 *A Calendar of Sonnets* (copies online read "Willidly" in some places and "idly" in others) and fix it in the builder.
- `:29` Blake, "A Poison Tree": "and he knew that it was mine,—" has a lowercase "and" (Blake: "And he knew that it was mine."). `:70` Blake, "Laughing Song": "when the meadows laugh…" should be "When". Upper-case the first letter of each line in the builder.

### P2-4: Text under 24 px set at weight 400 (crisp-text rule)
- `web/src/render/pages/history.tsx:33`: the event text is `fontWeight: 400` at every size, and `historySize` steps down to 22, 20 and 18 px. Use `fontWeight: size >= 24 ? 400 : 500`, as poem.tsx already does.
- `web/src/render/pages/sky.tsx:150` (planet names in "Look for", 20 px at 400) and `:139` (moon phase line, 20 px at 400). Use 500.

### P2-5: The GRIM filter misses common Wikipedia phrasings of deaths and disasters
`web/src/lib/data/onthisday.ts:17`. "Fatalities", "perished", "lives" ("claiming 1,500 lives", "the loss of 128 lives"), "drowned", "slaughter", "shot", "wounded/injured", "hijacked", "disaster", "plague" and "pogrom" all pass.
Fix: add `fatal\w*|perish\w*|lives\b|drown\w*|slaughter\w*|shot\b|wound(?:ed|ing)|injur\w*|hijack\w*|disaster|plague|pogrom`. Also, when `gentle.length < 3`, consider showing just the gentle ones (even 1 or 2) rather than falling back to the full grim list.

### P2-6: The idiom and word example's second line sits on the origin rule
`web/src/render/pages/word.tsx:22` and the stress sheet ("defenestration"): with two meaning lines and two example lines, the closing `jam.”` line touches the hairline above ORIGIN (no gap). The `used()` budget doesn't count the 10 px `paddingTop` plus the rule. Add about 12 px to the origin term in `used()` (the same in `idiom.tsx:24`).

## P3

- **Navigator with duplicated "word" pages** (`device/paperframe/navigator.py:88-89`, `go_to:131`): `types.index(cur_type)` always returns the *first* Word slot. After a manifest reload (daily sync or a settings push) while a Word card is showing, the frame jumps back to slot 1 and replays the start of the rotation; `go_to("word")` likewise goes to the first slot. This is harmless (no crash; item index is shared per type as intended), but if it matters, store `page_idx` when the type at that index is unchanged (`if pages[self.page_idx].type == cur_type: keep`). There is no device-side morning jump; morning is an ordinary page in the list and is interleaved correctly. Pinned (photos only), push_page and story/routine manifests are unaffected. With Word disabled, or fewer than 3 pages, `withWordBetween` returns the list unchanged. Checked OK.
- **The sky page in the Alaskan summer** draws "tonight" for 12 to 1 AM with no astronomical dark (sun just below the horizon). It lists stars that aren't visible. Consider "Bright twilight all night: only the Moon and bright planets show" when `dark` is null.
- **Penumbral lunar eclipses** (`sky.ts:111`) would be announced like any other, though they are barely visible. Skip `kind === "penumbral"` or say "faint penumbral".
- **Constellation of planets** (`sky.ts:131`): `Constellation()` expects J2000 coordinates, but the code passes the equator of date. The error is about 0.4°, so only an edge case at a constellation boundary. Use `ofdate=false` for that call.
- **BC years-ago off by one** (`inputs.ts`, `yearsAgo: year - e.year`): there is no year 0, so for `e.year < 0` use `year - e.year - 1`.
- **Wikipedia failures are retried per user at the tick** (`onthisday.ts:57`): up to 10 s timeout each, sequentially. Cache a short-lived "failed" marker (for example 1 h) so one outage costs one timeout.
- **Poem titles** with trailing commas or straight quotes: `To make a prairie it takes a clover and one bee,`, `In a lonely place,`, `Ay, workman, make me a dream,`, `"I have heard the sunset song of the birches,"`. Strip trailing `,;:` and outer quotes in the builder. Straight `'`/`"` in poem text could be curled to match the rest of the frame. Ozymandias `desert...Near` reads better as `desert… Near`.
- **"Evening Primrose"** (Clare) is tagged spring by `/primrose/`. Evening primrose flowers in summer.
- **Word examples near-duplicate each other**: `capricious` ("Texas weather in March is famously capricious") vs `mercurial` ("Texas weather in spring is famously mercurial"); `affable` vs `gregarious` (a neighbor who knows everyone by name).

## Fact-check: words (the ~160 added on 2026-11-16)

Meanings, parts of speech and pronunciations all check out against standard dictionaries (M-W/OED). The following origins need a fix:

| File:line | Word | Problem | Correction |
|---|---|---|---|
| `words.ts:122` | antediluvian | "Latin for 'before the Flood'" overstates it: the word was coined in English (Sir Thomas Browne, 1646) from Latin parts. | "Coined in the 1600s from Latin ante (before) and diluvium (flood), meaning before Noah's Flood." |
| `words.ts:188` | hackneyed | "From Hackney, London, once known for horses hired out until worn out" conflates two steps and embellishes the place. | "From hackney, a horse for hire (probably named after Hackney, then a village near London); hired horses were worked hard, so the word came to mean overused." |
| `words.ts:181` | fortuitous | Meaning "Happening by lucky chance": the core sense is simply *by chance*. The "lucky" sense is now accepted but disputed. | "Happening by chance, often a lucky one." (optional) |

No other factual errors were found in the new words. Spot-checks that are correct: callow (OE calu, bald), avuncular (maternal uncle), sagacious (sagax, keen-scented), nostalgia (1688), aphorism, dichotomy, egregious, bombastic, beleaguered (Dutch belegeren), panache, poignant (poindre), lethargic (forgetful), myriad (ten thousand), trite (tritus), soliloquy.

## Fact-check: idioms (every `origin`)

Almost all are accurate and properly hedged. That includes red herring ("was said to", with Cobbett 1807), white elephant ("from the story"), whole nine yards ("nobody knows… 1907"), John Dennis 1709, Disraeli 1831, H. H. Stephenson 1858, Truman's sign, Milton's *Comus* 1634, the Bible and Shakespeare citations, St Ambrose in the 300s, and "Takes Two to Tango" 1952. Corrections:

| File:line | Idiom | Problem | Correction |
|---|---|---|---|
| `idioms.ts:15` | a Pyrrhic victory | "lost so many soldiers that he could not go on" is untrue: Pyrrhus fought on (Sicily, Beneventum 275 BC). The point is his remark. | "King Pyrrhus of Epirus beat Rome at Asculum in 279 BC but lost so many men that he said one more such victory would ruin him." |
| `idioms.ts:48` | Hobson's choice | "a Cambridge stable keeper of the 1600s": Thomas Hobson (1544–1631) worked mostly in the late 1500s. | "Thomas Hobson (1544–1631), a Cambridge stable keeper, let customers take the horse nearest the door or none." |
| `idioms.ts:102` | take it with a grain of salt | "used by scholars from the 1600s" is fine, but it omits the usual root. | Optional: "From the Latin cum grano salis, from Pliny the Elder's antidote taken 'with a grain of salt'; used figuratively from the 1600s." |

No folk etymology is stated as fact: "saved by the bell" correctly gives boxing (not the coffin-bell myth), and idioms with disputed origins (cat out of the bag, cold feet, rule of thumb–type idioms) correctly have no origin.

## Poems: public domain

All 284 poems are by authors who died before 1931, and all were published before 1930 (newest: Rupert Brooke 1915, Edward Thomas 1917–18, Wilfred Owen d. 1918, Hopkins 1918, Joyce Kilmer 1913). Dickinson's texts are the 1890s Todd/Higginson editions via Gutenberg. All are public domain in the US and UK.

## Wiring, migration, settings and privacy: checked OK

- `inputs.ts`: `RENDER_VERSION` is bumped to r26. Wikipedia is fetched only when `history` is enabled. The sky is drawn only with lat/lon. Item ids are `word-N`/`idiom-N`/`history-N`, sorted numerically by `NUMBERED` in the manifest.
- `withWordBetween` handles Word disabled, missing Word renders and fewer than 3 pages.
- Migration 0053: the page_order/pages_enabled constraints and defaults include the 4 new pages. Existing rows get the new pages after Word. The push_page check is extended. `word_between` defaults to false for new users and is set to true for existing ones (as the user asked). No new tables, so no RLS change.
- The settings form disables the toggle when Word is off. Server validation includes `word_between`.
- The privacy text accurately says Wikipedia receives only the date, and that the sky is computed on the server.

## Fixes (2026-11-16, r27)
- P1-1 Moon rise/set now searched from the drawn time (set if up, else next rise).
- P1-2 Sky list budgets 34px a row and reserves the event first (Coppell 2026-03-02 eclipse note shows).
- P2: planet labels get four diagonal spots; sky text under 24px at 500; GRIM adds fatalities/perished/"lost their lives"; Edward Thomas "July" and Jackson "November" dropped (282 poems).
- Facts: antediluvian, hackneyed, fortuitous, Pyrrhic victory, Hobson's choice corrected.
- Left: Blake lowercase line starts (as printed), word-card example touching the origin rule on the longest cards (P2), navigator first-Word-slot jump after a sync (P3, harmless).
