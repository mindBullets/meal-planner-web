import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useKitchen } from "../lib/KitchenContext";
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
  const [saveState, setSaveState] = useState<
    "idle" | "saving" | "saved" | "error"
  >("idle");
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
    // A fresh load starts clean: clear any leftover dirty/saveState from the week
    // we're leaving (its edits were already flushed on the way out) so the pending
    // autosave timer can't fire the previous list into this newly-selected week.
    setDirty(false);
    setSaveState("idle");
    (async () => {
      try {
        const [plan, members] = await Promise.all([
          readWeekPlan(activeKitchenId, weekOf),
          listMembers(activeKitchenId),
        ]);
        if (cancelled) return;
        setHasPlan(!!plan);
        setItems(plan?.grocery_list ?? []);
        loadedWeekRef.current = weekOf; // these items now belong to this week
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

  // --- Autosave: grocery edits (checks, custom items, qty) persist on their own,
  // so a backgrounded-tab reload mid-shop can't silently drop them. Refs let the
  // debounce timer and the unmount flush see the latest values without re-arming.
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  const kitchenRef = useRef(activeKitchenId);
  kitchenRef.current = activeKitchenId;
  // The week the currently-loaded `items` belong to — persist refuses to write
  // while it disagrees with `weekOf` (the brief window during a week switch,
  // before the newly-selected week's list has loaded).
  const loadedWeekRef = useRef<string | null>(null);
  // Serialize saves: never let two whole-array PATCHes race (an older one landing
  // last would silently drop the newest check-offs — the exact loss B2 prevents).
  const savingRef = useRef(false);
  const pendingRef = useRef(false);

  const persist = useCallback(async function run(): Promise<void> {
    const kid = kitchenRef.current;
    const writing = itemsRef.current;
    if (!kid || !writing || loadedWeekRef.current !== weekOf) return;
    if (savingRef.current) {
      pendingRef.current = true; // a save is in flight — coalesce into a re-run
      return;
    }
    savingRef.current = true;
    setSaveState("saving");
    try {
      await saveGroceryList(kid, weekOf, writing);
      setError(null);
    } catch (e) {
      savingRef.current = false;
      pendingRef.current = false; // Retry re-issues from the latest items anyway
      setError((e as Error)?.message ?? String(e));
      setSaveState("error");
      return;
    }
    savingRef.current = false;
    // If edits landed during the save (fresh array ≠ what we wrote, or a save was
    // requested while busy), write again; otherwise we're settled.
    if (pendingRef.current || itemsRef.current !== writing) {
      pendingRef.current = false;
      void run();
    } else {
      setDirty(false);
      setSaveState("saved");
    }
  }, [weekOf]);

  // Debounced autosave: coalesce rapid in-store check-offs into one write.
  useEffect(() => {
    if (!dirty) return;
    const t = window.setTimeout(() => void persist(), 700);
    return () => window.clearTimeout(t);
  }, [items, dirty, persist]);

  // Let the "Saved ✓" confirmation fade after a beat.
  useEffect(() => {
    if (saveState !== "saved") return;
    const t = window.setTimeout(() => setSaveState("idle"), 2000);
    return () => window.clearTimeout(t);
  }, [saveState]);

  // Flush a pending edit when leaving the page or switching weeks (fire-and-forget
  // — the request outlives the unmount), and warn before a full-page reload/close.
  useEffect(() => {
    return () => {
      if (
        dirtyRef.current && kitchenRef.current && itemsRef.current &&
        loadedWeekRef.current === weekOf // only flush items that belong to this week
      ) {
        void saveGroceryList(kitchenRef.current, weekOf, itemsRef.current);
      }
    };
  }, [weekOf]);

  useEffect(() => {
    if (!dirty && saveState !== "saving") return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty, saveState]);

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

            {(dirty || saveState !== "idle") && (
              <div className="savebar">
                {saveState === "error"
                  ? (
                    <>
                      <span className="error small">
                        Couldn't save — check your connection.
                      </span>
                      <button className="btn" onClick={() => void persist()}>
                        Retry
                      </button>
                    </>
                  )
                  : (
                    <span className="muted small" aria-live="polite">
                      {saveState === "saved" && !dirty ? "Saved ✓" : "Saving…"}
                    </span>
                  )}
              </div>
            )}
          </>
        )}
    </div>
  );
}
