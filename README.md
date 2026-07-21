# Meal Planner — Web

[![CI](https://github.com/mindBullets/meal-planner-web/actions/workflows/ci.yml/badge.svg)](https://github.com/mindBullets/meal-planner-web/actions/workflows/ci.yml)

A Vite + React + TypeScript web client for the family meal-planner. It talks
directly to the existing **Supabase** backend (Postgres + RLS + Edge Functions) —
the same backend the iOS app uses, unchanged. The browser is "just another
Supabase client": every read/write is authorized by the caller's session + RLS.

## Features

- **Auth & onboarding** — email/password sign-in, create your kitchen with a
  live calorie suggestion, multi-kitchen switcher.
- **Members** — add managed members (no login), rename / re-portion / remove
  (owner + self guarded), per-member allergies & preferences, macro targets
  with a live engine preview, and a weight log.
- **Invites** — mint & share codes, redeem to join, claim an existing profile
  (claim-login / "case F").
- **Recipes** — searchable list (favorites first), manual add with a catalog
  ingredient picker + unit→canonical conversion, **URL import** from supported
  sites (auto-matched ingredients + review), and a detail view with a
  metric/imperial toggle, favorite/delete, USDA verify, and a source link.
- **Weekly plan** — reads this week and generates on first visit
  (read-not-generate), per-person portions + daily-target reconciliation,
  approve / regenerate, swap a meal (incl. empty slots), and add back omitted
  ingredients — all via the reused `generate-plan` / `edit-plan` functions.
- **Grocery list** — from the plan, edit quantities, "have it" removal, unit
  toggle, and copy to clipboard.
- **Built for production** — code-split routes, SPA deploy config, toasts,
  loading skeletons, error boundary, keyboard/`a11y` pass, responsive, GitHub
  Actions CI, and a Vitest suite for the pure helpers.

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

Email + password, plus **Continue with Google**. Two Supabase dashboard steps
enable Google: (1) Authentication → Providers → **Google** (add a Google Cloud
OAuth client id + secret), and (2) Authentication → URL Configuration → add your
redirect URLs (`http://localhost:5173` and your production domain). Until the
provider is enabled the button returns "provider not enabled".

Note: email/password sign-up currently **requires email confirmation** — a new
account isn't logged in until the emailed link is clicked. Turn off "Confirm
email" in the Supabase dashboard for frictionless testing (or just use Google).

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
