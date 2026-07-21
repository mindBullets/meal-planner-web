# Changelog

All notable changes to the web client. This project reuses the existing
Supabase backend (plus the multi-dish edit-plan ops added alongside this
release).

## Plan workspace

- **Week navigation** — browse past weeks (read-only, "past" badge) and plan
  future weeks (`/plan?week=…`); auto-generate still only ever fires for the
  current week. Grocery + swap screens follow the selected week.
- **Copy week** — copy any planned week into the viewed week (draft; confirm
  before replacing).
- **Split-panel recipe preview** (desktop) — click a dish to preview it beside
  the plan and click freely between dishes; narrow screens navigate as before.
- **Drag between meals** — drop on an empty slot to move, on a filled slot to
  exchange; each landing is re-portioned for its new slot.
- **Multiple dishes per meal** — "+ Dish" adds a side or a per-member dish
  (member chips + servings); added dishes are removable; grocery and daily
  targets count every dish.
- **Remove from a slot** — ✕ empties a meal (the slot stays as a placeholder).
- Recipe detail: "In this week's plan" panel with per-slot "Remove from plan",
  clearly distinct from "Delete recipe" (library-wide, explicit confirm).

## Recipes

- Quick filters: meal, protein (ingredient-based), source, ★ favorites, and
  More (needs-slots / verified) — with a Clear action and live counts.
- Sources: derived from `source_url` (URL or plain label like "NYT Cooking");
  shown in the list + detail; editable Source field on the add/edit form; the
  NYT PDF parser labels its imports automatically.
- Import review: each ingredient row quotes the original recipe line
  ("This recipe calls for: …") for validation.

## Design

- Typography system: tokenized type scale (overline → display), overline
  section headers, tabular numerals for aligned quantities; STYLE_GUIDE.md
  documents type + the full color palette.
- Linear-style chrome reduction: transparent top bar, hairline borders, ghost
  secondary buttons, tighter radii and controls.
- Removed the Google sign-in button (email/password only).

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
