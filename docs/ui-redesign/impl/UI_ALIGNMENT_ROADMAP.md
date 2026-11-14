# NABTA — UI Alignment Roadmap

Derived from [`REALITY_CHECK.md`](./REALITY_CHECK.md) and [`UNIFIED_DESIGN_SYSTEM_AUDIT.md`](./UNIFIED_DESIGN_SYSTEM_AUDIT.md).
**No work below is started or approved.** Only findings-supported work is included.

---

## B1 — Design System Alignment (foundation)

**Why:** the design-system surface already exists but is bypassed. Until the 95 hardcoded colours in the studio panels are tokenised, no theme change can reach the teacher workspace.

| Item | Files | Change | Risk |
|---|---|---|---|
| B1.1 Tokenise studio panels | `src/features/teacher-studio/components/LessonObjectivesPanel.tsx`, `AssessmentPanel.tsx`, `QuestionEditor.tsx` | replace 95 hex values with existing tokens (`plant-*`, `line*`, `ink*`, `leaf/mint/water/gold/danger`); map status pills to `Badge` tones | low — same palette, semantic source |
| B1.2 Adopt `Card` in teacher routes | `src/app/teacher/classrooms/[classroomId]/page.tsx`, `src/app/teacher/analytics/page.tsx` | import `Card`/`Button` from `@/components/ui` instead of local divs | low |
| B1.3 Active nav identity | `src/components/shells/student-shell.tsx`, `src/components/workspace-shell.tsx` | active item `bg-lime-50` + `text-forest-800` (was `plant-50`) | low |
| B1.4 Use the new variants | teacher primary actions | `variant="lime"` for the one key action per view, `variant="soft"` for tertiary | low |
| B1.5 Resolve dead utility | student/landing cards | adopt `.radius-card` **or** delete it (`.radius-card` currently 0 uses) | none |

**Exit criteria:** `check_ui` passes; 0 hex in studio panels; teacher routes import the UI kit; no visual regression beyond intended accent.

---

## B2 — Teacher Studio Theme Alignment (priority)

**Why:** this is what the user is complaining about. The teacher workspace must read as the same product.

| Item | Change | Preserve |
|---|---|---|
| B2.1 Canvas | keep token `bg-canvas`; add a subtle top gradient strip only if it tests well — do **not** copy the student gradient wholesale | reading comfort |
| B2.2 Sidebar/rail | lime active state, brand mark, token borders | 256 px desktop rail |
| B2.3 Header | page title via `t-page`, meta via `t-meta`, lime primary CTA | one-line header |
| B2.4 KPI strip | white cards, token borders, `shadow-soft`; KPI numbers `t-page` weight | 4-up density |
| B2.5 Classroom cards | `Card`, lime hover border, join code chip on `mint-100` | compact list |
| B2.6 Lesson/assessment panels | tokenised (from B1.1) | inline disclosure |
| B2.7 Forms/inputs | `inputClasses`, `border-line-strong`, focus ring | 44 px targets |
| B2.8 Status badges | `Badge` tones only (leaf/gold/water/danger) | meaning-coded |
| B2.9 Empty/loading/error | shared `EmptyState`, `Skeleton`, `Alert` | no new patterns |
| B2.10 Analytics cards | `Card` + token charts palette | data density |

**Exit criteria:** teacher pages contain 0 hardcoded hex; active nav and primary CTA use lime; screenshots at 390/768/1440 show the same identity as the student surface without turning it playful.

---

## B3 — Student Experience Consistency

**Why:** the student surface already carries the identity, so this is polish only.

| Item | Change |
|---|---|
| B3.1 Hero/meta tokens | replace any remaining explicit sizes with `t-*` where it does not change rendering |
| B3.2 Tiles | keep pastel plates; align radii to the shared scale (16/24) |
| B3.3 Pixel-art path | **untouched** — contained card only |
| B3.4 Companion/quest route | apply the same card/typography tokens as the home (currently off-system) |

**Exit criteria:** `/student` and `/student/quest/[id]` share the same component language; path artwork unchanged.

---

## B4 — Landing & Authentication

| Item | Change |
|---|---|
| B4.1 Landing sections | align each section's card/typography to the board (hero already gradient + lime CTA) |
| B4.2 Login | apply tokenised card, lime primary CTA, brand mark; **no behavioural change** |
| B4.3 Product shot | keep existing screenshots; do not fabricate UI |

**Exit criteria:** `/` and `/login` visibly belong to the same product as `/student`.

---

## B5 — Full Visual QA

| Check | Method |
|---|---|
| Route-by-route comparison to the approved board | fresh captures 390/768/1440 for all 7 routes |
| Contrast | rendered-DOM audit, 0 failures, AAA where practical |
| Targets | 44 px minimum, 0 exceptions |
| Overflow / clipping | 0 horizontal overflow at all widths |
| Functional regression | login/logout both roles, student home → quest, teacher studio → analytics, classroom detail reachable from UI |
| Checks | `tsc`, `lint`, `check:ui`, `check:progression`, `check:analytics`, `check:ai`, `check:world`; production build with dev server stopped |

---

## Ordering and effort

```
B1  1–1.5 d   (tokenise 3 panels + adopt kit)   ← unblocks everything
B2  2–3 d     (teacher alignment)
B3  1 d       (student polish)
B4  1 d       (landing + login)
B5  0.5–1 d   (visual QA)
```

**Total ≈ 6–8 working days.**

**Minimum to answer the user's complaint:** **B1 + B2** (≈3–4 d). Everything else is consistency polish.

---

## Files that would be modified in the next implementation phase

```
src/features/teacher-studio/components/LessonObjectivesPanel.tsx   (95 hex → tokens)
src/features/teacher-studio/components/AssessmentPanel.tsx
src/features/teacher-studio/components/QuestionEditor.tsx
src/app/teacher/page.tsx
src/app/teacher/classrooms/[classroomId]/page.tsx
src/app/teacher/analytics/page.tsx
src/components/workspace-shell.tsx
src/components/shells/student-shell.tsx
src/components/ui/index.tsx            (only if B1.5 removes/renames a variant)
src/app/login/page.tsx + sign-in-form.tsx
src/app/student/quest/[assignmentId]/page.tsx
src/app/page.tsx / src/features/landing/components/*   (B4 polish only)
```

**Not touched:** database, migrations, RLS, auth, AI workflows, pixel-art path implementation.

---

**Awaiting explicit implementation authorization.**
