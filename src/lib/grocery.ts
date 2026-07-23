import type { GroceryLineItem } from "./types";
import { convert, type UnitSystem } from "./units";

/** Consolidation key for a grocery line: catalog id first, else the normalized
 *  (trim + lowercase) name; the unit is always in the key so g and ml for the
 *  same ingredient never merge. Mirrors the server generator's groceryKey. */
export function groceryLineKey(line: GroceryLineItem): string {
  const base = line.ingredientId
    ? `id:${line.ingredientId}`
    : `name:${line.ingredient.trim().toLowerCase()}`;
  return `${base}|${line.unit}`;
}

/** How a line shows its quantity: custom items entered in a COUNT unit
 *  (piece/can/…) keep the entered count — a nominal-gram weight would be
 *  meaningless — while every other line follows the metric/imperial toggle. */
export function displayQty(
  line: GroceryLineItem,
  system: UnitSystem,
): { amount: number; unit: string } {
  if (line.displayUnit && line.displayAmount != null) {
    return { amount: line.displayAmount, unit: line.displayUnit };
  }
  return convert(line.qtyCanonical, line.unit, system);
}
