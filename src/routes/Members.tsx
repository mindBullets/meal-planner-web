import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { BackLink } from "../components/BackLink";
import { MacroTargetsEditor } from "../components/MacroTargetsEditor";
import { PreferencesEditor } from "../components/PreferencesEditor";
import { useKitchen } from "../lib/KitchenContext";
import { useToast } from "../lib/ToastContext";
import { useConfirm } from "../lib/ConfirmContext";
import {
  createManagedMember,
  deleteMember,
  type IngredientPreference,
  listKitchenPreferences,
  listMembers,
  updateMember,
} from "../lib/data";
import { deriveTargets } from "../lib/macroMath";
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

/** Compact "2 allergies · 1 avoid" chips with the pref-dot colors. */
function PrefSummary({ prefs }: { prefs: IngredientPreference[] }) {
  const counts = { allergy: 0, never: 0, avoid: 0 };
  for (const p of prefs) {
    if (p.level in counts) counts[p.level as keyof typeof counts]++;
  }
  const parts = (
    [
      ["allergy", counts.allergy, counts.allergy === 1 ? "allergy" : "allergies"],
      ["never", counts.never, "never"],
      ["avoid", counts.avoid, "avoid"],
    ] as const
  ).filter(([, n]) => n > 0);
  if (parts.length === 0) return null;
  return (
    <span className="pref-summary">
      {parts.map(([level, n, label]) => (
        <span key={level} className="pref-count" title={`${n} ${label}`}>
          <span className={"pref-dot " + level} />
          {n} {label}
        </span>
      ))}
    </span>
  );
}

function MemberCard({
  member,
  prefs,
  kitchenId,
  expanded,
  canRemove,
  onToggle,
  onChanged,
}: {
  member: Member;
  prefs: IngredientPreference[];
  kitchenId: string;
  expanded: boolean;
  canRemove: boolean;
  onToggle: () => void;
  onChanged: () => Promise<void>;
}) {
  const confirm = useConfirm();
  const toast = useToast();
  const [name, setName] = useState(member.name);
  const [role, setRole] = useState<MemberRole>(member.role);
  const [portion, setPortion] = useState(member.eater_factor ?? 1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const flexible = member.plan_mode === "flexible";
  const targets = deriveTargets(member);

  async function saveProfile() {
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
      toast("Saved");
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
    try {
      await deleteMember(member.id);
      await onChanged();
    } catch (e) {
      setError((e as Error)?.message ?? String(e));
      setBusy(false);
    }
  }

  return (
    <div className={"slot member-card" + (expanded ? " open" : "")}>
      <button
        type="button"
        className="member-head"
        aria-expanded={expanded}
        onClick={onToggle}
      >
        <span className="member-title">
          {member.name}
          {member.is_owner && <span className="badge">owner</span>}
          <span className="caret" aria-hidden="true">
            {expanded ? "▾" : "▸"}
          </span>
        </span>
        <span className="member-meta">
          <span className="muted small">
            {member.role}
            {flexible
              ? ` · ${portionLabel(member.eater_factor ?? 1)}`
              : targets
              ? ` · ${targets.kcal.toLocaleString()} kcal · ${targets.proteinG}p / ${targets.carbG}c / ${targets.fatG}f`
              : " · no targets yet"}
          </span>
          <PrefSummary prefs={prefs} />
        </span>
      </button>

      {expanded && (
        <div className="member-expand">
          <section className="member-sec">
            <h3 className="quickview-h">Profile</h3>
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
            </div>
            {error && <div className="error">{error}</div>}
            <div className="row" style={{ gap: 8 }}>
              <button className="btn tiny" onClick={saveProfile} disabled={busy}>
                {busy ? "Saving…" : "Save profile"}
              </button>
              <Link
                className="btn tiny secondary"
                to={`/settings/members/${member.id}/weight`}
              >
                Weight log
              </Link>
              {canRemove && (
                <button
                  className="btn tiny secondary"
                  onClick={remove}
                  disabled={busy}
                >
                  Remove from kitchen
                </button>
              )}
            </div>
          </section>

          {member.role !== "child" && (
            <section className="member-sec">
              <h3 className="quickview-h">Macro targets</h3>
              <MacroTargetsEditor
                member={member}
                onSaved={() => {
                  toast("Targets saved");
                  onChanged();
                }}
              />
            </section>
          )}

          <section className="member-sec">
            <h3 className="quickview-h">Allergies & preferences</h3>
            <PreferencesEditor
              memberId={member.id}
              memberName={member.name}
              kitchenId={kitchenId}
              onChanged={onChanged}
            />
          </section>
        </div>
      )}
    </div>
  );
}

export function MembersPage() {
  const { activeKitchenId, activeMemberId, activeKitchenName } = useKitchen();
  const toast = useToast();
  const [members, setMembers] = useState<Member[]>([]);
  const [prefsByMember, setPrefsByMember] = useState<
    Map<string, IngredientPreference[]>
  >(new Map());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);

  const [newName, setNewName] = useState("");
  const [newRole, setNewRole] = useState<MemberRole>("child");
  const [newPortion, setNewPortion] = useState(1);
  const [adding, setAdding] = useState(false);

  const refresh = useCallback(async () => {
    if (!activeKitchenId) return;
    try {
      const [ms, prefs] = await Promise.all([
        listMembers(activeKitchenId),
        listKitchenPreferences(activeKitchenId),
      ]);
      setMembers(ms);
      setPrefsByMember(prefs);
    } catch (e) {
      setError((e as Error)?.message ?? String(e));
    } finally {
      setLoading(false);
    }
  }, [activeKitchenId]);

  useEffect(() => {
    setLoading(true);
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

  if (!activeKitchenId) return null;

  return (
    <div className="page">
      <BackLink to="/settings">Settings</BackLink>
      <div className="page-head">
        <h1>Household</h1>
        <span className="muted small">{activeKitchenName}</span>
      </div>

      {error && <div className="error">{error}</div>}

      {loading ? <p className="muted">Loading…</p> : (
        <div className="slots">
          {members.map((m) => (
            <MemberCard
              key={m.id}
              member={m}
              prefs={prefsByMember.get(m.id) ?? []}
              kitchenId={activeKitchenId}
              expanded={expanded === m.id}
              canRemove={!m.is_owner && m.id !== activeMemberId}
              onToggle={() => setExpanded((cur) => (cur === m.id ? null : m.id))}
              onChanged={refresh}
            />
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
