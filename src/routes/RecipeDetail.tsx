import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { getRecipeDetail, type RecipeDetail } from "../lib/data";
import { displayMeasure, type UnitSystem } from "../lib/units";
import { SLOT_LABEL } from "../lib/types";

export function RecipeDetailPage() {
  const { recipeId } = useParams();
  const [detail, setDetail] = useState<RecipeDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [system, setSystem] = useState<UnitSystem>("metric");

  useEffect(() => {
    if (!recipeId) return;
    setLoading(true);
    setError(null);
    getRecipeDetail(recipeId)
      .then(setDetail)
      .catch((e) => setError(e?.message ?? String(e)))
      .finally(() => setLoading(false));
  }, [recipeId]);

  if (loading) return <div className="page"><p className="muted">Loading…</p></div>;
  if (error) return <div className="page"><p className="error">{error}</p></div>;
  if (!detail) return <div className="page"><p className="muted">Not found.</p></div>;

  const { recipe, ingredients, steps } = detail;
  const slots = [...new Set(recipe.eligible_slots.map((s) => SLOT_LABEL[s]))];

  return (
    <div className="page">
      <div className="page-head">
        <h1>{recipe.title}</h1>
        <Link className="btn secondary" to="/recipes">← Back</Link>
      </div>

      <p className="muted">
        {recipe.servings} servings · {recipe.kind}
        {slots.length ? ` · ${slots.join(", ")}` : " · untagged"}
      </p>

      <div className="row" style={{ justifyContent: "flex-end" }}>
        <div className="segmented">
          {(["metric", "imperial"] as UnitSystem[]).map((s) => (
            <button
              key={s}
              className={"seg" + (system === s ? " active" : "")}
              onClick={() => setSystem(s)}
              type="button"
            >
              {s === "metric" ? "Metric" : "Imperial"}
            </button>
          ))}
        </div>
      </div>

      <section className="panel">
        <h2>Ingredients</h2>
        <ul className="list">
          {ingredients.map((ing) => (
            <li key={ing.id} className="list-row">
              <span>{ing.name}</span>
              <span className="muted small">
                {displayMeasure(ing.qty_canonical, ing.unit, system)}
              </span>
            </li>
          ))}
          {ingredients.length === 0 && <li className="muted">No ingredients.</li>}
        </ul>
      </section>

      {steps.length > 0 && (
        <section className="panel">
          <h2>Steps</h2>
          <ol className="steps">
            {steps.map((s) => <li key={s.id}>{s.text}</li>)}
          </ol>
        </section>
      )}
    </div>
  );
}
