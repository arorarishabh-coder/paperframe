# Paperframe: status (updated 2026-10-03)

Start here when resuming. Details: `docs/PLAN.md` (checklist), `docs/WORK_LOG.md` (history), `docs/qa/` (audits).

## Done ✅
| Phase | What | Proof |
|---|---|---|
| 0 Governance | PRD, plan, CLAUDE.md rules, data contracts, `prd-qa` QA subagent | — |
| 2 Renderer | 5 panel pages (Home, Weather, Photo, Portfolio, Briefing) from the design file, 800×480, Literata in the panel's 4 shades (since 2026-10-04); rain %, sparkline, headlines restored per user | `npm run render:stress` (11 PNGs, only 0x00/0x80/0xC0/0xFF) |
| 5 Pi agent | `device/`: register/claim/sync/cache/nav/refresh policy/clock overlay/quiet hours/buttons, systemd + install.sh | `python -m pytest` 35/35 |
| 1 Foundation | Google sign-in, app shell (nav + phone tabs), PWA (manifest, icons, SW, offline), security headers | Real sign-in verified |
| 1 Database | Supabase (us-west-2) migrations 0001–0004 applied: 12 tables + RLS, private `photos` + `renders` buckets, ownership constraints, rate limits, invite list | `npm run db:rls-check` 58/58 |
| 1b Device API | register/sync/image/ack + claim/unclaim/log; Home frame card (claim by code, rename, status, log, disconnect) | `npm run e2e:device` 29/29 |
| Access | Invite-only (user decision D6): `ADMIN_EMAILS` + `npm run access -- add/list/remove <email>` | e2e (uninvited → signed out + deleted) |
| QA | Two prd-qa audits; all P0/P1/P2 fixed or decided | `docs/qa/REMEDIATION-*.md` |

## Phase 4 ✅ done 2026-09-27
Settings, Photos, Portfolio and News screens are built and browser-tested (see PLAN Phase 4). They show real data where it exists; prices, stories and AI captions fill in with Phase 3.

## Phase 3 ✅ done 2026-09-27
Live weather, quotes, news and AI captions/summaries render onto each user's frame (see PLAN Phase 3). Locally run `npm run jobs` next to the server to keep data fresh.

## Pending ⬜
Phase 3 and 4 QA audits are done and fixed (`docs/qa/REMEDIATION-2026-09-27d.md`). On-demand buttons: Refresh weather (Home), New caption (Photos), Refresh prices (Portfolio).

**User (Supabase dashboard, QA-42):** turn off the Email provider; enable Auth Hooks → "Before User Created" → `public.hook_before_user_created`.

**Ship**
- [x] Deployed to Vercel 2026-09-27: **https://paperframe-ten.vercel.app** (project `paperframe`, region pdx1 next to Supabase us-west-2). 8 runtime env vars set (SUPABASE_DB_URL deliberately not, migrations run locally). Verified on production: e2e:live 20/20, e2e:device 32/32, renders inspected.
- [x] User added the Vercel URL to Supabase + Google, disabled the Email provider (verified: only Google enabled) and signed in on production. Invite hook: user said done; not verifiable from outside (admin API may bypass it); the DB invite gate holds either way.
- [x] GitHub: private repo `arorarishabh-coder/paperframe` (pushed 2026-09-29); Actions secrets set; jobs-tick is manual-only
- [x] Scheduler: Supabase pg_cron every 5 min → `/api/jobs/tick` (0010, Vault secrets). First run 2026-09-29 05:50 UTC → 200. Status: `npm run db:scheduler`
- [x] Real Pi test 2026-10-03: Pi 3B + Waveshare 7.5" V2 + e-Paper HAT Rev2.3 (Display Config B, Interface 0), Raspberry Pi OS Lite, laptop USB power. Register → claim code on glass → claimed → pages cycling; partial refresh, full refresh and push all work. `WAVESHARE_REF` pinned to a794fbc. Not yet tested: physical buttons, quiet hours / night clock overnight, running on a proper 2.5 A supply.
- PRD §13 success check

## Environment notes
- Deploy: `cd web && vercel deploy --prod` (on PowerShell use `vercel.cmd`). `vercel.json` must keep `"framework": "nextjs"` (a CLI-created project otherwise serves static 404s), and `next.config.ts` RENDER_FILES must list any file the renderer opens at runtime (fonts, satori's yoga.wasm, harfbuzzjs/*.wasm); a missing one shows up only on Vercel, as "render failed … ENOENT" in `vercel logs`.
- Keys live in `web/.env.local` (gitignored): Supabase ×3, `SUPABASE_DB_URL` (URL-encoded; pooler aws-0-us-west-2), Anthropic, Finnhub, `NEXT_PUBLIC_SITE_URL`, `CRON_SECRET`, `ADMIN_EMAILS`.
- Google OAuth: a dedicated "Claude" client (not the Grok one). Supabase redirect allowlist: `http://localhost:3000/**`.
- Node 20 locally: plain Node scripts using supabase-js need the `ws` transport (Next.js supplies its own).
- A running `next start` holds `.next/`: stop it before `npm run build`, or build with `NEXT_DIST_DIR=.next-e2e`.
