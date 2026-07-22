import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useAuth } from "../lib/AuthContext";
import { useKitchen } from "../lib/KitchenContext";
import { useToast } from "../lib/ToastContext";
import { MemberCard } from "../components/MemberCard";
import {
  createManagedMember,
  type IngredientPreference,
  listKitchenPreferences,
  listMembers,
  updateKitchenName,
  updateMember,
} from "../lib/data";
import type { Member, MemberRole, UnitPref } from "../lib/types";

/** Household — the settings surface: members (expand-in-place cards), add
 *  someone, invites, kitchen, units, account. */
export function SettingsPage() {
  const { user, signOut } = useAuth();
  const {
    activeKitchenId,
    activeKitchenName,
    activeMemberId,
    memberships,
    setActiveKitchen,
    refresh: refreshKitchen,
  } = useKitchen();
  const toast = useToast();
  const [params, setParams] = useSearchParams();

  const [members, setMembers] = useState<Member[]>([]);
  const [prefsByMember, setPrefsByMember] = useState<
    Map<string, IngredientPreference[]>
  >(new Map());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(
    params.get("member"),
  );
  const scrolled = useRef(false);

  const [newName, setNewName] = useState("");
  const [newRole, setNewRole] = useState<MemberRole>("child");
  const [adding, setAdding] = useState(false);

  const [kitchenName, setKitchenName] = useState("");
  const [savingName, setSavingName] = useState(false);
  const [unit, setUnit] = useState<UnitPref>("metric");

  const refresh = useCallback(async () => {
    if (!activeKitchenId) return;
    try {
      const [ms, prefs] = await Promise.all([
        listMembers(activeKitchenId),
        listKitchenPreferences(activeKitchenId),
      ]);
      setMembers(ms);
      setPrefsByMember(prefs);
      const me = ms.find((m) => m.id === activeMemberId);
      if (me) setUnit(me.unit_pref);
    } catch (e) {
      setError((e as Error)?.message ?? String(e));
    } finally {
      setLoading(false);
    }
  }, [activeKitchenId, activeMemberId]);

  useEffect(() => {
    setLoading(true);
    refresh();
  }, [refresh]);

  useEffect(() => {
    setKitchenName(activeKitchenName ?? "");
  }, [activeKitchenName]);

  // Deep link (?member=<id>, from the sidebar): scroll the expanded card in.
  useEffect(() => {
    if (!expanded || scrolled.current || loading) return;
    scrolled.current = true;
    document.getElementById(`member-${expanded}`)?.scrollIntoView({
      block: "start",
      behavior: "smooth",
    });
  }, [expanded, loading]);

  // Sidebar clicks while already on /settings: follow the ?member= param.
  useEffect(() => {
    const fromUrl = params.get("member");
    if (fromUrl && fromUrl !== expanded) setExpanded(fromUrl);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  function toggle(id: string) {
    setExpanded((cur) => {
      const next = cur === id ? null : id;
      setParams(next ? { member: next } : {}, { replace: true });
      return next;
    });
  }

  async function add() {
    if (!activeKitchenId || !newName.trim()) {
      setError("Enter a name for the new member.");
      return;
    }
    setAdding(true);
    setError(null);
    try {
      await createManagedMember(activeKitchenId, {
        name: newName.trim(),
        role: newRole,
        eaterFactor: 1,
      });
      setNewName("");
      setNewRole("child");
      toast("Member added");
      await refresh();
    } catch (e) {
      setError((e as Error)?.message ?? String(e));
    } finally {
      setAdding(false);
    }
  }

  async function saveKitchenName() {
    if (!activeKitchenId || !kitchenName.trim()) return;
    setSavingName(true);
    setError(null);
    try {
      await updateKitchenName(activeKitchenId, kitchenName.trim());
      await refreshKitchen();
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
      setUnit((u) =>
        u === next ? (next === "metric" ? "imperial" : "metric") : u
      );
      setError((e as Error)?.message ?? String(e));
    }
  }

  if (!activeKitchenId) return null;

  return (
    <div className="page">
      <div className="page-head">
        <h1>Household</h1>
        <Link className="btn secondary" to="/settings/invite">
          Invite someone
        </Link>
      </div>

      {error && <div className="error">{error}</div>}

      {loading ? <p className="muted">Loading…</p> : (
        <div className="slots">
          {members.map((m) => (
            <div key={m.id} id={`member-${m.id}`}>
              <MemberCard
                member={m}
                prefs={prefsByMember.get(m.id) ?? []}
                kitchenId={activeKitchenId}
                expanded={expanded === m.id}
                canRemove={!m.is_owner && m.id !== activeMemberId}
                onToggle={() => toggle(m.id)}
                onChanged={refresh}
              />
            </div>
          ))}
        </div>
      )}

      <section className="panel">
        <h2>Add someone</h2>
        <p className="muted small">
          Add a household member without their own login (a child, or someone you
          plan for). They can claim their own login later with an invite.
        </p>
        <div className="row">
          <label className="grow">
            Name
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Sam"
            />
          </label>
          <label>
            Role
            <select
              value={newRole}
              onChange={(e) => setNewRole(e.target.value as MemberRole)}
            >
              <option value="child">Child</option>
              <option value="adult">Adult</option>
            </select>
          </label>
          <button className="btn" onClick={add} disabled={adding}>
            {adding ? "Adding…" : "Add member"}
          </button>
        </div>
      </section>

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
        <div className="row">
          <label className="grow">
            Kitchen name
            <input
              value={kitchenName}
              onChange={(e) => setKitchenName(e.target.value)}
              maxLength={80}
            />
          </label>
          <button
            className="btn secondary"
            onClick={saveKitchenName}
            disabled={savingName || !kitchenName.trim() ||
              kitchenName.trim() === activeKitchenName}
          >
            {savingName ? "Saving…" : "Rename"}
          </button>
        </div>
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
      </section>

      <section className="panel">
        <h2>Account</h2>
        <p className="muted small">{user?.email}</p>
        <button className="secondary" onClick={signOut}>Sign out</button>
      </section>
    </div>
  );
}
