# NABTA — Academic Chapters & Fair XP Proposal

**Status:** Chapter schema and teacher/student chapter experience **implemented** in migration
`202611010031_chapters.sql` and the current app. Existing XP rules and balances are
**unchanged**. The revised Option 1 XP specification below is **pending explicit owner
approval**; no XP code, migration, or balance change has been made.

## Verified existing hierarchy

- `classrooms` already carry teacher ownership and optional grade, subject and curriculum.
- `lessons` belong directly to a teacher and are reusable across classrooms.
- `lesson_assignments` link a lesson to a classroom; this is the existing course/class
  context.
- `lesson_study_progress` records study acknowledgement per student/assignment.
- `assessments` belong to lessons; `submissions` record student attempts.
- `xp_transactions` is the canonical XP ledger; `profiles.xp` is the materialized balance.
- `xp_for_questions(correct,total)` awards `correct * 6`, plus 10 for a perfect set.
- No chapter, unit, section, ordering or chapter-level XP structure exists.

Do not add a duplicate course/classroom layer. Classroom remains the course context.

## Proposed schema

```text
chapters
  id uuid primary key
  teacher_id uuid not null references profiles(id) on delete cascade
  title text not null
  description text not null default ''
  xp_target integer not null default 100 check (xp_target between 50 and 500)
  position integer not null default 0
  created_at timestamptz
  updated_at timestamptz

chapter_lessons
  chapter_id uuid not null references chapters(id) on delete cascade
  lesson_id uuid not null references lessons(id) on delete cascade
  position integer not null default 0
  created_at timestamptz
  primary key (chapter_id, lesson_id)
  unique (lesson_id)          -- one lesson belongs to one chapter
```

Notes:

- A chapter is teacher-owned content organization, not a classroom duplicate. It can apply
  to multiple classrooms through the lessons’ existing assignments.
- Existing lessons do not require a chapter. Unassigned lessons remain visible under an
  “Uncategorized” fallback.
- Deleting a chapter removes links only; lessons are preserved.
- Removing a lesson from a chapter deletes only the chapter link.
- No historical assignments, submissions, progress or XP are rewritten.
- Ordering is by `position, id`; reorder actions reindex in one transaction. No unique
  position constraint is required, avoiding temporary reorder collisions.

## Authorization and RLS

- Teacher can select/insert/update/delete only chapters where
  `chapters.teacher_id = auth.uid()`.
- Teacher can link only lessons they own.
- Student can select a chapter only when it contains at least one lesson assigned to a
  classroom the student belongs to.
- Student can select chapter lessons only for those visible chapters/assignments.
- No student writes to chapters or links.
- No cross-teacher or cross-classroom access.
- A security-definer helper/view should expose student chapter paths with only assigned
  lessons, avoiding recursive RLS and leaking unassigned lessons.
- Existing lesson/assignment RLS remains authoritative.

## Teacher experience

Add a chapter-management surface to the teacher workspace:

- Create chapter with title/description/target XP.
- Rename/edit description.
- Reorder chapters with up/down controls (keyboard/accessible; no fragile drag-only UI).
- Add existing owned lessons to a chapter.
- Remove a lesson from a chapter without deleting it.
- Show lessons and chapter progress from existing study/submission data.
- Empty, loading, validation and error states.
- Confirmation for destructive chapter/link actions.

## Student experience

- Chapter list/path with title, description, lesson count and progress.
- Lessons within each chapter, with completed/incomplete state.
- Links into existing quests.
- XP shown from existing profile/ledger data.
- “Uncategorized” section for lessons not yet organized.
- NABTA visual identity preserved; no generic LMS table UI.

## Fair XP proposal — requires separate approval

Existing lesson XP must not be rewritten.

Proposed rule:

```text
chapter target XP = chapters.xp_target (default 100)
existing chapter learning XP =
  sum of valid assessment credit XP for the student for chapter lessons
chapter completion bonus =
  max(0, xp_target - existing chapter learning XP)
```

- Bonus is awarded once per `(student_id, 'chapter_completion', chapter_id)`.
- Chapter completion means every assigned lesson in the chapter has a published challenge
  assessment and the student has submitted it.
- Total XP opportunity per chapter is equalized by the completion bonus, regardless of
  lesson count or number of questions.
- If existing lesson XP already exceeds the target, bonus is 0; no negative XP or clawback.
- Changing `xp_target` after an award has no retroactive effect.
- Existing `xp_for_questions` and historical assessment awards remain unchanged.
- New source type/source IDs require a migration and explicit approval.

Open XP questions requiring approval:

1. Confirm the `xp_target` range/default (proposal 50–500, default 100).
2. Confirm completion definition (published challenge + submission).
3. Confirm no retroactive recalculation when chapters/lessons change.
4. Confirm chapter completion bonus is separate from lesson XP.

## XP Bonus proposal — deferred

Additional bonuses (consistent learning, excellent performance, optional challenges) must
use explicit source records and `(student_id, source_type, source_id)` uniqueness. They
remain deferred until the chapter schema and XP source-type migration are approved. No
arbitrary XP or automatic AI awards.

## Migration and preservation strategy

1. Add `chapters` and `chapter_lessons` only; no changes to `lessons`, assignments,
   submissions, progress or XP history.
2. Add RLS/security-definer visibility helpers and indexes.
3. Backfill nothing. Existing content remains valid; chapters may be empty.
4. Teacher creates chapters and attaches existing lessons.
5. XP changes are a **separate migration** after formula approval:
   - extend source types;
   - add a server-side chapter completion award function;
   - unique source key prevents duplicates;
   - no historical XP edits.
6. Rollback before data: drop link/chapter tables; XP migration rolls back independently.

## Revised final XP specification — Option 1

**Status:** Proposed, pending explicit owner approval. Existing XP rules remain unchanged.

### Policy

- Chapter XP is a **minimum guarantee**, not a maximum.
- It is **not** claimed that all chapters yield the same total XP.
- Chapters with more/higher-XP lessons may exceed the target.
- No historical XP is rewritten, backfilled, clawed back, or recalculated.

### Formula

```text
T = chapters.xp_target
    default 100; allowed 50..500

E = sum of eligible assessment credit XP earned by the student
    for the chapter's eligible lesson set

B = max(0, T - E)
Total chapter XP = E + B
```

`B` is a one-time chapter completion bonus. It is a floor top-up, not a cap.

### Eligible assessment XP

- Only `xp_transactions` rows with:
  - the student;
  - `source_type='assessment'`;
  - `entry_type='credit'`;
  - `reversal_of is null`;
  - `source_id` equal to a published challenge assessment on an eligible chapter lesson.
- Current schema has one assessment per lesson; all current assessments are challenges.
  Future practice/follow-up assessment kinds do not count unless explicitly added by a new
  approved contract.
- Competition credits, competition reversals, future XP bonuses and marks never count.
- Only assessment XP earned by that student is counted; another student's XP never counts.
- `E` includes valid historical assessment XP for those lessons; it is read, never changed.

### Completion definition

A student is complete for a chapter when all of the following hold **at settlement time**:

1. The chapter has at least one eligible lesson assigned to a classroom the student currently
   belongs to.
2. Every eligible chapter lesson has a published challenge assessment.
3. The student has at least one valid submission for each such assessment.
4. Every eligible assessment belongs to the chapter's current lesson set.

Any submission score counts as completion; completion is not mastery. XP still reflects the
score through the existing assessment rules.

### Classroom changes

- Eligibility is re-evaluated at settlement using the student's **current** classroom
  memberships and current lesson assignments.
- If a student is in multiple classrooms, the eligible lesson set is the **union** of chapter
  lessons assigned to any of those classrooms. All union lessons must be complete.
- A student who changes classrooms after receiving the bonus keeps the historical bonus.
  A change may affect future chapter visibility/completion, never past XP.
- A student who changes classrooms before settlement is evaluated against the new membership
  set.
- A chapter is not tied to one classroom; it remains teacher-owned content organization.

### Lessons added, removed, moved, or reassigned

- **Before settlement:** the current chapter lesson set and current assignments determine
  completion and `E`.
- **After settlement:** the award is immutable. Adding, removing, moving or reassigning a
  lesson does not create another bonus, alter its amount, or claw XP back.
- Removing a lesson before settlement means it is no longer required and its assessment XP
  is not part of the current chapter's eligible `E` unless it remains in the set.
- Adding a lesson before settlement may make the chapter incomplete until that lesson is
  completed.
- Moving a lesson between chapters does not duplicate XP; one chapter-completion source row
  per student per chapter is enforced.
- Deleting a chapter does not delete the historical bonus; `source_id` is retained as an
  audit identifier and has no cascading delete.

### No eligible assessments

If the eligible lesson set is empty, or any eligible lesson lacks a published assessment,
the chapter cannot be completed and no bonus is awarded. The UI may explain which lessons
need assessments; it must not create placeholder XP.

### Trigger and server authorization

Proposed settlement is a server-side RPC/action:

```text
claim_chapter_completion(p_chapter_id uuid)
```

- Caller must be an authenticated student; teacher/admin settlement is not required.
- The function reads identity from `auth.uid()`; no student ID or amount is accepted.
- It recomputes eligibility, eligible lessons, E and B inside the database.
- It locks the student profile and chapter-completion source in a deterministic order.
- It inserts the credit and updates `profiles.xp` in one transaction.
- It may be invoked from a student "Claim chapter reward" action after completion; no
  automatic submission-path change is required.
- A teacher-only read view may show eligibility, but cannot award on the student's behalf in
  the MVP.

### Duplicate handling

- New source type: `chapter_completion`.
- `source_id = chapters.id`.
- Existing unique `(student_id, source_type, source_id)` provides one award per student per
  chapter.
- The function uses `INSERT ... ON CONFLICT DO NOTHING RETURNING` and updates the profile
  only when the insert succeeds.
- If the credit already exists, return the existing amount/status; never add again.

### Simultaneous completion requests

- Two calls lock the profile row and the chapter identity in the same order.
- Both recompute; only one insert succeeds.
- The loser returns the existing award or a safe "already awarded" result.
- No partial profile/ledger state.
- The function must not deadlock with Phase 7 settlement (which locks profiles but no chapter
  rows) or another chapter claim.

### Numerical examples

Example 1 — target top-up:

```text
T=100; E=68; B=32; Total=100
```

Example 2 — minimum, not maximum:

```text
Chapter A: 2 lessons × 34 XP = 68 → B=32 → total 100
Chapter B: 4 lessons × 34 XP = 136 → B=0  → total 136
```

Example 3 — no completion:

```text
T=100; E=50; only 2 of 4 eligible lessons submitted
B=0; no award; total remains 50
```

Example 4 — target changed:

```text
Awarded at T=100 with E=68, B=32.
Teacher later changes T=200.
No new award; historical total remains 100.
A later completed chapter uses the then-current target.
```

Example 5 — competition exclusion:

```text
E includes assessment XP only.
A 25 XP competition credit remains visible in the profile ledger
but is excluded from chapter eligibility and E.
```

### Database changes required — not applied

1. Extend `xp_transactions_source_type_check` to allow `chapter_completion`.
2. Add a shape constraint allowing only:
   - `source_type='chapter_completion'`;
   - `entry_type='credit'`;
   - `reversal_of is null`;
   - `competition_award_id is null`.
3. Add the `claim_chapter_completion` function with fixed `search_path`,
   `SECURITY DEFINER`, and authenticated-only execute.
4. No changes to `assessments`, `submissions`, `xp_for_questions`, lesson XP rules or
   historical rows.
5. No new chapter columns; `xp_target` already exists.

### Migration risks

- Source-type CHECK replacement must not fail on existing rows; additive values are safe.
- Function locking must not conflict with Phase 7 profile locks.
- Chapter deletion must not cascade to XP ledger rows.
- A changed target/lesson set must never retroactively change past awards.
- Incorrect eligibility could award a chapter with an unassigned lesson; tests required.
- A bug could award a bonus when `E` already exceeds `T`; formula guard `max(0, ...)`.
- No automatic backfill means existing unclaimed chapters may be eligible later; that is
  intended but should be reviewed.

### Rollback strategy

Before any production data:

- Drop `claim_chapter_completion`.
- Restore the prior source-type CHECK excluding `chapter_completion`.
- Do not delete any `xp_transactions` or chapter rows.

After awards exist:

- Do not destructive-rollback. Disable the claim function/route via a compensating
  migration; preserve ledger and audit evidence.
- Any reversal would require a separate approved policy; current proposal has no clawback.

### Tests required

- Exact `E`, `B`, total formula.
- Chapter target 100 and boundary 50/500.
- More lessons produce total > target (documented, not a failure).
- E already above target → B=0.
- Competition credit excluded.
- Historical assessment XP included without modification.
- No published assessment → no completion.
- Missing submission → no completion.
- Removed/added/moved lesson before settlement.
- Lesson/class reassignment before and after award.
- Multiple classroom memberships/union behavior.
- Duplicate claim.
- Simultaneous claims.
- Chapter deletion after award.
- Target change after award.
- Profile/ledger reconciliation.
- Direct student write denied.
- Unauthorized/other student cannot claim.
- Existing Phase 5/6/7 regressions unchanged.

### Approval required

These XP rules and the associated migration remain **unapproved**. No XP implementation may
begin until the owner explicitly approves:

1. Option 1 minimum-guarantee semantics.
2. The exact completion definition and union-by-membership rule.
3. The settlement trigger (`claim_chapter_completion`).
4. The source-type and function migration.
5. The no-clawback/no-retroactive policy.

## Approval request

Before implementation, owner must approve:

1. The `chapters` / `chapter_lessons` schema.
2. Teacher-owned, classroom-agnostic chapter model.
3. Student visibility through existing assignments.
4. The fair XP target/default and completion-bonus formula.
5. Separate migration authorization for XP changes.

No code or migration was created.
