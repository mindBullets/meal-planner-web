import { useEffect, useRef, useState } from "react";
import { createKitchenIngredient, searchIngredients } from "../lib/data";
import type { IngredientCatalog } from "../lib/types";

export interface IngredientValue {
  ingredientId: string | null;
  name: string;
}

/** Catalog search + pick (+ create kitchen-local). Substring match on `name`
 *  (matches iOS: not normalized, not aliases). Rows without an ingredientId
 *  are flagged orange; they still save (with a null catalog link) but don't
 *  count toward groceries or allergy checks — see lib/recipeRows.ts. */
export function IngredientPicker({
  value,
  onChange,
  kitchenId,
}: {
  value: IngredientValue;
  onChange: (v: IngredientValue) => void;
  kitchenId: string;
}) {
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState<IngredientCatalog[]>([]);
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const blurTimer = useRef<number | null>(null);

  const query = value.name;

  useEffect(() => {
    if (!open) return;
    const q = query.trim();
    if (!q) {
      setResults([]);
      return;
    }
    setLoading(true);
    const t = setTimeout(async () => {
      try {
        setResults(await searchIngredients(q));
      } catch {
        setResults([]);
      } finally {
        setLoading(false);
      }
    }, 250);
    return () => clearTimeout(t);
  }, [query, open]);

  const qLower = query.trim().toLowerCase();
  const hasExact = results.some((r) => r.normalized === qLower);

  async function addNew() {
    if (!query.trim() || creating) return;
    setCreating(true);
    try {
      const created = await createKitchenIngredient(kitchenId, query.trim());
      onChange({ ingredientId: created.id, name: created.name });
      setOpen(false);
    } catch {
      // Likely a 23505 dup (someone already added it) — find + select it.
      try {
        const r = await searchIngredients(query.trim());
        const match = r.find((x) => x.normalized === qLower);
        if (match) {
          onChange({ ingredientId: match.id, name: match.name });
          setOpen(false);
        }
      } catch {
        /* leave the row unmatched; the user can retry */
      }
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="picker">
      <input
        className={"picker-input" +
          (value.ingredientId ? " matched" : query.trim() ? " unmatched" : "")}
        value={value.name}
        placeholder="Search ingredient…"
        onChange={(e) => {
          onChange({ ingredientId: null, name: e.target.value });
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => {
          blurTimer.current = window.setTimeout(() => setOpen(false), 150);
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") setOpen(false);
        }}
        aria-label="Search ingredient"
      />
      {value.ingredientId && <span className="pick-ok" title="Matched">✓</span>}
      {open && query.trim().length > 0 && (
        <div
          className="picker-menu"
          onMouseDown={() => {
            if (blurTimer.current) clearTimeout(blurTimer.current);
          }}
        >
          {loading && <div className="picker-item muted">Searching…</div>}
          {!loading &&
            results.map((r) => (
              <button
                type="button"
                key={r.id}
                className="picker-item"
                onClick={() => {
                  onChange({ ingredientId: r.id, name: r.name });
                  setOpen(false);
                }}
              >
                {r.name}
                {r.kitchen_id && <span className="tag-mini">yours</span>}
              </button>
            ))}
          {!loading && !hasExact && (
            <button
              type="button"
              className="picker-item add"
              onClick={addNew}
              disabled={creating}
            >
              {creating ? "Adding…" : `+ Add "${query.trim()}"`}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
