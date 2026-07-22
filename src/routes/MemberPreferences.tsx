import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { BackLink } from "../components/BackLink";
import { PreferencesEditor } from "../components/PreferencesEditor";
import { useKitchen } from "../lib/KitchenContext";
import { getMember } from "../lib/data";
import type { Member } from "../lib/types";

/** Standalone route wrapper — the editor itself lives in components/ and is
 *  also embedded in the household member expansion. */
export function MemberPreferencesPage() {
  const { memberId } = useParams();
  const { activeKitchenId } = useKitchen();
  const [member, setMember] = useState<Member | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!memberId) return;
    let cancelled = false;
    getMember(memberId)
      .then((m) => {
        if (!cancelled) setMember(m);
      })
      .catch(() => {})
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
  if (!member || !activeKitchenId) {
    return <div className="page"><p className="error">Member not found.</p></div>;
  }

  return (
    <div className="page">
      <BackLink to="/settings/members">Household</BackLink>
      <div className="page-head">
        <h1>{member.name}'s preferences</h1>
        <Link
          className="btn tiny secondary"
          to={`/settings/members/${member.id}/weight`}
        >
          Weight log
        </Link>
      </div>
      <section className="panel">
        <PreferencesEditor
          memberId={member.id}
          memberName={member.name}
          kitchenId={activeKitchenId}
        />
      </section>
    </div>
  );
}
