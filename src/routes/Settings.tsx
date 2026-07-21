import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../lib/AuthContext";
import { useKitchen } from "../lib/KitchenContext";
import { useToast } from "../lib/ToastContext";
import { listMembers, updateKitchenName, updateMember } from "../lib/data";
import type { Member, UnitPref } from "../lib/types";

export function SettingsPage() {
  const { user, signOut } = useAuth();
  const {
    activeKitchenId,
    activeKitchenName,
    activeMemberId,
    memberships,
    setActiveKitchen,
    refresh,
  } = useKitchen();

  const toast = useToast();
  const [members, setMembers] = useState<Member[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [kitchenName, setKitchenName] = useState("");
  const [savingName, setSavingName] = useState(false);
  const [unit, setUnit] = useState<UnitPref>("metric");

  useEffect(() => {
    if (!activeKitchenId) return;
    setLoading(true);
    setError(null);
    listMembers(activeKitchenId)
      .then((ms) => {
        setMembers(ms);
        const me = ms.find((m) => m.id === activeMemberId);
        if (me) setUnit(me.unit_pref);
      })
      .catch((e) => setError(e?.message ?? String(e)))
      .finally(() => setLoading(false));
  }, [activeKitchenId, activeMemberId]);

  useEffect(() => {
    setKitchenName(activeKitchenName ?? "");
  }, [activeKitchenName]);

  async function saveKitchenName() {
    if (!activeKitchenId || !kitchenName.trim()) return;
    setSavingName(true);
    setError(null);
    try {
      await updateKitchenName(activeKitchenId, kitchenName.trim());
      await refresh(); // updates the header + switcher label
      toast("Kitchen renamed");
    } catch (e) {
      setError((e as Error)?.message ?? String(e));
    } finally {
      setSavingName(false);
    }
  }

  async function changeUnit(next: UnitPref) {
    if (!activeMemberId) return;
    setUnit(next); // optimistic
    setError(null);
    try {
      await updateMember(activeMemberId, { unit_pref: next });
    } catch (e) {
      setUnit((u) => (u === next ? (next === "metric" ? "imperial" : "metric") : u));
      setError((e as Error)?.message ?? String(e));
    }
  }

  return (
    <div className="page">
      <h1>Settings</h1>

      {error && <div className="error">{error}</div>}

      <section className="panel">
        <h2>Kitchen</h2>
        {memberships.length > 1 && (
          <label>
            Active kitchen
            <select
              value={activeKitchenId ?? ""}
              onChange={(e) => setActiveKitchen(e.target.value)}
            >
              {memberships.map((m) => (
                <option key={m.kitchenId} value={m.kitchenId}>
                  {m.kitchenName}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          Kitchen name
          <input
            value={kitchenName}
            onChange={(e) => setKitchenName(e.target.value)}
            maxLength={80}
          />
        </label>
        <button
          className="btn"
          onClick={saveKitchenName}
          disabled={savingName || !kitchenName.trim() ||
            kitchenName.trim() === activeKitchenName}
        >
          {savingName ? "Saving…" : "Rename kitchen"}
        </button>
      </section>

      <section className="panel">
        <h2>Preferences</h2>
        <label>
          Units
          <div className="segmented" style={{ alignSelf: "flex-start" }}>
            {(["metric", "imperial"] as UnitPref[]).map((u) => (
              <button
                key={u}
                type="button"
                className={"seg" + (unit === u ? " active" : "")}
                onClick={() => changeUnit(u)}
              >
                {u === "metric" ? "Metric" : "Imperial"}
              </button>
            ))}
          </div>
        </label>
        <p className="muted small">
          How grocery amounts and recipes are shown to you.
        </p>
      </section>

      <section className="panel">
        <h2>Household — {activeKitchenName}</h2>
        {loading
          ? <p className="muted">Loading…</p>
          : (
            <ul className="list">
              {members.map((m) => (
                <li key={m.id} className="list-row">
                  <span>
                    {m.name}
                    {m.is_owner && <span className="badge">owner</span>}
                  </span>
                  <span className="muted small">{m.role} · {m.plan_mode}</span>
                </li>
              ))}
            </ul>
          )}
        <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
          <Link className="btn secondary" to="/settings/members">
            Manage members
          </Link>
          <Link className="btn secondary" to="/settings/invite">
            Invite someone
          </Link>
          <Link className="btn secondary" to="/settings/join">
            Join a kitchen
          </Link>
        </div>
      </section>

      <section className="panel">
        <h2>Account</h2>
        <p className="muted small">{user?.email}</p>
        <button className="secondary" onClick={signOut}>Sign out</button>
      </section>
    </div>
  );
}
