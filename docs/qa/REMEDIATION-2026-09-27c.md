# Remediation of QA-2026-09-27-0834 (Phase 1b + 4 audit)

| ID | Sev | Status | What changed |
|---|---|---|---|
| QA-42 | P1 | **Fixed in DB; 2 dashboard steps for the user** | `0005`: `is_invited()` (security definer) now required by every owner, shared-read and storage policy; `hook_before_user_created` rejects uninvited sign-ups (enable in dashboard). Owners are auto-kept in `allowed_emails`. rls-check 68/68 incl. an uninvited user who can't write, read shared data or upload, plus hook allow/deny/not-callable. **User:** disable the Email provider; enable the hook. |
| QA-43 | P2 | Fixed | `renameFrame` uses `requireUser()` + `attempt()` + arg type checks. |
| QA-44 | P2 | Fixed (user chose "build it") | `0007` `push_requested_at`; `POST /api/device/push` (owner-only, rate-limited); manifest `push_id` + `poll_sec: 60`; device full-redraws once per new push id, even in quiet hours; Home shows Push now + battery. Tests: pytest 37/37 (2 push cases), e2e:device 33/33 (push reaches sync; another account can't push), browser check. D10: removing an invite releases that person's frames (settings e2e 25/25). |
| QA-45 | P2 | Fixed | `0006`: unique index on live claim codes; `withFreshClaimCode()` retries on collision in register/sync/unclaim/account deletion. |
| P3 dialog a11y | | Fixed | Photo preview is a native `<dialog>` (Esc, focus trap); per-photo buttons are named ("Move photo 2 earlier"). |
| P3 arg types | | Fixed | Every server action checks argument types/UUIDs/`dir` before use. |
| P3 raw errors | | Fixed | `UserError` for user-facing messages; anything else → a generic message, details logged server-side. |
| P3 addPhoto replay | | Fixed | An existing id is refused before any file is touched. |
| P3 >1000 files | | Fixed | Account deletion pages through storage listings. |
| P3 limiter fails open | | Fixed | Fails closed on DB errors. |
| P3 double decode | | Fixed | Device image route uses the param as-is. |
| P3 no error.tsx | | Fixed | `/app/error.tsx` with "Try again". |
| P3 Photos copy | | Fixed | States that photos reach the frame with the live-pages step. |
| P3 Home preview order | | Fixed | Preview follows the user's page order + enabled pages. |
| P3 transient isAllowed | | Fixed | A lookup error throws; callback/denied redirect to retry and never delete on doubt. |
| (found while fixing) | P1-class | Fixed | Next renders layout + page concurrently, so the Home page created settings for an uninvited user before the layout redirected, which blocked stray-account cleanup. Every page now gates itself via `requirePageUser()`. Caught by e2e:device. |
| P3 e2e screenshots in out/ | | Accepted | `out/` is gitignored. |
| P3 docs drift | | Fixed | CONTRACTS/PLAN/STATUS updated. |

**Checks after the fixes:** tsc ✓ eslint ✓ build ✓ · rls-check 68/68 · e2e:device 29/29 · e2e:ui 41/41 · settings 24/24 · cleanup verified (only the owner account remains).
