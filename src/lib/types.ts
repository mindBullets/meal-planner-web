// Domain types mirroring the Supabase schema + the jsonb payload shapes.
// Sourced from web/BUILD_SPEC.md (migrations + supabase/functions/_shared).

export type MemberRole = "adult" | "child";
export type PlanMode = "structured" | "flexible"; // eating_mode enum → member.plan_mode
export type PreferenceLevel = "allergy" | "never" | "avoid" | "ok";
export type PhaseType = "cut" | "maintain" | "bulk";
export type AccuracyStatus = "verified" | "discrepancy" | "computed";
export type DishKind = "separable" | "premixed";
export type IngredientRole = "removable" | "structural";
export type MealSlot = "breakfast" | "snack1" | "lunch" | "snack2" | "dinner";
export type ActivityLevel =
  | "sedentary"
  | "light"
  | "moderate"
  | "active"
  | "very_active";
export type UnitPref = "metric" | "imperial";
export type ProteinAnchorMode = "anchor" | "manual";
export type PlanStatus = "draft" | "approved"; // "generating" is dead

export const ALL_SLOTS: MealSlot[] = [
  "breakfast",
  "snack1",
  "lunch",
  "snack2",
  "dinner",
];
export const MAIN_SLOTS: MealSlot[] = ["breakfast", "lunch", "dinner"];
export const SNACK_SLOTS: MealSlot[] = ["snack1", "snack2"];

// snack1/snack2 are distinct slots but both present as "Snack" to the user.
export const SLOT_LABEL: Record<MealSlot, string> = {
  breakfast: "Breakfast",
  snack1: "Snack",
  lunch: "Lunch",
  snack2: "Snack",
  dinner: "Dinner",
};

export const ACTIVITY_LEVELS: ActivityLevel[] = [
  "sedentary",
  "light",
  "moderate",
  "active",
  "very_active",
];

export const ACTIVITY_LABEL: Record<ActivityLevel, string> = {
  sedentary: "Sedentary",
  light: "Lightly active",
  moderate: "Moderately active",
  active: "Active",
  very_active: "Very active",
};

export interface Macros {
  kcal: number;
  proteinG: number;
  carbG: number;
  fatG: number;
}

export interface Kitchen {
  id: string;
  name: string;
  cooldown_multiplier: number;
  created_at: string;
}

export interface Member {
  id: string;
  kitchen_id: string;
  user_id: string | null; // NULL for managed members
  name: string;
  role: MemberRole;
  plan_mode: PlanMode;
  is_owner: boolean;
  maintenance_kcal: number | null;
  protein_ratio: number | null;
  carb_ratio: number | null;
  fat_ratio: number | null;
  protein_anchor_mode: ProteinAnchorMode | null;
  phase: PhaseType | null;
  aggressiveness: number | null;
  bodyweight_g: number | null;
  unit_pref: UnitPref;
  eater_factor: number;
  activity_level: ActivityLevel | null;
  created_at: string;
}

export interface Recipe {
  id: string;
  kitchen_id: string;
  title: string;
  servings: number;
  kind: DishKind;
  stated_macros: Macros | null;
  computed_macros: Macros | null; // server-only
  accuracy_status: AccuracyStatus; // server-only
  last_used_at: string | null; // server-only
  use_count: number; // server-only
  source_url: string | null;
  eligible_slots: MealSlot[];
  is_favorite: boolean;
  created_at: string;
}

export interface RecipeIngredient {
  id: string;
  recipe_id: string;
  name: string; // catalog canonical name (display)
  qty_canonical: number; // always g or ml — the math source of truth
  unit: "g" | "ml";
  role: IngredientRole;
  ingredient_id: string | null; // catalog link (identity for grocery/allergy)
  display_amount: number | null; // original as-written (display only)
  display_unit: string | null;
  plated: boolean; // true = portioned per-person; false = shared batch (sauce/spices)
}

export interface RecipeStep {
  id: string;
  recipe_id: string;
  step_order: number;
  text: string;
  timer_seconds: number | null;
}

export interface IngredientCatalog {
  id: string;
  kitchen_id: string | null; // NULL = global seed
  name: string;
  normalized: string;
  category: string | null;
  aliases: string[];
  created_at: string;
}

// ---- jsonb payload shapes (weekly_plan.slots / .grocery_list / .warnings) ----

export interface MemberPortion {
  memberId: string;
  servings: number; // fractional scale
  achieved: Macros;
}

export interface SlotWarning {
  kind: "allergy";
  ingredient: string;
  ingredientId: string | null;
  role: IngredientRole;
  members: string[];
  resolution: "omitted" | "keep";
}

export interface SlotAssignment {
  slot: MealSlot;
  recipeId: string | null; // null = empty slot (first-class placeholder)
  recipeTitle: string | null;
  kind: DishKind | null;
  accuracyStatus: AccuracyStatus | null;
  portions: MemberPortion[];
  appliedOmissions: string[];
  flags: string[];
  ingredientWarnings: SlotWarning[];
}

export interface MemberReconciliation {
  memberId: string;
  dailyTarget: Macros;
  achievedTotal: Macros;
  residual: Macros; // target - achieved (signed)
  withinTolerance: boolean;
}

// weekly_plan.slots is an OBJECT (not a bare array): { slots, reconciliation }.
export interface StoredSlots {
  slots: SlotAssignment[];
  reconciliation: MemberReconciliation[];
}

// weekly_plan.grocery_list IS a bare array of these.
export interface GroceryLineItem {
  ingredient: string;
  ingredientId: string | null; // consolidation key; null = by name
  qtyCanonical: number;
  unit: "g" | "ml";
  fromRecipes: string[];
  checked?: boolean; // "have it" — struck through, kept in the list (not deleted)
  custom?: boolean; // user-added item, not derived from any recipe
  // For custom items entered in a COUNT unit (piece/can/…): the entered count is
  // kept for display, since count→nominal-grams can't be shown as a weight.
  // qtyCanonical/unit remain the g/ml math source of truth.
  displayUnit?: string;
  displayAmount?: number;
}

export interface WeeklyPlan {
  id: string;
  kitchen_id: string;
  week_of: string; // the Friday (YYYY-MM-DD)
  valid_until: string;
  status: PlanStatus;
  slots: StoredSlots;
  grocery_list: GroceryLineItem[] | null;
  est_cost_cents: number | null;
  actual_cost_cents: number | null;
  generated_at: string | null; // server-only
  warnings: string[]; // server-only
  created_at: string;
}
