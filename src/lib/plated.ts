// Best-guess default for whether an ingredient is "plated" — a component you
// portion onto each plate (protein, starch, the big-macro items) — vs mixed
// into one shared batch (sauce, water, spices) that can't be split per person.
//
// The stored `recipe_ingredient.plated` flag (user-editable in the recipe form)
// is the source of truth. This only seeds the default for imported rows, and
// mirrors the migration backfill in
// supabase/migrations/20260722000000_recipe_ingredient_plated.sql — keep them
// in sync.

const BATCH_RE =
  /(water|stock|broth|bouillon|\boil\b|vinegar|\bsauce\b|paste|salt|pepper|sugar|honey|syrup|\bwine\b|\bjuice\b|powder|spice|seasoning|cumin|paprika|oregano|basil|\bthyme\b|cinnamon|chill?i|cayenne|turmeric|coriander|nutmeg|ginger|garlic|soy sauce|ketchup|mustard|mayo|cornstarch|cornflour|baking soda|baking powder|vanilla|extract|zest)/i;

/** Seed the plated flag for a new/imported ingredient row. Tiny quantities and
 *  obvious mixed-ins default to a shared batch; everything else is plated. */
export function platedDefault(name: string, qtyCanonicalG: number): boolean {
  if (qtyCanonicalG > 0 && qtyCanonicalG < 30) return false;
  if (BATCH_RE.test(name)) return false;
  return true;
}
