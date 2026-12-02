# NABTA — Brainly-Inspired Unified UI Direction (proposal)

**Status:** design direction proposal. No source modified. Supersedes the "world-as-interface" shell of V3.0; the pixel world is retained **as a feature**.

---

## 1. What makes the reference feel modern

| Trait | Observation | NABTA verdict |
|---|---|---|
| Soft gradient canvas | Pale green wash, not flat white | **Adopt** (student + landing only) |
| Card-on-card layering | White cards float on the wash; a lime card floats inside a white card | **Adopt** |
| Large radii | ~20–24 px cards, fully pill buttons | **Adopt** |
| One accent | Lime, used for the single most important action per screen | **Adopt** |
| Pastel support tiles | Mint / peach / lavender tile buttons with icon + label | **Adopt** (student) |
| Avatar-forward header | Name + avatar + streak chip at the top | **Adopt** (student) |
| Data chips | Small pill stats with an icon and a number | **Adopt** |
| Bottom nav with active pill | 5 items, one filled | **Adapt** (4 items) |
| Chat-first AI surface | Large companion panel as a primary screen | **Adapt** — ours stays a docked sheet |
| Pro-upsell banners | Monetisation blocks | **Reject** — no paid tier |
| Gamified badge density | Many badges/streaks | **Reject** — no pressure mechanics |

---

## 2. NABTA today vs the reference

| Dimension | NABTA now (verified) | Reference | Gap |
|---|---|---|---|
| Canvas | Flat `#fbfaf6` | Soft lime gradient | Warmth, depth |
| Cards | `rounded-xl/2xl`, hairline border, `shadow-soft` | 20–24 px, borderless, soft wide shadow | Softness, lift |
| Buttons | `rounded-md/xl`, 44–48 px, plant/lime | Fully pill, 48–52 px | Friendliness |
| Accent | Lime on student, plant on teacher | Lime everywhere | Keep split — protects identity |
| Typography | Geist, tight tracking, editorial | Rounded-friendly, looser | Slightly softer on student |
| Imagery | Real product screenshots in frames | Illustration + product cards | Keep screenshots (honest) |
| Density | Editorial / sparse | Card-dense, scannable | Student should be denser |

---

## 3. Principles that translate

1. **Soft depth, not flat.** Surfaces gain a wide, low-opacity shadow and a 24 px radius. Borders soften to `line/60`.
2. **One accent per screen.** Lime for the next action (student), plant for the current task (teacher). Never both competing.
3. **Card rhythm.** A repeating 12–16 px gap grid with cards of 3 sizes (hero, tile, row).
4. **Pastel categorisation.** Mint/gold/water-50 tiles carry *meaning* (subject, material, achievements) — not decoration.
5. **Friendly on the student side, composed on the teacher side.** Same tokens; different density.

---

## 4. Per-experience changes

### Landing (polished EdTech presentation)
- Gradient canvas behind the hero; the product card floats with a wide soft shadow.
- Pill primary CTA; secondary becomes a soft surface pill.
- Three pillar cards → pastel tiles with icons.
- Keep F1.1 copy, claims and structure; change surface treatment only.

### Student dashboard (friendly, motivating)
- Header: avatar with lime ring + greeting + streak/XP chips (pill stats).
- Hero lesson card: lime-on-white with an inner white panel, pill CTA, progress ring on the right.
- Pastel tile row: Material · Achievements · Companion.
- The **pixel-art learning path stays** as its own module — unchanged art, new framing card.
- Keep all existing modules (stem, material, achievements, onboarding).

### Teacher dashboard (professional, clear)
- Same soft surfaces at **lower radius (12–16 px)** and **higher density**.
- No gradient canvas, no pastel tiles, no pill CTAs — rectangular buttons, plant accent.
- KPI strip → chips; cards → soft ledger cards; keep tables flat and readable.
- F1.1/T1/T2 structure preserved; surface polish only.

---

## 5. Component audit

| Component | Action |
|---|---|
| Leaf mark, icon family, tokens, focus, pixels path | **Preserve** |
| `Button` | **Refine** — add `pill` and `soft` variants |
| `Card` | **Refine** — radius 24, wide shadow, border `line/60` |
| `Badge`, `Stat`, `Avatar` | **Refine** — pill geometry, ring on avatar |
| `ProgressBar` | **Refine** — add `ProgressRing` companion |
| `TileButton` (pastel tile) | **New** (student only) |
| `GradientPanel` | **New** (landing + student hero) |
| Teacher tables | **Preserve** — flat, readable |

---

## 6. Consistency without sameness

One foundation (tokens, type roles, icons, focus, motion) with **three density modes**:

| Mode | Canvas | Radius | Shadow | Accent | Density |
|---|---|---|---|---|---|
| Presentation (landing) | gradient | 24 | lift | lime + plant | low |
| Playful (student) | gradient wash | 24 | lift | lime | medium, card-dense |
| Professional (teacher) | flat | 12–16 | soft | plant | high |

---

## 7. Implementation sequence

| Phase | Scope | Files | Risk | Verification |
|---|---|---|---|---|
| **B1 Foundations** | additive tokens (`radius-2xl`, `shadow-float`, gradient), Button `pill`/`soft`, Card refine | `globals.css`, `ui/index.tsx` | Medium (ripples) | screenshots of 5 surfaces before/after |
| **B2 Landing** | gradient hero, floating card, pill CTAs, pastel pillars | `features/landing/*` | Low | five widths + F1.1 copy unchanged |
| **B3 Student** | avatar header, hero card, pastel tiles, progress ring; path module untouched | `app/student/page.tsx`, `features/trail-ui/*` | Medium | capture path module unchanged; a11y |
| **B4 Teacher** | soft ledger cards, chips, flat tables | `app/teacher/*` | Medium | density + a11y; no pill CTAs |
| **B5 QA** | five widths, keyboard, targets, guard | all | Low | full check suite + guard |

Estimated: **6–9 working days**. B1 must be approved first because tokens ripple everywhere.

---

## 8. Decisions required

1. Adopt the soft/gradient direction for **landing + student only**, teacher stays composed (recommended).
2. Approve **B1 additive tokens** before any surface work.
3. Confirm the **pixel path stays unchanged** inside its module.
4. Confirm this supersedes V3.0's "world-as-interface" shell (world becomes a feature).
5. Approve the three density modes.
