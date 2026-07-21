import { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useKitchen } from "../lib/KitchenContext";
import { useToast } from "../lib/ToastContext";
import { useConfirm } from "../lib/ConfirmContext";
import {
  approvePlan,
  copyWeekPlan,
  listMembers,
  listWeekPlans,
  readWeekPlan,
} from "../lib/data";
import { editPlan, generatePlan } from "../lib/functions";
import { addDaysISO, comingFridayUTC, weekLabel } from "../lib/week";
import { SkeletonRows } from "../components/Skeleton";
import { RecipeQuickView } from "../components/RecipeQuickView";
import {
  ALL_SLOTS,
  type Macros,
  type MealSlot,
  type Member,
  type SlotAssignment,
  SLOT_LABEL,
  type WeeklyPlan,
} from "../lib/types";

function kcalOf(m: Macros): string {
  return `${Math.round(m.kcal)} kcal`;
}

const ISO_RE = /^\d{4}-\d{2}-\d{2}$/;

export function PlanPage() {
  const { activeKitchenId } = useKitchen();
  const toast = useToast();
  const confirm = useConfirm();
  const [params, setParams] = useSearchParams();

  const currentWeek = comingFridayUTC();
  const weekParam = params.get("week");
  const weekOf = weekParam && ISO_RE.test(weekParam) ? weekParam : currentWeek;
  const isCurrent = weekOf === currentWeek;
  const isPast = weekOf < currentWeek;

  const [plan, setPlan] = useState<WeeklyPlan | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // Inline expansion (reddit-style): which entry is open, as "slot:index".
  const [expanded, setExpanded] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState<MealSlot | null>(null);
  const [plannedWeeks, setPlannedWeeks] = useState<Set<string>>(new Set());
  const [copyOpen, setCopyOpen] = useState(false);
  const [copyChoices, setCopyChoices] = useState<
    { week_of: string; status: string }[]
  >([]);

  const nameOf = useCallback(
    (id: string) => members.find((m) => m.id === id)?.name ?? "Member",
    [members],
  );

  function gotoWeek(iso: string) {
    setExpanded(null);
    setError(null);
    setNotice(null);
    setParams(iso === currentWeek ? {} : { week: iso }, { replace: false });
  }

  const runGenerate = useCallback(async () => {
    if (!activeKitchenId) return;
    setGenerating(true);
    setError(null);
    setNotice(null);
    const { data, error } = await generatePlan(activeKitchenId, weekOf);
    if (error) {
      setError(error.messages.join(" ") || "Couldn't generate a plan.");
      setGenerating(false);
      return;
    }
    try {
      const fresh = await readWeekPlan(activeKitchenId, weekOf);
      setPlan(fresh);
      if (data?.result.status === "skipped") {
        setNotice(
          "This week's plan is approved, so it wasn't regenerated. Edit or unapprove to change it.",
        );
      }
    } catch (e) {
      setError((e as Error)?.message ?? String(e));
    } finally {
      setGenerating(false);
    }
  }, [activeKitchenId, weekOf]);

  // Read-not-generate: read the viewed week; auto-generate only the CURRENT
  // week's first visit. Past/future weeks never generate implicitly.
  useEffect(() => {
    if (!activeKitchenId) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setPlan(null);
    (async () => {
      try {
        const [mem, existing, weeks] = await Promise.all([
          listMembers(activeKitchenId),
          readWeekPlan(activeKitchenId, weekOf),
          listWeekPlans(activeKitchenId, 30),
        ]);
        if (cancelled) return;
        setMembers(mem);
        setPlannedWeeks(new Set(weeks.map((w) => w.week_of)));
        if (existing) setPlan(existing);
        else if (isCurrent) await runGenerate();
      } catch (e) {
        if (!cancelled) setError((e as Error)?.message ?? String(e));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activeKitchenId, weekOf, isCurrent, runGenerate]);

  async function approve() {
    if (!activeKitchenId || !plan) return;
    setBusy(true);
    setError(null);
    try {
      await approvePlan(activeKitchenId, weekOf);
      setPlan({ ...plan, status: "approved" });
      toast("Plan approved");
    } catch (e) {
      setError((e as Error)?.message ?? String(e));
    } finally {
      setBusy(false);
    }
  }

  async function regenerate() {
    const ok = await confirm({
      title: "Regenerate plan",
      message:
        "Regenerate this week's plan? Any manual swaps and added dishes will be replaced.",
      confirmLabel: "Regenerate",
    });
    if (!ok) return;
    await runGenerate();
  }

  async function runEdit(edit: Parameters<typeof editPlan>[2], failMsg: string) {
    if (!activeKitchenId) return false;
    setBusy(true);
    setError(null);
    const { error } = await editPlan(activeKitchenId, weekOf, edit);
    if (error) {
      setError(error.messages.join(" ") || failMsg);
      setBusy(false);
      return false;
    }
    try {
      setPlan(await readWeekPlan(activeKitchenId, weekOf));
    } catch (e) {
      setError((e as Error)?.message ?? String(e));
    } finally {
      setBusy(false);
    }
    return true;
  }

  function addBack(slot: MealSlot, ingredient: string) {
    return runEdit(
      { op: "addBackIngredient", slot, ingredient },
      "Couldn't add that back.",
    );
  }

  function removeDish(slot: MealSlot, entryIndex: number) {
    return runEdit(
      { op: "removeRecipe", slot, entryIndex },
      "Couldn't remove that dish.",
    );
  }

  /** Drag a primary dish onto another slot: empty target → move; filled
   *  target → exchange the two. Each landing re-portions for its new slot. */
  async function moveDish(from: MealSlot, to: MealSlot) {
    if (!activeKitchenId || !plan || from === to) return;
    const entries = plan.slots?.slots ?? [];
    const fromPrimary = entries.find((s) => s.slot === from);
    const toPrimary = entries.find((s) => s.slot === to);
    const movedId = fromPrimary?.recipeId;
    if (!movedId) return;
    const displacedId = toPrimary?.recipeId ?? null;

    if (!(await runEdit(
      { op: "swapRecipe", slot: to, recipeId: movedId },
      "Couldn't move that dish.",
    ))) return;
    if (displacedId) {
      await runEdit(
        { op: "swapRecipe", slot: from, recipeId: displacedId },
        "Moved it, but couldn't swap the other dish back.",
      );
      toast(`Swapped ${SLOT_LABEL[from]} and ${SLOT_LABEL[to]}`);
    } else {
      await runEdit(
        { op: "removeRecipe", slot: from, entryIndex: 0 },
        "Moved it, but couldn't clear the old slot.",
      );
      toast(`Moved to ${SLOT_LABEL[to]}`);
    }
  }

  async function openCopy() {
    if (!activeKitchenId) return;
    try {
      const weeks = await listWeekPlans(activeKitchenId);
      setCopyChoices(weeks.filter((w) => w.week_of !== weekOf));
      setCopyOpen(true);
    } catch (e) {
      setError((e as Error)?.message ?? String(e));
    }
  }

  async function copyFrom(fromWeek: string) {
    if (!activeKitchenId) return;
    setCopyOpen(false);
    if (plan) {
      const ok = await confirm({
        title: "Replace this week?",
        message: `${
          weekLabel(weekOf)
        } already has a plan — replace it with a copy of ${
          weekLabel(fromWeek)
        }?`,
        confirmLabel: "Replace",
        danger: true,
      });
      if (!ok) return;
    }
    setBusy(true);
    setError(null);
    try {
      await copyWeekPlan(
        activeKitchenId,
        fromWeek,
        weekOf,
        addDaysISO(weekOf, 7),
      );
      setPlan(await readWeekPlan(activeKitchenId, weekOf));
      toast(`Copied ${weekLabel(fromWeek)}`);
    } catch (e) {
      setError((e as Error)?.message ?? String(e));
    } finally {
      setBusy(false);
    }
  }

  function toggleRecipe(e: React.MouseEvent, entryKey: string) {
    // Cmd/ctrl/middle-click falls through to the link (full page in a new tab).
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    setExpanded((cur) => (cur === entryKey ? null : entryKey));
  }

  const weekQS = isCurrent ? "" : `?week=${weekOf}`;

  // Selector options: ~2 months back to ~3 months ahead, plus every week that
  // already has a plan (so old plans stay reachable), plus the viewed week.
  const weekOptions = (() => {
    const set = new Set<string>(plannedWeeks);
    for (let i = -8; i <= 12; i++) set.add(addDaysISO(currentWeek, i * 7));
    set.add(weekOf);
    return [...set].sort();
  })();

  if (loading || generating) {
    return (
      <div className="page">
        <h1>{isCurrent ? "This week" : weekLabel(weekOf)}</h1>
        {generating
          ? (
            <div className="empty">
              <p>Generating your plan…</p>
              <p className="muted">Matching recipes to each person's targets.</p>
            </div>
          )
          : <SkeletonRows count={5} height={72} />}
      </div>
    );
  }

  const entriesByKey = new Map<string, SlotAssignment[]>();
  plan?.slots?.slots?.forEach((s) => {
    const arr = entriesByKey.get(s.slot) ?? [];
    arr.push(s);
    entriesByKey.set(s.slot, arr);
  });
  const reconciliation = plan?.slots?.reconciliation ?? [];
  const warnings = plan?.warnings ?? [];
  const planSlots = plan?.slots?.slots ?? [];
  const allEmpty = planSlots.length > 0 && planSlots.every((s) => !s.recipeId);
  const canEdit = !isPast;

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <div className="week-nav">
            <button
              type="button"
              className="icon-btn"
              aria-label="Previous week"
              onClick={() => gotoWeek(addDaysISO(weekOf, -7))}
            >
              ‹
            </button>
            <h1>{isCurrent ? "This week" : weekLabel(weekOf)}</h1>
            <button
              type="button"
              className="icon-btn"
              aria-label="Next week"
              onClick={() => gotoWeek(addDaysISO(weekOf, 7))}
            >
              ›
            </button>
            {!isCurrent && (
              <button
                type="button"
                className="btn tiny secondary"
                onClick={() => gotoWeek(currentWeek)}
              >
                Today
              </button>
            )}
          </div>
          <p className="muted small week-select-row">
            <select
              className="week-select"
              value={weekOf}
              onChange={(e) => gotoWeek(e.target.value)}
              aria-label="Jump to a week"
            >
              {weekOptions.map((w) => (
                <option key={w} value={w}>
                  {weekLabel(w)}
                  {w === currentWeek
                    ? " — this week"
                    : plannedWeeks.has(w)
                    ? " · planned"
                    : ""}
                </option>
              ))}
            </select>
            {isPast && <span className="badge">past</span>}
            {plan && (
              <span
                className={"badge " + (plan.status === "approved" ? "ok" : "")}
              >
                {plan.status}
              </span>
            )}
          </p>
        </div>
        <div className="row" style={{ gap: 8 }}>
          {plan && (
            <Link className="btn secondary" to={`/plan/grocery${weekQS}`}>
              Grocery
            </Link>
          )}
          {canEdit && (
            <button
              className="btn secondary"
              onClick={openCopy}
              disabled={busy}
              title="Copy another week's plan into this week"
            >
              Copy week…
            </button>
          )}
          {canEdit && plan && (
            <button className="btn secondary" onClick={regenerate} disabled={busy}>
              Regenerate
            </button>
          )}
          {canEdit && !plan && !isCurrent && (
            <button className="btn" onClick={runGenerate} disabled={busy}>
              Generate
            </button>
          )}
          {canEdit && plan && plan.status !== "approved" && (
            <button className="btn" onClick={approve} disabled={busy}>
              Approve
            </button>
          )}
        </div>
      </div>

      {notice && <div className="notice">{notice}</div>}
      {error && <div className="error">{error}</div>}

      {warnings.length > 0 && (
        <section className="panel warn">
          <h2>Heads up</h2>
          <ul className="bullets">
            {warnings.map((w, i) => <li key={i}>{w}</li>)}
          </ul>
        </section>
      )}

      {allEmpty && (
        <div className="empty">
          <p>No meals could be planned yet.</p>
          <p className="muted">
            Add a few recipes and tag their meal slots, then Regenerate — the
            planner picks from your tagged recipes.
          </p>
          <Link className="btn" to="/recipes/new">Add a recipe</Link>
        </div>
      )}

      {!plan
        ? (
          <div className="empty">
            <p>
              {isPast
                ? "No plan was saved for this week."
                : "No plan for this week yet."}
            </p>
            {!isPast && (
              <p className="muted">
                Generate one, or copy a previous week to start from.
              </p>
            )}
          </div>
        )
        : (
          <div className="slots">
              {ALL_SLOTS.map((slotKey) => {
                const entries = entriesByKey.get(slotKey) ?? [];
                const primary = entries[0];
                const additions = entries.slice(1);
                const empty = !primary || !primary.recipeId;

                const entryBody = (s: SlotAssignment, canAddBack: boolean) => (
                  <>
                    <ul className="portions">
                      {s.portions.map((p) => (
                        <li key={p.memberId}>
                          <span>{nameOf(p.memberId)}</span>
                          <span className="muted small">
                            {p.servings.toFixed(2)}× · {kcalOf(p.achieved)}
                          </span>
                        </li>
                      ))}
                    </ul>
                    {s.appliedOmissions.length > 0 && (
                      <div className="omissions">
                        <span className="muted small">Omitted:</span>
                        {s.appliedOmissions.map((ing) =>
                          canAddBack && canEdit
                            ? (
                              <button
                                key={ing}
                                className="btn tiny secondary"
                                disabled={busy}
                                onClick={() => addBack(slotKey, ing)}
                                title="Add back to the grocery list"
                              >
                                + {ing}
                              </button>
                            )
                            : (
                              <span key={ing} className="chip-static">
                                {ing}
                              </span>
                            )
                        )}
                      </div>
                    )}
                    {s.ingredientWarnings.map((w, i) => (
                      <p key={i} className="allergen small">
                        ⚠ {w.ingredient} — allergy for{" "}
                        {w.members.map(nameOf).join(", ")} ({w.resolution})
                      </p>
                    ))}
                  </>
                );

                return (
                  <div
                    key={slotKey}
                    className={"slot" +
                      (empty && additions.length === 0 ? " empty-slot" : "") +
                      (dragOver === slotKey ? " drag-over" : "")}
                    onDragOver={canEdit
                      ? (e) => {
                        e.preventDefault();
                        setDragOver(slotKey);
                      }
                      : undefined}
                    onDragLeave={canEdit ? () => setDragOver(null) : undefined}
                    onDrop={canEdit
                      ? (e) => {
                        e.preventDefault();
                        setDragOver(null);
                        const from = e.dataTransfer.getData("text/plain");
                        if (ALL_SLOTS.includes(from as MealSlot)) {
                          moveDish(from as MealSlot, slotKey);
                        }
                      }
                      : undefined}
                  >
                    <div className="slot-head">
                      <span className="slot-name">{SLOT_LABEL[slotKey]}</span>
                      {primary?.accuracyStatus &&
                        primary.accuracyStatus !== "computed" && (
                        <span className="badge">{primary.accuracyStatus}</span>
                      )}
                      <div className="spacer" />
                      {canEdit && !empty && (
                        <Link
                          className="btn tiny secondary"
                          to={`/plan/${slotKey}/swap${
                            weekQS ? weekQS + "&" : "?"
                          }add=1`}
                          title="Add another dish to this meal"
                        >
                          + Dish
                        </Link>
                      )}
                      {canEdit && (
                        <Link
                          className="btn tiny secondary"
                          to={`/plan/${slotKey}/swap${weekQS}`}
                        >
                          {empty ? "Add" : "Swap"}
                        </Link>
                      )}
                      {canEdit && !empty && (
                        <button
                          type="button"
                          className="icon-btn"
                          title="Remove from this meal (leaves the slot empty)"
                          aria-label={`Remove ${primary!.recipeTitle} from ${
                            SLOT_LABEL[slotKey]
                          }`}
                          disabled={busy}
                          onClick={() => removeDish(slotKey, 0)}
                        >
                          ✕
                        </button>
                      )}
                    </div>
                    {empty
                      ? <p className="muted">Empty — a meal can be added here.</p>
                      : (
                        <>
                          <Link
                            className="slot-title"
                            to={`/recipes/${primary!.recipeId}`}
                            draggable={canEdit}
                            aria-expanded={expanded === `${slotKey}:0`}
                            onClick={(e) => toggleRecipe(e, `${slotKey}:0`)}
                            onDragStart={(e) => {
                              e.dataTransfer.setData("text/plain", slotKey);
                              e.dataTransfer.effectAllowed = "move";
                            }}
                            title={canEdit
                              ? "Click to expand · drag to another meal"
                              : "Click to expand"}
                          >
                            {primary!.recipeTitle}
                            <span className="caret" aria-hidden="true">
                              {expanded === `${slotKey}:0` ? "▾" : "▸"}
                            </span>
                          </Link>
                          {entryBody(primary!, true)}
                          {expanded === `${slotKey}:0` && (
                            <div className="inline-detail">
                              <RecipeQuickView
                                recipeId={primary!.recipeId!}
                                onClose={() => setExpanded(null)}
                              />
                            </div>
                          )}
                        </>
                      )}
                    {additions.map((s, i) => (
                      <div key={i} className="slot-extra">
                        <div className="slot-head">
                          {s.recipeId
                            ? (
                              <Link
                                className="slot-title extra"
                                to={`/recipes/${s.recipeId}`}
                                aria-expanded={expanded === `${slotKey}:${i + 1}`}
                                onClick={(e) =>
                                  toggleRecipe(e, `${slotKey}:${i + 1}`)}
                              >
                                {s.recipeTitle}
                                <span className="caret" aria-hidden="true">
                                  {expanded === `${slotKey}:${i + 1}`
                                    ? "▾"
                                    : "▸"}
                                </span>
                              </Link>
                            )
                            : (
                              <span className="slot-title extra">
                                {s.recipeTitle}
                              </span>
                            )}
                          <div className="spacer" />
                          {canEdit && (
                            <button
                              type="button"
                              className="icon-btn"
                              title="Remove this dish"
                              aria-label={`Remove ${s.recipeTitle}`}
                              disabled={busy}
                              onClick={() => removeDish(slotKey, i + 1)}
                            >
                              ✕
                            </button>
                          )}
                        </div>
                        {entryBody(s, false)}
                        {expanded === `${slotKey}:${i + 1}` && s.recipeId && (
                          <div className="inline-detail">
                            <RecipeQuickView
                              recipeId={s.recipeId}
                              onClose={() => setExpanded(null)}
                            />
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                );
              })}

              {reconciliation.length > 0 && (
                <section className="panel">
                  <h2>Daily targets</h2>
                  <ul className="list">
                    {reconciliation.map((r) => (
                      <li key={r.memberId} className="list-row">
                        <span>{nameOf(r.memberId)}</span>
                        <span className="muted small">
                          {Math.round(r.achievedTotal.kcal)} /{" "}
                          {Math.round(r.dailyTarget.kcal)} kcal
                          <span
                            className={"badge " +
                              (r.withinTolerance ? "ok" : "warn-badge")}
                          >
                            {r.withinTolerance
                              ? "on target"
                              : `${Math.round(r.residual.kcal)} off`}
                          </span>
                        </span>
                      </li>
                    ))}
                  </ul>
                  <p className="muted small">
                    Targets are per person per day, summed across all meals.
                  </p>
                </section>
              )}
          </div>
        )}

      {copyOpen && (
        <div
          className="modal-overlay"
          onClick={() => setCopyOpen(false)}
        >
          <div
            className="modal"
            role="dialog"
            aria-label="Copy a week"
            onClick={(e) => e.stopPropagation()}
          >
            <h2>Copy a week into {weekLabel(weekOf)}</h2>
            {copyChoices.length === 0
              ? <p>No other weeks have plans yet.</p>
              : (
                <ul className="list">
                  {copyChoices.map((w) => (
                    <li key={w.week_of} className="list-row">
                      <span>
                        {weekLabel(w.week_of)}
                        {w.week_of === currentWeek && (
                          <span className="muted small">{" · this week"}</span>
                        )}
                      </span>
                      <button
                        type="button"
                        className="btn tiny"
                        disabled={busy}
                        onClick={() => copyFrom(w.week_of)}
                      >
                        Copy
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            <div className="modal-actions">
              <button
                type="button"
                className="btn secondary"
                onClick={() => setCopyOpen(false)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
