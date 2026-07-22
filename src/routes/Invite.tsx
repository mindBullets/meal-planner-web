import { useCallback, useEffect, useState } from "react";
import { BackLink } from "../components/BackLink";
import { useKitchen } from "../lib/KitchenContext";
import { useToast } from "../lib/ToastContext";
import { createInvite, deleteInvite, type Invite, listInvites } from "../lib/data";
import type { MemberRole } from "../lib/types";

function daysLeft(iso: string): string {
  const ms = new Date(iso).getTime() - Date.now();
  if (ms <= 0) return "expired";
  const d = Math.ceil(ms / 86_400_000);
  return `expires in ${d} day${d === 1 ? "" : "s"}`;
}

export function InvitePage() {
  const { activeKitchenId, activeKitchenName } = useKitchen();
  const toast = useToast();
  const [invites, setInvites] = useState<Invite[]>([]);
  const [role, setRole] = useState<MemberRole>("adult");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!activeKitchenId) return;
    setLoading(true);
    try {
      setInvites(await listInvites(activeKitchenId));
    } catch (e) {
      setError((e as Error)?.message ?? String(e));
    } finally {
      setLoading(false);
    }
  }, [activeKitchenId]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  async function mint() {
    if (!activeKitchenId) return;
    setBusy(true);
    setError(null);
    try {
      await createInvite(activeKitchenId, role);
      await refresh();
      toast("Invite created");
    } catch (e) {
      setError((e as Error)?.message ?? String(e));
    } finally {
      setBusy(false);
    }
  }

  async function revoke(id: string) {
    setError(null);
    try {
      await deleteInvite(id);
      setInvites((v) => v.filter((x) => x.id !== id));
    } catch (e) {
      setError((e as Error)?.message ?? String(e));
    }
  }

  const joinLink = (code: string) => `${location.origin}/join?code=${code}`;

  async function copy(code: string) {
    try {
      await navigator.clipboard.writeText(joinLink(code));
      setCopied(code);
      setTimeout(() => setCopied((c) => (c === code ? null : c)), 1600);
    } catch {
      setError("Couldn't copy to the clipboard.");
    }
  }

  async function share(code: string) {
    const url = joinLink(code);
    try {
      if (navigator.share) {
        await navigator.share({
          title: `Join ${activeKitchenName}`,
          text: `Join our kitchen on Meal Planner`,
          url,
        });
      } else {
        await copy(code);
      }
    } catch {
      /* user dismissed the share sheet */
    }
  }

  const active = invites.filter((i) => new Date(i.expires_at).getTime() > Date.now());

  return (
    <div className="page">
      <BackLink to="/settings">Settings</BackLink>
      <div className="page-head">
        <h1>Invite to {activeKitchenName}</h1>
      </div>

      <section className="panel">
        <h2>Create an invite</h2>
        <p className="muted small">
          Share the join link — they create a login (or sign in) and land
          straight in your kitchen, claiming their profile if you already added
          them. Links work until they expire (7 days) and can be used more than
          once.
        </p>
        <div className="row" style={{ alignItems: "flex-end" }}>
          <label className="grow">
            Their role
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as MemberRole)}
            >
              <option value="adult">Adult</option>
              <option value="child">Child</option>
            </select>
          </label>
          <button className="btn" onClick={mint} disabled={busy}>
            {busy ? "Creating…" : "Create invite"}
          </button>
        </div>
      </section>

      {error && <div className="error">{error}</div>}

      <section className="panel">
        <h2>Active codes</h2>
        {loading
          ? <p className="muted">Loading…</p>
          : active.length === 0
          ? <p className="muted small">No active invites.</p>
          : (
            <ul className="list">
              {active.map((i) => (
                <li key={i.id} className="list-row">
                  <span className="invite-code">{i.code}</span>
                  <span className="muted small grow">
                    {i.role} · {daysLeft(i.expires_at)}
                  </span>
                  <button className="btn tiny" onClick={() => copy(i.code)}>
                    {copied === i.code ? "Link copied ✓" : "Copy link"}
                  </button>
                  {"share" in navigator && (
                    <button
                      className="btn tiny secondary"
                      onClick={() => share(i.code)}
                    >
                      Share…
                    </button>
                  )}
                  <button className="btn tiny secondary" onClick={() => revoke(i.id)}>
                    Revoke
                  </button>
                </li>
              ))}
            </ul>
          )}
      </section>
    </div>
  );
}
