# Remediation of QA-2026-09-26-2355

| ID | Sev | Status | What changed |
|---|---|---|---|
| QA-01 | P1 | **Fixed** | Contract: re-register unclaims (new code, `user_id` null), claim codes expire after 15 min, 5-attempt lockout, rate limits. Mock implements it. Device wipes cached pages when unclaimed. Tests: `test_revoked_token_reregisters_and_needs_new_claim`, `test_hijack_by_serial_gets_no_data_and_owner_sees_new_code`. |
| QA-02 | P1 | **Planned** | PLAN "Phase 1b — Device API" checklist, including a contract test against the real routes. |
| QA-03 | P1 | **Fixed (verify on Pi)** | `paperframe.service`: `LG_WD=/var/lib/paperframe`, `PYTHONDONTWRITEBYTECODE=1`. |
| QA-04 | P2 | Fixed | Home title/dek use `lineClamp: 3`; `stress-home.png` shows no half-cut lines. |
| QA-05 | P2 | Fixed | Weather city and outlook are single-line with ellipsis; the details row stays on the panel (`stress-weather.png`). |
| QA-06 | P2 | Fixed | Photo caption `lineClamp: 6`, 16px step for more than 90 chars, date `nowrap` (`stress-photo.png`). |
| QA-07 | P2 | Fixed | Weather header reads "… · Updated 7:02 AM". |
| QA-08 | P2 | Fixed | `PortfolioData.note` replaces the hardcoded footer. |
| QA-09 | P2 | Fixed (user chose D5a) | The clock ticks through quiet hours with partial refreshes only; the full refresh is deferred (`RefreshPolicy.decide(allow_full=False)`). Tests: `test_quiet_hours_freeze_pages_clock_ticks_without_flashing`, `test_quiet_hours_defer_full_refresh`. |
| QA-10 | P2 | Fixed | Page defaults include `home`, with check constraints. |
| QA-11 | P2 | Fixed | `quotes.name`, `quote_history`, `news_items.section`/`image_url`, `weather_snapshots`. |
| QA-12 | P2 | Fixed | `devices`: select (safe columns) + rename only. `caption_history`: append-only. `rendered_pages`: read-only. Storage bucket policies. Verify live in Phase 1b. |
| QA-13 | P2 | Fixed | `web/src/render/overlays.json` is the single source (renderer `overlaysFor()` and the mock both read it); contract example corrected. |
| QA-14 | P2 | Fixed | Holding name ellipsis plus 8px gap (`stress-portfolio.png`). |
| QA-15 | P3 | Fixed | PLAN checkboxes updated. |
| QA-16 | P3 | Fixed | User restored all three (D1–D3): rain %, hourly sparkline, market headlines; implemented and recorded in PLAN. |
| QA-17 | P3 | Fixed | `Object.hasOwn`; `/api/preview/constructor` returns 404 (verified). |
| QA-18 | P3 | Fixed | Contract states the etag format, register status and image auth. |
| QA-19 | P3 | Fixed | `seriesPath` handles fewer than 2 points; Briefing has a "No stories yet" state. |
| QA-20 | P3 | Fixed | User approved: one repo at `eink/`, root `.gitignore`. |
| QA-21 | P3 | Fixed (partial) | `WAVESHARE_REF` pin hook; set the SHA after the hardware test. |
| QA-22 | P3 | Fixed | Non-https `server_url` refused unless localhost or `allow_insecure`; test added. |
| QA-23 | P3 | Fixed | Comment corrected. |
| QA-24 | P3 | Won't fix now | Tried `textWrap: balance`: satori then mis-centres lines. Relying on the ~45-word extract budget instead. |
| extra | — | Fixed | Negative temperatures now use a true minus (`−10°`), not a hyphen. |

**Regression assets:** `npm run render:stress` renders the stress cases (`stress-*.png`) alongside the samples.
**Checks after the fixes:** tsc ✓, eslint ✓, next build ✓, 11 PNGs at 800×480 in strict 1-bit ✓, pytest 35/35 ✓, SQL parses (pglast, 48 statements) ✓.
