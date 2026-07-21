// ============================================================================
// recipeText.ts — turn free-form recipe text (e.g. a NYT Cooking PDF export)
// into a review-ready draft.
//
// ⭐ THIS IS THE AI SWAP POINT. `parseRecipeText` is a pure, heuristic parser
// today. To upgrade to AI later, change ONLY this function to POST `text` to an
// edge function that asks Claude for the same ImportDraft shape (plus estimated
// macros) — every caller (PDF import, and a future "paste text" import) keeps
// working unchanged. Nothing else in the app needs to move.
// ============================================================================

import type { ImportDraft } from "./functions";
import { toCanonical } from "./units";
import type { MealSlot } from "./types";

const UNICODE_FRACTIONS: Record<string, number> = {
  "¼": 0.25,
  "½": 0.5,
  "¾": 0.75,
  "⅓": 1 / 3,
  "⅔": 2 / 3,
  "⅕": 0.2,
  "⅛": 0.125,
  "⅜": 0.375,
  "⅝": 0.625,
  "⅞": 0.875,
};

// full unit words (as recipes write them) → the canonical unit keys units.ts uses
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

// descriptors that sit between the number and the unit/name and should be skipped
const DESCRIPTORS = new Set([
  "large",
  "small",
  "medium",
  "packed",
  "heaping",
  "level",
  "generous",
  "scant",
  "ripe",
  "fresh",
]);

function normalizeFractions(s: string): string {
  return s.replace(/[¼½¾⅓⅔⅕⅛⅜⅝⅞]/g, (m) => ` ${UNICODE_FRACTIONS[m]} `);
}

/** Leading quantity from a line: "1", "1.5", "1 1/2", "0.75", ranges → first. */
function leadingAmount(tokens: string[]): { amount: number | null; rest: string[] } {
  if (tokens.length === 0) return { amount: null, rest: tokens };
  const num = (t: string): number | null => {
    if (/^\d+(\.\d+)?$/.test(t)) return parseFloat(t);
    const frac = t.match(/^(\d+)\/(\d+)$/);
    if (frac) return parseInt(frac[1], 10) / parseInt(frac[2], 10);
    return null;
  };
  const first = num(tokens[0]);
  if (first === null) return { amount: null, rest: tokens };
  // mixed number: "1 1/2" or "1 0.5" → sum the next fractional token
  const second = tokens[1] !== undefined ? num(tokens[1]) : null;
  if (second !== null && second < 1) {
    return { amount: first + second, rest: tokens.slice(2) };
  }
  return { amount: first, rest: tokens.slice(1) };
}

interface ParsedLine {
  text: string;
  name: string;
  displayAmount: number | null;
  displayUnit: string;
  qtyCanonicalG: number;
  unit: "g" | "ml";
}

function parseIngredientLine(raw: string): ParsedLine {
  const text = raw.replace(/\s+/g, " ").trim();
  const tokens = normalizeFractions(text).replace(/\s+/g, " ").trim().split(" ");
  const { amount, rest } = leadingAmount(tokens);

  let unit = "";
  let nameTokens = rest;
  if (amount !== null) {
    // skip a parenthetical (e.g. "(1-inch)") and descriptors to find a unit word
    let i = 0;
    while (i < rest.length) {
      const t = rest[i].replace(/[(),.]/g, "").toLowerCase();
      if (rest[i].startsWith("(")) { // skip the whole parenthetical
        while (i < rest.length && !rest[i].endsWith(")")) i++;
        i++;
        continue;
      }
      if (DESCRIPTORS.has(t)) { i++; continue; }
      if (UNIT_WORDS[t]) { unit = UNIT_WORDS[t]; i++; }
      break;
    }
    nameTokens = rest.slice(i);
  }

  const name = nameTokens.join(" ").replace(/^[,\s]+/, "").replace(
    /\s+/g,
    " ",
  ).trim();

  // canonical amount for the grocery/macro math (best-effort; 0 when unknown)
  let qtyCanonicalG = 0;
  let unitCanonical: "g" | "ml" = "g";
  if (amount !== null && unit) {
    const c = toCanonical(amount, unit);
    qtyCanonicalG = Math.round(c.qty);
    unitCanonical = c.unit;
  }

  return {
    text,
    name: name || text,
    displayAmount: amount,
    displayUnit: unit,
    qtyCanonicalG,
    unit: unitCanonical,
  };
}

/** Rejoin wrapped ingredient lines: a new ingredient starts on a digit/fraction
 *  or a capitalized word at paren-depth 0; everything else continues the line. */
function rejoinIngredients(block: string): string[] {
  const out: string[] = [];
  let depth = 0;
  for (const rawLine of block.split("\n")) {
    const line = rawLine.trim();
    if (!line) continue;
    const startsQty = /^[\d¼½¾⅓⅔⅕⅛⅜⅝⅞]/.test(line);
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

function section(text: string, start: RegExp, end: RegExp): string {
  const s = text.search(start);
  if (s < 0) return "";
  const after = text.slice(s).replace(start, "");
  const e = after.search(end);
  return e < 0 ? after : after.slice(0, e);
}

function detectUnitSystem(ings: ParsedLine[]): "imperial" | "metric" {
  const metric = ings.filter((i) => ["g", "kg", "ml", "l"].includes(i.displayUnit)).length;
  const imperial = ings.filter((i) =>
    ["tsp", "tbsp", "cup", "oz", "lb", "floz"].includes(i.displayUnit)
  ).length;
  return metric > imperial ? "metric" : "imperial";
}

/** Heuristic parse of recipe text → a review-ready draft (no catalog match, no
 *  macros; the human matches ingredients + tags slots in the review form). */
export function parseRecipeText(rawText: string): ImportDraft {
  const text = rawText.replace(/\r/g, "");

  // Title: the words right before "By <Author>" (how NYT lays it out).
  let title = "";
  const byline = text.match(/([A-Z][A-Za-z0-9 '’&,()\-]{2,70}?)By\s+[A-Z][a-z]/);
  if (byline) title = byline[1].trim();
  if (!title) {
    const firstLine = text.split("\n").map((l) => l.trim()).find(Boolean);
    title = firstLine ?? "Imported recipe";
  }

  const yieldMatch = text.match(/Yield\s+(\d+)/i);
  const servings = yieldMatch ? parseInt(yieldMatch[1], 10) : 4;

  const ingBlock = section(text, /INGREDIENTS/i, /PREPARATION|DIRECTIONS|METHOD/i);
  const ingredients = rejoinIngredients(ingBlock)
    .filter((l) => l.length > 1)
    .map(parseIngredientLine);

  const prepBlock = section(
    text,
    /PREPARATION|DIRECTIONS|METHOD/i,
    /ABOUT THIS RECIPE|Total Time/i,
  );
  const steps = prepBlock
    .split(/Step\s+\d+/i)
    .map((s) => s.replace(/\s+/g, " ").trim())
    .filter((s) => s.length > 2);

  const eligibleSlots: MealSlot[] = []; // always human-tagged

  return {
    title,
    servings,
    kind: "separable",
    eligibleSlots,
    macros: null, // NYT PDFs carry none — estimate later via the AI swap
    unitSystem: detectUnitSystem(ingredients),
    sourceUrl: "",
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
