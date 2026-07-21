import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useKitchen } from "../lib/KitchenContext";
import { listRecipes, readWeekPlan } from "../lib/data";
import { editPlan } from "../lib/functions";
import { comingFridayUTC } from "../lib/week";
import { ALL_SLOTS, type MealSlot, type Recipe, SLOT_LABEL } from "../lib/types";

function RecipeChoices({
  list,
  busy,
  onChoose,
}: {
  list: Recipe[];
  busy: string | null;
  onChoose: (r: Recipe) => void;
}) {
  return (
    <ul className="list">
      {list.map((r) => (
        <li key={r.id} className="list-row">
          <span className="grow">
            {r.title}
            <span className="muted small">{" · "}{r.servings} servings</span>
          </span>
          <button
            className="btn tiny"
            disabled={!!busy}
            onClick={() => onChoose(r)}
          >
            {busy === r.id ? "…" : "Choose"}
          </button>
        </li>
      ))}
    </ul>
  );
}

export function SwapRecipePage() {
  const { slot } = useParams();
  const { activeKitchenId } = useKitchen();
  const navigate = useNavigate();
  const weekOf = comingFridayUTC();
  const mealSlot = slot as MealSlot;
  const validSlot = ALL_SLOTS.includes(mealSlot);

  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [currentTitle, setCurrentTitle] = useState<string | null>(null);
  const [filled, setFilled] = useState(false);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!activeKitchenId || !validSlot) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    (async () => {
      try {
        const [rs, plan] = await Promise.all([
          listRecipes(activeKitchenId),
          readWeekPlan(activeKitchenId, weekOf),
        ]);
        if (cancelled) return;
        setRecipes(rs);
        const s = plan?.slots?.slots?.find((x) => x.slot === mealSlot);
        setFilled(!!s?.recipeId);
        setCurrentTitle(s?.recipeTitle ?? null);
      } catch (e) {
        if (!cancelled) setError((e as Error)?.message ?? String(e));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activeKitchenId, weekOf, mealSlot, validSlot]);

  async function choose(r: Recipe) {
    if (!activeKitchenId) return;
    setBusy(r.id);
    setError(null);
    const { error } = await editPlan(activeKitchenId, weekOf, {
      op: "swapRecipe",
      slot: mealSlot,
      recipeId: r.id,
    });
    if (error) {
      setError(error.messages.join(" ") || "Couldn't swap that in.");
      setBusy(null);
      return;
    }
    navigate("/plan");
  }

  if (!validSlot) {
    return <div className="page"><p className="error">Unknown meal slot.</p></div>;
  }

  const query = q.trim().toLowerCase();
  const match = (r: Recipe) => !query || r.title.toLowerCase().includes(query);
  const fits = recipes.filter((r) =>
    r.eligible_slots.includes(mealSlot) && match(r)
  );
  const other = recipes.filter((r) =>
    !r.eligible_slots.includes(mealSlot) && match(r)
  );

  return (
    <div className="page">
      <div className="page-head">
        <h1>{filled ? "Swap" : "Add"} {SLOT_LABEL[mealSlot]}</h1>
        <Link className="btn secondary" to="/plan">Cancel</Link>
      </div>
      {currentTitle && <p className="muted">Currently: {currentTitle}</p>}
      {error && <div className="error">{error}</div>}

      <input
        placeholder="Search recipes…"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />

      {loading ? <p className="muted">Loading…</p> : (
        <>
          <section className="panel">
            <h2>Fits {SLOT_LABEL[mealSlot]}</h2>
            {fits.length === 0
              ? (
                <p className="muted small">
                  No recipes tagged for this slot yet.
                </p>
              )
              : <RecipeChoices list={fits} busy={busy} onChoose={choose} />}
          </section>

          {other.length > 0 && (
            <section className="panel">
              <h2>Other recipes</h2>
              <p className="muted small">
                Not tagged for this slot — you can still use it here.
              </p>
              <RecipeChoices list={other} busy={busy} onChoose={choose} />
            </section>
          )}

          <Link className="btn secondary" to="/recipes/new">
            + Add a new recipe
          </Link>
        </>
      )}
    </div>
  );
}
