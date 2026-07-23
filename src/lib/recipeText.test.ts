import { describe, expect, it } from "vitest";
import {
  groupIngredients,
  looksLikeNytPdf,
  parseIngredient,
  parseNytPdf,
} from "./recipeText";
import type { PdfItem } from "./pdf";

const item = (
  x: number,
  y: number,
  text: string,
  w = 60,
  page = 1,
): PdfItem => ({ x, y, w, page, text });

// A faithful fixture from the ACTUAL curry PDF geometry: two columns share y
// baselines (INGREDIENTS/PREPARATION at y=587; the first ingredient and "Step 1"
// at y=559), which is exactly what broke the flat parser.
const CURRY_ITEMS: PdfItem[] = [
  item(36, 712, "Japanese Ground Beef Curry", 200),
  item(36, 689, "By Amelia Rampe", 90),
  item(36, 629, "Yield", 40),
  item(109, 629, "4 to 6 servings", 80),
  item(36, 586.6, "INGREDIENTS", 90), // non-integer y exercises the rounding fix
  item(236, 586.6, "PREPARATION", 90), // same y, right column
  item(36, 559, "2 tablespoons sunflower, safflower", 180),
  item(236, 559, "Step 1", 40), // same y, right column
  item(236, 542, "Heat a large skillet over medium-high. Add the oil.", 300),
  item(36, 540, "or canola oil", 70), // wraps the oil line (left column)
  item(36, 513, "1 pound ground beef", 120),
  item(36, 485, "Salt and pepper", 90),
  item(36, 402, "1 (1-inch) piece fresh ginger,", 170),
  item(36, 382, "peeled and minced", 100),
  item(236, 444, "Step 2", 40),
  item(236, 427, "Stir and push the beef to one side.", 300),
  item(36, 175, "¾", 11),
  item(51, 175, "cup frozen peas", 90),
  // ABOUT lives on page 2 — must NOT be read as ingredients
  item(36, 718, "ABOUT THIS RECIPE", 130, 2),
  item(36, 692, "This one-skillet Japanese curry combines beef.", 400, 2),
];

describe("looksLikeNytPdf (guards against silent garbage on non-NYT PDFs)", () => {
  it("recognises a real NYT export (has INGREDIENTS + PREPARATION headers)", () => {
    expect(looksLikeNytPdf(CURRY_ITEMS)).toBe(true);
  });

  it("rejects a PDF missing the column headers (e.g. AllRecipes/a plain doc)", () => {
    const notNyt: PdfItem[] = [
      item(72, 700, "Grandma's Chili"),
      item(72, 660, "1 lb ground beef"),
      item(72, 640, "2 cans kidney beans"),
      item(72, 600, "Brown the beef, then simmer everything for an hour."),
    ];
    expect(looksLikeNytPdf(notNyt)).toBe(false);
  });

  it("requires BOTH headers (ingredients-only is not enough)", () => {
    expect(looksLikeNytPdf([item(36, 586, "INGREDIENTS")])).toBe(false);
  });
});

describe("parseNytPdf (real NYT two-column geometry)", () => {
  const d = parseNytPdf(CURRY_ITEMS);
  const names = d.ingredients.map((i) => i.name);
  const blob = JSON.stringify(d.ingredients);

  it("pulls the title and yield", () => {
    expect(d.title).toBe("Japanese Ground Beef Curry");
    expect(d.servings).toBe(4);
  });

  it("keeps columns separate — no step/marker text leaks into ingredients", () => {
    expect(names).not.toContain("INGREDIENTS");
    expect(blob).not.toContain("PREPARATION");
    expect(blob).not.toContain("Step ");
    expect(blob).not.toContain("Heat a large");
  });

  it("does not read the page-2 ABOUT blurb as an ingredient", () => {
    expect(blob).not.toContain("ABOUT");
    expect(blob).not.toContain("one-skillet");
  });

  it("parses each ingredient's amount + unit and rejoins wraps", () => {
    const oil = d.ingredients.find((i) => i.name.includes("oil"));
    expect(oil?.displayAmount).toBe(2);
    expect(oil?.displayUnit).toBe("tbsp");
    expect(oil?.name).toContain("canola oil"); // wrapped line rejoined

    const beef = d.ingredients.find((i) => i.name.includes("ground beef"));
    expect(beef?.displayAmount).toBe(1);
    expect(beef?.displayUnit).toBe("lb");

    const peas = d.ingredients.find((i) => i.name.includes("peas"));
    expect(peas?.displayAmount).toBeCloseTo(0.75, 5); // ¾ → 0.75
    expect(peas?.displayUnit).toBe("cup");

    const ginger = d.ingredients.find((i) => i.name.includes("ginger"));
    expect(ginger?.name).toContain("peeled and minced");
  });

  it("handles a no-amount line", () => {
    const salt = names.find((n) => n.toLowerCase().startsWith("salt"));
    expect(salt).toBeTruthy();
    const s = d.ingredients.find((i) => i.name === salt);
    expect(s?.displayAmount).toBeNull();
  });

  it("splits steps", () => {
    expect(d.steps.length).toBe(2);
    expect(d.steps[0]).toContain("Heat a large skillet");
  });
});

// The full real left-column ingredient lines (ascii fractions), top→bottom.
const CURRY_LINES = [
  "2 tablespoons sunflower, safflower",
  "or canola oil",
  "1 pound ground beef",
  "Salt and pepper",
  "1 large yellow onion, chopped",
  "1 large garlic clove, minced",
  "1 (1-inch) piece fresh ginger,",
  "peeled and minced",
  "1 large carrot, peeled and chopped",
  "into 1/3-inch pieces",
  "1 large russet potato, peeled and",
  "chopped into 1/2-inch pieces",
  "1 (3.2-ounce) package Japanese",
  "curry roux bricks (preferably",
  "medium-hot S&B Golden",
  "Curry)",
  "3/4 cup frozen peas",
  "Cooked rice, udon or lo mein",
  "noodles, for serving",
];

describe("groupIngredients (paren-aware boundary)", () => {
  const groups = groupIngredients(CURRY_LINES);

  it("collapses 19 wrapped lines into 11 ingredients", () => {
    expect(groups.length).toBe(11);
  });

  it("keeps a capitalized paren-continuation attached", () => {
    // "…S&B Golden Curry)" stays part of the roux-bricks ingredient
    const roux = groups.find((g) => g.includes("roux bricks"));
    expect(roux).toContain("Curry)");
    expect(groups.some((g) => g === "Curry)")).toBe(false);
  });

  it("starts a new ingredient on 'Salt' and 'Cooked'", () => {
    expect(groups).toContain("Salt and pepper");
    expect(groups.some((g) => g.startsWith("Cooked rice"))).toBe(true);
  });
});

describe("parseIngredient", () => {
  it("skips descriptors and parentheticals to find the unit", () => {
    expect(parseIngredient("1 large yellow onion, chopped").displayUnit).toBe("");
    const g = parseIngredient("1 (1-inch) piece fresh ginger, peeled");
    expect(g.displayUnit).toBe("piece");
    expect(g.name).toBe("fresh ginger, peeled");
  });

  it("reads a leading mixed number", () => {
    expect(parseIngredient("1 1/2 cups flour").displayAmount).toBeCloseTo(1.5, 5);
    expect(parseIngredient("1 1/2 cups flour").displayUnit).toBe("cup");
  });
});
