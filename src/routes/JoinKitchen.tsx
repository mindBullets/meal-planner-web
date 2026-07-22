import { type FormEvent, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { BackLink } from "../components/BackLink";
import { useKitchen } from "../lib/KitchenContext";
import { redeemInvite } from "../lib/functions";
import { PENDING_JOIN_CODE_KEY } from "./JoinLink";

interface Candidate {
  memberId: string;
  name: string;
  role: string;
}

export function JoinKitchenPage() {
  const { refresh, setActiveKitchen } = useKitchen();
  const navigate = useNavigate();

  const [params] = useSearchParams();
  const [code, setCode] = useState(
    (params.get("code") ?? localStorage.getItem(PENDING_JOIN_CODE_KEY) ?? "")
      .trim().toUpperCase(),
  );
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<Candidate[] | null>(null);

  async function redeem(opts?: { createNew?: boolean; claimMemberId?: string }) {
    setError(null);
    setBusy(true);
    const { data, error } = await redeemInvite({
      code: code.trim().toUpperCase(),
      name: name.trim(),
      ...opts,
    });
    if (error) {
      setError(error.messages.join(" ") || "Couldn't redeem that code.");
      setBusy(false);
      return;
    }
    if (data?.needsClaim) {
      // Case F: an existing managed member may be you — offer to claim it.
      setCandidates(data.candidates ?? []);
      setBusy(false);
      return;
    }
    // Joined (fresh, claimed, or already a member) → refresh + switch in.
    localStorage.removeItem(PENDING_JOIN_CODE_KEY);
    await refresh();
    if (data?.kitchenId) setActiveKitchen(data.kitchenId);
    navigate("/plan", { replace: true });
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!code.trim() || !name.trim()) {
      setError("Enter the invite code and your name.");
      return;
    }
    redeem();
  }

  if (candidates) {
    return (
      <div className="page">
        <div className="page-head">
          <h1>Is this you?</h1>
          <Link className="btn secondary" to="/settings">Cancel</Link>
        </div>
        <section className="panel">
          <p className="muted small">
            This kitchen already has a profile that might be you. Claim it to keep
            its history, or add yourself as someone new.
          </p>
          {error && <div className="error">{error}</div>}
          <ul className="list">
            {candidates.map((c) => (
              <li key={c.memberId} className="list-row">
                <span className="grow">{c.name}<span className="muted small">{" · "}{c.role}</span></span>
                <button
                  className="btn tiny"
                  disabled={busy}
                  onClick={() => redeem({ claimMemberId: c.memberId })}
                >
                  I'm {c.name}
                </button>
              </li>
            ))}
          </ul>
          <button
            className="btn secondary"
            disabled={busy}
            onClick={() => redeem({ createNew: true })}
          >
            I'm new — add me
          </button>
        </section>
      </div>
    );
  }

  return (
    <div className="page">
      <BackLink to="/settings">Settings</BackLink>
      <div className="page-head">
        <h1>Join a kitchen</h1>
      </div>
      <section className="panel">
        <form onSubmit={submit} className="stack">
          <label>
            Invite code
            <input
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="ABCD2345"
              autoCapitalize="characters"
              autoFocus
            />
          </label>
          <label>
            Your name
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Alex"
              maxLength={80}
            />
          </label>
          {error && <div className="error">{error}</div>}
          <button className="btn" type="submit" disabled={busy}>
            {busy ? "Joining…" : "Join kitchen"}
          </button>
        </form>
      </section>
    </div>
  );
}
