import { describe, expect, it } from "vitest";
import { parseRecipeText } from "./recipeText";

// A faithful excerpt of the actual pypdf-extracted text from a NYT Cooking PDF
// (two-column layout → title/yield appear after the steps in the text stream).
const CURRY = `INGREDIENTS
2 tablespoons sunflower, safflower
or canola oil
1 pound ground beef
Salt and pepper
1 large yellow onion, chopped
1 (1-inch) piece fresh ginger,
peeled and minced
¾ cup frozen peas
PREPARATION
Step 1
Heat a large skillet over medium-high. Add the oil and the beef.
Step 2
Stir and push the beef to one side of the skillet.
Step 3
Stir in the carrots and potato and cook.
Japanese Ground Beef CurryBy Amelia Rampe
Total Time50 minutes
Yield 4 to 6 servings
ABOUT THIS RECIPE
This one-skillet Japanese curry combines ground beef and potatoes.`;

describe("parseRecipeText (NYT-style PDF text)", () => {
  const d = parseRecipeText(CURRY);

  it("pulls the title from the byline", () => {
    expect(d.title).toBe("Japanese Ground Beef Curry");
  });

  it("reads the yield as servings", () => {
    expect(d.servings).toBe(4);
  });

  it("parses amount + unit and rejoins a wrapped line", () => {
    const oil = d.ingredients.find((i) => i.name.includes("oil"));
    expect(oil?.displayAmount).toBe(2);
    expect(oil?.displayUnit).toBe("tbsp");
    expect(oil?.name).toContain("canola oil"); // continuation line rejoined

    const beef = d.ingredients.find((i) => i.name.includes("ground beef"));
    expect(beef?.displayAmount).toBe(1);
    expect(beef?.displayUnit).toBe("lb");
  });

  it("handles a no-amount line", () => {
    const salt = d.ingredients.find((i) =>
      i.name.toLowerCase().startsWith("salt")
    );
    expect(salt?.displayAmount).toBeNull();
  });

  it("handles a unicode fraction + unit", () => {
    const peas = d.ingredients.find((i) => i.name.includes("peas"));
    expect(peas?.displayAmount).toBeCloseTo(0.75, 5);
    expect(peas?.displayUnit).toBe("cup");
  });

  it("splits the steps", () => {
    expect(d.steps.length).toBe(3);
    expect(d.steps[0]).toContain("Heat a large skillet");
  });

  it("leaves macros null and slots empty for the human to fill", () => {
    expect(d.macros).toBeNull();
    expect(d.eligibleSlots).toEqual([]);
    expect(d.kind).toBe("separable");
  });
});
