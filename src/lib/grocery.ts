import type { GroceryLineItem } from "./types";

/** Consolidation key for a grocery line: catalog id first, else the normalized
 *  (trim + lowercase) name; the unit is always in the key so g and ml for the
 *  same ingredient never merge. Mirrors the server generator's groceryKey. */
export function groceryLineKey(line: GroceryLineItem): string {
  const base = line.ingredientId
    ? `id:${line.ingredientId}`
    : `name:${line.ingredient.trim().toLowerCase()}`;
  return `${base}|${line.unit}`;
}
