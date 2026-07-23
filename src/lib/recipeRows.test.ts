import { describe, expect, it } from "vitest";
import {
  buildIngredientRows,
  type IngredientRowInput,
  rowStatus,
} from "./recipeRows";

function row(patch: Partial<IngredientRowInput>): IngredientRowInput {
  return {
    ingredientId: null,
    name: "",
    amount: "",
    unit: "g",
    plated: true,
    ...patch,
  };
}

describe("rowStatus", () => {
  it("classifies a blank row as empty", () => {
    expect(rowStatus(row({}))).toBe("empty");
    expect(rowStatus(row({ name: "   " }))).toBe("empty");
  });

  it("treats an amount-only row as empty (no name to preserve)", () => {
    expect(rowStatus(row({ amount: "3" }))).toBe("empty");
  });

  it("flags a named row without a positive amount", () => {
    expect(rowStatus(row({ name: "carrots" }))).toBe("needs-amount");
    expect(rowStatus(row({ name: "carrots", amount: "0" }))).toBe(
      "needs-amount",
    );
    expect(rowStatus(row({ name: "carrots", amount: "-2" }))).toBe(
      "needs-amount",
    );
  });

  it("distinguishes matched from unmatched filled rows", () => {
    expect(rowStatus(row({ name: "carrots", amount: "2" }))).toBe("unmatched");
    expect(
      rowStatus(row({ ingredientId: "abc", name: "carrots", amount: "2" })),
    ).toBe("matched");
  });
});

describe("buildIngredientRows", () => {
  it("errors when no row has content", () => {
    const r = buildIngredientRows([row({}), row({ amount: "5" })]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/at least one ingredient/i);
  });

  it("blocks (not drops) a named row that lacks an amount", () => {
    const r = buildIngredientRows([
      row({ ingredientId: "abc", name: "lentils", amount: "200" }),
      row({ name: "cumin" }),
    ]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain("cumin");
  });

  it("preserves unmatched rows with a null catalog link", () => {
    const r = buildIngredientRows([
      row({ name: "fire-roasted tomatoes", amount: "1", unit: "can" }),
    ]);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.ingredients).toHaveLength(1);
      expect(r.ingredients[0].ingredientId).toBeNull();
      expect(r.ingredients[0].name).toBe("fire-roasted tomatoes");
    }
  });

  it("keeps matched and unmatched rows in form order, drops blanks", () => {
    const r = buildIngredientRows([
      row({ ingredientId: "id1", name: "lentils", amount: "200" }),
      row({}),
      row({ name: "vegetable broth", amount: "4", unit: "cup" }),
    ]);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.ingredients.map((g) => g.name)).toEqual([
        "lentils",
        "vegetable broth",
      ]);
      expect(r.ingredients.map((g) => g.ingredientId)).toEqual(["id1", null]);
    }
  });

  it("carries the plated flag through to the payload", () => {
    const r = buildIngredientRows([
      row({ ingredientId: "id1", name: "chicken", amount: "500", plated: true }),
      row({ ingredientId: "id2", name: "cumin", amount: "6", plated: false }),
    ]);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.ingredients.map((g) => g.plated)).toEqual([true, false]);
    }
  });

  it("converts to canonical units and keeps the display pair", () => {
    const r = buildIngredientRows([
      row({ ingredientId: "id1", name: "broth", amount: "2", unit: "cup" }),
    ]);
    expect(r.ok).toBe(true);
    if (r.ok) {
      const g = r.ingredients[0];
      expect(g.unit).toBe("ml");
      expect(g.qtyCanonical).toBeCloseTo(473.176, 2);
      expect(g.displayAmount).toBe(2);
      expect(g.displayUnit).toBe("cup");
    }
  });
});
