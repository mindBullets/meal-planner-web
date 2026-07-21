// Unit conversion + classification — a faithful port of ios UnitConversion.swift.
// The DB stores canonical g/ml (the math); ingredients also keep their original
// display unit. Conversions stay WITHIN a measurement type (weight↔weight,
// volume↔volume, exact); counts never convert. Mirrors the unit set parse.ts emits.

export type UnitSystem = "metric" | "imperial";
type Measure = "weight" | "volume" | "count";

interface UnitInfo {
  measure: Measure;
  system: UnitSystem | null; // null = count (neutral)
  toBase: number; // → grams (weight/count) or millilitres (volume)
}

const TABLE: Record<string, UnitInfo> = {
  // weight → grams
  g: { measure: "weight", system: "metric", toBase: 1 },
  kg: { measure: "weight", system: "metric", toBase: 1000 },
  oz: { measure: "weight", system: "imperial", toBase: 28.3495 },
  lb: { measure: "weight", system: "imperial", toBase: 453.592 },
  // volume → millilitres
  ml: { measure: "volume", system: "metric", toBase: 1 },
  l: { measure: "volume", system: "metric", toBase: 1000 },
  tsp: { measure: "volume", system: "imperial", toBase: 4.92892 },
  tbsp: { measure: "volume", system: "imperial", toBase: 14.7868 },
  cup: { measure: "volume", system: "imperial", toBase: 236.588 },
  floz: { measure: "volume", system: "imperial", toBase: 29.5735 },
  // counts → nominal grams for canonical math (never displayed-converted)
  piece: { measure: "count", system: null, toBase: 100 },
  clove: { measure: "count", system: null, toBase: 5 },
  sprig: { measure: "count", system: null, toBase: 3 },
  slice: { measure: "count", system: null, toBase: 20 },
  stick: { measure: "count", system: null, toBase: 113 },
  can: { measure: "count", system: null, toBase: 400 },
};

export const METRIC_GROUP = ["g", "kg", "ml", "l"];
export const IMPERIAL_GROUP = ["oz", "lb", "tsp", "tbsp", "cup", "floz"];
export const COUNT_GROUP = ["piece", "clove", "sprig", "slice", "stick", "can"];
export const ALL_UNITS = [...METRIC_GROUP, ...IMPERIAL_GROUP, ...COUNT_GROUP];

/** Short display label ("floz" → "fl oz"). */
export function unitLabel(unit: string): string {
  return unit === "floz" ? "fl oz" : unit;
}

/** (display amount, unit) → canonical (g/ml) for storage + grocery/macro math. */
export function toCanonical(
  amount: number,
  unit: string,
): { qty: number; unit: "g" | "ml" } {
  const info = TABLE[unit];
  if (!info) return { qty: amount, unit: "g" };
  if (info.measure === "volume") return { qty: amount * info.toBase, unit: "ml" };
  return { qty: amount * info.toBase, unit: "g" };
}

function bestUnit(measure: Measure, system: UnitSystem, base: number): string {
  if (measure === "weight" && system === "metric") return base >= 1000 ? "kg" : "g";
  if (measure === "weight" && system === "imperial") {
    return base >= 453.592 ? "lb" : "oz";
  }
  if (measure === "volume" && system === "metric") return base >= 1000 ? "l" : "ml";
  if (measure === "volume" && system === "imperial") {
    if (base >= 236) return "cup";
    if (base >= 30) return "floz";
    if (base >= 15) return "tbsp";
    return "tsp";
  }
  return measure === "weight" ? "g" : "ml";
}

/** Convert (amount, unit) into `system`, staying within measurement type.
 *  Counts and unknown units are returned unchanged. */
export function convert(
  amount: number,
  unit: string,
  system: UnitSystem,
): { amount: number; unit: string } {
  const info = TABLE[unit];
  if (!info || info.measure === "count" || info.system === system) {
    return { amount, unit };
  }
  const base = amount * info.toBase;
  const target = bestUnit(info.measure, system, base);
  return { amount: base / TABLE[target].toBase, unit: target };
}

/** Format an amount without a trailing ".0" (1.0 → "1", 1.65 → "1.65"). */
export function formatAmount(x: number): string {
  const r = Math.round(x * 100) / 100;
  return r === Math.round(r) ? String(Math.round(r)) : String(r);
}

/** "1 tsp", "1.65 lb" — an amount + unit rendered in `system` (counts as-is). */
export function displayMeasure(
  amount: number,
  unit: string,
  system: UnitSystem,
): string {
  const c = convert(amount, unit, system);
  return `${formatAmount(c.amount)} ${unitLabel(c.unit)}`;
}
