import { describe, expect, it } from "vitest";
import { fromStoredColumns, kcalOf, toStoredColumns } from "./macroMath";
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
