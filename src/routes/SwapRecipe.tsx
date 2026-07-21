import { useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useKitchen } from "../lib/KitchenContext";
import { listMembers, listRecipes, readWeekPlan } from "../lib/data";
import { editPlan } from "../lib/functions";
import { comingFridayUTC } from "../lib/week";
import {
  ALL_SLOTS,
  type MealSlot,
  type Member,
  type Recipe,
  SLOT_LABEL,
} from "../lib/types";

function RecipeChoices({
  list,
  busy,
  label,
  onChoose,
}: {
  list: Recipe[];
  busy: string | null;
  label: string;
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
            {busy === r.id ? "…" : label}
          </button>
        </li>
      ))}
    </ul>
  );
}

export function SwapRecipePage() {
  const { slot } = useParams();
  const [params] = useSearchParams();
  const addMode = params.get("add") === "1"; // add an EXTRA dish vs swap primary
  const weekParam = params.get("week");
  const { activeKitchenId } = useKitchen();
  const navigate = useNavigate();
  const weekOf = weekParam && /^\d{4}-\d{2}-\d{2}$/.test(weekParam)
    ? weekParam
    : comingFridayUTC();
  const planTo = weekOf === comingFridayUTC() ? "/plan" : `/plan?week=${weekOf}`;
  const mealSlot = slot as MealSlot;
  const validSlot = ALL_SLOTS.includes(mealSlot);

  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [structured, setStructured] = useState<Member[]>([]);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [servings, setServings] = useState("1");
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
        const [rs, plan, mem] = await Promise.all([
          listRecipes(activeKitchenId),
          readWeekPlan(activeKitchenId, weekOf),
          listMembers(activeKitchenId),
        ]);
        if (cancelled) return;
        setRecipes(rs);
        const st = mem.filter((m) => m.plan_mode === "structured");
        setStructured(st);
        setChosen(new Set(st.map((m) => m.id))); // default: everyone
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

  function toggleMember(id: string) {
    setChosen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function choose(r: Recipe) {
    if (!activeKitchenId) return;
    setBusy(r.id);
    setError(null);
    const sv = parseFloat(servings);
    const edit = addMode
      ? {
        op: "addRecipe" as const,
        slot: mealSlot,
        recipeId: r.id,
        // omit when "everyone" — the server defaults to all structured members
        ...(chosen.size < structured.length
          ? { memberIds: [...chosen] }
          : {}),
        ...(Number.isFinite(sv) && sv > 0 && sv !== 1 ? { servings: sv } : {}),
      }
      : { op: "swapRecipe" as const, slot: mealSlot, recipeId: r.id };
    const { error } = await editPlan(activeKitchenId, weekOf, edit);
    if (error) {
      setError(
        error.messages.join(" ") ||
          (addMode ? "Couldn't add that dish." : "Couldn't swap that in."),
      );
      setBusy(null);
      return;
    }
    navigate(planTo);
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
  const chooseLabel = addMode ? "Add" : "Choose";
  const addSelectionInvalid = addMode && chosen.size === 0;

  return (
    <div className="page">
      <div className="page-head">
        <h1>
          {addMode
            ? `Add a dish · ${SLOT_LABEL[mealSlot]}`
            : `${filled ? "Swap" : "Add"} ${SLOT_LABEL[mealSlot]}`}
        </h1>
        <Link className="btn secondary" to={planTo}>Cancel</Link>
      </div>
      {currentTitle && (
        <p className="muted">
          {addMode ? "Alongside" : "Currently"}: {currentTitle}
        </p>
      )}
      {error && <div className="error">{error}</div>}

      {addMode && structured.length > 0 && (
        <section className="panel">
          <h2>Who's eating it?</h2>
          <div className="row" style={{ alignItems: "center", flexWrap: "wrap" }}>
            <div className="chips">
              {structured.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className={"chip" + (chosen.has(m.id) ? " active" : "")}
                  aria-pressed={chosen.has(m.id)}
                  onClick={() => toggleMember(m.id)}
                >
                  {m.name}
                </button>
              ))}
            </div>
            <label style={{ width: 110 }}>
              Servings each
              <input
                type="number"
                inputMode="decimal"
                min={0.25}
                step={0.25}
                value={servings}
                onChange={(e) => setServings(e.target.value)}
              />
            </label>
          </div>
          {addSelectionInvalid && (
            <p className="error small">Pick at least one person.</p>
          )}
        </section>
      )}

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
              : (
                <RecipeChoices
                  list={fits}
                  busy={addSelectionInvalid ? "-" : busy}
                  label={chooseLabel}
                  onChoose={choose}
                />
              )}
          </section>

          {other.length > 0 && (
            <section className="panel">
              <h2>Other recipes</h2>
              <p className="muted small">
                Not tagged for this slot — you can still use it here.
              </p>
              <RecipeChoices
                list={other}
                busy={addSelectionInvalid ? "-" : busy}
                label={chooseLabel}
                onChoose={choose}
              />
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
