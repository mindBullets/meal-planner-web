import { useEffect, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { BackLink } from "../components/BackLink";
import { useKitchen } from "../lib/KitchenContext";
import { useToast } from "../lib/ToastContext";
import { getRecipeDetail, insertRecipe, updateRecipe } from "../lib/data";
import type { ImportDraft } from "../lib/functions";
import { sourceInfo } from "../lib/source";
import { buildIngredientRows, posNum, rowStatus } from "../lib/recipeRows";
import { checkMacroPlausibility } from "../lib/recipeCheck";
import { platedDefault } from "../lib/plated";
import {
  IngredientPicker,
  type IngredientValue,
} from "../components/IngredientPicker";
import {
  ALL_UNITS,
  COUNT_GROUP,
  IMPERIAL_GROUP,
  METRIC_GROUP,
  unitLabel,
} from "../lib/units";
import {
  ALL_SLOTS,
  type DishKind,
  type Macros,
  type MealSlot,
  type RecipeIngredient,
} from "../lib/types";

const SLOT_FORM_LABEL: Record<MealSlot, string> = {
  breakfast: "Breakfast",
  snack1: "Snack 1",
  lunch: "Lunch",
  snack2: "Snack 2",
  dinner: "Dinner",
};

interface Suggestion {
  id: string;
  name: string;
  score: number;
}

interface IngRow {
  key: string;
  pick: IngredientValue;
  amount: string;
  unit: string;
  plated: boolean; // portioned per-person vs mixed into one shared batch
  suggestions?: Suggestion[];
  sourceText?: string; // original line from the imported recipe (validation aid)
}

let rowSeq = 0;
function newRow(): IngRow {
  return {
    key: `r${rowSeq++}`,
    pick: { ingredientId: null, name: "" },
    amount: "",
    unit: "g",
    plated: true,
  };
}

/** Build initial ingredient rows from an imported draft. Prefer the original
 *  display amount/unit; fall back to the canonical grams when unavailable. */
function rowsFromDraft(draft: ImportDraft): IngRow[] {
  if (draft.ingredients.length === 0) return [newRow()];
  return draft.ingredients.map((ing) => {
    let unit: string;
    let amount: number;
    if (
      ing.displayAmount != null && ing.displayUnit &&
      ALL_UNITS.includes(ing.displayUnit)
    ) {
      unit = ing.displayUnit;
      amount = ing.displayAmount;
    } else {
      unit = ing.unit; // canonical g/ml
      amount = ing.qtyCanonicalG;
    }
    return {
      key: `r${rowSeq++}`,
      pick: {
        ingredientId: ing.ingredientId,
        name: ing.ingredientName ?? ing.name,
      },
      amount: amount ? String(amount) : "",
      unit,
      plated: platedDefault(ing.ingredientName ?? ing.name, ing.qtyCanonicalG),
      suggestions: ing.suggestions,
      sourceText: ing.text,
    };
  });
}

/** Build editable rows from an existing recipe's stored ingredients. Rows with
 *  a null ingredient_id (older URL/PDF imports) come back unmatched — flagged
 *  orange in the form and preserved through the update. */
function rowsFromRecipe(ings: RecipeIngredient[]): IngRow[] {
  if (ings.length === 0) return [newRow()];
  return ings.map((ing) => ({
    key: `r${rowSeq++}`,
    pick: { ingredientId: ing.ingredient_id, name: ing.name },
    amount: ing.display_amount != null
      ? String(ing.display_amount)
      : String(ing.qty_canonical),
    unit: ing.display_unit && ALL_UNITS.includes(ing.display_unit)
      ? ing.display_unit
      : ing.unit,
    plated: ing.plated,
  }));
}

export function AddRecipePage() {
  const { activeKitchenId } = useKitchen();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const { recipeId: editId } = useParams();
  const isEdit = !!editId;
  const draft =
    (location.state as { draft?: ImportDraft } | null)?.draft ?? null;
  // Where to return after an edit opened from elsewhere (e.g. the plan).
  const returnTo =
    (location.state as { returnTo?: { to: string; label: string } } | null)
      ?.returnTo ?? null;
  const importWarnings =
    (location.state as { warnings?: string[] } | null)?.warnings ?? [];

  const [title, setTitle] = useState(draft?.title ?? "");
  const [servings, setServings] = useState(
    draft?.servings ? String(draft.servings) : "4",
  );
  const [kind, setKind] = useState<DishKind>(draft?.kind ?? "separable");
  const [slots, setSlots] = useState<Set<MealSlot>>(new Set());
  const [rows, setRows] = useState<IngRow[]>(
    draft ? rowsFromDraft(draft) : [newRow()],
  );
  const [stepsText, setStepsText] = useState(draft?.steps.join("\n") ?? "");
  const [kcal, setKcal] = useState(draft?.macros ? String(draft.macros.kcal) : "");
  const [protein, setProtein] = useState(
    draft?.macros ? String(draft.macros.proteinG) : "",
  );
  const [carb, setCarb] = useState(
    draft?.macros ? String(draft.macros.carbG) : "",
  );
  const [fat, setFat] = useState(draft?.macros ? String(draft.macros.fatG) : "");
  const [sourceUrl, setSourceUrl] = useState<string | null>(
    draft?.sourceUrl ?? null,
  );

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editLoading, setEditLoading] = useState(isEdit);
  // Plated/mixed-in is an advanced portioning concept — hidden by default so it
  // doesn't compete with name/amount on every row; revealed on demand.
  const [showPlated, setShowPlated] = useState(false);

  // Edit mode: load the existing recipe and prefill every field.
  useEffect(() => {
    if (!editId) return;
    let cancelled = false;
    getRecipeDetail(editId)
      .then(({ recipe, ingredients, steps }) => {
        if (cancelled) return;
        setTitle(recipe.title);
        setServings(String(recipe.servings));
        setKind(recipe.kind);
        setSlots(new Set(recipe.eligible_slots));
        setSourceUrl(recipe.source_url);
        setRows(rowsFromRecipe(ingredients));
        setStepsText(steps.map((s) => s.text).join("\n"));
        const m = recipe.stated_macros;
        setKcal(m ? String(m.kcal) : "");
        setProtein(m ? String(m.proteinG) : "");
        setCarb(m ? String(m.carbG) : "");
        setFat(m ? String(m.fatG) : "");
      })
      .catch((e) => setError((e as Error)?.message ?? String(e)))
      .finally(() => {
        if (!cancelled) setEditLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [editId]);

  function toggleSlot(s: MealSlot) {
    setSlots((prev) => {
      const next = new Set(prev);
      if (next.has(s)) next.delete(s);
      else next.add(s);
      return next;
    });
  }
  function updateRow(key: string, patch: Partial<IngRow>) {
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  }

  const statuses = rows.map((r) =>
    rowStatus({
      ingredientId: r.pick.ingredientId,
      name: r.pick.name,
      amount: r.amount,
      unit: r.unit,
      plated: r.plated,
    })
  );
  const matchedCount = statuses.filter((s) => s === "matched").length;
  const unmatchedCount = statuses.filter((s) => s === "unmatched").length;

  // Nutrition plausibility (live): a blank calorie field means the planner has
  // nothing to size portions against; present-but-off macros get a soft nudge.
  const kcalNum = parseFloat(kcal);
  const noMacros = !(kcalNum > 0);
  const macroWarnings = noMacros ? [] : checkMacroPlausibility({
    kcal: kcalNum,
    proteinG: posNum(protein),
    carbG: posNum(carb),
    fatG: posNum(fat),
  });

  async function save() {
    setError(null);
    if (!activeKitchenId) return;
    if (!title.trim()) return setError("Give the recipe a title.");
    const sv = parseInt(servings, 10);
    if (!sv || sv <= 0) return setError("Servings must be greater than 0.");
    if (slots.size === 0) {
      return setError(
        "Tag at least one meal slot — the planner never picks an untagged recipe.",
      );
    }

    // Filled rows are never silently dropped: unmatched ones save with a null
    // catalog link, half-filled ones block with an error (see recipeRows.ts).
    const built = buildIngredientRows(rows.map((r) => ({
      ingredientId: r.pick.ingredientId,
      name: r.pick.name,
      amount: r.amount,
      unit: r.unit,
      plated: r.plated,
    })));
    if (!built.ok) return setError(built.error);
    const ingredients = built.ingredients;
    const steps = stepsText.split("\n").map((s) => s.trim()).filter(Boolean);
    const k = parseInt(kcal, 10);
    const macros: Macros | null = k > 0
      ? { kcal: k, proteinG: posNum(protein), carbG: posNum(carb), fatG: posNum(fat) }
      : null;

    const payload = {
      title: title.trim(),
      servings: sv,
      kind,
      eligibleSlots: [...slots],
      statedMacros: macros,
      sourceUrl,
      ingredients,
      steps,
    };

    setBusy(true);
    try {
      if (isEdit && editId) {
        await updateRecipe(editId, payload);
        toast("Recipe updated");
        navigate(returnTo ? returnTo.to : `/recipes/${editId}`, {
          replace: true,
        });
      } else {
        const id = await insertRecipe({
          kitchenId: activeKitchenId,
          ...payload,
        });
        toast(draft ? "Recipe imported" : "Recipe saved");
        navigate(`/recipes/${id}`, { replace: true });
      }
    } catch (e) {
      setError((e as Error)?.message ?? String(e));
    } finally {
      setBusy(false);
    }
  }

  if (!activeKitchenId) return null;
  if (editLoading) {
    return <div className="page"><p className="muted">Loading…</p></div>;
  }

  return (
    <div className="page">
      <BackLink to={returnTo?.to ?? "/recipes"}>
        {returnTo?.label ?? "Recipes"}
      </BackLink>
      <div className="page-head">
        <h1>{isEdit ? "Edit recipe" : draft ? "Review import" : "Add recipe"}</h1>
      </div>

      {draft && (
        <section className="panel">
          <p className="muted small">
            {(() => {
              const s = sourceInfo(sourceUrl);
              if (!s) return "Imported. ";
              return (
                <>
                  Imported from{" "}
                  {s.url
                    ? <a href={s.url} target="_blank" rel="noreferrer">{s.label}</a>
                    : <strong>{s.label}</strong>}
                  .{" "}
                </>
              );
            })()}
            Check the auto-matched ingredients (✓), tag meal slots, and fix
            amounts before saving.
          </p>
          {importWarnings.length > 0 && (
            <ul className="bullets">
              {importWarnings.map((w, i) => <li key={i}>{w}</li>)}
            </ul>
          )}
        </section>
      )}

      <section className="panel">
        <label>
          Title
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Sheet-pan chicken & veg"
          />
        </label>

        <div className="row">
          <label style={{ width: 120 }}>
            Servings
            <input
              type="number"
              inputMode="numeric"
              min={1}
              value={servings}
              onChange={(e) => setServings(e.target.value)}
            />
          </label>
          <label className="grow">
            Type
            <select
              value={kind}
              onChange={(e) => setKind(e.target.value as DishKind)}
            >
              <option value="separable">
                Separable (portions scale per person)
              </option>
              <option value="premixed">Pre-mixed (fixed servings)</option>
            </select>
          </label>
        </div>

        <label>
          Source <span className="muted small">(optional)</span>
          <input
            value={sourceUrl ?? ""}
            onChange={(e) => setSourceUrl(e.target.value.trim() || null)}
            placeholder="e.g. NYT Cooking, or a recipe URL"
          />
        </label>
      </section>

      <section className="panel">
        <h2>Meal slots</h2>
        <p className="muted small">
          When can this be served? Required — untagged recipes are never planned.
        </p>
        <div className="chips">
          {ALL_SLOTS.map((s) => (
            <button
              key={s}
              type="button"
              className={"chip" + (slots.has(s) ? " active" : "")}
              onClick={() => toggleSlot(s)}
            >
              {SLOT_FORM_LABEL[s]}
            </button>
          ))}
        </div>
      </section>

      <section className="panel">
        <h2>Ingredients</h2>
        <p className="muted small">
          Enter amounts for the <strong>whole recipe</strong>
          {parseInt(servings, 10) > 0 ? ` (all ${parseInt(servings, 10)} servings)` : ""}
          {" "}— not per plate. The planner divides them per person automatically.
          Search the catalog and pick a match (✓) so groceries and allergies
          work; amounts convert to grams/millilitres.
        </p>
        <button
          type="button"
          className="link small"
          aria-expanded={showPlated}
          onClick={() => setShowPlated((v) => !v)}
        >
          {showPlated ? "Hide" : "Show"} plated / mixed-in options
        </button>
        {showPlated && (
          <p className="muted small">
            Mark each ingredient <strong>🍽 plated</strong> (portioned onto each
            plate — protein, starch) or <strong>🥣 mixed in</strong> (cooked in one
            shared pot — sauce, water, spices, not shown per person). Imports guess
            this for you; most recipes need no change.
          </p>
        )}
        {unmatchedCount > 0 && (
          <div className="notice warn">
            {unmatchedCount === 1
              ? "1 ingredient isn't"
              : `${unmatchedCount} ingredients aren't`} matched to the catalog
            (orange). Unmatched rows are kept when you save, but they don&apos;t
            count toward groceries or allergy checks — search and pick a match
            (✓) to fix.
          </div>
        )}
        {rows.map((r) => (
          <div key={r.key} className="ingredient-entry">
            <div className="ingredient-row">
              <div className="grow">
                <IngredientPicker
                  value={r.pick}
                  kitchenId={activeKitchenId}
                  onChange={(pick) => updateRow(r.key, { pick })}
                />
              </div>
              <input
                className="amt"
                type="number"
                inputMode="decimal"
                min={0}
                step="0.01"
                placeholder="Amt"
                aria-label="Amount"
                value={r.amount}
                onChange={(e) => updateRow(r.key, { amount: e.target.value })}
              />
              <select
                className="unit"
                value={r.unit}
                onChange={(e) => updateRow(r.key, { unit: e.target.value })}
              >
                <optgroup label="Metric">
                  {METRIC_GROUP.map((u) => (
                    <option key={u} value={u}>{unitLabel(u)}</option>
                  ))}
                </optgroup>
                <optgroup label="Imperial">
                  {IMPERIAL_GROUP.map((u) => (
                    <option key={u} value={u}>{unitLabel(u)}</option>
                  ))}
                </optgroup>
                <optgroup label="Count">
                  {COUNT_GROUP.map((u) => (
                    <option key={u} value={u}>{unitLabel(u)}</option>
                  ))}
                </optgroup>
              </select>
              <button
                type="button"
                className="icon-btn"
                title="Remove"
                aria-label="Remove ingredient"
                onClick={() =>
                  setRows((rs) =>
                    rs.length > 1 ? rs.filter((x) => x.key !== r.key) : rs)}
              >
                ✕
              </button>
            </div>
            {showPlated && (
              <div className="plated-toggle">
                <button
                  type="button"
                  className={"btn tiny " + (r.plated ? "secondary" : "ghost")}
                  aria-pressed={r.plated}
                  onClick={() => updateRow(r.key, { plated: !r.plated })}
                  title="Plated = portioned onto each plate (protein, starch). Batch = mixed into one shared pot (sauce, water, spices) and not shown per-person."
                >
                  {r.plated ? "🍽 Plated per-person" : "🥣 Mixed in (batch)"}
                </button>
              </div>
            )}
            {r.sourceText && (
              <p className="muted small source-quote">
                This recipe calls for: <q>{r.sourceText}</q>
              </p>
            )}
            {r.suggestions && r.suggestions.length > 0 && !r.pick.ingredientId && (
              <div className="suggestions">
                <span className="muted small">Did you mean:</span>
                {r.suggestions.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    className="chip sug"
                    onClick={() =>
                      updateRow(r.key, {
                        pick: { ingredientId: s.id, name: s.name },
                      })}
                  >
                    {s.name}
                  </button>
                ))}
              </div>
            )}
          </div>
        ))}
        <button
          type="button"
          className="btn secondary"
          onClick={() => setRows((rs) => [...rs, newRow()])}
        >
          + Add ingredient
        </button>
      </section>

      <section className="panel">
        <h2>Steps <span className="muted small">(optional)</span></h2>
        <textarea
          rows={5}
          placeholder={"One step per line…"}
          value={stepsText}
          onChange={(e) => setStepsText(e.target.value)}
        />
      </section>

      <section className="panel">
        <h2>Nutrition <span className="muted small">(per serving, optional)</span></h2>
        <p className="muted small">
          Per <strong>one serving</strong> — the planner scales portions to hit
          each person's calorie and macro targets.
        </p>
        <div className="row macros">
          <label>
            Calories
            <input type="number" inputMode="numeric" min={0} value={kcal}
              onChange={(e) => setKcal(e.target.value)} />
          </label>
          <label>
            Protein (g)
            <input type="number" inputMode="numeric" min={0} value={protein}
              onChange={(e) => setProtein(e.target.value)} />
          </label>
          <label>
            Carbs (g)
            <input type="number" inputMode="numeric" min={0} value={carb}
              onChange={(e) => setCarb(e.target.value)} />
          </label>
          <label>
            Fat (g)
            <input type="number" inputMode="numeric" min={0} value={fat}
              onChange={(e) => setFat(e.target.value)} />
          </label>
        </div>
        {noMacros
          ? (
            <div className="notice warn">
              No calories yet. Without them the planner can't size this recipe to
              anyone's targets — it'll under-serve or skip it. Add at least
              calories per serving, or use <strong>Verify with USDA</strong> on
              the recipe afterwards to estimate them.
            </div>
          )
          : macroWarnings.length > 0 && (
            <div className="notice warn">
              <ul className="bullets" style={{ margin: 0 }}>
                {macroWarnings.map((w, i) => <li key={i}>{w}</li>)}
              </ul>
            </div>
          )}
      </section>

      {error && <div className="error">{error}</div>}

      <div className="row" style={{ justifyContent: "space-between" }}>
        <span className="muted small">
          {matchedCount} ingredient{matchedCount === 1 ? "" : "s"} matched
          {unmatchedCount > 0 && (
            <> · <span className="warn-text">{unmatchedCount} unmatched</span></>
          )} · {slots.size} slot{slots.size === 1 ? "" : "s"}
        </span>
        <button className="btn" onClick={save} disabled={busy}>
          {busy
            ? (isEdit ? "Updating…" : "Saving…")
            : (isEdit ? "Update recipe" : "Save recipe")}
        </button>
      </div>
    </div>
  );
}
