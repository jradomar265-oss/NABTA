# NABTA Design System — Governance (V2.2)

**Status:** approved principles. **V2.2** revokes the permanent closed-phase freeze: closed phases may receive controlled design-system consistency improvements that preserve the approved visual result. This document records decisions already taken; it does not approve any specific workstream by itself.
**Scope:** every NABTA surface.
**Authority:** the project owner. Deviations require a registered exception (see §6).

This system exists to keep one product coherent without flattening its two audiences. It is deliberately small: a foundation, three languages, and a rule for when a deviation is allowed.

---

## 1. Foundation and visual languages

### 1.1 One shared foundation
Every surface uses the same token names (`src/app/tokens.css`), the same typography utilities, the same icon family, the same focus treatment, the same spacing rhythm and the same accessibility floor.

### 1.2 Three visual languages

| Language | Responsibilities | Must not |
|---|---|---|
| **Global** | Tokens, type utilities, icons, focus, spacing, states, accessibility | Impose one identical look on every surface |
| **Student** | Lime + plant accents, softer radii (`lg`/`xl`), `soft`/`lift` elevation, expressive icon use, pixel-art world, bottom navigation | Adopt teacher density or admin patterns |
| **Teacher** | Plant accent only, `md`/`lg` radii, `flat`/`soft` elevation, outline icons 16–20, data tables, rail navigation | Adopt world/pixel art or playful motion |

**Redesign of 2026-12-04.** The project owner asked for a premium EdTech look for the teacher and payment screens and a beautiful, playful, interactive one for the student («أكمل واجهة المستخدم بتصميم premuin EdTech للمعلم و الدفع وواجهة جميلة و مرحة و تفاعلية للطالب»). What it changed here:

- **Shared:** Readex Pro, and one set of token names. `data-surface` (`student`, `teacher`, `landing`, `pricing`) gives those names the owner's approved palette for that surface. Components never ask which surface they are on.
- **Student:** Growth Green frame with a light panel (`.s-shell`, `.s-panel`), lessons as a plant (`lesson-plant.tsx`), one question at a time (`challenge-form.tsx`), pressable buttons and answers (`.pop`, `.answer`). Onboarding grows the same plant, one leaf per step.
- **Teacher and school:** one dark figure band per page (`stat-strip.tsx`), white bordered panels, no pressable 3D buttons and no plant. Edit forms in the school pages are folded until needed.
- **Direction:** `Icon` mirrors arrows in RTL by itself. Do not add `rtl:-scale-x-100` to it; the two cancel out.
- **Dark scheme:** every surface has one and it follows the device setting. Use `text-ink*` and `bg-surface` for normal text, and `text-charcoal` only on bright fills (shade 300 and above).
- **Contrast:** the approved values are kept exactly, but four fail 4.5:1 for small text: Action Green `#39866A` under white (4.4), landing Muted Text `#68776F` on canvas (4.4), pricing Supporting Text `#748078` on white (4.1), and white on `#287A58` at reduced opacity. Small text uses a darker step. Action Green marks charts, progress and selection.
- **Two-series charts** use Action Green and Insight Violet. They are told apart under colour blindness (worst difference 14), and a legend and table carry the same data. Both are muted by design, so the validator's chroma check fails.
- **Plans:** prices, limits and features come only from `src/lib/plans.ts`. A feature that is not built carries `soon` and is shown as "Coming later".
- **Contact:** set `NEXT_PUBLIC_CONTACT_EMAIL` to turn on "Request a demo" and the plan buttons' mail links.

**Specialist components** may diverge deliberately inside their language: the world HUD, quest node plates, challenge option lists, the companion chat bubble, and the analytics chart are each owned by their surface, not by the global library.

**The rule:** shared foundations must never erase an intentional difference between the student and teacher experiences. Difference is a product decision, not an inconsistency.

---

## 2. Typography

### 2.1 Existing utilities (verified present)
`t-display` · `t-page` · `t-section` · `t-body` · `t-meta` · `t-micro`

### 2.2 Approved specialist role
`t-data` — 13 px, tabular numerals, for teacher tables only.

> **Correction of record:** `t-h1`, `t-h3`, `t-body-lg` do **not** exist today and must not be described as existing. `t-world` is **not** a typography role — the pixel world renders on canvas.

### 2.3 Policy
- New UI code uses the utilities above.
- No new arbitrary `text-[Npx]` sizes without a documented exception.
- The **226 existing arbitrary size occurrences across 31 files** are a frozen debt. Do not bulk-migrate them; reduce them only when a file is legitimately touched for other work.
- Existing files that are part of a **closed phase** are not to be touched at all (see §5).

---

## 3. Colour policy

The policy is **categorical**, not absolute. Not every fixed colour is a violation.

| Category | Rule | Examples |
|---|---|---|
| **UI colours** | Must use semantic tokens | panels, cards, buttons, text, borders, status |
| **Canvas / artwork** | Declared as typed constants in code, **not** CSS custom properties | world renderer, terrain |
| **Growth / game gradients** | Typed constants in the owning module | learning-path stem ramp |
| **Data visualisation** | Existing token palette until a second chart exists | analytics activity chart |
| **Fixed assets** | Out of scope (favicon, images) | — |

### 3.1 Hard rules
- **Never** introduce inline hex in UI markup.
- **No** new `--art-*` CSS tokens. Art palettes belong in typed constants (`WORLD_PALETTE`, `GROWTH_RAMP`) so canvas code can consume them directly.
- **Existing aliases** (`brand*`, `fresh*`, `gold*`, `turquoise*`) remain as-is. They are not renamed or removed without a separately approved consumer audit.

### 3.2 The principle
**No unregistered visual deviations.** Zero exceptions is not the goal and was never true; every deviation must be owned, documented and reviewable. See §6.

---

## 4. Components

### 4.1 Components must earn their existence
A shared component is extracted only when **two or more genuine live call sites** exist, or when a documented architectural reason justifies an exception (for example, an accessibility primitive used by one surface today but mandated product-wide).

### 4.2 Consequences of this rule
- No speculative components.
- **No Table component** is to be extracted: the verified codebase contains **one** `<table>` (teacher analytics). The earlier claim of three implementations was incorrect.
- Dialog, Menu, Tooltip, Toast, Chart and RadioCard remain unbuilt: none has two live call sites today.

### 4.3 Adoption
Adoption is gradual and opportunistic: new work and eligible surfaces use the shared primitives; closed surfaces are not rewritten to adopt them.

---

## 5. Protection and governance

### 5.1 What "closed" means (policy updated in V2.2)
A closed phase means its **scope was completed and approved**. It does **not** mean its source can never be improved.

Design-system consistency improvements may touch closed phases when all three conditions hold:
1. the approved visual result remains the reference for the surface;
2. the change is classified (§5.3) and verified (§5.4);
3. the owner has approved the specific workstream that contains it.

Closed phases: S1–S5 · Quest Progression · T1 Teacher Workspace · T2 Phase 1 Analytics · T2 Step 3 Classroom Detail · F1.1 Landing.

### 5.2 What must not change
Page layouts and section ordering · visual hierarchy · spacing and proportions · component appearance · student-world art direction and geography · teacher workspace identity · landing-page identity · interactions and user journeys.

This policy does **not** authorize a bulk migration. Each workstream is proposed and approved separately.

### 5.3 Change classes

| Class | Definition | Measured example |
|---|---|---|
| **A — appearance-preserving** | Rendered pixels do not change; only the implementation does | replacing a hardcoded colour with the **identical** token value. Verified: only **6 of 172** occurrences are exact token matches |
| **B — micro-visual** | Sub-perceptual or near-imperceptible shift | near-token substitutions (Δ ≤ 8 RGB, **49 occurrences**); 40 px → 44 px control heights |
| **C — visible** | Clearly changes what a user sees | far-token substitutions (**117 occurrences**), typography restyling, component consolidation with different padding or radius |
| **D — structural** | Changes composition or spans many surfaces | redesigning a panel, migrating a whole surface |

**Only A and B may proceed under a "preserve the UI" instruction.** C and D require explicit visual approval **before** implementation, and the owner must see what will change.

### 5.4 Visual regression protocol (mandatory before any change)
Before: inspect the implementation; capture the current rendering at 390 / 768 / 1024 / 1440 / 1920; record layout, visual hierarchy and interactions; state exactly what changes and why; define how equivalence will be verified.
After: compare the same viewports; check responsive layouts; check keyboard and interaction behaviour; check loading, error and empty states where applicable; investigate every unintended difference.
**A passing build is not evidence of visual equivalence.** If the result visibly differs from the approved UI, stop and request owner approval.

### 5.5 Token-only edits are still source edits
A token substitution is Class A only when the value is **byte-identical**. Otherwise it is Class B or C. "It's only tokens" is not a waiver.

### 5.6 Verification is a guard, not a migration
`scripts/design/check_ui.mjs` prevents regression. It never rewrites code, never auto-fixes, and never migrates. Caps are ceilings: they may be **lowered** as files are cleaned, never raised without a registered exception.

### 5.7 Quality principle
Premium quality comes from **consistency and restraint** — one accent, one radius family, one stroke weight, controlled elevation, deliberate spacing — not from universal abstraction.

---

## 6. Exception register

Every permitted deviation is listed here. An entry must state **what**, **where**, **why**, and **owner decision date**. Entries are **retired** when the file reaches zero — the guard cap must be lowered in the same change.

### 6.1 Inline hex — grandfathered (9 files, 172 occurrences)

| File | Occurrences | Category | Status |
|---|---|---|---|
| `features/teacher-studio/components/LessonObjectivesPanel.tsx` | 45 | UI (closed T1) | Grandfathered until T1 reopened |
| `features/teacher-studio/components/AssessmentPanel.tsx` | 34 | UI (closed T1) | Grandfathered until T1 reopened |
| `features/student-world/components/StudentWorld.tsx` | 31 | Mixed art + chrome (closed S1–S5) | Grandfathered |
| `features/teacher-studio/components/QuestionEditor.tsx` | 21 | UI (closed T1) | Grandfathered until T1 reopened |
| `app/login/sign-in-form.tsx` | 14 | UI (eligible, not yet approved) | Grandfathered; W3 deferred |
| `features/student-world/components/Hud.tsx` | 9 | World HUD art | Grandfathered |
| `features/learning-path/components/lesson-stem.tsx` | 8 | Growth gradient art | Grandfathered |
| `app/login/page.tsx` | 7 | UI (eligible, not yet approved) | Grandfathered; W3 deferred |
| `features/student-world/systems/renderer.ts` | 3 | Canvas painting | Permanent art exception |

### 6.2 Arbitrary radii — grandfathered

| File | Values |
|---|---|
| `components/shells/student-shell.tsx` | `26px`, `18px` |
| `components/workspace-shell.tsx` | `26px`, `18px` |
| `features/landing/components/closing-cta.tsx` | `2rem` |
| `features/landing/components/pillars.tsx` | `10px` |

### 6.3 How to propose a new exception
1. Identify the file and category (UI vs art).
2. Prefer the token. If the token cannot express the intent, state why.
3. If it is artwork, use a typed constant instead of a literal in markup.
4. Record the entry here with owner approval.
5. Add it to the guard allowlist in the same change.

An unregistered deviation is a defect. A registered one is a decision.

---

## 7. Verification

- **Command:** `node scripts/design/check_ui.mjs`
- **Scope:** `src/**/*.{ts,tsx}` only. It never scans `public/`, `docs/`, `scripts/`, generated assets, or binaries.
- **What it enforces:** hex allowlist per file, arbitrary-radius allowlist, frozen arbitrary-type-size baseline, and icon-size allowlist.
- **What it does not do:** it does not rewrite, migrate, format, or auto-fix anything.

A failure is a prompt to either fix the code or register an exception — never to weaken the guard.

---

## 8. Deferred (recorded, not approved)

Icon additions beyond the existing 19 · `copy` icon · domain icons · Table · Dialog · Menu · Tooltip · Toast · Chart · RadioCard · `--art-*` tokens · Teacher Studio tokenisation · login tokenisation (W3) · alias removal · bulk typography migration · F1.1 asset work.

Recorded so that "not now" is a decision, not an omission.
