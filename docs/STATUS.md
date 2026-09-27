# Paperframe: status (paused 2026-09-27)

Start here when resuming. Details: `docs/PLAN.md` (checklist), `docs/WORK_LOG.md` (history), `docs/qa/` (audits).

## Done ✅
| Phase | What | Proof |
|---|---|---|
| 0 Governance | PRD, plan, CLAUDE.md rules, data contracts, `prd-qa` QA subagent | — |
| 2 Renderer | 5 panel pages (Home, Weather, Photo, Portfolio, Briefing) from the design file, 800×480 1-bit; rain %, sparkline, headlines restored per user | `npm run render:stress` (11 PNGs, strict 0/255) |
| 5 Pi agent | `device/`: register/claim/sync/cache/nav/refresh policy/clock overlay/quiet hours/buttons, systemd + install.sh | `python -m pytest` 35/35 |
| 1 Foundation | Google sign-in, app shell (nav + phone tabs), PWA (manifest, icons, SW, offline), security headers | Real sign-in verified |
| 1 Database | Supabase (us-west-2) migrations 0001–0004 applied: 12 tables + RLS, private `photos` + `renders` buckets, ownership constraints, rate limits, invite list | `npm run db:rls-check` 58/58 |
| 1b Device API | register/sync/image/ack + claim/unclaim/log; Home frame card (claim by code, rename, status, log, disconnect) | `npm run e2e:device` 29/29 |
| Access | Invite-only (user decision D6): `ADMIN_EMAILS` + `npm run access -- add/list/remove <email>` | e2e (uninvited → signed out + deleted) |
| QA | Two prd-qa audits; all P0/P1/P2 fixed or decided | `docs/qa/REMEDIATION-*.md` |

## In progress ⏳ (Phase 4, Settings screen), not committed yet
Written and typecheck-clean, but **not wired into a page**:
- `web/src/lib/auth.ts`: `requireUser()` (signed in + invited) and `attempt()` for server actions
- `web/src/lib/news-sources.ts`: the 5 RSS sources
- `web/src/lib/settings-options.ts`: page / tone / caption-style option lists
- `web/src/app/app/ui.module.css`: shared form and card styles
- `web/src/app/app/settings/actions.ts`: `saveSettings` (validated), `findPlaces` (Open-Meteo city search), `invite`/`uninvite` (owner only), `deleteAccount`

**Next step:** write `settings/page.tsx` (server: load settings + news prefs + invites) and `settings/settings-form.tsx` (client form: city picker, units, time zone, page order/enable, timing, quiet hours, captions, news sources, sticky Save), plus `settings/cards.tsx` (People + Account). These were drafted but not saved. Then browser-test and commit.

## Pending ⬜
**Phase 4, app screens** (the stubs exist at `/app/photos`, `/app/portfolio`, `/app/news`)
- Settings: finish as above
- Photos: multi-upload straight to Storage (`<uid>/<photoId>/original.*`), server thumbnail (sharp), grid, delete, reorder, pin, edit + lock caption
- Portfolio: holdings add/edit/delete/hide, show quote/value when available, "not advice" note
- News: list from `news_items` (filtered by sources) + summary modal, with an empty state until ingest exists
- Run prd-qa, then fix

**Phase 3, live data** (replaces the sample renders on claimed frames)
- Weather + air quality (Open-Meteo) for the user's city, every 30 min
- Quotes (Finnhub, Yahoo fallback) + history for the chart, 16:10 ET weekdays
- RSS ingest + dedup (40 items), every 20 min
- AI with Claude Haiku 4.5: weather outlook line, photo captions (never reused), news summaries (cached)
- Per-user render pipeline (`lib/device/render-store.ts` currently uses fixtures) + dirty marking; a midnight re-render for the date
- Scheduler: GitHub Actions cron → `/api/jobs/*` with `CRON_SECRET`

**Ship**
- Deploy to Vercel (copy env vars; add the Vercel URL to Supabase redirect URLs + Google origins)
- Real Pi + Waveshare 7.5" test (driver partial refresh, buttons, lgpio); then pin `WAVESHARE_REF`
- PRD §13 success check

## Environment notes
- Keys live in `web/.env.local` (gitignored): Supabase ×3, `SUPABASE_DB_URL` (URL-encoded; pooler aws-0-us-west-2), Anthropic, Finnhub, `NEXT_PUBLIC_SITE_URL`, `CRON_SECRET`, `ADMIN_EMAILS`.
- Google OAuth: a dedicated "Claude" client (not the Grok one). Supabase redirect allowlist: `http://localhost:3000/**`.
- Node 20 locally: plain Node scripts using supabase-js need the `ws` transport (Next.js supplies its own).
- A running `next start` holds `.next/`: stop it before `npm run build`, or build with `NEXT_DIST_DIR=.next-e2e`.
