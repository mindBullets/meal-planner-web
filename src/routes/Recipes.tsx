import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useKitchen } from "../lib/KitchenContext";
import { listRecipes } from "../lib/data";
import { type Recipe, SLOT_LABEL } from "../lib/types";

export function RecipesPage() {
  const { activeKitchenId } = useKitchen();
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!activeKitchenId) return;
    setLoading(true);
    setError(null);
    listRecipes(activeKitchenId)
      .then(setRecipes)
      .catch((e) => setError(e?.message ?? String(e)))
      .finally(() => setLoading(false));
  }, [activeKitchenId]);

  return (
    <div className="page">
      <div className="page-head">
        <h1>Recipes</h1>
        <div className="row" style={{ gap: 8 }}>
          <Link className="btn secondary" to="/recipes/import">Import URL</Link>
          <Link className="btn" to="/recipes/new">+ Add recipe</Link>
        </div>
      </div>

      {loading
        ? <p className="muted">Loading…</p>
        : error
        ? <p className="error">{error}</p>
        : recipes.length === 0
        ? (
          <div className="empty">
            <p>No recipes yet.</p>
            <p className="muted">
              Add a few so the planner has something to work with.
            </p>
            <Link className="btn" to="/recipes/new">Add your first recipe</Link>
          </div>
        )
        : (
          <ul className="list">
            {recipes.map((r) => {
              const slots = [
                ...new Set(r.eligible_slots.map((s) => SLOT_LABEL[s])),
              ];
              return (
                <li key={r.id} className="list-row">
                  <Link to={`/recipes/${r.id}`} className="grow">
                    <strong>
                      {r.is_favorite && <span className="star">★ </span>}
                      {r.title}
                    </strong>
                    <span className="muted small">{" · "}{r.servings} servings</span>
                  </Link>
                  <span className="muted small">
                    {slots.length ? slots.join(", ") : "untagged"}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
    </div>
  );
}
