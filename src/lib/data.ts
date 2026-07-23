// Data-access layer over PostgREST. Every write sends ONLY client-granted columns
// (server-only columns like recipe.use_count / weekly_plan.generated_at would 403).
// RLS scopes every row to the caller's kitchen(s); we still filter explicitly.

import { supabase } from "./supabase";
import type {
  ActivityLevel,
  DishKind,
  GroceryLineItem,
  IngredientCatalog,
  IngredientRole,
  Macros,
  MealSlot,
  Member,
  MemberRole,
  PhaseType,
  PlanMode,
  PreferenceLevel,
  ProteinAnchorMode,
  Recipe,
  RecipeIngredient,
  RecipeStep,
  UnitPref,
  WeeklyPlan,
} from "./types";

// ---- memberships (auth state machine) ----

export interface Membership {
  memberId: string;
  kitchenId: string;
  kitchenName: string;
}

/** The kitchens THIS user belongs to (member rows with user_id = me), earliest first. */
export async function listMyMemberships(userId: string): Promise<Membership[]> {
  const { data, error } = await supabase
    .from("member")
    .select("id, kitchen_id, created_at, kitchen(name)")
    .eq("user_id", userId)
    .order("created_at", { ascending: true });
  if (error) throw error;
  return (data ?? []).map((r) => {
    const row = r as unknown as {
      id: string;
      kitchen_id: string;
      kitchen: { name: string } | null;
    };
    return {
      memberId: row.id,
      kitchenId: row.kitchen_id,
      kitchenName: row.kitchen?.name ?? "Kitchen",
    };
  });
}

// ---- members ----

/** Rename a kitchen (members may UPDATE their kitchens). */
export async function updateKitchenName(
  id: string,
  name: string,
): Promise<void> {
  const { error } = await supabase
    .from("kitchen")
    .update({ name })
    .eq("id", id);
  if (error) throw error;
}

export async function getMember(id: string): Promise<Member> {
  const { data, error } = await supabase
    .from("member")
    .select("*")
    .eq("id", id)
    .single();
  if (error) throw error;
  return data as Member;
}

/** Everyone in a kitchen (adults, children, managed members). */
export async function listMembers(kitchenId: string): Promise<Member[]> {
  const { data, error } = await supabase
    .from("member")
    .select("*")
    .eq("kitchen_id", kitchenId)
    .order("created_at", { ascending: true });
  if (error) throw error;
  return (data ?? []) as Member[];
}

export interface NewManagedMember {
  name: string;
  role: MemberRole;
  eaterFactor?: number; // 0.25–1.0; omit → DB default 1.0
}

/** Add a managed member (no login): user_id stays null, plan_mode 'flexible'.
 *  Caller is already a kitchen member, so this is a direct insert (no function). */
export async function createManagedMember(
  kitchenId: string,
  m: NewManagedMember,
): Promise<Member> {
  const row: Record<string, unknown> = {
    kitchen_id: kitchenId,
    name: m.name,
    role: m.role,
    plan_mode: "flexible",
  };
  if (m.eaterFactor != null) row.eater_factor = m.eaterFactor; // omit when unset
  const { data, error } = await supabase
    .from("member")
    .insert(row)
    .select("*")
    .single();
  if (error) throw error;
  return data as Member;
}

/** Only the client-granted UPDATE columns (never is_owner/user_id/kitchen_id). */
export interface MemberPatch {
  name?: string;
  role?: MemberRole;
  plan_mode?: PlanMode;
  eater_factor?: number;
  maintenance_kcal?: number | null;
  protein_ratio?: number | null;
  carb_ratio?: number | null;
  fat_ratio?: number | null;
  protein_anchor_mode?: ProteinAnchorMode | null;
  phase?: PhaseType | null;
  aggressiveness?: number | null;
  bodyweight_g?: number | null;
  activity_level?: ActivityLevel | null;
  unit_pref?: UnitPref;
}

export async function updateMember(
  id: string,
  patch: MemberPatch,
): Promise<void> {
  const { error } = await supabase.from("member").update(patch).eq("id", id);
  if (error) throw error;
}

/** Remove a member. DB policy blocks deleting an owner; UI also guards self. */
export async function deleteMember(id: string): Promise<void> {
  const { error } = await supabase.from("member").delete().eq("id", id);
  if (error) throw error;
}

// ---- ingredient preferences (allergies / never / avoid / ok) ----

export interface IngredientPreference {
  id: string;
  member_id: string;
  ingredient: string; // free-text display name
  level: PreferenceLevel;
  ingredient_id: string | null; // catalog link
}

/** Every member's preferences in one query, keyed by member id — powers the
 *  household list's allergy/aversion affordances. (RLS scopes rows via the
 *  member's kitchen; the inner join filters to this kitchen.) */
export async function listKitchenPreferences(
  kitchenId: string,
): Promise<Map<string, IngredientPreference[]>> {
  const { data, error } = await supabase
    .from("ingredient_preference")
    .select("*, member!inner(kitchen_id)")
    .eq("member.kitchen_id", kitchenId)
    .order("ingredient");
  if (error) throw error;
  const byMember = new Map<string, IngredientPreference[]>();
  for (const row of (data ?? []) as IngredientPreference[]) {
    const arr = byMember.get(row.member_id) ?? [];
    arr.push(row);
    byMember.set(row.member_id, arr);
  }
  return byMember;
}

export interface RecipeComposition {
  servings: number;
  ingredients: {
    name: string;
    qtyCanonical: number;
    unit: "g" | "ml";
    role: "structural" | "removable";
    plated: boolean;
  }[];
}

/** Every recipe's servings + ingredient quantities, keyed by recipe id — for
 *  the plan's per-person gram breakdown. Quantities are WHOLE-RECIPE totals;
 *  per-serving = qtyCanonical / servings (see buildGroceryList). */
export async function listRecipeCompositions(
  kitchenId: string,
): Promise<Map<string, RecipeComposition>> {
  const { data, error } = await supabase
    .from("recipe")
    .select(
      "id, servings, recipe_ingredient(name, qty_canonical, unit, role, plated)",
    )
    .eq("kitchen_id", kitchenId);
  if (error) throw error;
  const byId = new Map<string, RecipeComposition>();
  for (const r of (data ?? []) as {
    id: string;
    servings: number;
    recipe_ingredient: {
      name: string;
      qty_canonical: number;
      unit: "g" | "ml";
      role: "structural" | "removable";
      plated: boolean;
    }[];
  }[]) {
    byId.set(r.id, {
      servings: r.servings > 0 ? r.servings : 1,
      ingredients: (r.recipe_ingredient ?? []).map((i) => ({
        name: i.name,
        qtyCanonical: i.qty_canonical,
        unit: i.unit,
        role: i.role,
        plated: i.plated,
      })),
    });
  }
  return byId;
}

export async function listPreferences(
  memberId: string,
): Promise<IngredientPreference[]> {
  const { data, error } = await supabase
    .from("ingredient_preference")
    .select("*")
    .eq("member_id", memberId)
    .order("ingredient", { ascending: true });
  if (error) throw error;
  return (data ?? []) as IngredientPreference[];
}

/** Add or update a preference (unique on member_id + ingredient). */
export async function upsertPreference(
  memberId: string,
  p: { ingredient: string; level: PreferenceLevel; ingredientId: string | null },
): Promise<void> {
  const { error } = await supabase
    .from("ingredient_preference")
    .upsert(
      {
        member_id: memberId,
        ingredient: p.ingredient,
        level: p.level,
        ingredient_id: p.ingredientId,
      },
      { onConflict: "member_id,ingredient" },
    );
  if (error) throw error;
}

export async function deletePreference(id: string): Promise<void> {
  const { error } = await supabase
    .from("ingredient_preference")
    .delete()
    .eq("id", id);
  if (error) throw error;
}

// ---- weight entries ----

export interface WeightEntry {
  id: string;
  member_id: string;
  entry_date: string; // YYYY-MM-DD
  value_g: number;
  source: string;
}

export async function listWeightEntries(
  memberId: string,
  limit = 30,
): Promise<WeightEntry[]> {
  const { data, error } = await supabase
    .from("weight_entry")
    .select("*")
    .eq("member_id", memberId)
    .order("entry_date", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []) as WeightEntry[];
}

/** Log a manual weight for a date (upsert — re-logging the same day overwrites). */
export async function logWeight(
  memberId: string,
  entryDate: string,
  valueG: number,
): Promise<void> {
  const { error } = await supabase
    .from("weight_entry")
    .upsert(
      { member_id: memberId, entry_date: entryDate, value_g: valueG, source: "manual" },
      { onConflict: "member_id,entry_date,source" },
    );
  if (error) throw error;
}

export async function deleteWeightEntry(id: string): Promise<void> {
  const { error } = await supabase.from("weight_entry").delete().eq("id", id);
  if (error) throw error;
}

// ---- recipes ----

export async function listRecipes(kitchenId: string): Promise<Recipe[]> {
  const { data, error } = await supabase
    .from("recipe")
    .select("*")
    .eq("kitchen_id", kitchenId)
    .order("title", { ascending: true });
  if (error) throw error;
  return (data ?? []) as Recipe[];
}

/** Ingredient names for every recipe in the kitchen, keyed by recipe id.
 *  Used by the recipe-list protein filter (recipe_ingredient is RLS-scoped via
 *  its parent recipe's kitchen, hence the inner-join filter). */
export async function listKitchenIngredientNames(
  kitchenId: string,
): Promise<Map<string, string[]>> {
  const { data, error } = await supabase
    .from("recipe_ingredient")
    .select("recipe_id, name, recipe!inner(kitchen_id)")
    .eq("recipe.kitchen_id", kitchenId);
  if (error) throw error;
  const byRecipe = new Map<string, string[]>();
  for (const row of (data ?? []) as { recipe_id: string; name: string }[]) {
    const arr = byRecipe.get(row.recipe_id) ?? [];
    arr.push(row.name);
    byRecipe.set(row.recipe_id, arr);
  }
  return byRecipe;
}

export interface RecipeDetail {
  recipe: Recipe;
  ingredients: RecipeIngredient[];
  steps: RecipeStep[];
}

export async function getRecipeDetail(recipeId: string): Promise<RecipeDetail> {
  const [rec, ings, steps] = await Promise.all([
    supabase.from("recipe").select("*").eq("id", recipeId).single(),
    supabase.from("recipe_ingredient").select("*").eq("recipe_id", recipeId),
    supabase
      .from("recipe_step")
      .select("*")
      .eq("recipe_id", recipeId)
      .order("step_order", { ascending: true }),
  ]);
  if (rec.error) throw rec.error;
  if (ings.error) throw ings.error;
  if (steps.error) throw steps.error;
  return {
    recipe: rec.data as Recipe,
    ingredients: (ings.data ?? []) as RecipeIngredient[],
    steps: (steps.data ?? []) as RecipeStep[],
  };
}

export async function setRecipeFavorite(
  id: string,
  favorite: boolean,
): Promise<void> {
  const { error } = await supabase
    .from("recipe")
    .update({ is_favorite: favorite })
    .eq("id", id);
  if (error) throw error;
}

/** Delete a recipe. Its ingredients + steps cascade; plan slots that referenced
 *  it keep the stored title until the next regenerate. */
export async function deleteRecipe(id: string): Promise<void> {
  const { error } = await supabase.from("recipe").delete().eq("id", id);
  if (error) throw error;
}

export interface NewRecipeIngredient {
  ingredientId: string | null;
  name: string;
  qtyCanonical: number;
  unit: "g" | "ml";
  role: IngredientRole;
  displayAmount: number | null;
  displayUnit: string | null;
  plated: boolean;
}

export interface NewRecipeInput {
  kitchenId: string;
  title: string;
  servings: number;
  kind: DishKind;
  eligibleSlots: MealSlot[];
  statedMacros: Macros | null;
  sourceUrl: string | null;
  ingredients: NewRecipeIngredient[];
  steps: string[];
}

/** Rows for the recipe_ingredient bulk insert (a single atomic statement). */
function ingredientRows(recipeId: string, ings: NewRecipeIngredient[]) {
  return ings.map((g) => ({
    recipe_id: recipeId,
    ingredient_id: g.ingredientId,
    name: g.name,
    qty_canonical: g.qtyCanonical,
    unit: g.unit,
    role: g.role,
    display_amount: g.displayAmount,
    display_unit: g.displayUnit,
    plated: g.plated,
  }));
}

/** Rows for the recipe_step bulk insert. */
function stepRows(recipeId: string, steps: { step_order: number; text: string }[]) {
  return steps.map((s) => ({
    recipe_id: recipeId,
    step_order: s.step_order,
    text: s.text,
  }));
}

/** The save spine: recipe → ingredients → steps, no DB transaction (Supabase
 *  has no client-side transactions; a true one would need an RPC). Each
 *  `.insert(array)` is one atomic statement, so a failure is whole-statement.
 *  On any child-insert failure we compensating-delete the freshly-created
 *  recipe (cascade removes whatever landed) so a partial save never orphans a
 *  half-saved recipe row. */
export async function insertRecipe(input: NewRecipeInput): Promise<string> {
  const { data: rec, error: e1 } = await supabase
    .from("recipe")
    .insert({
      kitchen_id: input.kitchenId,
      title: input.title,
      servings: input.servings,
      kind: input.kind,
      eligible_slots: input.eligibleSlots,
      stated_macros: input.statedMacros,
      source_url: input.sourceUrl,
    })
    .select("id")
    .single();
  if (e1) throw e1;
  const recipeId = (rec as { id: string }).id;

  try {
    if (input.ingredients.length) {
      const { error: e2 } = await supabase.from("recipe_ingredient").insert(
        ingredientRows(recipeId, input.ingredients),
      );
      if (e2) throw e2;
    }
    if (input.steps.length) {
      const { error: e3 } = await supabase.from("recipe_step").insert(
        stepRows(
          recipeId,
          input.steps.map((text, idx) => ({ step_order: idx + 1, text })),
        ),
      );
      if (e3) throw e3;
    }
  } catch (err) {
    // Best-effort compensating delete; surface the original failure regardless.
    await supabase.from("recipe").delete().eq("id", recipeId);
    throw err;
  }
  return recipeId;
}

/** A recipe_ingredient row as stored (snake_case) — snapshotted for rollback. */
type StoredIngredientRow = {
  ingredient_id: string | null;
  name: string;
  qty_canonical: number;
  unit: "g" | "ml";
  role: IngredientRole;
  display_amount: number | null;
  display_unit: string | null;
  plated: boolean;
};

/** Update a recipe's spine + replace its ingredients and steps. No DB
 *  transaction is available client-side, so this is ordered to be as consistent
 *  as possible under a partial failure (a true fix is an RPC wrapping it all in
 *  one transaction — see OVERNIGHT_RUN.md):
 *   - Both child sets use **delete-then-insert guarded by a rollback** (on an
 *     insert failure, re-insert the snapshot). Delete-first means new + old rows
 *     never coexist, so a failed delete can't leave duplicate rows — important
 *     because grocery + macro math *sum* recipe_ingredient rows without
 *     deduping, so a stray duplicate would silently double quantities/macros.
 *   - The recipe's scalar fields (incl. `servings`, the grocery divisor) are
 *     updated **last**, and steps are swapped **before** ingredients — so any
 *     child failure rolls its set back to the old rows and leaves `servings`
 *     consistent with the old ingredients. Only a full success flips the
 *     scalars; the sole residual mismatch window is a failure of the final
 *     scalar update itself (new children, old scalars). */
export async function updateRecipe(
  recipeId: string,
  input: Omit<NewRecipeInput, "kitchenId">,
): Promise<void> {
  // Snapshot the current children (full rows) so either swap can roll back.
  const [oldIng, oldStep] = await Promise.all([
    supabase.from("recipe_ingredient").select(
      "ingredient_id, name, qty_canonical, unit, role, display_amount, display_unit, plated",
    ).eq("recipe_id", recipeId),
    supabase.from("recipe_step").select("step_order, text").eq(
      "recipe_id",
      recipeId,
    ),
  ]);
  if (oldIng.error) throw oldIng.error;
  if (oldStep.error) throw oldStep.error;
  const oldIngredients = (oldIng.data ?? []) as StoredIngredientRow[];
  const oldSteps = (oldStep.data ?? []) as { step_order: number; text: string }[];

  // Steps first (unique(recipe_id, step_order) forces delete-before-insert).
  const delStep = await supabase
    .from("recipe_step")
    .delete()
    .eq("recipe_id", recipeId);
  if (delStep.error) throw delStep.error;
  if (input.steps.length) {
    const { error: e3 } = await supabase.from("recipe_step").insert(
      stepRows(
        recipeId,
        input.steps.map((text, idx) => ({ step_order: idx + 1, text })),
      ),
    );
    if (e3) {
      if (oldSteps.length) {
        await supabase.from("recipe_step").insert(stepRows(recipeId, oldSteps));
      }
      throw e3;
    }
  }

  // Ingredients: delete-then-insert (no coexistence → no duplicate rows), with
  // a rollback to the snapshot on insert failure (no data loss).
  const delIng = await supabase
    .from("recipe_ingredient")
    .delete()
    .eq("recipe_id", recipeId);
  if (delIng.error) throw delIng.error;
  if (input.ingredients.length) {
    const { error: e2 } = await supabase.from("recipe_ingredient").insert(
      ingredientRows(recipeId, input.ingredients),
    );
    if (e2) {
      if (oldIngredients.length) {
        await supabase.from("recipe_ingredient").insert(
          oldIngredients.map((r) => ({ recipe_id: recipeId, ...r })),
        );
      }
      throw e2;
    }
  }

  // Scalars last: a child failure above leaves the old servings/children pair
  // intact; the scalars flip only once the children are fully swapped.
  const { error: e1 } = await supabase
    .from("recipe")
    .update({
      title: input.title,
      servings: input.servings,
      kind: input.kind,
      eligible_slots: input.eligibleSlots,
      stated_macros: input.statedMacros,
      source_url: input.sourceUrl,
    })
    .eq("id", recipeId);
  if (e1) throw e1;
}

// ---- ingredient catalog ----

/** Catalog search: substring on `name` and `normalized`, plus an exact match
 *  against `aliases` so curated regional synonyms surface (e.g. "capsicum"
 *  finds "Bell pepper", "courgette" finds "Zucchini"). The iOS app searches
 *  `name` only; the web surfaces more. */
export async function searchIngredients(
  query: string,
): Promise<IngredientCatalog[]> {
  const q = query.trim();
  if (!q) return [];
  // Sanitize for PostgREST's or()/array-literal grammar: commas, parens,
  // braces, quotes, backslash and the ilike wildcards (* and %) would break or
  // inject into the filter string. Ingredient searches never need them.
  const safe = q.replace(/[,()"'{}\\*%]/g, " ").replace(/\s+/g, " ").trim();
  if (!safe) return [];
  const { data, error } = await supabase
    .from("ingredient")
    .select("id, name, normalized, kitchen_id, aliases, category, created_at")
    // In or()-string form the ilike wildcard is `*`, not `%`. ilike is
    // case-insensitive, but array-containment (cs) is exact, and aliases are
    // seeded lowercase — so lowercase the containment literal.
    .or(
      `name.ilike.*${safe}*,normalized.ilike.*${safe}*,aliases.cs.{"${safe.toLowerCase()}"}`,
    )
    .order("name", { ascending: true })
    .limit(25);
  if (error) throw error;
  return (data ?? []) as IngredientCatalog[];
}

/** Create a kitchen-local ingredient. INSERT requires a non-null kitchen_id you
 *  belong to (globals are not client-insertable). Caller handles the 23505 dup. */
export async function createKitchenIngredient(
  kitchenId: string,
  name: string,
): Promise<IngredientCatalog> {
  const trimmed = name.trim();
  const { data, error } = await supabase
    .from("ingredient")
    .insert({
      kitchen_id: kitchenId,
      name: trimmed,
      normalized: trimmed.toLowerCase(),
    })
    .select("id, name, normalized, kitchen_id, aliases, category, created_at")
    .single();
  if (error) throw error;
  return data as IngredientCatalog;
}

// ---- weekly plan ----

/** Read the plan for a (kitchen, week). Null when none exists yet. */
export async function readWeekPlan(
  kitchenId: string,
  weekOf: string,
): Promise<WeeklyPlan | null> {
  const { data, error } = await supabase
    .from("weekly_plan")
    .select("*")
    .eq("kitchen_id", kitchenId)
    .eq("week_of", weekOf)
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return (data as WeeklyPlan) ?? null;
}

/** Weeks that have a plan (newest first) — the copy-week source picker. */
export async function listWeekPlans(
  kitchenId: string,
  limit = 12,
): Promise<{ week_of: string; status: string }[]> {
  const { data, error } = await supabase
    .from("weekly_plan")
    .select("week_of, status")
    .eq("kitchen_id", kitchenId)
    .order("week_of", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []) as { week_of: string; status: string }[];
}

/** Copy one week's plan onto another (slots + grocery list, verbatim), as a
 *  draft. Client-side: both columns are client-granted; `warnings` is
 *  server-only so it keeps its old value on overwrite (edits refresh it).
 *  Update-or-insert instead of upsert — the conflict key columns
 *  (kitchen_id/week_of) aren't in the UPDATE grant, so a PostgREST upsert
 *  payload containing them would 403 on the conflict path. */
export async function copyWeekPlan(
  kitchenId: string,
  fromWeekOf: string,
  toWeekOf: string,
  toValidUntil: string,
): Promise<void> {
  const source = await readWeekPlan(kitchenId, fromWeekOf);
  if (!source) throw new Error(`no plan exists for ${fromWeekOf}`);
  const existing = await readWeekPlan(kitchenId, toWeekOf);
  if (existing) {
    const { error } = await supabase
      .from("weekly_plan")
      .update({
        slots: source.slots,
        grocery_list: source.grocery_list,
        status: "draft",
        valid_until: toValidUntil,
      })
      .eq("kitchen_id", kitchenId)
      .eq("week_of", toWeekOf);
    if (error) throw error;
  } else {
    const { error } = await supabase
      .from("weekly_plan")
      .insert({
        kitchen_id: kitchenId,
        week_of: toWeekOf,
        valid_until: toValidUntil,
        status: "draft",
        slots: source.slots,
        grocery_list: source.grocery_list,
      });
    if (error) throw error;
  }
}

/** Approve a plan (direct PATCH — status is a client-granted column). */
export async function approvePlan(
  kitchenId: string,
  weekOf: string,
): Promise<void> {
  const { error } = await supabase
    .from("weekly_plan")
    .update({ status: "approved" })
    .eq("kitchen_id", kitchenId)
    .eq("week_of", weekOf);
  if (error) throw error;
}

/** Persist a hand-tuned grocery list (whole-array overwrite, direct PATCH). */
export async function saveGroceryList(
  kitchenId: string,
  weekOf: string,
  list: GroceryLineItem[],
): Promise<void> {
  const { error } = await supabase
    .from("weekly_plan")
    .update({ grocery_list: list })
    .eq("kitchen_id", kitchenId)
    .eq("week_of", weekOf);
  if (error) throw error;
}

// ---- invites ----

export interface Invite {
  id: string;
  kitchen_id: string;
  code: string;
  role: MemberRole;
  expires_at: string;
  created_at: string;
}

// Unambiguous alphabet (no I/O/0/1/etc.) — matches the iOS mint.
const INVITE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

function genCode(len = 8): string {
  const bytes = new Uint32Array(len);
  crypto.getRandomValues(bytes);
  let out = "";
  for (let i = 0; i < len; i++) {
    out += INVITE_ALPHABET[bytes[i] % INVITE_ALPHABET.length];
  }
  return out;
}

export async function listInvites(kitchenId: string): Promise<Invite[]> {
  const { data, error } = await supabase
    .from("invite")
    .select("*")
    .eq("kitchen_id", kitchenId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as Invite[];
}

/** Mint an invite: client-side code, 7-day expiry, retry ≤3× on a 23505 collision. */
export async function createInvite(
  kitchenId: string,
  role: MemberRole,
): Promise<Invite> {
  const expiresAt = new Date(Date.now() + 7 * 86_400_000).toISOString();
  for (let attempt = 0; attempt < 3; attempt++) {
    const { data, error } = await supabase
      .from("invite")
      .insert({
        kitchen_id: kitchenId,
        code: genCode(8),
        role,
        expires_at: expiresAt,
      })
      .select("*")
      .single();
    if (!error) return data as Invite;
    if ((error as { code?: string }).code !== "23505") throw error;
  }
  throw new Error("Couldn't generate a unique code — please try again.");
}

export async function deleteInvite(id: string): Promise<void> {
  const { error } = await supabase.from("invite").delete().eq("id", id);
  if (error) throw error;
}
