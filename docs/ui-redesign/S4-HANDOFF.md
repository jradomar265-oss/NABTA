# NABTA — UI Handoff & Phase Status (S1–S5, T1)

> **S5 is CLOSED.** S1–S5 and Quest Progression are approved.
> **T1 (Teacher Workspace) is the next phase and has not started.**

**Scope:** the complete student track — S1 through S5, plus Quest Progression.
**Written:** 2026-11-10
**Authority:** every status below was granted by the project owner. This document
records decisions already taken; it does not itself approve anything.

---

## Phase status

| Phase | Scope | Status |
|---|---|---|
| **S1** | Student shell & navigation | **APPROVED / CLOSED** |
| **S2** | Student Home | **APPROVED / CLOSED** |
| **S3** | Quest & AI Study Buddy | **APPROVED / CLOSED** |
| **S4 — Increment A** | Desktop composition foundation | **APPROVED / CLOSED** |
| **S4 — Increment B** | Persistent companion access + focus rings | **APPROVED / CLOSED** (2026-11-10) |
| **S4 — Increment C.1** | Icon system foundation | **APPROVED / CLOSED** (2026-11-10) |
| **S4 — Increment C.2** | Semantic icons | **APPROVED / CLOSED** (2026-11-10) |
| **Quest Progression** | Bottom-up, single-lane learning path | **CLOSED — IMPLEMENTED AND LOGIC-VERIFIED** (2026-11-10) |
| **S5** | Final student UI verification | **APPROVED / CLOSED** (2026-11-10) |
| **T1** | Teacher workspace redesign | **APPROVED / CLOSED** (2026-11-11) |
| **T2 — Phase 1** | Teacher analytics dashboard | **APPROVED / CLOSED** (2026-11-11) |
| **T2 — Step 3** | Classroom detail redesign | **APPROVED / CLOSED** (2026-11-13) |
| **T2 — Step 3 · Increment A** | Page foundation: header, snapshot, token migration | **APPROVED / CLOSED** (2026-11-12) |
| **T2 — Step 3 · Increment B** | Assigned lessons + objectives & evidence | **APPROVED / CLOSED** (2026-11-12) |
| **T2 — Step 3 · Increment C** | AI interpretation + targeted practice | **APPROVED / CLOSED** (2026-11-12) |
| **T2 — Step 3 · Increment D** | Final accessibility & regression | **APPROVED / CLOSED** (2026-11-13) |
| F1 | Landing page, shared UI polish, final QA | **NOT STARTED** |
| S4 — B2 | Home two-zone layout | **NOT AUTHORISED** |
| S4 — B4 | Card artwork sizing | **NOT AUTHORISED** |
| W4 | Map blueprint | **NOT APPROVED** |

Approval belongs exclusively to the project owner.

---

## Increment A — what shipped

Responsive container ladder (`max-w-5xl` → `xl:max-w-7xl 2xl:max-w-[84rem]`; containers
768 / 1024 / 1184 / 1344 / 1344), lime card two-zone composition at `xl` with a
`30rem` text track (artwork 448 px at 1280), stem centred at `max-w-3xl`, quest grid
`minmax(0,680px)` + `justify-center` (lesson 344 / 600 / 680), and the Lime Theme
Alignment across six files.

---

## Increment B — approved and closed

### B1 — Persistent AI Companion Access

A single client component (`companion-jump.tsx`) observes the existing `#ask`
section and renders one 44 px `<a href="#ask">` pill while the companion is out of
view. No second companion, no conversation state, no route, no scroll listeners.

**Verification evidence:**

| Check | Result |
|---|---|
| Pill present at page top | ✅ |
| Hides once the companion is in view | ✅ **8–10 ms** |
| Reappears when it leaves the viewport | ✅ **6–115 ms** |
| Landing precision | `askTop: 24` (matches `scroll-mt-6`) |
| Hash after activation | `#ask` |
| Duplicate companion UI | none — exactly one `textarea[name=question]` |
| Widths verified | 390 / 768 / 1024 / 1440 / 1920 |
| Overlap with mobile tab bar | none |

### B3 — Student Focus Ring Alignment

`data-surface="student"` on the student shell root plus a scoped rule;
the global focus rule is untouched, so the teacher workspace keeps its styling.

| Context | Outline | Result |
|---|---|---|
| Student (rail, nav) | `rgb(34,122,85)` = `plant-600` | ✅ |
| Teacher (nav, buttons) | `rgb(44,139,153)` = turquoise | ✅ unchanged |

Verified with **real Tab key events**, not programmatic `.focus()`.

### Corrected finding — the "mobile observer anomaly"

Earlier reports described an unresolved mobile bug where the pill stayed visible,
then never returned. **That was wrong, and it was a measurement artifact.**

Proven by instrumenting `IntersectionObserver` before app load:

```
observe: 1   disconnect: 0   callbacks: [[false], [true], [false]]
```

The observer was attached to the correct element, never disconnected, and emitted
the full cycle. The apparent failures came from **fixed-duration waits sampling
before React committed**, on a ~7,700 px page whose layout settle lags a synthetic
jump. Measuring by *waiting for the condition* showed the real latency: 8–115 ms.

**Process lesson for future phases:** verify UI state by waiting for the condition,
never by sleeping a fixed interval on a long page.

Two small hardening changes were made inside B1 during the investigation (optimistic
hide on click; last-entry selection for batched records). Neither fixed a broken
observer — they reduce latency and remove a stale-entry edge case.

---

## Increment C.1 — approved and closed

| Property | Result |
|---|---|
| Size scale | **16 / 20 / 24 / 28** — 11 ad-hoc sizes collapsed to 4 |
| Stroke weight | **1.8 uniform**; the `check` 2.4 exception removed |
| Filled vs stroked | explicit `FILLED` set (play, star, more); never mixed within a glyph |
| TypeScript enforcement | `IconSize = 16 \| 20 \| 24 \| 28`; `tsc` rejects any off-scale value (it flagged all 23 before the fix) |
| Applied sizes | 23 call sites remapped across 4 files |
| Viewport inspection | **390 / 768 / 1024 / 1280 / 1440** — all five inspected |
| Checks | `tsc` ✅ · `lint` ✅ · `build` ✅ · `check:world` ✅ · `check:ai` ✅ 6/6 |

Rendered DOM after the change: widths `{16: 8, 20: 18, 24: 1, 28: 1}`, strokes `{1.8: 23, filled: 5}`.

**Process note:** the first 1024 capture showed a Next.js `ChunkLoadError`. Cause was running
`npm run build` against the same `.next` directory the dev server was serving. Not a code fault —
recaptured cleanly after the dev server recovered. Do not run a production build against a live
dev directory.

---

## Increment C.2 — approved and closed

Semantic layer built on C.1: four new glyphs and the removal of the `star` overload.

| Context | Meaning | Before | After |
|---|---|---|---|
| Companion orb core | AI identity | star | **spark** (filled 4-point) |
| Nav "Ask" item | ask | star | **ask** (speech bubble) |
| "Ask NABTA" button | ask | star | **ask** |
| Companion jump pill | ask | star | **ask** |
| XP meter (rail + top bar) | xp | literal star glyph | **bolt** |
| Focus-card XP | xp | star | **bolt** |
| Upcoming quest node | next step | star | **arrow-right** (RTL-mirrored) |
| Achievements | achievement | trophy | trophy — unchanged |

### Changed files — 7 (corrected)

An earlier report said six. The correct count is seven:

1. `src/components/ui/icon.tsx` — four new glyphs
2. `src/components/shells/student-shell.tsx` — nav Ask icon
3. `src/app/student/quest/[assignmentId]/page.tsx` — orb core
4. `src/app/student/page.tsx` — Ask button
5. `src/features/learning-path/components/companion-jump.tsx` — jump pill
6. `src/features/learning-path/components/lesson-stem.tsx` — upcoming node + focus XP
7. `src/components/ui/index.tsx` — XP meter glyph

### Star usage — precise statement

**No `star` render sites remain in the audited UI contexts** (companion orb, Ask nav item, Ask button, companion pill, XP meter, focus-card XP, upcoming node).

**One intentional exception:** the avatar picker's "Sun" option in `student/page.tsx` still uses `star`. It is a decorative profile-avatar choice, not one of the audited semantic collisions, and it was outside C.2 scope. Changing it would need its own decision.

The `star` glyph also remains in `IconName`, reserved for achievement meaning.

### Limitations carried forward

1. **`arrow-right` is not visually verified.** The account has only a current and a completed node — no upcoming node renders, so the glyph is code-complete but unrendered.
2. **Assessment / XP E2E remains BLOCKED — NOT EXECUTED.** Classroom isolation gate failed; needs the Data Integrity Audit.
3. Avatar picker "Sun" keeps `star` (above).

### Checks

`tsc` ✅ · `lint` ✅ · `build` ✅ · `check:world` ✅ · `check:ai` ✅ 6/6

---

## Blocked / not authorised

| Item | Status |
|---|---|
| **Assessment & XP end-to-end** | **BLOCKED — NOT EXECUTED.** The classroom isolation gate failed: the sole member of the Fractions classroom could not be confirmed as the test account, and its analytics do not match that account's visible activity. Requires a separate **Data Integrity Audit**. |
| Question-container styling | Implemented, **never visually verified** — no unsubmitted assessment exists. |
| B2 — Home two-zone | **Not authorised.** Highest-risk item (`#profile` is both an anchor and a scroll-spy target). |
| B4 — Card artwork sizing | **Not authorised.** Cosmetic. |
| W4 Map Blueprint | **Proposal only, not approved.** Blocks W5/W6. |
| Full UI/UX transformation | Deferred to a future dedicated phase. |

---

## Checks (last full run)

`npx tsc --noEmit` ✅ · `npm run lint` ✅ · `npm run build` ✅ ·
`check:world` ✅ PASSED · `check:ai` ✅ 6/6

No database writes at any point. Nothing committed or pushed.

---

## Quest Progression — CLOSED (implemented and logic-verified)

**Status: CLOSED — IMPLEMENTED AND LOGIC-VERIFIED** (2026-11-10)

### What shipped

| Property | Result |
|---|---|
| **Direction** | The path runs **bottom to top**: the first lesson sits at the bottom, later lessons rise above it. The assignment array is reversed before render, so DOM order and visual order agree and keyboard navigation follows the same order the eye reads. |
| **Progression** | **Strict single-lane, global across classrooms.** Exactly one actionable lesson exists at any time; the previous per-classroom rule allowed two. |
| **States** | `completed` · `available` (current, not started) · `studied` (current, in progress) · `waiting` (current, no published assessment) · `locked` (everything after the current lesson). |
| **Waiting rule** | A lesson without a published assessment does **not** count as complete and does not unlock the next one. The node renders a dashed medallion with *"Waiting for your teacher"*, and the hero no longer falsely announces that every lesson is complete. |
| **Guard** | The Quest route enforces access server-side via `decideLessonAccess()` and `redirect()`. Locked lessons are unreachable by URL, not merely hidden. Completed lessons stay reviewable. |
| **Pure logic** | `src/lib/world/progression.ts` — no React, no Supabase, no Next.js. Imported by the loader, the route guard and the test script. |
| **Tests** | `scripts/world/check_progression.mjs`, run with `npm run check:progression`. Dependency-free. **17 assertions, 17 passing.** |
| **Bands** | Classroom bands carry a **"Continued"** chip when the same classroom reappears after another. Decided by **learning order**, so the band that continues the classroom later in the journey is the one marked — not the band at the bottom where the path starts. |

### Verification results

| Check | Result |
|---|---|
| `npx tsc --noEmit` | ✅ |
| `npm run lint` | ✅ |
| `npm run build` | ✅ |
| `check:world` | ✅ PASSED |
| `check:ai` | ✅ 6/6 |
| `check:progression` | ✅ **17 PASS / 0 FAIL** |
| Responsive (390 / 768 / 1024 / 1280 / 1440) | ✅ no overflow; bands legible at 390 |

### Deferred verification items — NOT failures

These are outstanding tests, not implementation defects. They must stay visible until executed.

1. **Deferred: live redirect integration test.**
   The Next.js `redirect()` for a locked lesson has **not been exercised**. The test account has no lesson after its current lesson, so the branch is unreachable with the current data. The **pure decision logic is verified by 17 passing assertions**, but **this does not constitute an end-to-end test of Next.js `redirect()`**. The guard must not be described as fully integration-tested.
   *To close it:* assign a lesson after the current one (a database write), or add an authenticated case to `scripts/smoke/run.mjs` (a code change). Either needs separate approval.

2. **Deferred: live waiting-state re-probe.**
   The waiting lesson's *assessment-blocked* behaviour was **not freshly re-probed** during the latest verification run. The state itself is covered by pure assertions (P-08…P-10) and was observed on-screen earlier in the session, but the live block was not re-confirmed this round.

---

## S5 — Final Student UI Verification · APPROVED AND CLOSED

**Status: IMPLEMENTED, VERIFIED TO THE REPORTED EXTENT, APPROVED AND CLOSED** (2026-11-10)

### What shipped

| Step | Change |
|---|---|
| **S5.1** | **Waiting hero** — when the current lesson has no published assessment, the Home hero reads "Waiting for your teacher" and the CTA becomes an inert `aria-disabled` element. **No link is rendered**, so an unavailable lesson cannot be started from the hero. |
| **S5.2** | **Waiting label spacing** — the waiting node reserves 64 px and no longer collides with the following classroom band. The root cause was `last:pb-0` zeroing any padding on a section's final node. |
| **S5.3** | **44 px targets** — rail logo (44 px hit area, 36 px icon preserved), rail nav items, sign-out (rail + menu), mobile logo, completed-lesson links. Sub-44 px targets went **6 → 0** on desktop and **4 → 0** at 390 px. |
| **S5.4** | **State audit** — loading, error and empty states inspected in source. |
| **S5.5** | **Verification** — six checks, five widths, keyboard audit. |

### Verification results

| Check | Result |
|---|---|
| `npx tsc --noEmit` | ✅ |
| `npm run lint` | ✅ |
| `npm run build` | ✅ |
| `check:world` | ✅ PASSED |
| `check:ai` | ✅ 6/6 |
| `check:progression` | ✅ 17/17 |
| Responsive | **390 / 768 / 1024 / 1280 / 1440** inspected — no horizontal overflow |
| Keyboard focus | ✅ real Tab — `solid 2px plant-600`, `:focus-visible` true on every stop |
| Regressions | none found against the S4 baseline |

### Deferred verification coverage — NOT known defects

These are coverage gaps, not failures. They must not be described as passed.

1. **Live locked-lesson Next.js redirect — deferred.**
   The pure progression logic passed **17/17 assertions**, but the actual `redirect()` branch **could not be exercised**: the test account's current lesson is the last in assignment order, so no locked lesson exists. Closing it needs either an extra assignment (a database write) or an authenticated case in `scripts/smoke/run.mjs` (a code change).
2. **Waiting-state assessment — client UI live-verified; server restriction contract-verified only.**
   Live: the waiting lesson renders the "not published" message with **0 radios, 0 fieldsets and no submit button**. Server: `submit_challenge rejects every status other than published` (`S-14`) is a **static contract assertion, not an execution test**. No submission was made.
3. **Loading state — live-observed through the DOM.** `[aria-busy="true"]` was present immediately after navigation and absent once the page settled. Not screenshotted.
4. **Error and empty states — implementation-verified only.** `error.tsx` (`role="alert"`, reset button) and `EmptyStem` are correctly built but were **never triggered live**; forcing them would require induced failure or artificial data.

### Carried forward, still paused

- **Assessment grading + XP end-to-end** — paused pending the owner's decision.
- **Onboarding (multi-step student flow)** — deferred; Phase 0 investigation exists as reference only. Reconsidered only after the full UI roadmap (T1 → T2 → F1) completes.

---

## T1 — Teacher Workspace Redesign · APPROVED AND CLOSED

**Status: APPROVED / CLOSED** (2026-11-11). Owner-reviewed across a read-only audit and a mini polish pass.

### What changed

| Step | Change |
|---|---|
| **1 — Shell** | [workspace-shell.tsx](src/components/workspace-shell.tsx) rebuilt on NABTA tokens (the previous version used **174 hardcoded hex values**), persistent desktop rail + mobile floating bar, real leaf logo, `data-surface="teacher"`, scroll-measured active state. |
| **2 — Studio** | [teacher/page.tsx](src/app/teacher/page.tsx) reordered: greeting → **real stat strip** → needs-attention → **Classes first** → Lesson library → collapsible Create panel at the bottom. Creation forms no longer occupy the first viewport. |
| **3 — States** | New `teacher/loading.tsx` (skeleton matching the new layout) and `teacher/error.tsx` (`role="alert"`, retry). |
| **4 — Focus** | One additive rule in [globals.css](src/app/globals.css): `[data-surface="teacher"] … :focus-visible { outline-color: var(--color-plant-600) }`. The student rule is untouched. |

### Navigation (no new routes)

| Item | Destination | Type |
|---|---|---|
| Studio | `/teacher` | route |
| Classes | `/teacher#classes` | in-page section |
| Library | `/teacher#library` | in-page section |

### Statistics — reconciled against live data

| Metric | Value | Source (already loaded by the page) |
|---|---|---|
| Classes | **3** | `classrooms` rows for the teacher |
| Students joined | **3** | Σ `classroom_memberships(count)` — **student places, not unique students** (2 unique students) |
| Lessons awaiting review | **1** | lessons with **zero approved objectives** |
| Challenges awaiting action | **0** | assessments with status `draft` or `approved` |

No new queries, no schema change. Labels state the actual meaning.

### Verification

| Check | Result |
|---|---|
| `tsc` / `lint` / `build` | ✅ |
| `check:world` / `check:ai` / `check:progression` | ✅ PASSED / 6 of 6 / 17 of 17 |
| Six widths 390–1920 | ✅ no horizontal overflow |
| Visible interactive targets | **0 below 44 px** at all six widths (16 visible controls on the page) |
| Keyboard focus | ✅ `plant-600` on every stop |
| Anonymous `/teacher` | ✅ → `/login` |
| Student `/teacher` | ✅ → `/student` |
| Anchors | ✅ `#classes` and `#library` both resolve |
| **Student regression** | ✅ 1440 capture **byte-identical** to the S5 baseline; no student file touched (newest student file 21:05:45, T1 edits 23:42–23:47) |

### Owner review — read-only audit (2026-11-11)

An independent audit re-checked the implementation against the approved scope and found two confirmed non-critical issues, both fixed in the Mini Polish pass below.

| Area | Result |
|---|---|
| Scope conformance (all six approved files) | **PASS** |
| Layout & composition (KPIs → needs-attention → Classes → Library → collapsed Create) | **PASS** |
| Navigation links | **PASS** after the active-state fix |
| Responsive 390–1920 | **PASS** — no horizontal overflow |
| Accessibility | **PASS** — real Tab order, `plant-600` focus |
| Content accuracy | **PASS** — 3 classes, join codes and member counts reconciled against the database |
| Anonymous / student restrictions | **PASS** — `/login` and `/student` respectively |
| Loading / error states | **NOT VERIFIED** — implemented, never triggered |

### Mini Polish — owner-reviewed and accepted (2026-11-11)

Two narrowly scoped fixes after the audit; no layout, no new routes, no dependency changes.

1. **Classes navigation active state** — Classes and Library are side-by-side columns sharing the same top offset, so the previous scroll loop always resolved to Library (the last id in the list). `workspace-shell.tsx` now collects every section past the probe line and prefers the one named in the URL hash, falling back to document order, with `hashchange` added as a listener.
   Verified independently: clicking **Classes** highlights **Classes**, clicking **Library** highlights **Library**; **Studio** and **Analytics** states unchanged.
2. **Create panel tokenisation** — **18 hardcoded hex fragments** in `src/app/teacher/page.tsx` replaced with approved tokens (`border-line`, `border-line-strong`, `text-ink-muted`, `bg-plant-600`, `hover:bg-plant-700`). **Zero hex remain** in either audited file (`workspace-shell.tsx`, `teacher/page.tsx`); submit buttons now render `rgb(34,122,85)`, matching the rest of the workspace.

**Verification after polish:** responsive passed at **390 / 768 / 1024 / 1440 / 1920** (zero overflow, zero sub-44 px targets with the Create panel open); `tsc` ✅ · `lint` ✅ · `build` ✅ · `check:world` ✅ · `check:ai` **6/6** ✅ · `check:progression` **17/17** ✅.

### Limitations

1. **Expanded lesson panels still contain 40 px controls** (`min-h-10`) inside `src/features/teacher-studio/components/` — **outside T1's authorised file list**. The page-level and shell targets are all ≥44 px; these appear only when a teacher opens the Learning objectives / Challenges disclosures. Fixing them needs authorisation for those two files.
2. **`/teacher/classrooms/[classroomId]` is unchanged** (T2), so it still carries 117 hex colours and will look inconsistent with the new shell until T2.
3. The 390 px student capture differs from the `v3-home-390.png` baseline only in **y 900–1500** — that baseline predates the S5.2 waiting-node spacing fix; it is **not** a T1 regression.
4. **Loading and error states exist but were not triggered or visually verified** — `teacher/loading.tsx` and `teacher/error.tsx` are implemented and unexercised.
5. **`check:analytics` was not rerun during Mini Polish** because no T2 files were modified.

---

## T2 — Teacher Analytics (Phase 1) · APPROVED AND CLOSED

**Status: APPROVED AND CLOSED** (2026-11-11). T2 Classroom Detail Redesign (Step 3) remains **NOT STARTED**.

### New route

`/teacher/analytics?classroom=<id|all>&range=7|30|all` — filters travel in the URL, rendered by a plain GET form (no client JS).

### Delivered

| Step | Item |
|---|---|
| 1 | Pure `src/lib/teacher/analytics.ts` + `scripts/teacher/check_analytics.mjs` (**28 assertions**) |
| 2 | Server page: teacher-scoped queries, filter validation, all aggregation via the pure lib |
| 3 | KPI row: Challenge completion · Students · Objectives with usable evidence · Needs support |
| 4 | Learning activity chart (hand-built SVG, grouped bars, accessible table fallback) |
| 5 | Learning performance (left-joined objectives, explicit insufficient states) |
| 6 | Student insights (triage classification, sample counts) |
| 7 | Intervention effectiveness (baseline → practice → follow-up via `compareEvidence`) |
| 8 | URL filters |
| 9 | Analytics nav item (rail + mobile bar) |
| 10 | `analytics/loading.tsx` + `analytics/error.tsx` |

### Verified against live data

| Scope | Challenge completion |
|---|---|
| All classrooms | **100% (3 of 3)** |
| Science | **100% (2 of 2)** |
| Fractions | **100% (1 of 1)** |

Students **2** (3 enrolment places). Objectives **1 of 8** with usable evidence. Needs support **1**.
Intervention: challenge **50% (n=6)**, practice **100% (n=2)**, follow-up **100% (n=2)** → **"Not comparable yet — only 2 answers on the follow-up; 3 are needed."** No improvement claim.

### Checks

`tsc` ✅ · `lint` ✅ · `build` ✅ · `check:world` ✅ · `check:ai` 6/6 ✅ · `check:progression` 17/17 ✅ · `check:analytics` **28/28** ✅

### Authorization

Anonymous → `/login` ✅ · Student → `/student` ✅ · Teacher → dashboard ✅

### Responsive

390 / 768 / 1024 / 1280 / 1440 / 1920 — **no horizontal overflow** after fixing an `sr-only` table that pushed 35 px at 390. Student 1440 capture **byte-identical** to the S5 baseline.

### Read-only evidence audit — PASSED (2026-11-11)

An independent audit recomputed every figure from the database rather than from the UI.

| Section | Result |
|---|---|
| Objective evidence states (8 in scope) | **PASS** — every objective matches `n` exactly; the single zero-answer objective renders **"No evidence yet"**, not "Insufficient" |
| Challenge completion | **PASS** — recomputed independently: All **3/3**, Science **2/2**, Fractions **1/1** |
| Filters (6 combinations) | **PASS** — date filters affect event metrics only; at 7 days all objectives correctly read "No evidence yet" and the usable count is 0/8 |
| Student triage | **PASS** — 4 answers/50% → Needs support; 13 answers/92.3% → No support flag; disclaimer present |
| Intervention comparison | **PASS** — baseline selected by `kind = 'challenge'`, practice display-only, evidence restricted to the target objective and classroom members, follow-up n=2 renders **"Not comparable yet"** |
| Access & isolation | **PASS** — anonymous → `/login`, student → `/student`, zero `answer_keys` access |
| Visual & accessibility | **PASS with caveats** — no overflow at any width, nav active state correct, `plant-600` focus visible |

Two discrepancies were raised and fixed before closure: the all-time completion label and the objective-evidence disclosure (below).

### Post-review disclosure fix (2026-11-11)

Two narrowly scoped UI changes made after the read-only audit and verified before closure, with no logic changes:

1. **All-time completion label** — when the range is 7 or 30 days the KPI title reads **"All-time challenge completion"**; with `range=all` it stays "Challenge completion". Numerator, denominator and filter semantics are unchanged.
2. **Objective evidence disclosure** — the Learning performance panel now states: *"Accuracy combines every recorded challenge, practice and follow-up answer for the objective."* Aggregation, thresholds and classification are unchanged.

Verified live: `range=7` → All-time, `range=30` → All-time, `range=all` → Challenge completion; overflow 0 at 390 and 1440. All checks green (`check:analytics` 28/28).

### Limitations

1. **44 px targets were not rigorously machine-verified.** Element-count probes on this route were inconsistent (some runs counted only the nav), so a machine-verified "zero sub-44 px" is not claimed. Every analytics control is explicitly `min-h-11`, and the one 14 px control found ("Back to studio") was fixed.
2. **Loading and error states were implemented but never triggered** during verification. Both files exist (`analytics/loading.tsx`, `analytics/error.tsx`) and are unexercised.
3. **JavaScript-side aggregation may need reconsideration at larger scale** — answers are aggregated in memory; real scale needs SQL, which is out of scope.
4. **Live evidence remains limited** — 5 submissions and 1 intervention today; the dashboard is honest but thin, and will read as sparse until usage grows.
5. Intervention evidence is **not date-filtered** (it is a historical record); only classroom scope applies to the intervention panel.

---

## T2 — Step 3 · Classroom Detail Redesign · APPROVED AND CLOSED

**Status: APPROVED / CLOSED** (2026-11-13). Increments A, B, C and D are all approved and closed.

**Design split:** the classroom page owns classroom operations (what is happening here, what needs attention, what to do next); `/teacher/analytics` owns learning insights and per-student detail. The classroom page must not recreate the analytics dashboard.

### Increment A — approved and closed (2026-11-12)

| Item | Result |
|---|---|
| New components | `classroom-header.tsx`, `classroom-snapshot.tsx`, `copy-join-code.tsx` |
| Page | header + snapshot; container `max-w-5xl` → `max-w-7xl`; **114 colour fragments tokenised, 0 hex remaining** |
| Snapshot | 2 students · 1 assigned lesson · challenge completion **100% (2 of 2)** · objectives needing evidence **1 / 2** — reconciled against the database |
| Completion definition | reuses `challengeOpportunities` + `challengeCompletion` from `src/lib/teacher/analytics.ts`; practice and follow-up excluded |
| Copy join code | verified with a **trusted** dispatched click → label flips to "Copied" and the live region announces it (a scripted click is not a user activation) |
| Authorization | anonymous → `/login`; student → `/student`; unowned or non-existent classroom → **not found** |
| Responsive | no horizontal overflow at 390 / 768 / 1024 / 1440 / 1920 |

### Increment B — approved and closed (2026-11-12)

| Item | Result |
|---|---|
| New components | `assigned-lessons.tsx`, `objective-evidence.tsx` |
| Removed | the duplicated "Measured performance" table, its evidence-limits block and per-student list (61 lines) |
| Lesson card | *Food chains and energy transfer* — **2 of 2 objectives approved**, **Challenge published**, action "View in studio"; the cards reuse the existing `analyzeLesson` / `generateChallenges` actions unchanged |
| Objectives & evidence | **70% (n=10)** for the usable objective; **"Insufficient evidence — 2 of 3 answers needed"** for the other, with no misleading percentage |
| Checks | `tsc` PASS · `lint` PASS · `build` PASS · `check:world` PASS · `check:ai` 6/6 · `check:progression` 17/17 · `check:analytics` 28/28 |
| Responsive | no horizontal overflow at 390 / 768 / 1024 / 1440 / 1920 |

### Increment C — approved and closed (2026-11-12)

| Item | Result |
|---|---|
| Files | `page.tsx` only — no new components were needed |
| "Run the agent" → **Generate learning analysis** | reduced to the single analysis action; the duplicated Draft objectives / Draft challenges steps were removed because those actions now live only in the lesson cards |
| Interpretation | inline generate button removed (one location per action); intro states observations are hypotheses, not measurements; **mock-mode disclosure retained**; timestamp now human-friendly (**"3 Nov 2026, 08:46 PM"**); provider identifier demoted to quiet muted metadata; evidence lines, confidence labels and "What this analysis cannot tell you" preserved |
| "Before and after" | section removed; replaced by a pointer to **Open Teacher Analytics** → `/teacher/analytics?classroom=<id>`; comparison logic, compatibility rules and thresholds were not modified — the page simply no longer computes them |
| Targeted practice | clearer purpose copy, 44 px actions, intervention cards keep title, status chip, rationale and the state-specific approve/assign actions; empty-state copy updated to the new action name |
| Sections now | Assigned lessons → Objectives & evidence → Generate learning analysis → Interpretation → Targeted practice |

**Accessibility targets — all four resolved:**

| # | Control | Before | After |
|---|---|---|---|
| 1 | Re-run analysis | 40 px | **44 px** |
| 2 | Draft objectives | 32 px | **removed** (superseded by the 44 px lesson-card action) |
| 3 | Draft challenges | 32 px | **removed** (superseded by the 44 px lesson-card action) |
| 4 | Create practice for an objective | 36 px | **44 px** |

A new small target introduced by this increment — the "Open Teacher Analytics" link — was also found and raised from 14 px to **44 px**.

**Verification:** `tsc` PASS · `lint` PASS · `build` PASS · `check:world` PASS · `check:ai` 6/6 · `check:progression` 17/17 · `check:analytics` 28/28. Zero horizontal overflow and **zero sub-44 px targets** at 390 / 768 / 1024 / 1440 / 1920 (13 interactive controls measured at every width). Zero hardcoded hex remains in the page.

### Retained limitations — Increment C

These gaps are recorded deliberately. **The generation workflows were not executed and must not be described as end-to-end tested.**

1. **Analysis generation was not executed.** Only the form wiring and the server-action arguments (`generateLearningAnalysis` + `classroomId`) were verified; no run was triggered.
2. **Objective and challenge generation were not executed.** Their forms remain on the lesson cards, unchanged, but no generation was performed in this increment.
3. **In-page keyboard traversal was not exhaustively verified.** Focus styling was confirmed (`plant-600`), but the full tab order through the AI and practice controls was not stepped through.
4. **A classroom-specific `loading.tsx` remains absent.** The route inherits `teacher/loading.tsx`; this is deliberately deferred for a later decision.

### Increment D — approved and closed (2026-11-13)

**Phase 0 audit findings (read-only first):**

1. The inherited `teacher/loading.tsx` is shaped like the **Studio** (two-column classes/library grid). The classroom page is a stack of full-width sections, so the inherited skeleton did not represent it.
2. Keyboard traversal was already sound: 13 focusable controls, all with `plant-600` focus rings, logical order from shell nav → back link → copy → open analytics → lesson action → analysis → practice → analytics link.
3. One concrete visual inconsistency: the **Targeted practice** card used `bg-white` while every other section uses `bg-surface`.
4. No duplicate actions had returned; A/B/C sections were intact.
5. The inherited `teacher/error.tsx` boundary is appropriate for this route — no classroom-specific error boundary is needed.

**Changes:**

| Change | Justification |
|---|---|
| **New** `src/app/teacher/classrooms/[classroomId]/loading.tsx` | Route-specific skeleton mirroring the classroom layout: header, four snapshot cards, assigned lessons, objectives & evidence, generate analysis, interpretation, targeted practice. Uses existing tokens and the shared `Skeleton`; `aria-busy` + `aria-live` + `sr-only` announcement. Reduced-motion is already handled globally (`@media (prefers-reduced-motion: reduce)`). The shared teacher skeleton was **not** altered. |
| `page.tsx`: Targeted practice `bg-white` → `bg-surface` | Card treatment consistency with every other section |

**Verification:**

- **Loading state observed live** under network throttling — the classroom skeleton rendered and was captured before the page settled.
- **Error state:** inherited `teacher/error.tsx` retained; not triggered (no safe way to force an error without modifying code).
- **Keyboard:** 13 controls, tab order logical, every stop shows a `plant-600` focus ring, all 44 px.
- **Responsive:** zero horizontal overflow and **zero sub-44 px targets** at 390 / 768 / 1024 / 1440 / 1920 (13 controls measured at each width).
- **Checks:** `tsc` PASS · `lint` PASS · `build` PASS · `check:world` PASS · `check:ai` 6/6 · `check:progression` 17/17 · `check:analytics` 28/28.
- **Data safety:** no generation workflow was executed; no database writes; no assessment, submission, XP or intervention records touched.

### Retained limitations — T2 Step 3 (recorded at closure)

These gaps are recorded deliberately. **None of the items below should be described as end-to-end tested or fully verified.**

1. **Learning analysis generation was not executed end-to-end.** Only the form wiring and the server-action arguments (`generateLearningAnalysis` + `classroomId`) were inspected; no analysis run was triggered.
2. **Objective and challenge generation were not executed end-to-end.** Their forms remain on the lesson cards with the existing server actions, but no generation was performed in any increment.
3. **The error state was inspected in code but never triggered.** `teacher/error.tsx` implements `role="alert"` and a retry action; forcing an error would require a code change, so it remains unobserved.
4. **The shared teacher error boundary was retained intentionally.** No classroom-specific error boundary was added, because the inherited boundary already covers this route appropriately.

Additional context carried from Increment C: in-page keyboard traversal, the copy action and all four accessibility targets **were** verified; the loading skeleton **was** observed live under throttling.

### Scope confirmation

Only the classroom-detail route, `src/features/teacher-classroom/components/` and the route-specific `loading.tsx` were touched across Increments A, B, C and D. No Analytics, Workspace Shell, student UI, database, migrations, RLS, authentication, server actions or dependencies changed.
