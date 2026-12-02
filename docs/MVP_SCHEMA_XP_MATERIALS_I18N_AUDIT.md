# NABTA MVP Audit — XP, Materials, Arabic/RTL

**Date:** 2026-11-24
**Scope:** Repository audit and design specification only.
**Implementation status:** Chapter XP, XP Bonus, lesson materials, Arabic runtime and
school leaderboards are **not implemented**.
**Database changes:** None.
**Live API calls:** None.

## 1. Working-tree audit

Current state:

- Branch `ui/brainly-v2`, HEAD `a75ada0`
- Working tree: 199 entries
- Staged: 0

Groups:

- 54 modified tracked files
- 145 untracked files/directories

The untracked set is dominated by intentional project artifacts:

- Phase 5/6/7 migrations and verification scripts
- competition/browser/concurrency evidence
- UI redesign, design-system, world-design and product-readiness documents
- pitch materials and lesson-material design documents
- additive AI/provider and orchestration source files

Likely accidental or review-needed items:

- `tmp_phase_e2.mjs` — temporary-looking root script; do not delete without owner approval.
- Root `NABTA_CHAMPIONSHIP_ASSESSMENT.md` — may be an intentional assessment document.
- `pitch/` — competition artifacts; likely intentional, but ownership/contents were not
  reviewed.
- Large generated `.next`/build artifacts are excluded from Git by ignore rules.

No files were deleted or moved.

## 2. Actual schema inventory

### Lessons

`public.lessons`:

- `id`, `teacher_id`, `title`, `learning_objective`, `content`, timestamps.
- No chapter, unit, section, sequence, or ordering column.

### Assignments

`public.lesson_assignments`:

- `id`, `lesson_id`, `classroom_id`, `assigned_at`
- Unique `(lesson_id, classroom_id)`.

### Study progress

`public.lesson_study_progress`:

- `student_id`, `assignment_id`, `studied_at`
- Primary key `(student_id, assignment_id)`.

### Assessments and submissions

- `assessments` belong to one lesson.
- `submissions` belong to one student + assessment + attempt.
- XP is awarded once per student + assessment.

### XP

`public.xp_transactions`:

- `student_id`, `amount`, `source_type`, `source_id`, `entry_type`,
  `reversal_of`, `competition_award_id`, `created_at`.
- `profiles.xp` is the materialized learning balance.
- `xp_for_questions(correct,total) = correct*6`, plus 10 for a perfect set.
- Phase 7 adds competition credit/reversal entries.

**No chapter model exists.** There is no way to know which lessons belong to a chapter, how
many chapters exist, or what a chapter target should be. Fair chapter XP cannot be
implemented against the current schema without a product/schema decision.

## 3. Fair chapter XP specification — proposal only

This is a proposed model, not an implemented schema.

### Required new concepts

To group lessons:

- a chapter/unit entity owned by a teacher;
- a deterministic ordered mapping from lessons to chapters;
- a unique chapter completion source key per student.

These require a migration and owner approval. No structure is created here.

### Fairness rule

Use a **fixed maximum XP budget per chapter**, not per lesson:

```text
chapter_target_xp = 100
lesson_max_xp = distributed from 100 across the chapter's lessons
```

For `n` lessons in a chapter:

```text
base = floor(100 / n)
remainder = 100 mod n
```

The first `remainder` lessons receive one extra XP in a deterministic lesson order. This
ensures every chapter has the same maximum XP regardless of lesson count.

The existing `xp_for_questions` currently awards `correct*6 + perfect bonus`, which varies
with question count. A fair chapter model needs either:

1. a per-lesson XP cap/weight applied at award time, or
2. a chapter-level normalization/bonus ledger entry with an exact idempotency key.

Changing `xp_for_questions` directly would affect Phase 6 and existing assessment XP; it
requires explicit approval and regression testing.

### Idempotency

- One chapter completion award per student per chapter.
- One lesson XP award per student per assessment, preserved.
- A unique `(student_id, source_type, source_id)` key.
- Recalculation/retry must not create duplicate XP.
- Existing Phase 7 competition ledger semantics must remain unchanged.

## 4. XP Bonus specification — proposal only

### Rules

- Bonus is teacher-controlled, not automatic.
- Eligibility and amount are explicit server-side records.
- Bonus is capped (proposal: 50 XP per student per competition/term).
- One award per student + source + bonus kind.
- Teacher approval is required; AI may propose, never award.
- Students see a clear reason and amount.
- No bonus can be awarded for an unapproved or reversed source.
- Reversal must follow the same integrity rules as Phase 7.

### Required storage/API decision

Current `xp_transactions.source_type` permits only:

- `assessment`
- `competition_award`
- `competition_award_reversal`

A bonus requires a new source type and an auditable source row, or a separate bonus ledger
with a reconciliation rule. **No migration is authorized in this session.**

## 5. Lesson materials and storage audit

Verified:

- `storage.buckets` contains **0 buckets**.
- `pg_policies` has **0 storage policies**.
- No lesson-material table, upload action, download route or storage integration exists.
- Teacher lesson content is plain text in `lessons.content`; students receive it through
  RLS-visible assignments.
- Existing AI lesson-context is teacher-only and approved/draft gated.

Required before implementation:

- a private bucket (proposal: `lesson-materials`);
- a materials metadata table with lesson ownership and file path;
- storage RLS policies that allow teacher upload/read and enrolled-student read only for
  assigned lessons;
- file type/size validation and safe download/content-disposition handling;
- explicit handling for deletion and orphaned objects;
- hidden AI context must remain separate from student-visible files;
- no service-role key in the browser.

No upload limits or bucket settings are invented here; they require an owner/infra decision.

## 6. Arabic/RTL audit

Verified:

- `src/app/layout.tsx` uses `<html lang="en">`.
- Fonts are Latin subsets (`Geist`, `Geist Mono`).
- `globals.css` contains RTL rules (`html[dir="rtl"]` and `[data-dir]`), but no locale
  switch, dictionary, translation catalog or Arabic font.
- UI strings are hard-coded English.
- No i18n dependency is present.

Concrete work required:

1. Choose locale strategy (cookie/session or route prefix).
2. Add a translation catalog and locale provider.
3. Set `lang` and `dir` dynamically.
4. Add an Arabic-capable font and typography adjustments.
5. Audit spacing, icons, charts, forms and dates under `dir="rtl"`.
6. Translate core student/teacher flows first; defer full coverage if needed.
7. Add RTL visual tests for dashboard, quest, competition, profile and auth.

## 7. Browser verification performed

Verified on local Supabase app:

- Student login succeeded.
- Desktop student sidebar exposed Home, Buddy, Competitions, Leaderboards, Shop, Profile.
- Mobile bottom navigation now exposes Home, Buddy, Compete (competitions), Ranks
  (leaderboards), Shop and Profile after the fix.
- Profile page exposed the edit form.
- Editing display name to `Amina QA` and selecting the Sun marker saved successfully and
  redirected to `?notice=profile-updated`.
- Test data was restored to `Amina` / `leaf`; test password hash restored.
- No AI or API request was made by these flows.

## 8. Current blockers

- No chapter schema: fair chapter XP cannot be implemented without owner/schema approval.
- No bonus source type/schema: XP Bonus cannot be implemented safely without migration.
- No storage bucket/policies/tables: lesson materials cannot be implemented.
- No i18n architecture: Arabic requires a product/engineering decision.
- School leaderboard requires a new authorized query/RPC and school/class relationship.
- Live AI is not verified; the one authorized test failed at the network layer.

## 9. Recommended next actions

1. Owner decision on chapter and bonus schema.
2. Owner authorization for a private lesson-materials migration and storage bucket.
3. Define Arabic-first scope and locale strategy.
4. Decide whether school ranking needs a school entity or can be derived from existing
   classroom metadata.
5. Continue zero-cost UI/UX fixes that do not require schema changes.
