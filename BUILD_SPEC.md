<!-- Generated build reference: maps the reused Supabase backend + iOS features to the web app. Source of truth for the web build. -->

# BUILD SPEC — Web Reimplementation of the Family Meal Planner

Reimplement the existing SwiftUI iOS app as a web app against the **same Supabase backend, unchanged**. The backend (Postgres + RLS + PostgREST auto-API + Deno Edge Functions) is client-agnostic; the web app is "just another Supabase client." Only three things are genuinely iOS-specific and must be redone: **Sign in with Apple (native → web OAuth), session/preference storage (Keychain/UserDefaults → localStorage), and share affordances (iOS share sheet / EventKit → clipboard/URL/print).**

> **Status — 2026-07-21: BUILT.** The web app is feature-complete and deploy-ready in its own repo (`meal-planner-web`). This doc is now the **as-implemented** reference. §1 (backend contract) is unchanged and remains the source of truth. §3 lists the **actual** routes, §4 the build status, §5 how each open question resolved, §6 the as-built architecture. Web auth shipped as **email/password + Google OAuth** (Apple-on-web was deferred).

> **⭐ LIVE + ACTIVELY USED — see §7 for the 2026-07-22 session log and the two OPEN issues to pick up next.** Deployed at **https://meals.aftline.com** (Vercel `meal-planner-web`, Cloudflare DNS-only CNAME). Google button was later **removed** (email/password only — user didn't want a Google review). The pilot kitchen (`pilot@example.com` / `pilot-pass-12345`) is now the user's **real data** (members renamed Jumar + Kristi) — mutate carefully.

---

## 1. Reused backend contract (the fixed contract)

### 1.1 Client config (client-safe, ship as public env)

Source: `ios/Sources/Backend/SupabaseConfig.swift`, repo-root `.env` / `.env.example`.

```
NEXT_PUBLIC_SUPABASE_URL=https://sexsfjcstjoogaqvqlcq.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=sb_publishable_5hub8nujP0Hv1u-SBoWawg_fiPcS2Pz
# SUPABASE_PROJECT_REF=sexsfjcstjoogaqvqlcq
```

The publishable/anon key is client-safe (RLS is what protects data). The `sb_secret_…` service-role key and DB password are **not** in the repo — they live only in Edge Function secrets (plus `USDA_API_KEY` for `verify-recipe`). Never embed the service-role key in the web client. Use one shared `createBrowserClient(url, anonKey)` module singleton so auth + data share a session.

### 1.2 The one rule that governs everything: the tenant is the Kitchen

Every business table is scoped to a `kitchen`. RLS is enforced by one security-definer helper (`supabase/migrations/20260609142556_init.sql`):

```sql
public.user_kitchen_ids()  -- security definer stable, returns setof uuid
--   select m.kitchen_id from public.member m where m.user_id = auth.uid()
```

**A user belongs to a kitchen iff a `member` row exists with `user_id = auth.uid()` and that `kitchen_id`.** Almost every policy reads `<table>.kitchen_id in (select public.user_kitchen_ids())`. Managed members (children) have `user_id = NULL` and grant access to nobody. RLS is enabled on every table; RLS-on + no policy = deny-by-default; `anon` sees zero rows everywhere. There are **no triggers and no views**; the only DB function is `user_kitchen_ids()`. Reuse all of it unchanged.

**Access control is two layers:** PostgREST **column-scoped GRANTs** decide which columns a role may write at all; **RLS policies** decide which rows. Auto-expose-new-tables was OFF, so grants are explicit and often column-scoped — that is how server-owned fields (verification verdicts, generator bookkeeping, `is_owner`) are protected. **The web client must send only granted columns or writes 403.**

### 1.3 Enums

| Enum | Values |
|---|---|
| `member_role` | `adult`, `child` |
| `eating_mode` | `structured`, `flexible` |
| `preference_level` | `allergy`, `never`, `avoid`, `ok` |
| `phase_type` | `cut`, `maintain`, `bulk` |
| `accuracy_status` | `verified`, `discrepancy`, `computed` |
| `dish_kind` | `separable`, `premixed` |
| `ingredient_role` | `removable`, `structural` |
| `weight_source` | `healthkit`, `manual` |
| `meal_slot` | `breakfast`, `snack1`, `lunch`, `snack2`, `dinner` (snack1/snack2 distinct) |
| `activity_level` | `sedentary`, `light`, `moderate`, `active`, `very_active` |

Text-with-CHECK (not enums): `member.unit_pref` (`metric`|`imperial`), `member.protein_anchor_mode` (`anchor`|`manual`), `weekly_plan.status` (`generating`|`draft`|`approved`), `recipe_ingredient.unit` (`g`|`ml`), `invite.code` (`^[A-Z0-9]{4,32}$`).

### 1.4 Tables (columns a client touches + RLS/grants in plain English)

**`kitchen`** — the tenant. `id`, `name`, `cooldown_multiplier numeric default 1.0 (>0)`, `created_at`. RLS: SELECT + UPDATE on kitchens you belong to. **No INSERT/DELETE via API** — creating a kitchen is the `create-kitchen` Edge Function only.

**`member`** — a person. Columns: `id`, `kitchen_id`, `user_id` (**NULL for managed members**; FK `auth.users` ON DELETE SET NULL), `name`, `role`, `plan_mode` (decoupled from role), `is_owner default false`, `maintenance_kcal`, `protein_ratio`, `carb_ratio`, `fat_ratio`, `protein_anchor_mode`, `phase`, `aggressiveness (1–3)`, `bodyweight_g`, `unit_pref default 'metric'`, `eater_factor numeric default 1.0 (>0)`, `activity_level`, `created_at`.
- CHECKs: `structured_has_calorie_basis` (structured ⇒ `maintenance_kcal` not null); `child_has_no_phase`; `unique(kitchen_id, user_id)`; partial unique `member_one_owned_kitchen` on `(user_id) WHERE is_owner AND user_id IS NOT NULL` (**one owned kitchen per user**).
- RLS (authenticated, same-kitchen): SELECT / INSERT / UPDATE all same-kitchen; **DELETE same-kitchen AND `not is_owner`** (owner rows undeletable via API).
- **Column-scoped UPDATE grant (hardened, migration 0015):** may write only `name, role, plan_mode, eater_factor, maintenance_kcal, protein_ratio, carb_ratio, fat_ratio, protein_anchor_mode, phase, aggressiveness, bodyweight_g, activity_level, unit_pref`. **Cannot UPDATE `is_owner`, `user_id`, `kitchen_id`.** SELECT/INSERT/DELETE table-wide.

**`recipe`** — `id`, `kitchen_id`, `title`, `servings (>0)`, `kind`, `stated_macros jsonb` (client-writable), `computed_macros jsonb` (**server-only**), `accuracy_status default 'computed'` (**server-only**), `last_used_at` (**server-only**), `use_count default 0` (**server-only**), `source_url`, `eligible_slots meal_slot[] default '{}'` (GIN-indexed), `is_favorite default false`, `created_at`. RLS: full CRUD same-kitchen. **Column grants:** INSERT/UPDATE only `title, servings, kind, stated_macros, source_url, eligible_slots, is_favorite`; SELECT/DELETE table-wide. The four server-only columns take defaults on client insert.

**`recipe_ingredient`** — `id`, `recipe_id (cascade)`, `name` (free-text display), `qty_canonical numeric (>0)`, `unit (g|ml)` — **canonical is always grams/ml**, `role default 'structural'`, `ingredient_id uuid FK ingredient ON DELETE RESTRICT` (nullable catalog link), `display_amount` + `display_unit` (display-only originals like tsp/cup/lb), `plated boolean not null default true` (migration `20260722000000`; **true = portioned onto each plate, false = mixed into one shared batch** — drives the plan slot's per-person gram breakdown; user-editable per row in the recipe form; heuristic-seeded on import via `lib/plated.ts`). RLS `FOR ALL` via parent recipe's kitchen. Grants: full CRUD table-wide (so `plated` needs no new grant).

**`recipe_step`** — `id`, `recipe_id (cascade)`, `step_order int (>0)`, `text`, `timer_seconds` (nullable, unused), `unique(recipe_id, step_order)`. RLS via parent recipe. Full CRUD.

**`ingredient_preference`** — `id`, `member_id (cascade)`, `ingredient` (free-text), `level`, `ingredient_id` (nullable catalog link), `unique(member_id, ingredient)`. RLS via member's kitchen. Full CRUD. **Kitchen-scoped, not self-scoped** — any member may edit any member's prefs.

**`rating`** — `id`, `member_id`, `recipe_id`, `taste (1–5)`, `nutrition_fit (1–5)`, `never_again default false`, `created_at`, `unique(member_id, recipe_id)` (upsert target). RLS via member's kitchen.

**`weight_entry`** — `id`, `member_id`, `entry_date`, `value_g int (>0)`, `source default 'manual'`, `unique(member_id, entry_date, source)`. RLS via member's kitchen. (No HealthKit on web — manual entry only.)

**`invite`** — `id`, `kitchen_id`, `code text UNIQUE (^[A-Z0-9]{4,32}$)`, `role`, `expires_at (<= created_at + 31 days)`, `created_at`. RLS (same-kitchen): SELECT / INSERT / DELETE; **no UPDATE**. Redeeming is the `redeem-invite` Edge Function, not an RLS action.

**`weekly_plan`** — **one row per (kitchen, week)**. `id`, `kitchen_id`, `week_of date` (the Friday), `valid_until date (>= week_of)`, `status default 'draft'` (CHECK `generating|draft|approved`; **`generating` is dead — no code writes it; effective set is `draft|approved`**), `slots jsonb NOT NULL`, `grocery_list jsonb`, `est_cost_cents`, `actual_cost_cents`, `generated_at` (**server-only**), `warnings jsonb default '[]'` (**server-only**), `created_at`, `unique(kitchen_id, week_of)`. RLS: full CRUD same-kitchen. **Column grants:** INSERT `kitchen_id, week_of, valid_until, status, slots, grocery_list, est_cost_cents, actual_cost_cents`; UPDATE `valid_until, status, slots, grocery_list, est_cost_cents, actual_cost_cents`. **Cannot write `generated_at`/`warnings`** → generation/edit go through service-role functions; **approve + grocery tweaks go direct over PostgREST.**

**`ingredient`** — canonical catalog, **dual-scoped**. `id`, `kitchen_id` (**NULL = global seed visible to all; set = that kitchen's private row**), `name`, `normalized`, `category` (nullable), `aliases text[] default '{}'`, `created_at`. Unique: `(normalized) WHERE kitchen_id IS NULL`; `(kitchen_id, normalized) WHERE kitchen_id IS NOT NULL`. RLS: SELECT `kitchen_id IS NULL OR in user_kitchen_ids()`; INSERT requires **non-null** `kitchen_id` you belong to (cannot insert globals); UPDATE/DELETE own-kitchen rows only. Column grants: INSERT `kitchen_id, name, normalized, category, aliases`; UPDATE `name, normalized, category, aliases` (not `kitchen_id` — no reparenting). ~180-row global seed. Default-variant semantics: the default variant carries the **bare term** in `normalized` (name `Dried thyme`, normalized `thyme`); non-default siblings use `normalized = lower(trim(name))`; regional synonyms live in `aliases` on the target row so they never spawn a second grocery line.

**`usda_cache`** — **server-only**, RLS enabled with zero policies. The web client ignores this table entirely.

### 1.5 JSONB payload shapes (contract for jsonb columns)

From `supabase/functions/_shared/snapshot.ts` and `engine.ts`.

```ts
Macros = { kcal: number; proteinG: number; carbG: number; fatG: number }
```

`weekly_plan.slots` is stored as an **object** `{ slots: SlotAssignment[], reconciliation: MemberReconciliation[] }` — NOT a bare array. Both read and edit paths unwrap `.slots.slots`.

```ts
SlotAssignment = {
  slot: "breakfast"|"snack1"|"lunch"|"snack2"|"dinner";
  recipeId: string | null;            // null = empty slot (first-class, swappable placeholder)
  recipeTitle: string | null;
  kind: "separable"|"premixed"|null;
  accuracyStatus: "verified"|"discrepancy"|"computed"|null;
  portions: { memberId: string; servings: number; achieved: Macros }[]; // servings = fractional scale
  appliedOmissions: string[];         // removable ingredients auto-dropped
  flags: string[];
  ingredientWarnings: { kind:"allergy"; ingredient:string; ingredientId:string|null;
                        role:"removable"|"structural"; members:string[];
                        resolution:"omitted"|"keep" }[];
}
```

`weekly_plan.grocery_list` is a **bare JSON array** of:

```ts
GroceryLineItem = {
  ingredient: string; ingredientId: string | null; // consolidation key; null = by name
  qtyCanonical: number; unit: "g"|"ml"; fromRecipes: string[]; // recipe ids
}
```

`weekly_plan.warnings` = `string[]` (server-written).

### 1.6 Edge functions — HTTP contract

`POST https://sexsfjcstjoogaqvqlcq.supabase.co/functions/v1/<name>`. Only POST + OPTIONS handled (else `405`; OPTIONS → `200 "ok"` + CORS `*`). Headers: `Content-Type: application/json`, `apikey: <anon>`, `Authorization: Bearer <token>`. Bad JSON → `400 {"error":"bad_request","messages":[…]}`. Validation failures → `400 bad_request` with `messages: string[]`. `config.toml` sets `verify_jwt=true` for all **except `engine`** (`false`); functions needing a real user additionally call `auth.getUser()` or query `member` in-handler (the gateway accepts the anon key as anon-role even under `verify_jwt=true`).

| Function | `verify_jwt` | Extra gate |
|---|---|---|
| `engine` | false | none (anon key OK) |
| `generate-plan` | true | member-of-kitchen check |
| `edit-plan` | true | member-of-kitchen check |
| `import-recipe` | true | `auth.getUser()` (rejects anon) |
| `verify-recipe` | true | recipe read under caller RLS |
| `create-kitchen` | true | `auth.getUser()` |
| `redeem-invite` | true | `auth.getUser()` |

**`engine`** — stateless calc, no DB/secrets. **Manual protein (2026-07-21):** `member.protein_anchor_mode='manual'` + `protein_ratio` = protein's SHARE of target energy (no grams column); `generate-plan/load.ts resolveTarget` resolves grams back out, so the web macro-first editor's typed grams round-trip exactly (mirror math in web `lib/macroMath.ts`: T=4P+4C+9F, maintenance=round(T/phaseFactor), carb/fat ratios = energy shares of remainder). `{op, input}`. Ops: `computeMacros` (input `{maintenanceKcal, phase, aggressiveness, protein: {mode:"anchor",bodyweightG}|{mode:"manual",proteinG}, carbFatRatio:{carb,fat}}` (must sum to 1) → `{targets, warnings}`); `verifyMacros` (`{stated:Macros|null, ingredients:[{qtyCanonicalG,per100g}]|computed:Macros, tolerance?}` → `{status, computed, stated, comparison}`); `suggestMaintenance` (`{bodyweightG, activity}` → `{maintenanceKcal}`). Unknown op → `400`.

**`generate-plan`** — `{kitchenId (uuid, req), weekOf? (YYYY-MM-DD, default coming Friday UTC), validUntil? (default weekOf+7)}` → `200 {op, weekOf, validUntil, result: {status:"draft", planId, firstDraft} | {status:"skipped", reason:"approved", planId}, warnings, plan: GeneratedPlan}`. `GeneratedPlan = {weekOf, validUntil, slots, reconciliation, groceryList, warnings, usedRecipeIds}`. Errors: `401` (missing Authorization), `403 forbidden` (not a member), `500 auth_check_failed`, `500 generation_failed`, `400 bad_request`.

**`edit-plan`** — `{kitchenId (req), weekOf (req, no default), edit: {op:"swapRecipe", slot, recipeId} | {op:"addBackIngredient", slot, ingredient (1–200 chars)} | {op:"addRecipe", slot, recipeId, memberIds? (uuid[], default all structured), servings? ((0,10], default 1)} | {op:"removeRecipe", slot, entryIndex (1-based; 0=primary → 400)}}`. **Multi-dish slots (2026-07-21):** a slot's stored `slots` entries = primary first + user-added dishes; swap/addBack target the primary; grocery + reconciliation count every entry; regenerate replaces all of it. Added dishes use fixed portions (`servings` × per-serving macros for the chosen members) — deliberately NOT gap-solved. → `200 {op, weekOf, validUntil, result:{status:"draft", planId}, warnings, plan: GeneratedPlan}`. Errors: `401`, `403`, `404 not_found` (no plan for week), `400 bad_request` (invalid input **or** a `PlanEditError` from the pure core, e.g. recipe not eligible for slot), `500 edit_failed`, `500 auth_check_failed`.

**`import-recipe`** — signed-in-member-only. `{url}` → validate host against `ALLOWLIST` (`ambitiouskitchen.com, kingarthurbaking.com, sallysbakingaddiction.com, recipetineats.com, cookieandkate.com, pinchofyum.com, skinnytaste.com, minimalistbaker.com, thewoksoflife.com, budgetbytes.com, downshiftology.com`; `www.` stripped) → SSRF-hardened fetch → extract schema.org Recipe JSON-LD → return a **draft (never persisted)** with per-ingredient auto-match. Success `200 {op, draft:{title, servings, kind:"separable", eligibleSlots:[], macros|null, unitSystem, sourceUrl, ingredients:[{text, name, displayAmount, displayUnit, qtyCanonicalG, unit, ingredientId, ingredientName, confidence, suggestions:[{id,name,score}]}], steps:[]}, warnings}`. Errors: `401` (`missing Authorization` / `sign in to import recipes`), `400 bad_request` / `url_not_supported`, `502 fetch_failed` / `redirect_blocked` / `too_many_redirects`, `422 page_too_large` (4 MB) / `no_recipe_found`. Limits: 10 s/hop, ≤4 redirects, 4 MB.

**`verify-recipe`** — `{recipeId (uuid), tolerance? (default 0.05)}`. Requires `USDA_API_KEY`. Reads recipe under caller RLS → resolves ingredients via USDA (cache-first) → sums → stamps server-only `computed_macros` + `accuracy_status`. `200 {op, recipeId, servings, verification:{outcome:"verified"|"discrepancy"|"computed"|"incomplete"|"no_ingredients", stamped:boolean, computed|null, stated|null, comparison|null}, ingredients, stats, warnings}`. Errors: `401`, `500 not_configured`, `404 not_found`, `500 auth_check_failed`/`verification_failed`, `400 bad_request`.

**`create-kitchen`** — onboarding bootstrap (service-role). `{kitchenName (1–80), ownerName (1–60), bodyweightG (>0), activity, maintenanceKcal (>0)}` → idempotent: new `{op, created:true, kitchenId, memberId}` or existing `{op, created:false, kitchenId, memberId}`. Creates `kitchen` + owner `member` (`role:'adult', plan_mode:'structured', is_owner:true, protein_anchor_mode:'anchor', phase:'maintain', user_id:caller`). Handles `23505` on `member_one_owned_kitchen` (compensating-delete orphan kitchen). Errors: `401` (`missing Authorization` / `invalid or expired session`), `500 auth_error`/`create_failed`, `400 bad_request`.

**`redeem-invite`** — join by code (service-role), supports **claim-login (case F)**. `{code (normalized: strip separators, uppercase, ^[A-Z0-9-]{4,32}$), name (1–80), claimMemberId? (uuid), createNew? (bool)}` (both `claimMemberId`+`createNew` → `400`). Shapes: fresh join `{op, joined:true, kitchenId, memberId}`; claim `{op, joined:true, claimed:true, …}`; idempotent `{op, joined:false, …}`; claim offer (no write) `{op, needsClaim:true, candidates:[{memberId, name, role}]}`. Errors: `401`, `404 invalid_code`, `410 expired_code`, `409 claim_unavailable` (with `candidates?`), `500 auth_error`/`redeem_failed`, `400 bad_request`.

---

## 2. Feature specs

### 2.1 Auth & membership

**Sign in (Apple only in prod).** No separate sign-up; Apple's ID-token exchange creates the Supabase user on first use. iOS: `SignInWithAppleButton` + hashed nonce + `signInWithIdToken(.apple)`. **Web:** `supabase.auth.signInWithOAuth({provider:'apple'})` (redirect) with an `/auth/callback` route, **or** Sign in with Apple JS (needs a separate Services ID + return URL + domain verification in Apple Developer). Recommendation: add email magic-link / password (and/or Google) for web, since Apple-only is clunky outside Safari (the DEBUG email/password path already proves the Supabase side works). Session persists to `localStorage` via supabase-js; restore with `getSession()` + `onAuthStateChange`.

**Auth state machine → routing** (`AuthManager.start()` → `resolveState`): query `member` (`select id, kitchen_id where user_id = auth.uid() order by created_at`). States: `.loading` (splash) → `.signedOut` (SignInView) | `.signedInNoKitchen` (Onboarding) | `.signedIn(kitchenId, memberId)` (main shell). Preferred kitchen = persisted `preferredKitchenId` (localStorage) else earliest-joined. **Clear `preferredKitchenId` on sign-out.**

**Onboarding — create kitchen** (brand-new user is a member of no kitchen; RLS can't insert the first kitchen — deliberate bootstrap). Form: kitchen name (+ dice shuffle), owner name, bodyweight + unit, activity level, daily calories (live-suggested via `engine` op `suggestMaintenance`, debounced ~350 ms). Submit → `create-kitchen`. Creates only the owner; household members are added later in Settings.

**Managed members** (`user_id = NULL`, `plan_mode:'flexible'`, `eater_factor` 0.25–1.0 sizes grocery share). Create via **direct PostgREST insert** into `member` (caller is already a kitchen member — no function). Edit/rename/re-portion/remove via column-scoped UPDATE / DELETE. Guard remove in UI (`!isOwner && id != currentMemberId`) mirroring the DB delete policy. **Omit `eater_factor` (don't send null)** when unset. Adult managed members can be upgraded to a structured macro target.

**Invites — mint/share/redeem.** Mint via **direct PostgREST insert** into `invite`; code generated **client-side**, 8 chars from unambiguous alphabet `ABCDEFGHJKMNPQRSTUVWXYZ23456789`, `expires_at = now + 7 days`, retry ≤3× on `23505`. Codes multi-use until expiry; revoke = DELETE. **Web share:** `navigator.clipboard.writeText` (secure-context + user gesture) + copy button, and/or `navigator.share` (feature-detect). **Opportunity:** design a real join URL (e.g. `/onboarding?mode=join&code=ABCD-2345`); redeem input already strips separators + uppercases. There is **no existing invite deep link** to preserve. Redeem → `redeem-invite`.

**Claim-login (case F).** If the joiner already exists as an unclaimed managed member, the first redeem (no `claimMemberId`/`createNew`) returns `needsClaim:true` + ranked candidates (name-folded match floats to top; owners excluded defensively). Render as a modal: "I'm <name>" per candidate + "I'm new — add me." Claim → `redeemInvite({claimMemberId})` (server UPDATE re-asserts every precondition so a race can't clobber `user_id`); new → `redeemInvite({createNew:true})`.

**Kitchen switcher** (multi-kitchen users, `member_one_owned_kitchen` caps at one *owned*, unlimited joined). Shown only when memberships > 1. Source: `from('member').select('id, kitchen_id, kitchen(name)')`. Switch updates active `{kitchenId, memberId}` + persists preference; **remount the whole kitchen-scoped subtree** (React `key={kitchenId}`) so per-kitchen state doesn't leak (mirrors iOS `MainTabView.id(kitchenId)`).
> **Gap to fill on web:** `redeemInvite` is called only from onboarding on iOS — there is no in-app "join another kitchen with a code" entry once you have a kitchen. The backend fully supports a second membership; add a "Join a kitchen" action in web Settings.

### 2.2 Recipes

**The save/insert spine** — both manual add and import-review call one function: **three sequential PostgREST inserts, no transaction**: (1) `recipe` (`kitchen_id, title, servings, kind, eligible_slots, stated_macros, source_url`) `.select("id").single()`; (2) bulk `recipe_ingredient` (`recipe_id, ingredient_id, name, qty_canonical, unit, role, display_amount, display_unit`) if non-empty; (3) bulk `recipe_step` (`recipe_id, step_order = index+1, text`) if non-empty. Server-only columns omitted → take defaults. **Web inherits the partial-failure orphan risk; a real fix is an RPC/Edge Function wrapping all three in one transaction.**

**Manual form fields → columns.** Title (req), servings (default 4, `>0`), type (`separable`|`premixed`), **meal slots (req ≥1)** → `eligible_slots` (rawValues match the enum exactly), units toggle (display-only, not persisted), ingredients (req ≥1 valid), steps (optional, empties filtered), macros (calories gates the whole `stated_macros` object; keys **must** be `kcal/proteinG/carbG/fatG`, saved null if kcal ≤ 0). A row is valid only if `ingredientId != nil AND name non-empty AND amount > 0` — invalid rows silently dropped, so **`ingredient_id` is effectively mandatory from the client** though nullable in DB. On save each row: `Units.toCanonical(amount, unit)` → `qty_canonical` + `unit (g|ml)`; original → `display_amount`/`display_unit`; `role` always `"structural"`.

**Ingredient catalog matching — two distinct mechanisms:**

(a) **Manual form → substring search, no scoring.** `.from('ingredient').select('id,name,normalized,kitchen_id').ilike('name','%q%').order('name').limit(25)`, 250 ms debounce. **Quirk to preserve:** the `ilike` matches on `name` only — NOT `normalized`, NOT `aliases`. "Add '<q>' as a new ingredient" shows only when no result's `normalized == query.lowercased()` → insert `{kitchen_id, name, normalized: lower(trim)}`, catching `23505`.

(b) **URL import → server-side fuzzy scoring** (`match.ts`, runs only inside `import-recipe`). **Port verbatim if reimplementing.** Constants `AUTO_APPLY = 0.85`, `SUGGEST = 0.55`. `norm()` = NFD diacritic-fold → lowercase → strip non-alnum → collapse spaces; light `singular()` on both sides; `scoreName` = **max** over the row's `name`, `normalized`, and every `alias`:

| Condition | Score |
|---|---|
| exact normalized/name/alias (singular-agnostic) | **1.00** |
| identical token set | 0.97 |
| catalog ⊆ query, extras all pure-prep (`PREP_WORDS`) | 0.90 |
| catalog ⊆ query, a distinctive extra ("chicken" ⊂ "chicken broth") | 0.72 |
| query ⊆ catalog (mirror) | 0.88 / 0.70 |
| partial overlap (Jaccard) | 0.50–0.84 (**never auto-applies**) |

Tie-break: score ↓ → more query-token overlap (more specific) → shorter name. Policy: **≥0.85 auto-apply** (`ingredientId`+`ingredientName`, `wasAutoMatched=true`); **0.55–0.85 suggest** (top-3 "did you mean" chips); **<0.55 unmatched** (orange hint). `PREP_WORDS` (cheese, chopped, minced, large, lean, …) deliberately excludes shopping-relevant modifiers so "dried thyme" ≠ "fresh thyme" never collapse.

**URL import flow.** Step 1 paste URL, live host feedback against the 11-site allowlist (currently hardcoded in both Swift and `parse.ts` — **source it from one place on web**; the server returns `url_not_supported` with `host`/`supported` anyway). Step 2 `functions.invoke('import-recipe', {url})`. Step 3 server: auth gate → dedupe/allowlist → SSRF-hardened fetch (re-validates every redirect hop) → extract JSON-LD Recipe (handles `@graph`/arrays/nesting) → `parseRecipeDraft` (pure): `kind` always `"separable"`, `eligibleSlots` always `[]`, nutrition mapped per-serving (null unless a calorie figure exists), amounts best-effort (`qtyCanonicalG`, 0 if unreadable), two always-on warnings ("Tag at least one meal slot", "Amounts are estimated…") → auto-match each line against the caller's visible catalog (best-effort; a read failure returns all lines unmatched). Step 4 **same Add-Recipe form in "Review Import" mode**: prefills title/servings/kind/sourceURL/macros/unit-system, opens auto-matched rows resolved (green), suggestions as one-tap chips, unmatched rows orange. Human must tag slots (never picked by planner otherwise), match unmatched ingredients, adjust amounts, then save via the same 3-insert spine.

**Canonical-vs-display invariant.** `qty_canonical` + `unit (g|ml only)` are the single source of truth for grocery + macro math; `display_amount`/`display_unit` are display-only. `recipe_ingredient.name` stores the **catalog canonical name**; identity for grocery/allergy comes from `ingredient_id`. Port the `Units` table (`UnitConversion.swift`): weight→g (`g,kg,oz,lb`), volume→ml (`ml,l,tsp,tbsp,cup,floz`), count→nominal-g (`piece,clove,sprig,slice,stick,can`, never display-converted).

**Detail / cook screen** — header + accuracy badge, metric/imperial toggle, ingredients, ordered steps (read-only).

### 2.3 Plan generation + editing

**Trigger model ("read-not-generate on visit").** Visiting the Plan tab **reads**; it **generates only on first-visit-of-an-ungenerated-week or explicit Regenerate**. Flow: `load()` early-returns if already loaded (tab re-appearance = zero network) → else `readThisWeek()` = direct `select` on `weekly_plan` by `kitchen_id` + `week_of = comingFridayUTC()` → row → loaded; nil → `generate()` (invokes `generate-plan`). Pull-to-refresh = `load(force:true)` = re-read, **not** regenerate. Regenerate button → confirm → `generate()`.

> ⚠️ **Week-key duplication hazard.** The coming-Friday-UTC key is computed independently in `Backend.comingFridayUTC()` and `generate-plan/index.ts comingFriday()`. The read queries by the client's Friday; the function defaults to its own. **Reimplement `(5 - getUTCDay() + 7) % 7` (or "today if Friday") identically in JS and centralize it** — a 1-day skew silently produces "no plan → regenerate" loops. `generate-plan` accepts an explicit `weekOf` override.

**Generation algorithm** (pure `generateWeeklyPlan()` in `_shared/generator.ts` — **deterministic; call the same TS core server-side rather than reimplement**). Pipeline:
1. **Partition members** — `structured` (has resolved `dailyTarget`) vs `flexible` (affect only grocery qty via `eater_factor`).
2. **Slot targets** — `SLOT_SHARES`: breakfast .20, snack1 .15, lunch .30, snack2 .05, dinner .30 (re-normalized when snack2 disabled; `snack2Enabled` hard-coded true).
3. **Eligibility** — recipe eligible for a slot iff `eligible_slots` contains the slot AND not blocked. **Blocked** = anyone `never_again`'d it OR a **structural** ingredient marked `never`. **Allergies no longer hard-exclude** — they become slot warnings; a structural allergen is a strong scoring penalty (`W_ALLERGY=5.0`).
4. **Scoring** — weighted sum: `macroFitScore` (protein double-weighted, W_MACRO 1.0) + `tasteScore` (W_TASTE 0.6) + favorite bonus (W_FAV 0.25) − structural-avoid penalty (W_AVOID 0.4) − structural-allergen (W_ALLERGY 5.0) − cooldown (W_COOLDOWN 1.5).
5. **Cooldown/variety** — per-slot `BASE_COOLDOWN_DAYS` (breakfast 10, snack 7, lunch 21, dinner 35) × `kitchen.cooldown_multiplier` × (favorite ? 0.5 : 1); penalty eases linearly to 0 at window edge. **Two-tier select:** prefer off-cooldown pool; only if empty relax to full eligible pool + warn. Tiebreak: score ↓, `last_used_at` ↑ (null first), `use_count` ↑, `id` ↑.
6. **Portioning** — mains scale per structured member to slot target, **anchored on protein** (kcal fallback for protein-free), clamped `[0.25, 3.0]`. `premixed` = exactly 1 serving each (gaps → snacks).
7. **Snack gap-fill** — snacks selected for macro-profile fit vs each member's remaining daily energy gap, then **scaled by kcal**. Members within `SNACK_MEMBER_MIN_KCAL` (25) get no snack; aggregate gap below `SNACK1_MIN_GAP_KCAL` (50) / `SNACK2_MIN_GAP_KCAL` (120) leaves slot empty. snack1 first.
8. **Grocery list** — per-serving qty × (Σ structured portions + Σ flexible `eater_factor`) × 7 days, consolidated by catalog `ingredient_id` first (normalized-name fallback), unit always in key; `appliedOmissions` dropped.
9. **Reconciliation** — per structured member, `residual = dailyTarget − achievedTotal`, flagged `withinTolerance` at ±10% (`RECONCILE_TOLERANCE`).

**Persistence** (`persistPlan`): **never clobbers an `approved` plan** (returns `skipped`); upserts on `(kitchen_id, week_of)`; stamps `recipe.last_used_at = week_of` (idempotent); bumps `use_count` **only on first draft** (never on regenerate). Uses `callerClient` (JWT, for the membership authz check only) + `serviceClient` (service role, load + persist).

**Editing (all through `edit-plan` → pure `applyEdit()`).** **Deliberately LOCAL:** only the edited slot re-portions; other slots keep stored portions (a main swap does NOT re-fill snacks sized to the old gap — reconciliation surfaces the drift; the web UI must show it and must not "helpfully" re-fill). Any successful edit **reverts approved → draft**.
- **`swapRecipe`** (filled OR empty slots): validates recipe belongs to kitchen (`PlanEditError`→400); warns if not tagged for slot but uses it; re-portions only that slot (main via `portionMain`; snack via gap vs all other slots' achieved, kcal-anchored); rebuilds reconciliation + grocery; writes `slots`, `grocery_list`, `warnings`, `status='draft'`, and stamps swapped-in recipe's `last_used_at = weekOf` (use_count untouched). UI: swap button → `SwapRecipeSheet` listing recipes grouped "Fits {slot}" vs "Other", searchable, + import-URL + add-custom paths (both return a new recipe id). Titles "Add {slot}" (empty) / "Swap {slot}" (filled).
- **`addBackIngredient`** (filled slots only): removes an ingredient from `appliedOmissions`, flips its warning `resolution` omitted→keep. **Grocery-only — macros/portions unchanged.**

**Approve** = **direct PostgREST** `update weekly_plan set status='approved'` (column-scoped grant), no function; optimistic local flip.

### 2.4 Grocery

**Derivation** — `buildGroceryList(slots, recipesById, flexible)` (port verbatim). Per non-empty slot: `structuredServings` = Σ `portions[].servings`; `flexServings` = Σ flexible members' `eaterFactor` (added to **every** slot incl. snacks); `totalServingsWeek = (structuredServings + flexServings) * 7` (skip ≤0). Build omission set from `slot.appliedOmissions.map(normalize)`. Per ingredient: skip if omitted; `qty = ing.qtyCanonicalG * totalServingsWeek`; consolidate into a Map keyed by:

```
groceryKey(ing) = ing.ingredientId ? `id:${ing.ingredientId}|${ing.unit}`
                                    : `name:${normalize(ing.name)}|${ing.unit}`
```

Catalog-id first, `normalize(name)` (`.trim().toLowerCase()`) fallback; `id:`/`name:` prefixes prevent collision; **unit always in the key — `g` and `ml` never sum** (canonical is only ever g/ml; counts were converted to nominal grams upstream at import). Finalize: `Math.round` each `qtyCanonical`, sort alphabetically by `ingredient`. There is no unit aggregation beyond g-vs-ml (same ingredient in g in one recipe and ml in another → two lines).

**Per-item state.** The whole list is one jsonb **array** on `weekly_plan.grocery_list` (bare array — unlike `slots`). **No separate per-item table, no checked/added flag, no "add custom item" affordance.** Edit quantity → mutate `qtyCanonical`+`unit` (`Units.toCanonical`) → persist. Remove ("Have it") → delete the line → persist. "I already have it" is modeled as deletion, not a flag. `persist()` PATCHes the **entire array** back (`weekly_plan.grocery_list`, filtered by `kitchen_id`+`week_of`) — whole-list overwrite, direct PostgREST (column-scoped grant), **not** through `edit-plan`. Read path decodes the stored array directly; the client does **not** re-run `buildGroceryList`. Display via unit-system conversion from `member.unit_pref` (default metric), client-side, within measurement type. **If web adds custom items or a checked flag, the merge below must be extended — today it silently drops anything not backed by a recipe ingredient.**

**Diff-and-merge (preserve manual tweaks across plan edits).** Runs **only in `applyEdit`** (swap/add-back), never in generation. `mergeGroceryLists(stored, baseline, rebuilt)` — **port verbatim:**
- `stored` = persisted `grocery_list` (user's hand-tuned). If missing / not an array → `null` → **full rebuild, no merge** (legacy back-compat — preserve this fallback).
- `baseline` = `buildGroceryList` over **pre-edit** slots under the **current** snapshot.
- `rebuilt` = `buildGroceryList` over **post-edit** slots under the **same** snapshot. Both go through `groceryView(...)` which filters each slot's portions to currently-structured members first (so members who became flexible aren't double-counted).

Merge key `groceryLineKey(line)` = same format as `groceryKey` (`id:…|unit` or `name:normalize(ingredient)|unit`). Algorithm:
1. `storedByKey` from `stored`, **skipping malformed lines** (qtyCanonical not a number, unit not a string, or ingredient not a string AND ingredientId falsy).
2. `baselineByKey` from `baseline`.
3. `merged = []`; **iterate `rebuilt` only**. Per line, key `k`:
   - `base = baselineByKey.get(k)`. **Absent** → brand-new need from the edit → `merged.push(line)` (full qty).
   - Else `delta = line.qtyCanonical - base.qtyCanonical`. `user = storedByKey.get(k)`.
     - **user absent** (removed/never had) → only newly-added need resurfaces: `if (delta > 0) merged.push({...line, qtyCanonical: delta})`; `delta ≤ 0` → stays gone.
     - **user present** → `qty = Math.round(user.qtyCanonical + delta)`; `if (qty > 0) merged.push({...line, qtyCanonical: qty})`; ≤0 dropped.
4. Return `merged` (rebuilt already sorted; no re-sort).

Consequences: untouched lines keep the user's edited qty; untouched removals stay removed; **any stored line whose key isn't in `rebuilt` is dropped** (why purely-manual items can't survive today). The merge never re-reconciles pre-existing drift — only lands this edit's delta. Persist: same `weekly_plan` row, `grocery_list = merged`, `warnings` recomputed fresh, `status='draft'`.

---

## 3. Web IA — actual routes (as built)

Plain client-side routes (react-router-dom v7), not modals. Guards: `RequireAuth` (session → else `/login`) and `RequireKitchen` (session + ≥1 membership → else `/login` or `/onboarding`), rendered as layout routes with `<Outlet/>`. `kitchenId`/`memberId` come from the resolved session (`KitchenContext`), **not** the URL. The in-app content subtree is keyed on `activeKitchenId`, so switching kitchens remounts it.

```
/login                                Login (email/password + Continue with Google)
/onboarding                           Onboarding (create-kitchen)          [auth, no kitchen]

/  → redirect → /plan
/plan                                 Weekly plan (read-not-generate; approve/regenerate)
/plan/grocery                         Grocery list
/plan/:slot/swap                      Swap/add a recipe into a slot (edit-plan)

/recipes                              Recipe list (search + favorites-first + count)
/recipes/new                          Add recipe (manual); also "Review import" via router state
/recipes/import                       Import from a URL (allowlisted sites)
/recipes/import-pdf                   Import from a PDF (NYT geometry parser)
/recipes/:recipeId                    Recipe detail (units toggle, favorite, delete, USDA verify, source)
/recipes/:recipeId/edit               Edit recipe (reuses the Add form in edit mode)

/settings                             Settings (rename kitchen + switcher, unit pref, household, account)
/settings/members                     Manage members (add / rename / re-portion / remove)
/settings/members/:memberId           Member preferences / allergies
/settings/members/:memberId/macros    Member macro targets (adults; live engine preview)
/settings/members/:memberId/weight    Member weight log
/settings/invite                      Mint / share / revoke invite codes
/settings/join                        Join a kitchen by code (+ claim-login / case F)
```

The **ingredient picker** is an inline component inside AddRecipe / MemberPreferences (not a route). Navigation convention: a top-left breadcrumb (`BackLink` component) for back-nav; page actions on the right. Destructive actions use an in-app confirm modal (`useConfirm`), never `window.confirm`.

---

## 4. Build status — COMPLETE

All tranches + follow-on features are built, tested, and pushed to `meal-planner-web@main`.

- ✅ **Foundations** — Supabase client singleton; auth + kitchen state machine + guards; centralized coming-Friday-UTC key (`lib/week.ts`); `Units` ported (`lib/units.ts`); pure cores REUSED server-side (web calls generate-plan / edit-plan / engine / import-recipe / verify-recipe / create-kitchen / redeem-invite — nothing reimplemented).
- ✅ **Auth** — email/password + Google OAuth; session restore + sign-out (clears `preferredKitchenId`). Apple-on-web deferred.
- ✅ **Kitchen bootstrap** — onboarding create-kitchen with live calorie suggestion via `engine`.
- ✅ **Recipes** — list (search / favorites-first / count); manual AddRecipe (3-insert spine, catalog search, `toCanonical`); RecipeDetail; **Edit recipe**; favorite + delete.
- ✅ **Plan** — read-not-generate; all 5 slots incl. empty placeholders; portions + reconciliation + warnings; approve; regenerate; **swap + add-back** via edit-plan.
- ✅ **Grocery** — read stored array; qty edit + "Have it" removal → whole-list PATCH; unit-system display; copy export.
- ✅ **URL import** — import-recipe → review (reuses AddRecipe); client + server doubled-URL repair.
- ✅ **PDF import** — client pdf.js + a NYT-specific **geometry** parser (`lib/recipeText.ts` `parseNytPdf`); validated on real NYT PDFs.
- ✅ **Invites + kitchen switcher**; **claim-login (case F)**.
- ✅ **Settings / profile editor** — member add / rename / re-portion / remove (guards), preferences/allergies, macros (engine preview), weight log, unit pref, rename kitchen.
- ✅ **verify-recipe** — accuracy badge + Verify button.
- ✅ **Production** — code-split routes, SPA deploy config (`vercel.json` + `public/_redirects`), toasts, skeletons, error boundary, in-app confirm modal, a11y/focus-visible, responsive, favicon, breadcrumb nav, GitHub Actions CI, ~54 Vitest tests.

**Pending (user actions, not code):** enable the Google provider in Supabase (+ redirect URLs); deploy to a domain. Email confirmation is on for email/password signup (Google avoids it). Known gap: the recipe insert/update spine is not transactional (orphan risk on partial failure).

### Browser-vs-iOS differences to call out

| Concern | iOS | Web |
|---|---|---|
| Sign in with Apple | native `signInWithIdToken` + hashed nonce | `signInWithOAuth` redirect + `/auth/callback`; needs Apple **Services ID** + return URL + domain verification (distinct from native App ID); `fullName` first-auth name-prefill differs (form-POST once). Add magic-link/Google. |
| Session storage | Keychain | localStorage (supabase-js) |
| Preferred kitchen | UserDefaults | localStorage (per-browser fine); **clear on sign-out** |
| Invite share | share sheet, plain text w/ code | `navigator.clipboard` + copy button / `navigator.share` (feature-detect); optional join URL |
| Claim dialog | `confirmationDialog` (action sheet) | modal/dialog |
| Grocery export | ShareLink + **EventKit "Add to Reminders"** | **no EventKit** — share/copy/print the list |
| Share-extension import | `mealplanner://import?url=` deep link | `/recipes/import?url=` query param |
| Kitchen switch | `MainTabView.id(kitchenId)` rebuild | remount subtree `key={kitchenId}` |
| Weight entry | HealthKit + manual | manual only |
| Form attrs | `keyboardType`, `textContentType`, autocapitalization | `inputmode`, `autocomplete`, `autocapitalize` |

---

## 5. Open questions / risks

> **Resolutions — 2026-07-21 build.** (1) week-key **RESOLVED** — one `lib/week.ts comingFridayUTC`, unit-tested, passes explicit `weekOf`. (2) Apple **DEFERRED** — shipped email/password + Google. (3) transactional create **ACCEPTED/open** (orphan risk remains). (4) name-only search **KEPT**. (5) allowlist mirrored in `lib/allowlist.ts` (client pre-flight only). (6) **N/A** — no custom grocery items / checkoff added. (7) `generating`/cron **NOT built** — read-not-generate + explicit Regenerate only. (8) reconciliation drift **HANDLED** — warnings + per-member reconciliation shown; snacks not re-filled. (9) pure cores **REUSED** via edge functions (no reimplementation). (10) `slots` object vs `grocery_list` array **HANDLED** in `lib/types.ts` + read/edit paths. (11) kitchen-scoped writes **KEPT** (shared-household; owner-delete guard only). *(Original risks retained below for context.)*

1. **Week-key parity (highest risk).** The read path queries `week_of = client's coming-Friday-UTC`; `generate-plan` defaults to its own. A 1-day skew → perpetual "no plan → regenerate." Confirm one shared JS implementation of `(5 - getUTCDay() + 7) % 7` (today-if-Friday) and prefer passing an explicit `weekOf` to `generate-plan` from the same helper the read uses.

2. **Sign in with Apple on web is nontrivial.** Requires a separate Apple **Services ID**, return URL, and domain verification, plus a redirect/callback route — none of which the native app needed. Confirm whether to stand this up or ship email magic-link / Google first (DEBUG email/password already proves the Supabase side).

3. **No transactional recipe create.** The 3-insert spine can orphan a `recipe` on partial failure (inherited from iOS). Confirm whether to accept this or add an RPC/Edge Function wrapping all three in one transaction (backend change — outside "unchanged backend" if taken).

4. **Manual search matches `name` only** — not `normalized`, not `aliases`. Confirm this quirk is intentional to preserve, or fix on web (a fix would surface catalog synonyms the iOS app doesn't).

5. **Allowlist duplication.** The 11-site import allowlist is hardcoded in both Swift and `parse.ts` (standing TODO to serve from the API). Confirm a single source for web (the server already returns `url_not_supported`; the client list is only for pre-flight UX).

6. **Grocery merge can't carry purely-manual items.** With no "add custom item" today, `mergeGroceryLists` drops any stored line absent from `rebuilt`. If web adds custom items or a checked-off boolean, the merge and the storage shape must be extended (carry stored keys absent from both baseline and rebuilt; add a flag field). Confirm whether these features are in web scope.

7. **`generating` status is dead; Friday auto-gen cron is unbuilt.** No `pg_cron`/`cron.schedule` exists anywhere. Don't build web logic that waits on `generating`. Confirm whether web should trigger the Friday auto-gen (would require actually adding the cron; idempotent upsert makes it safe) or keep only first-visit + explicit Regenerate.

8. **Local-edit reconciliation drift is intentional.** After a swap, other slots stay stale and reconciliation surfaces the residual. Confirm the web UI prominently shows reconciliation warnings and does **not** re-fill snacks — otherwise users perceive the plan as "wrong."

9. **Pure-core reuse strategy.** The generator/editor/engine are pure, gram-tested TS. Confirm they'll be invoked server-side (call the existing Edge Functions, or run the same TS in the web backend) rather than reimplemented — reimplementing risks silent scoring/portioning/merge divergence from the tested behavior.

10. **`weekly_plan.slots` is `{slots, reconciliation}`, not a bare array; `grocery_list` IS a bare array.** Easy to invert. Both read and edit paths must unwrap `.slots.slots`. Confirm the web DTO layer handles the asymmetry.

11. **Kitchen-scoped (not self-scoped) writes.** Any member can edit any member's preferences/ratings/weights and any recipe in the kitchen. Confirm this shared-household model is intended for web (no per-user ownership UI restriction beyond the owner-delete guard).

---

## 6. As-built architecture

Repo: `git@github.com:mindBullets/meal-planner-web.git` (its own repo; lives at `web/` in the monorepo working tree but is gitignored there). Vite 6 + React 19 + TypeScript SPA.

```
src/
  lib/
    supabase.ts     browser client singleton (publishable key)
    types.ts        domain + jsonb shapes (StoredSlots {slots,reconciliation} asymmetry lives here)
    week.ts         comingFridayUTC (== generate-plan) + addDaysISO + weekLabel
    units.ts        conversion, ported from UnitConversion.swift
    functions.ts    typed edge-fn wrappers (FnError-normalized)
    data.ts         PostgREST access (sends only client-granted columns; insert/updateRecipe spine)
    allowlist.ts    import allowlist + dedupePastedUrl (mirrors parse.ts)
    grocery.ts      groceryLineKey (consolidation key)
    pdf.ts          extractPdfItems (positioned pdf.js text runs)
    recipeText.ts   ⭐ parseNytPdf — NYT-geometry parser AND the single AI swap-point
    AuthContext / KitchenContext / ToastContext / ConfirmContext
  components/
    IngredientPicker · Skeleton · ErrorBoundary · BackLink
  routes/           one file per route (see §3)
```

**⭐ AI swap-point.** `lib/recipeText.ts parseNytPdf(items)` is the ONE function to replace with a Claude edge-function call to get AI parsing + macro estimation (works for PDF, pasted text, or any URL) — no caller changes. Today macros come from **"Verify with USDA"** after saving (NYT PDFs carry none).

**Verified live** (pilot `pilot@example.com` / `pilot-pass-12345`, "Pilot Kitchen"): login, plan generate+render, settings, recipes list/search, add + edit recipe, catalog search, both confirm modals, and PDF import (parser validated on the real NYT curry + pork-chop PDFs — 11 & 5 ingredients).

12. **Column-grant discipline.** Sending any server-only column (`recipe.accuracy_status/computed_macros/last_used_at/use_count`, `weekly_plan.generated_at/warnings`, `member.is_owner/user_id/kitchen_id`, or a global `ingredient` row) 403s. The web data layer must whitelist exactly the granted columns on every insert/update.
---

## 7. Session log — 2026-07-22 (post-launch iteration) + OPEN ISSUES

Everything below shipped to `meal-planner-web@main` (auto-deploys to meals.aftline.com) and, where noted, to the Supabase edge functions. Backend changes live in the **monorepo** (`meal-planner`), web changes in the **meal-planner-web** repo.

### Shipped this session (newest first)
- **Per-person ingredient grams on the plan slot row** (web) — each member's portion lists grams of each ingredient = `(qty_canonical ÷ recipe.servings) × portion scale`, omitted excluded, sorted desc, kcal kept on the right; replaced the opaque `3.0×`. `lib/data.ts listRecipeCompositions` + `routes/Plan.tsx portionGrams`. **⚠️ SEE OPEN ISSUE #1 — this is the wrong model for mixed dishes.**
- **Grocery ÷servings fix** (backend, DEPLOYED generate-plan + edit-plan) — `buildGroceryList` treated `qty_canonical` (a WHOLE-RECIPE total) as per-serving, inflating every line by `recipe.servings` (pilot showed 99 lb turkey/wk). Now `÷ perServing`. New `generator_test` locks `servings>1`; existing plans need a **regenerate** to pick it up. **LOAD-BEARING: `recipe_ingredient.qty_canonical` = whole-recipe total; per-serving = ÷ servings. Macros ARE per-serving. Anything scaling qty by a servings-count MUST ÷ recipe.servings first.**
- **Macro budget widget** (web, "B2b") — per-member tiles atop the plan: a row per macro with a `P 84g left` cluster + progress meter (red + "over" past target); **no calories** (user: noise). Replaced the yellow ±10% warning banner; other generator notes collapse into a quiet "N notes" disclosure; the old bottom "Daily targets" kcal panel removed. `components/MacroBudget.tsx`.
- **Sidebar today glyph + quiet highlight** — this-week row has a calendar-page icon (day number) + always-on faint brand tint; selecting upgrades to the full active pill (same box metrics, no layout shift). Sidebar household rows show `175P / 200C / 60F`.
- **Household consolidation + autosave** — `/settings` IS the Household screen (name-left/macros-right member cards, expand-in-place, name+role edit IN the card header, everything autosaves on blur — no Save buttons). Grocery-portion UI + join-a-kitchen link removed. Macro editor is macro-first: enter P/C/F grams, **calories derived** (4P+4C+9F), phase chips = recommendation engine. Persist via `protein_anchor_mode='manual'` + `protein_ratio` (energy share); server `resolveTarget` resolves it back (backend DEPLOYED). Mirror math in `lib/macroMath.ts`.
- **Invite/spouse flow** — public `/join?code=` (remembers code through signup via localStorage), Onboarding Create|Join tabs + case-F claim, invite page shares a join LINK, "no login" adults get "Invite to log in".
- **Earlier in session:** master-detail sidebar shell (replaced top nav; mobile drawer), week nav + copy-week + reddit-style inline expand + drag-between-meals + multi-dish slots (addRecipe/removeRecipe backend ops, DEPLOYED), recipe filters + sources, typography tokens + Linear chrome.

### ✅ RESOLVED 2026-07-22 — OPEN ISSUE #1 (per-person grams wrong for mixed dishes) → per-ingredient `plated` flag
Shipped **option (a)**. Backend migration `20260722000000_recipe_ingredient_plated.sql` (monorepo, APPLIED via `db push`) adds `recipe_ingredient.plated boolean not null default true` + a best-guess backfill for existing rows (obvious mixed-ins → false). Web (`lib/plated.ts platedDefault` mirrors the migration heuristic): `plated` threaded through `types.ts`, `data.ts` (RecipeComposition / listRecipeCompositions / NewRecipeIngredient / insert+update spines), `recipeRows.ts`; AddRecipe gained a per-row **🍽 Plated / 🥣 Mixed in (batch)** toggle (new rows default plated, imports heuristic-seeded, edits read stored). `Plan.tsx`: `portionGrams` now shows PLATED components per-person only; `batchNames` rolls the rest into one muted `+ mixed in: …` line per dish (names only, no grams — the "compact roll-up" the user chose). tsc clean · 77 vitest · build clean · live-verified on pilot (Turkey Tacos: turkey/lettuce/cheddar/onion plated per-person; 9 spices/water/sauce as the batch line). **Also resolves OPEN ISSUE #2** — shorter cards restore the title's expand affordance. Heuristic quirk noted: "pepper" (for black pepper) makes bell-pepper batch; "onion" isn't in the list so onion seeds as plated — both fixable via the toggle.

### OPEN ISSUE #1 (ORIGINAL, now resolved above) — per-person grams is wrong for MIXED dishes (user's next focus)
Per-person ingredient grams only makes sense for **separately-plated components** (turkey, chicken, rice — you literally put 200 g on each plate). It is **meaningless for anything mixed into the dish**: water, tomato sauce, onion, bell pepper, and every spice (garlic powder, cumin, salt, chili, paprika, oregano) are distributed by *cooking one batch*, not by plating — you can't portion "2 g cumin" to a person. User's rule of thumb: "big macro nutrients" (protein/starch components) portion; "anything that gets mixed in" does not.
- **Data gap:** recipes are stored as a FLAT `recipe_ingredient` list. There is no per-ingredient "plated component vs mixed-in" attribute, and no component/sub-recipe grouping (no "curry sauce = 375 g" line — only its raw ingredients). `recipe.kind` (separable|premixed) is recipe-level; `recipe_ingredient.role` (removable|structural) is about allergen omission, neither captures separability.
- **Design options to weigh next chat:**
  - (a) **Per-ingredient "plated component" flag** — only flagged ingredients show per-person grams; the rest are the shared batch (already covered by grocery). Cleanest, needs a column (or reuse `role`?) + form UI + sensible default.
  - (b) **Heuristic** — show per-person grams only for macro-significant ingredients (top-N by grams, or `role='structural'` above a threshold); roll the rest into "+ seasonings/sauce (batch)". No schema change, fuzzy.
  - (c) **Per-person total serving weight only** — drop the ingredient decomposition; show one "≈ Xg / 1.8 servings" per person. Simplest, loses the "how much chicken" detail the user wanted.
  - (d) **Component/sub-recipe grouping** — biggest change; lets recipes define "curry sauce", "rice", "chicken" as components with their own weights. Most correct, most work.
- Recommendation to open with: **(a)** — a boolean like `recipe_ingredient.plated`/`portioned` (default: heuristic on = big/structural), shown per-person; everything else summarized as the shared batch. Backend is "unchanged" so a new column is a real decision (migration + grant).

### OPEN ISSUE #2 — plan card expand affordance is buried (perceived regression)
User reports "can no longer click a card to expand." **It still works functionally** (verified: title `<Link className="slot-title">` toggles `expanded`, caret flips ▸→▾, `.inline-detail` RecipeQuickView renders, hit-test lands on the link, no console errors). The regression is PERCEPTUAL: the new per-person grams block visually dominates each slot card, so the title reads as a static heading (lost affordance) and the expanded detail appears far below a wall of grams text. Fixing Issue #1 (shorter cards) likely resolves this; otherwise make the title an obvious button (chevron affordance, hover state) and/or reconsider whether the inline expand is still needed now that grams are inline.

### Data hygiene notes
- **Healthy Granola** in the pilot kitchen has only ONE ingredient ("355 ml Oats") — its other ~8 rows were dropped by the unmatched-ingredient save footgun (spawned task `task_23997932`, addressed in a separate session). Re-enter its ingredients. Oats stored in `ml` (volume) — a unit quirk, not a bug.
- The pilot plan's big grams (e.g. 442 g turkey/lunch) reflect the real `3.0×` portion clamp (recipes too low-cal for targets) — the macro-budget widget surfaces this; not a display bug.
- `.claude/launch.json` (preview dev-server config) is **gitignored** in the monorepo; recreate if the preview won't start (name `web`, `npm --prefix web run dev`, port 5173).

---

## 8. v1-readiness audit — 2026-07-23 (read-only, 6-dimension multi-agent)

**Verdict: ~70% to "share-with-other-families" v1; ~90%+ as the owner's own daily driver.** The number depends entirely on the bar. Against *"polished + robust + trustworthy enough to hand to a handful of other families as their daily driver"* it's ~70%. Against the bar it already clears — the owner's family daily-driver — it's ~90%+: **nearly every blocker below is about *other people* using it** (account recovery, onboarding a stranger, being blind to their bugs), not the core loop. The foundations are genuinely strong — this is not a fragile prototype. The gap is a tight cluster of *silent-failure* and *recovery* gaps, not missing features.

**Dimension scores (/10):** Core weekly loop **7.5** · Recipes **7** · UX **7** · Data integrity **7** · Auth/household **6.5** · Production readiness **6**.

### 🔴 v1 BLOCKERS (fix in this order)
- **B1 — No self-serve account recovery.** No "Forgot password?", no `resetPasswordForEmail`/`updateUser` flow, no `/recovery` route, no resend-confirmation — while email confirmation is ON in prod on Supabase's default (spam-prone) SMTP. A forgotten password or spam-filtered confirmation email is a hard lockout with no path but the owner resetting via the Supabase dashboard. *Fix:* reset-request link on Login + `/recovery` route catching `PASSWORD_RECOVERY` + resend-confirmation action.
- **B2 — Grocery check-offs + custom items are unsaved local state → silent data loss in the in-store moment.** `toggleChecked`/`addCustom`/qty-edits only mutate React state + a dirty flag; nothing persists until the "Save list" bar is used, with no `beforeunload`/`useBlocker` guard. Mobile browsers reload backgrounded tabs → a reload mid-shop silently discards every check + added item. Inconsistent too: *plan* edits autosave, groceries don't. Compounding: **Regenerate rebuilds `grocery_list` from scratch (bypassing `mergeGroceryLists`), silently wiping custom items + checks**, with a confirm that never mentions groceries. *Fix:* autosave grocery mutations (or nav-guard) + route generate through the merge or warn explicitly.
- **B3 — Recipe intake silently produces wrong groceries + meaningless macros.** (1) The load-bearing "ingredient qty = WHOLE-RECIPE total, macros = PER-SERVING" convention is only half-labeled at entry, no plausibility check → a family entering per-plate amounts under-sizes the whole list ×servings (the "99 lb turkey" class, still open on the human side). (2) PDF imports always land `macros:null`; URL imports only get macros if JSON-LD carries calories → a null-macro recipe silently degrades the planner (portions scale against zero, reconciliation meaningless) with no signal, and "Verify with USDA" is all-or-nothing + reports a bare "incomplete". *Fix:* label the whole-recipe-vs-per-plate convention + plausibility warning; make Verify partial-credit + name failed ingredients; wire/guard the macro-estimation swap-point (`parseNytPdf`).
- **B4 — Zero error monitoring.** No Sentry/PostHog/crash reporting; one `console.error` in the whole app. Robustness rests on the owner noticing breakage daily — which fails the instant other households hit edge paths. *Fix:* free-tier Sentry on `ErrorBoundary.componentDidCatch` + the `functions.ts` `FnError` path.
- **B5 — No first-run guidance; the weekly-rotation model is never explained.** Onboarding dumps a recipe-less kitchen onto `/plan`, which auto-generates → spinner promising "matching recipes to targets" → an all-empty plan (spinner-then-nothing). And a plan shows ONE breakfast/lunch/dinner set repeated every day with nothing framing that intended rotation → a new family concludes it's broken. *Fix:* guided "add recipes first" handoff + frame the once-per-week rotation on the plan screen.

### 🟡 MAJORS (next pass)
- **Transactional recipe-save RPC** — now committed (`6268dfd`, monorepo) but still **unapplied + unwired**; live path uses the client-mitigated spine (whose `updateRecipe` step-rollback re-inserts aren't error-checked). Apply + wire, or explicitly defer.
- **No tests below the pure-lib layer** — `data.ts` (riskiest save/edit spine), all 18 routes, 4 contexts, `functions.ts`: zero tests; no E2E.
- **iOS Safari zooms on every input focus** (base/form font <16px) — one-line fix, degrades the whole mobile experience.
- **Closed mobile nav drawer stays keyboard/SR-focusable off-screen** (translateX only, no `inert`/`aria-hidden`) — WCAG issue on primary nav; modals lack focus traps; drawer has no Escape/focus-mgmt.
- **Import breadth oversold** — PDF is NYT-geometry-only and fails *silently* on other PDFs; the 11-site allowlist excludes NYT-web, AllRecipes, Serious Eats, Food Network, Bon Appétit, etc.
- **Plated/batch toggle** on every ingredient row exposes an advanced portioning concept at equal weight to name/amount — hide behind "advanced" or explain once.
- **No lost-update protection** — last-write-wins everywhere; two logged-in adults (a deliberate product feature) can silently clobber (one's plan swap rewrites `grocery_list` while the other saves off a stale snapshot).

### 🟢 MINORS (~18, one-liners)
- Membership-fetch failure silently misroutes an established user to `/onboarding` on a transient blip (idempotent create-kitchen makes it self-recovering).
- No logged-in account management (change password/email, delete account/data).
- No in-app "Join a kitchen" entry for a bare code (`/settings/join` only via `?code=` deep link).
- `signOut` unguarded (no try/catch, no failure feedback).
- Recipe-derived COUNT ingredients display as weight in grocery ("2 cans" → "800 g"); custom count items are handled, recipe-derived aren't.
- Metric grocery never promotes to kg/L (imperial gets lb/cup).
- Copy-week carries source-week checks/custom items verbatim + never stamps `last_used_at` (copied recipes invisible to cooldown).
- Drag move/exchange = two non-atomic edit round-trips (dish can end in two slots on partial failure); primary-dish-only; desktop-only (no touch).
- `deleteRecipe` "in plan" warning inspects only the current week; past/future plans lose the recipe silently → ghost slots later.
- `edit-plan` stamps `last_used_at = weekOf` unconditionally → editing a past week can regress cooldown.
- `updateRecipe` rolls back ingredients but not steps (cosmetic: failed edit can persist new steps with old ingredients).
- Two member sub-routes (`/settings/members/:id`, `.../macros`) are unreachable dead surface (BackLinks point at a redirect).
- Week selector reads as a styled title with no dropdown affordance; sidebar Grocery link hardwired to current week.
- Load-bearing secondary info in muted 11–13px type sits at/below WCAG AA on light bg.
- No security headers (CSP/HSTS/X-Frame-Options/Referrer-Policy).
- `ErrorBoundary` renders raw `error.message` (can leak stacky text); no `window.onerror`/`unhandledrejection` catch-all.
- Dead deploy config (`public/_redirects` is Netlify/Cloudflare syntax on a Vercel deploy); no lint stage despite `eslint-disable` comments.
- Realized data corruption in pilot's live data (Healthy Granola: 1 of ~9 ingredients, oats in ml) from the since-fixed unmatched-row drop → one-time data-hygiene sweep, not code.
- `IngredientPicker` header comment stale ("name only") — search now covers name+normalized+aliases.

### ⏭️ CUT LIST (defer past v1 with an explicit written decision)
Broad import-site coverage + AI macro-estimation (IF B3's qty label + partial-credit Verify land) · change-email + delete-account self-service · optimistic-concurrency/lost-update guard (single-family scale) · security headers · metric kg/L promotion + count-vs-weight grocery display · touch drag-and-drop · dead-route/`_redirects`/lint housekeeping · kitchen-scoped (vs self-scoped) writes + audit trail (intended within-family trust model).

### ✅ STRONGEST (already clears the bar)
Production-grade multi-tenancy (idempotent/race-hardened invites + claim-login; RLS deny-by-default off one security-definer keystone; column-scoped GRANTs make writing trust columns physically impossible; cross-family leakage not plausible) · well-reasoned no-transaction save/merge spines · deterministic gram-tested cores (38 generator + 25 editPlan Deno + 74 Vitest; regenerate reproducible to the gram; grocery diff-merge preserves hand-tuned qty/checks/custom across *plan* edits) · graceful degradation (deleted-recipe ghosts, defensively-defaulted jsonb) · clean CI gate + correct secrets handling + route code-splitting (1.7 MB pdfjs only on the import route).

---

## 9. v1 punch list + autonomous-loop runbook

**Ordered backlog:** B1 → B2 → B3 → B4 → B5 (blockers, §8), then majors M-list, then minors as time permits.

**Per-item process:** implement → `tsc --noEmit` + `npm test` + `npm run build` → adversarial review (a `Workflow` with find→verify lenses) → browser smoke-test on `localhost` → **push live** (web auto-deploys to meals.aftline.com) — OR **commit-for-review** for gated items. Update the ledger.

**Gated items = build + commit-for-review, do NOT apply:** anything needing `supabase db push` (migrations incl. the recipe RPC), Supabase edge-function secrets, or that mutates real pilot data. (Web code + Vercel auto-deploy is revertible → safe to ship. A Sentry *client* DSN is a public key → OK to ship in web env.)

**Durable state:** keep a committed ledger (e.g. `web/V1_RUN.md`) with per-item status + a one-line `git revert` per shipped change, so any fresh run continues statelessly.

### ⚙️ Fixing the "doesn't restart after a session limit" problem
- **Root cause:** the overnight run used **dynamic `/loop`** (no interval → self-pacing via `ScheduleWakeup`). That is fragile across a usage limit — the turn that would schedule the *next* wakeup can't run while limited, so the chain breaks and needs a manual restart (which is exactly what happened: it only resumed when the user re-sent `/loop`).
- **Fix — use a FIXED-INTERVAL `/loop`:** an interval creates a recurring cron that re-fires on its own schedule, independent of any single turn. A limit window just skips a few ticks; the first tick after the reset resumes automatically. Pick an interval comfortably **longer than one work-item** (~30 min) so ticks don't overlap, and have each tick claim its item in the ledger (skip anything marked in-progress in the last 30 min) as an overlap guard.
  - Caveat: a fixed-interval `/loop` runs only **while this terminal stays open** (it dies if you close it) and auto-expires after 7 days.
- **For full durability** (survives closing the laptop): the cloud `/schedule` route runs in Anthropic's cloud, independent of this session. Tradeoff: a cloud agent can clone → edit → `npm test` → `git push` (Vercel auto-deploys) but **cannot** run the local browser smoke-test or deploy Supabase edge fns / `db push` — it would rely on tests + the live URL and commit-for-review the gated bits.

### Ready-to-paste loop (fixed interval, local — keep the terminal open)
```
/loop 30m Work the v1 punch list in web/BUILD_SPEC.md §9 (blockers B1–B5 first, then majors) in priority order. Per item: implement → tsc + npm test + npm run build → adversarial review workflow → browser smoke-test on localhost → push live; gated items (migrations / edge secrets / real pilot-data mutation) → commit-for-review, do NOT apply. Maintain a committed ledger web/V1_RUN.md: per-item status + a one-line revert per shipped change. Each tick: read the ledger, pick the next unfinished item (skip any marked in-progress within 30 min), mark it in-progress, do it, update the ledger. Stop when the punch list is complete.
```
Before running it once, confirm scope/policy the same way as the overnight run (it will re-plan + ask). To resume after a limit, the cron re-fires on its own; if you ever need to nudge it, just re-send the same `/loop 30m …` line.
