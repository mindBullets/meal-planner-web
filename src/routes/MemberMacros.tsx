import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { BackLink } from "../components/BackLink";
import { getMember, updateMember } from "../lib/data";
import { computeMacros, suggestMaintenance } from "../lib/functions";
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
  { value: "maintain", label: "Maintain" },
  { value: "cut", label: "Cut (lose)" },
  { value: "bulk", label: "Bulk (gain)" },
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

export function MemberMacrosPage() {
  const { memberId } = useParams();
  const navigate = useNavigate();

  const [member, setMember] = useState<Member | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [weight, setWeight] = useState("");
  const [weightUnit, setWeightUnit] = useState<WeightUnit>("kg");
  const [activity, setActivity] = useState<ActivityLevel>("moderate");
  const [kcal, setKcal] = useState("");
  const [phase, setPhase] = useState<PhaseType>("maintain");
  const [aggressiveness, setAggressiveness] = useState(2);
  const kcalEdited = useRef(false);

  const [preview, setPreview] = useState<Macros | null>(null);
  const [previewWarnings, setPreviewWarnings] = useState<string[]>([]);

  // carb/fat split isn't edited here — carry the member's stored ratios (or 50/50).
  const carbFat = useRef<{ carb: number; fat: number }>({ carb: 0.5, fat: 0.5 });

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
          setWeight(String(fromGrams(m.bodyweight_g, m.unit_pref === "imperial" ? "lb" : "kg")));
        }
        if (m.activity_level) setActivity(m.activity_level);
        if (m.maintenance_kcal) {
          setKcal(String(m.maintenance_kcal));
          kcalEdited.current = true;
        }
        if (m.phase) setPhase(m.phase);
        if (m.aggressiveness) setAggressiveness(m.aggressiveness);
        const c = m.carb_ratio ?? 0.5;
        const f = m.fat_ratio ?? 0.5;
        const sum = c + f;
        carbFat.current = sum > 0 ? { carb: c / sum, fat: f / sum } : { carb: 0.5, fat: 0.5 };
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

  // Live maintenance suggestion (unless the user typed their own).
  useEffect(() => {
    const w = parseFloat(weight);
    if (!w || w <= 0 || kcalEdited.current) return;
    const bodyweightG = toGrams(w, weightUnit);
    const t = setTimeout(async () => {
      const { data } = await suggestMaintenance(bodyweightG, activity);
      if (data && !kcalEdited.current) setKcal(String(data.maintenanceKcal));
    }, 350);
    return () => clearTimeout(t);
  }, [weight, weightUnit, activity]);

  // Live macro preview via the engine.
  useEffect(() => {
    const w = parseFloat(weight);
    const k = parseInt(kcal, 10);
    if (!w || w <= 0 || !k || k <= 0) {
      setPreview(null);
      return;
    }
    const t = setTimeout(async () => {
      const { data } = await computeMacros({
        maintenanceKcal: k,
        phase,
        aggressiveness,
        protein: { mode: "anchor", bodyweightG: toGrams(w, weightUnit) },
        carbFatRatio: carbFat.current,
      });
      if (data) {
        setPreview(data.targets);
        setPreviewWarnings(data.warnings);
      }
    }, 300);
    return () => clearTimeout(t);
  }, [weight, weightUnit, kcal, phase, aggressiveness]);

  async function save() {
    if (!member) return;
    setError(null);
    const w = parseFloat(weight);
    const k = parseInt(kcal, 10);
    if (!w || w <= 0) return setError("Enter a valid bodyweight.");
    if (!k || k <= 0) return setError("Enter daily maintenance calories.");
    setSaving(true);
    try {
      await updateMember(member.id, {
        plan_mode: "structured",
        protein_anchor_mode: "anchor",
        bodyweight_g: toGrams(w, weightUnit),
        maintenance_kcal: k,
        activity_level: activity,
        phase,
        aggressiveness: phase === "maintain" ? 2 : aggressiveness,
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
            value={kcal}
            onChange={(e) => {
              kcalEdited.current = true;
              setKcal(e.target.value);
            }}
          />
        </label>
        <p className="muted small">
          Auto-suggested from weight + activity — override if you track your own.
        </p>
      </section>

      <section className="panel">
        <h2>Phase</h2>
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
        </div>
        {phase !== "maintain" && (
          <label>
            Intensity
            <select
              value={aggressiveness}
              onChange={(e) => setAggressiveness(Number(e.target.value))}
            >
              {INTENSITY.map((i) => (
                <option key={i.value} value={i.value}>{i.label}</option>
              ))}
            </select>
          </label>
        )}
        <p className="muted small">
          Cut lowers calories, bulk raises them; protein stays anchored to
          bodyweight.
        </p>
      </section>

      {preview && (
        <section className="panel">
          <h2>Daily target</h2>
          <div className="macro-preview">
            <div className="macro-tile">
              <span className="macro-n">{preview.kcal}</span>
              <span className="macro-l">kcal</span>
            </div>
            <div className="macro-tile">
              <span className="macro-n">{preview.proteinG}g</span>
              <span className="macro-l">protein</span>
            </div>
            <div className="macro-tile">
              <span className="macro-n">{preview.carbG}g</span>
              <span className="macro-l">carbs</span>
            </div>
            <div className="macro-tile">
              <span className="macro-n">{preview.fatG}g</span>
              <span className="macro-l">fat</span>
            </div>
          </div>
          {previewWarnings.map((w, i) => (
            <p key={i} className="muted small">⚠ {w}</p>
          ))}
        </section>
      )}

      <button className="btn" onClick={save} disabled={saving}>
        {saving ? "Saving…" : "Save target"}
      </button>
    </div>
  );
}
