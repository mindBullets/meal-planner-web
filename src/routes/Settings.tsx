import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../lib/AuthContext";
import { useKitchen } from "../lib/KitchenContext";
import { listMembers } from "../lib/data";
import type { Member } from "../lib/types";

export function SettingsPage() {
  const { user, signOut } = useAuth();
  const { activeKitchenId, activeKitchenName, memberships, setActiveKitchen } =
    useKitchen();
  const [members, setMembers] = useState<Member[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!activeKitchenId) return;
    setLoading(true);
    setError(null);
    listMembers(activeKitchenId)
      .then(setMembers)
      .catch((e) => setError(e?.message ?? String(e)))
      .finally(() => setLoading(false));
  }, [activeKitchenId]);

  return (
    <div className="page">
      <h1>Settings</h1>

      {memberships.length > 1 && (
        <section className="panel">
          <h2>Active kitchen</h2>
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
        </section>
      )}

      <section className="panel">
        <h2>Household — {activeKitchenName}</h2>
        {loading
          ? <p className="muted">Loading…</p>
          : error
          ? <p className="error">{error}</p>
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
