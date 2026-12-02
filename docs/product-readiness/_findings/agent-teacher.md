# Teacher Experience & Academic Workflow Audit (Agent 2)

**Audit date:** 2026-11-14
**Auditor:** Agent 2 — Teacher Experience & Academic Workflow
**Mode:** Read-only source/RLS audit. One write only: this file.
**Repo state:** `c508013` (clean except pre-existing untracked/modified docs/assets noted by `git status`).
**AI mode in the working copy:** mock — `AI_PROVIDER` is commented out in `.env.local`; no live provider was called and no paid AI request was made.

---

## Scope note

This audit covers the teacher half of NABTA: teacher onboarding/workspace, class creation and join
codes, lesson material and AI lesson understanding, objective/challenge generation, the teacher
review-and-approval gate before publish, analytics/evidence honesty, interventions and follow-up
evaluation, and missing teacher controls or misleading analytics.

It deliberately does **not** audit the student world, XP/grading correctness, asset licensing,
prompt quality, or cross-teacher security (Agent 1 / Lead areas). Where a teacher defect has a
student-visible consequence, the student page was read only to confirm that consequence.

All runtime claims about Supabase/RLS behaviour are based on reading the SQL policies and the
query/action code. No authenticated teacher session, database, or browser was available in this
audit (see BLOCKED), so policy-level findings are labelled as such.

---

## Overall verdict

The teacher workflow is **implemented end to end but not ready to be trusted as an evidence
product**. The review/approval idea is real: AI objectives arrive unapproved, students only read
`approved = true` objectives, challenge approval then publishing is enforced in server actions, and
most aggregation is careful not to render thin evidence as a number.

What blocks readiness is a cluster of **P1** defects where the teacher-facing numbers and the
teacher-facing gates do not match what the system actually did:

1. The analytics dashboard cannot name a single student (profiles RLS has no teacher-read policy).
2. Classroom-level evidence is contaminated by students from **other classes** when one lesson is
   assigned to more than one class.
3. Interventions are stored per **lesson**, not per class, so one class's practice/follow-up is
   exposed to every class that has the lesson and a second intervention overwrites the first.
4. The before/after comparison **never runs the comparability check** that the docs, the smoke suite
   and the E2E runbook claim is protecting the teacher, so "Moved up" can be shown for two
   unmatched assessments.
5. Ordinary buttons ("Re-analyse lesson", "Regenerate challenges") silently delete approved
   objectives and every stored student answer for the assessment.

**P0 = 0. P1 = 12. P2 = 18. P3 = 9.** No defect found in this scope requires immediate shutdown; the
P1 set requires fixing (or an explicit "demo only" decision) before a school pilot.

---

## Severity / type legend

| Value | Meaning in this report |
|---|---|
| **P0** | Blocks any use, breaches data, or destroys data irrecoverably in normal use. |
| **P1** | Core teacher workflow produces wrong decisions or false evidence claims in ordinary use. Fix before pilot. |
| **P2** | Real defect/risk with a narrower trigger or a workaround; undermines trust if discovered. Fix before broad release. |
| **P3** | Polish, defence-in-depth, documentation, or low-impact honesty issue. |
| **CONFIRMED DEFECT** | The code/policy as written cannot do what it is presented as doing. |
| **POTENTIAL RISK** | A plausible path to failure that could not be exercised (needs live model/DB/session). |
| **MISSING FEATURE** | UI/product promises or obviously needs a control that does not exist. |
| **MISLEADING** | Copy, label or number overstates what the system knows or did. |
| **UNVERIFIED ASSUMPTION** | Depends on runtime state not provable from source in this audit. |

---

## Findings summary

| Severity | Count | IDs |
|---|---|---|
| P0 | 0 | — |
| P1 | 12 | T-01 … T-12 |
| P2 | 18 | T-13 … T-30 |
| P3 | 9 | T-31 … T-39 |

### Top risks (ordered)

1. **T-01** Students are anonymous in analytics — every row renders "Student".
2. **T-02** One lesson assigned to two classes contaminates each class's objective evidence.
3. **T-04** Practice/follow-up are lesson-scoped assessments, not class-scoped, so a class
   intervention leaks to other classes and collides with their interventions.
4. **T-07** The comparability module is dead code; the dashboard shows "Moved up/down" without any
   count/difficulty/duplicate-question check.
5. **T-09** "Regenerate challenges" cascade-deletes every student answer for that assessment.
6. **T-08** "Re-analyse lesson" deletes previously approved AI objectives and nulls every question's
   objective link.
7. **T-06** The studio's "Challenges" panel can show/approve/publish the practice or follow-up
   assessment instead of the challenge.
8. **T-03** Every "Create practice" button in a class always targets the class's first lesson.
9. **T-05** Practice and follow-up are published simultaneously; a student can take the
   "follow-up" before doing the practice.
10. **T-10** Intervention questions can never be reviewed before students see them, despite the
    success notice telling the teacher to review them.
11. **T-11** `/teacher/analytics` student accuracy and the activity chart include submissions from
    the student's other classes.
12. **T-12** Students are told "your teacher can see these questions" (companion), but no teacher
    surface reads `companion_messages`.

---

## Findings table

| ID | Sev | Type | Area | One-line finding | Key evidence |
|---|---|---|---|---|---|
| T-01 | P1 | CONFIRMED DEFECT | Analytics | Student names unavailable; all rows render "Student" | `src/app/teacher/analytics/page.tsx:69-74`, `src/lib/teacher/analytics.ts:244`, `supabase/migrations/202611010001_profiles.sql:18-21` |
| T-02 | P1 | CONFIRMED DEFECT | Analytics | Class evidence includes students from other classes sharing a lesson | `src/app/teacher/classrooms/[classroomId]/page.tsx:67-113`, `src/app/actions/analysis.ts:85-111`, `src/lib/learning/analysis.ts:173-205` |
| T-03 | P1 | CONFIRMED DEFECT | Interventions | Every practice form targets `lessons[0]`, not the objective's lesson | `src/app/teacher/classrooms/[classroomId]/page.tsx:356-372`, `src/app/actions/interventions.ts:41-51` |
| T-04 | P1 | CONFIRMED DEFECT | Interventions | Practice/follow-up are one-per-lesson, but interventions are class-scoped | `supabase/migrations/202611010009_stage8_interventions.sql:9-15`, `src/app/actions/interventions.ts:105-156,231-238` |
| T-05 | P1 | CONFIRMED DEFECT | Interventions | Practice and follow-up published together; no ordering gate | `src/app/actions/interventions.ts:231-238`, `src/app/student/quest/[assignmentId]/page.tsx:120-128,303-381` |
| T-06 | P1 | CONFIRMED DEFECT | Review gate | Studio maps every assessment kind to one lesson card; wrong assessment can be approved/published | `src/app/teacher/page.tsx:56-58,94-102,213-231`, `src/features/teacher-studio/components/AssessmentPanel.tsx:97-125` |
| T-07 | P1 | CONFIRMED DEFECT | Analytics | Comparability check never wired; movement claimed without compatibility | `src/lib/learning/compare.ts:44-47,79-122`, `src/lib/learning/comparability.ts:102` (unused), `docs/SMOKE_TEST_REPORT.md:21`, `docs/E2E_VERIFICATION.md:129-133` |
| T-08 | P1 | CONFIRMED DEFECT | Lesson review | Re-analysis deletes approved AI objectives and nulls question→objective links | `src/app/actions/lesson-objectives.ts:116-138`, `supabase/migrations/202611010005_stage5_challenges.sql:39` |
| T-09 | P1 | CONFIRMED DEFECT | Assessment | Regeneration deletes all questions → cascade-deletes student answers | `src/app/actions/assessments.ts:142-189`, `supabase/migrations/202611010006_stage6_study_quests.sql:22-33` |
| T-10 | P1 | CONFIRMED DEFECT | Interventions | Generated practice/follow-up questions are unreviewable despite notice | `src/app/actions/interventions.ts:172-175`, `src/app/teacher/classrooms/[classroomId]/page.tsx:349-421` |
| T-11 | P1 | CONFIRMED DEFECT | Analytics | Classroom-scoped student/activity metrics include other-class submissions | `src/app/teacher/analytics/page.tsx:128-157,176-189,219-226` |
| T-12 | P1 | CONFIRMED DEFECT | Safeguarding | Companion oversight policy exists, teacher UI does not | `supabase/migrations/202611010008_stage8_companion.sql:54-62`, `src/app/student/quest/[assignmentId]/page.tsx:256` |
| T-13 | P2 | CONFIRMED DEFECT | Review gate | `unpublishAssessment` sets any own assessment to `approved`, bypassing approval | `src/app/actions/assessments.ts:336-351` |
| T-14 | P2 | POTENTIAL RISK | Assessment | Approval does not verify answer keys/objective approval; keyless questions mis-grade | `src/app/actions/assessments.ts:282-309`, `supabase/migrations/202611010006_stage6_study_quests.sql:186-224` |
| T-15 | P2 | CONFIRMED DEFECT | Provenance | Saving an objective always relabels it "Teacher edit" | `src/app/actions/lesson-objectives.ts:167-177`, `src/features/teacher-studio/components/LessonObjectivesPanel.tsx:84-88` |
| T-16 | P2 | POTENTIAL RISK | Review gate | "Approve all" approves every unreviewed AI objective in one click | `src/features/teacher-studio/components/LessonObjectivesPanel.tsx:125-132`, `src/app/actions/lesson-objectives.ts:243-258` |
| T-17 | P2 | CONFIRMED DEFECT | Lesson AI | Mock analyser emits fraction objectives for non-fraction lessons; UI note implies lesson-derived | `src/lib/ai/mock-analyzer.ts:102-127`, `src/lib/ai/index.ts:126-134,156-164` |
| T-18 | P2 | CONFIRMED DEFECT | Lesson AI | Distractor option text can come from a different question | `src/lib/learning/analysis.ts:211-219`, `src/lib/ai/analysis-mock.ts:56-65` |
| T-19 | P2 | POTENTIAL RISK | Learning AI | Per-objective thin-evidence restraint and "must cite numbers" are prompt-only | `src/lib/ai/analysis.ts:118-134,183-188`, `scripts/ai/check_learning_analyst.cjs:110-117` |
| T-20 | P2 | CONFIRMED DEFECT | Interventions | Failed intervention generation writes no `agent_runs` row | `src/app/actions/interventions.ts:56-70,88-102`, `supabase/migrations/202611010008_stage8_companion.sql:9` |
| T-21 | P2 | CONFIRMED DEFECT | Classroom | Re-assigning the same lesson to the same class fails (upsert, no UPDATE policy) | `src/app/actions/learning.ts:67`, `supabase/migrations/202611010002_stage3_learning_core.sql:127-138` |
| T-22 | P2 | MISLEADING | Workspace | "Challenges awaiting action" counts practice/follow-up drafts | `src/app/teacher/page.tsx:125-127,162-169`, `src/app/actions/interventions.ts:105-156` |
| T-23 | P2 | MISSING FEATURE | Classroom | No edit/delete class, join-code rotation, roster names, or remove-student control | `supabase/migrations/202611010002_stage3_learning_core.sql:99-115`, no matching action in `src/app/actions/**` |
| T-24 | P2 | MISSING FEATURE | Lessons | Lesson can be created but never edited/deleted; assignment can never be removed | `src/app/actions/learning.ts:44-72` (insert only), `supabase/migrations/202611010002_stage3_learning_core.sql:117-138` |
| T-25 | P2 | POTENTIAL RISK | Robustness | Delete-then-insert sequences are non-atomic; failure loses prior reviewed state | `src/app/actions/lesson-objectives.ts:116-138`, `src/app/actions/assessments.ts:142-189`, `src/app/actions/interventions.ts:105-156` |
| T-26 | P2 | MISSING FEATURE | Onboarding | Teacher provisioning is manual SQL; un-promoted teacher silently becomes a student | `src/app/actions/auth.ts:49-60`, `supabase/migrations/202611010001_profiles.sql:5,29-52`, `README.md:22-26` |
| T-27 | P2 | MISSING FEATURE | Lesson AI | Analysis summary/concepts/uncertainties are generated, then discarded | `src/app/actions/lesson-objectives.ts:61-67,95-110`, `src/features/teacher-studio/components/LessonObjectivesPanel.tsx:65-76` |
| T-28 | P2 | MISLEADING | Docs/copy | Stale "assessments are a later stage" copy and README migration list that omits required migrations | `src/app/teacher/page.tsx:134-136`, `README.md:5,98-102`, `docs/DEPLOYMENT.md:60-72` |
| T-29 | P2 | MISLEADING | Analytics | Range/scope labels are inaccurate; footer overstates scope; intervention panel ignores range | `src/features/teacher-analytics/components/dashboard.tsx:128-181,529-535`, `src/app/teacher/analytics/page.tsx:298-321` |
| T-30 | P2 | MISSING FEATURE | Analytics | No per-student study/submission detail; `lastActivity` computed then never shown | `src/app/teacher/classrooms/[classroomId]/page.tsx:242-250`, `src/features/teacher-analytics/components/dashboard.tsx:358-395`, `src/lib/teacher/analytics.ts:217-252` |
| T-31 | P3 | POTENTIAL RISK | Analytics | Retakes are double-counted (documented; UI currently prevents retakes) | `docs/KNOWN_LIMITATIONS.md:95-116`, `src/app/student/quest/[assignmentId]/page.tsx:320-349` |
| T-32 | P3 | POTENTIAL RISK | Authz | Question edits/deletes/unpublish rely only on RLS; DB errors are flattened into generic messages | `src/app/actions/assessments.ts:232-279,336-351`, `docs/TEST_REPORT.md:178` |
| T-33 | P3 | POTENTIAL RISK | Robustness | Provider error `detail` is placed in a URL query string | `src/app/actions/lesson-objectives.ts:18-22,90`, `src/app/actions/assessments.ts:19-23,119`, `src/lib/ai/gemini.ts:134-135,167-180` |
| T-34 | P3 | MISSING FEATURE | Classroom | Join codes cannot be rotated; joins are unapproved and unlimited | `supabase/migrations/202611010002_stage3_learning_core.sql:15,140-169` |
| T-35 | P3 | MISSING FEATURE | Review UI | Review screens never show generated difficulty or answer-key presence; no student-view preview | `src/features/teacher-studio/components/AssessmentPanel.tsx:127-157`, `src/features/teacher-studio/components/QuestionEditor.tsx:55-152` |
| T-36 | P3 | MISSING FEATURE | Workspace | No notifications or alerts when students submit/are flagged; teacher must revisit analytics | no notification code in `src/**` (grep for notify/email/realtime returned nothing) |
| T-37 | P3 | MISLEADING | Micro-copy | "Lessons awaiting review" counts unassigned lessons; "Students joined" is places; 0/0 snapshot | `src/app/teacher/page.tsx:114-159`, `src/features/teacher-classroom/components/classroom-snapshot.tsx:56-65` |
| T-38 | P3 | IMPROVEMENT | Code health | Dead/duplicated code: unused comparability profiles, duplicated prompts, fabricated timestamps, class analysis attributed to lesson[0] | `src/app/teacher/classrooms/[classroomId]/page.tsx:74-83`, `src/lib/ai/prompts.ts:5-65` vs `src/lib/ai/http-analyzer.ts:13-23`, `src/app/actions/analysis.ts:134,178,200` |
| T-39 | P3 | MISSING FEATURE | Product | No analytics export, due dates, per-student intervention targeting, or intervention cancel/archive | `supabase/migrations/202611010009_stage8_interventions.sql:23-39`, `src/app/teacher/classrooms/[classroomId]/page.tsx:380-411` |

---

## Per-finding detail

### A. Teacher onboarding & workspace

#### T-01 — P1 — CONFIRMED DEFECT — Analytics cannot identify a single student

**Where:** `src/app/teacher/analytics/page.tsx:69-74` (profiles select), `src/lib/teacher/analytics.ts:240-252` (fallback `"Student"`), `src/app/teacher/classrooms/[classroomId]/page.tsx:115-119` (same for the class page), `supabase/migrations/202611010001_profiles.sql:18-21` (the only profiles SELECT policy).

**What happens:** The only policy on `public.profiles` is `"Users can read their own profile"` (`auth.uid() = id`). No migration adds a teacher-read-students policy (verified by grepping every `create policy` in `supabase/`). The analytics page loads `profiles` for the class's student ids, receives zero rows, and `studentInsights()` falls back to `profilesById.get(studentId) ?? "Student"`. The classroom page's `classroom_memberships … profiles(display_name)` embed is likewise null, so the AI fact sheet is built with every learner called "Student".

**Reproduction:** Sign in as a teacher whose class has students; open `/teacher/analytics`; the "Student insights" panel lists one row per enrolled student, all named "Student". The same happens on `/teacher/classrooms/<id>` where member names feed the fact sheet.

**Role:** Teacher (student names are also hidden from the class roster, because no roster exists — T-23).

**Impact:** The teacher's core triage action — "which student needs support?" — cannot be performed. The dashboard computes "Needs support" but gives no way to identify who. This is a launch blocker for the analytics story, and it also degrades AI interpretation (the model is told the class is made of "Student").

**Fix:** Add a narrow `SECURITY DEFINER` helper (e.g. `public.teaches_student(uuid)` mirroring `teaches_classroom`) and a SELECT policy on `profiles` for a teacher where the target student is a member of one of the teacher's classrooms (`id` in `classroom_memberships.student_id` where `public.teaches_classroom(classroom_id)`). Do **not** widen to all students. Then add tests for the positive case (own students visible) and negative case (another teacher's student returns zero rows).

**Test:** SQL/JWT test: teacher A selects the profile of a student in A's class (1 row) and of a student only in teacher B's class (0 rows); repeat for the embedded membership join. Extend `AUTH-01`-style tests in `scripts/smoke/run.mjs`.

#### T-26 — P2 — MISSING FEATURE — Teacher provisioning and first-run onboarding are manual SQL

**Where:** `supabase/migrations/202611010001_profiles.sql:5` (role defaults to `student`), `:29-52` (trigger always inserts `student`), `src/app/actions/auth.ts:49-60` (sign-in redirects by role, no teacher-specific message), `README.md:22-26` (promote with a hand-written UPDATE), `docs/E2E_VERIFICATION.md:12` (same instruction).

**What happens:** There is no sign-up, no invite flow, no admin surface, and no server action anywhere that sets `role = 'teacher'`. An account created through Supabase Auth is a student until an operator runs SQL. If the operator forgets, the person signs in and is silently routed to `/student` by `auth.ts:60` rather than being told the account is not provisioned. The generic failure copy "Your account is not ready. Ask your teacher for help." (`auth.ts:57`) is also aimed at students.

**Reproduction:** Create a Supabase auth user, sign in, observe `/student`; the only fix is the manual SQL in the README.

**Role:** Teacher / operator.

**Impact:** Every teacher demo or pilot depends on a manual, undocumented-in-product database step. A missed step looks like a product bug ("my teacher account is a student account"). There is also no way for a teacher to edit their display name (the update grant exists but no action/UI calls it).

**Fix:** Provide a documented, auditable provisioning path (SQL function or script) and have sign-in detect an unprovisioned teacher (e.g. an `invited_teacher` invitation table) and show a clear message. At minimum, surface the SQL in `docs/DEPLOYMENT.md` and add an operator checklist item. Add a small teacher profile edit action.

**Test:** Provisioning script test; sign-in as unprovisioned account shows an explicit error, not the student world.

#### T-28 — P2 — MISLEADING — Stale copy and a README that would produce a broken teacher deploy

**Where:** `src/app/teacher/page.tsx:134-136` ("…then approve what students will actually see. **Assessments are a later stage.**" — while the Challenges panel renders directly below), `README.md:5` ("Classroom lessons, assessments, AI workflows … are not implemented yet"), `README.md:98-102` (migration list stops at stage 6), `docs/DEPLOYMENT.md:60-72` (correct list incl. 0007–0015).

**What happens:** The studio copy contradicts its own UI, and the root README's migration list omits migrations that the current teacher code needs:

| Needed by teacher code | Migration |
|---|---|
| `assessments.kind`, `unique(lesson_id, kind)`, `interventions` | `202611010009` |
| `questions.difficulty`, `interventions.scope` | `202611010010` |
| `classrooms.grade_level/subject/curriculum` (inserted by `createClassroom`) | `202611010012` |
| RLS fixes without which students cannot read lessons / objectives leak | `202611010011`, `202611010013` |

A fresh deploy following README §Migrations would make `createClassroom` fail (unknown column `grade_level`), `generateChallenges` fail (unknown column `difficulty`), and `createIntervention` fail (unknown column `scope`).

**Reproduction:** Follow README migration instructions on a fresh Supabase project, then create a class — the insert in `src/app/actions/learning.ts:32-38` includes columns that do not exist.

**Role:** Teacher / operator.

**Impact:** Deployment-time failure of the entire teacher studio, presented as a generic "We could not create that class" error.

**Fix:** Replace the README migration section with a pointer to `docs/DEPLOYMENT.md` (`ALL_MIGRATIONS.sql` for fresh, `PENDING_MIGRATIONS.sql` for existing) and fix the studio sentence. Add a startup/health check that verifies required columns/tables and reports them.

**Test:** `docs/DEPLOYMENT.md` dry-run on a fresh database, then create class → lesson → objective → challenge.

#### T-37 — P3 — MISLEADING — Small metrics that overstate or mislabel

- **"Students joined"** (`src/app/teacher/page.tsx:145-149`) is the sum of per-class membership counts (places), not unique students. The source comment admits it (`:116-120`) and the sub-label says "student places", but the headline KPI says "Students joined". A student in two classes is counted twice.
- **"Lessons awaiting review"** (`:121-124,150-154`) counts every lesson with zero approved objectives, including lessons never assigned to any class, so "Needs attention" can display work that no student is waiting for.
- **Classroom snapshot 0/0** (`src/features/teacher-classroom/components/classroom-snapshot.tsx:56-65`) shows "0 / 0" with "Approved objectives with fewer than 3 answers" instead of "No approved objectives yet".

**Fix:** Label the KPI "Student enrolments (places)" or compute DISTINCT students; scope "awaiting review" to assigned lessons; replace 0/0 with an empty-state sentence.

**Test:** Teacher with one student in two classes sees 1 student / 2 places; lesson with no assignment does not appear in "Needs attention".

---

### B. Classroom management

#### T-23 — P2 — MISSING FEATURE — Classroom lifecycle and roster controls are absent

**Where:** RLS allows class update/delete and membership insert/delete (`supabase/migrations/202611010002_stage3_learning_core.sql:99-115`), but the only classroom server actions are `createClassroom` and `joinClassroom` (`src/app/actions/learning.ts:16-82`). Grep of `src/app/actions/**` shows no update/delete for classrooms or memberships. The only class-level read of members is a count (`src/app/teacher/page.tsx:38`) and a count-only membership query (`src/app/teacher/classrooms/[classroomId]/page.tsx:115-119`).

**What happens:** A teacher can create a class but cannot:
- fix a typo in the class name, grade, subject or curriculum (which are then frozen into every AI prompt via `contextFromClassroom`);
- delete or archive a class;
- rotate the join code after it leaks to a group chat;
- see a roster of student names (blocked further by T-01);
- remove a student who joined the wrong class;
- see which students joined when.

**Reproduction:** Try to edit a class name or remove a student from a class card — no control exists; the membership RLS delete policy has no caller.

**Role:** Teacher.

**Impact:** Real classroom administration is impossible. Wrong education context permanently degrades the AI experience for that class; a mis-shared join code cannot be revoked; a wrong student cannot be removed.

**Fix:** Add server actions for `updateClassroom`, `deleteClassroom` (or archive flag), `rotateJoinCode`, `removeClassroomMember`, and a roster section (name, joined_at, studied/submitted counts). All must re-check `requireActionRole("teacher")` and `.eq("teacher_id", user.id)`.

**Test:** Each action rejects a non-owner class; renamed class appears on the student side; removed student no longer sees the class's lessons; rotated code invalidates the old one.

#### T-34 — P3 — MISSING FEATURE — Join codes are permanent and joins are unmoderated

**Where:** `supabase/migrations/202611010002_stage3_learning_core.sql:15` (join code generated once, unique), `:140-169` (`join_classroom_by_code` inserts membership with no teacher confirmation, no attempt limit).

**What happens:** Anyone holding a 6-character code can join (the function only checks that the account is a student). There is no rate limiting, no expiry, no rotation, no teacher notification, and no approval step. This is a normal primary-school design, but it is undocumented as a choice and there is no mitigation if a code spreads.

**Impact:** Accidental or intentional class-hopping; a teacher cannot tell whether the roster is authentic.

**Fix:** Add rotate/expire plus join-approval (or at minimum a "pending" list); log joins; rate-limit the RPC.

**Test:** Student with an old code fails after rotation; join attempts are rate-limited; teacher sees new joins.

#### T-21 — P2 — CONFIRMED DEFECT — Assigning the same lesson to the same class twice errors

**Where:** `src/app/actions/learning.ts:67` (`.upsert({lesson_id, classroom_id}, {onConflict:"lesson_id,classroom_id"})`); `supabase/migrations/202611010002_stage3_learning_core.sql:127-138` defines only SELECT, INSERT and DELETE policies on `lesson_assignments` — **no UPDATE policy**.

**What happens:** Supabase's upsert sends an INSERT; on conflict it performs an UPDATE. With no UPDATE policy, RLS denies the update, so a repeated "Assign to class" for the same pair returns an error and the action shows the generic "We could not assign that lesson. Please try again." The teacher cannot tell that the assignment already existed.

**Reproduction:** Assign lesson L to class C; assign it again; observe the error.

**Role:** Teacher.

**Impact:** Repeated clicks look like a failure; there is no idempotent assign path; the same pattern is a silent trap for future actions using upsert on this table.

**Fix:** Either add an UPDATE policy for assignments (`using (public.teaches_classroom(classroom_id)) with check (public.teaches_classroom(classroom_id))`) or replace upsert with `insert … on conflict do nothing` semantics (handle the unique violation as success), and show "Already assigned" instead of an error.

**Test:** Assign twice; second call returns success/notice and leaves exactly one row.

#### T-24 — P2 — MISSING FEATURE — Lessons and assignments have no lifecycle

**Where:** `src/app/actions/learning.ts:44-72` only inserts lessons and assignments; no `updateLesson`, `deleteLesson`, `deleteAssignment` exists anywhere in `src/app/actions/**`. RLS would allow them (`supabase/migrations/202611010002_stage3_learning_core.sql:117-138`).

**What happens:** A saved lesson's title, content or objective note can never be corrected or removed. Once a lesson is assigned to a class it is visible to students immediately, and there is no "unassign" control. There is also no view of "which classes is this lesson assigned to" — the studio only shows a per-class assign select.

**Reproduction:** Save a lesson with a typo, then look for an edit control — none. Assign to the wrong class — no undo.

**Role:** Teacher.

**Impact:** Content errors are unfixable except by creating a new lesson and abandoning the old one (which students already see); mis-assignment cannot be reversed. For a teacher-authored-content product this is a basic gap.

**Fix:** Add `updateLesson`, `deleteLesson` (guard: block/confirm if assigned), `unassignLesson`, and render the lesson's current assignments on the teaching card. Use ordering/confirmation because unassigning removes student visibility.

**Test:** Edit lesson content → student quest reflects it; unassign → lesson disappears from student home and the class page, but historical submissions remain.

---

### C. Lesson material creation and AI lesson understanding

#### T-17 — P2 — CONFIRMED DEFECT — The mock analyser is not "honest" for non-fraction lessons

**Where:** `src/lib/ai/mock-analyzer.ts:20-87` (all rules are fraction rules), `:119-127` (`matched.length >= 2 ? matched : RULES.slice(0, 3)` — for any unrecognised lesson it returns the first three **fraction** objectives), `src/lib/ai/index.ts:126-134` (mock note says "results come from fixed rules over the lesson text rather than from a model"), `src/lib/ai/index.ts:156-164` (challenge mock adds "Only fraction lessons are supported", lesson analyser does not).

**What happens:** With no provider configured (the current state), pointing "Analyse lesson" at a science lesson produces objectives about fractions, each with an `evidence` quote copied from the science text. The UI badge only says "Mock mode" with the generic note. The challenge generator, by contrast, refuses with an explicit message (`src/lib/ai/challenge-mock.ts:143-148`). `docs/KNOWN_LIMITATIONS.md:29-31` calls this "visibly wrong, and a fair demonstration of why the mock is not AI", and `docs/E2E_VERIFICATION.md:88-90` tells the verifier that fractions on a science lesson are "the mock being honest about its limits" — but the product surface does not say that; it says the results come from the lesson text.

**Reproduction:** In mock mode, create a Food chains lesson (>120 chars), click Analyse lesson; objectives mention fractions/denominators with evidence quotes about food chains.

**Role:** Teacher (demo/pilot).

**Impact:** The default configuration produces false pedagogical content that a teacher could approve (a single checkbox) and show to students. The UI's explanation of why is inaccurate.

**Fix:** Make the mock analyser refuse unsupported topics like the challenge mock does, or restrict output to genuinely derived generic objectives and say "mock supports fraction lessons only". Change the setup note to state the subject limitation. Keep the demo easy: ship a seeded fraction lesson.

**Test:** Non-fraction lesson in mock mode returns the explicit "only fraction lessons" error; fraction lesson still returns 3–6 objectives; UI note contains the limitation.

#### T-27 — P2 — MISSING FEATURE — The analyser's caveats are thrown away

**Where:** `src/lib/ai/schema.ts:13-18` (`summary`, `concepts`, `uncertainties` are required model output), `src/app/actions/lesson-objectives.ts:61-67,95-110` (only `run.analysis.objectives` is written; `agent_runs` stores provider/model/duration/count/error), `src/features/teacher-studio/components/LessonObjectivesPanel.tsx:65-76` (only the last-run metadata is rendered).

**What happens:** The prompt explicitly asks the model to list missing information in `uncertainties` "instead of inventing it" (`src/lib/ai/prompts.ts:13`), but neither the summary, the concepts, nor the uncertainties are persisted or shown. A teacher reviewing AI objectives sees draft statements and quoted evidence only — the model's own honesty cues are discarded.

**Reproduction:** Run an analysis in mock mode on a lesson missing a diagram; `CORE_UNCERTAINTIES` produces notes (`mock-analyzer.ts:89-93,130`), but nothing in the panel displays them.

**Role:** Teacher.

**Impact:** The teacher review is less informed than the AI layer intended; weak objectives have no warning attached.

**Fix:** Persist the full validated analysis (e.g. a `lesson_analyses` table like `learning_analyses`, or a JSON column on `agent_runs`), and render summary/concepts/uncertainties in the objectives panel next to the drafts. Add the uncertainties to the run detail.

**Test:** Analyser output containing an uncertainty is visible in the panel; run record contains the caveats.

#### T-08 — P1 — CONFIRMED DEFECT — Re-analysis silently removes approved objectives and breaks assessment linkage

**Where:** `src/app/actions/lesson-objectives.ts:116-137` deletes every `lesson_objectives` row for the lesson with `source = 'ai'`, then inserts new unapproved ones; `supabase/migrations/202611010004_stage4_ai_lesson_understanding.sql:65-72` (objective ownership), `supabase/migrations/202611010005_stage5_challenges.sql:39` (`questions.objective_id … on delete set null`).

**What happens:** A normal "Re-analyse lesson" click:
1. deletes all AI-source objectives — including any the teacher already approved (approval does not change `source` unless the teacher saves the objective, which flips it to `teacher`);
2. students therefore immediately stop seeing those applied objectives (RLS requires `approved = true`);
3. every question in an existing assessment that referenced those objectives has `objective_id` set to NULL, so objective-level evidence silently stops counting those answers. Regenerating challenges is the only way to re-link, and that wipes the answers (T-09).

**Reproduction:** Approve two AI objectives; generate and publish a challenge; have a student answer; run "Re-analyse lesson"; observe the objectives are back to unapproved drafts and the objective evidence/accuracy disappears.

**Role:** Teacher, student.

**Impact:** An ordinary re-run silently unpublishes learning goals and destroys the measurement link for existing assessment data. Nothing warns the teacher; the notice only says objectives were generated.

**Fix:** Do not delete approved objectives on re-analysis — keep them, insert new drafts alongside, and let the teacher retire explicitly (or require a confirm that lists affected approved objectives). Add a guard around deleting objectives that are referenced by questions (`select … where objective_id = any(…)`), and warn/migrate linkage. Add a test for re-analysis after approval.

**Test:** Approve → generate → re-analyse: approved objectives remain, question `objective_id` values remain, student objective list unchanged, new drafts appear.

#### T-38 — P3 — IMPROVEMENT — Dead/duplicated AI plumbing

- `src/app/teacher/classrooms/[classroomId]/page.tsx:74-83` builds `questionProfiles` (including `difficulty`) and never reads it — the leftover of the comparability wiring (T-07).
- `src/lib/ai/prompts.ts:5-65` duplicates prompts that are also embedded in `src/lib/ai/http-analyzer.ts:13-23` and `src/lib/ai/challenge-http.ts:6-19`; a pedagogy change must be made in two places (they already differ: the HTTP challenge prompt adds difficulty/avoidPrompts instructions).
- `src/app/teacher/classrooms/[classroomId]/page.tsx:109` and `src/app/actions/analysis.ts:134` fabricate `submittedAt` as "now"; no current logic reads it, but any future ordering by submission time would be wrong.
- `src/app/actions/analysis.ts:178,200` attributes the class-wide learning analysis to `lessonIds[0]`, so the audit row names an arbitrary lesson.

**Fix:** Delete `questionProfiles` or wire it (T-07); make `prompts.ts` the single source and import it in both HTTP adapters; pass the real `submitted_at`; store `lesson_id = NULL` for class-level analyses (the column is nullable) or add a join table.

**Test:** `grep` gate for duplicated prompt text; analysis row `lesson_id` is null for class-level runs.

---

### D. Assessment generation (objectives → questions)

#### T-14 — P2 — POTENTIAL RISK — Approval does not verify answer keys, and grading silently drops keyless questions

**Where:** `src/app/actions/assessments.ts:282-309` (approve checks only that `questions.count > 0`, not that every question has an `answer_keys` row, nor that its objective is approved), `supabase/migrations/202611010006_stage6_study_quests.sql:186-224` (`v_total` counts **all** questions; the grading loop is an INNER JOIN to `answer_keys`, so a question without a key is neither graded nor required but still counted in the denominator).

**What happens:** A question can exist without an answer key when generation fails part-way (the action deletes the old questions first and inserts questions/keys one at a time; any failure redirects, leaving a partial set — see T-25). The teacher can then approve the residual set (≥1 question) and publish it. Students answer every rendered question (the student page requires all radios), but `submit_challenge` skips keyless questions: `total` is inflated, the score can never reach total, XP is lower than it should be, and the result screen shows no answer for the keyless item. `docs/SMOKE_TEST_REPORT.md:39` records DB-06 ("Every question has an answer key") as **NOT VERIFIED** — this is exactly that gap.

**Reproduction (static/likely):** Make the answer-key insert fail once (e.g. temporary permission/space issue) during generation, approve the partially built set, publish, submit — observe `score < total` even when every displayed question was answered correctly and the per-question "Correct answer" is "—" for the keyless one.

**Role:** Teacher, student.

**Impact:** Silent mis-grading and mislabelled evidence for the affected assessment; approval looks like a safety gate but is only a row count.

**Fix:** In `approveAssessment`, select the questions and assert every one has an answer key and an approved objective before flipping status; expose "N questions missing an answer key" in the panel. Better: create the whole assessment in one Postgres RPC/transaction. Add a DB invariant test (DB-06) that counts questions vs keys.

**Test:** Assessment with a question lacking a key cannot be approved; DB-06 query returns 0 mismatches.

#### T-18 — P2 — CONFIRMED DEFECT — The "most-chosen wrong answer" can name a different question's option

**Where:** `src/lib/learning/analysis.ts:207-232`, distractor block `:211-219`: the per-objective aggregation stores only the choice index, then pulls option text from `input.questions.find((question) => question.objectiveId === objective.id)?.options` — the first question of that objective, not the question that produced the wrong choice. The mock analyst then quotes it (`src/lib/ai/analysis-mock.ts:56-65`): "The wrong answer chosen most often was …".

**What happens:** When one objective has several questions with different option lists, the quoted distractor can be the text at that index of a *different* question — a factually wrong evidence sentence shown to the teacher and fed to the live model's fact sheet (`src/lib/ai/analysis.ts:138-177`).

**Reproduction:** Objective with Q1 options [A,B,C], Q2 options [D,E,F]; students most often pick index 1 on Q2; the observation cites "E" from Q1 or similar.

**Role:** Teacher.

**Impact:** Misleads the teacher about the misconception; violates the "every observation cites the numbers/stated option" promise.

**Fix:** Track wrong answers per question (`{questionId, choiceIndex}`) in `buildAnalysisFacts` and resolve the option text from that question; include the question prompt/id in the fact. Add a unit test with two questions sharing an objective.

**Test:** Two-question objective fixture asserts the distractor text comes from the question where the wrong choice occurred.

#### T-19 — P2 — POTENTIAL RISK — The live analyst validator does not enforce the evidence rules it documents

**Where:** `src/lib/ai/analysis.ts:118-134` — the validator only rejects unknown `objectiveId`s, unknown `questionId`s, and a false `insufficientEvidence` flag when the **class-level** state is not usable. The prompt's rules ("if an objective's evidence state is not 'usable', you may only report it as needing more evidence", "Every observation MUST cite the numbers") at `:183-188` are not checked. `scripts/ai/check_learning_analyst.cjs:110-117` claims "an observation without cited numbers must be rejected" but only tests an empty `evidence` string, which fails the `min(5)` schema rule, not the citation rule.

**What happens:** A live model can label a 1-answer objective as a "gap"/"strength" with `evidence: "the answers suggest weakness"` and pass validation as long as the class-level flag is honest. `src/lib/ai/analysis-live.ts:15-20` claims the validator includes "the rule that thin facts cannot be presented as conclusions" — it does, but only at class level.

**Reproduction (needs live provider):** Return a valid-schema observation with `kind: "gap"` for an objective with `evidenceState: "insufficient"` and an `evidence` string with no digits; `parseObservations` accepts it today (per-objective state is available in `facts.objectives` but unused).

**Role:** Teacher (the interpretation is teacher-facing).

**Impact:** The honesty guarantee on the most consequential surface (AI interpretation of children's answers) is prompt-level only in live mode.

**Fix:** Extend `parseObservations` with two checks: (a) for each observation whose `objectiveId` maps to a fact with `evidenceState !== "usable"`, require `kind === "insufficient"`; (b) require `evidence` to contain a digit or a copied count. Add tests for both.

**Test:** Unit tests in `check_learning_analyst.cjs` that reject a non-`insufficient` observation on a thin objective and require numeric evidence.

#### T-09 — P1 — CONFIRMED DEFECT — Regeneration deletes every student answer for the assessment

**Where:** `src/app/actions/assessments.ts:142-189` (upsert assessment, then `questions.delete()`, then re-insert), `supabase/migrations/202611010006_stage6_study_quests.sql:22-33` (`student_answers.question_id … on delete cascade`), `src/features/teacher-studio/components/AssessmentPanel.tsx:71-81` ("Regenerate challenges" is a plain submit, no confirmation).

**What happens:** An ordinary "Regenerate challenges" click after students have answered deletes all questions, which cascades to `student_answers` and `answer_keys`. `submissions` rows (score/total/XP) survive, because they reference the assessment, not the questions. The effect is a visibly contradictory dashboard: 100% completion (submission pairs still match) with "No evidence yet"/n=0 objective accuracy (all answers gone). Historical per-question feedback is destroyed irreversibly; the run is not versioned.

**Reproduction:** Publish a challenge, have a student submit; click "Regenerate challenges"; open analytics: completion unchanged, objective evidence disappears and the student's per-question review is empty.

**Role:** Teacher, student.

**Impact:** Destroys the evidence base of the product in one click, with no warning. This is the most damaging ordinary-use action found in the teacher scope.

**Fix (minimum):** Block regeneration when submissions exist, or require an explicit destructive confirmation naming the answer count; add a soft-versioning scheme (`assessments.version` or archive questions instead of deleting) so answers stay linked. **Do not** ship "Regenerate" unguarded.

**Test:** With a submitted assessment, regeneration asks for confirmation and refuses/cancels; archive path keeps `student_answers` and analytics stable.

#### T-25 — P2 — POTENTIAL RISK — Multi-step writes are non-atomic and can leave misleading partial state

**Where:** `src/app/actions/lesson-objectives.ts:116-138` (delete AI objectives, insert new), `src/app/actions/assessments.ts:142-189` (upsert → delete questions → insert questions+keys in a loop), `src/app/actions/interventions.ts:105-156` (upsert → delete questions → insert loop for practice and then follow-up).

**What happens:** The Supabase JS client issues independent HTTP requests; there is no transaction. A failure at any step redirects with an error but the earlier steps have already committed. Concrete consequences:
- re-analysis failure after delete → previous approved objectives are gone (T-08);
- generation failure after upsert+delete → assessment left draft with partial or zero questions (feeds T-14 and the empty-published-challenge denominator issue in T-13);
- intervention failure between practice and follow-up → orphan draft practice assessment with no intervention.

**Reproduction (needs fault injection):** Revoke INSERT on `answer_keys` for the session during generation; observe partial question set and generic error.

**Role:** Teacher, student, operator.

**Impact:** Unpredictable half-applied teacher state; hard for a teacher or support to diagnose; some partial states are student-visible after a later approve.

**Fix:** Move each multi-step write into one `SECURITY DEFINER` Postgres function (RPC) per operation, so it commits or rolls back atomically, mirroring the existing `submit_challenge` pattern. At minimum, write to temp/`draft` versions and swap only on full success.

**Test:** Fault-injected failure leaves the previous assessment/objectives intact; DB check for zero partial states.

---

### E. Teacher review & approval before publish — direct answer

**Is there an approval gate? Does publishing require approved objectives/questions?**

**Objectives: yes, a real gate.** Students can only SELECT objectives where `approved = true` for lessons assigned to their class (`supabase/migrations/202611010013_fix_correlated_policies.sql:176-188`). Approval is per-objective and persisted. Gaps: bulk "Approve all", provenance relabel (T-15/T-16), and re-analysis deletes approved AI objectives (T-08).

**Challenges: yes, a server-enforced state machine, thinner than the copy claims.** `generateChallenges` refuses without ≥1 approved objective (`src/app/actions/assessments.ts:61-72`); `approveAssessment` requires ≥1 question and sets `approved`; `publishAssessment` requires `status = 'approved'` (`:311-334`); any question edit/deletion resets to `draft` (`:29-38`). This is enforced in the action, not the UI — good. Gaps: no per-question review record, no answer-key completeness check (T-14), approve/publish can act on the wrong assessment kind in the studio panel (T-06), `unpublishAssessment` can move a draft straight to `approved` (T-13), and regeneration destroys the evidence behind an approved set (T-09).

**Lessons: no gate.** Lesson text is teacher-authored; assigning a lesson makes its content immediately visible to students via `Students can read assigned lessons` (`supabase/migrations/202611010011_fix_student_lessons_policy.sql:25-33`). That is defensible, but the studio sentence "then approve what students will actually see" (`src/app/teacher/page.tsx:134-136`) overstates the gate: unapproved AI objectives are hidden, but the raw lesson material is not.

**Interventions: gate exists, review does not.** `approved` is required before `assigned` (`src/app/actions/interventions.ts:213-229`), and assignment publishes practice + follow-up. But the teacher is never shown the generated practice/follow-up questions before assigning (T-10), and both are published simultaneously (T-05).

#### T-13 — P2 — CONFIRMED DEFECT — Unpublish bypasses the approval transition

**Where:** `src/app/actions/assessments.ts:336-351`: no status precondition, no `teacher_id` filter in the update; it unconditionally sets `status: "approved", published_at: null`.

**What happens:** Posting the form action for any of the teacher's own assessments — including a **draft** that was never approved, or an empty one — sets it to `approved`. A following "Publish" then succeeds. This directly contradicts the comment on `publishAssessment` ("status transitions are enforced here, not in the UI"). Ownership is still protected by the assessments RLS UPDATE policy, so this is a self-service gate bypass rather than a cross-tenant issue. An empty assessment becoming published also creates a challenge opportunity that can never be completed, permanently lowering completion percentages (`src/lib/teacher/analytics.ts:99-110` counts every published challenge regardless of question count).

**Reproduction:** As the teacher, POST `unpublishAssessment` with a draft assessment id, then `publishAssessment`; observe `draft → approved → published` with no approval step.

**Role:** Teacher.

**Impact:** The approval gate is bypassable; a zero-question published challenge corrupts completion statistics.

**Fix:** Add `if (!assessment || assessment.teacher_id !== user.id)` and require `status === 'published'` before unpublishing (draft/approved should be a no-op error). Add a question-count check in `publishAssessment` as defence in depth. Unit-test all illegal transitions.

**Test:** Four transition tests (draft→unpublish fails; approved→unpublish succeeds; empty approved→publish fails; draft→publish fails).

#### T-15 — P2 — CONFIRMED DEFECT — Provenance is rewritten to "Teacher edit" on any save

**Where:** `src/app/actions/lesson-objectives.ts:167-177` always writes `source: "teacher"`, even when the teacher only toggled the approval checkbox; the panel renders `source === "ai" ? "AI draft" : "Teacher edit"` (`src/features/teacher-studio/components/LessonObjectivesPanel.tsx:84-88`).

**What happens:** A teacher ticks "Approved for students" on untouched AI text and saves → the badge becomes "Teacher edit". The audit trail can no longer distinguish AI-generated wording from teacher-written wording. It also changes behaviour: re-analysis only deletes `source = 'ai'` objectives, so an approved-but-unedited objective that was saved once is now protected from re-analysis deletion while an approved objective that was never saved is not — an accidental, invisible difference.

**Reproduction:** Generate objectives; tick one approved; Save; the badge reads "Teacher edit" although the text is unchanged.

**Role:** Teacher.

**Impact:** Review provenance is lost exactly where it matters (which content did the teacher actually author?), and re-analysis behaviour differs for identical-looking rows.

**Fix:** Keep `source` immutable for the generated text; record teacher edits in a separate field/audit row (`edited_at`, `edited_by`, statement diff) or add `approved_source`. Approve and edit should be separate mutations.

**Test:** Approve-only save preserves the AI provenance; editing the statement records an edit while retaining origin.

#### T-16 — P2 — POTENTIAL RISK — "Approve all" defeats individual review

**Where:** `src/features/teacher-studio/components/LessonObjectivesPanel.tsx:125-132`, `src/app/actions/lesson-objectives.ts:243-258`.

**What happens:** One click approves every objective for the lesson, including AI drafts the teacher has not read. The button label is honest ("Approve all N objectives"), but the product promise is "review and approve"; nothing records per-objective review, and no minimum dwell/read evidence exists.

**Impact:** A teacher in a hurry can publish unreviewed AI content; the audit trail will show approved=true with no way to distinguish reviewed from bulk-approved.

**Fix:** Either remove bulk approval, or record `approved_via = 'bulk'` and require an explicit confirmation listing the statements. Optionally require individual save for AI-source objectives.

**Test:** Bulk approval writes a distinct audit marker; student visibility behaves identically.

---

### F. Analytics and evidence

#### T-02 — P1 — CONFIRMED DEFECT — One lesson in two classes contaminates each class's evidence

**Where:** `src/app/teacher/classrooms/[classroomId]/page.tsx:47-50` (assignments for this class), `:67-69` (assessments by lesson only), `:85-113` (submissions and answers by assessment only — no membership filter), `:121-128` (`buildAnalysisFacts` with the class roster but all answers); same pattern in `src/app/actions/analysis.ts:59-111,140-158`; `src/lib/learning/analysis.ts:173-205` counts every supplied answer without checking it belongs to the roster.

**What happens:** Assessments are keyed by `(lesson_id, kind)` (`supabase/migrations/202611010009_stage8_interventions.sql:9-15`) and carry no classroom id. When a teacher assigns the same lesson to Class A and Class B (a first-class supported flow, `src/app/teacher/page.tsx:192-202`), the class page for A selects submissions for that shared assessment and gets **both classes' students**. `buildAnalysisFacts` adds all of them to `totals`, objective attempts/correct, and question option counts; only the per-student rows are restricted to the roster (so `studentsWithAnswers` excludes the outsiders while the percentages include them). The class-page "N answers on record" chip (`:270-273`) and every objective accuracy on both the class page and the AI fact sheet are affected.

**Reproduction:** Teacher has classes A and B, both assigned lesson L with a published challenge. Students in B answer; open A's class page → objective evidence and "answers on record" include B's answers; run "Generate analysis" → observations about "the class" are computed from A+B.

**Role:** Teacher, student (AI narrative about them).

**Impact:** Wrong class-level evidence and wrong AI observations in the exact multi-class scenario the studio encourages. Can trigger an unnecessary intervention or hide a real gap.

**Fix:** Restrict submissions/answers to the class roster (join `classroom_memberships` on the selected classroom) before building the fact sheet, on both the class page and `generateLearningAnalysis`. Add a fixture test with two classes sharing a lesson asserting the numbers differ per class.

**Test:** Two-class fixture: A's fact sheet `totals.answers` equals only A's answers; B likewise; union equals all.

#### T-11 — P1 — CONFIRMED DEFECT — `/teacher/analytics` mixes other classes' submissions into a classroom scope

**Where:** `src/app/teacher/analytics/page.tsx:128-149` selects submissions by `student_id ∈ scoped classroom members` with **no assessment/lesson scope**; `:176-189` builds the activity chart from those submissions; `:219-226` accumulates student accuracy/needs-support from every answer of those students; `:193-194` completion is correctly scoped (opportunities) but the rest is not.

**What happens:** A student enrolled in both Class A and Class B (supported and tested by `ST-01` in `scripts/teacher/check_analytics.mjs:253-265`) contributes their Class B submissions to every classroom-scoped figure except completion: "Student insights" accuracy/answer counts, "Needs support", and the learning-activity chart's submission bars/counters. `submissionsInRange` in the panel hint is inflated for the selected classroom.

**Reproduction:** Student S is in classes A and B; S submits only on a B lesson; filter analytics to A → S has answers and possibly a support flag; activity chart shows a submission that did not happen in A.

**Role:** Teacher.

**Impact:** Classroom-filtered interpretations are wrong; the triage list can flag a student based on work from another class.

**Fix:** Scope submissions to assessments whose lesson is assigned to the selected classroom(s) (join `lesson_assignments` for the scope) before any event/evidence aggregation; keep the deduplicated completion logic as is.

**Test:** Pure-function fixture with a dual-member student: classroom scope excludes the other class's submission; `all` scope includes it once.

#### T-07 — P1 — CONFIRMED DEFECT — Comparability checking is dead code; movement is claimed without it

**Where:** `src/lib/learning/comparability.ts:102-187` (`checkComparability`), never imported anywhere (`grep` finds only its own declaration). The dashboard path is `src/app/teacher/analytics/page.tsx:310-321` → `compareEvidence` in `src/lib/learning/compare.ts:44-47,79-122`, which checks only assessment **kinds** (`challenge` vs `follow_up`) and produces `improved/lower` from a ≥10-point delta. The panel's copy is `src/features/teacher-analytics/components/dashboard.tsx:424-450`.

**What happens:** The documented protection is absent:
- `docs/KNOWN_LIMITATIONS.md:49-69` says the before/after panel refuses comparisons when counts, type mix, objective coverage, difficulty distribution or question distinctness differ.
- `docs/SMOKE_TEST_REPORT.md:21` (S-08, "Comparison refuses unequal question counts") is **PASS** because the module exists in source.
- `docs/E2E_VERIFICATION.md:129-133` tells the verifier the panel will say "Not directly comparable" with distinctness in mock mode.

In the running product, none of that happens: no count/difficulty/prompt check is performed, and `avoidPrompts` is ignored by the mock generator (`src/lib/ai/challenge-mock.ts:150-153`), so the follow-up is frequently the same questions as the practice. If both sides have ≥3 attempts, the dashboard shows "Moved up"/"Moved down" and a delta — for two unmatched assessments, and potentially for different students on each side (no same-student pairing; evidence is aggregate, `:298-308`).

**Reproduction:** Create/assign an intervention, have ≥3 answers on the baseline challenge and ≥3 on the follow-up; open `/teacher/analytics` → Intervention effectiveness shows "Moved up +X pts" with no comparability statement, even when the follow-up has a different question count or identical prompts.

**Role:** Teacher.

**Impact:** The most decision-relevant claim in the product ("did the intervention move learning?") is presented without the guard that the team believes is shipped. This is a trust failure, not a cosmetic one.

**Fix:** In the analytics page, load both assessments' question rows (id, objective_id, kind, prompt, difficulty) — `questionProfiles` on the class page was presumably intended for this — call `checkComparability`, and pass its result into the panel. When `comparable === false`, render the mismatch list and the limitation instead of a verdict; always show `COMPARABILITY_LIMITATION`. Also pair by student (same student before/after) before claiming movement. Remove the duplicate claims from the smoke suite or make it assert the wiring.

**Test:** Unit test that an unequal-count/changed-objective/duplicate-prompt pair reaches the UI as "Not directly comparable"; E2E step 7 then matches the runbook.

#### T-29 — P2 — MISLEADING — Range/scope labels and denominators on the dashboard

**Where:** `src/features/teacher-analytics/components/dashboard.tsx:176-179` ("Needs support" KPI shows only `TRIAGE_DISCLAIMER`, no range), `:128-181` (other KPIs do not state the active range), `:529-531` ("All figures are computed from this classroom's recorded answers and submissions"), `src/app/teacher/analytics/page.tsx:55-56` (range defaults to 30 days), `:298-308` (intervention evidence uses all answers, ignoring the selected range), `src/lib/teacher/analytics.ts:281-292` (buckets keyed by UTC date while `rangeStart` uses local midnight, `:266-273`).

**What happens:** Several different denominators coexist on one page without labels: completion and intervention figures are all-time (completion is labelled at `:131`, interventions are not), objectives/students/activity are range-filtered, and the footer claims everything is "this classroom's" even when the filter is All classrooms. In UTC+X time zones the chart's day labels can be one day off from the range boundary (e.g. 02:00 Dubai on the 1st buckets as the previous UTC day). The "Needs support" KPI is range-dependent but reads as an absolute.

**Reproduction:** Select the 7-day range with older data present: objective/student numbers change, completion does not, intervention verdicts do not; hover/compare the chart's first/last day against "last 7 days". Select All classrooms: footer still says "this classroom's".

**Role:** Teacher.

**Impact:** A teacher comparing numbers across panels and filters can draw wrong conclusions about the same students. The footer sentence is a blanket accuracy claim that is not true for all panels.

**Fix:** Put the active range in every KPI/panel title (or a sticky filter summary), label all-time figures explicitly ("all-time"), scope intervention evidence with the same range filter or label it "all history", fix the footer to "your classes, or the selected class", and bucket activity by the teacher's local date consistently with `rangeStart`.

**Test:** Fixture assertions that panel labels include their range and that UTC/local boundary events land on the expected day.

#### T-30 — P2 — MISSING FEATURE — No per-student or per-assignment detail

**Where:** `src/app/teacher/classrooms/[classroomId]/page.tsx:242-245` ("Detailed per-student performance lives in analytics"), but `src/features/teacher-analytics/components/dashboard.tsx:358-395` renders only classroom names, answer count and accuracy per student. `lastActivity` is computed (`src/app/teacher/analytics/page.tsx:219-234`) and typed (`src/lib/teacher/analytics.ts:217`) but never rendered. There is no view of which student studied/which submitted, or of a student's per-question results.

**What happens:** The teacher can see an aggregate row but cannot drill down; the "which lesson has this student not studied" and "what did this student get wrong" questions are unanswerable in the product. Classroom membership data includes `joined_at`, but it is unused.

**Reproduction:** Open Student insights; there is no link or expander per row.

**Role:** Teacher.

**Impact:** The "evidence-first" workflow stops before the point where a teacher can act on it (individual help / intervention targeting).

**Fix:** Add a per-student detail route (class-scoped) showing study rows, submissions per assessment, per-objective answers and last activity; ensure RLS scoping (T-01) is solved first. Expose it from the analytics row.

**Test:** Teacher can open a student and see only students in their classes; another teacher's student id returns 404/empty.

#### T-31 — P3 — POTENTIAL RISK — Retakes double-count answers (documented, currently unreachable in UI)

**Where:** `docs/KNOWN_LIMITATIONS.md:95-116` describes the issue; `src/app/student/quest/[assignmentId]/page.tsx:320-349` hides the submit form once a submission exists, so a normal student cannot retake. The DB `submit_challenge` supports attempts (`supabase/migrations/202611010006_stage6_study_quests.sql:191-197`).

**What happens:** If retakes are enabled (or seeded/imported data has them), every answer row counts, so one retaking student can outvote classmates and an objective can reach the 3-answer threshold on repeat attempts. The teacher UI never says "answer-weighted, retakes included".

**Fix:** Decide the retake policy and apply it in `buildAnalysisFacts`/analytics (latest attempt per student+assessment) before enabling retakes; until then, state "one attempt per activity" near the numbers.

**Test:** Fixture with two submissions by one student asserts the policy is applied and the dashboard labels it.

#### T-32 — P3 — POTENTIAL RISK — Ownership of question mutations is delegated to RLS; errors are flattened

**Where:** `src/app/actions/assessments.ts:232-279` (`updateQuestion`, `deleteQuestion` fetch by id with no ownership filter), `:336-351` (`unpublishAssessment`), `src/app/actions/interventions.ts:38-42` (the `TEST_REPORT.md:178` blind spot: query error is treated as "not found").

**What happens:** The actions are safe in practice because the RLS policies restrict questions/answer keys/assessments to the owning teacher (`supabase/migrations/202611010005_stage5_challenges.sql:134-168`), but there is no explicit ownership check, so a future policy change silently becomes a cross-teacher write. Query errors and missing rows are also reported with the same generic copy, making RLS/grant failures look like user error (the class-aware `analysis.ts:40-57` is the exception the test report praises).

**Impact:** Weaker defence in depth and slow diagnosis of production failures.

**Fix:** Add explicit `.eq("teacher_id"/ownership)` checks and separate "not found" from "query failed"; log query errors server-side (never to the teacher URL).

**Test:** Action fakes a DB error → distinct user-facing message + server log; cross-owner id → 404 without touching RLS.

#### T-33 — P3 — POTENTIAL RISK — Provider error details are put in a URL

**Where:** `src/app/actions/lesson-objectives.ts:18-22,90`, `src/app/actions/assessments.ts:19-23,119` (`teacherError` puts `error.detail.slice(0,180)` in the query string), `src/lib/ai/gemini.ts:134-135,167-180` (detail includes up to 300 chars of raw provider response body).

**What happens:** Raw upstream error bodies end up in browser history, referrer headers, server access logs, and screenshots. They may contain model/endpoint metadata or partial provider diagnostics (not the API key in the reviewed code, but that is not guaranteed for every provider).

**Impact:** Unnecessary information exposure and noisy logs; the teacher sees developer-facing detail because `src/app/teacher/page.tsx:137` renders `params.detail`.

**Fix:** Log details server-side with a correlation id; show the teacher only a correlation id plus the actionable message.

**Test:** Failed AI call shows a reference id; the URL/log does not contain provider body text.

#### T-35 — P3 — MISSING FEATURE — Review screens omit generated difficulty and key completeness

**Where:** `src/features/teacher-studio/components/AssessmentPanel.tsx:127-157` renders prompt/options/correct/explanation only; `src/features/teacher-studio/components/QuestionEditor.tsx:55-152` has no difficulty field; `src/app/teacher/page.tsx:59-65` loads answer keys but only to prefill the editor.

**What happens:** `questions.difficulty` is generated and stored (`src/app/actions/assessments.ts:176`) and the comparison code claims to compare difficulty mixes, but the teacher never sees it while reviewing, and cannot change it. Answer-key presence is not shown, so a keyless question looks identical to a keyed one (see T-14). There is also no preview of the student view before publishing.

**Impact:** The teacher cannot review a dimension the product says matters, and cannot spot integrity gaps before publish.

**Fix:** Show difficulty chips (and allow editing) in the review UI; show a "key present/missing" badge; add a read-only student preview route.

**Test:** Review UI displays stored difficulty; a missing key is visibly flagged and blocks approval.

---

### G. Interventions and follow-up evaluation

#### T-03 — P1 — CONFIRMED DEFECT — Every "Create practice" targets the class's first lesson

**Where:** `src/app/teacher/classrooms/[classroomId]/page.tsx:356-372`: the loop maps *every* flagged objective to the same `const lessonForObjective = lessons[0];` (`:361`). `src/app/actions/interventions.ts:41-51` loads the lesson by teacher, and the objective by teacher + approved — it never checks `objective.lesson_id === lessonId`.

**What happens:** If a class has two or more assigned lessons, an objective from lesson B creates an intervention bound to lesson A: generation uses A's content with B's objective statement; the practice/follow-up assessments are attached to lesson A; the "baseline" selected for comparison is A's challenge; students see the practice on A's quest. All the evidence for that intervention is now about the wrong lesson.

**Reproduction:** Assign lessons A and B to one class; produce a flagged objective on B; click "Create practice for …" on the B objective; inspect the intervention row: `lesson_id` is A.

**Role:** Teacher, student.

**Impact:** Corrupts the intervention record and its before/after evidence exactly in the multi-lesson scenario; the teacher's decision is based on mismatched content. (The seed/demo class has one lesson, so manual demos may miss it.)

**Fix:** Carry the objective's lesson id into the form (`facts.objectives` already contains `lessonId` in the lower-level fact type; the class page's re-derivation drops it). Validate in `createIntervention` that the objective belongs to the supplied lesson (and that the lesson is assigned to that classroom). Return a specific error.

**Test:** Two-lesson fixture: creating practice for a B objective stores lesson B; mismatched POST is rejected.

#### T-04 — P1 — CONFIRMED DEFECT — Practice/follow-up are lesson-scoped, so a class intervention leaks and collides

**Where:** `supabase/migrations/202611010009_stage8_interventions.sql:9-15` (`unique (lesson_id, kind)` — one practice and one follow-up per **lesson**), `src/app/actions/interventions.ts:105-156` (upsert by `lesson_id,kind`), `:231-238` (publish by assessment id list), `src/app/student/quest/[assignmentId]/page.tsx:120-128` (all published assessments for the lesson are shown to any member of any class with that lesson).

**What happens:** Interventions are class-scoped (`interventions.classroom_id`, `scope = 'class'`, rationale says class-wide), but their assessments are not. Consequences when a lesson is assigned to Class A and Class B:
1. Assigning A's intervention publishes practice/follow-up for the lesson, so **Class B** students also see them on their quest (with no B intervention, B teacher approval, or B context).
2. Creating an intervention for B upserts the same two assessment rows, deleting and replacing A's practice/follow-up questions in place. A's intervention (same assessment ids) now contains B's questions and B's generated content.
3. Analytics for A's intervention compares A's baseline to whatever questions now sit in the shared follow-up.

**Reproduction:** Two classes share lesson L; create+assign intervention for A; open L as a B student → practice/follow-up appear. Then create an intervention for B → A's intervention's questions change.

**Role:** Teacher (both classes), student.

**Impact:** Content reaches the wrong class without approval; intervention evidence is invalidated; the "class-wide only, never individual" documentation (`docs/KNOWN_LIMITATIONS.md:71-84`) is technically true but understates the cross-class leakage.

**Fix:** Scope the assessments to the intervention/classroom: either add `classroom_id` to assessments (bigger change) or create per-intervention assessment rows (drop the `(lesson_id, kind)` uniqueness for `practice`/`follow_up`, or key by `intervention_id`). Publish only for the target class (a new per-class publication/assignment table). Students should see practice only if an intervention for **their** class is assigned.

**Test:** Two-class fixture: A's intervention appears only to A students; creating B's intervention does not change A's questions; analytics pairs each intervention with its own content.

#### T-05 — P1 — CONFIRMED DEFECT — Practice and follow-up are published together; ordering is not enforced

**Where:** `src/app/actions/interventions.ts:231-248` publishes both assessment ids in one update; `src/app/student/quest/[assignmentId]/page.tsx:120-128` loads all published assessments and `:303-381` renders a submit form for each immediately; nothing links follow-up completion to practice completion.

**What happens:** On assignment, the student can open the follow-up and submit it before ever doing the practice. The comparison then treats the follow-up as a post-practice measurement of improvement. Additionally the baseline challenge can be taken **after** the intervention (late submissions are included — `src/app/teacher/analytics/page.tsx:298-308` uses all answers without intervention timestamps), so "before" can be temporally after "after".

**Reproduction:** Assign an intervention; open the quest; submit the follow-up first; analytics shows follow-up evidence and a comparison despite no practice.

**Role:** Student, teacher.

**Impact:** The causal story the panel implies ("movement after practice") is not supported even by the product's own ordering; it becomes a different measurement depending on what the student clicked first. No intervention timestamp field is selected in the analytics query (`:244-250`), so the system cannot correct for it retroactively.

**Fix:** Gate the follow-up behind practice completion (server-side in `submitChallenge`/publication: publish practice first, then follow-up after practice submission, or mark it locked in the query). Record and display intervention `assigned_at`/practice `submitted_at`/follow-up `submitted_at`, and compare only evidence that respects that order (baseline before assignment, follow-up after practice).

**Test:** Attempt to submit the follow-up before practice → refused; analytics only pairs submissions in valid temporal order.

#### T-10 — P1 — CONFIRMED DEFECT — Generated intervention questions cannot be reviewed before students see them

**Where:** `src/app/actions/interventions.ts:172-175` notice: "Draft intervention created. Review the questions, then approve it — students cannot see it yet."; but the class page renders only title/rationale/Approve/Assign (`src/app/teacher/classrooms/[classroomId]/page.tsx:349-421`) and there is no question editor bound to practice/follow_up assessments (the studio's `AssessmentPanel` is challenge-oriented and only receives the lesson's mapped assessment, T-06).

**What happens:** "Review the questions" is impossible: no link, no question list, no edit form for the practice or follow-up. `approveIntervention` (`:179-205`) flips only the intervention status, without checking that the teacher has seen any question. `assignIntervention` then publishes both sets to students.

**Reproduction:** Create an intervention (or open a seeded one), look for any way to read the practice questions before assigning — none exists.

**Role:** Teacher.

**Impact:** Unreviewed AI-generated content goes to students under a UI claim that it was reviewed; the central "nothing auto-published without review" promise is broken for the intervention path (also advertised on the landing page, `src/features/landing/components/teachers-section.tsx:22-33`).

**Fix:** Reuse the question editor for `practice`/`follow_up` assessments, with a review section on the classroom page (or a dedicated `/teacher/interventions/[id]` route) listing every question, answer key, difficulty and objective; require at least a visit/explicit "reviewed" action before Approve. Then the notice becomes true.

**Test:** Every intervention question is visible and editable before approval; approving without review is prevented or recorded.

#### T-20 — P2 — CONFIRMED DEFECT — Failed intervention generation is not audited

**Where:** `src/app/actions/interventions.ts:56-70` (`generate()` catches the error and calls `back()` — a redirect that aborts the request), `:88-102` (the single `agent_runs` insert happens only after both generations succeed); the audit promise is in `supabase/migrations/202611010005_stage5_challenges.sql:7-12` ("every AI call (including failures) is auditable in one place") and `src/app/actions/lesson-objectives.ts:30-35`.

**What happens:** Intervention generation makes **two** model calls, but:
- if the first fails → no `agent_runs` row at all;
- if the first succeeds and the second fails → still no row (the run insert is after both);
- if both succeed → **one** row combines duration/count for two calls.

The teacher sees an error with no audit trail; operator dashboards cannot see the failure; the README claim "Every attempt — success or failure — is written to `agent_runs`" (`README.md:53-55`) is false for this path.

**Reproduction:** Force the mock generator to throw (short lesson content <120 chars) via a crafted intervention request; observe the redirect error and zero `agent_runs` rows.

**Role:** Operator / teacher.

**Impact:** Silent AI failures exactly where teachers report "it didn't work"; undermines the audit design that the rest of the AI layer implements correctly.

**Fix:** Record each generation attempt (practice and follow-up separately, with `kind = 'intervention_generation'` and a failure status/error_message) before redirecting, mirroring `analyzeLesson`/`generateChallenges`.

**Test:** Fault-injected generator: two attempt rows exist with statuses and messages.

#### T-39 — P3 — MISSING FEATURE — Beyond MVP scope but relevant to the workflow

- No intervention history/cancel/archive and no way to see which students have completed the practice/follow-up (`src/app/teacher/classrooms/[classroomId]/page.tsx:380-411` only lists statuses).
- No per-student intervention targeting, although the schema reserves it (`supabase/migrations/202611010009_stage8_interventions.sql:23-39`); documented as deliberate (`docs/KNOWN_LIMITATIONS.md:71-84`).
- No due dates or reminders on assignments (`lesson_assignments` has only `assigned_at`, `supabase/migrations/202611010002_stage3_learning_core.sql:36-42`).
- No export of evidence/analytics for a teacher's records (no CSV/PDF route).

**Fix:** Prioritise per-student completion visibility and an intervention cancel; defer export/reminders unless a pilot demands them.

**Test:** If/when built, scope by teacher+class and verify no cross-class rows.

---

### H. Missing teacher controls / UI promises that cannot be met

| Promise / implied control | Where | Reality |
|---|---|---|
| "Review the questions, then approve it" (intervention) | `src/app/actions/interventions.ts:175` | No intervention question UI (T-10) |
| "Detailed per-student performance lives in analytics" | `src/app/teacher/classrooms/[classroomId]/page.tsx:244-245` | Only aggregate per-student rows, and names missing (T-01, T-30) |
| "Your teacher can see these questions" (companion) | `src/app/student/quest/[assignmentId]/page.tsx:256`; `src/features/landing/components/product-shot.tsx:19` | No teacher surface reads `companion_messages` despite the RLS policy (T-12) |
| Edit/fix a lesson or class | `src/app/teacher/page.tsx:245-277` (create only) | No update actions (T-23/T-24) |
| Unassign a lesson | `src/app/teacher/page.tsx:192-202` (assign only) | No delete action (T-24) |
| "Approve what students will actually see" | `src/app/teacher/page.tsx:134-136` | Lesson text is visible on assignment without approval; only objectives/challenges are gated |
| Sample sizes always shown | `src/features/landing/components/teachers-section.tsx:26-29` | Mostly true, but the "Needs support" KPI hides its n and range (T-29) |
| Teacher oversight of companion conversations | `supabase/migrations/202611010008_stage8_companion.sql:8-9,54-62` | Policy only (T-12) |
| Preview as student | nowhere | Missing (T-35) |
| Notifications when students submit / are flagged | nowhere (grep for notify/email/realtime: no matches) | Missing (T-36) |

#### T-12 — P1 — CONFIRMED DEFECT — Safeguarding oversight is policy-only, not implemented

**Where:** `supabase/migrations/202611010008_stage8_companion.sql:8-9` ("the transcript is readable by the teacher who teaches that class, because adult oversight of AI conversations with minors is not optional") and `:54-62` (policy). No teacher page/action queries `companion_messages` (grep of `src/**/*.tsx` finds only the student quest page). The student is told the teacher can see the questions (`src/app/student/quest/[assignmentId]/page.tsx:256`).

**What happens:** The data access exists; the product surface does not. A teacher cannot see what a student asked the AI or what the AI answered. The student-facing assurance is therefore false in the running app, and the safeguarding rationale in the migration is unrealised.

**Reproduction:** Ask the companion a question as a student; as the teacher, search every page for the transcript — none exists.

**Role:** Teacher, student, safeguarding lead.

**Impact:** A trust/safeguarding claim shown to minors is not deliverable. This is the kind of gap a school reviewer will test first.

**Fix:** Add a teacher-only companion transcript view per class/student (read via the existing policy: join `lesson_assignments` → `classrooms.teacher_id = auth.uid()`), with a clear "AI said / student asked" presentation and refused-question highlighting. If it is intentionally not built yet, remove the student-facing claim and the migration comment until it is.

**Test:** Teacher sees transcripts for their class, another teacher's class returns zero rows; student page copy verified against the built surface.

#### T-36 — P3 — MISSING FEATURE — No teacher notifications or alerts

**Where:** No notification/email/realtime code in `src/**` (grep for `notify|notification|sendEmail|resend|webhook|realtime|subscribe` returned no matches). The only alerts are the computed "Needs attention" counters (`src/app/teacher/page.tsx:162-169`).

**What happens:** A teacher learns that a student submitted or that a support flag appeared only by revisiting the studio/analytics. For a product positioning teachers as decision-makers on evidence, that means the loop is pull-only.

**Fix (MVP):** At minimum show "new since your last visit" counts and last-activity per class on the studio, using `submissions.submitted_at` and `lesson_study_progress.studied_at` (both already readable). Email/push can wait.

**Test:** New submission increments the "new since last visit" count for the owning teacher only.

#### T-35 (duplicate-row note)

See P3 detail above for the review-UI gaps (difficulty, key presence, no preview).

---

## I. Security / robustness notes not covered above

#### T-32, T-33 — covered above.

#### T-34 — covered above.

Additional observations (P3, no separate ID):
- `src/app/actions/assessments.ts:47-72` records `agent_runs.objective_count` as the number of generated questions for `challenge_generation` (`:135`); the field name says objectives. Cosmetic but confusing in audits.
- `src/app/actions/assessments.ts:124-139` does not check the `agent_runs` insert error before using `runRow?.id`; a failed audit insert is silently null (`:153`).
- `src/app/actions/analysis.ts:174-190` does not check the `agent_runs` insert error either, so the "every attempt is recorded" property is best-effort.
- `src/app/teacher/page.tsx:137` renders `params.error`/`params.detail` from the query string — React escapes it, so no XSS, but it makes any crafted URL look like a legitimate product error (self-phishing). Prefer a server-side flash/message channel.
- `src/app/teacher/page.tsx:63-65` reads every answer key for all assessments on first render. Fine at demo scale, but it is an unbounded query (no `.limit`) that will grow with content; the RLS is correct, the cost is not.
- `src/app/teacher/analytics/page.tsx` loads every question/answer/submission for the teacher on each request with several `.in()` lists and no pagination; at scale this will time out before the UI is usable.

---

## Teacher journey stage table

Legend for **Tested?**: `UNIT` = pure-function check executed in this audit; `REPORT PASS` = manual evidence in `docs/TEST_REPORT.md`; `NOT TESTED` = no executed evidence; `BLOCKED` = cannot be exercised without a session/DB/live provider.

| # | Stage | Implemented? | Evidence | Tested? |
|---|---|---|---|---|
| 1 | Teacher account exists and is provisioned as teacher | **Manual SQL only** | `supabase/migrations/202611010001_profiles.sql:5,29-52`; `README.md:22-26`; `docs/E2E_VERIFICATION.md:12`; `src/app/actions/auth.ts:49-60` | NOT TESTED |
| 2 | Teacher signs in and lands in the teacher workspace | Yes | `src/app/actions/auth.ts:49-60`; `src/app/teacher/layout.tsx:7-15`; `src/components/workspace-shell.tsx:45-49,99-211` | REPORT PASS only for anonymous redirect (`docs/SMOKE_TEST_REPORT.md` H-02/H-04); authenticated session NOT TESTED |
| 3 | Create a class with grade/subject/curriculum | Yes, action + RLS | `src/app/actions/learning.ts:16-42`; `src/app/teacher/page.tsx:245-263`; `supabase/migrations/202611010012_education_context.sql` (via `PENDING_MIGRATIONS.sql:132-151`) | NOT TESTED (E2E step 1 unrun) |
| 4 | Join code generated, shown, copyable | Yes (DB default + copy button) | `supabase/migrations/202611010002_stage3_learning_core.sql:15`; `src/features/teacher-classroom/components/classroom-header.tsx:42-48`; `copy-join-code.tsx:9-17` | NOT TESTED |
| 5 | See class roster / remove a student | **No** | `src/app/teacher/page.tsx:38` (count only); `src/app/teacher/classrooms/[classroomId]/page.tsx:115-119`; RLS delete exists at `202611010002_stage3_learning_core.sql:113-115` but no action | NOT TESTED |
| 6 | Create lesson material | Yes | `src/app/actions/learning.ts:44-61`; `src/app/teacher/page.tsx:264-276` | NOT TESTED (seed data was used in the report) |
| 7 | Edit/delete lesson material | **No** | no update/delete in `src/app/actions/**` (grep) | NOT TESTED |
| 8 | AI lesson understanding → draft objectives | Yes (mock by default) | `src/app/actions/lesson-objectives.ts:37-142`; `src/lib/ai/mock-analyzer.ts`; `LessonObjectivesPanel.tsx:44-76` | UNIT (mock analyser checks in `scripts/ai/check_lesson_analyzer.cjs`); UI NOT TESTED (`docs/TEST_REPORT.md` A5/C unrun) |
| 9 | Teacher reviews/edits objectives | Yes | `LessonObjectivesPanel.tsx:95-145`; `src/app/actions/lesson-objectives.ts:144-240` | NOT TESTED |
| 10 | Teacher approves objectives → students can read them | Yes (RLS gate) | `src/app/actions/lesson-objectives.ts:243-258`; `supabase/migrations/202611010013_fix_correlated_policies.sql:176-188` | NOT TESTED |
| 11 | Generate challenges from approved objectives | Yes | `src/app/actions/assessments.ts:47-193`; refuses without approval `:70-72` | UNIT for validator/generator (`check_challenge_generator.cjs`); UI NOT TESTED (C1 not run) |
| 12 | Review/edit generated questions | Yes | `AssessmentPanel.tsx:127-157`; `QuestionEditor.tsx:55-152`; `src/app/actions/assessments.ts:204-279` | NOT TESTED (C5 not run) |
| 13 | Approve challenge set | Yes, but thin (T-14/T-13) | `src/app/actions/assessments.ts:282-309` | NOT TESTED (C2/C3 not run) |
| 14 | Publish challenge to students | Yes, status-gated | `src/app/actions/assessments.ts:311-334`; student RLS `202611010013:197-209` | NOT TESTED (C2 not run) |
| 15 | Assign lesson to a class | Yes, but no undo/unassign | `src/app/actions/learning.ts:63-72`; `src/app/teacher/page.tsx:192-202` | NOT TESTED |
| 16 | Class snapshot + objective evidence | Yes | `src/app/teacher/classrooms/[classroomId]/page.tsx:200-250`; `ClassroomSnapshot`, `ObjectiveEvidence` | REPORT PASS for per-objective totals/thin evidence (F1/F3); scope contamination not covered (T-02) |
| 17 | Teacher analytics dashboard (completion/students/objectives/activity) | Yes, with scoping defects | `src/app/teacher/analytics/page.tsx`; `src/features/teacher-analytics/components/dashboard.tsx`; `src/lib/teacher/analytics.ts` | UNIT: `npm run check:analytics` PASS 28/28 (this audit); dashboard not exercised in a session |
| 18 | AI learning analysis (interpretation, not measurement) | Yes (mock deterministic) | `src/app/actions/analysis.ts:21-215`; `src/lib/ai/analysis-mock.ts`; classroom page `:276-345` | REPORT PASS F1–F5 (seeded); F6/F7 NOT VERIFIED |
| 19 | Create draft intervention | Yes, but binds wrong lesson (T-03) and leaky assessments (T-04) | `src/app/actions/interventions.ts:23-176`; `src/app/teacher/classrooms/[classroomId]/page.tsx:349-378` | NOT TESTED |
| 20 | Review intervention questions | **No** | notice at `src/app/actions/interventions.ts:175`; no UI | NOT TESTED |
| 21 | Approve intervention | Yes | `src/app/actions/interventions.ts:179-205` | REPORT PASS G1–G3 partial; G1 server guard not exercised |
| 22 | Assign intervention → practice + follow-up published | Yes, to every class sharing the lesson (T-04) | `src/app/actions/interventions.ts:213-249` | REPORT PASS G2–G4 (single class); multi-class not covered |
| 23 | Follow-up evaluation / before-after comparison | Partial: rendered, but no comparability, no ordering, no pairing (T-05/T-07) | `src/app/teacher/analytics/page.tsx:242-335`; `dashboard.tsx:399-486`; `src/lib/learning/compare.ts` | REPORT: G5/G6 NOT VERIFIED; comparability path unused |
| 24 | Companion oversight | **No teacher surface** | policy at `202611010008_stage8_companion.sql:54-62`; no UI (T-12) | NOT TESTED |
| 25 | Notifications/alerts | **No** | no code | NOT TESTED |
| 26 | Analytics export / reporting | **No** | no route/action | NOT TESTED |

---

## Unverified assumptions and BLOCKED items

| ID | Item | Why it matters | What would unblock |
|---|---|---|---|
| U-01 | **No live AI provider has ever produced teacher-visible output.** `AI_PROVIDER` is commented out in `.env.local`; mock is active. | Every live-mode finding (T-19, live repair paths, real question quality) is unverified. The repo itself says no real model response has been validated (`docs/KNOWN_LIMITATIONS.md:11-34`). | `npm run check:live` with founder approval + one manual analysis/generation/practice run. |
| U-02 | **Live database migration state is unknown.** Teacher actions depend on columns/tables from `202611010009`–`202611010014` (`difficulty`, `scope`, education context, kind). | If the configured project only has 0001–0009, class creation/challenge generation/interventions fail with generic errors (see T-28). | Run a read-only schema check (or `ALL_MIGRATIONS`/`PENDING_MIGRATIONS`) and record applied migration list. |
| U-03 | **No authenticated teacher session was available.** All RLS conclusions are from policy text plus query code (e.g. T-01, T-02, T-13, T-21). | The defects are provable from source, but their visible runtime effect (e.g. exact PostgREST error text for the upsert) was not observed. | A teacher account + two classes + students, run the reproduction steps in this report. |
| U-04 | **No browser was driven.** UI copy, hit areas, focus order and the exact rendered dashboard were not observed. | Findings are source-level; screenshots in `docs/ui-redesign/**` were not treated as evidence of behaviour. | Playwright/manual pass on `/teacher`, `/teacher/classrooms/<id>`, `/teacher/analytics`. |
| U-05 | **`npm run typecheck` / `lint` / `build` were not re-run** to avoid writing build artifacts during a read-only audit; `docs/TEST_REPORT.md:160-169` records them as PASS on 2026-11-03. | A later uncommitted change could have broken the build; `git status` shows modified docs/package only, and `npm run check:analytics` (run here) passed. | Run the three commands in a scratch copy. |

### BLOCKED for the Lead
1. **Live-AI teacher paths cannot be audited in this session** (no provider configured; paid calls prohibited). Treat all live-mode behaviour as unverified.
2. **Runtime RLS/DB behaviour cannot be executed** without an authenticated session and database. The P1/P2 policy findings are static but conclusive; their UI effect should be confirmed by a session-holding tester.
3. **Migration state of the deployed Supabase project is unknown**, and the root README's migration list is stale (T-28). Do not assume a fresh environment works until `docs/DEPLOYMENT.md` is followed.
4. **Sections C and I of the manual test report have never been run** (`docs/TEST_REPORT.md:16-17,50-63,150-158`), so there is no executed evidence for generate→review→approve→publish or for the teacher authorization matrix.

---

## Files inspected

**Phase/route files**
- `src/app/teacher/page.tsx` (full)
- `src/app/teacher/layout.tsx`, `loading.tsx`, `error.tsx` (full)
- `src/app/teacher/analytics/page.tsx` (full), `loading.tsx`, `error.tsx`
- `src/app/teacher/classrooms/[classroomId]/page.tsx` (full), `loading.tsx`
- `src/components/workspace-shell.tsx` (full)
- `src/app/student/page.tsx`, `src/app/student/quest/[assignmentId]/page.tsx` (read only to confirm teacher-caused student effects)
- `src/app/login/page.tsx`, `src/app/login/sign-in-form.tsx` (teacher sign-in path)

**Server actions**
- `src/app/actions/learning.ts`, `lesson-objectives.ts`, `assessments.ts`, `interventions.ts`, `analysis.ts`, `auth.ts`, `challenges.ts` (full)
- `src/lib/auth/action-role.ts`, `src/lib/auth/require-role.ts` (full)

**Teacher features**
- `src/features/teacher-studio/components/{LessonObjectivesPanel,AssessmentPanel,QuestionEditor}.tsx` (full)
- `src/features/teacher-classroom/components/{assigned-lessons,classroom-header,classroom-snapshot,copy-join-code,objective-evidence}.tsx` (full)
- `src/features/teacher-analytics/components/dashboard.tsx` (full)

**Analytics/learning libraries**
- `src/lib/teacher/analytics.ts` (full)
- `src/lib/learning/analysis.ts`, `compare.ts`, `comparability.ts` (full)
- `src/lib/education/context.ts` (full)

**AI layer**
- `src/lib/ai/index.ts`, `types.ts`, `schema.ts`, `analysis.ts`, `analysis-live.ts`, `analysis-mock.ts`, `mock-analyzer.ts`, `challenge.ts`, `challenge-http.ts`, `challenge-mock.ts`, `http-analyzer.ts`, `prompts.ts` (full)
- `src/lib/ai/gemini.ts`, `chat.ts` (targeted grep/read on error/detail handling)

**Database**
- `supabase/migrations/202611010001`–`000009` (full), `0011`–`0015` via `PENDING_MIGRATIONS.sql` (full), `0010` via `PENDING_MIGRATIONS.sql`; policy inventory verified with a repo-wide `create policy` grep.
- `supabase/seed_demo.sql` (grep only; confirms teacher promotion + demo data).

**Docs/scripts**
- `README.md`, `docs/TEST_REPORT.md`, `docs/KNOWN_LIMITATIONS.md`, `docs/SMOKE_TEST_REPORT.md`, `docs/E2E_VERIFICATION.md`, `docs/DEPLOYMENT.md` (relevant sections), `DEVELOPMENT_LOG.md` (tail)
- `scripts/teacher/check_analytics.mjs` (read; **executed**), `scripts/ai/check_learning_analyst.cjs` (partially read), `scripts/smoke/run.mjs` (grep)
- `package.json` (check scripts)

**Commands run (no paid calls, no secrets printed, no source modified)**
- `npm run check:analytics` → `ANALYTICS PASS 28 FAIL 0`
- `git status`, `git log` (read-only)
- `.env.local` inspected for variable **names only** (`AI_PROVIDER` confirmed commented out)

---

## Recommended verification additions (teacher scope)

1. **RLS fixture tests** in the smoke suite: teacher reads own students' profiles (T-01); teacher B cannot see A's class data (negative control); teacher reads own companion transcripts (T-12 once built).
2. **Multi-class fixture** (one lesson assigned to two classes, one student in both): assert class A's fact sheet excludes class B's answers (T-02) and that `/teacher/analytics?classroom=A` excludes the B submission (T-11).
3. **State-machine tests** for assessments: `unpublish` on draft refuses (T-13); approve refuses without complete answer keys (T-14); regeneration with submissions is blocked or warned (T-09).
4. **Comparability integration test**: `checkComparability` is imported by the analytics page and its mismatch/limitation text reaches the DOM for a deliberately unmatched pair (T-07).
5. **Intervention fixture** (two classes, two lessons): practice targets the objective's lesson (T-03), only the target class sees practice (T-04), the follow-up cannot be submitted before practice (T-05), and intervention questions are visible before approval (T-10).
6. **Re-analysis regression test**: approved objectives survive, question→objective links survive (T-08).
7. **Audit-trail test**: failure of each AI call writes an `agent_runs` row with status failed and a message (T-20; plus the existing lesson/challenge paths).

---

## Note for the Lead (possible overlap)

- T-01 and T-12 are RLS-adjacent: the policy set is *under*-permissive for teacher→student name reads, while the companion oversight policy has **no caller**. If another auditor reports "profiles RLS is owner-only", this is the teacher-side consequence.
- T-02/T-11 are cross-class scoping issues that also touch the student/analytics auditor's area (`src/lib/learning/analysis.ts` is shared with the learning-analysis action).
- T-04/T-05 sit on the boundary of "interventions" and "grading/publication"; the DB uniqueness constraint (`0009:14-15`) is the root cause, not the UI.
- T-09's cascade delete (`student_answers.question_id`) is a schema decision that the grading auditor may also flag; from the teacher side, it is destructive without warning.
- T-07 contradicts `docs/SMOKE_TEST_REPORT.md` S-08 and `docs/E2E_VERIFICATION.md:129-133`; the paper evidence should be corrected along with the code.

---

*End of report. Read-only audit: no source, database, migration, RLS, auth or AI code was modified; the only file written is this findings document.*
