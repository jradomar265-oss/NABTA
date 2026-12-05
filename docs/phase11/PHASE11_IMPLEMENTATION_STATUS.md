# Phase 11 — Implementation Status

**Updated:** 2026-12-05
**Overall status:** 11.1–11.7 implemented. Migrations 001–055 are applied to the real NABTA
project (2026-12-05, with the owner's approval), then 056 (Paddle), 057 and 058 (security
fixes below). The read-only check after 058 finds no open security finding.
Paddle Sandbox checkout passed end to end: payment, signed webhook, school plan updated.

## 2026-12-05 audit

```text
Real project, read-only (scripts/verify/cloud-readonly.sql)
  67 tables, all with RLS                         PASS
  privileged functions without search_path        0
  tables anon can read or write                   0
  plan catalog equals the app                     PASS
  policy comparing a column with itself           1  -> fixed in 057
  privileged functions anon can call              17 -> fixed in 058 (none exploitable)
Two-school isolation (scripts/verify/isolation.mjs)   61 of 61
Plan limits and features (entitlements.mjs)           50 of 50
Paddle webhook and billing data (billing-test.mjs)    30 of 30
School portal in the browser (portal.mjs)             17 of 17
Follow-up agent guards (scripts/agent/check_guards)   18 of 18
Follow-up agent, fixed rules, offline (evaluate)      21 of 22 (N3 needs the model; same as before)
Typecheck, lint                                       PASS (0 lint errors)
```

**Finding fixed (057).** A student enrolled in any class with any assignment could read the
row of every published challenge in every school: title, lesson and teacher. Questions and
answer keys were never exposed. 021 had recreated the policy with an unqualified column
that 013 had already fixed once; the real database stored `la.lesson_id = la.lesson_id`.

## Subphase Status

| Subphase | Status | Notes |
|---|---|---|
| 11.1 School Foundation | COMPLETE | Loading, DDL rollback, RLS, Storage, PostgREST, provisioning and concurrency verified. |
| 11.2 Teacher & Class Operations | IMPLEMENTED | Archive, role and multi-school rules tested in SQL; pages opened in the browser. |
| 11.3 Student & Academic Management | IMPLEMENTED | Academic record limited to school classes and the enrollment period. |
| 11.4 School Intelligence & Analytics | IMPLEMENTED | Per-class activity, study rate and scores (migration 051). |
| 11.5 Subscriptions & Entitlements | IMPLEMENTED | Core, Growth and Scale with their limits and features enforced by the database (052, 054, 055). Paddle Sandbox billing built (056), not yet run against Paddle. See docs/billing/CAPABILITY_MATRIX.md. |
| 11.6 Imports, Reports, Audit & Notifications | IMPLEMENTED | CSV import as invitations, CSV report, activity log, in-app invitations (053). No email is sent. |
| 11.7 Final Integration & Security Verification | PASS (with limits) | Local suites pass; real project checked read-only after 057 and 058; Sandbox payment verified. Plan change, cancel and the email link are not yet run on the real stack. |

## 11.4–11.7 Evidence - 2026-12-04

```text
SQL tests for the approved plans (054)         77 passed
SQL tests for 050-054 and their rollbacks      52 passed
Plan prices and limits: app equals database     3 of 3
School administration in the browser           22 of 22
Core school: locks, limits, pricing page       12 of 12
34 screens at 3 widths, light, dark and RTL    no open findings
SQL tests for assignment visibility             9 passed
SQL tests for 049                              10 passed
Browser: invite by typing and by CSV file      PASS
Browser: cancel, accept, decline               PASS
Browser: operator requests, creates, activates
         a school and saves its plan           PASS
Browser: teacher sees no invitations or log    PASS
Browser: student cannot open school pages      PASS
Browser: create, rename and archive a class    PASS
Browser: archive, reassign, refuse a duplicate PASS
Browser: end enrollment and re-enroll          PASS
Browser: suspend a teacher and reactivate      PASS
Typecheck, lint, production build              PASS
```

**Limits of this evidence.** The SQL ran on an in-memory PostgreSQL (PGlite) and the
browser tests ran against a local stand-in for the Supabase API, with invented data.
Neither is a real Supabase stack.

Defects fixed on the way:

- Students could read archived assignments and ones that had not opened yet.
- `finalizeSchoolProvisioning` could be called by any teacher who knew a request ID.
- `proxy.ts` was in a folder Next.js ignores, so sessions were never refreshed. It is now `src/proxy.ts`.
- A lesson whose assignment was archived could never be assigned to that class again.
- Suspended or ended school teachers could still write through functions that checked
  only `classrooms.teacher_id`. Migration 050 guards the tables they write.

## Phase 11.1 Completion Evidence

### Loading state

Actual client-side navigation from `/teacher` to `/teacher/school` with controlled network latency:

```text
Loading link present                         true
Loading skeleton present during transition   true
Final URL                                    /teacher/school
Final workspace rendered                     true
Skeleton removed                             true
```

### Migration 044 rollback

```text
Pre-migration public tables                  55
School tables after 044 apply                5
School tables after rollback                 0
Sentinel profile/classroom retained          PASS
school_id columns after rollback             0
Migration ledger 044 after rollback          0
```

Phase 11.1 is complete.

## Phase 11.2 Implementation

### Database

`supabase/migrations/202611010045_phase11_2_school_operations.sql`

- classroom description/archive fields;
- assignment instructions/availability/due/archive fields;
- school classroom teacher validation;
- school-scope immutability;
- archive-instead-of-delete protection;
- manager class insert/update policies;
- assignment scope trigger/update policy;
- `list_school_teachers()` directory RPC.

Rollback rehearsal:

`supabase/rollback/202611010045_phase11_2_school_operations_down.sql`

```text
Migration 044 objects retained                PASS (5 school tables)
Phase 11.2 columns removed by rollback        PASS
Sentinel classroom retained                   PASS
Migration ledger 045 removed                  PASS
```

### Routes

```text
/teacher/school/teachers
/teacher/school/classes
/teacher/school/assignments
```

### API evidence

```text
Owner teacher directory                      200, eligible teachers only
Teacher directory                            400 denied
Owner creates school class                   201
Teacher creates own school class             201
Cross-school teacher assignment              400
Admin updates school class                   204, state changed
Other-school Owner update                    204, zero rows changed
Admin archives class                         204
Assignment create                            201
Cross-school lesson assignment               400
Unauthorized teacher assignment              403
Assignment archive                           204
```

### Not verified

- Teacher status changes and multi-school removal through the UI.
- Class/assignment archive through the browser UI.
- Full 11.2 role/status matrix.
- Standalone class/assignment regression in this stack.
- Assignment student visibility through the browser (API-level verified in 11.3).

Phase 11.2 remains partially complete.

## Phase 11.3 Implementation

### Database

`supabase/migrations/202611010046_phase11_3_student_enrollment.sql
supabase/migrations/202611010047_phase11_2_school_access_hardening.sql
supabase/migrations/202611010048_phase11_3_academic_access_hardening.sql

- `school_enrollments` historical table;
- `school_enrollment_events` append-only-by-privilege history;
- active enrollment uniqueness;
- enrollment insert/end RPCs;
- school student directory RPC;
- protected school classroom membership inserts/deletes;
- membership suspension/ending revokes school classroom access.

### Routes

```text
/teacher/school/students
/teacher/school/students/[studentId]
```

### UI

- student directory with membership status and class enrollments;
- school membership addition for Owner/Admin;
- classroom enrollment;
- enrollment history;
- enrollment ending;
- academic-record handoff to existing classroom views;
- school navigation including students.

### API evidence

```text
Owner enrollment                             200
Duplicate enrollment                          same enrollment ID
Owner directory                               200, 2 students
Student directory                             400 denied
Direct student classroom_memberships insert   400 denied
Direct school_enrollments insert              403 denied
Enrollment ended                              PASS
Public assignment visible after enrollment    1
School membership suspended                   assignment visibility 0
Membership reactivated                        PASS
```

### Browser evidence

```text
/teacher/school/students                     loaded
Student directory                            rendered
Student rows and Enroll action               rendered
/teacher/school/students/[id]                loaded
Enrollment history                           rendered
Academic records section                     rendered
```

### Not verified

- Student browser access to own assignments and denial after suspension.
- Teacher-scoped student directory (teacher only sees own classes).
- Full student privacy matrix.
- Full academic record views (assessment attempts, XP ledger, lesson progress).
- Enrollment re-enrollment browser flow.
- Phase 11.3 rollback rehearsal.
- Full 11.3 role/enrollment/privacy matrix.

Phase 11.3 remains partially complete.

## Phase 11.2 Access-Hardening Finding

A null-role defect was found in `has_active_school_role()`: an unaffiliated
account received `NULL`, and PL/pgSQL `IF NOT NULL` did not raise. The function
returned the teacher directory for an unaffiliated account.

Fixed by migration 047:

- `has_active_school_role()` now returns `COALESCE(..., false)`;
- school teacher/class/lesson policies require active school membership;
- `teaches_classroom()` now rejects suspended/ended school teachers;
- suspended teacher verification returns only standalone classes and lessons.

```text
Unaffiliated teacher directory before fix   200 / unauthorized data
Unaffiliated teacher directory after fix    400 denied
Suspended teacher school classes            0
Suspended teacher standalone classes        1
```

## Phase 11.3 Rollback Evidence

`supabase/rollback/202611010046_phase11_3_student_enrollment_down.sql` was
rehearsed in a fresh isolated database after migrations 044, 045, and 046:

```text
Phase 11.1 school tables after rollback     5 (retained)
Phase 11.3 enrollment tables after rollback 0
Sentinel classroom retained                 PASS
Migration ledger 046 removed                PASS
Phase 11.2 columns retained                 PASS
```
## Final Closure Rehearsal — 2026-12-02

Fresh isolated Supabase project with migrations 044–047:

```text
Migration ledger max:                         202611010048
has_active_school_role contains COALESCE:     true
Unaffiliated teacher directory:               400 denied
Owner teacher directory:                      200, 4 eligible entries
Multi-school teacher before School A end:     2 visible school classes
Multi-school teacher after School A end:      1 visible School B class
Suspended teacher:                            standalone class only
Assignment archive:                           204, archived_at persisted
Teacher student directory:                    200, 1 student
Cross-school teacher student directory:       400 denied
Enrollment ended state:                       ended row retained
```

Browser pages for teachers, classes, assignments, students, and student detail
loaded against this stack. Phase 11.2 and 11.3 remain **PARTIALLY COMPLETE**
because browser mutation coverage, full role/status matrix, standalone regression,
and the complete academic-record/privacy matrix remain unverified.

Migration 047 has no rollback script; rollback safety was not executed.

## Academic Privacy Hardening — 2026-12-03

Focused isolated SQL tests using synthetic records:

```text
Student 1 own lesson_study_progress          1
Student 1 own xp_transactions                1
Student 2 lesson_study_progress              0
Student 2 own xp_transactions                1
Teacher A active study progress              1
Teacher B study progress                     0
Teacher A after school suspension             0
```

Existing teacher policies for `lesson_study_progress`, `submissions`, and
`student_answers` relied only on `classrooms.teacher_id`; a suspended school
teacher could retain access. Migration 048 adds active school-membership checks
to those policies.

```text
supabase/migrations/202611010048_phase11_3_academic_access_hardening.sql
```

Owner/Admin academic-record access is not provided by the current policies;
that remains a Phase 11.3 limitation. `xp_transactions` remains student-own
read-only; no teacher policy was introduced.

## Migration Status

```text
Actual NABTA DB:          none of 044-054 applied
Isolated Supabase stack:  044-048 (earlier sessions)
In-memory PostgreSQL:     all migrations through 054, with rollbacks
Rollback order:           054, 053, 052, 051, 050, 049, 048, 047, 046, 045, 044
```

The 044 rollback refuses to run while 047 or 048 is applied.

## Files Changed

```text
supabase/migrations/202611010045_phase11_2_school_operations.sql
supabase/migrations/202611010046_phase11_3_student_enrollment.sql
supabase/migrations/202611010047_phase11_2_school_access_hardening.sql
supabase/migrations/202611010048_phase11_3_academic_access_hardening.sql
supabase/rollback/202611010044_phase11_school_foundation_down.sql
supabase/rollback/202611010045_phase11_2_school_operations_down.sql
src/app/actions/school-operations.ts
src/app/actions/school-students.ts
src/app/teacher/school/loading.tsx
src/app/teacher/school/page.tsx
src/app/teacher/school/teachers/page.tsx
src/app/teacher/school/classes/page.tsx
src/app/teacher/school/assignments/page.tsx
src/app/teacher/school/students/page.tsx
src/app/teacher/school/students/[studentId]/page.tsx
src/app/teacher/page.tsx
src/features/schools/school-nav.tsx
src/lib/schools/context.ts
docs/phase11/PHASE11_IMPLEMENTATION_STATUS.md
docs/PROJECT_MASTER_ROADMAP.md
```

## Remaining Blockers

1. Owner approval to apply migrations 044-054 to the real database.
2. One run on a real Supabase stack (RLS, Storage, Auth) before release.

## Safety

- No paid API calls.
- No OpenAI/DeepSeek calls.
- No Cloud or production access.
- No actual migration.
- No user-data deletion/reset.
- No Git staging, commit or push.
