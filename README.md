# Meal Planner — Web

[![CI](https://github.com/mindBullets/meal-planner-web/actions/workflows/ci.yml/badge.svg)](https://github.com/mindBullets/meal-planner-web/actions/workflows/ci.yml)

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

## Deploy (your own domain)

It's a static bundle — host it anywhere. Because it's a single-page app, the
host must serve `index.html` for every path, or deep links like `/recipes` will
404 on refresh. Configs for that are already included:

- **Vercel** — import the repo; it auto-detects Vite (build `npm run build`,
  output `dist`). `vercel.json` adds the SPA rewrite. Add your domain under
  Project → Settings → Domains and point DNS as shown.
- **Netlify / Cloudflare Pages** — build `npm run build`, publish `dist`.
  `public/_redirects` (copied into `dist`) provides the SPA fallback. Add your
  custom domain in the dashboard.
- **Any static host / nginx** — serve `dist/` with a fallback so unknown paths
  return `index.html` (e.g. nginx `try_files $uri /index.html;`).

The client config is baked in from the committed `.env` at build time (the
values are client-safe). To point a deploy at a different Supabase project, set
`VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` in the host's environment.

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
