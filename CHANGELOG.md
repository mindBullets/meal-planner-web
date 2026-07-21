# Changelog

All notable changes to the web client. This project reuses the existing
Supabase backend unchanged.

## Initial build

The full web version of the family meal-planner, reaching feature parity with
the iOS app by talking to the same Supabase backend (Postgres + RLS + Edge
Functions) from the browser.

### Foundation

- Vite + React + TypeScript SPA; single Supabase browser client (publishable
  key + RLS).
- Typed domain model + JSONB payload shapes mirroring the schema.
- `week.ts` coming-Friday-UTC key kept bit-identical to `generate-plan`.
- `units.ts` unit conversion ported from `UnitConversion.swift`.
- Typed Edge Function wrappers + a PostgREST data layer that sends only
  client-granted columns.

### Auth & membership

- Email/password auth, session persistence, kitchen/membership state machine,
  route guards, multi-kitchen switcher.
- Onboarding (create-kitchen) with a live maintenance-calorie suggestion.
- Invites: mint/share/copy/revoke; join a kitchen by code; claim-login
  (redeeming into an existing managed member — "case F").

### Recipes

- List with search + favorites-first sort + count.
- Manual add form: catalog ingredient picker (search / create), unit→canonical
  conversion, meal-slot tags, per-serving macros, steps → 3-insert save spine.
- URL import: allowlist pre-flight, `import-recipe` → review in the same form
  with auto-matched ingredients + "did you mean" suggestions.
- Detail: metric/imperial toggle, favorite, delete, USDA verify (accuracy
  badge), and a source link.

### Weekly plan & grocery

- Read-not-generate on visit; generate on first visit via `generate-plan`.
- Renders all slots (empty slots as first-class), per-member portions, daily
  reconciliation, and warnings.
- Approve / regenerate; swap a recipe (incl. empty slots) and add back omitted
  ingredients via `edit-plan`.
- Grocery list from the plan: edit quantities, "have it" removal, unit toggle,
  copy to clipboard.

### Settings

- Household members: add managed members, rename / re-portion / remove
  (owner + self guarded).
- Per-member allergies & preferences; macro targets with a live `engine`
  preview; weight log.
- Edit unit preference; rename kitchen.

### Production-readiness & fixes

- Code-split routes, SPA deploy config (Vercel / Netlify / Cloudflare) for
  custom domains, toasts, loading skeletons, error boundary, favicon, a11y /
  keyboard pass, responsive layout, reduced-motion guard.
- GitHub Actions CI (typecheck + test + build) and a Vitest suite for the pure
  helpers.
- Doubled-URL paste repair on both client and server (the original
  "supported ✓ but HTTP 404" import bug).
