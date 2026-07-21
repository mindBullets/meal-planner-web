import { useCallback, useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { BackLink } from "../components/BackLink";
import {
  deleteWeightEntry,
  getMember,
  listWeightEntries,
  logWeight,
  type WeightEntry,
} from "../lib/data";
import { useToast } from "../lib/ToastContext";
import type { Member } from "../lib/types";

const LB_G = 453.59237;

function unitFor(m: Member): "kg" | "lb" {
  return m.unit_pref === "imperial" ? "lb" : "kg";
}
function toGrams(w: number, unit: "kg" | "lb"): number {
  return Math.round(w * (unit === "kg" ? 1000 : LB_G));
}
function fromGrams(g: number, unit: "kg" | "lb"): number {
  const v = unit === "kg" ? g / 1000 : g / LB_G;
  return Math.round(v * 10) / 10;
}
function todayLocalISO(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}
function prettyDate(iso: string): string {
  return new Date(iso + "T00:00:00").toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

export function WeightLogPage() {
  const { memberId } = useParams();
  const toast = useToast();
  const [member, setMember] = useState<Member | null>(null);
  const [entries, setEntries] = useState<WeightEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [weight, setWeight] = useState("");
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    if (!memberId) return;
    setLoading(true);
    try {
      const [m, es] = await Promise.all([
        getMember(memberId),
        listWeightEntries(memberId),
      ]);
      setMember(m);
      setEntries(es);
    } catch (e) {
      setError((e as Error)?.message ?? String(e));
    } finally {
      setLoading(false);
    }
  }, [memberId]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  async function log() {
    if (!memberId || !member) return;
    const w = parseFloat(weight);
    if (!w || w <= 0) {
      setError("Enter a valid weight.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await logWeight(memberId, todayLocalISO(), toGrams(w, unitFor(member)));
      setWeight("");
      toast("Weight logged");
      await refresh();
    } catch (e) {
      setError((e as Error)?.message ?? String(e));
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    setError(null);
    try {
      await deleteWeightEntry(id);
      setEntries((es) => es.filter((e) => e.id !== id));
    } catch (e) {
      setError((e as Error)?.message ?? String(e));
    }
  }

  if (loading) {
    return <div className="page"><p className="muted">Loading…</p></div>;
  }
  if (!member) {
    return <div className="page"><p className="error">Member not found.</p></div>;
  }

  const unit = unitFor(member);

  return (
    <div className="page">
      <BackLink to="/settings/members">Household</BackLink>
      <div className="page-head">
        <h1>{member.name}'s weight</h1>
      </div>

      {error && <div className="error">{error}</div>}

      <section className="panel">
        <h2>Log today</h2>
        <div className="ingredient-row">
          <input
            className="grow"
            type="number"
            inputMode="decimal"
            min={0}
            step="0.1"
            placeholder={`Weight in ${unit}`}
            value={weight}
            onChange={(e) => setWeight(e.target.value)}
          />
          <span className="muted small">{unit}</span>
          <button className="btn" onClick={log} disabled={busy}>
            {busy ? "…" : "Log"}
          </button>
        </div>
        <p className="muted small">
          Logging again today overwrites today's entry.
        </p>
      </section>

      <section className="panel">
        <h2>Recent</h2>
        {entries.length === 0
          ? <p className="muted small">No entries yet.</p>
          : (
            <ul className="list">
              {entries.map((e) => (
                <li key={e.id} className="list-row">
                  <span className="grow">{prettyDate(e.entry_date)}</span>
                  <span className="muted small">
                    {fromGrams(e.value_g, unit)} {unit}
                  </span>
                  <button
                    className="btn tiny secondary"
                    onClick={() => remove(e.id)}
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          )}
      </section>
    </div>
  );
}
