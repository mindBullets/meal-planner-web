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
- ⬜ 1a. Insert/update spine can orphan a `recipe` row on partial failure —
  add client-side compensating cleanup (delete the orphan if ingredient/step
  inserts fail). Pure web → autonomous. (True DB-transaction RPC would need a
  migration → that variant is commit-for-review only.)
- ⬜ 1b. Deleting a recipe used in a plan leaves a stale slot reference (only a
  warning today) — decide + implement graceful handling. Pure web.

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
_(nothing shipped yet — run just started)_

## Revert cheatsheet
Each shipped item lists its commit + exact revert here as it lands.
- Web revert: `cd web && git revert <sha> && git push` (Vercel auto-redeploys in ~1 min).
- Edge-fn revert: redeploy the prior version from git — noted per item if used.
