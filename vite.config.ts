import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Vite + React SPA. Talks directly to Supabase from the browser using the
// publishable (anon) key + RLS — the same client model the iOS app uses.
export default defineConfig({
  plugins: [react()],
  server: { port: 5173 },
});
