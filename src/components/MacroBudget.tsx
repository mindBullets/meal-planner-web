import type { MemberReconciliation } from "../lib/types";

const MACROS = [
  ["P", "proteinG"],
  ["C", "carbG"],
  ["F", "fatG"],
] as const;

/** Per-member macro budget for the viewed week's plan: one tile per structured
 *  member, a row per macro — "P 15g left" cluster + a progress meter. Calories
 *  are deliberately absent (noise); this replaces the old warning-banner lines
 *  about being outside ±10% of target. */
export function MacroBudget({
  reconciliation,
  nameOf,
}: {
  reconciliation: MemberReconciliation[];
  nameOf: (id: string) => string;
}) {
  if (reconciliation.length === 0) return null;
  return (
    <div className="budget-grid">
      {reconciliation.map((r) => (
        <div key={r.memberId} className="budget-tile">
          <span className="budget-name">{nameOf(r.memberId)}</span>
          {MACROS.map(([letter, key]) => {
            const target = r.dailyTarget[key];
            const achieved = r.achievedTotal[key];
            const left = Math.round(r.residual[key]);
            const over = left < 0;
            const pct = target > 0
              ? Math.min(100, Math.max(0, (achieved / target) * 100))
              : 0;
            return (
              <div key={letter} className="budget-row">
                <span className={"budget-label" + (over ? " over" : "")}>
                  <b>{letter}</b>{" "}
                  {over ? `${Math.abs(left)}g over` : `${left}g left`}
                </span>
                <div className="budget-meter">
                  <div
                    className={"budget-fill" + (over ? " over" : "")}
                    style={{ width: `${over ? 100 : pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}
