import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { BackLink } from "../components/BackLink";
import { MacroTargetsEditor } from "../components/MacroTargetsEditor";
import { getMember } from "../lib/data";
import type { Member } from "../lib/types";

/** Standalone route wrapper — the editor itself lives in components/ and is
 *  also embedded in the household member expansion. */
export function MemberMacrosPage() {
  const { memberId } = useParams();
  const navigate = useNavigate();
  const [member, setMember] = useState<Member | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!memberId) return;
    let cancelled = false;
    getMember(memberId)
      .then((m) => {
        if (!cancelled) setMember(m);
      })
      .catch((e) => {
        if (!cancelled) setError((e as Error)?.message ?? String(e));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [memberId]);

  if (loading) {
    return <div className="page"><p className="muted">Loading…</p></div>;
  }
  if (!member) {
    return (
      <div className="page">
        <p className="error">{error ?? "Member not found."}</p>
      </div>
    );
  }
  if (member.role === "child") {
    return (
      <div className="page">
        <BackLink to="/settings/members">Household</BackLink>
        <div className="page-head">
          <h1>{member.name}</h1>
        </div>
        <div className="empty">
          <p>Children aren't given a calorie target.</p>
          <p className="muted">They're planned for by grocery portion instead.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="page">
      <BackLink to="/settings/members">Household</BackLink>
      <div className="page-head">
        <h1>{member.name}'s targets</h1>
      </div>
      <MacroTargetsEditor
        member={member}
        onSaved={() => navigate("/settings/members")}
      />
    </div>
  );
}
