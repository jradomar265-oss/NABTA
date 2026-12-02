# NABTA — Board v2 System Specification

**Status:** authoritative visual specification for the Board v2 build. Proposal only — no source, CSS, token, component, route, database or dependency change.
**Supersedes:** `../design-board.html` (Board v1) wherever the two disagree. Board v1 remains the composition anchor; this file is the value authority.
**Also bound by:** `../../brainly-direction.md` (approved direction) and `../../../../design-system.md` (governance V2.2).

**Value rule.** Every colour below is a token from `src/app/globals.css` (73 colour tokens, lines 22–112) — no invented hex, no invented token names. Every type size comes from the seven approved roles (`src/app/globals.css` lines 187–240 plus `t-data` from governance §2.2). Every radius and shadow is a `--radius-*` / `--shadow-*` token. Anything that is a *decision* rather than a *reading* is labelled **Decision (v2)**.

**Sources verified for this spec:** `src/app/globals.css` · `src/components/ui/index.tsx` · `src/components/ui/icon.tsx` · `src/components/shells/student-shell.tsx` · `src/components/workspace-shell.tsx` · `src/features/landing/components/site-header.tsx` · `src/features/landing/components/hero.tsx` · `src/app/teacher/analytics/page.tsx` · `src/app/teacher/classrooms/[classroomId]/page.tsx` · `src/app/student/page.tsx` · `docs/design-system.md` · `docs/ui-redesign/proposal/review-v2.md`.

---

## 1. Colour architecture

### 1.1 Core roles (all modes)

| Role | Token | Value | Applied to |
|---|---|---|---|
| canvas | `--color-canvas` | `#fbfaf6` | page background in every mode |
| surface | `--color-surface` | `#ffffff` | cards, rails, floating bars, inputs, popovers |
| surface-muted | `--color-surface-muted` | `#f1efe8` | soft secondary pills, quiet stat tiles, skeleton fill |
| line | `--color-line` | `#e3dfd4` | 1px hairlines, row separators, card border at 70% |
| line-strong | `--color-line-strong` | `#cfcabd` | control borders, dashed empty-state frame |
| ink | `--color-ink` | `#141c18` | titles, values, row-primary text |
| ink-soft | `--color-ink-soft` | `#3e4a44` | body copy, secondary row text, secondary button label |
| ink-muted | `--color-ink-muted` | `#66736d` | meta + micro labels, inactive nav, hint text |

### 1.2 Accents — one accent per screen

| Role | Token | Value | Notes |
|---|---|---|---|
| accent-student (lime) | `--color-lime-500` | `#c7f04a` | student + landing primary action fill |
| | `--color-lime-600` | `#b3e63c` | primary hover + press |
| | `--color-lime-400` | `#d4f56b` | decoration only; focus ring on dark pills |
| | `--color-lime-50` | `#edf8d9` | lime chip tint, active student rail item |
| on-lime | `--color-forest-900` | `#0a1f18` | text/icons on lime (**13.09:1**) |
| accent-teacher (plant) | `--color-plant-600` | `#227a55` | teacher primary action, focus ring, brand mark, eyebrow text |
| | `--color-plant-700` | `#1a5f43` | primary hover, ghost label, active rail label |
| | `--color-plant-800` | `#144a35` | primary pressed |
| | `--color-plant-50` | `#edf7f1` | plant chip tint, active teacher rail background |
| on-plant | `--color-surface` | `#ffffff` | text/icons on plant-600 (**5.27:1**) |
| dark chrome | `--color-forest-800` | `#0f2e24` | active floating-bar item fill |
| | `--color-forest-900` | `#0a1f18` | highest contrast dark (white text **17.18:1**) |
| graph only | `--color-plant-500` | `#2e9166` | chart strokes/fills. **Never text on surface (3.92:1)** |

**Law.** Lime belongs to the student experience and to the landing *action*; plant belongs to the teacher experience and to NABTA *identity*. A single view uses one of them as its action colour. Lime and plant never compete as two buttons in the same cluster.

### 1.3 Pastel categorisation (meaning, never decoration)

| Token | Value | Meaning it carries |
|---|---|---|
| `--color-mint-50` | `#f4f9f5` | quiet panel, hover wash, "insufficient evidence" chip |
| `--color-mint-100` | `#e6f2ea` | **Material** tile, progress-ring track |
| `--color-gold-100` | `#f7ebc8` | **Awards** tile |
| `--color-water-50` | `#e8f3f5` | **Companion / Ask** tile, "approved" status |
| `--color-leaf-50` | `#eaf6e6` | completed / published / assigned status |
| `--color-lime-50` | `#edf8d9` | lime accent tint (never a second status colour) |

### 1.4 Status encoding

| Status | Surface | Text | Ratio | Real usage |
|---|---|---|---|---|
| success / done | `leaf-50 #eaf6e6` | `leaf-700 #2f7a3a` | **4.75** | completed step, "Published", intervention "assigned" |
| attention | `gold-50 #fbf4e2` | `gold-700 #8a6a12` | **4.61** | "Needs support", intervention "draft" |
| assigned / info | `water-50 #e8f3f5` | `water-700 #0f4a56` | **8.70** | intervention "approved", companion context |
| neutral / insufficient | `mint-50 #f4f9f5` | `ink-muted #66736d` | **4.65** | "Insufficient evidence", "not enough data" |
| danger | `danger-50 #fdecea` | `danger-700 #8e2b20` | **7.30** | form errors, failed analysis |

Status is never colour-only: every chip carries its word. Accuracy is never shown below the product's own threshold (3 recorded answers) — the row states the count instead ("2 of 3 answers needed").

### 1.5 Canvas and gradient — student + landing only

```
background: linear-gradient(168deg,
  var(--color-lime-50)  0%,    /* #edf8d9 */
  var(--color-mint-50)  42%,   /* #f4f9f5 */
  var(--color-canvas)  100%);  /* #fbfaf6 */
```

**Decision (v2).** Board v1's gradient stops `#e9f5d0` / `#f2f8e6` are not tokens and are replaced by the lime-50 → mint-50 → canvas wash above (same 168° axis, same stop positions). Teacher surfaces are flat `--color-canvas` — no gradient.

Decoration: at most **one** lime-400 shape per screen (a circle or a radial glow at ≤30% alpha), clipped by the parent radius, `aria-hidden`, never behind text. Board v1's `#f2ffd0` blink is retired (not a token).

---

## 2. Typography

Family: Geist via `--font-sans` (`ui-sans-serif` fallback stack). Antialiased. Exactly **seven** roles may be used. `t-h1`, `t-h3`, `t-body-lg`, `t-world` **do not exist** and must not be described or used.

### 2.1 The seven roles (verified values)

| # | Role | Selector | Size | Leading | Weight | Tracking | Colour |
|---|---|---|---|---|---|---|---|
| 1 | Display | `.t-display` | 30px (1.875rem); **36px at ≥640px** | 1.15 | 700 | −0.02em | `ink` |
| 2 | Page title | `.t-page` | 24px (1.5rem) | 1.25 | 700 | −0.015em | `ink` |
| 3 | Section | `.t-section` | 18px (1.125rem) | 1.5 | 700 | 0 | `ink` |
| 4 | Body | `.t-body` | 14px (0.875rem) | 1.6 | 400 | 0 | `ink-soft` |
| 5 | Meta | `.t-meta` | 12px (0.75rem) | 1.3 | 600 | 0 | `ink-muted` |
| 6 | Micro | `.t-micro` | 11px (0.6875rem) | 1.2 | 700 | 0.12em, UPPERCASE | `ink-muted` |
| 7 | Data | `.t-data` | 13px (0.8125rem) | 1.4 | 500 | 0, `tabular-nums` | `ink-soft` |

`t-data` is **approved (governance §2.2) but not yet implemented** — `grep "t-data" src/` returns nothing. It is specified as `font-size:0.8125rem; line-height:1.4; font-weight:500; font-variant-numeric:tabular-nums` and is restricted to numeric cells of the single teacher `<table>` (`/teacher/analytics`). Until the utility exists, those cells use `t-body` + `tabular-nums`; adding the utility is a separately approved token change.

### 2.2 Role application on the board

| Role | Used for | Not used for |
|---|---|---|
| Display | student greeting ("What are we growing today?"); quest result headline | teacher page headers; card titles |
| Page | teacher page header; `/teacher/analytics` header; KPI value; landing closing-CTA heading | body copy |
| Section | card titles on student/landing; section headings; tile titles; landing pillar titles | nav labels |
| Body | paragraphs; rail item labels (weight 600); ledger row primary (weight 600); button labels (weight 700) | anything below 14px |
| Meta | counts ("2 of 3"), timestamps, hint text, chip labels (weight 700), floating-bar labels (weight 700) | eyebrows |
| Micro | eyebrows, KPI labels, table column headers, status chips, join-code chip | paragraphs |
| Data | numeric columns, `n=` counts, code list columns in tables | any student surface |

### 2.3 Weight/colour overrides (verified cascade)

`t-*` live in `@layer components`; Tailwind utilities live in `@layer utilities`, which is later in Tailwind v4's layer order. Therefore **`font-semibold` / `font-bold` / `text-ink` / `text-ink-soft` / `text-ink-muted` / `tracking-*` may override a role's weight and colour** without leaving the role. No other text property may be overridden. New arbitrary `text-[Npx]` is prohibited (the 226 existing occurrences are frozen debt, governance §2.3).

### 2.4 Registered landing exception (only exception in this spec)

One display pair exists for the landing masthead because it is the approved F1.1 identity (`src/features/landing/components/hero.tsx`):

| Part | <640px | ≥640px | Other properties |
|---|---|---|---|
| **E1 hero title** | 38px / 1.02 | **56px / 1.02** | weight 800, tracking −0.04em, colour `ink`, max 16ch in the two-column hero |
| **E2 hero lede** | 15px / 1.75 | **17px / 1.65** | colour `ink-soft`, max 44ch (two-column) / 54ch (single-column) |

**Decision (v2):** the live third step `68px` is retired. It was designed for a centred one-column masthead; in the two-column hero the copy column is ~590px, where 68px produces a 3–4 line headline that out-weighs the floating product card. Board v1's 52px was a mock approximation; 56px is the verified ≥640 step. No other exception is permitted; anything else must be a registered entry in `docs/design-system.md` §6.

### 2.5 Numbers

`font-variant-numeric: tabular-nums` for XP, levels, counts, percentages, `n=`, join codes, and every numeric table column. Numeric columns align `text-end` (logical, RTL-safe). Units and qualifiers sit in the same line at `t-meta`/`ink-muted`.

---

## 3. Radii and elevation

### 3.1 Radius scale (tokens only)

| Token | Value | Applied to |
|---|---|---|
| `--radius-sm` | 0.5rem = **8px** | join-code chip, small plates, checkbox, inline code, table-internal badges |
| `--radius-md` | 0.75rem = **12px** | **teacher** buttons, teacher inputs, teacher rail items, icon plates (36–40px), popover rows |
| `--radius-lg` | 1rem = **16px** | teacher cards + KPI tiles, table container, student inner white panel, student pastel tiles, gradient-card inner panel |
| `--radius-xl` | 1.5rem = **24px** | student/landing cards, landing product card, student hero frame, nav rail panels |
| `full` | 9999px | all student/landing buttons, every chip and badge, floating bars, progress tracks, avatars, XP meter |

**Nesting rule.** Radii step **down** one level inward (24 → 16 → 12 → 8); a child never has a larger radius than its parent, and never a one-off value.

**Retired (Board v1 and the current v2 draft):** `6, 10, 14, 18, 20, 22, 26px`. There is **no 22px radius token** — `--radius-xl` is `1.5rem` = **24px**; the 22px card radius in the draft is not a token and is superseded by 24px here (2px at this curvature is a Class B, near-imperceptible change). The live shells' `26px`/`18px` (`student-shell.tsx`, `workspace-shell.tsx`) are grandfathered exceptions in governance §6.2 — v2 resolves the floating bar to `full` and its items to `full`, and the desktop rails to 24px panels.

### 3.2 Elevation — exactly two depths

| Depth | Token | Exact definition | Owns |
|---|---|---|---|
| **1 — resting** | `--shadow-soft` | `0 1px 2px rgb(20 40 31 / 0.05), 0 8px 24px -12px rgb(20 40 31 / 0.18)` | every card in every mode: student tiles, teacher cards, KPI tiles, landing pillars, product chrome |
| **2 — floating** | `--shadow-lift` | `0 2px 4px rgb(20 40 31 / 0.06), 0 18px 40px -20px rgb(20 40 31 / 0.28)` | landing product card, student hero card, both floating bars, account overflow sheet, hovered link-card |
| **0 — flat** | none | — | table rows, table container, ledger rows, inline panels, rail, page background |

**Ownership.** Student + landing may use depth 1 and depth 2. Teacher uses depth 1 for cards and depth 2 **only** for its mobile floating bar and the account overflow sheet; teacher tables and ledger rows stay flat.

**Decision (v2).** Board v1's `--shadow-card` (`0 10px 30px -18px…`) and `--shadow-float` (`0 18px 44px -22px…`) are not tokens; they are retired for the two token depths above. No coloured glows, no lime-tinted button shadow, no third depth.

### 3.3 Spacing rhythm

4px base. Steps used: 4 / 8 / 12 / 16 / 20 / 24 / 32 / 40 / 48 / 64.

| Context | Value |
|---|---|
| Card padding — student / landing | 20px (hero and product cards 16–24px) |
| Card padding — teacher | 16px (KPI 14px × 16px) |
| Grid gap — student / landing | 16px (hero row 20px) |
| Grid gap — teacher | 12px |
| Page gutters — landing | 20px <640 · 40px ≥640 |
| Page gutters — student / teacher | 16px <768 · 24px @768 · 32px ≥1024 |
| Floating-bar clearance | 112px bottom padding (`pb-28`) + `env(safe-area-inset-bottom)` |

---

## 4. Buttons

**Shape law.** Student + landing = **pill** (`full`). Teacher = **12px rectangle** (`--radius-md`). Never mix: no pill CTA in teacher content, no 12px primary CTA on student or landing.

### 4.1 Sizes

| Size | Height | Padding-x | Label | Allowed |
|---|---|---|---|---|
| `md` | **44px** (`min-h-11`) | 16px | 14px / 700 (`t-body` + bold) | everywhere, default |
| `lg` | **52px** (`min-h-13`) | 24px | 14px / 700 | landing hero + top-nav primary, student primary |
| `sm` | 36px (`min-h-9`, exists in code) | 12px | 14px / 700 | **prohibited** — breaks the 44px floor |

Icon-in-button: 20px, gap 8px. Label never uppercase, never letterspaced. `press` transition: transform 120ms, colours 140ms.

### 4.2 Student / landing (pill)

| Variant | Rest | Hover (pointer only) | Active | Focus-visible | Disabled |
|---|---|---|---|---|---|
| **Primary** | bg `lime-500 #c7f04a`, text `forest-900 #0a1f18` | bg `lime-600 #b3e63c` | bg `lime-600`, translateY(1px) | 2px `plant-600` outline, offset 2 | `opacity .55`, `cursor-not-allowed` |
| **Secondary (soft)** | bg `surface #fff`, border 1px `line #e3dfd4`, text `ink-soft #3e4a44` | bg `mint-50 #f4f9f5` | bg `surface-muted #f1efe8` | as above | `opacity .55` |
| **Ghost** | transparent, text `plant-700 #1a5f43` | bg `plant-50 #edf7f1` | bg `plant-100 #d6ede0` | as above | `opacity .55` |

Landing primary is the single lime pill ("Enter NABTA"); landing secondary is the soft pill ("See how it works"). Student primary ("Start lesson") is the same lime pill.

### 4.3 Teacher (12px rectangle)

| Variant | Rest | Hover | Active | Focus-visible | Disabled |
|---|---|---|---|---|---|
| **Primary** | bg `plant-600 #227a55`, text `#ffffff` | bg `plant-700 #1a5f43` | bg `plant-800 #144a35` | 2px `plant-600` outline, offset 2 | `opacity .55` |
| **Secondary** | bg `surface`, border 1px `line-strong #cfcabd`, text `ink-soft` | bg `surface-muted` | bg `surface-muted` + translateY(1px) | as above | `opacity .55` |
| **Ghost** | transparent, border 1px `line-strong`, text `plant-700` | bg `plant-50` | bg `plant-100` | as above | `opacity .55` |
| **Danger** | bg `danger-500 #c0392b`, text `#fff` | bg `danger-700 #8e2b20` | `danger-700` + translateY(1px) | as above | `opacity .55` |
| **Row action** | text `plant-700`, `t-body` 600, `min-h-11 px-3` | bg `plant-50` | — | as above | — |

### 4.4 Button rules

- Minimum target **44×44** in every mode; teacher row actions may be a 44px-high link, never a 32–36px button.
- Disabled uses one mechanism: `opacity .55` (the code's `disabled:opacity-55`) plus `cursor-not-allowed`; no grey-fill variants.
- Focus ring is never removed. `hover:` rules are wrapped in `@media (hover:hover)`; keyboard users never depend on hover.
- One primary button per cluster. Secondary actions are text or soft pills — not a second saturated fill.
- Known engine constraint: the global focus rule (`globals.css` 151–155) sets `border-radius: var(--radius-sm)` (8px) on the focused element, so a focused pill visually clamps to 8px. Board v2 renders the ring on the control and accepts the clamp; the recommended one-line fix (`border-radius: inherit`) is an owner decision (see §12, item 1).

---

## 5. Cards

### 5.1 Student / landing

```
bg surface · border 1px line/70 · radius 24 (xl) · padding 20 · shadow-soft
```

- **Hero/feature card:** radius 24, padding 16, `shadow-lift`.
- **Lime frame card (student hero):** outer `lime-500` frame, radius 24, padding 16; inner `surface` panel radius 16, padding 16. Text lives only on the white panel; the accent is the frame, never the text background. One lime-400 decorative circle at ≤30% alpha, clipped by the frame.
- **Link card hover** (pointer only): shadow depth 1 → depth 2, border `line` at 100%, no transform, no scale.
- **Pastel tile** (Material / Awards / Companion): `surface`, radius 16, padding 12, icon plate 32–40px radius 12 in the tile's pastel (`mint-100`/`gold-100`/`water-50`), title `t-meta` 700 `ink`, sub `t-meta` `ink-muted`, centred. Colour is semantic, not decorative.

### 5.2 Teacher

```
bg surface · border 1px line/70 · radius 16 (lg) · padding 16 · shadow-soft · title t-body 700 · hint t-meta
```

- KPI tile: radius 16, padding 14/16, value `t-page`, label `t-micro`, hint `t-meta`.
- Table container: radius 16, border `line`, **no shadow** (flat ledger).
- Ledger row (inside a card): `min-h-11`, 1px dashed `line` separator, primary `t-body` 600 `ink`, secondary `t-meta` `ink-muted`, trailing pill chip. No zebra, no vertical rules.
- No pastel tiles, no gradient, no lime, no pixel art on teacher surfaces.

---

## 6. Chips, badges, stat chips

Shape: pill (`full`), padding 4px × 10px, label `t-meta` 700 (uppercase status chips use `t-micro`), icon 16px with 4px gap. Max one filled chip per row.

| Tone | Background | Text | Ratio | Example |
|---|---|---|---|---|
| neutral | `surface-muted` | `ink-soft` | 8.05 | "Draft" |
| brand | `plant-50` | `plant-700` | 6.94 | "Objectives approved" |
| lime | `lime-50` | `forest-800` | 13.25 | level chip |
| success | `leaf-50` | `leaf-700` | **4.75** | "Published" — *not* `leaf-600` (3.17) |
| attention | `gold-50` | `gold-700` | 4.61 | "Needs support" |
| assigned | `water-50` | `water-700` | 8.70 | "Assigned", "Approved" |
| muted | `mint-50` | `ink-muted` | 4.65 | "Insufficient evidence" |
| danger | `danger-50` | `danger-700` | 7.30 | "Failed" |

**XP data chip:** pill, `surface`, border `line`, `shadow-soft`, padding 6px 10px, icon `bolt` 16px in `gold-700` on `gold-50`, label `t-meta` 700 `ink` + qualifier `t-meta` `ink-muted`. Real data only: `{xp} XP` and `Level {n} · {toNext} to next` (verified in `XPMeter`). **There is no streak feature — do not draw one.**

**Join-code chip:** `--radius-sm` (8px), bg `mint-100`, text `forest-700`, `t-micro` with 0.08em tracking, tabular numerals. Codes are 6 characters (input `maxLength={6}`, placeholder `ABC123`).

---

## 7. Stat blocks

### 7.1 Teacher KPI strip

- Grid: 4-up ≥1024 (gap 12), 2-up 768–1023 (gap 12), 2-up <768 (gap 10).
- Tile: `surface`, border 1px `line/70`, radius 16, padding 14/16, `shadow-soft`.
- Label `t-micro` `ink-muted` · value `t-page` `ink` (margin-top 5) · qualifier `t-meta` `ink-muted` (margin-top 2).
- Values are counts that exist in the product: Classes, Students joined, Lessons awaiting review, Challenges awaiting action. No deltas, no trends, no invented percentages.

### 7.2 Student identity row

- Avatar 40px pill, `lime-500` fill, `forest-900` initial, 3px `lime-500` ring at 30% alpha (decorative).
- Name `t-body` 700 `ink`; level line `t-meta` `ink-muted`; XP chip trailing (`margin-inline-start:auto`).
- Greeting `t-display`; sub-line `t-meta` `ink-muted` with a real count ("You are building 3 lessons").

---

## 8. Inputs and forms

| Property | Student | Teacher |
|---|---|---|
| Height | 44px `min-h-11` | 44px `min-h-11` |
| Radius | 16px (`lg`) | 12px (`md`) |
| Border (rest) | 1px `line-strong` | 1px `line-strong` |
| Background | `surface` | `surface` |
| Text | `t-body` `ink` (14px) | `t-body` `ink` |
| Placeholder | `ink-muted` (4.96:1 ✓) | `ink-muted` |
| Focus | border `plant-600` + global 2px `plant-600` ring, offset 2 | same |
| Invalid | border `danger-500`, message `t-meta` `danger-700`, `role="alert"` + `aria-describedby` | same |
| Disabled | bg `surface-muted`, text `ink-muted`, no extra opacity | same |

- Label = `t-body` 600 `ink`, always visible (never placeholder-as-label), bound with `htmlFor`.
- Hint = `t-meta` `ink-muted`; error replaces hint.
- Join-code input: uppercase, `tracking-[0.08em]`, `maxLength=6`, `autocomplete="off"`.
- Field boundary note: `line-strong` is 1.64:1 against white and is not a 1.4.11-compliant boundary on its own — every control is therefore labelled, and any control whose *only* affordance is its border must carry a ≥4.5:1 icon or text instead.
- The live `inputClasses` focus border is `turquoise-500`; Board v2 specifies `plant-600` for all three surfaces (the `water`/`turquoise` aliases are not part of the v2 chrome palette).

---

## 9. Tables and ledger rows

The codebase contains exactly **one** `<table>` (`src/features/teacher-analytics/components/dashboard.tsx`). No table component is extracted (governance §4.2).

| Part | Specification |
|---|---|
| Container | `surface`, border 1px `line`, radius 16, flat (no shadow) |
| Header | `t-micro` `ink-muted`, background `surface-muted`, 1px `line` bottom, height 36px (non-interactive) |
| Row | `min-h-11` (44px), separator 1px solid `line`, hover `mint-50` (pointer only) |
| Primary cell | `t-body` 600 `ink` |
| Secondary line | `t-meta` `ink-muted` |
| Numeric cell | `t-data` (13px tabular, `ink-soft`), `text-end`; until `t-data` exists use `t-body` + `tabular-nums` |
| Sample size | `n={answers}` in `t-meta` `ink-muted` — never hidden, never estimated |
| Status | pill chip from §6 (pill permitted on teacher for chips only) |
| Scroll | the single table may scroll horizontally at 390–767 (`overflow-x-auto`); the page itself must not scroll horizontally |

Evidence rules that the table must preserve: accuracy appears only at ≥3 answers; below that the cell states "{n} of 3 answers needed"; the triage classification always shows its own "uses 3+ answers and a minimum sample" disclaimer.

---

## 10. Navigation

Three navigations, one foundation. All items ≥44px, all active states carry `aria-current`, all icons 20px.

### 10.1 Landing top nav (presentation)

| Property | Value |
|---|---|
| Position | sticky, `top:0`, z 50, height **72px** |
| Surface | `canvas` at 88% + `backdrop-blur-md`, border-bottom 1px `line/70` |
| Container | max **1200px** (`75rem`), padding 20px <640 / 40px ≥640 |
| Brand | leaf plate 36×36, radius 12, `plant-600` fill, `leaf` icon 20 white + wordmark `t-section` + `font-extrabold`, tracking −0.02em, `ink` |
| Links | *For students* `#students` · *For teachers* `#teachers` · *How it works* `#how` — pill, `min-h-11`, padding-x 14, label `t-body` 700 `ink-soft`, hover `mint-50` |
| Secondary action | *Sign in* → `/login`: pill text link, `min-h-11`, `t-body` 700 `ink-soft`, hover `mint-50` |
| Primary action | *Enter NABTA* → `/login`: **lime pill**, `lg` height 52 (44px <640), padding-x 20, `t-body` 700 `forest-900` |
| <768px | the three section links are hidden (no hamburger is invented); brand + Sign in + Enter NABTA remain |
| Also required | the skip-to-content link before the header (`sr-only` → visible on focus) |

Identity = plant (mark, eyebrow `plant-600`); action = lime. Never two lime pills in the header.

### 10.2 Student floating bar (playful)

| Property | Value |
|---|---|
| Position | `fixed`, bottom 12px, centred (`mx-auto`) |
| Width | `min(26rem, 100% − 24px)` = min(416px, viewport − 24px) |
| Container | **pill**, `surface`, border 1px `line`, `shadow-lift`, padding 6px, `padding-bottom: max(6px, env(safe-area-inset-bottom))` |
| Items (4, fixed order) | **Home** `/student` · **Learn** `/student#stem` · **Ask** (current lesson companion; deep link to the student's current assignment) · **Profile** `/student#profile` |
| Item | flex column, `min-height 48px`, pill, gap 2, icon 20, label `t-meta` 700 |
| Active | bg `forest-800`, text + icon `#ffffff`, `aria-current="location"`; focus ring **`lime-400`** (plant-600 on forest-800 is 2.77 < 3:1) |
| Inactive | text `ink-muted` (4.96:1 on surface), hover `mint-50` |
| Unavailable ("Ask" with no assignment) | `opacity .45`, `pointer-events:none`, `tabIndex={-1}`, `aria-disabled="true"` — the real product state, not a fake lock |
| Page clearance | 112px bottom padding |

### 10.3 Student rail (≥1024, same four items)

- Fixed, inline-start, **256px** (`w-64`), `surface`, border-inline-end 1px `line`.
- Item: `min-h-11`, radius 12, padding-x 12, gap 12, icon 20, label `t-body` 600.
- Active: bg `lime-50`, text + icon `forest-800`. Hover: `mint-50`.
- Footer: avatar 40 (lime ring), name `t-body` 700, `Level {n}` `t-meta`, XP meter (pill), *Sign out* secondary button 44px.
- Preserve the real "Not available yet" list (Leaderboards, Competitions, Shop, Profile, More) as `t-micro` label + `t-meta` muted items.

### 10.4 Teacher rail (professional)

| Property | Value |
|---|---|
| Position | fixed, inline-start, **256px** (`w-64`), `surface`, border-inline-end 1px `line`, full height |
| Brand | leaf plate 36 radius 12 `plant-600` + *NABTA* `t-body` 700 `ink` + *Teacher workspace* `t-meta` `ink-muted` |
| Items (4, fixed order) | **Studio** `/teacher` (`home`) · **Analytics** `/teacher/analytics` (`progress`) · **Classes** `/teacher#classes` (`profile`) · **Library** `/teacher#library` (`book`) |
| Item | `min-h-11`, radius 12, padding-x 12, gap 12, icon 20, label `t-body` 600 |
| Active | bg `plant-50`, text `plant-700`, icon `plant-600`, `aria-current="location"` |
| Inactive / hover | `ink-soft` + icon `ink-muted` / bg `mint-50` |
| Footer | display name `t-meta` `ink-muted` + *Sign out* secondary 12px-rect button, 44px |
| <1024 | 56px sticky top bar (brand + name + Sign out) **plus** a pill floating bar: min(22rem, 100% − 24px), 4 items, active `forest-800` + white |
| Prohibitions | no lime, no gradient, no pastel tiles, no pill CTAs, no XP chrome |

---

## 11. Icons

One family only (`src/components/ui/icon.tsx`): 24px viewBox, **stroke 1.8**, round caps/joins, `currentColor`. Filled variants: `more`, `play`, `star`, `spark`. Direction-bearing (`data-dir`, mirrored by the single RTL rule): `chevron`, `arrow-left`, `arrow-right`.

**19 names — exactly these:** `home` · `path` · `book` · `progress` · `profile` · `more` · `check` · `lock` · `play` · `star` · `trophy` · `chevron` · `arrow-left` · `leaf` · `layers` · `spark` · `ask` · `bolt` · `arrow-right`.

**Sizes — exactly four:** 16 / 20 / 24 / 28 (default 20).

| Size | Context |
|---|---|
| 16 | inside chips, XP meter, `t-meta` rows, small plates |
| 20 | buttons, nav items, ledger rows, input adornments (default) |
| 24 | card/tile plates (36–40px), section headers |
| 28 | hero feature, empty-state plate (56px radius 16), brand lockups at ≥1440 |

| Icon | Real action it owns |
|---|---|
| `home` | Home / Studio (brand-linked) |
| `path` | Learn / learning-path module header |
| `book` | Material module; teacher Library |
| `progress` | teacher Analytics |
| `profile` | student Profile; teacher Classes |
| `more` | student top-bar overflow (`details`/`summary`, no dialog exists) |
| `check` | completed step, challenge submitted |
| `lock` | locked path step |
| `play` | "Start lesson" |
| `star` / `trophy` | Achievements |
| `chevron` | row disclosure |
| `arrow-left` | back from a quest |
| `leaf` | brand mark; landing "One path, bottom-up" pillar |
| `layers` | available but unused on this board — do not invent a call site |
| `spark` | AI companion, generated observations |
| `ask` | companion / "Ask NABTA" |
| `bolt` | XP |
| `arrow-right` | next step / forward CTA |

Rules: icons inherit colour from the token that surrounds them (no hex, no stroke overrides, no new glyphs); decorative icons are `aria-hidden` (the component already sets it); icon-only controls need an `sr-only` label and a 44px target; nav items always keep their text label (icon-only nav is prohibited).

---

## 12. Three density modes

One foundation, three densities. Never blend modes inside one view.

| Dimension | **Presentation** (landing) | **Playful** (student) | **Professional** (teacher) |
|---|---|---|---|
| Canvas | lime→mint→canvas gradient | same gradient wash | flat `canvas` |
| Surfaces | white cards float on the wash | white cards on the wash, lime frame hero | white cards on flat canvas, flat ledger |
| Card radius | 24 | 24 (inner 16) | 16 |
| Control shape | pill buttons, pill chips | pill buttons, pill chips, pastel tiles | 12px rect buttons, pill chips allowed |
| Elevation | depth 1 + depth 2 (product card) | depth 1 + depth 2 (hero, nav) | depth 1 only (depth 2 for mobile bar/overflow) |
| Accent | lime action + plant identity | lime | plant |
| Type density | low, generous (E1/E2 display) | medium, card-dense | high, scannable; `t-data` numbers |
| Card padding / grid gap | 20–24 / 16 | 20 / 16 | 16 / 12 |
| Navigation | top bar 72px | floating pill bar (<1024) → 256px rail (≥1024) | 256px rail (≥1024) / top bar + pill bar (<1024) |
| Icon plates | 36, radius 12, pastel | 32–40, radius 12, pastel | 36, radius 12, plant-50/`ink` |
| Motion | 1 hover lift, no entrance | press + hover only | 140ms colour only |
| Never | pixel art, teacher density, second accent | teacher tables, XP pressure mechanics | lime, gradient, pastel tiles, pill CTAs, pixel art |

---

## 13. Responsive rules

Tailwind steps in this codebase: `sm 640` · `md 768` · `lg 1024` · `xl 1280` · `2xl 1536`. Audit widths are **390 / 768 / 1024 / 1440 / 1920**.

### 13.1 Landing

| | 390 | 768 | 1024 | 1440 | 1920 |
|---|---|---|---|---|---|
| Container / gutters | 100% / 20px | 1200 max / 40px | 1200 / 40px | 1200 / 40px | 1200 / 40px, centred |
| Top nav | 72px; links hidden | 72px; links visible | 72px | 72px | 72px |
| Hero | 1 column, centred; E1 38px | 1 column, centred; E1 56px; CTA `lg` 52 | 2 columns 1.02fr/.98fr, gap 36; E1 56px | same as 1024 | same as 1024 |
| Product card | full width inside gutters | 640 max, centred | column 2, width ≤ 560, radius 24, depth 2 | same | same |
| Pillars | 1 column | 3 columns | 3 columns | 3 columns | 3 columns |
| Gradient | full-bleed canvas | full-bleed | full-bleed | full-bleed | full-bleed, content capped |

### 13.2 Student

| | 390 | 768 | 1024 | 1440 | 1920 |
|---|---|---|---|---|---|
| Navigation | floating pill bar (min 416px / −24px) | floating pill bar | 256px rail | 256px rail | 256px rail |
| Content container | 100% / 16px | 1024 max / 24px | 1024 max / 32px | 1280 max / 32px | 1344 max (`84rem`) / 32px |
| Columns | 1 | 1 | 1 | hero 480 + 1fr (from 1280) | same |
| Greeting | `t-display` 30px | `t-display` 36px | 36px | 36px | 36px |
| Pastel tiles | 3-up, ~110px each | 3-up | 3-up | 3-up | 3-up |
| Path module | full width, preview 88px | full width, preview 88px | max 768 centred, preview 120px | same | same |
| Bottom clearance | 112px | 112px | 0 | 0 | 0 |

### 13.3 Teacher

| | 390 | 768 | 1024 | 1440 | 1920 |
|---|---|---|---|---|---|
| Navigation | top bar 56px + pill bar (min 352px / −24px) | same | 256px rail | 256px rail | 256px rail |
| Content container | 100% / 16px | 1152 max / 24px | 1280 max / 32px | 1280 max / 32px | 1280 max / 32px, centred |
| KPI strip | 2-up, gap 10 | 2-up, gap 12 | 4-up | 4-up | 4-up (max 4) |
| Cards | 1 column | 2 columns | 2 columns | 2 columns (1fr/1fr and 1.25fr/1fr) | same |
| Table | horizontal scroll inside container | fits | fits | fits | fits; never wider than content |
| Bottom clearance | 112px | 112px | 0 | 0 | 0 |

Global reflow: no horizontal page scroll at 320–390; the one permitted scroll container is the analytics table.

---

## 14. Accessibility floor

Non-negotiable. A board that fails here is not shippable.

1. **Targets.** Every interactive element ≥ **44×44px** (`min-h-11`); floating-bar items 48px; icon-only buttons 44px; teacher row actions 44px. The 36px `sm` button is prohibited on all three surfaces.
2. **Focus.** 2px solid **`plant-600 #227a55`**, offset 2px, `:focus-visible` only, radius follows the control. On the dark `forest-800` active pill the ring switches to **`lime-400 #d4f56b`** (plant-600 there is 2.77:1). Outline is never removed. Known clamp: the global rule forces 8px radius while focused (see §4.4).
3. **Contrast pairs — required minimums (verified ratios).**

   | Pair | Ratio |
   |---|---|
   | `ink` on `canvas` | 16.63 |
   | `ink-soft` on `canvas` | 8.87 |
   | `ink-muted` on `canvas` | 4.74 |
   | `ink-muted` on `surface` | 4.96 |
   | `ink-muted` on `mint-50` | 4.65 |
   | `ink-soft` on `surface-muted` | 8.05 |
   | `forest-900` on `lime-500` | 13.09 |
   | `forest-800` on `lime-500` | 11.13 |
   | `white` on `plant-600` | 5.27 |
   | `white` on `plant-700` | 7.60 |
   | `white` on `forest-800` | 14.62 |
   | `plant-700` on `plant-50` | 6.94 |
   | `leaf-700` on `leaf-50` | 4.75 |
   | `gold-700` on `gold-50` | 4.61 |
   | `water-700` on `water-50` | 8.70 |
   | `danger-700` on `danger-50` | 7.30 |
   | `white` on `danger-500` | 5.44 |

4. **Contrast pairs — prohibited for text.**

   | Pair | Ratio | Use instead |
   |---|---|---|
   | `ink-muted` on `surface-muted` | 4.31 | `ink-soft` (8.05) or put the label on `mint-50` |
   | `ink-muted` on `mint-100` | 4.31 | `ink-soft` / `plant-700` (6.61) |
   | `leaf-600` on `leaf-50` | 3.17 | `leaf-700` (4.75) |
   | `plant-500` on `surface` | 3.92 | `plant-600` (5.27) or `plant-700` (7.60) |
   | `gold-700` on `surface-muted` | 4.40 | `gold-700` on `gold-50` |
   | `lime-500` on `surface` | 1.31 | never text/meaning |
   | `leaf-500` on `surface` | 2.96 | never text |
   | `line-strong` as a control's only boundary | 1.64 | pair with a label, or an icon ≥4.5 |

5. **Status is never colour-only.** Every chip/row states its status in words ("Needs support", "Insufficient evidence", "Assigned").
6. **Evidence honesty is an accessibility requirement.** Accuracy is withheld below 3 answers; sample sizes are always shown; no fabricated percentages or trends.
7. **Reduced motion.** `prefers-reduced-motion: reduce` already collapses all animation/transition to 0.01ms and disables scroll smoothing (`globals.css` 172–181) — keep that behaviour; the 1px press settle is therefore inert. No parallax, no autoplay, no looping decoration, no entrance animation that hides content.
8. **Motion budget.** 120ms transform, 140ms colour, 160ms shadow — ease-out only. Hover is never the only way to reach information.
9. **Semantics.** `aria-current` on active nav; `aria-disabled` + `tabIndex={-1}` for unavailable items; `aria-label` on every icon-only control; `role="progressbar"` with min/max/now on progress; `role="alert"` on errors; the landing skip link stays first in the tab order; no dialog/modal (none exists in the library — use `details`/`summary`).
10. **RTL.** Logical properties only (`ps/pe`, `ms/me`, `start/end`, `text-start`); direction icons mirror through `data-dir` and the single `html[dir="rtl"]` rule; numerals stay tabular.
11. **Zoom / reflow.** 200% zoom and 320px width must not clip text; no fixed-height text boxes — `min-height` only.

---

## 15. The pixel-art learning path (preserved as a feature)

- It **stays exactly as approved**: canvas art, palette, geography and rendering are untouched; no token substitution inside the artwork; no restyle of the world renderer or HUD.
- It is a **module inside the student dashboard**, framed by a v2 card: `surface`, radius 24, border 1px `line`, depth 1, padding 16, header row `t-section` "Your learning path" + `t-meta` "2 of 3" in `plant-700`.
- Preview: `public/assets/nabta/world/previews/world-preview.png`, height 88px (<768) / 120px (≥768), radius 16, 1px `line` border, `object-fit: cover`, `object-position: center 65%`, `image-rendering: pixelated`, `alt` naming it as the pixel-art learning path. Its status rows (COMPLETED / CURRENT / LOCKED) are `10px` dots — **Decision (v2):** dot 8px, label `t-meta` 700, status word `t-micro`, colours `leaf-600` / `lime-500` with ring / `line-strong` (`ink-muted` label).
- It never becomes the page background, never appears on landing or teacher surfaces, and is never described as the overall interface.

---

## 16. Board-specific implementation notes

- **Board chrome is not product.** The board's own page background (`#efece4` in v1), section rules, phone bezel and screen frames are presentation scaffolding, not tokens. Only the screens inside frames are product surfaces.
- **Two shadow depths, five radii, seven type roles, one icon family, 19 glyphs** — if a value is not on these lists, it does not appear on the board.
- Every screen must be renderable at 390 / 768 / 1024 / 1440 / 1920 with the §13 rules. The board itself is a fixed **1440** artboard and depicts only the **1440** (desktop), **768** (tablet) and **390** (mobile) frames; 1024 and 1920 are specified in §13 but not rendered on the board.
- The board must not show: a modal, a toast, a chart, a paid tier, a leaderboard, a streak, a share button, or any metric the product does not compute.
- Labels on the board must match real copy where it exists: "Enter NABTA", "Your stem", "Ask NABTA", "Insufficient evidence", "2 of 3 answers needed", "Students join with the code shown here".

---

## 17. Traceability — conflicts, gaps and decisions

Every one of these is a real finding from the source; each is resolved above.

1. **Focus ring clamps radius.** `globals.css` 151–155 is unlayered and sets `border-radius: var(--radius-sm)` (8px) on `:focus-visible`, which beats `rounded-full` (utilities layer). A focused pill visibly snaps to 8px. Board v2 accepts the clamp; the recommended fix is `border-radius: inherit` (Class B, owner approval required — **not applied**).
2. **`t-data` does not exist yet.** Governance §2.2 approves it; `grep "t-data" src/` is empty. Specified here as a role, with a documented interim (`t-body` + `tabular-nums`).
3. **Board v1 non-token colours.** Gradient `#e9f5d0`/`#f2f8e6`, decoration `#f2ffd0`, warning chip `#fdf1e3`/`#8a5a13` → replaced by `lime-50`/`mint-50`/`canvas`, `lime-400` decoration, `gold-50`/`gold-700`.
4. **Board v1 non-token shadows** (`--shadow-card`, `--shadow-float`) differ from the real `--shadow-soft`/`--shadow-lift` → replaced; only two depths exist.
5. **Board v1 sub-scale type.** Labels at 9.5–10px and buttons at 13px sit below the utility floor → `t-meta` 12px and `t-body` 14px; the 52px hero → registered E1 (38/56).
6. **`ink-muted` on `surface-muted` = 4.31:1** (fails AA). Any meta label on a muted tile must move to `mint-50` or switch to `ink-soft`. This affects the neutral badge tone on muted surfaces.
7. **`leaf-600` on `leaf-50` = 3.17:1.** The library's `fresh` badge tone and the "assigned" intervention chip in `classroom/[classroomId]` use near-miss greens; status-success text must be `leaf-700`.
8. **`plant-600` focus ring on `forest-800` = 2.77:1** (< 3:1). Dark active pills switch to a `lime-400` ring.
9. **`line-strong` = 1.64:1** below the 3:1 non-text floor; acceptable only because fields are always labelled — an unlabelled control may not rely on it.
10. **`teacher-shell.tsx` is not mounted.** `/teacher` renders `workspace-shell.tsx` (the only shell with `data-surface="teacher"`), so the board must use the workspace-shell geometry (256px rail, 4 items, scroll-spy sections). The dead file is left untouched.
11. **Reference "streak" has no NABTA feature.** Only XP + level exist (`XPMeter`); no streak chip may be drawn.
12. **Alias families are byte-identical.** `brand-*` = `plant-*`, `fresh-*` = `leaf-*` (overlapping steps), `amber-*` = `gold-*`, `turquoise-*` = `water-*` (50/700). v2 uses `plant`/`leaf`/`gold`/`water`; the aliases are neither renamed nor extended.
13. **Landing accent split.** Landing action = lime, landing identity = plant (mode: presentation). The live header CTA is `plant-600`; the board changes it to a lime pill — a visible (Class C) change, intentional.
14. **Student rail active state.** The live student rail uses `plant-50`/`plant-700` (teacher language). v2 uses `lime-50`/`forest-800` for the student accent (Class B/C, intentional).
15. **No dialog/menu/toast/chart components exist**, and none may be implied on the board; the only disclosure primitive in use is `details`/`summary`.
16. **`inputClasses` focus border is `turquoise-500`**, which is not part of v2 chrome; the board specifies `plant-600`.
17. **Reconciled v2 board vs this spec** (checked `v2/design-board.html` in its current state): the board now uses the **12/16/24/pill** radius scale for cards and controls, **no type below 11px**, **no control below 44px**, and its `--shadow-card`/`--shadow-float` now carry the exact `--shadow-soft`/`--shadow-lift` definitions — those two names are a naming alias only, not a third or fourth depth. Residual deltas: the lime hero frame in the student phone is 20px → **24** per §5.1, and the brand/icon plates are 10–11px → **12** per §11; the 34px phone bezel is board chrome, not a product surface. This spec is the value authority where the two still differ.

---

## Appendix A — token inventory used (verified)

- **73 colour tokens** in `globals.css`: lime 4 · plant 10 · forest 4 · leaf 6 · mint 3 · water 3 · gold 5 · brand 10 · fresh 7 · amber 5 · turquoise 5 · neutrals 8 (canvas, surface, surface-muted, line, line-strong, ink, ink-soft, ink-muted) · danger 3.
- **Radii:** `sm` 8 · `md` 12 · `lg` 16 · `xl` 24 (px), plus the pill convention `9999px`. There is no `2xl` token — `1.5rem` is already `xl`; do not use the name `radius-2xl` from the earlier direction doc.
- **Shadows:** `soft`, `lift` only.
- **Type:** `t-display`, `t-page`, `t-section`, `t-body`, `t-meta`, `t-micro` implemented; `t-data` approved, unimplemented.
- **Icons:** 19, stroke 1.8, sizes 16/20/24/28.

## Appendix B — board stylesheet seed (documentation only, not a source change)

```css
:root{
  /* surfaces */
  --canvas:#fbfaf6; --surface:#ffffff; --surface-muted:#f1efe8;
  --line:#e3dfd4; --line-strong:#cfcabd;
  --ink:#141c18; --ink-soft:#3e4a44; --ink-muted:#66736d;
  /* accents */
  --lime-50:#edf8d9; --lime-400:#d4f56b; --lime-500:#c7f04a; --lime-600:#b3e63c;
  --forest-800:#0f2e24; --forest-900:#0a1f18;
  --plant-50:#edf7f1; --plant-100:#d6ede0; --plant-500:#2e9166; --plant-600:#227a55;
  --plant-700:#1a5f43; --plant-800:#144a35;
  /* pastels + status */
  --mint-50:#f4f9f5; --mint-100:#e6f2ea;
  --leaf-50:#eaf6e6; --leaf-600:#3f9a4e; --leaf-700:#2f7a3a;
  --gold-50:#fbf4e2; --gold-100:#f7ebc8; --gold-500:#c89a2b; --gold-700:#8a6a12;
  --water-50:#e8f3f5; --water-600:#14606f; --water-700:#0f4a56;
  --danger-50:#fdecea; --danger-500:#c0392b; --danger-700:#8e2b20;
  /* geometry */
  --r-sm:8px; --r-md:12px; --r-lg:16px; --r-xl:24px; --r-full:9999px;
  --shadow-soft:0 1px 2px rgb(20 40 31 / .05), 0 8px 24px -12px rgb(20 40 31 / .18);
  --shadow-lift:0 2px 4px rgb(20 40 31 / .06), 0 18px 40px -20px rgb(20 40 31 / .28);
  /* canvas (student + landing only) */
  --wash:linear-gradient(168deg,var(--lime-50) 0%,var(--mint-50) 42%,var(--canvas) 100%);
}
```

End of specification.
