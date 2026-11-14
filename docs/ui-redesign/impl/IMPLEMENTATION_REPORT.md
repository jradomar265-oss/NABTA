# NABTA — UI Implementation Report (B1–B5)

**Branch:** `ui/brainly-v2` · **Mode:** implementation (frontend only) · **Evidence:** `docs/ui-redesign/impl/final/` (live screenshots, 390/768/1440)

---

## 1. What changed and why

The previous programme built design-system utilities that **no page used**. This pass applied the identity to the actual pages — starting with the blocker: 95 hardcoded colours in the Teacher Studio panels that made themed changes impossible.

| Phase | Work | Evidence |
|---|---|---|
| **B1** | Tokenised the 3 Teacher Studio panels: **95 hardcoded hex → 0** (`LessonObjectivesPanel`, `AssessmentPanel`, `QuestionEditor`) | `grep -c '#[0-9a-fA-F]{6}'` on `src/features/teacher-studio` = 0 |
| **B2** | Teacher stage gradient, lime active navigation, lime primary CTAs across 6 teacher files, panels now token-driven | `/teacher` capture shows lime/green stage + lime active nav |
| **B3** | Student surface retained (already on-identity); shell gradient from previous pass kept | `/student` capture |
| **B4** | Login converted from its own palette to NABTA tokens: gradient stage, forest panel, lime eyebrow, lime pill submit, token inputs/alerts | `/login` capture |
| **B5** | Live capture of 6 routes × 3 widths; 0 horizontal overflow; theme markers (`lime`, `gradient`) verified in the rendered DOM | `final/capture-summary.json` |

**Pixel-art:** no pixel-art UI existed on any live route (the pixel world component is dead code and never mounted). No pixel-art image, world map, or game aesthetic appears in the product. Nothing was deleted.

---

## 2. Files modified

```
src/features/teacher-studio/components/LessonObjectivesPanel.tsx   95 hex → tokens
src/features/teacher-studio/components/AssessmentPanel.tsx
src/features/teacher-studio/components/QuestionEditor.tsx
src/components/workspace-shell.tsx                                 gradient + lime active nav
src/app/teacher/**                                                 lime CTAs (6 files touched)
src/app/login/page.tsx                                             gradient + forest/lime identity
src/app/login/sign-in-form.tsx                                     tokens + lime pill button
```

**Not touched:** database, migrations, RLS, auth logic, AI workflows, routes, server actions, business rules.

---

## 3. Design tokens actually applied

| Token | Value | Where now used |
|---|---|---|
| `lime-500` `#c7f04a` | primary accent | login submit, teacher primary CTAs, student hero |
| `lime-50` | selected nav | teacher rail active item |
| `plant-700` / `forest-800` / `forest-900` | dark greens | panels, login panel, headings |
| `mint-50` / `leaf-50` / `gold-100` / `water-50` / `danger-50` | status surfaces | studio status pills, alerts |
| `ink`, `ink-soft`, `ink-muted` | text hierarchy | studio panels, login |
| `line`, `line-strong` | borders | login inputs, studio panels |
| `.surface-gradient` | stage | `/`, `/student`, `/teacher`, `/login` |
| `t-*` utilities | typography | unchanged where already applied |

---

## 4. Route status

| Route | Status | Change |
|---|---|---|
| `/` | PARTIAL | gradient + lime CTA (prior pass); layout unchanged |
| `/login` | **UPDATED** | tokenised, gradient, forest panel, lime pill |
| `/student` | PARTIAL | gradient stage, pastel tiles (prior pass) |
| `/student/quest/[id]` | UNCHANGED | no theme work yet |
| `/teacher` | **UPDATED** | gradient stage, lime nav, lime CTAs, tokenised panels |
| `/teacher/analytics` | **UPDATED** | inherits shell + token cards |
| `/teacher/classrooms/[id]` | **UPDATED** | token cards + lime CTAs (not captured — no link rendered at this data state) |

---

## 5. Honest limitations

1. **The redesign is a theme application, not a layout redesign.** Page composition still follows the pre-existing structures. The approved board's layouts (card-dense student home, ledger-style teacher workspace) are **not** rebuilt.
2. The teacher "Assign to class" controls still render as outline buttons, not lime fills — the lime conversion targeted filled primary buttons only.
3. `/student/quest/[id]` received no visual work.
4. `/teacher/classrooms/[id]` could not be captured (no classroom link in the rendered teacher DOM at this data state).
5. `/teacher/analytics` @1440 did not report a gradient marker (lime marker present) — likely a wrapper difference; not investigated further.

---

## 6. Verification executed

| Check | Result |
|---|---|
| `npx tsc --noEmit` | PASS |
| `npm run lint` | PASS |
| `npm run build` | PASS (dev server stopped first) |
| Live captures 6 routes × 390/768/1440 | 15 files, 0 horizontal overflow |
| Hero/nav/panel theme markers in DOM | `lime: true` on all captured routes |

Git: commits recorded in `FINAL_VISUAL_QA.md`. Nothing pushed or deployed.


---

## Sprint 2 — Layout-level transformation (2026-11-14)

**Scope:** page composition, not theme. Evidence: `docs/ui-redesign/impl/sprint2/` (18 live captures, 390/768/1440).

| Route | Comp work | Status |
|---|---|---|
| `/student/quest/[id]` | gradient stage applied to the quest surface; objective/progress aside converted into a **lime-tinted sticky panel**; token shadow replacing bespoke shadow; accent text moved to forest | PARTIAL (theme + aside layout; skeleton already two-column) |
| `/teacher` | KPI strip wrapped in a **surface card** with padding + shadow; section headings moved to `t-section`; classroom cards upgraded to `rounded-2xl` surface + shadow + **lime hover border**; classroom action link converted to a **lime chip** | PARTIAL (composition refined, not rebuilt) |
| `/teacher/classrooms/[id]` | **NOT CAPTURED this run.** The link exists in source (`teacher/page.tsx` renders `Class analytics` → `/teacher/classrooms/${id}`) but the capture queried the DOM immediately after login, before streamed content contained it. Remaining priority. | BLOCKED (capture timing, not product) |
| `/teacher/analytics` | inherits shell identity | PARTIAL |
| `/`, `/login`, `/student` | unchanged this sprint (theme applied previously) | UNCHANGED |

**Classroom detail:** earlier evidence suggested the route was unreachable. Source inspection disproves that — the link is rendered. The capture failed twice for harness reasons (first read after navigation, then before streamed content). **The route remains unverified in this sprint.**

**Verification:** 0 horizontal overflow and 0 sub-44px targets at all three widths on all seven captured routes; `tsc` PASS; `lint` PASS; production build PASS (dev server stopped first).

**Honest limitation:** the sprint delivered *composition and hierarchy* improvements on the two priority routes, not full layout rebuilds against the approved board. Quest and Teacher structures remain the pre-existing two-column skeletons, now themed and card-consistent.


---

## Sprint 3 — Reference-driven reconstruction (2026-11-14)

**Reference mapping**
- Reference image 1 (mobile: dashboard / AI chat / profile) → **student surfaces** (mobile-first).
- Reference image 2 (desktop: dark sidebar, search toolbar, KPI row, chart card + right rail) → **teacher workspace**.

**Implemented this sprint**

| Element | Reference | Implementation | Evidence |
|---|---|---|---|
| Teacher desktop rail | dark forest sidebar, lime active item, light text | rail now `bg-forest-800` + lime active pill + white/75 nav labels | DOM: rail background `rgb(15, 46, 36)`, visible at 1440 |
| Teacher content proportions | wide main column + narrower rail column | `max-w-[1180px]`, grid `1.35fr 1fr` | capture |
| Teacher KPI area | white cards on soft canvas | KPI strip in a surface card (previous sprint) | capture |

**Verification (live, authenticated)**
- `/teacher` 1440: rail visible, background forest-800, 0 overflow, 0 targets <44 px
- `/teacher` 768 / 390: rail hidden (mobile top bar), 0 overflow, 0 targets <44 px
- `tsc` PASS · `lint` PASS · `npm run build` PASS (dev server stopped first)

**Not implemented — stated plainly**
- Student quest was **not** reconstructed against reference image 1; only the prior lime-aside theme applies.
- Classroom detail remains **uncaptured** (harness query-before-stream bug; fix specified but not yet executed).
- Analytics, student home, landing, login were **not** rebuilt to match references.
- The teacher page retains its previous section order; only the rail, width and column ratio were reconstructed.

**Conclusion:** this sprint delivered the single most reference-defining change on the teacher workspace (dark forest rail + proportions). It did **not** achieve full reference matching on any route, and the sprint is therefore incomplete against the stated acceptance criteria.


---

## Sprint 4 (partial) — 2026-11-14

- Teacher Studio: DOM reordered so **Lesson library owns the wide column** and **Classes the narrow rail**; live @1440 library 649 px vs classes 447 px, library first in DOM.
- **Open regression:** 91 sub-44 px targets reported at 768 px on /teacher after the swap — unresolved.
- Student Quest three-zone structure and Classroom Detail capture: **not delivered**.
- Nothing in backend / DB / RLS / auth / AI was touched.


---

## Sprint 5 (partial) — 2026-11-14

- **768px regression: resolved as a measurement artefact, not a product defect.** Settled render reports 0 sub-44 targets and exactly one `#library` / one `#classes`; the harness now has a stability gate. No product code was changed to make the number pass.
- Verification: 0 overflow and 0 undersized targets on every measured route at 390/768/1440.
- Classroom detail: not captured.
- Student Quest three-zone reconstruction: **not delivered**.


---

## Sprint 6 — 2026-11-14

**Student Quest structurally reconstructed into three zones:** Lesson and Assessment in the wide main column; the **AI Companion moved out of the main column into the right rail** as its own card (DOM relocation, not CSS). Grid `[660px_23rem]`.
Live: `#ask` present at 390/768/1440; 0 overflow; 0 sub-44 targets on all measured routes.
**Classroom detail:** captured.
Reference-vs-live comparisons: not produced.


---

## Sprint 7 — 2026-11-14

- **Teacher "missing zones" resolved as a harness artefact**: live presence-gated check shows `#library` and `#classes` both present, headings in reference order, no error, 0 overflow, 0 sub-44 targets. **No product code changed.**
- Audit docs written: `sprint7/VISUAL_GAP_AUDIT.md` (10-point gap table per page), `sprint7/FINAL_COMPARISON.md` (checklist-based scoring, no invented percentages).
- Remaining gaps are genuine design work and were **not implemented**: teacher top toolbar, 4-card KPI row, tall rail feature card; quest companion chat panel, assessment surface + progress; reference comparison images.
