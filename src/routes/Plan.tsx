import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useKitchen } from "../lib/KitchenContext";
import { useFocusTrap } from "../lib/useFocusTrap";
import { useToast } from "../lib/ToastContext";
import { useConfirm } from "../lib/ConfirmContext";
import {
  approvePlan,
  copyWeekPlan,
  listMembers,
  listRecipeCompositions,
  listWeekPlans,
  type RecipeComposition,
  readWeekPlan,
} from "../lib/data";
import { editPlan, generatePlan } from "../lib/functions";
import { addDaysISO, comingFridayUTC, weekLabel } from "../lib/week";
import { SkeletonRows } from "../components/Skeleton";
import { MacroBudget } from "../components/MacroBudget";
import { OverflowMenu } from "../components/OverflowMenu";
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

/** Per-person grams of each ingredient for one member's portion:
 *  (whole-recipe qty ÷ servings) × the member's serving scale. Omitted
 *  ingredients are excluded (they're not on this person's plate); sorted
 *  biggest-first so the real components lead the spices. */
// Per-person grams for the PLATED components only (protein, starch — the items
// you portion onto each plate). Mixed-in batch ingredients are handled once per
// dish by batchNames().
function portionGrams(
  comp: RecipeComposition | undefined,
  scale: number,
  omitted: string[],
): { name: string; grams: number; unit: "g" | "ml" }[] {
  if (!comp) return [];
  const drop = new Set(omitted.map((s) => s.trim().toLowerCase()));
  return comp.ingredients
    .filter((i) => i.plated && !drop.has(i.name.trim().toLowerCase()))
    .map((i) => ({
      name: i.name,
      unit: i.unit,
      grams: Math.round((i.qtyCanonical / comp.servings) * scale),
    }))
    .filter((i) => i.grams >= 1)
    .sort((a, b) => b.grams - a.grams);
}

// The mixed-in ingredients (sauce, water, spices) that are cooked as one shared
// batch and can't be split per person — shown once per dish, names only.
function batchNames(
  comp: RecipeComposition | undefined,
  omitted: string[],
): string[] {
  if (!comp) return [];
  const drop = new Set(omitted.map((s) => s.trim().toLowerCase()));
  return comp.ingredients
    .filter((i) => !i.plated && !drop.has(i.name.trim().toLowerCase()))
    .map((i) => i.name);
}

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
  const [compositions, setCompositions] = useState<
    Map<string, RecipeComposition>
  >(new Map());
  const [copyOpen, setCopyOpen] = useState(false);
  const [copyChoices, setCopyChoices] = useState<
    { week_of: string; status: string }[]
  >([]);
  // One-time explainer of the once-per-week rotation model (dismissed forever).
  const [rotationHintSeen, setRotationHintSeen] = useState(
    () => localStorage.getItem("planRotationHintSeen") === "1",
  );
  function dismissRotationHint() {
    localStorage.setItem("planRotationHintSeen", "1");
    setRotationHintSeen(true);
  }
  // Copy-week modal: trap focus + Escape close + return focus while it's open.
  const copyModalRef = useRef<HTMLDivElement>(null);
  useFocusTrap(copyModalRef, copyOpen, () => setCopyOpen(false));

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
      const [fresh, comps] = await Promise.all([
        readWeekPlan(activeKitchenId, weekOf),
        listRecipeCompositions(activeKitchenId),
      ]);
      setPlan(fresh);
      setCompositions(comps);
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
        const [mem, existing, weeks, comps] = await Promise.all([
          listMembers(activeKitchenId),
          readWeekPlan(activeKitchenId, weekOf),
          listWeekPlans(activeKitchenId, 30),
          listRecipeCompositions(activeKitchenId),
        ]);
        if (cancelled) return;
        setMembers(mem);
        setPlannedWeeks(new Set(weeks.map((w) => w.week_of)));
        setCompositions(comps);
        if (existing) setPlan(existing);
        // Auto-generate the current week's first plan ONLY when there are recipes
        // to plan from — otherwise a brand-new kitchen gets a spinner promising
        // "matching recipes" followed by an all-empty plan. With no recipes we
        // fall through to the first-run guide instead.
        else if (isCurrent && comps.size > 0) await runGenerate();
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
        "Regenerate this week's plan? Any manual swaps and added dishes will be replaced — and the grocery list is rebuilt from scratch, clearing your custom items and “have it” check-offs.",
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
      {
        const [fresh, comps] = await Promise.all([
          readWeekPlan(activeKitchenId, weekOf),
          listRecipeCompositions(activeKitchenId),
        ]);
        setPlan(fresh);
        setCompositions(comps);
      }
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
      {
        const [fresh, comps] = await Promise.all([
          readWeekPlan(activeKitchenId, weekOf),
          listRecipeCompositions(activeKitchenId),
        ]);
        setPlan(fresh);
        setCompositions(comps);
      }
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
  // The per-member "outside ±10%" lines are redundant with the macro budget
  // widget — only the remaining notes (cooldown reuse, missing macros…) show.
  const warnings = (plan?.warnings ?? []).filter(
    (w) => !/outside ±\d+% of target/.test(w),
  );
  const planSlots = plan?.slots?.slots ?? [];
  const allEmpty = planSlots.length > 0 && planSlots.every((s) => !s.recipeId);
  const hasRecipes = compositions.size > 0; // brand-new kitchens have none yet
  const hasMeals = planSlots.some((s) => s.recipeId);
  const canEdit = !isPast;

  return (
    <div className="page">
      <div className="page-head plan-head">
        <div className="plan-head-left">
          <button
            type="button"
            className="icon-btn"
            aria-label="Previous week"
            onClick={() => gotoWeek(addDaysISO(weekOf, -7))}
          >
            ‹
          </button>
          <select
            className="week-title-select"
            value={weekOf}
            onChange={(e) => gotoWeek(e.target.value)}
            aria-label="Select a week"
          >
            {weekOptions.map((w) => (
              <option key={w} value={w}>
                {w === currentWeek ? "This week" : weekLabel(w)}
                {w === currentWeek
                  ? ""
                  : plannedWeeks.has(w)
                  ? " · planned"
                  : ""}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="icon-btn"
            aria-label="Next week"
            onClick={() => gotoWeek(addDaysISO(weekOf, 7))}
          >
            ›
          </button>
          {isPast && <span className="badge">past</span>}
          {plan && (
            <span
              className={"badge " + (plan.status === "approved" ? "ok" : "")}
            >
              {plan.status}
            </span>
          )}
        </div>
        <div className="plan-head-right">
          {plan && (
            <div className="seg" role="tablist" aria-label="Plan or grocery">
              <span className="seg-on" role="tab" aria-selected="true">Plan</span>
              <Link className="seg-off" role="tab" to={`/plan/grocery${weekQS}`}>
                Grocery
              </Link>
            </div>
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
          {canEdit && (
            <OverflowMenu
              items={[
                { label: "Copy week…", onSelect: openCopy, disabled: busy },
                ...(plan
                  ? [{
                    label: "Regenerate",
                    onSelect: regenerate,
                    disabled: busy,
                  }]
                  : []),
              ]}
            />
          )}
        </div>
      </div>

      {notice && <div className="notice">{notice}</div>}
      {error && <div className="error">{error}</div>}

      {plan && hasMeals && canEdit && !rotationHintSeen && (
        <div className="notice">
          <p style={{ marginTop: 0 }}>
            <strong>How your week works:</strong> this one set of meals is your
            rotation — it repeats through the week, so you shop and prep once.
            Swap any dish, add extras with <em>+ Dish</em>, or use Regenerate for
            a fresh set.
          </p>
          <button
            type="button"
            className="btn tiny secondary"
            onClick={dismissRotationHint}
          >
            Got it
          </button>
        </div>
      )}

      {reconciliation.length > 0 && (
        <MacroBudget reconciliation={reconciliation} nameOf={nameOf} />
      )}

      {warnings.length > 0 && (
        <details className="plan-notes">
          <summary>
            {warnings.length} note{warnings.length === 1 ? "" : "s"}
          </summary>
          <ul className="bullets">
            {warnings.map((w, i) => <li key={i}>{w}</li>)}
          </ul>
        </details>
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
          !hasRecipes && isCurrent
            ? (
              <div className="empty">
                <h2>Welcome — let's set up your first week</h2>
                <p className="muted">
                  The planner builds each week from <strong>your</strong> recipes,
                  so the first step is adding a few. Tag each with the meals it
                  fits (breakfast, lunch…); the planner then portions them to
                  everyone's targets and builds your grocery list.
                </p>
                <Link className="btn" to="/recipes/new">
                  Add your first recipe
                </Link>
                <p className="muted small" style={{ marginTop: 10 }}>
                  Or import one: <Link to="/recipes/import">from a link</Link>
                  {" · "}
                  <Link to="/recipes/import-pdf">from a NYT Cooking PDF</Link>.
                </p>
              </div>
            )
            : (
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
        )
        : (
          <div className="slots">
              {ALL_SLOTS.map((slotKey) => {
                const entries = entriesByKey.get(slotKey) ?? [];
                const primary = entries[0];
                const additions = entries.slice(1);
                const empty = !primary || !primary.recipeId;
                // A slot stores recipeId inline (no FK), so a deleted recipe
                // leaves a dangling reference. compositions holds every existing
                // recipe, so an id absent from it means the recipe is gone.
                const gone = (id: string | null) =>
                  !!id && !compositions.has(id);
                const primaryGone = !empty && gone(primary!.recipeId);

                const entryBody = (s: SlotAssignment, canAddBack: boolean) => {
                  const batch = s.recipeId
                    ? batchNames(
                      compositions.get(s.recipeId),
                      s.appliedOmissions,
                    )
                    : [];
                  return (
                  <>
                    <ul className="portions">
                      {s.portions.map((p) => {
                        const grams = s.recipeId
                          ? portionGrams(
                            compositions.get(s.recipeId),
                            p.servings,
                            s.appliedOmissions,
                          )
                          : [];
                        return (
                          <li key={p.memberId} className="portion">
                            <div className="portion-head">
                              <span>{nameOf(p.memberId)}</span>
                              <span className="muted small">
                                {kcalOf(p.achieved)}
                              </span>
                            </div>
                            {grams.length > 0 && (
                              <div className="portion-grams">
                                {grams.map((g, i) => (
                                  <span key={g.name}>
                                    {i > 0 && (
                                      <span className="dot-sep">·</span>
                                    )}
                                    <b>{g.grams} {g.unit}</b> {g.name}
                                  </span>
                                ))}
                              </div>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                    {batch.length > 0 && (
                      <p className="slot-batch muted small">
                        + mixed in: {batch.join(", ")}
                      </p>
                    )}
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
                };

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
                      : primaryGone
                      ? (
                        <>
                          <div className="slot-title gone">
                            {primary!.recipeTitle}
                            <span className="gone-tag">removed from library</span>
                          </div>
                          {entryBody(primary!, true)}
                          {canEdit && (
                            <p className="muted small">
                              This recipe was deleted — use Swap to choose another.
                            </p>
                          )}
                        </>
                      )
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
                          {s.recipeId && !gone(s.recipeId)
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
                                {s.recipeId && gone(s.recipeId) && (
                                  <span className="gone-tag">
                                    removed from library
                                  </span>
                                )}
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
                        {expanded === `${slotKey}:${i + 1}` && s.recipeId &&
                          !gone(s.recipeId) && (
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
            aria-modal="true"
            aria-label="Copy a week"
            ref={copyModalRef}
            tabIndex={-1}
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
