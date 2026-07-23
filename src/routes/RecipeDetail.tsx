import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  deleteRecipe,
  getRecipeDetail,
  type RecipeDetail,
  setRecipeFavorite,
} from "../lib/data";
import { editPlan, verifyRecipe } from "../lib/functions";
import { useConfirm } from "../lib/ConfirmContext";
import { useKitchen } from "../lib/KitchenContext";
import { readWeekPlan } from "../lib/data";
import { comingFridayUTC } from "../lib/week";
import { displayMeasure, type UnitSystem } from "../lib/units";
import {
  type AccuracyStatus,
  type Macros,
  type MealSlot,
  SLOT_LABEL,
} from "../lib/types";
import { sourceInfo } from "../lib/source";
import { SkeletonRows } from "../components/Skeleton";
import { BackLink } from "../components/BackLink";

const ACCURACY_LABEL: Record<AccuracyStatus, string> = {
  verified: "USDA-verified",
  discrepancy: "differs from USDA",
  computed: "as entered",
};

// Plain-language explanation of each Verify outcome — the raw enum ("incomplete")
// told the user nothing about what to do next.
const VERIFY_EXPLAIN: Record<string, string> = {
  verified: "Your entered macros match the USDA estimate.",
  discrepancy:
    "Your entered macros differ from the USDA estimate below — both are kept. Edit the recipe if the USDA numbers look closer.",
  computed: "Estimated from USDA data for the ingredients we could match.",
  incomplete:
    "Couldn't finish — some ingredients aren't matched to a USDA food. Edit the recipe to pick catalog matches (✓), or enter macros by hand.",
  no_ingredients: "No ingredients to check yet — add some first.",
};

interface VerifyDetail {
  outcome: string;
  computed: Macros | null;
  stated: Macros | null;
  warnings: string[];
}

function MacroPreview({ m }: { m: Macros }) {
  return (
    <div className="macro-preview">
      <div className="macro-tile">
        <span className="macro-n">{Math.round(m.kcal)}</span>
        <span className="macro-l">kcal</span>
      </div>
      <div className="macro-tile">
        <span className="macro-n">{Math.round(m.proteinG)}g</span>
        <span className="macro-l">protein</span>
      </div>
      <div className="macro-tile">
        <span className="macro-n">{Math.round(m.carbG)}g</span>
        <span className="macro-l">carbs</span>
      </div>
      <div className="macro-tile">
        <span className="macro-n">{Math.round(m.fatG)}g</span>
        <span className="macro-l">fat</span>
      </div>
    </div>
  );
}

interface Placement {
  slot: MealSlot;
  entryIndex: number; // index among the slot's entries; 0 = the planned main
}

export function RecipeDetailPage() {
  const { recipeId } = useParams();
  const { activeKitchenId } = useKitchen();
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
  const [verifyDetail, setVerifyDetail] = useState<VerifyDetail | null>(null);
  const [placements, setPlacements] = useState<Placement[]>([]);
  const weekOf = comingFridayUTC();

  const load = useCallback(async () => {
    if (!recipeId) return;
    try {
      const d = await getRecipeDetail(recipeId);
      setDetail(d);
      setFav(d.recipe.is_favorite);
      // Where (if anywhere) this recipe sits in the current week's plan — so
      // "remove from plan" and "delete from library" are two distinct actions.
      if (activeKitchenId) {
        const plan = await readWeekPlan(activeKitchenId, weekOf);
        const found: Placement[] = [];
        const perSlotIndex = new Map<string, number>();
        for (const e of plan?.slots?.slots ?? []) {
          const idx = perSlotIndex.get(e.slot) ?? 0;
          perSlotIndex.set(e.slot, idx + 1);
          if (e.recipeId === recipeId) {
            found.push({ slot: e.slot, entryIndex: idx });
          }
        }
        setPlacements(found);
      }
    } catch (e) {
      setError((e as Error)?.message ?? String(e));
    } finally {
      setLoading(false);
    }
  }, [recipeId, activeKitchenId, weekOf]);

  useEffect(() => {
    setLoading(true);
    setError(null);
    load();
  }, [load]);

  async function verify() {
    if (!detail) return;
    setVerifying(true);
    setVerifyMsg(null);
    setVerifyDetail(null);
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
    const v = data?.verification;
    if (v) {
      setVerifyDetail({
        outcome: v.outcome,
        computed: v.computed,
        stated: v.stated,
        warnings: data?.warnings ?? [],
      });
    }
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

  async function removeFromPlan(pl: Placement) {
    if (!activeKitchenId) return;
    setBusy(true);
    setError(null);
    const { error } = await editPlan(activeKitchenId, weekOf, {
      op: "removeRecipe",
      slot: pl.slot,
      entryIndex: pl.entryIndex,
    });
    if (error) {
      setError(error.messages.join(" ") || "Couldn't remove it from the plan.");
    } else {
      setPlacements((ps) => ps.filter((x) => x !== pl));
    }
    setBusy(false);
  }

  async function removeRecipe() {
    if (!detail) return;
    const inPlan = placements.length > 0
      ? ` It's in this week's plan (${
        placements.map((p) => SLOT_LABEL[p.slot]).join(", ")
      }); those slots will show it as removed until you swap in another recipe.`
      : "";
    const ok = await confirm({
      title: "Delete from library",
      message:
        `Permanently delete "${detail.recipe.title}" from your recipe library?${inPlan} This can't be undone.`,
      confirmLabel: "Delete recipe",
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
  const source = sourceInfo(recipe.source_url);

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
            title="Permanently delete from your recipe library"
          >
            Delete recipe
          </button>
        </div>
      </div>

      {error && <div className="error">{error}</div>}

      <p className="muted">
        {recipe.servings} servings · {recipe.kind}
        {slots.length ? ` · ${slots.join(", ")}` : " · untagged"}
      </p>

      {source && (
        <p className="muted small">
          Source:{" "}
          {source.url
            ? (
              <a href={source.url} target="_blank" rel="noreferrer">
                {source.label}
              </a>
            )
            : source.label}
        </p>
      )}

      {placements.length > 0 && (
        <section className="panel">
          <h2>In this week's plan</h2>
          <ul className="list">
            {placements.map((pl) => (
              <li key={`${pl.slot}-${pl.entryIndex}`} className="list-row">
                <span>
                  {SLOT_LABEL[pl.slot]}
                  {pl.entryIndex > 0 && (
                    <span className="muted small">{" · added dish"}</span>
                  )}
                </span>
                <button
                  type="button"
                  className="btn tiny secondary"
                  disabled={busy}
                  onClick={() => removeFromPlan(pl)}
                  title="Removes it from the plan only — the recipe stays in your library"
                >
                  Remove from plan
                </button>
              </li>
            ))}
          </ul>
          <p className="muted small">
            Removing from the plan doesn't delete the recipe.
          </p>
        </section>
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
          ? <MacroPreview m={nutrition} />
          : (
            <div className="notice warn">
              No nutrition on this recipe — the planner can't size its portions,
              so it'll be under-served or skipped. Add macros via{" "}
              <strong>Edit</strong>, or try <strong>Verify with USDA</strong>{" "}
              below to estimate them.
            </div>
          )}
        <p className="muted small">
          Per serving. "Verify" cross-checks ingredients against the USDA
          database.
        </p>
        {verifyMsg && <p className="muted small">{verifyMsg}</p>}
        {verifyDetail && (
          <div className="notice" style={{ marginTop: 8 }}>
            <p style={{ marginTop: 0 }}>
              <strong>USDA check:</strong>{" "}
              {VERIFY_EXPLAIN[verifyDetail.outcome] ??
                verifyDetail.outcome.replace("_", " ")}
            </p>
            {verifyDetail.outcome === "discrepancy" && verifyDetail.stated &&
              verifyDetail.computed && (
              <div className="row" style={{ gap: 20, flexWrap: "wrap" }}>
                <div>
                  <span className="muted small">You entered</span>
                  <MacroPreview m={verifyDetail.stated} />
                </div>
                <div>
                  <span className="muted small">USDA estimate</span>
                  <MacroPreview m={verifyDetail.computed} />
                </div>
              </div>
            )}
            {verifyDetail.warnings.length > 0 && (
              <ul className="bullets" style={{ marginBottom: 0 }}>
                {verifyDetail.warnings.map((w, i) => <li key={i}>{w}</li>)}
              </ul>
            )}
          </div>
        )}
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
