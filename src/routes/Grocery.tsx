import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useKitchen } from "../lib/KitchenContext";
import { useToast } from "../lib/ToastContext";
import { listMembers, readWeekPlan, saveGroceryList } from "../lib/data";
import { SkeletonRows } from "../components/Skeleton";
import { comingFridayUTC, weekLabel } from "../lib/week";
import { useSearchParams } from "react-router-dom";
import {
  COUNT_GROUP,
  formatAmount,
  IMPERIAL_GROUP,
  METRIC_GROUP,
  toCanonical,
  type UnitSystem,
  unitLabel,
} from "../lib/units";
import { displayQty, groceryLineKey as lineKey } from "../lib/grocery";
import type { GroceryLineItem } from "../lib/types";

export function GroceryPage() {
  const { activeKitchenId, activeMemberId } = useKitchen();
  const toast = useToast();
  const [searchParams] = useSearchParams();
  const weekParam = searchParams.get("week");
  const weekOf = weekParam && /^\d{4}-\d{2}-\d{2}$/.test(weekParam)
    ? weekParam
    : comingFridayUTC();
  const planTo = weekOf === comingFridayUTC() ? "/plan" : `/plan?week=${weekOf}`;

  const [items, setItems] = useState<GroceryLineItem[] | null>(null);
  const [hasPlan, setHasPlan] = useState(false);
  const [system, setSystem] = useState<UnitSystem>("metric");
  const [loading, setLoading] = useState(true);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [editAmt, setEditAmt] = useState("");
  const [copied, setCopied] = useState(false);
  // Add-custom-item form.
  const [newName, setNewName] = useState("");
  const [newAmt, setNewAmt] = useState("");
  const [newUnit, setNewUnit] = useState("g");
  const [addError, setAddError] = useState<string | null>(null);

  useEffect(() => {
    if (!activeKitchenId) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    (async () => {
      try {
        const [plan, members] = await Promise.all([
          readWeekPlan(activeKitchenId, weekOf),
          listMembers(activeKitchenId),
        ]);
        if (cancelled) return;
        setHasPlan(!!plan);
        setItems(plan?.grocery_list ?? []);
        const me = members.find((m) => m.id === activeMemberId);
        if (me) setSystem(me.unit_pref);
      } catch (e) {
        if (!cancelled) setError((e as Error)?.message ?? String(e));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activeKitchenId, activeMemberId, weekOf]);

  function removeLine(key: string) {
    setItems((it) => (it ? it.filter((l) => lineKey(l) !== key) : it));
    setDirty(true);
  }

  function toggleChecked(key: string) {
    setItems((it) =>
      it
        ? it.map((l) =>
          lineKey(l) === key ? { ...l, checked: !l.checked } : l
        )
        : it
    );
    setDirty(true);
  }

  function addCustom() {
    setAddError(null);
    const name = newName.trim();
    if (!name) return setAddError("Give the item a name.");
    const amt = parseFloat(newAmt);
    if (!Number.isFinite(amt) || amt <= 0) {
      return setAddError("Enter an amount greater than 0.");
    }
    const c = toCanonical(amt, newUnit); // → canonical g/ml (count → nominal g)
    const line: GroceryLineItem = {
      ingredient: name,
      ingredientId: null,
      qtyCanonical: c.qty,
      unit: c.unit,
      fromRecipes: [],
      custom: true,
      // Count units can't round-trip through g/ml display — keep the count.
      ...(COUNT_GROUP.includes(newUnit)
        ? { displayUnit: newUnit, displayAmount: amt }
        : {}),
    };
    // lineKey (name:normalized|unit) must stay unique — it's the row identity.
    if (items?.some((l) => lineKey(l) === lineKey(line))) {
      return setAddError(`"${name}" is already on the list.`);
    }
    setItems((it) => [...(it ?? []), line]);
    setDirty(true);
    setNewName("");
    setNewAmt("");
  }

  function startEdit(l: GroceryLineItem) {
    const d = displayQty(l, system);
    setEditing(lineKey(l));
    setEditAmt(formatAmount(d.amount));
  }

  function commitEdit(l: GroceryLineItem) {
    const d = displayQty(l, system);
    const amt = parseFloat(editAmt);
    if (Number.isFinite(amt) && amt > 0) {
      const c = toCanonical(amt, d.unit); // display unit → canonical g/ml
      setItems((it) =>
        it
          ? it.map((x) =>
            lineKey(x) === lineKey(l)
              // For a count item keep displayUnit and update the shown count.
              ? {
                ...x,
                qtyCanonical: c.qty,
                unit: c.unit,
                ...(l.displayUnit ? { displayAmount: amt } : {}),
              }
              : x
          )
          : it
      );
      setDirty(true);
    }
    setEditing(null);
  }

  async function save() {
    if (!activeKitchenId || !items) return;
    setSaving(true);
    setError(null);
    try {
      await saveGroceryList(activeKitchenId, weekOf, items);
      setDirty(false);
      toast("Grocery list saved");
    } catch (e) {
      setError((e as Error)?.message ?? String(e));
    } finally {
      setSaving(false);
    }
  }

  async function copyList() {
    if (!items) return;
    // Exclude "have it" items — the copied/shared list is what's left to buy —
    // and match the on-screen alphabetical order.
    const text = [...items]
      .filter((l) => !l.checked)
      .sort((a, b) =>
        a.ingredient.localeCompare(b.ingredient, undefined, {
          sensitivity: "base",
        })
      )
      .map((l) => {
        const d = displayQty(l, system);
        return `• ${l.ingredient} — ${formatAmount(d.amount)} ${unitLabel(d.unit)}`;
      })
      .join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setError("Couldn't copy to the clipboard.");
    }
  }

  if (loading) {
    return (
      <div className="page">
        <h1>Grocery list</h1>
        <SkeletonRows count={8} height={40} />
      </div>
    );
  }

  return (
    <div className="page">
      <div className="page-head plan-head">
        <div className="plan-head-left">
          <span className="week-title">
            {weekOf === comingFridayUTC() ? "This week" : weekLabel(weekOf)}
          </span>
          <span className="muted small">· grocery</span>
        </div>
        <div className="plan-head-right">
          <div className="seg" role="tablist" aria-label="Plan or grocery">
            <Link className="seg-off" role="tab" to={planTo}>Plan</Link>
            <span className="seg-on" role="tab" aria-selected="true">Grocery</span>
          </div>
        </div>
      </div>

      {error && <div className="error">{error}</div>}

      {!hasPlan
        ? (
          <div className="empty">
            <p>No plan for this week yet.</p>
            <Link className="btn" to={planTo}>Go to the plan</Link>
          </div>
        )
        : (
          <>
            <div className="row" style={{ justifyContent: "space-between" }}>
              <div className="segmented">
                {(["metric", "imperial"] as UnitSystem[]).map((s) => (
                  <button
                    key={s}
                    type="button"
                    className={"seg" + (system === s ? " active" : "")}
                    onClick={() => setSystem(s)}
                  >
                    {s === "metric" ? "Metric" : "Imperial"}
                  </button>
                ))}
              </div>
              <button type="button" className="btn secondary" onClick={copyList}>
                {copied ? "Copied ✓" : "Copy list"}
              </button>
            </div>

            {!items || items.length === 0
              ? (
                <p className="muted" style={{ margin: "14px 2px" }}>
                  Nothing from your plan yet — add recipes and regenerate, or add
                  your own items below.
                </p>
              )
              : (
                <ul className="list panel">
                  {[...items]
                    .sort((a, b) =>
                      (a.checked ? 1 : 0) - (b.checked ? 1 : 0) ||
                      a.ingredient.localeCompare(b.ingredient, undefined, {
                        sensitivity: "base",
                      })
                    )
                    .map((l) => {
                      const key = lineKey(l);
                      const d = displayQty(l, system);
                      return (
                        <li
                          key={key}
                          className={"list-row grocery" +
                            (l.checked ? " checked" : "")}
                        >
                          <input
                            type="checkbox"
                            className="check"
                            checked={!!l.checked}
                            onChange={() => toggleChecked(key)}
                            aria-label={`Mark ${l.ingredient} as "have it"`}
                          />
                          <span className="grow">
                            {l.ingredient}
                            {l.custom && <span className="tag-custom">added</span>}
                          </span>
                          {editing === key
                            ? (
                              <span className="grocery-edit">
                                <input
                                  className="amt"
                                  type="number"
                                  inputMode="decimal"
                                  min={0}
                                  step="0.01"
                                  value={editAmt}
                                  autoFocus
                                  aria-label={`New quantity for ${l.ingredient}`}
                                  onChange={(e) => setEditAmt(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter") commitEdit(l);
                                    if (e.key === "Escape") setEditing(null);
                                  }}
                                />
                                <span className="muted small">
                                  {unitLabel(d.unit)}
                                </span>
                                <button
                                  type="button"
                                  className="btn secondary tiny"
                                  onClick={() => commitEdit(l)}
                                >
                                  Done
                                </button>
                              </span>
                            )
                            : (
                              <button
                                type="button"
                                className="qty"
                                onClick={() => startEdit(l)}
                                title="Edit quantity"
                                aria-label={`Edit quantity for ${l.ingredient}`}
                              >
                                {formatAmount(d.amount)} {unitLabel(d.unit)}
                              </button>
                            )}
                          <button
                            type="button"
                            className="icon-btn"
                            onClick={() => removeLine(key)}
                            title="Remove from the list"
                            aria-label={`Remove ${l.ingredient}`}
                          >
                            ✕
                          </button>
                        </li>
                      );
                    })}
                </ul>
              )}

            <div className="add-custom panel">
              <input
                className="grow"
                placeholder="Add an item…"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") addCustom();
                }}
                aria-label="Custom item name"
              />
              <input
                className="amt"
                type="number"
                inputMode="decimal"
                min={0}
                step="0.01"
                placeholder="Amt"
                value={newAmt}
                onChange={(e) => setNewAmt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") addCustom();
                }}
                aria-label="Custom item amount"
              />
              <select
                className="unit"
                value={newUnit}
                onChange={(e) => setNewUnit(e.target.value)}
                aria-label="Custom item unit"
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
              <button type="button" className="btn secondary" onClick={addCustom}>
                Add
              </button>
            </div>
            {addError && <p className="error small">{addError}</p>}

            {dirty && (
              <div className="savebar">
                <span className="muted small">Unsaved changes</span>
                <button className="btn" onClick={save} disabled={saving}>
                  {saving ? "Saving…" : "Save list"}
                </button>
              </div>
            )}
          </>
        )}
    </div>
  );
}
