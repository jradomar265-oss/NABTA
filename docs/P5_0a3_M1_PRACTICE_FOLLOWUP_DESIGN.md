# P5-0a.3 — M1 Practice / Follow-up Ordering Design

**Status:** design only. No application source, database, migration, or RLS changes.
**Date:** 2026-11-18
**Scope:** M1 only (classroom + objective practice/follow-up and ordering). Does not implement M3, C1/C2 changes, P5-1, B1/B2, or XP changes.

---

## 1. Verified current architecture

### 1.1 Assessment model

- `assessments.kind` is `challenge | practice | follow_up`.
- The database enforces **`unique (lesson_id, kind)`** (`assessments_lesson_kind_key`).
- Consequently a lesson can have at most **one** practice assessment and one follow-up assessment across every classroom and objective.
- `interventions` references one practice and one follow-up assessment.
- `interventions` has `classroom_id`, `lesson_id`, `objective_id`, `scope ('class'|'student')`, `student_id`, and status `draft|approved|assigned`.
- `scope`/`student_id` exist but no current UI or action sets `scope='student'`; creation always writes `scope='class'`.

### 1.2 Intervention creation lifecycle

1. Teacher requests practice for an approved objective from the classroom page.
2. `runInterventionCreation` loads the owned classroom, owned lesson, approved objective.
3. It generates a practice question set and a follow-up set using the challenge generator.
4. `writeAssessment` **upserts** each assessment `ON CONFLICT (lesson_id, kind)`, then **deletes and rewrites questions** and answer keys.
5. It inserts an intervention row linking practice/follow-up, always `scope='class'`.
6. Teacher separately approves, then assigns; assignment sets both assessments to `published` and the intervention to `assigned`.

**Important defect adjacent to M1:** creating a second intervention for the same lesson upserts and replaces the first intervention's practice/follow-up questions (and can destroy evidence on an assigned intervention). M1 cannot be built on the current `(lesson_id, kind)` uniqueness safely.

### 1.3 Student visibility today

- Student quest loads **every published assessment whose lesson is assigned to a classroom of which the student is a member**.
- It sorts `challenge → practice → follow_up` and renders each independently.
- There is no gate that requires practice completion before opening/submitting follow-up.
- Assessment RLS is published + lesson assigned to a class the student belongs to. It does not consider intervention scope, student scope, or practice completion.
- Direct URL/REST access therefore can see published practice/follow-up for the whole class.

### 1.4 Grading, completion and XP

- `submit_challenge(p_assessment, p_answers)` is the only grading path.
- It requires: student role, published assessment, student membership in a classroom where the lesson is assigned.
- It inserts a submission, validates every answer, writes `student_answers`, then grades.
- XP is awarded at most once per `(student_id, source_type='assessment', source_id)`; `xp_transactions` has a unique key. Repeated or retry submissions do not duplicate XP.
- The function currently awards XP for any assessment kind, including practice/follow-up.
- Function-level validation is transactional in practice (exceptions roll back the submission insert), so invalid/incomplete submissions do not leave a graded completion.
- Completion state is **derived from a valid graded submission**; there is no separate completion table.

### 1.5 Authorization / RLS helpers

- `classrooms.teacher_id` ownership, `lesson_assignments`, `classroom_memberships`, `is_classroom_member`, `teaches_classroom`.
- Teachers can manage assessments/questions on their own lessons; students can read published assessments/questions for assigned lessons.
- No student policy on `interventions`; no policy ties practice/follow-up visibility to intervention scope or ordering.

---

## 2. Complete current lifecycle

```
Teacher analysis
  → teacher clicks "Create practice" for objective
  → runInterventionCreation
      → challenge generator: practice questions
      → challenge generator: follow-up questions
      → upsert assessments (lesson, kind) + replace questions/keys
      → insert intervention (draft, class scope)
  → teacher approves intervention
  → teacher assigns intervention
      → practice + follow-up assessments published
      → intervention assigned
  → student quest shows all three published activities
      → student may open follow-up immediately
      → submit_challenge grades any published assessment
      → XP once per assessment
```

The lifecycle has **no M1 gate at any layer**; order is display-only.

---

## 3. Design goals and decisions

### 3.1 What "completed practice" should mean

Recommended for M1: **a valid, fully answered, server-graded practice submission exists**. This is formative practice, not a mastery test. Requiring a score threshold would conflate ordering with academic judgment and would block follow-up for students who attempted but did not pass; that decision must be explicit if desired.

Open product decision:
- **Recommended default:** practice submission (any score) unlocks follow-up.
- Alternative: minimum score (must be configured/approved). Do not add silently.

### 3.2 Classroom/objective relationships

A practice/follow-up assessment must be attributable to exactly one intervention, which supplies:
- classroom,
- lesson,
- target objective,
- scope (`class` or `student`),
- optional target student,
- approval/assignment state.

This avoids embedding classroom/objective/student fields redundantly on assessments and keeps intervention as the authoritative assignment record.

---

## 4. Design comparison

### Design A — Intervention-owned assessment variants (recommended)

Change assessment semantics:
- Add nullable `intervention_id` to `assessments`.
- Replace the blanket unique `(lesson_id, kind)` with partial unique indexes:
  - challenge: one per lesson (`WHERE kind='challenge'`),
  - practice/follow-up: one per intervention (`WHERE kind IN ('practice','follow_up') AND intervention_id IS NOT NULL`).
- Practice/follow-up assessments are created per intervention, not upserted across interventions.
- Student visibility and ordering use SECURITY DEFINER helpers that inspect the intervention, membership, and practice submission.
- No separate assignment table.

**Pros**
- Minimal new objects; reuses assessments/questions/answer_keys/grading/XP.
- Multiple interventions per lesson/objective/class are possible.
- One source of truth: intervention.
- Existing challenge behavior preserved.

**Cons**
- Assessment RLS becomes conditional by kind and helper-dependent.
- Migration changes a central uniqueness constraint and backfills existing practice/follow-up rows.
- Existing intervention creation must stop using upsert/delete destructive writes.

### Design B — Explicit activity-assignment model

Keep assessments as lesson/kind artifacts (or intervention-owned) and add a new `activity_assignments` table:
`(assessment_id, intervention_id, classroom_id, student_id nullable)` with RLS. Student visibility/order is based on assignment rows; class-wide uses a classroom row, per-student uses a student row.

**Pros**
- Most explicit audience model; easy to audit and support multiple audiences.
- Clearer RLS and future cross-class reassignment.

**Cons**
- Two sources of scope truth (intervention + assignment) unless carefully synchronized.
- Extra table/backfill and RLS surface.
- Still requires changing assessment uniqueness to allow multiple practice sets per lesson.
- More complexity than M1 requires.

### Design C — Shared class activity with student gate

Keep one practice/follow-up per lesson (no uniqueness change) and gate visibility per intervention/student.

**Pros**
- Smallest schema change (only gate/policy, no uniqueness change).
- Reuses current artifacts exactly.

**Cons**
- Cannot support multiple objectives/classes with different practice sets; currently creation already destroys the previous set.
- Per-student activities cannot differ in content.
- Fails M1's class+objective scope and "different objectives same classroom" requirement.
- Not viable beyond ordering a single shared set.

### Recommendation

**Design A**, with an optional future `activity_assignments` extension only if multiple audience records per activity become a requirement. Design A is the smallest model that satisfies class+objective scope, multiple interventions, per-student scope, and preservation of grading/XP.

---

## 5. Recommended architecture detail

### 5.1 Schema changes (require explicit migration approval)

1. `assessments.intervention_id uuid null references interventions(id) on delete set null`.
2. Drop `unique (lesson_id, kind)`.
3. Add partial unique indexes:
   - `unique (lesson_id) where kind='challenge'`
   - `unique (intervention_id, kind) where kind in ('practice','follow_up') and intervention_id is not null`
4. Backfill existing practice/follow-up rows from `interventions.practice_assessment_id`/`follow_up_assessment_id`.
5. Add indexes for assessment/intervention lookups.
6. No changes to `xp_transactions`, answer keys, or profiles RLS.

No migration may be created/applied without approval.

### 5.2 Creation lifecycle (post-design)

- Create intervention draft first.
- Generate practice/follow-up per intervention.
- Insert assessments with `intervention_id`, draft; never upsert across existing activities.
- Replace questions only for the new draft intervention's own assessments.
- Approve intervention and review questions (M3) before assignment.
- Assign: publish only that intervention's practice/follow-up; class-wide or target student scope.

### 5.3 Student visibility and ordering

Server helper(s):
- `can_access_activity(assessment_id, student_id)` — assessment published; intervention assigned; student is member of intervention classroom; scope class or target student.
- `practice_completed(intervention_id, student_id)` — exists a valid fully graded submission for the intervention's practice assessment.

Enforcement points:
1. **Student quest query** returns only accessible activities; follow-up excluded until practice completion.
2. **Assessment RLS/policy** for `practice`/`follow_up` uses the helper, so direct REST reads cannot bypass.
3. **`submit_challenge` RPC** re-checks access and, for follow-up, re-checks practice completion before inserting/grading. Direct client calls cannot bypass.
4. UI direct navigation to a follow-up URL is blocked/redirected honestly (not just hidden).

The challenge assessment remains unchanged and class/lesson-scoped.

### 5.4 Class-wide vs per-student

- Class-wide intervention: `scope='class'`, `student_id=NULL`; all current classroom members with the assigned lesson see practice/follow-up.
- Per-student: `scope='student'`, `student_id=<student>`; only that student passes the helper/RLS.
- Teacher validates target student membership at creation/assignment.
- Existing class-wide behavior remains valid and is the default.

### 5.5 Completion state and duplicate handling

- Derive completion from submissions, not client state and not a separate persisted completion row for M1. The practice submission is immutable grading evidence.
- A failed/invalid submit raises and rolls back, so it does not unlock follow-up.
- A valid submission counts as completion (recommended; threshold decision open).
- Repeated submissions do not create duplicate unlocks; XP remains once per assessment via the existing unique ledger key.
- If a persisted evaluation/audit is later required, add it in a separate Phase 5 task; do not conflate with M1 gate.

---

## 6. Security / RLS implications

- No profile RLS widening; C1 remains RPC-based.
- No answer-key exposure to students/AI.
- Teacher ownership and classroom membership checks remain server-side and in policies.
- Intervention metadata should not become student-readable wholesale; use SECURITY DEFINER helpers returning only the access decision, not rationale/PII.
- Per-student activities must be invisible to classmates at REST/RLS level, not just UI.
- Direct `submit_challenge` calls must enforce ordering, not just the quest link.
- Do not allow a caller to pass classroom/student IDs as authorization proof; derive from `auth.uid()` and intervention rows.
- A student in multiple classrooms sees only activities for the applicable intervention/classroom.

---

## 7. Testing strategy

### Unit
- Pure access/ordering helpers: class vs student scope; practice before/after completion; missing/invalid intervention; missing submission.
- Completion definition tests.
- Multiple objectives/classes with distinct assessment variants.
- XP idempotency unaffected.

### Integration
- Teacher creates multiple interventions for the same lesson/objective/class; prior activities are not overwritten.
- Create for class A and class B; cross-class isolation.
- Direct `submit_challenge` for follow-up before practice → rejected/rolled back.
- Valid practice submission → follow-up accessible.
- Invalid/incomplete practice submission → not unlocked.
- Repeated submissions/unlock requests → same completion; no duplicate XP.
- Unauthorized teacher cannot create/assign; student cannot call teacher-only actions.

### Runtime RLS
- Transactional fixtures: two classrooms sharing a lesson; two objectives same classroom; student in two classrooms; direct REST assessment/question/submission access; direct RPC calls; cleanup/rollback.
- Verify no answer keys visible, assessment RLS gate, intervention gate, and XP count.
- No hosted/production; local only.

---

## 8. Dependencies and ordering

- **C1:** completed; names now via RPC.
- **C2:** completed; class-scoped evidence.
- **M3 (teacher intervention question review):** required before student visibility in M1 workflow; sequence M1 design → M3 implementation or combine approval gates. M1 cannot be declared complete without a review path for generated activities.
- **M1:** can implement schema/gate/visibility after design approval; M3 should precede/parallel before release.
- **P5-1:** blocked until M1/M3 design approval and prerequisite gate.
- **B1/B2:** not required; do not activate.

---

## 9. Migration / change boundaries

Requires explicit approval:
- one migration for `assessments.intervention_id`, uniqueness/index changes, and SECURITY DEFINER helper(s)/policy changes.
- one migration for `submit_challenge` ordering enforcement (could be same migration or separate; must be reviewed).
- no edits to migrations 001–020; no 020 application.
- no changes to XP ledger or profiles RLS.

Potentially no schema change only if Design C accepted, but Design C fails M1 scope; not recommended.

---

## 10. Risks / unresolved decisions

1. **Completion definition:** any valid submission vs minimum score. Recommended: any valid submission for formative practice; requires explicit product approval if mastery threshold is required.
2. **Challenge uniqueness interaction:** preserving one challenge per lesson while allowing multiple practice variants must be tested carefully.
3. **Existing destructive upsert:** current intervention creation must be rewritten to avoid destroying prior activities/questions.
4. **RLS helper performance:** policy helper queries per assessment; needs indexes and tests.
5. **M3 sequencing:** no student visibility of unreviewed intervention questions.
6. **XP semantics:** existing XP awards for practice/follow-up may need product policy; M1 must not change XP idempotency or existing records.
7. **Multi-class student:** a student in two classes may see two class-scoped interventions for the same lesson; each must be attributed to its intervention and not duplicated.
8. **Migration approval:** all schema/helper changes are gated.

---

## 11. Implementation task breakdown (proposed, after approval)

1. **M1-A** — finalize completion/visibility decisions and migration design review.
2. **M1-B** — additive migration: assessment `intervention_id`, partial unique indexes, backfill, helper functions/policies; no app changes.
3. **M1-C** — rewrite intervention creation to intervention-owned assessments; preserve prior data; draft only.
4. **M1-D** — server-side visibility/ordering helpers + student quest filtering + `submit_challenge` gate.
5. **M1-E** — teacher approval/assign integration and error handling; M3 review gate.
6. **M1-F** — focused unit/integration/RLS tests; runtime E2E; cleanup.
7. **M1-G** — decide whether a persisted completion/evaluation record is needed; otherwise keep derived completion.

---

## 12. Readiness

**Design: ready for review. Implementation: not authorized yet.**

M1 requires explicit approval of:
- Design A,
- completion definition,
- migration/helper changes,
- M3 sequencing,
- XP semantics.

Until those are approved, no source, schema, or migration changes should be made.

---

# M1-A FINALIZED SPECIFICATION

**Status:** architecture finalized; implementation not authorized.
**Decision:** Design A — intervention-owned assessment variants.

## F1. Verified invariants

- `assessments` mutation currently relies on `assessments_lesson_kind_key UNIQUE (lesson_id, kind)`.
- `interventions` references `practice_assessment_id` and `follow_up_assessment_id` with `ON DELETE SET NULL`.
- `interventions` status is `draft | approved | assigned`; `scope` is `class | student`; `interventions_student_scope_check` requires `student_id` exactly when scope is student.
- `runInterventionCreation` currently **upserts** both assessments on `(lesson_id, kind)`, then deletes/reinserts questions and keys. A second intervention for the same lesson can overwrite the first intervention's activities.
- Student assessment RLS is published + lesson assigned to a classroom membership. It does not consider intervention, student scope, or practice completion.
- Student question RLS mirrors the assessment RLS, so direct REST can expose published practice/follow-up questions.
- `submit_challenge(p_assessment, p_answers)` is the only grading path; it checks student role, published status, class membership and complete valid answers. It sets `submissions.total` and `score` after grading.
- Multiple attempts are supported (`attempt_no = max + 1`).
- XP is awarded once per `(student_id, source_type='assessment', source_id)`; repeated attempts cannot duplicate XP. XP is not a completion signal.
- No intervention or practice/follow-up records exist in the current local baseline; migration backfill must still be data-safe for other environments.

## F2. Final data model

### F2.1 Assessment ownership

Add:

```sql
alter table public.assessments
  add column intervention_id uuid references public.interventions(id) on delete restrict;
```

- `challenge`: `intervention_id IS NULL`.
- `practice` / `follow_up`: `intervention_id IS NOT NULL`.
- Use `ON DELETE RESTRICT` to preserve graded evidence. Intervention deletion must be intentional and audited; no current delete path is being expanded.
- The intervention's `practice_assessment_id` / `follow_up_assessment_id` remain the authoritative kind-specific links. The `intervention_id` back-reference is for ownership/uniqueness; helpers must verify both directions.

### F2.2 Replacement uniqueness

Drop `assessments_lesson_kind_key` and add:

```sql
create unique index assessments_one_challenge_per_lesson
  on public.assessments (lesson_id)
  where kind = 'challenge';

create unique index assessments_one_kind_per_intervention
  on public.assessments (intervention_id, kind)
  where kind in ('practice', 'follow_up') and intervention_id is not null;
```

Add checks:

```sql
check (kind <> 'challenge' or intervention_id is null)
check (kind = 'challenge' or intervention_id is not null)
```

The challenge assessment remains shared by the lesson/class assignment model.

### F2.3 Creation order and FK cycle

`interventions` → `assessments` and `assessments` → `interventions` are mutually referencing. Resolve by insertion order:

1. Insert the intervention draft with null practice/follow-up FKs.
2. Insert each assessment with `intervention_id`.
3. Update the intervention's practice/follow-up FKs in one transaction.
4. No student-visible status is set until M3 approval + assignment.

Do not use `DEFERRABLE` as a substitute for ordering; the two-step order is explicit and auditable.

### F2.4 Additional fields for M3 integration

Add to `interventions`:

- `reviewed_at timestamptz`
- `reviewed_by uuid references public.profiles(id) on delete set null`
- `reviewed_revision text` (hash/version of reviewed plan + question sets) or an equivalent revision marker.

A change to practice/follow-up questions or plan content after review must clear the review marker. Approval requires a current, reviewed revision.

## F3. Backfill, ambiguous data, rollback

### Backfill preflight

For every existing `practice`/`follow_up` assessment, determine exactly one intervention whose `practice_assessment_id` or `follow_up_assessment_id` references it.

Abort the migration if any row is:

- **orphaned** — referenced by no intervention;
- **ambiguous** — referenced by more than one intervention;
- **kind-mismatched** — e.g. an intervention's practice FK points to a follow-up assessment.

Require manual data resolution before migration. Do not guess an owner.

### Backfill

For unique matches, set `assessments.intervention_id` from the matching intervention. Then validate:

- every practice/follow-up has exactly one non-null `intervention_id`;
- each intervention's practice FK points to a practice assessment with the same `intervention_id`;
- each follow-up FK points to a follow-up assessment with the same `intervention_id`;
- no challenge has `intervention_id`.

Only after validation add the NOT NULL/check constraints and replacement indexes.

### Rollback

- Before M1-C creates variants, the migration is transactional and a reverse migration can restore the old unique constraint after nulling `intervention_id`.
- After M1-C allows multiple variants per lesson, restoring the old `(lesson_id, kind)` unique constraint may be impossible without merging/deleting data. Rollback then requires a feature-level disable plus backup/restore; document this as a one-way schema transition. Never silently delete variants.

## F4. Final access and ordering rules

### F4.1 Trusted helpers

Create `security definer` helpers with `set search_path = ''`:

1. `can_access_activity(p_assessment uuid) returns boolean`
   - Requires `auth.uid()`.
   - Assessment is published.
   - Assessment is practice/follow-up or challenge; for intervention kinds, linked intervention exists and status is `assigned`.
   - Student is a member of `intervention.classroom_id`.
   - Lesson is assigned to that classroom (`lesson_assignments`).
   - Scope is `class`, or `student` with `intervention.student_id = auth.uid()`.
   - Assessment ID matches the intervention's corresponding practice/follow-up FK.
   - For follow-up, `practice_completed(intervention.id)` is true.

2. `practice_completed(p_intervention uuid) returns boolean`
   - Requires `auth.uid()` and the caller is the target/class student.
   - Exists a `submissions` row for the intervention's practice assessment and `auth.uid()` where:
     - `total > 0`;
     - `score`/`total` are valid;
     - every question in the practice assessment has a corresponding `student_answers` row for that submission.
   - No score threshold is required (approved default).
   - Any qualifying attempt qualifies; retries cannot duplicate XP because XP idempotency is independent.

The helpers return only booleans/access decisions; they never expose intervention rationale, student data, or answer keys.

### F4.2 Student assessment and question RLS

Replace the single published/lesson policy for students with per-kind behavior:

- challenge: existing policy.
- practice/follow-up: require `can_access_activity(id)`.

Apply the same split to question RLS (`can_access_activity(assessment_id)`), otherwise question rows leak even if the assessment row is filtered. Direct REST reads must return zero rows for unassigned/wrong-class/pre-completion follow-up.

### F4.3 Submission RPC

Update `submit_challenge`:

- Resolve assessment kind + intervention.
- Reject practice/follow-up unless `can_access_activity(p_assessment)` is true.
- For follow-up, re-check `practice_completed`.
- Preserve existing published/student/membership/answer-validation and XP idempotency.
- A direct REST/RPC attempt before practice completion must fail and roll back; it cannot rely on UI hiding.

### F4.4 Class-wide vs per-student

- Class-wide: `scope='class'`, `student_id IS NULL`; all current members of the intervention classroom with the assigned lesson may access.
- Per-student: `scope='student'`, `student_id=<target>`; only that student may access; teacher must validate target membership.
- A multi-class student sees only activities from interventions whose scope/classroom conditions are satisfied; no global “student can see all practice for lesson” rule remains.

## F5. Final M3 contract

Mandatory order:

1. Generate draft plan + practice/follow-up questions; assessments remain draft, intervention draft.
2. Teacher reviews/edits questions and plan; review stores `reviewed_by`, `reviewed_at`, `reviewed_revision`.
3. Teacher approves the intervention; approval requires a current review marker and complete question/key sets.
4. Teacher assigns/publishes; assignment atomically verifies approved + reviewed, publishes both activities, and marks intervention assigned.
5. Student completes practice with a valid graded submission.
6. Follow-up becomes visible only after `practice_completed`.

No generated question is visible before teacher approval and assignment. Any question/plan edit clears review and returns the intervention to draft/review-required.

Database enforcement (M1-B/E):
- Add a trigger/RPC so intervention status cannot become approved/assigned without a current review marker.
- Add a trigger/RPC so practice/follow-up assessments cannot transition to published unless the linked intervention is approved (assignment) and reviewed.
- Server actions use the transition RPCs; direct teacher table updates that bypass review are rejected or must be removed by grants.
- Existing challenge approval/publishing flow is unchanged.

## F6. Testing and rollout plan

### Unit
- Access helper truth table: challenge vs practice vs follow-up; class vs student scope; member/non-member; assigned/unassigned; completed/not completed.
- Completion predicate: valid full submission; invalid/incomplete/rolled-back; multiple attempts; no score threshold.
- Multiple assessments per lesson/intervention; partial unique constraints.

### Integration (local DB, transactional fixtures)
- Two classrooms share a lesson: class A/B practice and follow-up isolated; direct assessment/question reads and RPC submissions.
- Two objectives in one classroom: separate intervention-owned variants; no overwrite.
- Two interventions same lesson: prior questions/keys/submissions preserved.
- Student in multiple classrooms: sees only applicable activities.
- Unauthorized teacher/student: cannot create/assign/read.
- Follow-up before practice: rejected; after valid practice: accepted.
- Duplicate submissions/repeated unlock: XP exactly once; completion stable.
- M3: unreviewed intervention cannot publish/assign; reviewed can.

### Migration
- Preflight counts and ambiguous/orphan checks.
- Backfill validation queries; rollback rehearsal on disposable local DB.
- Post-migration integrity: constraints/indexes, no null practice/followup intervention ownership, no cross-kind links, no data loss.
- Ledger unchanged except approved migration; no 020 application.

### Runtime
- Local-only E2E with teacher + two students/classes; cleanup; baseline counts; direct REST/RPC negative checks.

## F7. Implementation task breakdown

### M1-B1 — Additive ownership + backfill (migration)
Prerequisites: M1-A approval. Add `intervention_id`, review fields, backfill/preflight; no uniqueness drop yet.
Acceptance: all existing practice/follow-up rows uniquely owned or migration aborts; no challenge ownership; no app behavior change.
Files: new migration, verification SQL script.
Tests: migration preflight/backfill/rollback on local disposable DB.

### M1-B2 — Uniqueness, constraints, helpers, RLS
Prerequisites: M1-B1 validated; M1-C ready to ship atomically.
Drop old unique, add partial uniques/checks/FKs, helpers, policies, `submit_challenge` guard.
Acceptance: constraint tests; direct REST/RPC denial; no existing challenge regression; migration and app switch coordinated.
Files: migration, policy/function SQL, verification scripts.

### M1-C — Safe intervention-owned creation
Prerequisites: M1-B1; B2 coordinated.
Rewrite `runInterventionCreation`:
- create draft intervention first (null FKs),
- create assessments with `intervention_id` (no upsert across interventions),
- no delete of prior intervention questions,
- link FKs transactionally,
- remain draft/unreviewed,
- failure cleanup/audit.
Files: `interventions-core.ts`, actions, tests.
Acceptance: multiple interventions same lesson coexist; no prior data loss; generated activities unpublished.

### M1-E — M3 review/approval/assignment
Prerequisites: M1-C and B2.
Add plan/question review, reviewed marker invalidation on edits, approval/assignment RPCs, publish atomically, direct REST review bypass blocked.
Files: intervention review UI/components, actions, migration helpers from B1/B2, tests.
Acceptance: no student visibility before reviewed+approved+assigned; editing clears review.

### M1-D — Access and ordering enforcement
Prerequisites: B2; M1-E for end-to-end visibility.
Student quest query uses accessible practice/follow-up only; follow-up gate at query + RLS + RPC; direct URL handled honestly.
Files: student quest/page data layer, RLS helpers/policies, `submit_challenge`, tests.
Acceptance: tests in F6 pass; no UI-only gate.

### M1-F — Student experience, rollout, runtime verification
Prerequisites: D+E.
Student activity rendering, neutral copy, progress; runtime E2E cross-class/multi-class; cleanup; baseline/ledger integrity; feature rollout/rollback plan.
Files: student quest components, scripts, docs.
Acceptance: runtime RLS and lifecycle pass; migration/ledger safe; no XP regression.

## F8. Rollout ordering and risks

Recommended order: **M1-B1 → M1-C → M1-E → M1-D → M1-F**, with B2 schema/policy changes shipped atomically with M1-C (because the old application's upsert requires the old unique constraint). Do not apply B2 alone against the old app.

Key risks:
- Completion policy decision (approved default: any valid complete submission; no score threshold).
- M3 review cannot be only UI; transition/database enforcement required.
- Overwriting existing practice/follow-up remains forbidden.
- Legacy orphan/ambiguous rows must block migration until manually resolved.
- XP semantics for practice/follow-up remain unchanged and are not a gate.
- Multi-class students may legitimately see multiple class-scoped interventions; each must be attributed correctly.
- Rollback after multiple variants exist is not a simple constraint restore.

## F9. Readiness

Design A is finalized at the architecture level. Implementation is **not authorized**. Required approvals: completion policy (documented default), migration/backfill/rollback, M3 sequencing, and B2/M1-C atomic rollout.