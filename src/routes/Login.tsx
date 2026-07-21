import { type FormEvent, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { useAuth } from "../lib/AuthContext";

type Mode = "signin" | "signup";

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

  useEffect(() => {
    if (session) navigate("/", { replace: true });
  }, [session, navigate]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      if (mode === "signin") {
        const { error } = await supabase.auth.signInWithPassword({
          email,
          password,
        });
        if (error) setError(friendly(error.message));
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

  async function signInWithGoogle() {
    setError(null);
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: globalThis.location.origin },
    });
    // On success the browser redirects to Google; on error (e.g. provider not
    // enabled in Supabase) surface it.
    if (error) setError(error.message);
  }

  return (
    <div className="center">
      <form className="card" onSubmit={submit}>
        <h1>Meal Planner</h1>
        <p className="muted">
          {mode === "signin" ? "Sign in to your kitchen" : "Create an account"}
        </p>
        <button
          type="button"
          className="btn secondary"
          onClick={signInWithGoogle}
        >
          Continue with Google
        </button>
        <div className="or-divider"><span>or</span></div>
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
        <label>
          Password
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            minLength={6}
            autoComplete={mode === "signin" ? "current-password" : "new-password"}
          />
        </label>
        {notice && <div className="notice">{notice}</div>}
        {error && <div className="error">{error}</div>}
        <button type="submit" disabled={busy}>
          {busy ? "…" : mode === "signin" ? "Sign in" : "Sign up"}
        </button>
        <button
          type="button"
          className="link"
          onClick={() => {
            setMode(mode === "signin" ? "signup" : "signin");
            setError(null);
            setNotice(null);
          }}
        >
          {mode === "signin"
            ? "No account? Sign up"
            : "Have an account? Sign in"}
        </button>
      </form>
    </div>
  );
}
