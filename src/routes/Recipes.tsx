import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useKitchen } from "../lib/KitchenContext";
import { listKitchenIngredientNames, listRecipes } from "../lib/data";
import { type MealSlot, type Recipe, SLOT_LABEL } from "../lib/types";
import { sourceInfo } from "../lib/source";
import { SkeletonRows } from "../components/Skeleton";

// Meal groups snack1/snack2 into one "Snack" filter.
const MEAL_OPTIONS: { key: MealSlot | "snack"; label: string; slots: MealSlot[] }[] =
  [
    { key: "breakfast", label: "Breakfast", slots: ["breakfast"] },
    { key: "lunch", label: "Lunch", slots: ["lunch"] },
    { key: "dinner", label: "Dinner", slots: ["dinner"] },
    { key: "snack", label: "Snack", slots: ["snack1", "snack2"] },
  ];

// Protein filter: keyword sets matched against title + ingredient names.
const PROTEINS: { key: string; label: string; kw: string[] }[] = [
  { key: "chicken", label: "Chicken", kw: ["chicken"] },
  { key: "beef", label: "Beef", kw: ["beef", "steak"] },
  { key: "pork", label: "Pork", kw: ["pork", "bacon", "ham", "prosciutto"] },
  { key: "turkey", label: "Turkey", kw: ["turkey"] },
  {
    key: "fish",
    label: "Fish / seafood",
    kw: ["salmon", "tuna", "cod", "tilapia", "shrimp", "halibut", "fish"],
  },
];
// "Veg" = none of these meat/fish words appear anywhere.
const MEAT_KW = [
  ...PROTEINS.flatMap((p) => p.kw),
  "sausage",
  "lamb",
  "meat",
];

export function RecipesPage() {
  const { activeKitchenId } = useKitchen();
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [ings, setIngs] = useState<Map<string, string[]>>(new Map());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [query, setQuery] = useState("");
  const [meal, setMeal] = useState("");
  const [protein, setProtein] = useState("");
  const [source, setSource] = useState("");
  const [fav, setFav] = useState(false);
  const [needsSlots, setNeedsSlots] = useState(false);
  const [verified, setVerified] = useState(false);
  const [showMore, setShowMore] = useState(false);

  useEffect(() => {
    if (!activeKitchenId) return;
    setLoading(true);
    setError(null);
    Promise.all([
      listRecipes(activeKitchenId),
      listKitchenIngredientNames(activeKitchenId),
    ])
      .then(([rs, im]) => {
        setRecipes(rs);
        setIngs(im);
      })
      .catch((e) => setError(e?.message ?? String(e)))
      .finally(() => setLoading(false));
  }, [activeKitchenId]);

  // Source options only for sources actually present.
  const sourceOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of recipes) {
      const info = sourceInfo(r.source_url);
      if (info) map.set(info.key, info.label);
    }
    return [...map].map(([key, label]) => ({ key, label }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [recipes]);

  // Searchable text per recipe (title + ingredient names), lowercased.
  function proteinText(r: Recipe): string {
    return (r.title + " " + (ings.get(r.id) ?? []).join(" ")).toLowerCase();
  }

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const mealSlots = MEAL_OPTIONS.find((m) => m.key === meal)?.slots ?? null;
    const proteinDef = PROTEINS.find((p) => p.key === protein);

    return recipes
      .filter((r) => {
        if (q && !r.title.toLowerCase().includes(q)) return false;
        if (mealSlots && !mealSlots.some((s) => r.eligible_slots.includes(s))) {
          return false;
        }
        if (protein) {
          const text = proteinText(r);
          if (protein === "veg") {
            if (MEAT_KW.some((k) => text.includes(k))) return false;
          } else if (proteinDef && !proteinDef.kw.some((k) => text.includes(k))) {
            return false;
          }
        }
        if (source && sourceInfo(r.source_url)?.key !== source) return false;
        if (fav && !r.is_favorite) return false;
        if (needsSlots && r.eligible_slots.length > 0) return false;
        if (verified && r.accuracy_status !== "verified") return false;
        return true;
      })
      .sort((a, b) => {
        if (a.is_favorite !== b.is_favorite) return a.is_favorite ? -1 : 1;
        return a.title.localeCompare(b.title);
      });
  }, [
    recipes,
    ings,
    query,
    meal,
    protein,
    source,
    fav,
    needsSlots,
    verified,
  ]);

  const active = !!(query.trim() || meal || protein || source || fav ||
    needsSlots || verified);

  function clearAll() {
    setQuery("");
    setMeal("");
    setProtein("");
    setSource("");
    setFav(false);
    setNeedsSlots(false);
    setVerified(false);
  }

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

            <div className="filter-bar">
              <select
                value={meal}
                onChange={(e) => setMeal(e.target.value)}
                aria-label="Filter by meal"
              >
                <option value="">Any meal</option>
                {MEAL_OPTIONS.map((m) => (
                  <option key={m.key} value={m.key}>{m.label}</option>
                ))}
              </select>

              <select
                value={protein}
                onChange={(e) => setProtein(e.target.value)}
                aria-label="Filter by protein"
              >
                <option value="">Any protein</option>
                {PROTEINS.map((p) => (
                  <option key={p.key} value={p.key}>{p.label}</option>
                ))}
                <option value="veg">Vegetarian</option>
              </select>

              {sourceOptions.length > 1 && (
                <select
                  value={source}
                  onChange={(e) => setSource(e.target.value)}
                  aria-label="Filter by source"
                >
                  <option value="">Any source</option>
                  {sourceOptions.map((s) => (
                    <option key={s.key} value={s.key}>{s.label}</option>
                  ))}
                </select>
              )}

              <button
                type="button"
                className={"chip" + (fav ? " active" : "")}
                aria-pressed={fav}
                onClick={() => setFav((v) => !v)}
              >
                ★ Favorites
              </button>

              <button
                type="button"
                className="link"
                onClick={() => setShowMore((v) => !v)}
              >
                {showMore ? "Less" : "More"}
              </button>

              {showMore && (
                <>
                  <button
                    type="button"
                    className={"chip" + (needsSlots ? " active" : "")}
                    aria-pressed={needsSlots}
                    onClick={() => setNeedsSlots((v) => !v)}
                    title="Untagged recipes the planner never picks"
                  >
                    Needs slots
                  </button>
                  <button
                    type="button"
                    className={"chip" + (verified ? " active" : "")}
                    aria-pressed={verified}
                    onClick={() => setVerified((v) => !v)}
                    title="Macros verified against USDA"
                  >
                    Verified
                  </button>
                </>
              )}

              {active && (
                <button type="button" className="link" onClick={clearAll}>
                  Clear
                </button>
              )}
            </div>

            <p className="muted small">
              {active
                ? `${visible.length} of ${recipes.length}`
                : `${recipes.length} recipe${recipes.length === 1 ? "" : "s"}`}
            </p>
            {visible.length === 0
              ? <p className="muted small">No recipes match these filters.</p>
              : (
                <ul className="list">
                  {visible.map((r) => {
                    const slots = [
                      ...new Set(r.eligible_slots.map((s) => SLOT_LABEL[s])),
                    ];
                    const src = sourceInfo(r.source_url);
                    return (
                      <li key={r.id} className="list-row">
                        <Link to={`/recipes/${r.id}`} className="grow">
                          <strong>
                            {r.is_favorite && <span className="star">★ </span>}
                            {r.title}
                          </strong>
                          <span className="muted small">
                            {" · "}{r.servings} servings
                            {src ? ` · ${src.label}` : ""}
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
