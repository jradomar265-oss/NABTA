# NABTA — Unified Design System Audit

**Status:** diagnostic. Existing tokens are **approved and unchanged**; everything under "Proposed" is a recommendation, not a change.
**Source of truth for values:** `src/app/globals.css` (73 colour tokens, 4 radii, 2 shadows, 6 type utilities).

---

## 1. Colour tokens — actual values

| Role | Token | Value | Used by |
|---|---|---|---|
| Canvas | `--color-canvas` | `#fbfaf6` | page backgrounds (all) |
| Surface | `--color-surface` | `#ffffff` | cards, panels |
| Surface muted | `--color-surface-muted` | `#f1efe8` | inset blocks |
| Line | `--color-line` | `#e3dfd4` | default borders |
| Line strong | `--color-line-strong` | `#cfcabd` | control borders |
| Ink | `--color-ink` | `#141c18` | primary text |
| Ink soft | `--color-ink-soft` | `#3e4a44` | secondary text |
| Ink muted | `--color-ink-muted` | `#66736d` | metadata |
| **Lime 500** | `--color-lime-500` | **`#c7f04a`** | student accent, CTAs |
| Lime 600 | `--color-lime-600` | `#b3e63c` | lime hover |
| Lime 50 | `--color-lime-50` | `#edf8d9` | soft lime surfaces |
| **Plant 600** | `--color-plant-600` | **`#227a55`** | brand/teacher primary |
| Plant 700 / 50 / 100 | — | `#1a5f43` / `#edf7f1` / `#d6ede0` | hover, tints |
| Forest 800 | `--color-forest-800` | `#0f2e24` | dark pills, headings |
| Leaf / Mint / Water / Gold | families | `#eaf6e6`, `#e6f2ea`, `#e8f3f5`, `#f7ebc8` | status + pastel tiles |
| Danger | `--color-danger-*` | `#fff1e9` / `#9a4324` | errors |

**Lime and green usage rule (recommended, currently unenforced):**
- **Lime** = action and highlight accent (primary CTA, active state, XP).
- **Plant/forest** = brand, text-safe accents, secondary emphasis.
- **Mint/leaf/water/gold** = meaning-coded status and category tiles.
- Neutral canvas/surface for all reading surfaces.

---

## 2. Typography — existing utilities (do not add new roles)

| Utility | Role |
|---|---|
| `t-display` | hero only |
| `t-page` | page title |
| `t-section` | section heading |
| `t-body` | default body |
| `t-meta` | captions, helper |
| `t-micro` | eyebrows, table headers |

`t-data` is approved but **not implemented** in `globals.css` — teacher tables use explicit sizes today.

---

## 3. Surfaces and backgrounds

- **Existing:** `bg-canvas` page, `bg-surface` cards, `bg-surface-muted` insets, `.surface-gradient` (new, used twice).
- **Proposed:** designate `.surface-gradient` as the **student + landing stage** only; teacher keeps `bg-canvas` with tokenised panels (a gradient is not required for role separation, but teacher must share the lime identity through accents and panels).

---

## 4. Buttons — actual state

| Variant | Definition | Rendered on teacher? |
|---|---|---|
| `primary` | `bg-brand-600` (≡ plant) white text, `rounded-md` | yes (old look) |
| `secondary` | white + `line-strong` border | yes |
| `ghost` | transparent, brand text | yes |
| `danger` | `bg-danger-500` | yes |
| **`lime`** (new) | `bg-lime-500`, forest text, `shadow-lift` | **never used** |
| **`soft`** (new) | `bg-surface-muted`, ink-soft | **never used** |

**Proposed:** keep `primary` (plant) for destructive/neutral toolbars, adopt **`lime` for the single most important action per teacher view** (e.g. "Create a class", "Assign", "Review evidence") and `soft` for tertiary actions. Pill geometry only on student/landing.

---

## 5. Inputs and selects

- Existing: `inputClasses`, `min-h-11`, `border-line-strong`.
- **Inconsistency:** studio panels use hardcoded `border-[#d5dfd4]` and `text-[#3f6249]` instead of tokens.
- **Proposed:** replace with `border-line-strong` / `text-ink-soft`; no new component.

## 6. Cards

- Shared `Card`: `rounded-xl border border-line bg-surface shadow-soft` (radius raised this programme).
- Teacher classroom/analytics build their own card divs — visually close but not the component.
- **Proposed:** adopt `Card` in those two routes (no visual redesign required, only consistency).

## 7. Navigation

- Landing: top bar, lime CTA (aligned this programme).
- Student: rail (desktop) + floating pill bar (mobile); active `plant-50`.
- Teacher: rail + mobile bar; active `plant-50`.
- **Proposed:** active state uses **lime-tinted** background (`bg-lime-50`, `text-forest-800`) on both role shells so the identity is shared; current `plant-50` is close but reads as the old theme.

## 8. Badges / status

Actual status system already correct in `ui/index.tsx` (`TONE_SOFT`): leaf / gold(amber) / water / danger. Studio panels bypass it with hex (`#e7f3e7`, `#e8f0fb`, `#fff7e6`).

**Proposed:** route all studio status pills through `Badge` tones.

## 9. Spacing

4-pt scale: `2 4 6 8 12 16 20 24 32 40 56 80`. Teacher density uses 8–16; student 12–24. No change needed.

## 10. Radii and shadows

| Token | Value | Use |
|---|---|---|
| `--radius-sm` | 8px | small controls |
| `--radius-md` | 12px | inputs, teacher buttons |
| `--radius-lg` | 16px | teacher cards |
| `--radius-xl` | 24px | student/landing cards |
| `--shadow-soft` | two-layer | resting cards |
| `--shadow-lift` | two-layer, deeper | floating (landing product card, lime CTA) |

**Inconsistency:** studio panels use `rounded-lg` with hex borders, plus ad-hoc `rounded` pills — mostly consistent, but borders/colours are off-system.

## 11. Accessibility requirements (already met, must not regress)

- 44 px minimum interactive height (enforced project-wide this programme; checkboxes 24 px).
- Contrast: 0 failures on 488 audited nodes (teacher 454, student 34).
- Focus visible: 3 px `plant-600` ring, 2 px offset — on a lime CTA use `lime-400` ring on dark or forest ring on light.
- Never colour-only status: pair with label text (already the pattern).

## 12. Student-specific patterns

- Gradient stage, lime hero band with white inner panel, pastel tile row, floating pill nav, contained pixel-art path card.
- **Keep exactly as is.** Only remaining work is consistency of type/radius with the shared scale.

## 13. Teacher-specific patterns

- Dense two-column workspace, KPI strip, class list, lesson library, evidence ledger, inline disclosure panels.
- Must remain dense; the *theme* changes, not the density.

## 14. Inconsistent components → proposed corrections

| # | Inconsistency | Location | Correction |
|---|---|---|---|
| I-1 | 95 hardcoded colours | `features/teacher-studio/*` (3 files) | map to tokens (plant/lead/line/ink/status) |
| I-2 | Studio inputs use hex borders | same | `border-line-strong` |
| I-3 | Studio status pills bypass `Badge` | same | use `Badge` tones |
| I-4 | Teacher routes not using `Card` | classrooms, analytics | adopt `Card` |
| I-5 | Active nav `plant-50` vs lime identity | both shells | `bg-lime-50` + `text-forest-800` |
| I-6 | Lime/soft button variants unused | everywhere | adopt for primary teacher actions |
| I-7 | `.radius-card` unused | — | use for student/landing cards or delete |
| I-8 | Login screen off-system | `/login` | apply tokens + identity |
| I-9 | Quest page off-system | `/student/quest/[id]` | apply tokens |

**Everything above is a correction, not a new design. No new tokens are proposed.**
