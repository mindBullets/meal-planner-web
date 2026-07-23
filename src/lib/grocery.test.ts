import { describe, expect, it } from "vitest";
import { displayQty, groceryLineKey } from "./grocery";
import type { GroceryLineItem } from "./types";

function line(p: Partial<GroceryLineItem>): GroceryLineItem {
  return {
    ingredient: "Flour",
    ingredientId: null,
    qtyCanonical: 100,
    unit: "g",
    fromRecipes: [],
    ...p,
  };
}

describe("groceryLineKey", () => {
  it("keys by catalog id when present", () => {
    expect(groceryLineKey(line({ ingredientId: "abc", unit: "g" }))).toBe(
      "id:abc|g",
    );
  });

  it("keys by normalized (trim + lowercase) name when there is no id", () => {
    expect(
      groceryLineKey(
        line({ ingredient: "  Olive Oil  ", ingredientId: null, unit: "ml" }),
      ),
    ).toBe("name:olive oil|ml");
  });

  it("g and ml never collide for the same ingredient", () => {
    const g = groceryLineKey(line({ ingredientId: "x", unit: "g" }));
    const ml = groceryLineKey(line({ ingredientId: "x", unit: "ml" }));
    expect(g).not.toBe(ml);
  });

  it("id-keyed and name-keyed lines don't collide", () => {
    const byId = groceryLineKey(line({ ingredientId: "flour" }));
    const byName = groceryLineKey(line({ ingredient: "flour", ingredientId: null }));
    expect(byId).not.toBe(byName);
  });
});

describe("displayQty", () => {
  it("keeps the entered count for a count-unit custom item, ignoring the toggle", () => {
    const l = line({
      ingredient: "Lemons",
      qtyCanonical: 200, // nominal grams (2 × 100)
      unit: "g",
      custom: true,
      displayUnit: "piece",
      displayAmount: 2,
    });
    expect(displayQty(l, "metric")).toEqual({ amount: 2, unit: "piece" });
    expect(displayQty(l, "imperial")).toEqual({ amount: 2, unit: "piece" });
  });

  it("converts a weight line to the chosen unit system", () => {
    const l = line({ qtyCanonical: 1000, unit: "g" });
    expect(displayQty(l, "metric")).toEqual({ amount: 1000, unit: "g" });
    const imp = displayQty(l, "imperial");
    expect(imp.unit).toBe("lb");
    expect(imp.amount).toBeCloseTo(2.2046, 3);
  });

  it("ignores a stray displayUnit without a displayAmount", () => {
    const l = line({ qtyCanonical: 500, unit: "g", displayUnit: "piece" });
    // no displayAmount → falls back to the system conversion
    expect(displayQty(l, "metric")).toEqual({ amount: 500, unit: "g" });
  });
});
