import { describe, expect, it } from "vitest";
import { groceryLineKey } from "./grocery";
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
