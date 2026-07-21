import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { getRecipeDetail, type RecipeDetail } from "../lib/data";
import { displayMeasure, type UnitSystem } from "../lib/units";
import { sourceInfo } from "../lib/source";
import { SkeletonRows } from "./Skeleton";

/** Read-only recipe detail that expands IN PLACE under a plan dish (the dish
 *  title above it stays the heading). Heavy actions (edit/delete/verify) live
 *  on the full page. */
export function RecipeQuickView({
  recipeId,
  unitSystem = "metric",
  onClose,
}: {
  recipeId: string;
  unitSystem?: UnitSystem;
  onClose: () => void;
}) {
  const [detail, setDetail] = useState<RecipeDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const location = useLocation();
  // Editing from the plan should land back ON the plan after saving.
  const returnTo = {
    to: location.pathname + location.search,
    label: "Plan",
  };

  useEffect(() => {
    let cancelled = false;
    setDetail(null);
    setError(null);
    getRecipeDetail(recipeId)
      .then((d) => {
        if (!cancelled) setDetail(d);
      })
      .catch((e) => {
        if (!cancelled) setError((e as Error)?.message ?? String(e));
      });
    return () => {
      cancelled = true;
    };
  }, [recipeId]);

  if (error) return <p className="error">{error}</p>;
  if (!detail) return <SkeletonRows count={3} />;

  const { recipe, ingredients, steps } = detail;
  const macros = recipe.computed_macros ?? recipe.stated_macros;
  const source = sourceInfo(recipe.source_url);

  return (
    <div className="quickview">
      <div className="slot-head">
        <span className="muted small">
          {recipe.servings} servings
          {macros
            ? ` · ${Math.round(macros.kcal)} kcal · ${
              Math.round(macros.proteinG)
            }p / ${Math.round(macros.carbG)}c / ${Math.round(macros.fatG)}f`
            : ""}
          {source ? ` · ${source.label}` : ""}
        </span>
        <div className="spacer" />
        <Link
          className="btn tiny secondary"
          to={`/recipes/${recipe.id}/edit`}
          state={{ returnTo }}
          title="Edit the recipe (changes every week that uses it)"
        >
          Edit
        </Link>
        <Link className="btn tiny secondary" to={`/recipes/${recipe.id}`}>
          Open
        </Link>
        <button
          type="button"
          className="icon-btn"
          aria-label="Collapse"
          title="Collapse"
          onClick={onClose}
        >
          ▴
        </button>
      </div>

      <h3 className="quickview-h">Ingredients</h3>
      <ul className="list">
        {ingredients.map((ing) => (
          <li key={ing.id} className="list-row">
            <span>{ing.name}</span>
            <span className="muted small">
              {displayMeasure(ing.qty_canonical, ing.unit, unitSystem)}
            </span>
          </li>
        ))}
      </ul>

      {steps.length > 0 && (
        <>
          <h3 className="quickview-h">Steps</h3>
          <ol className="steps small">
            {steps.map((s) => <li key={s.id}>{s.text}</li>)}
          </ol>
        </>
      )}
    </div>
  );
}
