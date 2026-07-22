// ============================================================================
// macroMath.ts — macro-first target math, kept bit-identical to the server.
//
// The plan generator re-derives every member's daily target from member COLUMNS
// (maintenance_kcal, phase, aggressiveness, protein_anchor_mode, *_ratio) via
// supabase/functions/_shared/engine.ts + generate-plan/load.ts. The macro-first
// editor therefore BACK-SOLVES those columns from the grams the user typed, so
// the server reconstructs exactly the entered numbers:
//   - target kcal T = 4P + 4C + 9F           (calories are an OUTPUT)
//   - maintenance_kcal = round(T / phaseFactor)   (phase stays meaningful)
//   - protein_anchor_mode = 'manual', protein_ratio = 4P / T  (energy share —
//     there is no dedicated grams column; load.ts resolves grams back out)
//   - carb_ratio / fat_ratio = energy shares of the remainder
// ============================================================================

import type { Macros, PhaseType } from "./types";

export const KCAL_PER_G = { protein: 4, carb: 4, fat: 9 } as const;

/** Mirrors engine.ts PHASE_FACTORS — the table IS the spec (PRD: cut −10/−20/−25 %,
 *  bulk +5/+10/+15 %). Keep in lockstep with the server. */
export const PHASE_FACTORS: Record<PhaseType, Record<number, number>> = {
  cut: { 1: 0.90, 2: 0.80, 3: 0.75 },
  maintain: { 1: 1.0, 2: 1.0, 3: 1.0 },
  bulk: { 1: 1.05, 2: 1.10, 3: 1.15 },
};

export interface MacroGrams {
  proteinG: number;
  carbG: number;
  fatG: number;
}

/** Calories are arithmetic, not an input: 4P + 4C + 9F. */
export function kcalOf(g: MacroGrams): number {
  return Math.round(
    g.proteinG * KCAL_PER_G.protein + g.carbG * KCAL_PER_G.carb +
      g.fatG * KCAL_PER_G.fat,
  );
}

export interface StoredTargetColumns {
  maintenance_kcal: number;
  protein_anchor_mode: "manual";
  protein_ratio: number;
  carb_ratio: number;
  fat_ratio: number;
}

/** Back-solve the member columns that make the server derive exactly `g`. */
export function toStoredColumns(
  g: MacroGrams,
  phase: PhaseType,
  aggressiveness: number,
): StoredTargetColumns {
  const T = kcalOf(g);
  const factor = PHASE_FACTORS[phase][aggressiveness] ?? 1;
  const carbKcal = g.carbG * KCAL_PER_G.carb;
  const fatKcal = g.fatG * KCAL_PER_G.fat;
  const remainder = carbKcal + fatKcal;
  return {
    maintenance_kcal: Math.round(T / factor),
    protein_anchor_mode: "manual",
    protein_ratio: T > 0 ? (g.proteinG * KCAL_PER_G.protein) / T : 0,
    carb_ratio: remainder > 0 ? carbKcal / remainder : 0.5,
    fat_ratio: remainder > 0 ? fatKcal / remainder : 0.5,
  };
}

/** Mirrors engine.ts PROTEIN_G_PER_LB — anchor-mode grams per lb bodyweight. */
const PROTEIN_G_PER_LB: Record<PhaseType, number> = {
  cut: 1.0,
  maintain: 1.0,
  bulk: 1.1,
};
const G_PER_LB = 453.59237;

/** Derive a member's daily targets from their columns, both modes — the same
 *  math the server's resolveTarget runs, for read-only display (member list).
 *  Returns null for flexible members / missing basis. */
export function deriveTargets(m: {
  plan_mode: string;
  maintenance_kcal: number | null;
  phase: PhaseType | null;
  aggressiveness: number | null;
  protein_anchor_mode: string | null;
  protein_ratio: number | null;
  carb_ratio: number | null;
  fat_ratio: number | null;
  bodyweight_g: number | null;
}): Macros | null {
  if (m.plan_mode !== "structured" || !m.maintenance_kcal) return null;
  const phase = m.phase ?? "maintain";
  const factor = PHASE_FACTORS[phase][m.aggressiveness ?? 2] ?? 1;
  const kcal = Math.round(m.maintenance_kcal * factor);
  let proteinG: number;
  if (
    m.protein_anchor_mode === "manual" && m.protein_ratio != null &&
    m.protein_ratio > 0 && m.protein_ratio <= 1
  ) {
    proteinG = Math.round((m.protein_ratio * kcal) / KCAL_PER_G.protein);
  } else if (m.bodyweight_g && m.bodyweight_g > 0) {
    proteinG = Math.round((m.bodyweight_g / G_PER_LB) * PROTEIN_G_PER_LB[phase]);
  } else {
    return null;
  }
  const carb = m.carb_ratio ?? 0.5;
  const fat = m.fat_ratio ?? 0.5;
  const sum = carb + fat;
  const carbShare = sum > 0 ? carb / sum : 0.5;
  const fatShare = sum > 0 ? fat / sum : 0.5;
  const remaining = Math.max(0, kcal - proteinG * KCAL_PER_G.protein);
  return {
    kcal,
    proteinG,
    carbG: Math.round((remaining * carbShare) / KCAL_PER_G.carb),
    fatG: Math.round((remaining * fatShare) / KCAL_PER_G.fat),
  };
}

/** Reconstruct the grams a manual-mode member's columns encode (page prefill).
 *  Same order of operations and rounding as engine.ts computeAdultTargets. */
export function fromStoredColumns(m: {
  maintenance_kcal: number | null;
  phase: PhaseType | null;
  aggressiveness: number | null;
  protein_ratio: number | null;
  carb_ratio: number | null;
  fat_ratio: number | null;
}): MacroGrams | null {
  if (!m.maintenance_kcal || !m.protein_ratio || m.protein_ratio <= 0) {
    return null;
  }
  const factor =
    PHASE_FACTORS[m.phase ?? "maintain"][m.aggressiveness ?? 2] ?? 1;
  const adjusted = Math.round(m.maintenance_kcal * factor);
  const proteinG = Math.round((m.protein_ratio * adjusted) / KCAL_PER_G.protein);
  const carb = m.carb_ratio ?? 0.5;
  const fat = m.fat_ratio ?? 0.5;
  const sum = carb + fat;
  const carbShare = sum > 0 ? carb / sum : 0.5;
  const fatShare = sum > 0 ? fat / sum : 0.5;
  const remaining = Math.max(0, adjusted - proteinG * KCAL_PER_G.protein);
  return {
    proteinG,
    carbG: Math.round((remaining * carbShare) / KCAL_PER_G.carb),
    fatG: Math.round((remaining * fatShare) / KCAL_PER_G.fat),
  };
}
