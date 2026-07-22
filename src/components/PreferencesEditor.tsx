import { useCallback, useEffect, useState } from "react";
import {
  deletePreference,
  type IngredientPreference,
  listPreferences,
  upsertPreference,
} from "../lib/data";
import { IngredientPicker, type IngredientValue } from "./IngredientPicker";
import type { PreferenceLevel } from "../lib/types";

const LEVELS: { value: PreferenceLevel; label: string }[] = [
  { value: "allergy", label: "Allergy" },
  { value: "never", label: "Never" },
  { value: "avoid", label: "Avoid" },
  { value: "ok", label: "OK" },
];

/** Allergy/aversion editor for one member, embeddable anywhere (household
 *  expansion, the standalone preferences route). Self-loads its list. */
export function PreferencesEditor({
  memberId,
  memberName,
  kitchenId,
  onChanged,
}: {
  memberId: string;
  memberName: string;
  kitchenId: string;
  onChanged?: () => void;
}) {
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
    try {
      setPrefs(await listPreferences(memberId));
    } catch (e) {
      setError((e as Error)?.message ?? String(e));
    } finally {
      setLoading(false);
    }
  }, [memberId]);

  useEffect(() => {
    setLoading(true);
    refresh();
  }, [refresh]);

  async function add() {
    if (!pick.name.trim()) {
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
      onChanged?.();
    } catch (e) {
      setError((e as Error)?.message ?? String(e));
    } finally {
      setBusy(false);
    }
  }

  async function changeLevel(p: IngredientPreference, next: PreferenceLevel) {
    setError(null);
    setPrefs((list) =>
      list.map((x) => (x.id === p.id ? { ...x, level: next } : x))
    );
    try {
      await upsertPreference(memberId, {
        ingredient: p.ingredient,
        level: next,
        ingredientId: p.ingredient_id,
      });
      onChanged?.();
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
      onChanged?.();
    } catch (e) {
      setError((e as Error)?.message ?? String(e));
    }
  }

  if (loading) return <p className="muted small">Loading…</p>;

  return (
    <div className="stack">
      {error && <div className="error">{error}</div>}

      <p className="muted small">
        Allergies and "never" on a structural ingredient keep a recipe out of{" "}
        {memberName}'s plan; "avoid" just lowers its score.
      </p>
      <div className="ingredient-row">
        <div className="grow">
          <IngredientPicker
            value={pick}
            kitchenId={kitchenId}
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
    </div>
  );
}
