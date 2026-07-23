# Overnight autonomous run — 2026-07-22 → 08:00 PDT 2026-07-23

Self-paced loop working through the meal-planner-web backlog while you sleep.
**Stop time: 08:00 PDT 2026-07-23** (epoch 1784818800). Started 23:26 PDT.

This file is the durable ledger: it survives session/usage-limit resets and is
your morning review + one-command revert cheatsheet. Newest entries at the top
of the log.

## Operating policy (agreed before the run)
- **Scope, in priority order:** (1) recipe-save reliability, (2) grocery
  upgrades, (3) polish & smaller gaps. **NO AI parsing.** **NO UX-flow
  removal** — you're handling the "unintuitive flows" yourself.
- **Gated items** (need a DB `db push`, a secret/API key, or editing your real
  pilot data): **build + commit-for-review on a branch, never apply/mutate.**
  Leave a `NEEDS-YOU` note here. The loop keeps moving.
- **Deploy cadence:** each fully-autonomous web item ships to prod (push to
  `meal-planner-web@main` → auto-deploys to meals.aftline.com) **only after**:
  `tsc` clean → `npm test` green → `npm run build` → browser smoke-test on
  localhost passes. Each change is its own single commit → 1-command revert.
- **Never:** `supabase db push`, add secrets, delete/mutate your real pilot
  data, or any destructive/irreversible op.
- **Per-item process (ultracode):** understand (workflow) → implement →
  tsc/test/build → adversarial review (workflow) → browser smoke-test →
  commit + push → update this ledger.

## Backlog & status
Legend: ⬜ todo · 🔄 in progress · ✅ shipped to prod · 🟡 committed-for-review (needs you) · ⏭️ skipped

### 1. Recipe-save reliability
- ✅ 1a. **Insert/update spine hardened against partial failure.** `insertRecipe`
  compensating-deletes the recipe if a child insert fails (no orphan).
  `updateRecipe` now delete-then-insert with rollback for BOTH child sets
  (no dup rows), scalar fields (incl. servings) last. Shipped `e4848f4`.
  Adversarial review caught 2 real defects in the first attempt (insert-first
  left silent duplicate rows doubling grocery/macros; scalars-first left
  servings inconsistent) — both fixed before push. A true single-transaction
  fix needs an RPC (migration) — deferred as a commit-for-review enhancement.
- ✅ 1b. **Deleted-recipe-in-plan handled gracefully.** Honest delete-confirm
  message (no longer falsely promises removal from the plan); a slot pointing
  at a deleted recipe renders a non-link "removed from library" ghost + swap
  hint (primary + added dishes + their expand) instead of a 404 link/missing
  grams; compositions now refresh after every plan edit (fixes a latent
  "swapped-in recipe shows no grams until reload" bug too). Shipped `87065e3`.
  Chose read-side graceful handling over auto-removing from the plan (safer —
  no surprise plan/grocery mutation on delete). Review caught a missing
  gone-guard on the addition expand block; fixed before push.

### 2. Grocery upgrades
- ⬜ 2a. Add custom grocery items (not backed by a recipe ingredient).
- ⬜ 2b. "Check off / have it" flag instead of delete-to-remove.
- ⬜ 2c. `mergeGroceryLists` drops purely-manual lines across plan edits — carry
  stored keys absent from `rebuilt`. (Lives in the `edit-plan` edge fn →
  deploying it is via cached token; assess revertibility, may commit-for-review.)

### 3. Polish & smaller gaps
- ⬜ 3a. Manual ingredient search matches `name` only — also match
  `normalized` + `aliases` (surfaces catalog synonyms). Pure web.
- ⬜ 3b. Plated heuristic misses common mixed-ins (onion, celery, …) — expand
  the keyword list (affects new imports/manual defaults only). Pure web.
- ⬜ 3c. Misc UX cleanups found along the way (non-flow-removal).

## Log (newest first)
- **00:03 — 1b deleted-recipe-in-plan → SHIPPED `87065e3`** (prod). Honest
  delete message + ghost "removed from library" slot rendering + compositions
  refresh after edits. Verified: tsc/77/build green; adversarial review (1
  low finding: addition expand guard — fixed); clean cold-load render (no
  console errors, no false ghost tags on live recipes). Ghost path itself
  verified by review + code (not exercised in-browser to avoid deleting a
  real in-plan recipe).
- **23:42 — 1a recipe-save reliability → SHIPPED `e4848f4`** (prod). insertRecipe
  compensating-delete; updateRecipe delete-then-insert w/ rollback + scalars
  last. Verified: tsc/77 tests/build green; adversarial review (2 defects found
  + fixed); full create→edit→delete E2E on a throwaway (no dupes, net-zero
  data); clean cold-load console. The `useKitchen must be used within
  KitchenProvider` console errors seen mid-work were **HMR/Fast-Refresh only**
  (every stack had a `?t=` provider; a fresh tab cold-load = 0 errors) — NOT a
  regression, impossible in prod (no Fast Refresh).

## Revert cheatsheet
Each shipped item lists its commit + exact revert here as it lands.
- Web revert (general): `cd web && git revert <sha> && git push` (Vercel auto-redeploys ~1 min).
- Edge-fn revert: redeploy the prior version from git — noted per item if used.
- **1a** `e4848f4`: `cd web && git revert e4848f4 && git push` (reverts to the
  prior save spine `9969cbb`; no DB/schema change involved, fully safe to revert).
- **1b** `87065e3`: `cd web && git revert 87065e3 && git push` (pure UI/read-side
  + delete-message change; safe to revert independently of 1a).
