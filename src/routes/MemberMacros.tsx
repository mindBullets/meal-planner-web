import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { BackLink } from "../components/BackLink";
import { getMember, updateMember } from "../lib/data";
import { computeMacros, suggestMaintenance } from "../lib/functions";
import { fromStoredColumns, kcalOf, toStoredColumns } from "../lib/macroMath";
import {
  ACTIVITY_LABEL,
  ACTIVITY_LEVELS,
  type ActivityLevel,
  type Macros,
  type Member,
  type PhaseType,
} from "../lib/types";

type WeightUnit = "kg" | "lb";
const LB_G = 453.59237;

const PHASES: { value: PhaseType; label: string }[] = [
  { value: "cut", label: "Cut" },
  { value: "maintain", label: "Maintain" },
  { value: "bulk", label: "Bulk" },
];
const INTENSITY = [
  { value: 1, label: "Gentle" },
  { value: 2, label: "Moderate" },
  { value: 3, label: "Aggressive" },
];

function toGrams(w: number, unit: WeightUnit): number {
  return Math.round(w * (unit === "kg" ? 1000 : LB_G));
}
function fromGrams(g: number, unit: WeightUnit): number {
  const v = unit === "kg" ? g / 1000 : g / LB_G;
  return Math.round(v * 10) / 10;
}
function posInt(s: string): number {
  const n = parseInt(s, 10);
  return Number.isFinite(n) && n > 0 ? n : 0;
}
function nonNegInt(s: string): number {
  const n = parseInt(s, 10);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

/** One editable macro tile with the phase recommendation beneath. */
function MacroField({
  label,
  value,
  onChange,
  rec,
  disabled,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  rec: number | null;
  disabled: boolean;
}) {
  const recActive = rec != null && String(rec) !== value.trim();
  return (
    <div className="macro-tile edit">
      <input
        className="macro-in"
        type="number"
        inputMode="numeric"
        min={0}
        value={value}
        aria-label={`${label} grams`}
        onChange={(e) => onChange(e.target.value)}
      />
      <span className="macro-l">{label}</span>
      {rec != null && (
        <button
          type="button"
          className="rec-line"
          disabled={disabled || !recActive}
          onClick={() => onChange(String(rec))}
          title="Use the recommended value"
        >
          {recActive ? `rec ${rec} · use` : "matches rec"}
        </button>
      )}
    </div>
  );
}

export function MemberMacrosPage() {
  const { memberId } = useParams();
  const navigate = useNavigate();

  const [member, setMember] = useState<Member | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // The three inputs — calories are derived, never entered.
  const [protein, setProtein] = useState("");
  const [carb, setCarb] = useState("");
  const [fat, setFat] = useState("");
  const [phase, setPhase] = useState<PhaseType>("maintain");
  const [aggressiveness, setAggressiveness] = useState(2);

  // Basis for recommendations only (still persisted — weight log & suggestions).
  const [weight, setWeight] = useState("");
  const [weightUnit, setWeightUnit] = useState<WeightUnit>("kg");
  const [activity, setActivity] = useState<ActivityLevel>("moderate");
  const [basisKcal, setBasisKcal] = useState("");
  const kcalEdited = useRef(false);
  const prefilled = useRef(false);

  const [rec, setRec] = useState<Macros | null>(null);

  useEffect(() => {
    if (!memberId) return;
    let cancelled = false;
    (async () => {
      try {
        const m = await getMember(memberId);
        if (cancelled) return;
        setMember(m);
        setWeightUnit(m.unit_pref === "imperial" ? "lb" : "kg");
        if (m.bodyweight_g) {
          setWeight(
            String(
              fromGrams(m.bodyweight_g, m.unit_pref === "imperial" ? "lb" : "kg"),
            ),
          );
        }
        if (m.activity_level) setActivity(m.activity_level);
        if (m.phase) setPhase(m.phase);
        if (m.aggressiveness) setAggressiveness(m.aggressiveness);
        // Manual-mode members: reconstruct the exact grams their columns encode.
        const stored = m.protein_anchor_mode === "manual"
          ? fromStoredColumns(m)
          : null;
        if (stored) {
          setProtein(String(stored.proteinG));
          setCarb(String(stored.carbG));
          setFat(String(stored.fatG));
          prefilled.current = true;
        }
        if (m.maintenance_kcal) {
          // Manual members store back-solved maintenance; only treat a stored
          // value as the user's own basis for anchor-mode members.
          if (m.protein_anchor_mode !== "manual") {
            setBasisKcal(String(m.maintenance_kcal));
            kcalEdited.current = true;
          }
        }
      } catch (e) {
        if (!cancelled) setError((e as Error)?.message ?? String(e));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [memberId]);

  // Basis maintenance suggestion from weight + activity (unless user-typed).
  useEffect(() => {
    const w = parseFloat(weight);
    if (!w || w <= 0 || kcalEdited.current) return;
    const t = setTimeout(async () => {
      const { data } = await suggestMaintenance(toGrams(w, weightUnit), activity);
      if (data && !kcalEdited.current) {
        setBasisKcal(String(data.maintenanceKcal));
      }
    }, 350);
    return () => clearTimeout(t);
  }, [weight, weightUnit, activity]);

  // Live recommendation from the engine (bodyweight-anchored, phase-adjusted).
  useEffect(() => {
    const w = parseFloat(weight);
    const k = parseInt(basisKcal, 10);
    if (!w || w <= 0 || !k || k <= 0) {
      setRec(null);
      return;
    }
    const t = setTimeout(async () => {
      const { data } = await computeMacros({
        maintenanceKcal: k,
        phase,
        aggressiveness,
        protein: { mode: "anchor", bodyweightG: toGrams(w, weightUnit) },
        carbFatRatio: { carb: 0.5, fat: 0.5 },
      });
      if (data) {
        setRec(data.targets);
        // First visit for an anchor-mode member: start from the recommendation.
        if (!prefilled.current) {
          prefilled.current = true;
          setProtein(String(data.targets.proteinG));
          setCarb(String(data.targets.carbG));
          setFat(String(data.targets.fatG));
        }
      }
    }, 300);
    return () => clearTimeout(t);
  }, [weight, weightUnit, basisKcal, phase, aggressiveness]);

  const grams = {
    proteinG: posInt(protein),
    carbG: nonNegInt(carb),
    fatG: nonNegInt(fat),
  };
  const kcal = kcalOf(grams);
  const recKcal = rec ? kcalOf(rec) : null;

  function useAll() {
    if (!rec) return;
    setProtein(String(rec.proteinG));
    setCarb(String(rec.carbG));
    setFat(String(rec.fatG));
  }

  async function save() {
    if (!member) return;
    setError(null);
    if (grams.proteinG <= 0) {
      return setError("Enter a protein target in grams.");
    }
    if (kcal < 800) {
      return setError(
        "That adds up to a very low calorie target — check the numbers.",
      );
    }
    setSaving(true);
    try {
      const w = parseFloat(weight);
      await updateMember(member.id, {
        plan_mode: "structured",
        ...toStoredColumns(grams, phase, aggressiveness),
        phase,
        aggressiveness: phase === "maintain" ? 2 : aggressiveness,
        ...(w > 0 ? { bodyweight_g: toGrams(w, weightUnit) } : {}),
        activity_level: activity,
      });
      navigate("/settings/members");
    } catch (e) {
      setError((e as Error)?.message ?? String(e));
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return <div className="page"><p className="muted">Loading…</p></div>;
  }
  if (!member) {
    return <div className="page"><p className="error">Member not found.</p></div>;
  }
  if (member.role === "child") {
    return (
      <div className="page">
        <BackLink to="/settings/members">Household</BackLink>
        <div className="page-head">
          <h1>{member.name}</h1>
        </div>
        <div className="empty">
          <p>Children aren't given a calorie target.</p>
          <p className="muted">They're planned for by grocery portion instead.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="page">
      <BackLink to="/settings/members">Household</BackLink>
      <div className="page-head">
        <h1>{member.name}'s targets</h1>
      </div>

      {error && <div className="error">{error}</div>}

      <section className="panel">
        <h2>Phase <span className="muted small">(sets the recommendations)</span></h2>
        <div className="chips">
          {PHASES.map((p) => (
            <button
              key={p.value}
              type="button"
              className={"chip" + (phase === p.value ? " active" : "")}
              onClick={() => setPhase(p.value)}
            >
              {p.label}
            </button>
          ))}
          {phase !== "maintain" && (
            <>
              <span className="muted small">·</span>
              {INTENSITY.map((i) => (
                <button
                  key={i.value}
                  type="button"
                  className={"chip" + (aggressiveness === i.value ? " active" : "")}
                  onClick={() => setAggressiveness(i.value)}
                >
                  {i.label}
                </button>
              ))}
            </>
          )}
        </div>
      </section>

      <section className="panel">
        <h2>Daily macros</h2>
        <div className="macro-preview">
          <div className="macro-tile out">
            <span className="macro-n">{kcal > 0 ? kcal.toLocaleString() : "—"}</span>
            <span className="macro-l">kcal · derived</span>
            {recKcal != null && (
              <span className="rec-line static">rec {recKcal.toLocaleString()}</span>
            )}
          </div>
          <MacroField
            label="protein g"
            value={protein}
            onChange={setProtein}
            rec={rec?.proteinG ?? null}
            disabled={saving}
          />
          <MacroField
            label="carbs g"
            value={carb}
            onChange={setCarb}
            rec={rec?.carbG ?? null}
            disabled={saving}
          />
          <MacroField
            label="fat g"
            value={fat}
            onChange={setFat}
            rec={rec?.fatG ?? null}
            disabled={saving}
          />
        </div>
        <div className="row" style={{ alignItems: "center" }}>
          {rec
            ? (
              <button
                type="button"
                className="btn tiny secondary"
                onClick={useAll}
                disabled={saving}
              >
                Use all recommendations
              </button>
            )
            : (
              <span className="muted small">
                Add bodyweight below to get recommendations.
              </span>
            )}
        </div>
        <p className="muted small">
          Calories are computed from the macros (4·P + 4·C + 9·F). Switching
          phase never overwrites your numbers — it refreshes the "rec" hints.
        </p>
      </section>

      <details className="panel basis">
        <summary>
          Basis for recommendations
          <span className="muted small">
            {" "}— {weight ? `${weight} ${weightUnit}` : "no bodyweight"} ·{" "}
            {ACTIVITY_LABEL[activity]}
            {basisKcal ? ` · ~${basisKcal} kcal maintenance` : ""}
          </span>
        </summary>
        <div className="row">
          <label className="grow">
            Bodyweight
            <input
              type="number"
              inputMode="decimal"
              min={1}
              step="0.1"
              value={weight}
              onChange={(e) => setWeight(e.target.value)}
            />
          </label>
          <label>
            Unit
            <select
              value={weightUnit}
              onChange={(e) => setWeightUnit(e.target.value as WeightUnit)}
            >
              <option value="kg">kg</option>
              <option value="lb">lb</option>
            </select>
          </label>
        </div>
        <label>
          Activity level
          <select
            value={activity}
            onChange={(e) => setActivity(e.target.value as ActivityLevel)}
          >
            {ACTIVITY_LEVELS.map((a) => (
              <option key={a} value={a}>{ACTIVITY_LABEL[a]}</option>
            ))}
          </select>
        </label>
        <label>
          Maintenance calories
          <input
            type="number"
            inputMode="numeric"
            min={1}
            value={basisKcal}
            onChange={(e) => {
              kcalEdited.current = true;
              setBasisKcal(e.target.value);
            }}
          />
        </label>
        <p className="muted small">
          Used only to compute the recommendations above (auto-suggested from
          weight + activity).
        </p>
      </details>

      <button className="btn" onClick={save} disabled={saving}>
        {saving ? "Saving…" : "Save targets"}
      </button>
    </div>
  );
}
