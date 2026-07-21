# Meal Planner — Web

A Vite + React + TypeScript web client for the family meal-planner. It talks
directly to the existing **Supabase** backend (Postgres + RLS + Edge Functions) —
the same backend the iOS app uses, unchanged. The browser is "just another
Supabase client": every read/write is authorized by the caller's session + RLS.

## Stack

- **Vite 6 + React 19 + TypeScript** (SPA — a static bundle, deployable anywhere)
- **@supabase/supabase-js** for auth + data (PostgREST) + Edge Function calls
- **react-router-dom 7** for routing

## Getting started

```bash
npm install
npm run dev        # http://localhost:5173
```

Config lives in `.env` (client-safe URL + publishable key). Override per-machine
in `.env.local`, or set `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` in your
host's environment for deploys.

```bash
npm run build      # typecheck + production bundle → dist/
npm run typecheck  # tsc --noEmit
npm run preview    # serve the built bundle
```

## Auth

Email + password (Sign in with Apple / OAuth can be added later as a provider
config, not a rewrite). Note: the Supabase project currently **requires email
confirmation** for new sign-ups — a new account isn't logged in until the emailed
link is clicked. Turn off "Confirm email" in the Supabase dashboard for
frictionless local testing.

## Layout

```
src/
  lib/            # foundation
    supabase.ts   # the browser client singleton
    types.ts      # domain types + jsonb payload shapes (mirrors the schema)
    week.ts       # coming-Friday-UTC key — kept identical to generate-plan
    units.ts      # unit conversion (ported from ios UnitConversion.swift)
    functions.ts  # typed wrappers for the Edge Functions
    data.ts       # PostgREST data access (sends only client-granted columns)
    AuthContext.tsx     # session provider
    KitchenContext.tsx  # membership / active-kitchen state machine
  routes/         # screens (Login, Onboarding, Plan, Recipes, Grocery, Settings, …)
```

`BUILD_SPEC.md` is the reference doc mapping the reused backend contract + each
feature's flows — generated from the backend + the original iOS app.
