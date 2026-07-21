import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useKitchen } from "../lib/KitchenContext";
import { useToast } from "../lib/ToastContext";
import { useConfirm } from "../lib/ConfirmContext";
import { approvePlan, listMembers, readWeekPlan } from "../lib/data";
import { editPlan, generatePlan } from "../lib/functions";
import { comingFridayUTC, weekLabel } from "../lib/week";
import { SkeletonRows } from "../components/Skeleton";
import {
  ALL_SLOTS,
  type Macros,
  type Member,
  type SlotAssignment,
  SLOT_LABEL,
  type WeeklyPlan,
} from "../lib/types";

function kcalOf(m: Macros): string {
  return `${Math.round(m.kcal)} kcal`;
}

export function PlanPage() {
  const { activeKitchenId } = useKitchen();
  const toast = useToast();
  const confirm = useConfirm();
  const weekOf = comingFridayUTC();

  const [plan, setPlan] = useState<WeeklyPlan | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const nameOf = useCallback(
    (id: string) => members.find((m) => m.id === id)?.name ?? "Member",
    [members],
  );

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
    // Re-read the persisted row so we render canonical state (status, grocery).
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

  // Read-not-generate: read this week; generate only if none exists yet.
  useEffect(() => {
    if (!activeKitchenId) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    (async () => {
      try {
        const [mem, existing] = await Promise.all([
          listMembers(activeKitchenId),
          readWeekPlan(activeKitchenId, weekOf),
        ]);
        if (cancelled) return;
        setMembers(mem);
        if (existing) setPlan(existing);
        else await runGenerate();
      } catch (e) {
        if (!cancelled) setError((e as Error)?.message ?? String(e));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activeKitchenId, weekOf, runGenerate]);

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
        "Regenerate this week's plan? Any manual swaps this week will be replaced.",
      confirmLabel: "Regenerate",
    });
    if (!ok) return;
    await runGenerate();
  }

  async function addBack(slot: string, ingredient: string) {
    if (!activeKitchenId) return;
    setBusy(true);
    setError(null);
    const { error } = await editPlan(activeKitchenId, weekOf, {
      op: "addBackIngredient",
      slot: slot as (typeof ALL_SLOTS)[number],
      ingredient,
    });
    if (error) {
      setError(error.messages.join(" ") || "Couldn't add that back.");
      setBusy(false);
      return;
    }
    try {
      setPlan(await readWeekPlan(activeKitchenId, weekOf));
    } catch (e) {
      setError((e as Error)?.message ?? String(e));
    } finally {
      setBusy(false);
    }
  }

  if (loading || generating) {
    return (
      <div className="page">
        <h1>This week</h1>
        {generating
          ? (
            <div className="empty">
              <p>Generating your plan…</p>
              <p className="muted">
                Matching recipes to each person's targets.
              </p>
            </div>
          )
          : <SkeletonRows count={5} height={72} />}
      </div>
    );
  }

  const slotsByKey = new Map<string, SlotAssignment>();
  plan?.slots?.slots?.forEach((s) => slotsByKey.set(s.slot, s));
  const reconciliation = plan?.slots?.reconciliation ?? [];
  const warnings = plan?.warnings ?? [];
  const planSlots = plan?.slots?.slots ?? [];
  const allEmpty = planSlots.length > 0 && planSlots.every((s) => !s.recipeId);

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>This week</h1>
          <p className="muted small">
            {weekLabel(weekOf)}
            {plan && (
              <span className={"badge " + (plan.status === "approved" ? "ok" : "")}>
                {plan.status}
              </span>
            )}
          </p>
        </div>
        <div className="row" style={{ gap: 8 }}>
          <Link className="btn secondary" to="/plan/grocery">Grocery</Link>
          <button className="btn secondary" onClick={regenerate} disabled={busy}>
            Regenerate
          </button>
          {plan && plan.status !== "approved" && (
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
        ? <div className="empty"><p>No plan yet.</p></div>
        : (
          <div className="slots">
            {ALL_SLOTS.map((slotKey) => {
              const s = slotsByKey.get(slotKey);
              const empty = !s || !s.recipeId;
              return (
                <div key={slotKey} className={"slot" + (empty ? " empty-slot" : "")}>
                  <div className="slot-head">
                    <span className="slot-name">{SLOT_LABEL[slotKey]}</span>
                    {s?.accuracyStatus && s.accuracyStatus !== "computed" && (
                      <span className="badge">{s.accuracyStatus}</span>
                    )}
                    <div className="spacer" />
                    <Link
                      className="btn tiny secondary"
                      to={`/plan/${slotKey}/swap`}
                    >
                      {empty ? "Add" : "Swap"}
                    </Link>
                  </div>
                  {empty
                    ? <p className="muted">Empty — a meal can be added here.</p>
                    : (
                      <>
                        <div className="slot-title">{s!.recipeTitle}</div>
                        <ul className="portions">
                          {s!.portions.map((p) => (
                            <li key={p.memberId}>
                              <span>{nameOf(p.memberId)}</span>
                              <span className="muted small">
                                {p.servings.toFixed(2)}× · {kcalOf(p.achieved)}
                              </span>
                            </li>
                          ))}
                        </ul>
                        {s!.appliedOmissions.length > 0 && (
                          <div className="omissions">
                            <span className="muted small">Omitted:</span>
                            {s!.appliedOmissions.map((ing) => (
                              <button
                                key={ing}
                                className="btn tiny secondary"
                                disabled={busy}
                                onClick={() => addBack(slotKey, ing)}
                                title="Add back to the grocery list"
                              >
                                + {ing}
                              </button>
                            ))}
                          </div>
                        )}
                        {s!.ingredientWarnings.map((w, i) => (
                          <p key={i} className="allergen small">
                            ⚠ {w.ingredient} — allergy for{" "}
                            {w.members.map(nameOf).join(", ")} ({w.resolution})
                          </p>
                        ))}
                      </>
                    )}
                </div>
              );
            })}
          </div>
        )}

      {reconciliation.length > 0 && (
        <section className="panel">
          <h2>Daily targets</h2>
          <ul className="list">
            {reconciliation.map((r) => (
              <li key={r.memberId} className="list-row">
                <span>{nameOf(r.memberId)}</span>
                <span className="muted small">
                  {Math.round(r.achievedTotal.kcal)} / {Math.round(r.dailyTarget.kcal)} kcal
                  <span className={"badge " + (r.withinTolerance ? "ok" : "warn-badge")}>
                    {r.withinTolerance ? "on target" : `${Math.round(r.residual.kcal)} off`}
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
  );
}
