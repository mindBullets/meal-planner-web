import { describe, expect, it } from "vitest";
import {
  convert,
  displayMeasure,
  formatAmount,
  toCanonical,
  unitLabel,
} from "./units";

describe("toCanonical", () => {
  it("maps weight units to grams", () => {
    expect(toCanonical(1, "kg")).toEqual({ qty: 1000, unit: "g" });
    expect(toCanonical(1, "lb")).toEqual({ qty: 453.592, unit: "g" });
    expect(toCanonical(2, "g")).toEqual({ qty: 2, unit: "g" });
  });

  it("maps volume units to millilitres", () => {
    expect(toCanonical(1, "cup")).toEqual({ qty: 236.588, unit: "ml" });
    expect(toCanonical(1, "l")).toEqual({ qty: 1000, unit: "ml" });
  });

  it("maps count units to nominal grams", () => {
    expect(toCanonical(1, "clove")).toEqual({ qty: 5, unit: "g" });
    expect(toCanonical(2, "can")).toEqual({ qty: 800, unit: "g" });
  });

  it("falls back to grams for an unknown unit", () => {
    expect(toCanonical(3, "handful")).toEqual({ qty: 3, unit: "g" });
  });

  it("maps imperial volume units (floz, tsp)", () => {
    expect(toCanonical(1, "floz").unit).toBe("ml");
    expect(toCanonical(1, "floz").qty).toBeCloseTo(29.5735, 4);
    expect(toCanonical(2, "tsp").qty).toBeCloseTo(9.85784, 4);
  });
});

describe("convert", () => {
  it("leaves a value in its own system unchanged", () => {
    expect(convert(1000, "g", "metric")).toEqual({ amount: 1000, unit: "g" });
  });

  it("converts grams to the best imperial weight unit", () => {
    expect(convert(453.592, "g", "imperial")).toEqual({ amount: 1, unit: "lb" });
  });

  it("never converts count units", () => {
    expect(convert(5, "clove", "imperial")).toEqual({ amount: 5, unit: "clove" });
  });

  it("count units are returned unchanged in either system", () => {
    expect(convert(3, "can", "metric")).toEqual({ amount: 3, unit: "can" });
    expect(convert(2, "slice", "imperial")).toEqual({ amount: 2, unit: "slice" });
  });

  it("round-trips lb → g → lb", () => {
    const g = toCanonical(2, "lb"); // { qty: 907.184, unit: "g" }
    const back = convert(g.qty, g.unit, "imperial");
    expect(back.unit).toBe("lb");
    expect(back.amount).toBeCloseTo(2, 5);
  });
});

describe("convert bestUnit thresholds", () => {
  it("buckets ml into imperial volume units at the boundaries", () => {
    expect(convert(236, "ml", "imperial").unit).toBe("cup");
    expect(convert(30, "ml", "imperial").unit).toBe("floz");
    expect(convert(15, "ml", "imperial").unit).toBe("tbsp");
    expect(convert(14, "ml", "imperial").unit).toBe("tsp");
  });

  it("buckets a heavy imperial weight into kg when converting to metric", () => {
    expect(convert(3, "lb", "metric").unit).toBe("kg"); // ~1360 g ≥ 1000
    expect(convert(1, "lb", "metric").unit).toBe("g"); // ~454 g < 1000
  });

  it("leaves same-system values unchanged (no re-bucketing g→kg)", () => {
    expect(convert(1500, "g", "metric")).toEqual({ amount: 1500, unit: "g" });
    expect(convert(1500, "ml", "metric")).toEqual({ amount: 1500, unit: "ml" });
  });
});

describe("formatAmount", () => {
  it("drops a trailing .0 and rounds to 2 dp", () => {
    expect(formatAmount(1)).toBe("1");
    expect(formatAmount(1.0)).toBe("1");
    expect(formatAmount(1.65)).toBe("1.65");
    expect(formatAmount(2.20462)).toBe("2.2");
  });

  it("handles zero and large values", () => {
    expect(formatAmount(0)).toBe("0");
    expect(formatAmount(1000)).toBe("1000");
    expect(formatAmount(1234.5)).toBe("1234.5");
  });
});

describe("displayMeasure / unitLabel", () => {
  it("renders an amount in the requested system", () => {
    expect(displayMeasure(453.592, "g", "imperial")).toBe("1 lb");
    expect(displayMeasure(1000, "ml", "metric")).toBe("1000 ml");
  });

  it("pretty-prints fl oz", () => {
    expect(unitLabel("floz")).toBe("fl oz");
    expect(unitLabel("g")).toBe("g");
  });
});
