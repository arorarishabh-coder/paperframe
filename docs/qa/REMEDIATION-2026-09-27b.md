# Remediation of QA-2026-09-27-0133 (Phase 1 audit)

| ID | Sev | Status | What changed |
|---|---|---|---|
| QA-25 | P2 | Fixed | Phase 1b (incl. `0002_device_api.sql`) committed in `84c0b9c`. `rate_events` and the `renders` bucket are now in `db:rls-check`. |
| QA-26 | P2 | Fixed | `next.config.ts` `headers()`: CSP (self + Supabase only, `frame-ancestors 'none'`, `object-src 'none'`), X-Frame-Options DENY, nosniff, Referrer-Policy, Permissions-Policy; `poweredByHeader: false`. Verified: headers present, no CSP violations in the signed-in app, Google handoff works. |
| QA-27 | P2 | Fixed | Sample previews are rendered once per process and served `public, max-age=3600` with ETag/304; warm requests ~10 ms (was ~400–600 ms each). |
| QA-28 | P2 | Fixed | `0003_harden_ownership.sql`: photo paths must be inside the owner's folder (check constraints); composite `(user_id, photo_id)` FKs for the pin and caption history. Tests: repointing a path → 23514, pinning or referencing another user's photo → 23503. |
| QA-29 | P2 | Fixed | `db:rls-check` grew from 33 to **55** cases: photos, holdings, news prefs, cross-user reads of every table, internal tables, TRUNCATE, storage delete/rename, renders bucket, bucket limits. |
| QA-30 | P2 | Fixed (user chose invite list) | `0004_invite_list.sql` + `ADMIN_EMAILS`; enforced in the auth callback, the `/app` layout and the claim/unclaim/log routes; `/auth/denied` signs out and deletes brand-new uninvited accounts. Tests: rls-check 58/58 (the list is invisible to users/anon), e2e 29/29 (an uninvited account is turned away, signed out, deleted, and can't claim). |
| P3 TRUNCATE | | Fixed | Revoked from anon/authenticated (+ default privileges); tested. |
| P3 X-Forwarded-Host | | Fixed | Trusted only when `VERCEL` is set; a spoofed header locally is ignored (verified). |
| P3 photo bucket limits | | Fixed | 20 MB, JPEG/PNG/WebP/HEIC/HEIF (PRD §6); tested. |
| P3 `safeNext` | | Fixed | Printable ASCII only after a single `/`; `/\t/…`, `//…`, `/\…` all fall back (unit-checked). |
| P3 SW version | | Fixed | Registered as `/sw.js?v=<build id>`; cache name follows the build. |
| P3 deep link when signed in | | Fixed | `/login?next=…` sends signed-in users to `next`. |
| P3 Google "G" (D7) | | Fixed | Official multicolour mark on a white disc. |
| P3 rls-check lint | | Fixed | Earlier. |
| P3 0001 header | | Fixed | Now says "applied". |
| P3 `rejectUnauthorized:false` in db scripts | | Accepted | Local dev scripts over Supabase's pooler; revisit if they ever run in CI. |
| P3 portfolio chart with <2 points | | Deferred | Phase 3 (real history) gives "Chart starts tomorrow" copy. |

**Checks after the fixes:** tsc ✓, eslint ✓, next build ✓, db:rls-check 55/55 ✓, e2e:device 25/25 ✓ (against the rebuilt :3000), browser (desktop + phone) no CSP violations ✓.
