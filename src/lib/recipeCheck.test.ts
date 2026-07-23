import { describe, expect, it } from "vitest";
import { checkMacroPlausibility } from "./recipeCheck";

describe("checkMacroPlausibility", () => {
  it("passes a consistent, sane per-serving macro set", () => {
    // 40P + 45C + 15F → 4·40 + 4·45 + 9·15 = 475 kcal
    expect(
      checkMacroPlausibility({ kcal: 475, proteinG: 40, carbG: 45, fatG: 15 }),
    ).toEqual([]);
  });

  it("returns nothing when calories are blank/zero (handled elsewhere)", () => {
    expect(
      checkMacroPlausibility({ kcal: 0, proteinG: 0, carbG: 0, fatG: 0 }),
    ).toEqual([]);
  });

  it("flags calories that don't match protein/carb/fat (Atwater)", () => {
    // 40P+45C+15F ≈ 475 kcal, but stated 900 → >25% and >50 kcal off
    const w = checkMacroPlausibility({
      kcal: 900,
      proteinG: 40,
      carbG: 45,
      fatG: 15,
    });
    expect(w.some((m) => /don't line up/.test(m))).toBe(true);
  });

  it("tolerates small rounding-scale gaps", () => {
    // atwater = 475; stated 500 → diff 25 (<50) → no warning
    expect(
      checkMacroPlausibility({ kcal: 500, proteinG: 40, carbG: 45, fatG: 15 }),
    ).toEqual([]);
  });

  it("skips Atwater when only calories are provided", () => {
    // no P/C/F to check against, and 600 is in the sane band
    expect(
      checkMacroPlausibility({ kcal: 600, proteinG: 0, carbG: 0, fatG: 0 }),
    ).toEqual([]);
  });

  it("does NOT cry wolf on partial macro entry (calories + protein only)", () => {
    // Common tracker pattern; 480 kcal is in-band and carbs/fat unknown (0), so
    // the Atwater sum would spuriously undershoot — it must stay quiet.
    expect(
      checkMacroPlausibility({ kcal: 480, proteinG: 40, carbG: 0, fatG: 0 }),
    ).toEqual([]);
    // …and mid-entry (calories + protein + carbs, fat still blank) stays quiet too.
    expect(
      checkMacroPlausibility({ kcal: 500, proteinG: 40, carbG: 45, fatG: 0 }),
    ).toEqual([]);
  });

  it("flags an implausibly low per-serving calorie count", () => {
    const w = checkMacroPlausibility({ kcal: 20, proteinG: 1, carbG: 3, fatG: 0 });
    expect(w.some((m) => /per serving/.test(m))).toBe(true);
  });

  it("flags an implausibly high per-serving calorie count", () => {
    // 200P+200C+80F = 2320, self-consistent but too big for one serving
    const w = checkMacroPlausibility({
      kcal: 2320,
      proteinG: 200,
      carbG: 200,
      fatG: 80,
    });
    expect(w.some((m) => /high/.test(m))).toBe(true);
  });
});
