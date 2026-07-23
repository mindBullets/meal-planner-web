import { type FormEvent, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { useAuth } from "../lib/AuthContext";

type Mode = "signin" | "signup" | "reset";

function friendly(msg: string): string {
  if (/email not confirmed/i.test(msg)) {
    return "This email isn't confirmed yet. Check your inbox for the confirmation link, then sign in.";
  }
  if (/invalid login credentials/i.test(msg)) {
    return "Wrong email or password.";
  }
  return msg;
}

export function Login() {
  const { session } = useAuth();
  const navigate = useNavigate();
  const [mode, setMode] = useState<Mode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Set when a sign-in fails because the account's email was never confirmed,
  // so we can offer a one-click resend.
  const [needsConfirm, setNeedsConfirm] = useState(false);

  useEffect(() => {
    if (session) navigate("/", { replace: true });
  }, [session, navigate]);

  function switchMode(next: Mode) {
    setMode(next);
    setError(null);
    setNotice(null);
    setNeedsConfirm(false);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setNeedsConfirm(false);
    setBusy(true);
    try {
      if (mode === "reset") {
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: `${window.location.origin}/recovery`,
        });
        // Don't reveal whether the address exists — always show the same notice.
        if (error && !/rate limit|too many/i.test(error.message)) {
          setError(error.message);
          return;
        }
        setNotice(
          "If an account exists for that email, a password-reset link is on its way. Check your inbox.",
        );
        return;
      }
      if (mode === "signin") {
        const { error } = await supabase.auth.signInWithPassword({
          email,
          password,
        });
        if (error) {
          setError(friendly(error.message));
          if (/email not confirmed/i.test(error.message)) setNeedsConfirm(true);
        }
        // Success → onAuthStateChange updates session → the effect redirects.
      } else {
        const { data, error } = await supabase.auth.signUp({ email, password });
        if (error) {
          setError(friendly(error.message));
          return;
        }
        if (data.session) return; // project auto-confirms → logged in, effect redirects
        // Confirmation required: the account exists but there's no session yet.
        setNotice(
          "Account created. Check your email for a confirmation link, then come back here and sign in.",
        );
        setMode("signin");
      }
    } finally {
      setBusy(false);
    }
  }

  async function resendConfirmation() {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const { error } = await supabase.auth.resend({ type: "signup", email });
      if (error && !/rate limit|too many/i.test(error.message)) {
        setError(error.message);
        return;
      }
      setNeedsConfirm(false);
      setNotice("Confirmation email resent. Check your inbox (and spam folder).");
    } finally {
      setBusy(false);
    }
  }

  const title =
    mode === "signin"
      ? "Sign in to your kitchen"
      : mode === "signup"
        ? "Create an account"
        : "Reset your password";

  return (
    <div className="center">
      <form className="card" onSubmit={submit}>
        <h1>Meal Planner</h1>
        <p className="muted">{title}</p>
        <label>
          Email
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            autoComplete="email"
          />
        </label>
        {mode !== "reset" && (
          <label>
            Password
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={6}
              autoComplete={
                mode === "signin" ? "current-password" : "new-password"
              }
            />
          </label>
        )}
        {notice && <div className="notice">{notice}</div>}
        {error && <div className="error">{error}</div>}
        {needsConfirm && (
          <button
            type="button"
            className="link"
            onClick={resendConfirmation}
            disabled={busy}
          >
            Resend confirmation email
          </button>
        )}
        <button type="submit" disabled={busy}>
          {busy
            ? "…"
            : mode === "signin"
              ? "Sign in"
              : mode === "signup"
                ? "Sign up"
                : "Send reset link"}
        </button>
        {mode === "signin" && (
          <button
            type="button"
            className="link"
            onClick={() => switchMode("reset")}
          >
            Forgot password?
          </button>
        )}
        <button
          type="button"
          className="link"
          onClick={() =>
            switchMode(mode === "signup" ? "signin" : mode === "reset" ? "signin" : "signup")
          }
        >
          {mode === "signin"
            ? "No account? Sign up"
            : mode === "signup"
              ? "Have an account? Sign in"
              : "Back to sign in"}
        </button>
      </form>
    </div>
  );
}
