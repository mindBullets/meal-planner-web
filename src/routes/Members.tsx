import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { BackLink } from "../components/BackLink";
import { useKitchen } from "../lib/KitchenContext";
import { useToast } from "../lib/ToastContext";
import { useConfirm } from "../lib/ConfirmContext";
import {
  createManagedMember,
  deleteMember,
  listMembers,
  updateMember,
} from "../lib/data";
import { type Member, type MemberRole } from "../lib/types";

const PORTIONS = [
  { value: 1, label: "Full portion" },
  { value: 0.75, label: "¾ portion" },
  { value: 0.5, label: "½ portion" },
  { value: 0.25, label: "¼ portion" },
];

function portionLabel(f: number): string {
  return PORTIONS.find((p) => p.value === f)?.label ?? `${f}× portion`;
}

function MemberRow({
  member,
  canRemove,
  onChanged,
}: {
  member: Member;
  canRemove: boolean;
  onChanged: () => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(member.name);
  const [role, setRole] = useState<MemberRole>(member.role);
  const [portion, setPortion] = useState(member.eater_factor ?? 1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const confirm = useConfirm();

  const flexible = member.plan_mode === "flexible";

  async function save() {
    if (!name.trim()) {
      setError("Name can't be empty.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await updateMember(member.id, {
        name: name.trim(),
        role,
        ...(flexible ? { eater_factor: portion } : {}),
      });
      setEditing(false);
      await onChanged();
    } catch (e) {
      setError((e as Error)?.message ?? String(e));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    const ok = await confirm({
      title: "Remove member",
      message: `Remove ${member.name} from the kitchen?`,
      confirmLabel: "Remove",
      danger: true,
    });
    if (!ok) return;
    setBusy(true);
    setError(null);
    try {
      await deleteMember(member.id);
      await onChanged();
    } catch (e) {
      setError((e as Error)?.message ?? String(e));
      setBusy(false);
    }
  }

  if (editing) {
    return (
      <li className="member-edit">
        <div className="row">
          <label className="grow">
            Name
            <input value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label>
            Role
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as MemberRole)}
            >
              <option value="adult">Adult</option>
              <option value="child">Child</option>
            </select>
          </label>
        </div>
        {flexible && (
          <label>
            Grocery portion
            <select
              value={portion}
              onChange={(e) => setPortion(Number(e.target.value))}
            >
              {PORTIONS.map((p) => (
                <option key={p.value} value={p.value}>{p.label}</option>
              ))}
            </select>
          </label>
        )}
        {error && <div className="error">{error}</div>}
        <div className="row" style={{ gap: 8 }}>
          <button className="btn tiny" onClick={save} disabled={busy}>
            {busy ? "Saving…" : "Save"}
          </button>
          <button
            className="btn tiny secondary"
            onClick={() => {
              setEditing(false);
              setName(member.name);
              setRole(member.role);
              setPortion(member.eater_factor ?? 1);
              setError(null);
            }}
            disabled={busy}
          >
            Cancel
          </button>
        </div>
      </li>
    );
  }

  return (
    <li className="list-row">
      <span className="grow">
        {member.name}
        {member.is_owner && <span className="badge">owner</span>}
        <span className="muted small">
          {" · "}{member.role} · {member.plan_mode}
          {flexible ? ` · ${portionLabel(member.eater_factor ?? 1)}` : ""}
        </span>
      </span>
      <Link className="btn tiny secondary" to={`/settings/members/${member.id}`}>
        Preferences
      </Link>
      {member.role === "adult" && (
        <Link
          className="btn tiny secondary"
          to={`/settings/members/${member.id}/macros`}
        >
          Macros
        </Link>
      )}
      <button className="btn tiny secondary" onClick={() => setEditing(true)}>
        Edit
      </button>
      {canRemove && (
        <button className="btn tiny secondary" onClick={remove} disabled={busy}>
          Remove
        </button>
      )}
    </li>
  );
}

export function MembersPage() {
  const { activeKitchenId, activeMemberId, activeKitchenName } = useKitchen();
  const toast = useToast();
  const [members, setMembers] = useState<Member[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [newName, setNewName] = useState("");
  const [newRole, setNewRole] = useState<MemberRole>("child");
  const [newPortion, setNewPortion] = useState(1);
  const [adding, setAdding] = useState(false);

  const refresh = useCallback(async () => {
    if (!activeKitchenId) return;
    setLoading(true);
    try {
      setMembers(await listMembers(activeKitchenId));
    } catch (e) {
      setError((e as Error)?.message ?? String(e));
    } finally {
      setLoading(false);
    }
  }, [activeKitchenId]);

  useEffect(() => {
    refresh();
  }, [refresh]);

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
        eaterFactor: newPortion,
      });
      setNewName("");
      setNewRole("child");
      setNewPortion(1);
      toast("Member added");
      await refresh();
    } catch (e) {
      setError((e as Error)?.message ?? String(e));
    } finally {
      setAdding(false);
    }
  }

  return (
    <div className="page">
      <BackLink to="/settings">Settings</BackLink>
      <div className="page-head">
        <h1>Household</h1>
      </div>

      {error && <div className="error">{error}</div>}

      <section className="panel">
        <h2>{activeKitchenName}</h2>
        {loading
          ? <p className="muted">Loading…</p>
          : (
            <ul className="list">
              {members.map((m) => (
                <MemberRow
                  key={m.id}
                  member={m}
                  canRemove={!m.is_owner && m.id !== activeMemberId}
                  onChanged={refresh}
                />
              ))}
            </ul>
          )}
      </section>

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
        </div>
        <label>
          Grocery portion
          <select
            value={newPortion}
            onChange={(e) => setNewPortion(Number(e.target.value))}
          >
            {PORTIONS.map((p) => (
              <option key={p.value} value={p.value}>{p.label}</option>
            ))}
          </select>
        </label>
        <button className="btn" onClick={add} disabled={adding}>
          {adding ? "Adding…" : "Add member"}
        </button>
      </section>
    </div>
  );
}
