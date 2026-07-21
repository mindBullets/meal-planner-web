import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useKitchen } from "../lib/KitchenContext";
import { insertRecipe, type NewRecipeIngredient } from "../lib/data";
import {
  IngredientPicker,
  type IngredientValue,
} from "../components/IngredientPicker";
import {
  COUNT_GROUP,
  IMPERIAL_GROUP,
  METRIC_GROUP,
  toCanonical,
  unitLabel,
} from "../lib/units";
import {
  ALL_SLOTS,
  type DishKind,
  type Macros,
  type MealSlot,
} from "../lib/types";

const SLOT_FORM_LABEL: Record<MealSlot, string> = {
  breakfast: "Breakfast",
  snack1: "Snack 1",
  lunch: "Lunch",
  snack2: "Snack 2",
  dinner: "Dinner",
};

interface IngRow {
  key: string;
  pick: IngredientValue;
  amount: string;
  unit: string;
}

let rowSeq = 0;
function newRow(): IngRow {
  return {
    key: `r${rowSeq++}`,
    pick: { ingredientId: null, name: "" },
    amount: "",
    unit: "g",
  };
}

function posNum(s: string): number {
  const n = parseFloat(s);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export function AddRecipePage() {
  const { activeKitchenId } = useKitchen();
  const navigate = useNavigate();

  const [title, setTitle] = useState("");
  const [servings, setServings] = useState("4");
  const [kind, setKind] = useState<DishKind>("separable");
  const [slots, setSlots] = useState<Set<MealSlot>>(new Set());
  const [rows, setRows] = useState<IngRow[]>([newRow()]);
  const [stepsText, setStepsText] = useState("");
  const [kcal, setKcal] = useState("");
  const [protein, setProtein] = useState("");
  const [carb, setCarb] = useState("");
  const [fat, setFat] = useState("");

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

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

  const validRowCount = rows.filter(
    (r) => r.pick.ingredientId && r.pick.name.trim() && posNum(r.amount) > 0,
  ).length;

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

    const validRows = rows.filter(
      (r) => r.pick.ingredientId && r.pick.name.trim() && posNum(r.amount) > 0,
    );
    if (validRows.length === 0) {
      return setError(
        "Add at least one ingredient: search, pick it from the list, and set an amount.",
      );
    }

    const ingredients: NewRecipeIngredient[] = validRows.map((r) => {
      const amt = posNum(r.amount);
      const c = toCanonical(amt, r.unit);
      return {
        ingredientId: r.pick.ingredientId,
        name: r.pick.name.trim(),
        qtyCanonical: c.qty,
        unit: c.unit,
        role: "structural",
        displayAmount: amt,
        displayUnit: r.unit,
      };
    });
    const steps = stepsText
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean);
    const k = parseInt(kcal, 10);
    const macros: Macros | null = k > 0
      ? { kcal: k, proteinG: posNum(protein), carbG: posNum(carb), fatG: posNum(fat) }
      : null;

    setBusy(true);
    try {
      const id = await insertRecipe({
        kitchenId: activeKitchenId,
        title: title.trim(),
        servings: sv,
        kind,
        eligibleSlots: [...slots],
        statedMacros: macros,
        sourceUrl: null,
        ingredients,
        steps,
      });
      navigate(`/recipes/${id}`, { replace: true });
    } catch (e) {
      setError((e as Error)?.message ?? String(e));
    } finally {
      setBusy(false);
    }
  }

  if (!activeKitchenId) return null;

  return (
    <div className="page">
      <div className="page-head">
        <h1>Add recipe</h1>
        <Link className="btn secondary" to="/recipes">← Back</Link>
      </div>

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
          Search the catalog and pick a match (✓) so groceries and allergies work.
          Amounts convert to grams/millilitres automatically.
        </p>
        {rows.map((r) => (
          <div key={r.key} className="ingredient-row">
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
              onClick={() =>
                setRows((rs) =>
                  rs.length > 1 ? rs.filter((x) => x.key !== r.key) : rs)}
            >
              ✕
            </button>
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
          Calories drive the planner's macro targets. Leave calories blank to skip.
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
      </section>

      {error && <div className="error">{error}</div>}

      <div className="row" style={{ justifyContent: "space-between" }}>
        <span className="muted small">
          {validRowCount} ingredient{validRowCount === 1 ? "" : "s"} matched ·{" "}
          {slots.size} slot{slots.size === 1 ? "" : "s"}
        </span>
        <button className="btn" onClick={save} disabled={busy}>
          {busy ? "Saving…" : "Save recipe"}
        </button>
      </div>
    </div>
  );
}
