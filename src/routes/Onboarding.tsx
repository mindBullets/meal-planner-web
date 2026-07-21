import { type FormEvent, useEffect, useRef, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { useAuth } from "../lib/AuthContext";
import { useKitchen } from "../lib/KitchenContext";
import { createKitchen, suggestMaintenance } from "../lib/functions";
import { ACTIVITY_LABEL, ACTIVITY_LEVELS, type ActivityLevel } from "../lib/types";

type WeightUnit = "kg" | "lb";
const KG_TO_G = 1000;
const LB_TO_G = 453.592;

function toGrams(weight: number, unit: WeightUnit): number {
  return Math.round(weight * (unit === "kg" ? KG_TO_G : LB_TO_G));
}

export function Onboarding() {
  const { signOut } = useAuth();
  const { memberships, loading, refresh } = useKitchen();
  const navigate = useNavigate();

  const [kitchenName, setKitchenName] = useState("");
  const [ownerName, setOwnerName] = useState("");
  const [weight, setWeight] = useState("");
  const [weightUnit, setWeightUnit] = useState<WeightUnit>("kg");
  const [activity, setActivity] = useState<ActivityLevel>("moderate");
  const [kcal, setKcal] = useState("");
  const kcalEdited = useRef(false);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Live maintenance suggestion (debounced) unless the user has typed their own.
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

  // Already onboarded (e.g. refreshed the page) → into the app.
  if (!loading && memberships.length > 0) {
    return <Navigate to="/plan" replace />;
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const w = parseFloat(weight);
    const k = parseInt(kcal, 10);
    if (!kitchenName.trim() || !ownerName.trim()) {
      return setError("Kitchen name and your name are required.");
    }
    if (!w || w <= 0) return setError("Enter a valid bodyweight.");
    if (!k || k <= 0) return setError("Enter your daily calories.");

    setBusy(true);
    const { error } = await createKitchen({
      kitchenName: kitchenName.trim(),
      ownerName: ownerName.trim(),
      bodyweightG: toGrams(w, weightUnit),
      activity,
      maintenanceKcal: k,
    });
    if (error) {
      setBusy(false);
      return setError(error.messages.join(" ") || "Couldn't create your kitchen.");
    }
    await refresh();
    navigate("/plan", { replace: true });
  }

  return (
    <div className="center">
      <form className="card wide" onSubmit={submit}>
        <h1>Set up your kitchen</h1>
        <p className="muted">
          Create your household. You can add other people afterward in Settings.
        </p>

        <label>
          Kitchen name
          <input
            value={kitchenName}
            onChange={(e) => setKitchenName(e.target.value)}
            placeholder="The Smith Kitchen"
            maxLength={80}
            required
          />
        </label>

        <label>
          Your name
          <input
            value={ownerName}
            onChange={(e) => setOwnerName(e.target.value)}
            placeholder="Alex"
            maxLength={60}
            required
          />
        </label>

        <div className="row">
          <label className="grow">
            Bodyweight
            <input
              type="number"
              inputMode="decimal"
              value={weight}
              onChange={(e) => setWeight(e.target.value)}
              min={1}
              step="0.1"
              required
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
          Daily calories
          <input
            type="number"
            inputMode="numeric"
            value={kcal}
            onChange={(e) => {
              kcalEdited.current = true;
              setKcal(e.target.value);
            }}
            min={1}
            placeholder="auto-suggested from your weight"
            required
          />
        </label>
        <p className="muted small">
          We estimate this from your weight and activity — adjust it if you track
          your own target.
        </p>

        {error && <div className="error">{error}</div>}

        <button type="submit" disabled={busy}>
          {busy ? "Creating…" : "Create kitchen"}
        </button>
        <button type="button" className="link" onClick={signOut}>
          Sign out
        </button>
      </form>
    </div>
  );
}
