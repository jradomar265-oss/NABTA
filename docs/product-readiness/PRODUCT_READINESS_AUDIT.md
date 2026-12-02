# NABTA — Product Readiness Audit

**Date:** 2026-11-14 · **Branch:** `ui/brainly-v2` · **Audit commit:** `c508013`
**Mode:** read-only audit. No source, schema, RLS, auth or AI changes. No commits. No deploy.
**Evidence base:** `docs/product-readiness/_findings/agent-backend.md` (666 lines, 27 findings) and `_findings/agent-teacher.md` (925 lines, 39 findings), plus Lead-level verification runs recorded below.

> **Disclosure of audit gaps.** Four specialists were dispatched (student, teacher, backend, QA). **Backend and Teacher reported; the Student-experience and QA specialists did not deliver their reports within the audit window.** Student-journey findings below therefore rest on Lead-level authenticated verification and code reading, not a dedicated agent audit. QA-assigned items were executed directly by the Lead where possible and are marked as such. Two of eight audit dimensions are consequently **NOT VERIFIED** rather than passed.

---

## 1. Executive summary

NABTA is a real, coherent product with a genuinely working engineering spine: 20 tables, 41 RLS policies, all 26 server actions re-checking role server-side, answer keys structurally protected, and a build/type/lint/check suite that is green. There is **no P0 defect**: the failure that would be catastrophic — a student reading `answer_keys` — does not hold in this schema.

What blocks readiness is not the skeleton, it is **the claim**. NABTA presents itself as an evidence product for teachers, and audited behaviour contradicts that claim in ordinary use:

- Analytics **cannot name a single student** — the only `profiles` SELECT policy is owner-only, so every row renders "Student".
- Class evidence is **contaminated across classes** when one lesson is assigned to two classrooms.
- The before/after **comparability guard is dead code**, so "moved up/down" appears without the count/difficulty checks the product documents.
- Two ordinary teacher actions — "Regenerate challenges" and "Re-analyse lesson" — **silently destroy graded evidence**.
- Classroom join codes are **24-bit, unthrottled, with a success/failure oracle** and no teacher approval.
- XP is awarded per assessment (including ungraded practice) with a hardcoded "Challenge completed" reason.

**Verdict: CONDITIONALLY READY** — ready for a **scripted, single-class demonstration**, not for a pilot or any claim of classroom-grade evidence.

---

## 2. Product architecture overview

| Layer | Implementation |
|---|---|
| Framework | Next.js 16 App Router, React 19, TypeScript strict, Tailwind v4, `next dev --webpack` |
| Data | Supabase Postgres, 20 tables, 15 additive migrations, 41 policies, RLS on all 20 tables |
| Server logic | 8 server-action modules (~26 actions), one `SECURITY DEFINER` grading RPC |
| AI | Lesson understanding, objective/question generation, companion, analysis, intervention planning — currently running on **mocked providers** (`AI_PROVIDER` commented out in `.env.local`) |
| Client | 17 route files under `src/app`, two shells (student, teacher), shared UI kit |

**Tables (20):** `profiles, classrooms, classroom_memberships, lessons, lesson_assignments, assessments, questions, answer_keys, submissions, student_answers, xp_transactions, achievements, lesson_objectives, lesson_study_progress, learning_analyses, interventions, companion_messages, agent_runs, world_locations, world_regions`.

**Route inventory (17):** `/`, `/login`, `/not-found`, `/student`, `/student/quest/[assignmentId]`, `/teacher`, `/teacher/analytics`, `/teacher/classrooms/[classroomId]`; error/loading boundaries on student, teacher and analytics.

---

## 3. Student journey audit

**Verified by the Lead (authenticated, local):**

| Check | Result |
|---|---|
| Login → `/student` | PASS |
| Renders at 390 / 768 / 1024 / 1440 | PASS, 0 horizontal overflow |
| Interactive targets < 44 px | 0 at all widths |
| Rendered-DOM contrast (34 nodes) | 0 failures |
| Sign out → `/login` | PASS |
| Stem renders with real lessons and states | PASS |
| XP / level display consistent with stored profile | PASS at display level |

**Not verified (no dedicated student auditor; no safe destructive harness):** challenge submission end-to-end, grading feedback loop, XP award on submit, "What your answers show" accuracy, achievement award triggers, quest-state transitions (`waiting → available → studied → completed`).

**Static risks found by the backend specialist that hit students directly:**

- **BE-12 (P2):** onboarding "Stone" option fails enum validation (`["sprout","sun","leaf"]`) — a student who picks it cannot complete their profile.
- **BE-04 (P2):** students are told "the name your teacher will see", but teachers cannot read any profile row — the name is never visible.
- **BE-11 (P2):** `supabase/apply_all.sql` is a stale bundle that stops at migration 0011; following it on a fresh database produces the pre-0013 RLS bugs.

---

## 4. Teacher journey audit

Source: `_findings/agent-teacher.md`. **P0 = 0 · P1 = 12 · P2 = 18 · P3 = 9.**

| ID | Sev | Confirmed defect |
|---|---|---|
| T-01 | P1 | Analytics cannot name a student (owner-only `profiles` policy) — every row "Student" |
| T-02 | P1 | Class evidence contaminated by other classes sharing a lesson |
| T-03 | P1 | Every practice form targets `lessons[0]`, not the objective's lesson |
| T-04 | P1 | Practice/follow-up unique per **lesson**, interventions scoped per **class** → overwrite/leak |
| T-05 | P1 | Practice and follow-up publish together, no ordering gate |
| T-06 | P1 | Studio maps all assessment kinds to one lesson card → wrong assessment can be approved/published |
| T-07 | P1 | Comparability check is dead code; "moved up/down" shown without compatibility checks |
| T-08 | P1 | "Re-analyse lesson" deletes approved AI objectives and nulls `questions.objective_id` |
| T-09 | P1 | "Regenerate challenges" deletes questions → cascade-deletes student answers |
| T-10 | P1 | Intervention questions cannot be reviewed despite copy saying so |
| T-12 | P1 | Companion oversight is policy-only; students are told the teacher can see their questions |
| T-13 | P1 | `unpublishAssessment` can move a draft straight to approved, bypassing approval |

**Approval gates — direct answer:** objectives gate is real (RLS enforces approved-only); challenge gate exists but is thin (needs only ≥1 question, no answer-key completeness check, studio can act on the wrong kind, unpublish bypasses); lesson text has no gate; intervention gate has no question review.

---

## 5. Full educational pipeline verification

| # | Stage | Implementation | Evidence | Status |
|---|---|---|---|---|
| 1 | Teacher provides lesson material | `lessons` + actions | agent-teacher §C | IMPLEMENTED |
| 2 | System understands lesson | AI lesson analyzer | mock provider only | NOT VERIFIED (live) |
| 3 | AI generates objectives + questions | `lesson_objectives`, `questions` | agent-teacher §D | IMPLEMENTED |
| 4 | Teacher reviews and approves | approval + publish gates | agent-teacher §E | PARTIAL (T-06, T-10, T-13) |
| 5 | Student accesses learning | `/student`, `/student/quest/[id]` | Lead rendered check | PASS (render) |
| 6 | Student completes assessment | submission RPC | no safe E2E run | NOT VERIFIED |
| 7 | System records evidence | `submissions`, `student_answers` | agent-backend §5 | IMPLEMENTED |
| 8 | System analyses understanding | `learning_analyses` | agent-teacher §F | PARTIAL (T-02, T-07) |
| 9 | Teacher reviews proposed interventions | `interventions` | agent-teacher §F | PARTIAL (T-03, T-04) |
| 10 | Teacher approves intervention | actions | agent-teacher §E | PARTIAL (T-05) |
| 11 | Student completes intervention practice | quest rendering | agent-teacher T-05 | PARTIAL |
| 12 | Student completes follow-up evaluation | follow-up assessment | agent-teacher T-05 | PARTIAL |
| 13 | System records new evidence | analysis re-run | agent-teacher T-07 | PARTIAL (comparability dead) |

**Pipeline conclusion:** every stage exists in code; the **evidence chain is the weak link** — stages 8/13 produce numbers whose comparability and class scoping are not trustworthy in normal use.

---

## 6. Backend & database integrity review

Source: `_findings/agent-backend.md`.

- **Answer-key protection: PASS.** `questions` has no correctness column (`0005:37`); `answer_keys` has exactly one teacher-only policy and zero student policies; students hold SELECT-only on `submissions`, `student_answers`, `xp_transactions`, `achievements`, `lesson_study_progress`.
- **Grading:** single `SECURITY DEFINER` RPC. **BUG (BE-03, P1):** `v_total` counts all questions (`0006:186`) but the loop INNER JOINs `answer_keys` (`0006:199-204`) → keyless questions are silently skipped, perfect score unreachable.
- **Destructive regeneration (BE-02, P1):** `assessments.ts:163` deletes questions → `student_answers.question_id ON DELETE CASCADE` (`0006:25`) destroys graded evidence while submissions keep stale scores.
- **XP (BE-05, P2):** awarded per assessment, not per challenge kind; ungraded practice awards XP; reason hardcoded "Challenge completed".
- **Migrations:** additive, ordered, no `DROP TABLE`/`TRUNCATE`/`DELETE`. Stale third bundle `supabase/apply_all.sql` (BE-11).
- **Not stored:** no streak field, no level thresholds, no intervention follow-up results table.

---

## 7. Security & authorization review

| Area | Verdict |
|---|---|
| Student isolation / classroom isolation | PARTIAL — RLS correct at row level, but see BE-01 |
| Answer keys | PASS (no student path) |
| Server actions re-check role | PASS — all 26 check the DB role, not just the UI |
| Join codes (BE-01, P1) | **FAIL** — 24-bit space, `SECURITY DEFINER` RPC, distinct "Class code not found" oracle, unthrottled, no teacher approval |
| Companion transcript integrity (BE-10, P2) | WEAK — `companion_messages` insertable by the student's own session; teacher "AI oversight" record is forgeable |
| XSS | PASS — no `dangerouslySetInnerHTML` for AI text |
| Secrets in repo | PASS — none found in commits |

---

## 8. AI reliability & safety review

- All AI surfaces run on **mocked providers** in this environment (`AI_PROVIDER` commented out). Live-model behaviour is **NOT VERIFIED**; paid calls were prohibited.
- Deterministic AI checks: `check:ai` **6/6 suites PASS** — objective validation, question grounding/answer checking, facts arithmetic, companion grounding/refusal, comparability drift refusal, education context.
- Safety posture: AI output is not student-visible without teacher approval for objectives/questions; the companion is grounded and refuses to give challenge answers.
- Open risk: `companion_messages` can be written by the student session, so the oversight transcript is not tamper-evident.

---

## 9. QA results and test coverage

**Executed by the Lead on this branch:**

| Command | Result |
|---|---|
| `npx tsc --noEmit` | PASS (0 errors) |
| `npm run lint` | PASS |
| `npm run build` | PASS (dev server stopped first) |
| `node scripts/design/check_ui.mjs` | PASS 4 / FAIL 0 |
| `npm run check:world` | PASSED (6 nodes, 208 objects, camera/sampler ok) |
| `npm run check:progression` | PASS 17 / FAIL 0 |
| `npm run check:analytics` | PASS 28 / FAIL 0 |
| `npm run check:ai` | 6/6 suites PASSED |
| `check:smoke` | **BLOCKED** — requires `SUPABASE_SERVICE_ROLE_KEY` (absent) |
| `check:live` | **NOT RUN** — performs a paid provider call; prohibited |

**Coverage map:** pure logic (progression, analytics maths, AI contracts, world) is covered by dependency-free suites. Everything requiring an authenticated session or the database — submission, grading, XP award, RLS enforcement, analytics naming — is **manual/uncovered**. Manual `TEST_REPORT.md` sections C (generate → approve → publish) and I (authz matrix) were never run.

---

## 10. Findings classified P0–P3

**P0 — 0.**

**P1 — 14 unique** (15 with the backend/teacher overlap T-09 ≡ BE-02):
BE-01 join codes · BE-02/T-09 destructive regeneration · BE-03 silent misgrading · T-01 student names · T-02 cross-class evidence · T-03 practice targets wrong lesson · T-04 practice/follow-up vs class scope · T-05 no publish ordering · T-06 wrong assessment approvable · T-07 comparability dead code · T-08 re-analysis destroys objectives · T-10 intervention questions unreviewable · T-12 companion oversight cosmetic · T-13 unpublish bypasses approval.

**P2 — ~30** (12 backend + 18 teacher): teacher cannot read student profiles · XP inflation · retakes reachable via RPC · class analysis blends kinds · companion forgeable · stale `apply_all.sql` · "Stone" onboarding option · practice from `lessons[0]` · plus UX/consistency items in both reports.

**P3 — ~21**: copy, labelling, minor UX and documentation drift.

Full per-finding evidence, reproduction and fixes: the two `_findings/` reports.

---

## 11. Blocked and unexecuted tests

| Item | Blocker |
|---|---|
| `check:smoke` (9 service-role assertions) | `SUPABASE_SERVICE_ROLE_KEY` unavailable |
| `check:live` | would spend money on a paid provider |
| Live AI end-to-end | `AI_PROVIDER` disabled; mock only |
| RLS enforcement at runtime | no DB/service session in this environment; findings are static (policy + query text) |
| Student submission → grading → XP E2E | no safe destructive harness; would create records |
| Manual TEST_REPORT §C and §I | never run historically |
| Student-experience and QA specialist audits | not delivered within the audit window |

---

## 12. Remediation roadmap

See [`REMEDIATION_ROADMAP.md`](./REMEDIATION_ROADMAP.md) — five bands: critical fixes (P1), core MVP completion, reliability & security, demo preparation, post-MVP.

---

## 13. Overall readiness assessment

| Dimension | Verdict |
|---|---|
| Student experience | **PARTIAL** — rendered and stable at four widths; submission/grading path unverified |
| Teacher experience | **PARTIAL** — complete workflow, 12 P1 defects |
| Educational pipeline | **PARTIAL** — all 13 stages exist; evidence chain not trustworthy |
| Data integrity | **PARTIAL** — keys safe; destructive regeneration and XP inflation |
| Security | **PARTIAL** — no P0; weak join codes, forgeable companion transcript |
| AI reliability | **NOT VERIFIED** — mock provider only |
| Technical reliability | **PASS** — typecheck, lint, build, guard and all runnable suites green |
| Demonstration readiness | **PARTIAL** — single-class scripted demo is viable; multi-class or "evidence" claims are not |

## Decision: **CONDITIONALLY READY**

Ready for a controlled, scripted demonstration with **one class and one lesson**, where the presenter narrates rather than invites exploration of analytics. Not ready for a pilot, a real classroom, or any showcase that lets a judge click "Regenerate challenges", switch classes, or inspect analytics names — those paths destroy evidence or display wrong data.

The blocking set is small and addressable: T-01, T-02, T-07, T-08/T-09, BE-01. Those five fixes would move the product from "impressive demo" to "defensible MVP".
