import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getRecipeDetail, type RecipeDetail } from "../lib/data";
import { displayMeasure, type UnitSystem } from "../lib/units";
import { SLOT_LABEL } from "../lib/types";
import { sourceInfo } from "../lib/source";
import { SkeletonRows } from "./Skeleton";

/** Read-only recipe preview for the plan screen's split panel — click between
 *  recipes without leaving the plan. Heavy actions (edit/delete/verify) live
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
  if (!detail) return <SkeletonRows count={4} />;

  const { recipe, ingredients, steps } = detail;
  const macros = recipe.computed_macros ?? recipe.stated_macros;
  const source = sourceInfo(recipe.source_url);
  const slots = [...new Set(recipe.eligible_slots.map((s) => SLOT_LABEL[s]))];

  return (
    <div className="quickview">
      <div className="slot-head">
        <h2 className="quickview-title">{recipe.title}</h2>
        <div className="spacer" />
        <Link className="btn tiny secondary" to={`/recipes/${recipe.id}`}>
          Open
        </Link>
        <button
          type="button"
          className="icon-btn"
          aria-label="Close preview"
          onClick={onClose}
        >
          ✕
        </button>
      </div>
      <p className="muted small">
        {recipe.servings} servings · {recipe.kind}
        {slots.length ? ` · ${slots.join(", ")}` : ""}
        {source ? ` · ${source.label}` : ""}
      </p>

      {macros && (
        <p className="muted small">
          Per serving: {Math.round(macros.kcal)} kcal ·{" "}
          {Math.round(macros.proteinG)}p / {Math.round(macros.carbG)}c /{" "}
          {Math.round(macros.fatG)}f
        </p>
      )}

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
