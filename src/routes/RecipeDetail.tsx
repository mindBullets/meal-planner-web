import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  deleteRecipe,
  getRecipeDetail,
  type RecipeDetail,
  setRecipeFavorite,
} from "../lib/data";
import { verifyRecipe } from "../lib/functions";
import { useConfirm } from "../lib/ConfirmContext";
import { displayMeasure, type UnitSystem } from "../lib/units";
import { type AccuracyStatus, type Macros, SLOT_LABEL } from "../lib/types";
import { SkeletonRows } from "../components/Skeleton";
import { BackLink } from "../components/BackLink";

const ACCURACY_LABEL: Record<AccuracyStatus, string> = {
  verified: "USDA-verified",
  discrepancy: "differs from USDA",
  computed: "as entered",
};

export function RecipeDetailPage() {
  const { recipeId } = useParams();
  const navigate = useNavigate();
  const confirm = useConfirm();
  const [detail, setDetail] = useState<RecipeDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [system, setSystem] = useState<UnitSystem>("metric");
  const [fav, setFav] = useState(false);
  const [busy, setBusy] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [verifyMsg, setVerifyMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!recipeId) return;
    try {
      const d = await getRecipeDetail(recipeId);
      setDetail(d);
      setFav(d.recipe.is_favorite);
    } catch (e) {
      setError((e as Error)?.message ?? String(e));
    } finally {
      setLoading(false);
    }
  }, [recipeId]);

  useEffect(() => {
    setLoading(true);
    setError(null);
    load();
  }, [load]);

  async function verify() {
    if (!detail) return;
    setVerifying(true);
    setVerifyMsg(null);
    setError(null);
    const { data, error } = await verifyRecipe(detail.recipe.id);
    if (error) {
      setVerifyMsg(
        error.error === "not_configured"
          ? "Nutrition verification isn't set up on the server (USDA key)."
          : error.messages.join(" ") || "Verification failed.",
      );
      setVerifying(false);
      return;
    }
    const outcome = data?.verification.outcome ?? "computed";
    setVerifyMsg(`Result: ${outcome.replace("_", " ")}.`);
    await load(); // re-read to pick up the stamped accuracy_status / computed macros
    setVerifying(false);
  }

  async function toggleFavorite() {
    if (!detail) return;
    const next = !fav;
    setFav(next); // optimistic
    try {
      await setRecipeFavorite(detail.recipe.id, next);
    } catch (e) {
      setFav(!next);
      setError((e as Error)?.message ?? String(e));
    }
  }

  async function removeRecipe() {
    if (!detail) return;
    const ok = await confirm({
      title: "Delete recipe",
      message: `Delete "${detail.recipe.title}"? This can't be undone.`,
      confirmLabel: "Delete",
      danger: true,
    });
    if (!ok) return;
    setBusy(true);
    setError(null);
    try {
      await deleteRecipe(detail.recipe.id);
      navigate("/recipes", { replace: true });
    } catch (e) {
      setError((e as Error)?.message ?? String(e));
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <div className="page">
        <SkeletonRows count={5} />
      </div>
    );
  }
  if (error && !detail) {
    return <div className="page"><p className="error">{error}</p></div>;
  }
  if (!detail) return <div className="page"><p className="muted">Not found.</p></div>;

  const { recipe, ingredients, steps } = detail;
  const slots = [...new Set(recipe.eligible_slots.map((s) => SLOT_LABEL[s]))];
  const acc = recipe.accuracy_status;
  const accBadge = acc === "verified"
    ? "badge ok"
    : acc === "discrepancy"
    ? "badge warn-badge"
    : "badge";
  const nutrition: Macros | null = recipe.computed_macros ?? recipe.stated_macros;
  let sourceHost: string | null = null;
  if (recipe.source_url) {
    try {
      sourceHost = new URL(recipe.source_url).hostname.replace(/^www\./, "");
    } catch {
      sourceHost = recipe.source_url;
    }
  }

  return (
    <div className="page">
      <BackLink to="/recipes">Recipes</BackLink>
      <div className="page-head">
        <h1>{recipe.title}</h1>
        <div className="row" style={{ gap: 8 }}>
          <button
            type="button"
            className={"btn tiny secondary" + (fav ? " fav-on" : "")}
            onClick={toggleFavorite}
            title={fav ? "Remove favorite" : "Mark favorite"}
          >
            {fav ? "★ Favorite" : "☆ Favorite"}
          </button>
          <Link
            className="btn tiny secondary"
            to={`/recipes/${recipe.id}/edit`}
          >
            Edit
          </Link>
          <button
            type="button"
            className="btn tiny secondary"
            onClick={removeRecipe}
            disabled={busy}
          >
            Delete
          </button>
        </div>
      </div>

      {error && <div className="error">{error}</div>}

      <p className="muted">
        {recipe.servings} servings · {recipe.kind}
        {slots.length ? ` · ${slots.join(", ")}` : " · untagged"}
      </p>

      {recipe.source_url && (
        <p className="muted small">
          Source:{" "}
          <a href={recipe.source_url} target="_blank" rel="noreferrer">
            {sourceHost}
          </a>
        </p>
      )}

      <section className="panel">
        <div
          className="row"
          style={{ justifyContent: "space-between", alignItems: "center" }}
        >
          <h2 style={{ margin: 0 }}>
            Nutrition <span className={accBadge}>{ACCURACY_LABEL[acc]}</span>
          </h2>
          <button
            className="btn tiny secondary"
            onClick={verify}
            disabled={verifying}
          >
            {verifying ? "Verifying…" : "Verify with USDA"}
          </button>
        </div>
        {nutrition
          ? (
            <div className="macro-preview">
              <div className="macro-tile">
                <span className="macro-n">{Math.round(nutrition.kcal)}</span>
                <span className="macro-l">kcal</span>
              </div>
              <div className="macro-tile">
                <span className="macro-n">{Math.round(nutrition.proteinG)}g</span>
                <span className="macro-l">protein</span>
              </div>
              <div className="macro-tile">
                <span className="macro-n">{Math.round(nutrition.carbG)}g</span>
                <span className="macro-l">carbs</span>
              </div>
              <div className="macro-tile">
                <span className="macro-n">{Math.round(nutrition.fatG)}g</span>
                <span className="macro-l">fat</span>
              </div>
            </div>
          )
          : <p className="muted small">No nutrition entered.</p>}
        <p className="muted small">
          Per serving. "Verify" cross-checks ingredients against the USDA
          database.
        </p>
        {verifyMsg && <p className="muted small">{verifyMsg}</p>}
      </section>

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
