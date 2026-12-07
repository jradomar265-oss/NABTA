# Phase 11: Final Report

**Date:** 2026-12-05
**Scope:** schools on NABTA. School accounts, teachers, classes, students, analytics, plans and billing, imports and the activity log, and the security checks across all of it.
**Status:** built and verified, with the limits listed in section 4. Detailed evidence is in `PHASE11_IMPLEMENTATION_STATUS.md`.

## 1. What was built

| Part | What it does | Migrations |
|---|---|---|
| 11.1 School foundation | Schools, memberships (Owner, Admin, Teacher, Student) and school provisioning. RLS on every table. | 044 |
| 11.2 Teachers and classes | School classes, archiving instead of deletion, assignment scheduling and the teacher directory. Suspended or ended teachers lose write access. | 045, 047, 050 |
| 11.3 Students | Enrollment with history, ending and re-enrollment. Academic records are limited to the school's classes and the enrollment period. | 046, 048, 049 |
| 11.4 School analytics | Per-class activity, study rate and scores. | 051 |
| 11.5 Plans and billing | Core, Growth and Scale, with limits and features enforced in the database. Paddle billing in Sandbox only: checkout, signed webhook, plan change and cancel. | 052, 054, 056 |
| 11.6 Imports, reports and the log | CSV import as invitations, CSV report, append-only activity log and in-app invitations. | 053 |
| 11.7 Security | Two-school isolation; anonymous access closed; definer functions pinned. | 057, 058 |
| School manager accounts | A separate account type and a separate `/school` portal. The school creates its teachers' accounts. | 059, 060 |

The Axis agent (055) and individual plans (061–064) came after Phase 11 and rely on its rules: a school class gets its features from the school's plan, and every plan check passes the two-school isolation test.

## 2. Where it runs

- **Real NABTA database:** migrations 001–064 applied with the owner's approval. Migration 064 was applied and checked on 2026-12-05.
- **The read-only check of the real project** after 058 found no open security finding:
  - 67 tables, all with RLS;
  - no privileged function without `search_path`;
  - no table that anon can read or write.
- **Paddle:** Sandbox only. Live payments are not enabled, and no product or price ID was invented.

## 3. What was tested

| Test | Result | Where it ran |
|---|---|---|
| Two-school isolation, individual plans included | 86 of 86 | In-memory PostgreSQL |
| Plan limits and features | 50 of 50 | In-memory PostgreSQL |
| Paddle webhook and billing data | 30 of 30 | In-memory PostgreSQL |
| SQL tests for 050–054 and their rollbacks | 52 passed | In-memory PostgreSQL |
| School portal in the browser | 17 of 17 | Local server with a stand-in for the Supabase API |
| School administration in the browser | 22 of 22 | Same |
| 34 screens at 3 widths, light, dark and RTL | no open findings | Same |
| Paddle Sandbox checkout: payment, signed webhook, plan saved | PASS | Real stack (Paddle Sandbox and the real database) |
| Sign-in and the school portal for the school account | PASS (owner test) | Real stack |
| Typecheck and lint | PASS (0 lint errors) | — |

**Defects found and fixed along the way:**
- A student could read the title row of every published challenge. Questions and answers were never exposed. Fixed in 057.
- 17 privileged functions could be called by anon, none of them exploitable. Fixed in 058.
- An account outside any school could read a school's teacher directory. Fixed in 047.
- A suspended teacher could still write through some functions. Fixed in 048 and 050.
- `proxy.ts` sat where Next.js ignores it, so sessions were never refreshed. It moved to `src/proxy.ts`.

## 4. Limits (not done or not verified)

1. **Plan change and cancel on the real stack.**
   - The test school's subscription in the real database still reads Scale, annual, active, with no scheduled change or cancellation.
   - So the change to Core and the cancel have not been verified end to end on the real stack, only in the local tests.
2. **No email is sent.** Invitations appear inside the app only.
3. **Owner and Admin can read each student's academic record.** Corrected on 2026-12-06: an earlier version of this report said the opposite. `school_student_record` (migration 051) gives an Owner or Admin every student in their school: lessons, study dates, attempts and best challenge score. The page is `/school/students/[studentId]`. A school teacher gets only students in their own classes. Study-assistant questions are not included. The owner decided on 2026-12-06 to keep this behaviour and state it plainly, also on `/student-data`.
4. **Migration 047 has no rollback script.**
5. **Most browser tests ran against a local stand-in for the Supabase API.** The tests on the real stack covered:
   - sign-in;
   - the school portal;
   - checkout.
6. **Paddle Live is not enabled.** It needs a decision from the owner and real product IDs.
7. **The judges' link is not deployed yet.** The SQL files in `pitch/judge-link` are ready and were tested on an in-memory database, not on a real Supabase project.

## 5. Test data in the real database

Created during testing on 2026-12-05. Nothing has been deleted. Each deletion waits for the owner's approval of an item-by-item list.
