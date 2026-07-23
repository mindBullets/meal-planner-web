# V1 run ledger — punch list (BUILD_SPEC §9)

Fixed-interval `/loop 30m` working the §8 v1-readiness punch list in priority
order (B1→B5 blockers, then majors). Durable, session-independent state: any
fresh tick reads this file, picks the next unfinished item, claims it, does it,
updates this file. Newest log entries at the top.

**Per-item process:** implement → `tsc --noEmit` + `npm test` + `npm run build`
→ adversarial review workflow → browser smoke-test on localhost → push live
(auto-deploys to meals.aftline.com). **Gated items** (needs `supabase db push` /
migration, edge-fn secret, or mutates real pilot data) → build + commit-for-review
on `main`, do NOT apply; leave a NEEDS-YOU note.

Legend: ⬜ todo · 🔄 in-progress (with claim time) · ✅ shipped to prod · 🟡 committed-for-review (needs you) · ⏭️ skipped/deferred

## Status board
| # | Item | Status |
|---|------|--------|
| B1 | Self-serve account recovery (forgot-password + `/recovery` + resend-confirm) | ✅ shipped (`d53089c`) |
| B2 | Grocery check-offs/custom items autosave (no silent in-store data loss) | ⬜ todo |
| B3 | Recipe intake: qty-convention label + plausibility warn + partial-credit Verify | ⬜ todo |
| B4 | Error monitoring (Sentry client on ErrorBoundary + FnError) | ⬜ todo |
| B5 | First-run guidance + weekly-rotation framing | ⬜ todo |
| M1 | Transactional recipe-save RPC — apply + wire (GATED: db push) | ⬜ todo |
| M2 | Tests below pure-lib layer (data.ts, routes, contexts, functions.ts) | ⬜ todo |
| M3 | iOS Safari input-zoom (base/form font ≥16px) | ⬜ todo |
| M4 | Mobile nav drawer: `inert`/focus-mgmt + modal focus traps + Escape | ⬜ todo |
| M5 | Import breadth honesty (PDF-scope msg + allowlist gaps) | ⬜ todo |
| M6 | Plated/batch toggle behind "advanced" or explained once | ⬜ todo |
| M7 | Lost-update protection (deferred per CUT LIST — confirm) | ⬜ todo |

## Revert cheatsheet
_(one line per shipped change; appended as they land — all in `web/` repo)_
- **B1** account recovery → `git revert d53089c`

## Log (newest first)

### Tick 1 — 2026-07-23 — B1 ✅ shipped (`d53089c`)
Set up loop (cron `73fa5717`, every 30m) + this ledger. Read §8/§9, auth surface.
Implemented B1: Login "Forgot password?" + resend-confirmation; new public
`/recovery` route (set-new-password).
**Adversarial review (14-agent find→verify workflow) caught a real MAJOR:** the
first cut let a bare pre-existing session satisfy recovery-readiness — on a shared
device an *expired* reset link would change whoever was already signed in (the
PASSWORD_RECOVERY event fires at module-init, before the route mounts, so the
component subscription missed it and readiness fell through to "any session").
Fixed: capture PASSWORD_RECOVERY at module load in `supabase.ts`
(`passwordRecovery.detected`); gate readiness on positive evidence (event flag OR
`type=recovery`/`access_token` in hash), error-hash → "expired" immediately, bare
visit → "expired" regardless of session. tsc + 80 tests + build green.
Smoke-tested (localhost, logged-out): reset-mode UI ✓, enumeration-safe notice ✓,
error-hash → expired ✓, bare visit → expired ✓, no console errors.
_Note: signed out the localhost pilot session to reach the logged-out Login; did
not sign back in (password entry is out of scope). Production session unaffected._
**Left OPEN for follow-up (not blockers):** email confirmation is ON in prod on
Supabase default SMTP — reset/confirm email deliverability + the actual set-new-
password submit are only fully verifiable against a real inbox (not localhost).
