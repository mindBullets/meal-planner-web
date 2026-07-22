import { describe, expect, it } from "vitest";
import { deriveTargets, fromStoredColumns, kcalOf, toStoredColumns } from "./macroMath";
import type { PhaseType } from "./types";

describe("macroMath", () => {
  it("kcal is derived: 4P + 4C + 9F", () => {
    expect(kcalOf({ proteinG: 185, carbG: 190, fatG: 58 })).toBe(2022);
    expect(kcalOf({ proteinG: 0, carbG: 0, fatG: 0 })).toBe(0);
  });

  const cases: [number, number, number, PhaseType, number][] = [
    [185, 190, 58, "cut", 2],
    [150, 200, 60, "maintain", 2],
    [200, 300, 80, "bulk", 3],
    [120, 0, 70, "cut", 3], // zero-carb
    [180, 250, 0, "maintain", 1], // zero-fat
    [95, 130, 41, "cut", 1],
  ];

  it.each(cases)(
    "round-trips P%i C%i F%i (%s/%i) through the stored columns",
    (p, c, f, phase, agg) => {
      const cols = toStoredColumns({ proteinG: p, carbG: c, fatG: f }, phase, agg);
      const back = fromStoredColumns({
        maintenance_kcal: cols.maintenance_kcal,
        phase,
        aggressiveness: agg,
        protein_ratio: cols.protein_ratio,
        carb_ratio: cols.carb_ratio,
        fat_ratio: cols.fat_ratio,
      });
      expect(back).toEqual({ proteinG: p, carbG: c, fatG: f });
    },
  );

  it("deriveTargets matches the deployed server for both modes", () => {
    // Pat (manual, verified live): typed P150 C200 F60 → server derived these.
    const pat = {
      plan_mode: "structured",
      maintenance_kcal: 1940,
      phase: "maintain" as const,
      aggressiveness: 2,
      protein_anchor_mode: "manual",
      protein_ratio: 600 / 1940,
      carb_ratio: 800 / 1340,
      fat_ratio: 540 / 1340,
      bodyweight_g: 58967,
    };
    expect(deriveTargets(pat)).toEqual({
      kcal: 1940,
      proteinG: 150,
      carbG: 200,
      fatG: 60,
    });
    // Sam (anchor, verified live): 81646 g, 3000 kcal, bulk/moderate, 50/50.
    const sam = {
      plan_mode: "structured",
      maintenance_kcal: 3000,
      phase: "bulk" as const,
      aggressiveness: 2,
      protein_anchor_mode: "anchor",
      protein_ratio: null,
      carb_ratio: 0.5,
      fat_ratio: 0.5,
      bodyweight_g: 81646,
    };
    expect(deriveTargets(sam)).toEqual({
      kcal: 3300,
      proteinG: 198,
      carbG: 314,
      fatG: 139,
    });
    // Flexible member → no targets.
    expect(deriveTargets({ ...sam, plan_mode: "flexible" })).toBeNull();
  });

  it("returns null for members without manual columns", () => {
    expect(
      fromStoredColumns({
        maintenance_kcal: 2400,
        phase: "maintain",
        aggressiveness: 2,
        protein_ratio: null,
        carb_ratio: 0.5,
        fat_ratio: 0.5,
      }),
    ).toBeNull();
  });
});
