import { createClient } from "@supabase/supabase-js";

// Single browser-side Supabase client. Uses the publishable (anon) key; every
// read/write is authorized by the caller's session + RLS — identical to iOS.
const url = import.meta.env.VITE_SUPABASE_URL;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!url || !anonKey) {
  throw new Error(
    "Missing VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY — copy web/.env.example to web/.env.local.",
  );
}

export const supabase = createClient(url, anonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});

// `detectSessionInUrl` fires PASSWORD_RECOVERY during client init — before any
// route component mounts, so a subscription added later (e.g. in RecoveryPage)
// misses it. Capture it once here, at module load, so the recovery screen can
// tell a genuine reset-link landing from a bare persisted login (which must NOT
// be treated as a password-reset context).
export const passwordRecovery = { detected: false };
supabase.auth.onAuthStateChange((event) => {
  if (event === "PASSWORD_RECOVERY") passwordRecovery.detected = true;
});
