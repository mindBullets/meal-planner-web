// Turning recipe-form ingredient rows into recipe_ingredient payloads.
// Pure (no supabase) so the save semantics are unit-testable. The rule that
// matters: a row the user filled in is NEVER silently dropped — unmatched
// rows save with a null catalog link, half-filled rows block with an error.

import { toCanonical } from "./units";
import type { NewRecipeIngredient } from "./data";

export interface IngredientRowInput {
  ingredientId: string | null;
  name: string;
  amount: string; // raw form input
  unit: string;
  plated: boolean; // portioned per-person vs shared batch
}

export type RowStatus =
  | "empty" // no name — a blank row, droppable
  | "needs-amount" // named but no positive amount — blocks save
  | "unmatched" // saveable, but no catalog link (no grocery/allergy)
  | "matched";

export function posNum(s: string): number {
  const n = parseFloat(s);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export function rowStatus(r: IngredientRowInput): RowStatus {
  if (!r.name.trim()) return "empty";
  if (posNum(r.amount) <= 0) return "needs-amount";
  return r.ingredientId ? "matched" : "unmatched";
}

export type BuildRowsResult =
  | { ok: true; ingredients: NewRecipeIngredient[] }
  | { ok: false; error: string };

/** Build the save payload. Blank rows are dropped; a named row without an
 *  amount is an error (never a silent drop); unmatched rows are preserved
 *  with ingredientId null — the DB and grocery key both support that. */
export function buildIngredientRows(
  rows: IngredientRowInput[],
): BuildRowsResult {
  const half = rows.find((r) => rowStatus(r) === "needs-amount");
  if (half) {
    return {
      ok: false,
      error:
        `“${half.name.trim()}” needs an amount — set one or remove the row (✕).`,
    };
  }
  const kept = rows.filter((r) => rowStatus(r) !== "empty");
  if (kept.length === 0) {
    return {
      ok: false,
      error:
        "Add at least one ingredient: search, pick it from the list, and set an amount.",
    };
  }
  const ingredients = kept.map((r): NewRecipeIngredient => {
    const amt = posNum(r.amount);
    const c = toCanonical(amt, r.unit);
    return {
      ingredientId: r.ingredientId,
      name: r.name.trim(),
      qtyCanonical: c.qty,
      unit: c.unit,
      role: "structural",
      displayAmount: amt,
      displayUnit: r.unit,
      plated: r.plated,
    };
  });
  return { ok: true, ingredients };
}
