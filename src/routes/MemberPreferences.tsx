import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useKitchen } from "../lib/KitchenContext";
import {
  deletePreference,
  getMember,
  type IngredientPreference,
  listPreferences,
  upsertPreference,
} from "../lib/data";
import {
  IngredientPicker,
  type IngredientValue,
} from "../components/IngredientPicker";
import type { Member, PreferenceLevel } from "../lib/types";

const LEVELS: { value: PreferenceLevel; label: string }[] = [
  { value: "allergy", label: "Allergy" },
  { value: "never", label: "Never" },
  { value: "avoid", label: "Avoid" },
  { value: "ok", label: "OK" },
];

export function MemberPreferencesPage() {
  const { memberId } = useParams();
  const { activeKitchenId } = useKitchen();

  const [member, setMember] = useState<Member | null>(null);
  const [prefs, setPrefs] = useState<IngredientPreference[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [pick, setPick] = useState<IngredientValue>({
    ingredientId: null,
    name: "",
  });
  const [level, setLevel] = useState<PreferenceLevel>("avoid");

  const refresh = useCallback(async () => {
    if (!memberId) return;
    setLoading(true);
    try {
      const [m, p] = await Promise.all([
        getMember(memberId),
        listPreferences(memberId),
      ]);
      setMember(m);
      setPrefs(p);
    } catch (e) {
      setError((e as Error)?.message ?? String(e));
    } finally {
      setLoading(false);
    }
  }, [memberId]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  async function add() {
    if (!memberId || !pick.name.trim()) {
      setError("Search for an ingredient first.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await upsertPreference(memberId, {
        ingredient: pick.name.trim(),
        level,
        ingredientId: pick.ingredientId,
      });
      setPick({ ingredientId: null, name: "" });
      setLevel("avoid");
      await refresh();
    } catch (e) {
      setError((e as Error)?.message ?? String(e));
    } finally {
      setBusy(false);
    }
  }

  async function changeLevel(p: IngredientPreference, next: PreferenceLevel) {
    if (!memberId) return;
    setError(null);
    // optimistic
    setPrefs((list) =>
      list.map((x) => (x.id === p.id ? { ...x, level: next } : x))
    );
    try {
      await upsertPreference(memberId, {
        ingredient: p.ingredient,
        level: next,
        ingredientId: p.ingredient_id,
      });
    } catch (e) {
      setError((e as Error)?.message ?? String(e));
      await refresh();
    }
  }

  async function remove(id: string) {
    setError(null);
    try {
      await deletePreference(id);
      setPrefs((list) => list.filter((x) => x.id !== id));
    } catch (e) {
      setError((e as Error)?.message ?? String(e));
    }
  }

  if (loading) {
    return <div className="page"><p className="muted">Loading…</p></div>;
  }
  if (!member || !activeKitchenId) {
    return <div className="page"><p className="error">Member not found.</p></div>;
  }

  return (
    <div className="page">
      <div className="page-head">
        <h1>{member.name}'s preferences</h1>
        <div className="row" style={{ gap: 8 }}>
          <Link
            className="btn tiny secondary"
            to={`/settings/members/${member.id}/weight`}
          >
            Weight log
          </Link>
          <Link className="btn tiny secondary" to="/settings/members">
            ← Household
          </Link>
        </div>
      </div>

      {error && <div className="error">{error}</div>}

      <section className="panel">
        <h2>Add a preference</h2>
        <p className="muted small">
          Allergies and "never" on a structural ingredient keep a recipe out of{" "}
          {member.name}'s plan; "avoid" just lowers its score.
        </p>
        <div className="ingredient-row">
          <div className="grow">
            <IngredientPicker
              value={pick}
              kitchenId={activeKitchenId}
              onChange={setPick}
            />
          </div>
          <select
            className="unit"
            value={level}
            onChange={(e) => setLevel(e.target.value as PreferenceLevel)}
          >
            {LEVELS.map((l) => (
              <option key={l.value} value={l.value}>{l.label}</option>
            ))}
          </select>
          <button className="btn tiny" onClick={add} disabled={busy}>
            {busy ? "…" : "Add"}
          </button>
        </div>
      </section>

      <section className="panel">
        <h2>Current preferences</h2>
        {prefs.length === 0
          ? <p className="muted small">No preferences yet.</p>
          : (
            <ul className="list">
              {prefs.map((p) => (
                <li key={p.id} className="list-row">
                  <span className="grow">
                    {p.ingredient}
                    <span className={"pref-dot " + p.level} title={p.level} />
                  </span>
                  <select
                    className="unit"
                    value={p.level}
                    onChange={(e) =>
                      changeLevel(p, e.target.value as PreferenceLevel)}
                  >
                    {LEVELS.map((l) => (
                      <option key={l.value} value={l.value}>{l.label}</option>
                    ))}
                  </select>
                  <button
                    className="btn tiny secondary"
                    onClick={() => remove(p.id)}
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
