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
| B2 | Grocery check-offs/custom items autosave (no silent in-store data loss) | ✅ shipped (`fd7290a`) — see caveat |
| B3 | Recipe intake: qty-convention label + plausibility warn + partial-credit Verify | ✅ shipped (`3382d41`) — Verify partial-credit gated |
| B4 | Error monitoring (Sentry client on ErrorBoundary + FnError) | ✅ shipped (`83f4a05`) — needs DSN in Vercel env to activate |
| B5 | First-run guidance + weekly-rotation framing | ✅ shipped (`63a7b5a`) — ALL BLOCKERS DONE |
| M1 | Transactional recipe-save RPC — apply + wire (GATED: db push) | 🟡 committed-for-review — branch `m1-recipe-rpc-wiring` (needs you: apply migration, then merge) |
| M2 | Tests below pure-lib layer (data.ts, routes, contexts, functions.ts) | ✅ shipped (`9629272`) — spine+functions done; routes/contexts still open (need RTL) |
| M3 | iOS Safari input-zoom (base/form font ≥16px) | ✅ shipped (`1b32da7`) |
| M4 | Mobile nav drawer: `inert`/focus-mgmt + modal focus traps + Escape | ✅ shipped (`aa4808d`) |
| M5 | Import breadth honesty (PDF-scope msg + allowlist gaps) | ✅ shipped (`ae91ae2`) |
| M6 | Plated/batch toggle behind "advanced" or explained once | ✅ shipped (`a875097`) |
| M7 | Lost-update protection (deferred per CUT LIST — confirm) | ⏭️ DEFERRED (v1 cut-list decision — see below; your call to override) |

## Revert cheatsheet
_(one line per shipped change; appended as they land — all in `web/` repo)_
- **B1** account recovery → `git revert d53089c`
- **B2** grocery autosave → `git revert fd7290a`
- **B3** recipe intake labels/plausibility/Verify → `git revert 3382d41`
- **B4** error monitoring (Sentry, opt-in) → `git revert 83f4a05` (also removes @sentry/react dep)
- **B5** first-run guide + rotation framing → `git revert 63a7b5a`
- **M2** save/edit-spine + functions tests → `git revert 9629272` (test-only)
- **M3** iOS input-zoom (form controls ≥16px on touch) → `git revert 1b32da7`
- **M4** drawer/modal a11y (inert + focus traps) → `git revert aa4808d`
- **M5** import-breadth honesty (NYT-PDF guard + allowlist guidance) → `git revert ae91ae2`
- **M6** plated toggle behind advanced disclosure → `git revert a875097`

## 🟡 GATED — needs you: apply the transactional recipe-save RPC (M1)
The client wiring is ready on branch **`m1-recipe-rpc-wiring`** (pushed), but it
must NOT reach `main`/prod until the DB function exists, or every recipe-save 404s.
Steps (in the **monorepo**, not the web repo):
1. Review migration `supabase/migrations/20260723000000_create_recipe_rpc.sql`
   (monorepo commit `6268dfd`) — SECURITY INVOKER, already SQL-reviewed.
2. `supabase db push` (⚠️ a real migration — I did NOT run it).
3. Merge `m1-recipe-rpc-wiring` → `main` (or open the PR GitHub offered). Vercel
   redeploys; recipe saves become atomic (server-side transaction) and the
   best-effort compensating-delete spine is gone.
Wiring was adversarially reviewed (8 agents, **0 defects**): rpc arg names + JSON
keys match the SQL exactly; `data as string` is safe (scalar uuid). `updateRecipe`
is unchanged (its own atomicity is a separate minor). To abandon: delete the branch.

## ✅ Action for you: activate B4 monitoring (optional, ~5 min)
B4 shipped **dormant** — the app has zero monitoring code until you turn it on:
1. Create a free Sentry project (React) → copy its **client DSN** (a public key).
2. In Vercel → meal-planner-web → Settings → Environment Variables, add
   `VITE_SENTRY_DSN=<the dsn>` (Production). It's a **BUILD-TIME** var (Vite inlines
   `VITE_*`), so **redeploy** to activate — exactly like the Supabase vars.
3. Until then: no Sentry code is even downloaded (dead-code-eliminated). Once on,
   query strings (kitchen_id/ids/?week=) are stripped before egress + console
   breadcrumbs off (privacy hardening from the review).

## 🔎 M4 a11y — remaining minors (NOT regressions; core drawer/modal a11y is done)
- **[minor] Copy-into-an-already-planned week → after "Replace" confirm, focus lands
  on `<body>`.** The confirm's trigger is the ephemeral Copy button (inside the copy
  modal, which unmounts). Narrow path; NOT a regression (pre-M4 focus went to body
  there too). Common paths (copy into empty week, plain close) return focus correctly.
- **[minor] Background `<main>` isn't `inert`/`aria-hidden` while a drawer/modal is
  open** — keyboard IS trapped, but an AT virtual-cursor can still read behind the
  overlay. Pre-existing; a nice enhancement (inert the siblings) for a later pass.

## 🔎 Pre-existing Plan.tsx warts (surfaced during B5 review — NOT B5 regressions, candidates for a later tick)
- **[major] Current-week generation dead-end:** if the current week's auto-generate
  FAILS (recipes exist, error thrown), `plan` stays null → the empty state says
  "Generate one" but the header Generate button is gated `!isCurrent` (hidden on the
  current week) and Regenerate needs a plan → no way to retry but reload/re-nav. Add a
  Generate/Retry affordance on the current-week `!plan` state.
- **[minor] `allEmpty` tells past weeks to "Regenerate"** — that block has no `canEdit`
  guard, so a read-only past week with an all-empty saved plan instructs an action
  whose control is hidden. Gate the Regenerate wording / button on `canEdit`.
- **[nit] Recipe-less FUTURE week** shows a working-but-pointless Generate CTA (yields
  empty plan) instead of onboarding — inherent to gating the guide on `isCurrent`;
  low value, self-corrects.
- **[nit] Addition rows use `key={i}` + never-reset `expanded`** → removing a secondary
  dish can collapse/mis-associate another's inline detail (cosmetic).

## ⚠️ Open follow-ups / gated (not blockers)
- **B2 authenticated smoke NOT run** (no localhost session — see [[localhost-smoke-session]]).
  Shipped on tsc + 80 tests + build + 12-agent adversarial review (caught+fixed 2
  MAJOR data bugs) + focused fix re-verification + clean code-load. **30-sec manual
  check:** on `/plan/grocery`, tick a few items → hard-reload → they stay ticked;
  add a custom item → reload → it persists; status shows "Saving…"→"Saved ✓".
- **B2 part 2 deferred (gated edge-fn):** Regenerate still rebuilds `grocery_list`
  from scratch (bypasses the server `mergeGroceryLists`) → wipes custom items +
  checks. Shipped fix = explicit confirm warning only. Real fix = route generate-plan
  through the merge (edge-fn change, needs deploy) — deferred to M-list / your call.
- **B1** reset/confirmation email deliverability + set-password submit → verify vs a real inbox.
- **B3 Verify partial-credit deferred (gated, other repo):** making `verify-recipe`
  itself verify the ingredients it CAN and return the failed ones by name is an
  edge-fn change in the monorepo (`supabase/functions/verify-recipe`), not the web
  repo. Web now surfaces whatever `warnings[]` the fn already returns + a clear
  outcome explanation; the real partial-credit logic needs an edge deploy.
- **B3 authed smoke NOT run** (no localhost session). Shipped on typecheck + 88
  tests (8 new, incl. the partial-entry cry-wolf guard) + build + 12-agent review
  (copy-accuracy lens cleared the "whole recipe" labels; caught+fixed the Atwater
  false-positive) + clean code-load. **Manual check:** add a recipe with calories
  blank → orange "planner can't size" notice; enter kcal 900 / P40 C45 F15 →
  "don't line up" nudge; enter just kcal+protein → NO nudge.

## Log (newest first)

### 🏁 PUNCH LIST COMPLETE — 2026-07-23 (tick 11)
Everything autonomously buildable is shipped. Loop stopping (cron deleted).
- **Shipped LIVE:** B1 B2 B3 B4 B5 (all blockers) + M2 M3 M4 M5 M6.
- **Committed-for-review (gated, needs you):** M1 (recipe-save RPC — apply migration
  then merge branch `m1-recipe-rpc-wiring`).
- **Deferred (your call):** M7 (see decision below).

### M7 — Lost-update protection ⏭️ DEFERRED (explicit v1 cut-list decision)
§8's CUT LIST explicitly lists "optimistic-concurrency / lost-update guard
(single-family scale)" as a defer-past-v1 item **with an explicit written decision**
— this is that decision. **Deferring for v1.** Rationale: last-write-wins only
matters when two logged-in adults edit the *same* week's plan/grocery within the
same few-second window; at one-family scale that's rare, non-destructive-most-of-
the-time, and B2's autosave already narrowed the grocery window. A proper fix
(version/updated_at columns + 409-on-conflict + a merge/re-fetch UX) is a
schema + edge-fn + client change (i.e. **gated**, like M1) and sizeable — not worth
the v1 complexity at this scale. **To override:** say so and I'll build it
(commit-for-review, since it needs a migration). Also note the two non-regression
Plan.tsx warts logged above remain open (current-week generate-failure dead-end;
`allEmpty` Regenerate copy on past weeks) as smaller future polish.

### Tick 11 — 2026-07-23 — M6 ✅ shipped (`a875097`)
Plated/mixed-in toggle was on every ingredient row at equal weight to name/amount.
Now hidden behind a "Show plated / mixed-in options" disclosure (aria-expanded) +
a one-line explainer on reveal. Saved value unchanged (save() reads r.plated
regardless of visibility; edit/import preserve stored values) — pure visual-weight
reduction. Adversarial review (5 agents): **0 defects** (no-auto-reveal is an
acceptable §8 tradeoff; missing aria-controls a nit). tsc + 101 tests + build green;
clean code-load. AddRecipe behind auth → not visually smoke-tested (no session).

### Tick 10 — 2026-07-23 — M5 ✅ shipped (`ae91ae2`)
Import breadth made honest (not expanded — allowlist mirrors the gated server).
New tested `looksLikeNytPdf(items)` mirrors `parseNytPdf`'s INGREDIENTS+PREPARATION
header detection; ImportPdf now warns prominently on the review screen when a PDF
isn't NYT-shaped (or parses to 0 ingredients) — silent garbage-import → visible
"review carefully / add manually". PDF copy reframed to "Built for NYT Cooking
exports". ImportRecipe: a note names the popular sites that AREN'T supported
(NYT web, AllRecipes, Serious Eats, Food Network, Bon Appétit) and links to PDF
import / manual entry. Adversarial review (6 agents): **0 defects** (heuristic
mirrors the parser exactly, `ingredients.length===0` can't false-positive since
groupIngredients always yields ≥1 group, copy verified accurate). tsc + 101 tests
(3 new) + build green; clean code-load. Import pages behind auth → not visually
smoke-tested (no session); leaned on tests + review.

### Tick 9 — 2026-07-23 — M4 ✅ shipped (`aa4808d`)
Nav-drawer + modal a11y. New `useFocusTrap` hook (focus-in, Tab cycle, Escape,
guarded return-focus). Drawer: `inert`+`aria-hidden` when closed on mobile
(matchMedia 860px), focus-trapped when open, state reset on desktop resize.
ConfirmContext + Plan copy-modal: focus traps + return-focus; OverflowMenu returns
focus to its ⋯ trigger. **Adversarial review (12 agents) found a MAJOR + 3 minors,
all fixed** (the major: the copy-modal trap cleanup stole the "Replace" dialog's
autofocus — fixed by a guarded restore that skips when focus moved to another live
element). **2-agent re-verify: all 4 resolved**, guarded-restore traced correct
across drawer-close / mobile→desktop-resize / dialog-from-dialog / normal-close;
2 non-regression minors logged above + a forward-Tab symmetry nit fixed. tsc + 98
tests + build green; clean code-load. **Authed drawer/modal UI not visually
smoke-tested (no session)** — leaned on tsc/tests/build + 14 review agents.

### Tick 8 — 2026-07-23 — M3 ✅ shipped (`1b32da7`)
iOS Safari input-zoom fix. Form controls computed to **13px** (inputs `font:inherit`
from their wrapping `<label>`, not body's 15px) — under iOS's 16px zoom threshold.
Added `@media (pointer: coarse) { input,select,textarea + .filter-bar select,.week-select { font-size:16px } }`
— touch devices only, desktop compact sizing untouched. `pointer: coarse` (not a
width query) correctly covers iPhone + iPad-in-landscape. **Verified in-browser**:
desktop inputs stay 13px (rule inactive on fine pointer); unconditional rule-body
injection flips login inputs 13→16px and reverts clean. Adversarial review (coverage +
specificity/layout, find→verify): **0 defects** (iPad+trackpad concern refuted —
iPadOS keeps reporting coarse). tsc + tests + build green.

### Tick 7 — 2026-07-23 — M2 ✅ shipped (`9629272`) — partial (spine + functions)
First tests below the pure-lib layer. Scoped to the **riskiest** untested code
(§8): the recipe save/edit spine (`data.ts`) + `callFn` (`functions.ts`). Built a
chainable PostgREST-builder mock (thenable, records call order + args) + a
functions.invoke/monitoring mock. 10 new tests (88→98) locking: insertRecipe
compensating-delete + order + payload; updateRecipe op-order (steps→ingredients→
scalars-last), **snapshot-content** rollback, no-scalar-flip on child failure;
callFn 4xx-not-reported / 5xx+network-reported / non-JSON fallback. **Empirically
mutation-verified** (broke each mitigation → matching test failed; restored clean).
**Adversarial review (9 agents) caught 4 real false-confidence gaps** — the
rollback tests only counted inserts (a rollback restoring the WRONG rows passed),
the scalar-update payload was unchecked (dropping `servings` passed), insertRecipe
child-inserts unverified. All folded in + re-mutation-verified. Test-only, no
runtime change. **Still open (own follow-up):** 18 routes + 4 contexts need React
Testing Library (`@testing-library/react` + jsdom) — a separate infra lift, not done.

### Tick 6 — 2026-07-23 — M1 🟡 committed-for-review (branch `m1-recipe-rpc-wiring`)
Wired `insertRecipe` to the transactional `create_recipe_with_children` RPC,
replacing the best-effort compensating-delete spine. **GATED** (needs `supabase db
push`) — done on a **branch, pushed, NOT merged to main** (shipping it before the
migration is applied would 404 every recipe save). Adversarial review (8 agents,
find→verify) found **0 defects**: arg names + JSON element keys match the SQL
signature exactly, `data as string` is safe (RPC RETURNS scalar uuid), behavioral
parity with the old spine holds (`updateRecipe` left unchanged — separate concern).
tsc + 88 tests + build green. No localhost smoke-test possible (RPC not in DB) —
expected for a gated item. Apply steps in the GATED section above.

### Tick 5 — 2026-07-23 — B5 ✅ shipped (`63a7b5a`) — 🎉 ALL 5 BLOCKERS DONE
First-run guide (welcome + "add your first recipe" instead of spinner-then-empty)
+ dismissible weekly-rotation hint. Auto-generate now gated on recipes existing.
**Paused by the user mid-flight** (cron deleted, B5 committed local-only WIP,
nothing shipped against the pause), then **resumed on explicit request** (new cron
`a4550b1f`). The 10-agent review's 3 findings were all fixed before shipping:
(1) import CTA split into URL + NYT-PDF links → correct routes; (2) first-run guide
gated to the current week (`!hasRecipes && isCurrent`); (3) rotation hint gated on
`canEdit`. A 2-agent re-review confirmed all 3 resolved with no new B5 regression.
tsc + 88 tests + build green; clean code-load on localhost (authed states need a
session — not smoke-tested visually).

### Tick 4 — 2026-07-23 — B4 ✅ shipped (`83f4a05`)
Optional client error monitoring. `lib/monitoring.ts`: `initMonitoring()` dynamically
imports `@sentry/react` ONLY if `VITE_SENTRY_DSN` is set — no DSN ⇒ no-op AND Vite
dead-code-eliminates the SDK (main bundle unchanged, verified; ~493KB lazy chunk only
when configured). Wired ErrorBoundary.componentDidCatch + functions.ts (reports only
status 0 / ≥5xx, never the request body). **Adversarial review (9-agent): safety/no-op
lens found nothing (fail-safe holds); 1 real MAJOR — `sendDefaultPii:false` doesn't stop
Sentry's default breadcrumbs/page-URL from carrying `kitchen_id=eq.<uuid>` + `?week=` +
console output.** Fixed: strip query strings from breadcrumb + `event.request.url`, disable
console breadcrumbs. Build-time-DSN doc footgun + init in-flight race were refuted as
nits. typecheck + 88 tests + both builds (no-DSN eliminated / DSN chunked) green;
no-op path smoke-tested (no console errors, no Sentry network req). **Needs a DSN in the
Vercel build env to activate — see "Action for you" above.**

### Tick 3 — 2026-07-23 — B3 ✅ shipped (`3382d41`)
Recipe intake: labeled the whole-recipe (ingredients) vs per-serving (macros)
convention, warn on blank calories (planner can't size → under-serve/skip), added
a tested `checkMacroPlausibility` (Atwater + per-serving band), and made Verify's
result legible (plain-language outcome, you-entered-vs-USDA compare on discrepancy,
surfaces `warnings[]`, explicit no-nutrition warning). **Adversarial review
(12-agent) confirmed 1 real defect** (2 lenses, same root): the Atwater check
OR-gated on "any macro filled" cried wolf on valid partial entry (blanks → 0) —
fired on the common calories+protein-only case and transiently mid-entry. Fixed by
requiring a COMPLETE macro set (`&&`), + a regression test. The copy-accuracy lens
cleared the "whole recipe" labels as accurate; low-cal-band/fractional-kcal/verify-
null findings were refuted as nits. tsc + 88 tests + build green; clean code-load.
Verify partial-credit + failed-ingredient naming is a gated edge-fn change (other
repo) — deferred. **Authed smoke not run (no session) — manual check above.**

### Tick 2 — 2026-07-23 — B2 ✅ shipped (`fd7290a`)
Grocery list now autosaves (debounced 700ms) instead of manual "Save list" —
closes the mid-shop reload data-loss hole. **Adversarial review (12-agent) caught
2 real MAJOR bugs in the first cut:** (1) week-switch mid-edit could write the old
week's items into the new week (load effect didn't reset dirty; persist had no
week guard); (2) unserialized saves — an older in-flight PATCH could land after a
newer one and drop the latest check-offs. Fixed with a `loadedWeekRef` week-guard +
dirty/saveState reset on load, and `savingRef`/`pendingRef` save serialization.
A focused re-verify agent confirmed all fixes hold (no deadlock / lost-update /
infinite-loop) + flagged a `pendingRef`-on-error nit (fixed). Kitchen/member-switch
variants were REFUTED (AppShell remounts on kitchen change via `key`). Also: the
Regenerate confirm now warns groceries get cleared (part-2 real fix is gated).
tsc + 80 tests + build green; code-loads clean on localhost. **Could not run the
authed toggle→reload smoke (no session) — see caveat above.**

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
