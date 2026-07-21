# Style Guide

Design tokens live in `src/index.css` `:root` (dark overrides in the
`prefers-color-scheme: dark` block). **Never hardcode a color or font-size in a
rule — reference a token.** The one deliberate exception: `.tag-mini` (10px
micro-tag).

## Color

### Light

| Token | Hex | Use |
|---|---|---|
| `--bg` | `#f6f7f5` | App background, input fills, hover fills |
| `--surface` | `#ffffff` | Cards, panels, top bar, modals |
| `--text` | `#1a1c1a` | Primary text |
| `--muted` | `#6b7280` | Secondary text, labels, overlines |
| `--border` | `#e3e6e2` | Hairlines, control borders |
| `--brand` | `#16a34a` | Primary actions, links, success, matched state |
| `--brand-press` | `#128a3f` | Brand hover/pressed |
| `--error` | `#dc2626` | Errors, destructive actions, allergy dot |
| `--error-press` | `#b91c1c` | Destructive hover |
| `--warn` | `#a16207` | Warning **text** (discrepancy, allergen notes) |
| `--warn-accent` | `#d9a441` | Warning **borders/dots** (unmatched, "never" pref) |
| `--star` | `#e0a924` | Favorite star |

### Dark

Same roles; overridden values only:

| Token | Hex |
|---|---|
| `--bg` | `#14161a` |
| `--surface` | `#1d2025` |
| `--text` | `#f2f4f2` |
| `--muted` | `#9aa2ad` |
| `--border` | `#2c3038` |
| `--brand` | `#22c55e` |
| `--brand-press` | `#16a34a` |
| `--warn` | `#ddb04a` |
| `--warn-accent` | `#b98d33` |

Rules of use:
- Green means *actionable or good* — never decorative.
- Amber (`--warn*`) is *attention, not failure*; red is failure/destructive.
- Tints are made inline with `color-mix(in srgb, var(--x) N%, transparent)` —
  no extra tint tokens.

## Typography

One family (system sans, `--font-sans`); hierarchy comes from **size + weight +
case + tracking**, not from mixing fonts. Mono (`--font-mono`) only for the
invite code.

| Role | Token | Size | Weight | Case/tracking | Used for |
|---|---|---|---|---|---|
| Display | `--text-display` | 28px | 800 | tight `--track-display` (-0.022em) | Page titles (`.page h1`); 24px on mobile |
| Heading | `--text-heading` | 24px | 800 | tight | Auth card title (`.card h1`) |
| Title | `--text-title` | 18px | 700 | `--track-title` (-0.01em) | Slot recipe titles, modal titles, macro numbers, invite code |
| Body | `--text-body` | 15px | 400–600 | normal | Default (`body`), brand wordmark |
| UI | `--text-ui` | 14px | 500–600 | normal | Buttons, tabs, chips, list meta, toasts, portions |
| Label | `--text-label` | 13px | 600 | normal | Form labels, `.small` meta, errors, segmented controls |
| Caption | `--text-caption` | 12px | 600–700 | normal | Tiny buttons, suggestion chips, static chips |
| Overline | `--text-overline` | 11–12px | 700 | UPPERCASE, `--track-overline` (0.08em) | **Section headers** (`.panel h2`), slot names, badges, macro labels |

Line heights: `--leading-tight` (1.15) for display/headings; `--leading-body`
(1.55) for text; 1.6 for cooking steps.

Principles:
1. **Three distinct levels per screen**: big tight title → small loud overline →
   quiet body. Don't add sizes between 15–18px.
2. **Section headers are overlines**, not mid-size bold text. If a header needs
   inline meta ("(optional)"), the nested `.muted.small` resets case/tracking.
3. **Numbers that compare vertically** (kcal columns, qty, macro tiles) get
   `font-variant-numeric: tabular-nums`.
4. Negative tracking only ≥18px; positive tracking only on uppercase.
5. Weight 800 is reserved for display/heading. Body emphasis stops at 700.

## Shape & elevation

- Radius: `--radius` 14px (cards/panels/modals), 10px (inputs/buttons), 999px
  (chips/pills).
- Shadows: card `0 8px 30px rgba(0,0,0,.06)`, menu `0 12px 32px rgba(0,0,0,.18)`,
  modal `0 16px 48px rgba(0,0,0,.3)`.
- Content column: 820px max.

## Components (canonical classes)

- Buttons: `.btn` (brand) / `.btn.secondary` / `.btn.danger` / `.btn.tiny` /
  `button.link`.
- Panels: `.panel` with an overline `h2`; warning variant `.panel.warn`.
- Chips: `.chip` (+`.active`), suggestions `.chip.sug`, static `.chip-static`.
- Status: `.badge` (+`.ok`, `.warn-badge`), pref dots `.pref-dot.*`.
- Feedback: `.toast`, `.error`, `.notice`, `.skeleton`.
