// Soft plausibility checks for recipe nutrition entered by hand or imported.
// These are NUDGES, never blocks — entry conventions vary — but they catch the
// two silent failure modes that quietly wreck the planner: macros that don't add
// up, and per-serving vs whole-recipe confusion. See BUILD_SPEC §8 "B3".

export interface MacroCheckInput {
  kcal: number; // per serving, as entered
  proteinG: number;
  carbG: number;
  fatG: number;
}

const KCAL = { protein: 4, carb: 4, fat: 9 } as const;

/** Warnings about per-serving macros (empty = looks fine). Assumes the values are
 *  meant to be PER SERVING (the app's convention). Callers pass 0 for blanks. */
export function checkMacroPlausibility(m: MacroCheckInput): string[] {
  const out: string[] = [];
  const { kcal, proteinG, carbG, fatG } = m;
  if (!(kcal > 0)) return out; // the no-macros case is surfaced separately

  // Atwater: 4·P + 4·C + 9·F should land near the stated calories. Only meaningful
  // once ALL THREE macros are present — a partial set (e.g. calories + protein
  // only, or mid-entry) always undershoots the sum and would cry wolf on correct
  // input. Blanks arrive here as 0, so require every field > 0.
  if (proteinG > 0 && carbG > 0 && fatG > 0) {
    const atwater = KCAL.protein * proteinG + KCAL.carb * carbG + KCAL.fat * fatG;
    const diff = Math.abs(kcal - atwater);
    const rel = diff / Math.max(kcal, atwater);
    if (diff > 50 && rel > 0.25) {
      out.push(
        `Calories (${Math.round(kcal)}) don't line up with protein/carb/fat ` +
          `(≈${Math.round(atwater)} kcal from 4·P + 4·C + 9·F) — double-check the numbers.`,
      );
    }
  }

  // Per-serving sanity band. A real single serving is roughly 50–1800 kcal;
  // outside that usually means whole-recipe totals landed in a per-serving field.
  if (kcal < 50) {
    out.push(
      `Only ${Math.round(kcal)} kcal per serving — if these are whole-recipe ` +
        `totals, divide them by the number of servings.`,
    );
  } else if (kcal > 1800) {
    out.push(
      `${Math.round(kcal)} kcal per serving is high — make sure this is per ` +
        `serving, not the whole recipe.`,
    );
  }
  return out;
}
