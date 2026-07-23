// ============================================================================
// recipeText.ts — parse a NYT Cooking PDF export into a review-ready draft.
//
// NYT PDFs are a fixed two-column layout: a left column (x≈36) with the header
// (title / Total Time / Yield), the INGREDIENTS list, and an ABOUT blurb; and a
// right column (x≈236) with PREPARATION steps. A flat text dump interleaves the
// columns and destroys line structure, so we work from POSITIONED items:
//   1. split items into columns by x (boundary = midpoint of the INGREDIENTS and
//      PREPARATION header x's),
//   2. rebuild visual lines per column by grouping items with the same y,
//   3. group left-column lines into ingredients (a new ingredient starts on a
//      quantity or a capitalized word at paren-depth 0; wrapped lines continue).
//
// ⭐ AI SWAP POINT: `parseNytPdf` is the single entry. To upgrade to AI later,
// replace its body with a call to an edge function that hands the raw text/items
// to Claude and returns the same ImportDraft shape (plus estimated macros) — no
// caller changes. Kept deliberately swappable.
// ============================================================================

import type { ImportDraft } from "./functions";
import type { PdfItem } from "./pdf";
import { toCanonical } from "./units";
import type { MealSlot } from "./types";

const FRACTIONS: Record<string, string> = {
  "¼": "1/4",
  "½": "1/2",
  "¾": "3/4",
  "⅓": "1/3",
  "⅔": "2/3",
  "⅕": "1/5",
  "⅛": "1/8",
  "⅜": "3/8",
  "⅝": "5/8",
  "⅞": "7/8",
};

function fractionsToAscii(s: string): string {
  return s
    .replace(/(\d)([¼½¾⅓⅔⅕⅛⅜⅝⅞])/g, "$1 $2") // "1½" → "1 ½" (glued glyph)
    .replace(/[¼½¾⅓⅔⅕⅛⅜⅝⅞]/g, (m) => FRACTIONS[m]);
}

// full unit words (how recipes write them) → the canonical keys units.ts uses
const UNIT_WORDS: Record<string, string> = {
  teaspoon: "tsp",
  teaspoons: "tsp",
  tsp: "tsp",
  tablespoon: "tbsp",
  tablespoons: "tbsp",
  tbsp: "tbsp",
  cup: "cup",
  cups: "cup",
  pound: "lb",
  pounds: "lb",
  lb: "lb",
  lbs: "lb",
  ounce: "oz",
  ounces: "oz",
  oz: "oz",
  gram: "g",
  grams: "g",
  g: "g",
  kilogram: "kg",
  kilograms: "kg",
  kg: "kg",
  milliliter: "ml",
  milliliters: "ml",
  ml: "ml",
  liter: "l",
  liters: "l",
  litre: "l",
  clove: "clove",
  cloves: "clove",
  can: "can",
  cans: "can",
  slice: "slice",
  slices: "slice",
  piece: "piece",
  pieces: "piece",
  sprig: "sprig",
  sprigs: "sprig",
  stick: "stick",
  sticks: "stick",
};

const DESCRIPTORS = new Set([
  "large",
  "small",
  "medium",
  "heaping",
  "packed",
  "generous",
  "scant",
  "level",
]);

const Y_TOL = 3; // items within this many points of y are the same visual line

interface Line {
  x: number;
  y: number;
  page: number;
  text: string;
}

/** Rebuild visual lines from items already narrowed to one column: group by y,
 *  order left→right within a line (width-aware spacing for split glyphs). */
export function groupLines(items: PdfItem[]): Line[] {
  const sorted = [...items].sort(
    (a, b) => a.page - b.page || b.y - a.y || a.x - b.x,
  );
  const out: Line[] = [];
  let cur: { x: number; y: number; endX: number; page: number; text: string } | null =
    null;
  const flush = () => {
    if (cur) {
      out.push({
        x: Math.round(cur.x),
        y: Math.round(cur.y),
        page: cur.page,
        text: cur.text.replace(/\s+/g, " ").trim(),
      });
    }
  };
  for (const it of sorted) {
    if (cur && cur.page === it.page && Math.abs(cur.y - it.y) <= Y_TOL) {
      cur.text += (it.x - cur.endX > 1.5 ? " " : "") + it.text;
      cur.endX = it.x + it.w;
      if (it.x < cur.x) cur.x = it.x;
    } else {
      flush();
      cur = { x: it.x, y: it.y, endX: it.x + it.w, page: it.page, text: it.text };
    }
  }
  flush();
  return out;
}

interface DraftIngredient {
  text: string;
  name: string;
  displayAmount: number | null;
  displayUnit: string;
  qtyCanonicalG: number;
  unit: "g" | "ml";
}

function parseNumber(t: string): number | null {
  if (/^\d+(\.\d+)?$/.test(t)) return parseFloat(t);
  const f = t.match(/^(\d+)\/(\d+)$/);
  if (f) return parseInt(f[1], 10) / parseInt(f[2], 10);
  return null;
}

function leadingAmount(
  tokens: string[],
): { amount: number | null; rest: string[] } {
  if (tokens.length === 0) return { amount: null, rest: tokens };
  const first = parseNumber(tokens[0]);
  if (first === null) return { amount: null, rest: tokens };
  const second = tokens[1] !== undefined ? parseNumber(tokens[1]) : null;
  // mixed number "1 1/2"
  if (second !== null && second < 1) {
    return { amount: first + second, rest: tokens.slice(2) };
  }
  return { amount: first, rest: tokens.slice(1) };
}

/** Parse one (already rejoined, ascii-fraction) ingredient string. */
export function parseIngredient(rawLine: string): DraftIngredient {
  const text = rawLine.replace(/\s+/g, " ").trim();
  const { amount, rest } = leadingAmount(text.split(" "));

  let unit = "";
  let i = 0;
  if (amount !== null) {
    while (i < rest.length) {
      const raw = rest[i];
      if (raw.startsWith("(")) {
        // skip a parenthetical like "(1-inch)" or "(3.2-ounce)"
        while (i < rest.length && !rest[i].endsWith(")")) i++;
        i++;
        continue;
      }
      const t = raw.replace(/[(),.]/g, "").toLowerCase();
      if (DESCRIPTORS.has(t)) {
        i++;
        continue;
      }
      if (UNIT_WORDS[t]) unit = UNIT_WORDS[t], i++;
      break;
    }
  }

  const name = rest.slice(i).join(" ").replace(/^[,\s]+/, "").trim() || text;

  let qtyCanonicalG = 0;
  let unitCanonical: "g" | "ml" = "g";
  if (amount !== null && unit) {
    const c = toCanonical(amount, unit);
    qtyCanonicalG = Math.round(c.qty);
    unitCanonical = c.unit;
  }
  return {
    text,
    name,
    displayAmount: amount,
    displayUnit: unit,
    qtyCanonicalG,
    unit: unitCanonical,
  };
}

/** Group left-column ingredient lines (top→bottom) into whole ingredients: a new
 *  one starts on a quantity or a capital at paren-depth 0; else it's a wrap. */
export function groupIngredients(lines: string[]): string[] {
  const out: string[] = [];
  let depth = 0;
  for (const line of lines) {
    const startsQty = /^\d/.test(line);
    const startsUpper = /^[A-Z]/.test(line);
    const isNew = startsQty || (startsUpper && depth === 0);
    if (isNew || out.length === 0) out.push(line);
    else out[out.length - 1] += " " + line;
    for (const ch of line) {
      if (ch === "(") depth++;
      else if (ch === ")") depth = Math.max(0, depth - 1);
    }
  }
  return out;
}

function detectUnitSystem(ings: DraftIngredient[]): "imperial" | "metric" {
  const metric = ings.filter((i) => ["g", "kg", "ml", "l"].includes(i.displayUnit))
    .length;
  const imperial =
    ings.filter((i) =>
      ["tsp", "tbsp", "cup", "oz", "lb", "floz"].includes(i.displayUnit)
    ).length;
  return metric > imperial ? "metric" : "imperial";
}

/** Parse a NYT Cooking PDF (positioned items) into a review-ready draft.
 *  Heuristic + geometry — no catalog match, no macros (human fills those in). */
/** Whether a PDF's positioned items look like a NYT Cooking export — the only
 *  layout parseNytPdf understands. It keys on the two column headers below; when
 *  either is missing the parse silently falls back to guesswork (grabbing every
 *  left-column line as an "ingredient"), so the caller should warn the user
 *  rather than present a confident-but-wrong draft. Mirrors parseNytPdf's own
 *  ingHeader/prepHeader detection exactly. */
export function looksLikeNytPdf(items: PdfItem[]): boolean {
  const hasIngredients = items.some((i) => i.text.trim() === "INGREDIENTS");
  const hasPreparation = items.some((i) =>
    /^(PREPARATION|DIRECTIONS|METHOD)$/i.test(i.text.trim())
  );
  return hasIngredients && hasPreparation;
}

export function parseNytPdf(items: PdfItem[]): ImportDraft {
  const ingHeader = items.find((i) => i.text.trim() === "INGREDIENTS");
  const prepHeader = items.find((i) =>
    /^(PREPARATION|DIRECTIONS|METHOD)$/i.test(i.text.trim())
  );
  const aboutHeader = items.find((i) =>
    /^ABOUT THIS RECIPE/i.test(i.text.trim())
  );

  // Column boundary = midpoint of the two header x's (≈136 for NYT).
  const boundary = prepHeader && ingHeader
    ? (ingHeader.x + prepHeader.x) / 2
    : 200;
  // Round to match groupLines' rounded y's (so the header line at its own y is
  // reliably excluded by the `< ingY` filters).
  const ingY = ingHeader ? Math.round(ingHeader.y) : Infinity;
  const ingPage = ingHeader?.page ?? 1;
  const prepY = prepHeader ? Math.round(prepHeader.y) : Infinity;
  const prepPage = prepHeader?.page ?? 1;

  const leftLines = groupLines(items.filter((i) => i.x < boundary));
  const rightLines = groupLines(items.filter((i) => i.x >= boundary));

  // Header (left column, above INGREDIENTS): title, then Yield.
  const header = leftLines
    .filter((l) => l.page === ingPage && l.y > ingY)
    .sort((a, b) => b.y - a.y);
  const title = (header[0]?.text ?? "").replace(/\s+By\s+.*$/, "").trim() ||
    "Imported recipe";
  const yieldLine = header.find((l) => /^Yield/i.test(l.text));
  const yieldNum = yieldLine?.text.match(/(\d+)/);
  const servings = yieldNum ? parseInt(yieldNum[1], 10) : 4;

  // Ingredients (left column, below INGREDIENTS, above an ABOUT on the same page).
  const aboutY = aboutHeader && aboutHeader.page === ingPage
    ? Math.round(aboutHeader.y)
    : -Infinity;
  const ingLines = leftLines
    .filter((l) =>
      l.page === ingPage && l.y < ingY && l.y > aboutY &&
      !/^(INGREDIENTS|PREPARATION)$/i.test(l.text.trim())
    )
    .sort((a, b) => b.y - a.y)
    .map((l) => fractionsToAscii(l.text))
    .filter(Boolean);
  const ingredients = groupIngredients(ingLines).map(parseIngredient);

  // Steps (right column, below PREPARATION): join and split on "Step N".
  const steps = rightLines
    .filter((l) => l.page === prepPage && l.y < prepY)
    .sort((a, b) => b.y - a.y)
    .map((l) => l.text)
    .join(" ")
    .split(/Step\s+\d+/i)
    .map((s) => s.replace(/\s+/g, " ").trim())
    .filter((s) => s.length > 2);

  const eligibleSlots: MealSlot[] = []; // always human-tagged

  return {
    title,
    servings,
    kind: "separable",
    eligibleSlots,
    macros: null, // NYT PDFs carry none — USDA Verify / AI swap fill this in
    unitSystem: detectUnitSystem(ingredients),
    sourceUrl: "NYT Cooking", // this is the NYT-specific parser — label the source

    ingredients: ingredients.map((i) => ({
      text: i.text,
      name: i.name,
      displayAmount: i.displayAmount,
      displayUnit: i.displayUnit,
      qtyCanonicalG: i.qtyCanonicalG,
      unit: i.unit,
      ingredientId: null,
      ingredientName: null,
      confidence: 0,
      suggestions: [],
    })),
    steps,
  };
}
