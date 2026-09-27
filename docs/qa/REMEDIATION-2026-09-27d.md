# Remediation of QA-2026-09-27-1234 (Phase 3 audit)

| ID | Sev | Status | What changed |
|---|---|---|---|
| QA-63 | P1 | **Fixed** | Each photo's 1-bit panel bitmap is stored once (`photo-panel.ts`, created after upload / on first render) and renders use it (~30 KB, not the original). Fingerprints hold only what's drawn (whole degrees, icon, date). Syncs never render; the first sync of a new frame is the exception, and stale renders (>10 min) are refreshed in `after()`. Changes queue a per-user render. e2e:live proves "a device sync renders nothing" and "panel stored once". |
| QA-64 | P1 | **Fixed** | `?user=` scopes a tick to one user (weather, quotes, captions, render; no global schedule moved). e2e:live uses a unique location and removes its snapshot and tickers (unless a real user holds them). The CLAUDE.md test rule is updated. Scoped run: 25 s instead of ~100 s. |
| QA-65 | P2 | Fixed | `aqiShort()`: Good / Moderate / Sensitive / Unhealthy / V. unhealthy / Hazardous. |
| QA-66 | P2 | Fixed | Holdings are grouped by ticker across accounts. |
| QA-67 | P2 | Fixed | Home Weather card shows the outlook + brief; "Refresh weather" (rate-limited) forces a new forecast and AI text. |
| QA-68 | P2 | Fixed | Home preview shows the user's own rendered pages (`/api/frame/image`, owner-only), in frame order; it falls back to samples only while the first render runs. |
| QA-69 | P2 | Fixed (D-B) | "New caption" (Photos) and "Refresh prices" (Portfolio), rate-limited; `/api/ai/*` recorded as a deviation. |
| QA-70 | P2 | Fixed | `safeFetch`: https only, host allow-list (news sites + CDNs), every redirect re-checked, streamed size caps (HTML 3 MB, images 8 MB), content-type checks. |
| QA-71 | P2 | Fixed | Quotes are due only for holdings added since the last run, not "any unpriced ticker". |
| QA-72 | P2 | Fixed | `caption_attempts` (max 3) + `caption_error`; newest photos first; three duplicate captions count as a failed attempt. |
| QA-73 | P2 | Fixed | Tick lease lock in `job_runs` (6 min); a concurrent run returns "skipped". |
| QA-74 | P2 | Fixed | "Now"/"Today" are chosen by the current local hour/date; snapshots >3 h old or past their forecast range are treated as missing. |
| QA-75 | P2 | Fixed | `weather_snapshots` is server-only (0009); rls-check covers it. Quotes stay readable (they show which tickers exist, not whose). |
| QA-76 | P3 | Fixed | Test stories have no AI extract, so frames never show them; the News page falls back to the feed description. |
| QA-77 | P3 | Fixed | `last_ok_at` only moves when something succeeded. |
| QA-78 | P3 | Fixed | "today" becomes the last session's weekday when markets are closed ("+$183 Fri"). |
| QA-79 | P3 | Fixed | If Yahoo's last bar predates the market day, it is the previous close. |
| QA-80 | P3 | Fixed | Photo sidebar rule only with weather. |
| QA-81 | P3 | Fixed | Edition is in the Briefing fingerprint. |
| QA-82 | P3 | Fixed | Headlines of ≤62 chars preferred. |
| QA-83 | P3 | Fixed | History query `.limit(20000)`. |
| QA-84 | P3 | Fixed | Unicode-aware caption ids (NFKC, `\p{P}\p{S}`). |
| QA-85 | P3 | Fixed | Named/decimal/hex entity decoding; links must parse as http(s). |
| QA-86 | P3 | Fixed | e2e:live uses a unique location (weather path always runs). |
| QA-87 | P3 | Fixed | Orphan snapshots are pruned by the global weather run; e2e:device cleans push rate rows. |
| QA-88 | P3 | Fixed | rls-check +4 cases (job_runs, snapshots): 72/72. |
| QA-89 | P3 | Fixed | "UV max" with a WHO category ("6 High"). |
| QA-90 | P3 | Fixed | CLAUDE.md names the `claude-haiku-4-5` alias. |
| QA-91 | P3 | Fixed | Current copy on Photos and Portfolio. |
| QA-62 | P3 | Fixed | The portfolio note says "n holdings without a price". |
| D-E | — | Done | `.github/workflows/jobs-tick.yml` (every 5 min). |

**Checks after the fixes:** tsc ✓ eslint ✓ build ✓ · rls 72/72 · pytest 37/37 · e2e:device 32/32 · e2e:ui 40/40 · settings 25/25 · e2e:live 20/20 · Home browser check (weather card, real preview, refresh). Open: the user's Supabase dashboard steps from QA-42 (disable Email provider, enable the sign-up hook).
