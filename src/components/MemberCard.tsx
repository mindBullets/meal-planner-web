import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { MacroTargetsEditor } from "./MacroTargetsEditor";
import { PreferencesEditor } from "./PreferencesEditor";
import { useConfirm } from "../lib/ConfirmContext";
import {
  deleteMember,
  type IngredientPreference,
  updateMember,
} from "../lib/data";
import { deriveTargets } from "../lib/macroMath";
import type { Member, MemberRole } from "../lib/types";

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

/** One household member: collapsed row (name left, macros right, pref chips) →
 *  expands in place. Name + role edit directly in the header and AUTOSAVE on
 *  blur/change — there is no save button anywhere on the card. */
export function MemberCard({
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
  onChanged: () => Promise<void> | void;
}) {
  const confirm = useConfirm();
  const [name, setName] = useState(member.name);
  const [role, setRole] = useState<MemberRole>(member.role);
  const [status, setStatus] = useState<"idle" | "saving" | "saved">("idle");
  const [error, setError] = useState<string | null>(null);
  const lastSaved = useRef({ name: member.name, role: member.role });

  // Track upstream changes for THIS member only (refreshes must not clobber typing).
  useEffect(() => {
    setName(member.name);
    setRole(member.role);
    lastSaved.current = { name: member.name, role: member.role };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [member.id]);

  const targets = deriveTargets(member);
  const noLogin = member.role === "adult" && !member.user_id;

  async function saveProfile(next?: { role?: MemberRole }) {
    const n = name.trim();
    const r = next?.role ?? role;
    if (!n) {
      setError("Name can't be empty.");
      return;
    }
    if (n === lastSaved.current.name && r === lastSaved.current.role) return;
    setStatus("saving");
    setError(null);
    try {
      await updateMember(member.id, { name: n, role: r });
      lastSaved.current = { name: n, role: r };
      setStatus("saved");
      setTimeout(() => setStatus((s) => (s === "saved" ? "idle" : s)), 1800);
      await onChanged();
    } catch (e) {
      setStatus("idle");
      setError((e as Error)?.message ?? String(e));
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
    try {
      await deleteMember(member.id);
      await onChanged();
    } catch (e) {
      setError((e as Error)?.message ?? String(e));
    }
  }

  return (
    <div className={"slot member-card" + (expanded ? " open" : "")}>
      <div className="member-head-row">
        {expanded
          ? (
            <>
              <input
                className="member-name-in"
                value={name}
                aria-label="Member name"
                onChange={(e) => setName(e.target.value)}
                onBlur={() => saveProfile()}
              />
              <select
                className="member-role-in"
                value={role}
                aria-label="Role"
                onChange={(e) => {
                  const r = e.target.value as MemberRole;
                  setRole(r);
                  saveProfile({ role: r });
                }}
              >
                <option value="adult">Adult</option>
                <option value="child">Child</option>
              </select>
              {member.is_owner && <span className="badge">owner</span>}
              <span className="save-status" aria-live="polite">
                {status === "saving"
                  ? "Saving…"
                  : status === "saved"
                  ? "Saved ✓"
                  : ""}
              </span>
              <span className="spacer" />
              <button
                type="button"
                className="icon-btn"
                aria-label={`Collapse ${member.name}`}
                onClick={onToggle}
              >
                ▾
              </button>
            </>
          )
          : (
            <button
              type="button"
              className="member-head"
              aria-expanded={false}
              onClick={onToggle}
            >
              <span className="member-title">
                {member.name}
                {member.is_owner && <span className="badge">owner</span>}
                {noLogin && (
                  <span className="badge subtle" title="No login yet — invite them">
                    no login
                  </span>
                )}
                <span className="caret" aria-hidden="true">▸</span>
              </span>
              <span className="spacer" />
              <span className="member-macros muted small">
                {targets
                  ? `${targets.kcal.toLocaleString()} kcal · ${targets.proteinG}p / ${targets.carbG}c / ${targets.fatG}f`
                  : member.role}
              </span>
              <PrefSummary prefs={prefs} />
            </button>
          )}
      </div>

      {expanded && (
        <div className="member-expand">
          {error && <div className="error">{error}</div>}

          <div className="row" style={{ gap: 8, alignItems: "center" }}>
            <Link
              className="btn tiny secondary"
              to={`/settings/members/${member.id}/weight`}
            >
              Weight log
            </Link>
            {noLogin && (
              <Link
                className="btn tiny secondary"
                to="/settings/invite"
                title="Create an invite so they can log in and claim this profile"
              >
                Invite to log in
              </Link>
            )}
            <span className="spacer" />
            {canRemove && (
              <button
                type="button"
                className="btn tiny secondary"
                onClick={remove}
              >
                Remove from kitchen
              </button>
            )}
          </div>

          {member.role !== "child" && (
            <section className="member-sec">
              <h3 className="quickview-h">Macro targets</h3>
              <MacroTargetsEditor member={member} onSaved={onChanged} />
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
