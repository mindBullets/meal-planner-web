import { type FormEvent, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { passwordRecovery, supabase } from "../lib/supabase";
import { useToast } from "../lib/ToastContext";

type Phase = "checking" | "ready" | "invalid";

// Landing page for the password-reset email link. Supabase's `detectSessionInUrl`
// turns the link's token into a session and fires PASSWORD_RECOVERY; we show a
// set-new-password form only on POSITIVE evidence of a real reset landing — the
// captured PASSWORD_RECOVERY event or a recovery token in the URL — never on a
// bare pre-existing session (on a shared device that would let an expired link
// change whoever is already signed in). `updateUser` then sets the password and
// leaves the user signed in, so we can send them straight into the app.
export function RecoveryPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const [phase, setPhase] = useState<Phase>("checking");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const hash = window.location.hash;

    // Expired / denied link → Supabase redirects with an error in the hash and
    // establishes no session. Show "expired" regardless of any prior login.
    if (/error/i.test(hash)) {
      setPhase("invalid");
      return;
    }

    // The recovery event already fired at module load (before this mount).
    if (passwordRecovery.detected) {
      setPhase("ready");
      return;
    }

    // A recovery token is still in the URL but the event hasn't fired yet — wait
    // for it. No recovery token at all (a bare /recovery visit) is invalid even
    // when a session exists, so we never render the form on the wrong account.
    if (!/type=recovery|access_token=/i.test(hash)) {
      setPhase("invalid");
      return;
    }

    let settled = false;
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY" || (event === "SIGNED_IN" && session)) {
        settled = true;
        setPhase("ready");
      }
    });
    // Generous fallback only for the token-present-but-still-processing case, so
    // a slow network can't flash "expired" on a genuinely valid link.
    const timer = setTimeout(() => {
      if (!settled) setPhase("invalid");
    }, 15000);
    return () => {
      clearTimeout(timer);
      sub.subscription.unsubscribe();
    };
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (password !== confirm) {
      setError("The two passwords don't match.");
      return;
    }
    setBusy(true);
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) {
        setError(error.message);
        return;
      }
      passwordRecovery.detected = false; // consume the one-shot recovery context
      toast("Password updated. You're signed in.");
      navigate("/", { replace: true });
    } finally {
      setBusy(false);
    }
  }

  if (phase === "checking") {
    return <div className="center muted">Checking your reset link…</div>;
  }

  if (phase === "invalid") {
    return (
      <div className="center">
        <div className="card">
          <h1>Reset link expired</h1>
          <p className="muted">
            This password-reset link is invalid or has expired. Request a fresh
            one from the sign-in page.
          </p>
          <button type="button" onClick={() => navigate("/login", { replace: true })}>
            Back to sign in
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="center">
      <form className="card" onSubmit={submit}>
        <h1>Set a new password</h1>
        <p className="muted">Choose a new password for your account.</p>
        <label>
          New password
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            minLength={6}
            autoComplete="new-password"
          />
        </label>
        <label>
          Confirm password
          <input
            type="password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            required
            minLength={6}
            autoComplete="new-password"
          />
        </label>
        {error && <div className="error">{error}</div>}
        <button type="submit" disabled={busy}>
          {busy ? "…" : "Update password"}
        </button>
      </form>
    </div>
  );
}
