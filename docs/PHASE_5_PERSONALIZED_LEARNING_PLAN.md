# NABTA — Phase 5 Personalized Learning Plan

**Status:** P5-0 scope/prerequisite verification complete; implementation not approved
**Date:** 2026-11-18
**Scope boundaries:** planning only. No application source, database, migration, provider, or deployment changes are made by this document.

**Approved roadmap reconciliation (programme owner, 2026-11-18):**
- **Phase 5 is titled “Personalized Learning”** but is implemented using the architecture audit’s documented **Intervention Intelligence** scope: AI plan contract, teacher review, per-student scope, and persisted follow-up evaluation.
- **Phase 6 is “Learning Improvement Tracking,”** including adaptive learning and recommendation consumption.
- The audit’s original terminology and technical requirements are retained as the architecture source of truth; only the product phase labels are reconciled.

---

## 1. Authoritative scope and source references

### 1.1 Sources inspected

- `docs/ai-learning/AI_SYSTEM_ARCHITECTURE_AUDIT.md` — the only AI phase-map document in the repository.
- `docs/ai-learning/PHASE_1_IMPLEMENTATION_REPORT.md` — Phase 1 implementation evidence and explicit "not started" list.
- `docs/ai-learning/PHASE_1_FINAL_HARDENING_REPORT.md`
- `docs/ai-learning/PHASE_1_OPENAI_INTEGRATION_REPORT.md`
- `docs/ai-learning/PHASE_1_PROVENANCE_ARCHITECTURE_REVIEW.md`
- `docs/ai-learning/PHASE_1_PROVENANCE_B1_DEPLOYMENT_READINESS.md`
- `docs/ai-learning/PHASE_1_PROVENANCE_B1_IMPLEMENTATION_REPORT.md`
- `docs/ai-learning/PHASE_1_B1_ACTIVATION_CHECKLIST.md`
- `docs/product-readiness/REMEDIATION_ROADMAP.md` — C1/C2 and M1/M3 prerequisites.
- `docs/product-readiness/PRODUCT_READINESS_AUDIT.md`
- Existing Phase 2–4 code and tests (no Phase 2–4 implementation reports exist under `docs/ai-learning`).
- The Phase 4 runtime verification evidence produced in the prior task (not a repository document).

### 1.2 Documented phase map and conflict

`AI_SYSTEM_ARCHITECTURE_AUDIT.md:333` explicitly states:

> “no committed master roadmap document exists in the repository … The phase map below is therefore a planning proposal … **UNKNOWN: the authoritative 1–8 phase list.**”

The proposed map (`:339–344`) is:

| Proposed phase | Documented scope | Documented status |
|---|---|---|
| 1 | Lesson Intelligence: private AI context + teacher review | implemented / reviewed |
| 2 | Student study materials (Layer B) | not started |
| 3 | Assessment Intelligence | implemented in this programme |
| 4 | Evidence Intelligence | implemented and closed by the programme owner |
| 5 | **Intervention Intelligence: AI plan contract, review screen, per-student scope, persisted follow-up evaluation** | template only at audit time |
| 6 | Adaptive learning: recommendations consumed by generation/assignment, spaced practice | display-only at audit time |
| 7 | Competitions & Leaderboards | complete |
| 8 | XP Shop / economy | placeholder |

**Approved reconciliation:** Phase 5 is titled **Personalized Learning** and uses the documented **Intervention Intelligence** scope; Phase 6 is **Learning Improvement Tracking**, including adaptive learning/recommendation consumption. The audit’s terminology and technical requirements remain authoritative. “Personalized Learning” is therefore not permission to import Phase 6 adaptive recommendations into Phase 5.

### 1.3 What Phase 5 actually requires (from the audit)

Required (`AI_SYSTEM_ARCHITECTURE_AUDIT.md:195, 218–222, 343`):

1. An InterventionPlanV1 contract and AI/deterministic plan proposal (not the current inline template).
2. A teacher review/approval screen before student visibility.
3. Per-student intervention scope (existing schema fields are reserved but unused).
4. Persisted follow-up evaluation with baseline/follow-up snapshot references and comparability enforcement.
5. Human approval checkpoints for intervention plans and any student-facing content.
6. Failure-path auditing and safe handling without partial artefacts.
7. Reuse of the existing evidence, assessment, difficulty, and approval systems.

Prerequisites named by the audit/remediation (`:199`; `REMEDIATION_ROADMAP.md:12–13,27,29`):

- C1 — teacher-visible student names in their own class.
- C2 — evidence scoped to the classroom.
- M1 — practice/follow-up scoped to class + objective, with ordering.
- M3 — intervention question review before publishing.

These prerequisites must be verified against the current implementation before Phase 5 code is written; the remediation document predates Phase 4 work and may be stale.

---

### 1.4 P5-0 verification results (completed 2026-11-18)

| Prerequisite | Verified status | Evidence |
|---|---|---|
| **C1 — teacher-visible student names** | **PARTIAL / NOT WIRED** | `profiles` RLS is own-row-only (`202611010001_profiles.sql:18–21`); runtime teacher A read of student profile returned **0 rows**. A secure `class_students(p_classroom_id)` SECURITY DEFINER RPC exists (`202611010017_class_students.sql`) but **has no source callers**. Teacher analytics queries `profiles` directly and falls back to generic names. |
| **C2 — evidence scoped to classroom** | **MISSING** | `analysis-core.ts:57–109` loads lesson IDs for one classroom, then loads **all** assessments by lesson and **all** submissions by assessment. `submissions` has no `classroom_id`; there is no membership filter. A lesson assigned to two classes mixes both classes’ evidence. |
| **M1 — practice/follow-up per class+objective, ordered** | **MISSING** | `assessments` uniqueness remains `(lesson_id, kind)` (`202611010009_stage8_interventions.sql:14–15`); interventions default to `scope='class'`; `student_id` is unused. Student quest loads every published activity for the lesson (`quest/[assignmentId]/page.tsx:118–128`) and renders each independently; no practice-before-follow-up gate. |
| **M3 — intervention question review** | **MISSING** | Intervention UI only exposes approve/assign (`classrooms/[classroomId]/page.tsx:400–458`); generated practice/follow-up questions are not reviewed in an intervention screen before approval. |

Additional findings:

- No committed focused tests exist for C1, C2, M1, or M3; existing `check:ai` suites cover Phase 1–4 capabilities but not these gaps.
- `AI_SYSTEM_ARCHITECTURE_AUDIT.md:108–110` remains accurate: intervention planning is template-only, adaptive recommendation is display-only, follow-up evaluation is render-time only.
- **Stale documentation:** `REMEDIATION_ROADMAP.md` C1 recommends adding a teacher profile SELECT policy. Migration 017 now provides a safer `class_students` RPC, but it is unwired; the recommendation should be updated to “wire the existing RPC,” not add a broad profiles policy.
- The audit’s phase map is explicitly non-authoritative (`AI_SYSTEM_ARCHITECTURE_AUDIT.md:333`); the programme-owner reconciliation above resolves the labels without changing the technical scope.
- Unresolved architecture decisions: C2 evidence keys for multi-class lessons; M1 assessment uniqueness/scope model; per-student visibility/RLS mechanism; plan persistence/evaluation tables; M3 review surface; whether any prerequisite fix requires a migration.

### 1.5 P5-1 readiness

**Recommendation: P5-1 is NOT ready under the documented dependency model.** C1, C2, M1, and M3 are verified missing/partial; Phase 5 depends on them. A contract-only P5-1 (pure/Mock, no evidence ingestion) could be decoupled and approved separately, but it must not be presented as a Phase 5 start until C2 evidence scoping and the M1/M3 review model are explicitly addressed.

## 2. Current implementation audit

### 2.1 Reusable foundation

| Area | Current implementation | Reuse candidate |
|---|---|---|
| Authentication / roles | `requireRole`, `requireActionRole`, user-scoped Supabase clients, RLS | Yes, unchanged |
| Student profile/progress | `profiles` (display_name, xp, level, onboarding), `classroom_memberships`, `lesson_assignments`, `lesson_study_progress`, `submissions`, `student_answers` | Yes |
| Lesson/objective workflow | Teacher-owned lessons, approved objectives, versioned lesson contexts (B1 not activated), approvals | Yes |
| Assessments | `challenge` / `practice` / `follow_up` kinds; draft→approved→published; answer keys separated; `revalidatePath` protections | Yes |
| Evidence | `buildAnalysisFacts` class-level aggregates, evidence thresholds, `learning_analyses` JSONB observations/evidence snapshot, provider payload sanitisation | Yes |
| Difficulty | deterministic `difficulty-director.ts`, teacher-confirmed mix, exact distribution enforcement | Yes |
| Comparability | `comparability.ts`, `compare.ts`, `pairIntervention` and teacher analytics before/after views | Yes |
| Orchestration | allow-listed orchestrator contract, safe executor, teacher orchestration UI | Foundation only; not an intervention planner |
| XP | server-side grading RPC, one award per challenge, protected ledger, achievements | Reuse without changes |
| Notifications/errors | Teacher notices/errors, safe redirects, failure audit rows | Yes |

### 2.2 Current intervention reality

- `runInterventionCreation` creates a title and **inline template rationale**, then generates a class-wide practice assessment and a follow-up assessment using the challenge generator.
- Draft → approved → assigned is enforced by actions; RLS gives teachers full control of their own interventions.
- `interventions.scope` and `interventions.student_id` exist but are **unused**; every intervention is class-wide.
- There is no structured InterventionPlanV1, no persisted evidence references, no success criteria, no plan review screen, and no per-question intervention review before approval (M3).
- `pairIntervention` selects the lesson’s single challenge baseline and the intervention’s linked practice/follow-up assessments.
- Teacher analytics computes before/after evidence at render time; there is **no persisted intervention evaluation**, no snapshot IDs, and no durable comparison record.
- Students see **all published** `practice`/`follow_up` assessments for a lesson via the quest page, regardless of intervention scope. Per-student assignment is not enforced in the student query or RLS.
- XP awards are assessment-based; practice/follow-up are currently graded through the same path, with the existing once-per-assessment rule. Any personalization must not alter XP history or introduce double awards.

### 2.3 Phase 1–4 protection status relevant to Phase 5

- B1 provenance migration 020 is **not applied** in the local ledger (19 applied); B1/B2 must not be activated as part of Phase 5 without explicit approval.
- Live AI is not activated; Mock/offline is the default. Phase 5 must remain Mock-first.
- Assessment regeneration/approval/publishing protections, objective coverage, answer-key isolation, cross-teacher RLS, and Phase 4 difficulty controls are verified and must not be weakened.
- Phase 4 documentation is not present in `docs/ai-learning`; Phase 4 closure is based on the programme runtime verification report, not a committed repository report. This is a documentation gap, not permission to change Phase 4 behavior.

---

## 3. Existing functionality that can be reused

1. Class-level `AnalysisFacts` and evidence thresholds as the only evidence source; do not create student-ability scores.
2. `difficulty-director.ts` for selecting practice difficulty only when evidence supports it; teacher confirmation remains required.
3. `challengeGenerator` (Mock or live adapter) to draft practice/follow-up question sets; existing grounding, coverage, regeneration, answer-key, and exact-difficulty validation.
4. Teacher approval/status machinery and UI patterns (draft→approved→assigned; notices/errors; revalidation).
5. `pairIntervention` and comparability modules for a persisted, deterministic evaluation.
6. Student quest activity order (`challenge` → `practice` → `follow_up`) and grading/XP RPC.
7. RLS helper patterns (`is_teacher`, `teaches_classroom`, membership checks) and user-scoped query conventions.
8. Orchestration contract/executor only if a later task needs a teacher-triggered multi-step flow; do not make interventions autonomous.

---

## 4. Missing functionality (required vs optional)

### Required for documented Phase 5

1. **InterventionPlanV1** contract with evidence references, target objective(s), scope, strategy, practice/follow-up specs, success criteria, limitations, approval state.
2. **Plan proposal path** (deterministic/Mock first, provider later) that does not receive student PII or answer keys.
3. **Plan persistence and audit** (currently only title/rationale; needs a versioned JSONB plan or child table, plus agent-run linkage).
4. **Teacher plan review UI** showing evidence, rationale, proposed activities, limitations; explicit approval before students see anything.
5. **Practice/follow-up question review** (M3) before approval/publishing.
6. **Per-student scope** enforced in creation, approval, assignment, student visibility, and RLS/query boundaries.
7. **Persisted FollowUpEvaluationV1** with baseline/practice/follow-up references, comparability outcome, per-objective deltas, limitations, no causal claims.
8. **Failure/insufficient-evidence behavior**: refuse or downgrade to a manual teacher-created plan; never fabricate evidence or partially create activities.
9. **Prerequisite verification** of C1/C2/M1/M3 against current code, with fixes only if genuinely missing.

### Optional/future, not approved by this plan (Phase 6 or later)

- Adaptive recommendations consumed automatically by generation/assignment.
- Spaced practice and mastery-based scheduling.
- Per-student mastery model or ability profile.
- Cross-class evidence aggregation.
- Automatic grouping, autonomous assignment, or AI-only decisions.
- XP economy changes.

---

## 5. Detailed task breakdown

### Task P5-0 — Prerequisite and scope confirmation (COMPLETE)

**Status:** COMPLETE 2026-11-18. Scope reconciliation is approved; C1 partial/unwired, C2 missing, M1 missing, M3 missing (see §1.4). This task made no code/database changes.

**Objective:** confirm the authoritative Phase 5 scope and verify C1/C2/M1/M3 against current code.
**Value:** prevents building on stale remediation assumptions or importing Phase 6 scope.
**Required:** inspect current analysis/analytics queries for class scoping and teacher-readable student names; verify practice/follow-up ordering and question-review status; resolve the Phase 5 naming conflict with the programme owner.
**Reuse:** audit, remediation roadmap, Phase 4 reports, current code.
**Files:** none (report only).
**DB/AI:** none.
**Security:** confirm no student PII reaches providers; no RLS weakening.
**Approval:** required before scope changes.
**Failure:** unresolved conflict stops Phase 5 implementation.
**Tests:** evidence review; no runtime tests.
**Acceptance:** written decision on scope and prerequisite status.

### Task P5-1 — InterventionPlanV1 contract + deterministic/Mock proposal

**Objective:** add a strict, explainable plan contract and deterministic proposal builder.
**Value:** replaces the inline template with an auditable, teacher-reviewable plan.
**Required:** zod schema; evidence refs (objective IDs, aggregate counts, analysis ID, limitations); scope (`class`/`student`); practice/follow-up specs; success criteria; insufficient-evidence refusal; deterministic Mock builder; optional provider adapter later.
**Reuse:** analysis facts, difficulty director, challenge generator types, evidence thresholds.
**Files:** likely `src/lib/learning/intervention-plan.ts` (new), AI contract/prompt modules if a provider path is added, tests under `scripts/ai/`.
**DB:** none in this task.
**AI:** Mock only; no live calls; no student PII/answer keys in input.
**Security:** server-only; no DB/tool access for model; teacher ownership checked by caller.
**Approval:** plan remains draft; no visibility.
**Failure:** one repair retry only for provider later; Mock hard-fails on insufficient evidence.
**Tests:** valid/invalid plan, determinism, evidence thresholds, forbidden fields, no network.
**Runtime:** pure unit checks; no DB.
**Acceptance:** contract and Mock builder pass tests; no existing behavior changed.

### Task P5-2 — Plan persistence, audit, and draft intervention creation

**Objective:** persist the plan and link it to intervention/agent-run records; keep draft-only.
**Value:** durable reviewable plan, not generated prose.
**Required:** schema addition/versioning for plan JSON (or child plan table), created-by run, approval state; creation action writes no student-visible assessments until approved; failure-path audit.
**Reuse:** `interventions` row, `agent_runs`, draft state.
**Files:** likely migration (new), `src/lib/server/ai-actions/interventions-core.ts`, `src/app/actions/interventions.ts`.
**DB:** **migration required**; must be separately approved. No table design final until approval.
**AI:** Mock only.
**Security:** teacher own-class checks; no partial plan on failure; RLS unchanged.
**Approval:** draft only; no publish.
**Failure:** transaction/compensating cleanup; no orphan practice/follow-up.
**Tests:** persistence RLS, draft state, failure rollback, no partial intervention.
**Runtime:** local RLS/action tests with disposable fixtures.
**Acceptance:** plan stored and visible only to owning teacher; approval still required.

### Task P5-3 — Teacher review/approval workflow + question review

**Objective:** plan review and explicit approval before any student visibility; review generated practice/follow-up questions (M3).
**Value:** preserves teacher oversight and prevents low-quality or wrong questions.
**Required:** plan/evidence display; question review; approve plan; publish/assign separately; reject/return to draft; status guards.
**Reuse:** existing assessment review patterns and `QuestionEditor`; intervention approval actions.
**Files:** teacher classroom page, intervention actions, review components.
**DB:** possibly none beyond P5-2.
**AI:** none required during review.
**Security:** teacher ownership; answer keys teacher-only; no auto-publish.
**Approval:** mandatory; plan and questions reviewed.
**Failure:** cannot approve incomplete plan or missing keys; preserve draft.
**Tests:** UI/action state transitions; unauthorized teacher denied; no hidden publish.
**Runtime:** teacher-page smoke and negative tests.
**Acceptance:** approval mandatory and reviewable; no student visibility before approval/assignment.

### Task P5-4 — Per-student scope and visibility

**Objective:** allow an intervention to target one student (teacher-chosen, evidence-supported) and enforce that scope for student visibility.
**Value:** true personalization without per-student ability labeling.
**Required:** teacher selects student from class roster; scope/student_id set; server validates membership/ownership; student quest only shows practice/follow-up for an intervention assigned to that student; RLS/privacy; class-scope behavior preserved.
**Reuse:** existing `scope`/`student_id` columns, membership relationships, student quest activity query.
**Files:** intervention actions, creation UI, student quest query, possibly RLS migration/RPC.
**DB:** likely RLS/policy/data-model change; separate approval.
**AI:** none exposed to student identity.
**Security:** no cross-class/cross-student visibility; no service role; no student PII to providers.
**Approval:** teacher chooses target and approves.
**Failure:** invalid/unassigned student rejected; fallback remains class scope only if explicitly selected.
**Tests:** two students same class; assigned student sees, other does not; cross-class denied; RLS SQL.
**Runtime:** local two-student fixture + direct API.
**Acceptance:** per-student visibility verified at UI and RLS/API; no unauthorized records.

### Task P5-5 — Persisted follow-up evaluation with comparability

**Objective:** persist a deterministic evaluation of practice/follow-up evidence with baseline/follow-up references and limitations.
**Value:** durable, honest evidence of movement; avoids render-time claims.
**Required:** `FollowUpEvaluationV1` storage; snapshot references; comparability result; per-objective aggregates; `causalClaim:false`; deterministic; failure when incomparable.
**Reuse:** `pairIntervention`, `comparability.ts`, `compare.ts`, classification/answers.
**Files:** new evaluation module/table/action; teacher analytics view.
**DB:** new table/columns; migration required.
**AI:** none or provider interpretation optional; deterministic facts first.
**Security:** teacher-only; no student PII in evaluation payload beyond class aggregates; no answer keys exposed.
**Approval:** evaluation visible to teacher; not student-facing claims.
**Failure:** missing baseline/follow-up ⇒ “not comparable,” no fabricated delta.
**Tests:** comparable/incomparable, count/type/objective/difficulty drift, saved snapshot IDs, no causal language.
**Runtime:** local fixtures and RLS.
**Acceptance:** evaluation persisted and reproducible; UI states limitations.

### Task P5-6 — Student personalized practice experience

**Objective:** students receive only their assigned intervention activities in the correct order, with clear explanation and safe fallbacks.
**Value:** personalized support delivered without exposing plans or labels.
**Required:** student quest integration, practice before follow-up gate, assigned-only visibility, progress/status, XP rules unchanged; no “ability” labels; explain “targeted practice” in neutral language.
**Reuse:** quest activity order, study progress, grading/XP RPC.
**Files:** student quest/page, student UI components, queries.
**DB:** depends on P5-4 model.
**AI:** none during student consumption.
**Security:** only own assigned activities; answer keys inaccessible; no intervention metadata leak.
**Approval:** teacher controls assignment.
**Failure:** missing practice blocks follow-up; missing assignment shows no activity; no XP or data corruption.
**Tests:** assigned/unassigned students, ordering, XP once, direct API/RLS.
**Runtime:** local student/teacher fixtures.
**Acceptance:** only assigned student sees activities; order and XP verified.

### Task P5-7 — Teacher effectiveness view and hardening

**Objective:** expose persisted intervention effectiveness, limitations, and audit to teachers; harden failures.
**Value:** teachers can see whether support helped without causal overclaim.
**Required:** list evaluations, comparability reasons, evidence counts, limitations, retry/failure visibility; no student ability claims.
**Reuse:** analytics dashboard patterns, persisted evaluations.
**Files:** analytics page/dashboard, evaluation read model.
**DB:** read-only from P5-5.
**AI:** none.
**Security:** teacher-owned classes only.
**Approval:** none additional (read-only).
**Failure:** missing/incomparable evaluations show explicit empty state.
**Tests:** scoping, empty/incomparable, no causal claims, responsive UI.
**Runtime:** teacher analytics smoke.
**Acceptance:** teacher can review durable effectiveness evidence with limitations.

### Optional/future (not in Phase 5 approval)

- Phase 6 adaptive recommendations consumed by generation/assignment; requires separate approval and likely recommendation storage/consumption.
- Spaced practice scheduling.
- Per-student mastery model.
- Cross-class evidence.

---

## 6. Dependencies and execution order

```
P5-0 scope/prerequisite confirmation (COMPLETE)
        ↓
P5-0a prerequisite remediation / explicit decoupling decision
(C1 RPC wiring, C2 class-scoped evidence, M1 scope/order, M3 review)
        ↓
P5-1 plan contract (pure/Mock, no DB) — blocked until the P5-0a gate is approved
        ↓
P5-2 plan persistence + audit (migration approval required)
        ↓
P5-3 teacher plan/question review + approval
        ↓
P5-4 per-student scope + RLS/visibility
        ↓
P5-5 persisted follow-up evaluation (migration approval required)
        ↓
P5-6 student personalized practice
        ↓
P5-7 teacher effectiveness view + hardening
```

Hard gates:

- P5-0 is complete; its scope reconciliation is approved.
- P5-0a must resolve C1, C2, M1, and M3 before P5-1 begins, unless the programme owner explicitly approves a decoupled contract-only P5-1.
- No migration may be written or applied without explicit approval.
- P5-4 must not weaken student RLS or expose unassigned practice.
- P5-5 must not claim causality or create per-student ability scores.
- Phase 1–4 regressions block later tasks.
- B1 activation/020 application is not a Phase 5 dependency unless separately approved.

---

## 7. Database and AI requirements

### Database (conceptual; no migrations in planning)

Potential required changes, subject to approval:

- Intervention plan persistence/versioning (new JSONB column or child table).
- Intervention evaluation table with baseline/practice/follow-up assessment IDs, facts hash, comparability outcome, per-objective deltas, limitations, created timestamp.
- Student scope visibility mapping or policy if existing `scope`/`student_id` is insufficient for RLS-safe student activity filtering.
- Indexes for teacher/class/student/evaluation reads.
- No changes to XP ledger, answer keys, existing assessment uniqueness, or migration 020.

### AI/provider

- Mock-first; no live provider calls without separate spend approval.
- Plan proposal may be deterministic/template initially; an AI plan adapter requires a strict contract, one repair retry, no DB/tool access, and aggregate-only evidence.
- Reuse existing challenge generator for practice/follow-up questions, but do not expose student PII or answer keys.
- No AI autonomous publicatio/assignment/approval.
- Evaluation must be deterministic; AI interpretation optional and clearly labeled.

---

## 8. Security and privacy considerations

- Teacher ownership/class membership enforced server-side and by RLS; no service-role in app.
- Students see only their own assigned intervention activities; class-scope behavior must remain explicit.
- No student names/IDs in provider prompts; use aggregate, pseudonymous or objective-level evidence only.
- No answer keys/correct indices to providers or students before grading.
- No per-student ability labels, predictions, or causal claims; intervention rationale must cite evidence counts and limitations.
- Teacher approval required for plans, practice/follow-up questions, publishing/assignment.
- Failure paths must not create partial assessments, keys, interventions, or evaluations.
- XP ledger remains server-graded and unchanged; no double awards.
- B1/B2 and migration 020 untouched unless separately approved.

---

## 9. Test strategy

Per task:

1. Pure/Mock unit tests for contracts, planning, thresholds, deterministic evaluation, and no PII/answer keys.
2. TypeScript and scoped ESLint.
3. SQL/RLS tests in transactions/rollback: teacher ownership, peer teacher denial, student assigned/unassigned denial, cross-class denial.
4. Action tests: status transitions, unauthorized writes rejected, no partial records on failure, existing data preserved.
5. Runtime E2E with isolated local fixtures and Mock AI; approved/denied paths; cleanup; baseline counts.
6. Regression: `npm run check:ai`, Phase 1–4 tests, build, Phase 4 difficulty/verification tests.
7. No hosted/production; no migration without approval.

---

## 10. Acceptance criteria (global)

- No Phase 1–4 behavior or security regression.
- Phase 5 documented scope implemented with teacher approval gates intact.
- Per-student scope works at UI, action, and RLS/API levels.
- Follow-up evaluation persisted, deterministic, comparable or explicitly non-comparable; no causal claims.
- No PII/answer keys to providers or unauthorized users.
- Failure paths produce safe errors and no partial artefacts.
- Cleanup restores exact baseline; migration ledger unchanged except approved migrations.
- All automated tests and required runtime verification pass.

---

## 11. Risks and unresolved decisions

1. **Scope conflict:** “Phase 5 Personalized Learning” vs documented Phase 5 Intervention Intelligence; adaptive recommendations are Phase 6. Needs explicit owner confirmation.
2. **No committed master roadmap:** audit itself says the authoritative list is UNKNOWN.
3. **Missing Phase 2–4 reports:** implementation evidence lives in code/tests and session reports, not repository docs; traceability gap.
4. **Migration approval:** P5-2/P5-4/P5-5 likely require migrations; cannot begin without explicit approval.
5. **Per-student RLS complexity:** student visibility of practice/follow-up currently lesson-wide; requires careful policy/query design and runtime RLS tests.
6. **Evidence sufficiency:** small classes may produce insufficient evidence; personalization must refuse or use a manual teacher plan.
7. **C1/C2/M1/M3 prerequisite status:** verified P5-0 — C1 partial/unwired, C2 missing, M1 missing, M3 missing; these gate P5-1 under the documented dependency model.
8. **B1 unapplied** means contexts are not cryptographically provenance-protected; Phase 5 must not depend on B1 activation unless approved.
9. **XP/economy:** existing one-award rule must be preserved; no XP changes in Phase 5.
10. **Product readiness:** MVP/pilot fixes outside Phase 5 (C1–C6 etc.) may gate real deployment, but must not be silently bundled into Phase 5.

---

## 12. Proposed immediate next action

The Phase 5 scope reconciliation is approved. P5-1 is **not authorized yet**.

Obtain explicit approval of one of:

1. **P5-0a prerequisite remediation** — wire C1’s `class_students` RPC, fix C2 class-scoped evidence, resolve M1 class/objective scope and ordering, and add M3 intervention question review; or
2. **A decoupled contract-only P5-1**, explicitly limited to a pure/Mock plan contract with no evidence ingestion, DB writes, UI, or generation integration.

After that approval, P5-1 may begin. No implementation should begin before this gate.
