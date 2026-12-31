# Paperframe — project rules

E-ink frame (Pi + Waveshare 7.5" 800×480 B/W) + Next.js PWA. Spec: `docs/PRD.md`. Plan/checklist: `docs/PLAN.md`. Log every work session in `docs/WORK_LOG.md`.

## Layout
- `web/` — Next.js (App Router, TS) on Vercel. PWA + APIs + job endpoints + renderer. Photos and panel bitmaps live in Supabase Storage (no Cloudflare).
- `web/src/render/` — the ONLY page renderer (satori → resvg → sharp, 1-bit at threshold 190; `PANEL_MODE` in dither.ts). Pages: home, weather, photos, portfolio, news, plus the Phase 7 pages (see WORK_LOG), incl. the learning pages `word` (20 cards a day from `web/src/lib/words.ts`; `settings.word_between` puts it between every page), `idiom` (`lib/idioms.ts`), `history` (Wikipedia On this day, `lib/data/onthisday.ts`), `poem` (`lib/poems-data.ts`, built by `scripts/build-poems.mjs`) and `sky` (`lib/data/sky.ts`, astronomy-engine): fixed lists, check them with `scripts/check-words.ts`; and `meds` (family medicines; health data: owner-only, never to AI, never on family links; medicine text is never cut). `npm run render:samples` writes `out/*.png` for QA. Used by both PWA preview and device sync. Never fork it.
- `device/` — Python 3.11+ agent for Raspberry Pi OS Lite (systemd; the user's Pi runs Debian 13 trixie, Python 3.13). Displays PNGs only; no layout, no AI, no third-party API calls. Root helper `paperframe-netd` keeps Wi-Fi, runs remote commands and OTA updates. **Any change under `device/` bumps `__version__` and runs `npm run device:bundle`** (a test fails otherwise); frames update from the app's Manage panel.
- `supabase/migrations/` — schema + RLS. Contracts in `docs/CONTRACTS.md`.

## Guardrails
- Invite-only: every signed-in surface (pages via `/app` layout, session APIs) must check `isAllowed()` from `web/src/lib/access.ts`.
- Secrets only in env vars (`.env.local`, Vercel env). Never commit keys; `.env*` is gitignored.
- AI calls server-side only (Anthropic, `claude-haiku-5-5` since 2026-10-18 for cost; thinking off, effort low, in `web/src/lib/data/ai.ts`). Cache every AI output (weather brief 6h, news summary by URL, captions persisted).
- Every user table has RLS `user_id = auth.uid()`. Device endpoints auth via hashed device token, never the user session.
- Design source of truth: `Files/Eink Frame v3.dc.html` (drawn at 1600×1200; we adapt it to 800×480). **Literata** only (e-reader serif, static opsz-12 instances in `web/assets/fonts`, SIL OFL; user picked it on the real panel 2026-10-04 over Source Serif 4), 1px hairline rules, tracked small-caps labels, outline icons, dithered photos, tones from dot patterns, never colour. **1-bit output is live.** 4-grey mode (`PANEL_MODE = "grey"`) was tried on 2026-10-04 and **rejected by the user**: every page change becomes a 10–15-flash full refresh. Don't re-enable it without the user approving it on the glass. The flash-free grey experiment is `device/tools/gentle_test.py`. Crisp-text rules (124 ppi): text under ~24px is **medium (500)**, the `Page` default; display numerals opt into 400/300 explicitly. Minimum **16px** for text and numbers, **13px** for tracked caps labels. Italic only at **20px+**, with explicit `fontWeight: 400` (the only italic face). Bump `RENDER_VERSION` (web/src/lib/data/inputs.ts) after any layout change.
- Captions: never reuse a caption for the same user (unique constraint in `caption_history`).
- Portfolio is not advice; disclaimer on PWA only.

## QA (mandatory before presenting)
- Run the `prd-qa` subagent at the end of every phase; fix P0/P1 findings (or get the user's decision) before presenting. Reports live in `docs/qa/`.
- `npm run build` + typecheck clean.
- `npm run render:samples`, then inspect every PNG, plus zoomed crops of small type (degree signs, %, reversed text).
- Playwright screenshot of each PWA screen (mobile + desktop).
- `cd device && python -m pytest -q`.
- After any schema change: `cd web && npm run db:migrate && npm run db:rls-check` (live security test, always rolled back).
- Scheduler: Supabase pg_cron (0010) calls `/api/jobs/tick` **once a day at 11:00 UTC** (0051, user decision 2026-11-15: minimal API/CPU use; was every 5 min). `npm run db:scheduler` shows its recent runs; `-- <url>` repoints it (URL + CRON_SECRET live in Vault, never in git).
- After app screen changes: run a server on :3002 (`NEXT_DIST_DIR=.next-e2e`), then `E2E_BASE=http://127.0.0.1:3002 npm run e2e:ui` (see headers in `web/scripts/e2e-ui/`).
- The e2e server needs the OAuth mock settings for `connect.mjs` (real Google/Microsoft app ids are never used in tests): `OAUTH_TEST_BASE=http://127.0.0.1:3999 GOOGLE_CLIENT_ID=test-g GOOGLE_CLIENT_SECRET=test-g-secret MICROSOFT_CLIENT_ID=test-m MICROSOFT_CLIENT_SECRET=test-m-secret`, plus `ADMIN_EMAILS` incl. `e2e-settings-admin@paperframe.invalid` for settings.mjs.
- After data-job/render changes: `E2E_BASE=http://127.0.0.1:3002 npm run e2e:live` (real APIs + a few cents of Claude). It runs jobs scoped to its own test user (`?user=`), at its own location, and removes its snapshot and tickers afterwards. Every other test uses fake tickers/URLs only (ZZ*, example.invalid) and must never write into real users' data or change real frames.
- After device API changes: run a server, then `E2E_BASE=http://127.0.0.1:<port> npm run e2e:device` (real agent ↔ real API; cleans up after itself).
