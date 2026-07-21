import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useKitchen } from "../lib/KitchenContext";
import { listRecipes } from "../lib/data";
import { type Recipe, SLOT_LABEL } from "../lib/types";
import { SkeletonRows } from "../components/Skeleton";

export function RecipesPage() {
  const { activeKitchenId } = useKitchen();
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (!activeKitchenId) return;
    setLoading(true);
    setError(null);
    listRecipes(activeKitchenId)
      .then(setRecipes)
      .catch((e) => setError(e?.message ?? String(e)))
      .finally(() => setLoading(false));
  }, [activeKitchenId]);

  // Favorites first, then alphabetical; filtered by title.
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return recipes
      .filter((r) => !q || r.title.toLowerCase().includes(q))
      .sort((a, b) => {
        if (a.is_favorite !== b.is_favorite) return a.is_favorite ? -1 : 1;
        return a.title.localeCompare(b.title);
      });
  }, [recipes, query]);

  return (
    <div className="page">
      <div className="page-head">
        <h1>Recipes</h1>
        <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
          <Link className="btn secondary" to="/recipes/import-pdf">Import PDF</Link>
          <Link className="btn secondary" to="/recipes/import">Import URL</Link>
          <Link className="btn" to="/recipes/new">+ Add recipe</Link>
        </div>
      </div>

      {loading
        ? <SkeletonRows count={6} />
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
          <>
            <input
              type="search"
              placeholder="Search recipes…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search recipes"
              style={{ width: "100%" }}
            />
            <p className="muted small">
              {query.trim()
                ? `${visible.length} of ${recipes.length}`
                : `${recipes.length} recipe${recipes.length === 1 ? "" : "s"}`}
            </p>
            {visible.length === 0
              ? <p className="muted small">No recipes match "{query}".</p>
              : (
                <ul className="list">
                  {visible.map((r) => {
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
                          <span className="muted small">
                            {" · "}{r.servings} servings
                          </span>
                        </Link>
                        <span className="muted small">
                          {slots.length ? slots.join(", ") : "untagged"}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
          </>
        )}
    </div>
  );
}
