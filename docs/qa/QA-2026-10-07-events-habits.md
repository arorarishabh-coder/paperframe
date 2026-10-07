# QA 2026-10-07: local events + habit tracker results

Reviewer: general-purpose subagent as prd-qa. Typecheck + eslint clean before and after fixes.

| # | Sev | Finding | Outcome |
|---|-----|---------|---------|
| 1 | P1 | `\b` after "+" let "21+" / "18+" titles through the family filter | Fixed: AGE_GATED pattern + `ageRestrictions.legalAgeEnforced` |
| 2 | P1 | `choiceKey` sliced to 200 chars, family flag last → shared results | Fixed: sha256 of the full choice, flag first |
| 3 | P1 | `events_cache` select policy for all invited users leaked others' location/keywords | Fixed: 0050 drops policy, revoke all; rls-check +3 |
| 4 | P1 | Events added to everyone's pages_enabled | New frames default off; existing frames keep it (owner asked for the page) |
| 5 | P2 | Past/stale events stay up | Fixed: only upcoming; hidden when cache > 24 h |
| 6 | P2 | Ticketmaster 5/s limit; 429 swallowed then cached | Fixed: 250–300 ms spacing; 429 throws (no cache write) |
| 7 | P2 | Save unthrottled and blocking | Fixed: 10/h limiter, refresh in `after()` |
| 8 | P2 | events_cache grows forever | Fixed: rows > 2 days deleted on the full job |
| 9 | P2 | Favourites of other segments dropped | Fixed |
| 10 | P2 | No DB checks on keywords/place | Fixed in 0050 |
| 11 | P2 | One long word overflows the column | Fixed: capWord (whole letters, no "…") |
| 12 | P2 | Results time inside the routine window / after 23:00 | Fixed: rejected on save |
| 13 | P2 | Message upsert errors ignored | Logged; race left (same message source either way within seconds) |
| 14 | P2 | Step labels may carry the child's name to the AI | Fixed: name words removed from labels |
| 15 | P2 | Only one routine jumps per run | Left (low impact) |
