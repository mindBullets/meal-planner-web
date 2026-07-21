// Typed wrappers around the reused Supabase Edge Functions. supabase-js attaches
// the caller's session token automatically. Non-2xx bodies (which carry
// {error, messages}) are surfaced as a normalized FnError instead of an opaque throw.

import { supabase } from "./supabase";
import { addDaysISO, comingFridayUTC } from "./week";
import type {
  ActivityLevel,
  GroceryLineItem,
  Macros,
  MealSlot,
  MemberReconciliation,
  PhaseType,
  SlotAssignment,
} from "./types";

export interface FnError {
  status: number;
  error: string;
  messages: string[];
  [k: string]: unknown;
}

export interface FnResult<T> {
  data: T | null;
  error: FnError | null;
}

async function callFn<T>(name: string, body: object): Promise<FnResult<T>> {
  const { data, error } = await supabase.functions.invoke(name, {
    body: body as Record<string, unknown>,
  });
  if (!error) return { data: data as T, error: null };

  // FunctionsHttpError carries the raw Response in `.context`.
  const ctx = (error as { context?: Response }).context;
  let payload: Record<string, unknown> = {};
  if (ctx && typeof ctx.json === "function") {
    try {
      payload = await ctx.json();
    } catch {
      // non-JSON error body — fall through to the generic message
    }
  }
  return {
    data: null,
    error: {
      status: ctx?.status ?? 0,
      error: (payload.error as string) ?? error.name ?? "function_error",
      messages: (payload.messages as string[]) ?? [error.message],
      ...payload,
    },
  };
}

// ---- generated-plan shapes (generate-plan / edit-plan return `plan`) ----

export interface GeneratedPlan {
  weekOf: string;
  validUntil: string;
  slots: SlotAssignment[];
  reconciliation: MemberReconciliation[];
  groceryList: GroceryLineItem[];
  warnings: string[];
  usedRecipeIds: string[];
}

export interface GeneratePlanResult {
  op: string;
  weekOf: string;
  validUntil: string;
  result:
    | { status: "draft"; planId: string; firstDraft: boolean }
    | { status: "skipped"; reason: string; planId: string };
  warnings: string[];
  plan: GeneratedPlan;
}

export type PlanEdit =
  | { op: "swapRecipe"; slot: MealSlot; recipeId: string | null }
  | { op: "addBackIngredient"; slot: MealSlot; ingredient: string }
  | {
    op: "addRecipe"; // extra dish in the slot (side, or per-member meal)
    slot: MealSlot;
    recipeId: string;
    memberIds?: string[]; // default: all structured members
    servings?: number; // default: 1 per member
  }
  | { op: "removeRecipe"; slot: MealSlot; entryIndex: number }; // 1-based; 0 = primary

export interface EditPlanResult {
  op: string;
  weekOf: string;
  validUntil: string;
  result: { status: "draft"; planId: string };
  warnings: string[];
  plan: GeneratedPlan;
}

// ---- onboarding / membership ----

export function createKitchen(input: {
  kitchenName: string;
  ownerName: string;
  bodyweightG: number;
  activity: ActivityLevel;
  maintenanceKcal: number;
}) {
  return callFn<
    { op: string; created: boolean; kitchenId: string; memberId: string }
  >("create-kitchen", input);
}

export interface RedeemInviteInput {
  code: string;
  name: string;
  claimMemberId?: string;
  createNew?: boolean;
}

export interface RedeemInviteResult {
  op: string;
  joined: boolean;
  claimed?: boolean;
  needsClaim?: boolean;
  kitchenId?: string;
  memberId?: string;
  candidates?: { memberId: string; name: string; role: string }[];
}

export function redeemInvite(input: RedeemInviteInput) {
  return callFn<RedeemInviteResult>("redeem-invite", input);
}

// ---- plan ----

export function generatePlan(
  kitchenId: string,
  weekOf: string = comingFridayUTC(),
  validUntil: string = addDaysISO(weekOf, 7),
) {
  return callFn<GeneratePlanResult>("generate-plan", {
    kitchenId,
    weekOf,
    validUntil,
  });
}

export function editPlan(kitchenId: string, weekOf: string, edit: PlanEdit) {
  return callFn<EditPlanResult>("edit-plan", { kitchenId, weekOf, edit });
}

// ---- recipe import ----

export interface ImportDraftIngredient {
  text: string;
  name: string;
  displayAmount: number | null;
  displayUnit: string;
  qtyCanonicalG: number;
  unit: "g" | "ml";
  ingredientId: string | null;
  ingredientName: string | null;
  confidence: number;
  suggestions: { id: string; name: string; score: number }[];
}

export interface ImportRecipeResult {
  op: string;
  draft: {
    title: string;
    servings: number;
    kind: "separable";
    eligibleSlots: MealSlot[];
    macros: { kcal: number; proteinG: number; carbG: number; fatG: number } | null;
    unitSystem: "imperial" | "metric";
    sourceUrl: string;
    ingredients: ImportDraftIngredient[];
    steps: string[];
  };
  warnings: string[];
}

export type ImportDraft = ImportRecipeResult["draft"];

export function importRecipe(url: string) {
  return callFn<ImportRecipeResult>("import-recipe", { url });
}

// ---- stateless engine (macro targets / maintenance suggestion) ----

export function suggestMaintenance(bodyweightG: number, activity: ActivityLevel) {
  return callFn<{ maintenanceKcal: number }>("engine", {
    op: "suggestMaintenance",
    input: { bodyweightG, activity },
  });
}

export interface VerifyRecipeResult {
  op: string;
  recipeId: string;
  servings: number;
  verification: {
    outcome:
      | "verified"
      | "discrepancy"
      | "computed"
      | "incomplete"
      | "no_ingredients";
    stamped: boolean;
    computed: Macros | null;
    stated: Macros | null;
  };
  warnings: string[];
}

export function verifyRecipe(recipeId: string) {
  return callFn<VerifyRecipeResult>("verify-recipe", { recipeId });
}

export interface ComputeMacrosInput {
  maintenanceKcal: number;
  phase: PhaseType;
  aggressiveness: number;
  protein:
    | { mode: "anchor"; bodyweightG: number }
    | { mode: "manual"; proteinG: number };
  carbFatRatio: { carb: number; fat: number };
}

export function computeMacros(input: ComputeMacrosInput) {
  return callFn<{ targets: Macros; warnings: string[] }>("engine", {
    op: "computeMacros",
    input,
  });
}
