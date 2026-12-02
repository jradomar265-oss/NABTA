# Agent 3 — Backend, Data Integrity & Security audit

**Product:** NABTA (Next.js 16 App Router, Supabase Postgres + RLS)
**Date:** 2026-11-14
**Mode:** READ-ONLY static audit of the repository. No database connection was made, no
secret was read, the service-role key was never used. One file was written (this one).

**Scope covered:** `supabase/migrations/*.sql`, `supabase/*.sql` bundles, `supabase/tests/*.sql`,
`src/app/actions/*` (all server actions), `src/app/**` page data-loading, `src/lib/{auth,ai,learning,teacher,world,supabase,auth}/*`, `proxy.ts`, deployment docs.
**Scope excluded:** UI/visual correctness (other agents), AI pedagogy quality beyond safety.

**Evidence convention:** every claim cites `file:line`. SQL is quoted literally. Policy text is
never asserted from memory — each policy quoted below was extracted from the migration that
creates it. Where the live database could differ from the repo, the claim is marked
`UNVERIFIED (needs DB)`.

---

## 0. Executive summary

| Severity | Count | Meaning |
|---|---|---|
| **P0** | **0** | No confirmed P0. The single most feared failure — a student reading `answer_keys` — does **not** hold in the repo's schema. See §3. |
| **P1** | **3** | Unauthorized class enrollment; silent destruction of graded student evidence; silent misgrading when a question has no answer key. |
| **P2** | **12** | Teacher cannot read student names; XP awarded for ungraded practice; retake/key-leak inflation; evidence-kind mixing in analysis; intervention overwrite & wrong-lesson generation; AI-objective deletion cascade; forgeable AI transcripts; stale `apply_all.sql`; broken onboarding avatar; missing AI moderation/retention; missing AI cost controls. |
| **P3** | **12** | Hygiene, app-only state machines, missing regrade path, docs drift, no audit log. |
| **UNVERIFIED** | list in §9 | Everything that needs SQL access: live grants/policies, DB invariants DB-01…DB-06, key-completeness, actual data state. |

**Headline:** the schema is materially better than a typical MVP. Answer keys are structurally
separated and RLS-denied to students; grading runs in one `SECURITY DEFINER` function; students
have no INSERT/UPDATE grant on any grade, XP or progress table; all 26 server actions re-check
the DB role server-side; migrations are additive and never `DROP TABLE`/`TRUNCATE`/`DELETE`.
The unresolved risk is **integrity and trust** (silent data loss, misgrading, analytics that can
be steered by a student), plus **one enrollment boundary** (guessable join codes).

Category legend: **CONFIRMED DEFECT** · **POTENTIAL RISK** · **MISSING FEATURE** · **IMPROVEMENT** · **UNVERIFIED**

---

## 1. Table inventory (20 tables, `public` schema)

All 20 tables have `enable row level security`. Sources: `0001`–`0015`.

### 1.1 Identity

| # | Table | PK / keys | Constraints | Indexes | RLS |
|---|---|---|---|---|---|
| 1 | `profiles` (`0001:3-10`) | `id` PK → `auth.users` ON DELETE CASCADE | `role app_role` default `student`; `display_name` 1–80; later `xp >= 0`, `level >= 1` (`0002:3-7`), `avatar_key text`, `onboarding_completed` | PK only | enabled `0001:12` |

Notable: `grant update (display_name)` (`0001:16`), later widened to
`(display_name, avatar_key, onboarding_completed)` (`0002:9`). Column-level grants are what stop a
student from editing `xp`, `level` or `role` — RLS alone would not.

### 1.2 Classrooms and content

| # | Table | Keys / constraints | Indexes | RLS |
|---|---|---|---|---|
| 2 | `classrooms` (`0002:11-17`) | PK `id`; FK `teacher_id`→profiles CASCADE; `name` 1–80; `join_code` UNIQUE, default `upper(substring(replace(gen_random_uuid()::text,'-','') from 1 for 6))` | none beyond unique; later `grade_level`/`subject`/`curriculum` CHECKs (`0012:16-35`) | `0002:86` |
| 3 | `classroom_memberships` (`0002:19-24`) | PK `(classroom_id, student_id)`; both FKs CASCADE | `classroom_memberships_student_id_idx` (`0002:44`) | `0002:87` |
| 4 | `lessons` (`0002:26-34`) | PK `id`; FK `teacher_id`; `title` 1–160; `content` 1–20000 | none | `0002:88` |
| 5 | `lesson_assignments` (`0002:36-42`) | PK `id`; UNIQUE `(lesson_id, classroom_id)`; FKs CASCADE | `lesson_assignments_classroom_id_idx` (`0002:45`) | `0002:89` |
| 6 | `lesson_study_progress` (`0003:8-13`) | PK `(student_id, assignment_id)`; FKs CASCADE | `lesson_study_progress_student_idx` | `0003:17` |
| 9 | `assessments` (`0005:14-26`, extended `0009:9-17`) | PK `id`; UNIQUE `(lesson_id, kind)` (was `unique(lesson_id)`, replaced `0009:14-15`); `status ∈ draft/approved/published`; `kind ∈ challenge/practice/follow_up`; `unique(lesson_id)` removed | `assessments_teacher_idx`, partial `assessments_published_idx`, `assessments_lesson_kind_idx` | `0005:104` |
| 10 | `questions` (`0005:31-41`, +`difficulty` `0010:9-13`) | PK `id`; FK `assessment_id` CASCADE; `options` array 2–6; `objective_id`→objectives ON DELETE **SET NULL**; `difficulty ∈ easy/medium/hard` | `questions_assessment_idx`, `questions_difficulty_idx` | `0005:105` |

### 1.3 Answer keys, submissions, XP

| # | Table | Keys / constraints | Indexes | RLS |
|---|---|---|---|---|
| 11 | `answer_keys` (`0005:45-50`) | PK/FK `question_id`→questions CASCADE; `correct_index >= 0`; `explanation <= 600` | PK only | `0005:106` |
| 12 | `submissions` (`0006:7-17`) | PK `id`; **UNIQUE `(student_id, assessment_id, attempt_no)`**; `attempt_no >= 1`; `score/total/xp_awarded >= 0` | `submissions_student_idx (student_id, submitted_at desc)`, `submissions_assessment_idx` | `0006:82` |
| 13 | `student_answers` (`0006:22-33`) | PK `id`; FK `submission_id` CASCADE; FK `question_id` CASCADE; **UNIQUE `(submission_id, question_id)`**; `correct_index` and `explanation` are **snapshots** | `student_answers_submission_idx` | `0006:83` |
| 14 | `xp_transactions` (`0006:37-47`) | PK `id`; **UNIQUE `(student_id, source_type, source_id)`**; `amount > 0 AND <= 500`; `source_type ∈ ('assessment')` | `xp_transactions_student_idx` | `0006:84` |
| 15 | `achievements` (`0006:51-59`) | PK `id`; **UNIQUE `(student_id, code)`**; `code ∈ first_quest/perfect_score/steady_learner` | `achievements_student_idx` | `0006:85` |

### 1.4 AI, analysis, interventions, companion, world

| # | Table | Keys / constraints | Indexes | RLS |
|---|---|---|---|---|
| 7 | `agent_runs` (`0004:8-22`) | PK `id`; `kind` CHECK widened 3× (`0005:10-12`, `0007:10-12`, `0009:19-21`) to `lesson_analysis/challenge_generation/learning_analysis/intervention_generation`; `status ∈ succeeded/failed` | `agent_runs_teacher_idx`, `agent_runs_lesson_idx` | `0004:45` |
| 8 | `lesson_objectives` (`0004:27-40`) | PK `id`; FK `lesson_id` CASCADE; `statement` 5–500; `source ∈ ai/teacher`; `approved bool`; FK `agent_run_id` SET NULL | `lesson_objectives_lesson_idx`, partial approved idx | `0004:46` |
| 16 | `learning_analyses` (`0007:14-28`) | PK `id`; FKs `teacher_id`, `classroom_id` CASCADE, `lesson_id` SET NULL; `evidence_snapshot jsonb`, `observations jsonb` | 2 indexes | `0007:33` |
| 17 | `companion_messages` (`0008:11-24`) | PK `id`; FKs student/lesson/assignment CASCADE; `question` 3–600; `answer` 1–3000; `refused bool`; `provider`/`model` | 2 indexes | `0008:29` |
| 18 | `interventions` (`0009:23-39`, +`0010:15-28`) | PK `id`; FKs; `status ∈ draft/approved/assigned`; `scope ∈ class/student` + `interventions_student_scope_check`; `practice_assessment_id`/`follow_up_assessment_id` SET NULL | 2 indexes | `0009:44` |
| 19 | `world_regions` (`0015:18-25`) | PK `id`; UNIQUE `key`; `key/art_key` regex `^[a-z0-9-]{2,40}$` | PK/unique | `0015:44` |
| 20 | `world_locations` (`0015:27-40`) | PK `id`; UNIQUE `(region_id, key)`; FK CASCADE; `x,y ∈ [0,100]` | `world_locations_region_idx` | `0015:45` |

**Functions (12):** `handle_new_user`, `set_profile_updated_at` (`0001:29-63`); `is_teacher`,
`teaches_classroom`, `is_classroom_member`, `join_classroom_by_code` (`0002:47-167`);
`mark_lesson_studied` (`0003:36`); `assert_answer_in_range`, `assert_existing_answers_in_range`
(`0005:54,83`); `xp_for_questions`, `level_for_xp` (`0006:62,74`); `submit_challenge`
(`0006:137`). All `SECURITY DEFINER` helpers pin `set search_path = ''`.
**Triggers (7):** `on_auth_user_created`, `profiles_updated_at`, `lessons_updated_at`,
`lesson_objectives_updated_at`, `answer_keys_in_range`, `questions_answers_in_range`,
`assessments_updated_at`.

---

## 2. What is NOT stored (explicitly asked)

| Question | Answer | Evidence |
|---|---|---|
| Is there a streak? | **No.** No column, table or function anywhere in `supabase/` (grep `streak` → 0 hits). No daily-activity store; only `created_at`/`submitted_at`/`studied_at` timestamps. | `grep streak supabase/**` → empty |
| Are level thresholds stored? | **No.** One hardcoded formula: `level = greatest(1, 1 + greatest(xp,0)/100)` — linear, 100 XP/level, no curve, no cap, no table. Mirrored in TS `src/lib/learning/xp.ts:16-18` and asserted by `npm run check:world`. | `0006:74-80`, `src/lib/learning/xp.ts:16` |
| Are intervention follow-up *results* stored? | **No outcome record.** Only `interventions.status ∈ draft/approved/assigned` — there is no `evaluated`/`completed` state and no stored before/after verdict. The comparison is recomputed on every page load from `submissions` for the challenge/practice/follow_up assessments. | `0009:32`, `src/lib/teacher/analytics.ts:324-364`, `src/app/teacher/analytics/page.tsx:298-321` |
| Is per-student world state stored? | No — deliberate; node state is derived (`0015:12-14`). |
| Is publish history stored? | **No.** `assessments` keeps only current `status` + `published_at`; no `unpublished_at`, no history. This is why "no submission while unpublished" is unverifiable retrospectively (`docs/TEST_REPORT.md:147`). |
| Is there a `quest_nodes` table? | No — documented as deliberate (`0015:3-5`). |
| Regrade / score correction records? | **No.** No UPDATE grant on `submissions`/`student_answers` for anyone; no regrade RPC; `is_correct` and `correct_index` are frozen at grading time (`0006:28-31`). |
| Audit log of security events / AI calls? | `agent_runs` covers AI calls only (teacher-visible). No auth-failure, join-attempt, or admin audit log. |
| Org/school tenancy, notifications, consent, retention? | None. The only tenancy boundary is `teacher_id` + classroom membership. |

---

## 3. Answer-key protection (the expected P0) — **NOT exposed**

**Conclusion: CONFIRMED SAFE at the row level.** Three independent structural facts:

1. **The question row cannot reveal the answer.**
   `questions` has no correctness column: `-- No is_correct column by design: correctness lives in answer_keys only` (`0005:37`). `options text[]` is plain strings (`0005:38`).

2. **`answer_keys` has exactly one policy, and it is teacher-only.**
   ```
   create policy "Teachers manage answer keys on their own assessments"
     on public.answer_keys for all to authenticated
     using (exists (select 1 from public.questions q join public.assessments a on a.id = q.assessment_id
                    where q.id = question_id and a.teacher_id = (select auth.uid())))
     with check (...same...);                                    -- 0005:155-168
   ```
   No student policy exists (`0005:154`: *"There is deliberately no student policy"*). A student
   therefore matches zero policies ⇒ zero rows, even though `authenticated` holds
   `select, insert, update` (`0005:111`, narrowed by `0014:27` removing `delete`). These are
   *vacuously permissive grants with RLS as the real gate* — a deliberate, documented trade-off
   (`docs/KNOWN_LIMITATIONS.md:148-171`), and `FORCE ROW LEVEL SECURITY` must stay **off** because
   `submit_challenge()` reads the key under owner rights.
   Live confirmation exists in the repo's own report: `pg_policies` shows 1 policy, teacher-only,
   `authenticated = INSERT, SELECT, UPDATE`, no `DELETE`, `anon = none`, `relforcerowsecurity=false`
   (`docs/SMOKE_TEST_REPORT.md` DB-07/DB-08/DB-09, recorded 2026-11-03).

3. **Grading is the only consumer, and it is server-side.**
   `submit_challenge` joins `answer_keys` inside `SECURITY DEFINER` (`0006:199-205`) and returns
   only per-question feedback after the row is written. Students never `select` it.

**Residual exposure that is by design and must be understood as such:** after a submission,
`student_answers` stores `correct_index` + `explanation` (`0006:22-33`) and the student's own read
policy exposes them (`0006:105-110`). So the key becomes visible **to that student, for that
assessment, after attempt 1** — that is the feedback feature. The integrity consequence is BE-06
(retakes are reachable via RPC/PostgREST even though the UI hides the form), not a key leak.

**What would turn this into a P0:** removing/RUPLOADING the policy, enabling `FORCE RLS`, or
shipping `world`-style `using (true)` on `answer_keys`. None is present.

---

## 4. RLS matrix (final state — 41 distinct policies across 20 tables)

`4` `create policy` statements are replacements (`0011` ×1, `0013` ×3), so 45 statements → 41
distinct policies. Every policy is `to authenticated`; there is no policy for `anon` anywhere.

| Table | RLS | Student SELECT | Student write | Teacher SELECT | Teacher write | Policies |
|---|---|---|---|---|---|---|
| `profiles` | on | **own row only** | own `display_name, avatar_key, onboarding_completed` (column grant) | **own row only** ⚠ | own row | 2 |
| `classrooms` | on | member's classes | none | own classes | own classes (IUD) | 4 |
| `classroom_memberships` | on | own memberships | via RPC only | own classes | insert/delete (no update) | 3 |
| `lessons` | on | assigned via member class | none | own lessons | own lessons (ALL) | 2 |
| `lesson_assignments` | on | member classes | none | own classes | insert/delete | 3 |
| `lesson_study_progress` | on | own rows | via RPC only | own classes | none | 2 |
| `agent_runs` | on | **none** | none | own runs | insert/delete (no update) | 3 |
| `lesson_objectives` | on | approved + assigned lesson | none | own objectives | ALL (own) | 2 |
| `assessments` | on | published + assigned lesson | none | own | ALL (own) | 2 |
| `questions` | on | published + assigned lesson | none | own assessments | ALL (own) | 2 |
| `answer_keys` | on | **NONE** ✅ | none | own assessments | ALL (own) | 1 |
| `submissions` | on | own | none (RPC only) | own classes | none (RPC only) | 2 |
| `student_answers` | on | own | none (RPC only) | own classes | none (RPC only) | 2 |
| `xp_transactions` | on | own | none (RPC only) | **none** ⚠ | none | 1 |
| `achievements` | on | own | none (RPC only) | **none** ⚠ | none | 1 |
| `learning_analyses` | on | **none** | none | own | insert/delete | 3 |
| `companion_messages` | on | own thread | **INSERT** (client-writable ⚠) | own classes | none | 3 |
| `interventions` | on | **none** ✅ | none | own classes | ALL (own classes) | 1 |
| `world_regions` | on | all authenticated | none | all authenticated | none | 1 |
| `world_locations` | on | all authenticated | none | all authenticated | none | 1 |

**Isolation verdict.**
- **Student isolation: HOLDS** on every personal table (`student_id = (select auth.uid())` /
  `s.id = submission_id and s.student_id = auth.uid()`). Verified by reading each policy
  (`0006:91-129`, `0008:36-38`, `0003:22-24`).
- **Classroom isolation: HOLDS** for content — `public.is_classroom_member(...)` /
  `public.teaches_classroom(...)` appear in every content policy; a teacher sees only own classes,
  and `lesson_assignments` insert requires both `teaches_classroom(classroom_id)` **and**
  `lessons.teacher_id = auth.uid()` (`0002:130-135`), so a lesson cannot be attached to another
  teacher's class.
- **Correlated-policy class of bug was real and is fixed** (`0011`, `0013`). Note the fixes are
  textual: no regression test enforces them (`docs/KNOWN_LIMITATIONS.md:185-188`).
- **Flagged permissive policy:** only `world_regions`/`world_locations` `using (true)`
  (`0015:50-57`). Reviewed as **benign**: SELECT-only, `to authenticated`, no INSERT/UPDATE/DELETE
  policy on either table, content is authored migration data (`0015:47-48`). It becomes a defect
  only if per-school world content or per-student state is ever stored there.
- **No table has RLS disabled.** No policy uses `using (true)` on a mutable table.

---

## 5. Submission integrity, idempotency, and XP

### 5.1 Can a student submit twice?

**Yes — by design at the DB level, hidden at the UI level.** `submit_challenge` computes
`v_attempt := max(attempt_no)+1` and inserts a new row (`0006:191-197`); `unique
(student_id, assessment_id, attempt_no)` makes each attempt distinct. The quest page only renders
the form when no submission exists (`src/app/student/quest/[assignmentId]/page.tsx:320`), but the
server action and RPC accept replays. Confirmed by the project's own test:
`docs/TEST_REPORT.md:79-80` (D6/D7 — an RPC replay produced `attempt_no=2`).

Consequences (finding BE-06):
- XP is **not** duplicated: pre-check + unique + `found` guard (`0006:236-256`). ✅
- The latest attempt's `score/total` is what the student sees, and all attempts are counted by the
  analysis fact sheet (`src/lib/learning/analysis.ts:173-205`; documented in
  `docs/KNOWN_LIMITATIONS.md:95-116` as 5a).
- `student_answers.correct_index` is readable after attempt 1, so attempt 2 can be perfect.

### 5.2 Are attempts/XP idempotent?

| Path | Idempotent? | Mechanism |
|---|---|---|
| XP award | **Yes** | `unique (student_id, source_type, source_id)` (`0006:45-47`) + pre-check (`0006:236-239`) + `on conflict do nothing` + `found` guard (`0006:241-256`) |
| `lesson_study_progress` | **Yes** | `on conflict do nothing` (`0006:263-267`, `0003:59-61`) |
| Achievements | **Yes** | `unique (student_id, code)` + `on conflict do nothing` (`0006:269-283`) |
| Submission row | **No — creates a new attempt** | `attempt_no` increments (`0006:191-197`) |
| `companion_messages` | **No — append-only by design** | `grant select, insert` only (`0008:34`) |
| `classroom_memberships` | Yes | `on conflict do nothing` (`0002:161-163`) |
| `lesson_assignments` | Yes | client `upsert` on `(lesson_id, classroom_id)` (`src/app/actions/learning.ts:67`) |

**Known race (pre-documented):** `select coalesce(max(attempt_no),0)+1` is read-modify-write
(`0006:191`). Two concurrent submits compute the same `attempt_no`; the unique constraint rejects
the loser and the raw error is surfaced (`docs/TEST_REPORT.md:94-99`, defect #6). No duplicate XP
is possible. Finding BE-19.

### 5.3 XP ledger reconciliation

`profiles.xp` is a denormalised cache updated in the same statement as the ledger insert:
```sql
insert into public.xp_transactions (...) values (...) on conflict (...) do nothing;
if found then
  v_awarded := v_award;
  update public.profiles set xp = xp + v_award,
         level = public.level_for_xp(xp + v_award) where id = v_student;   -- 0006:244-253
end if;
```
Postgres evaluates the SET expressions against the old row, so `xp + v_award` is correct.
There is **no constraint or trigger** asserting `profiles.xp = sum(xp_transactions.amount)` and no
reconciliation job; the invariant exists only as a SQL checkpoint
(`supabase/tests/e2e_checkpoints.sql:90-96`) and a NOT-VERIFIED smoke check DB-05.

**XP is awarded once per *assessment*, not once per lesson** — `source_type` is a single value
`'assessment'` (`0006:42`) with no `kind`. Because a lesson can carry `challenge` + `practice` +
`follow_up` assessments (`0009:15`), one lesson yields up to **three** XP awards. Worse, the reason
string is hardcoded `'Challenge completed'` for all three (`0006:245`) and the quest page displays
`xp_awarded` for practice too (`.../quest/[assignmentId]/page.tsx:354`) while the card copy calls
practice "not graded as mastery" (`.../quest/[assignmentId]/page.tsx:28`). Finding BE-05.

---

## 6. Server actions / API boundaries

All 26 exported server actions, and the server-side gate each performs. **Every one re-checks
the DB role server-side — none relies on UI or layout.** (`requireActionRole` reads
`profiles.role` from Postgres: `src/lib/auth/action-role.ts:12-23`.)

| Action | File:line | Gate | Writes |
|---|---|---|---|
| `signIn` | `actions/auth.ts:16` | validates, then reads `profiles.role` and refuses unknown accounts (`:49-58`) | session |
| `signOut` | `auth.ts:63` | none needed (own session) | session |
| `createClassroom` | `learning.ts:16` | `requireActionRole("teacher")` | `classrooms` insert (server sets `teacher_id`) |
| `createLesson` | `learning.ts:44` | teacher | `lessons` insert |
| `assignLesson` | `learning.ts:63` | teacher | `lesson_assignments` upsert (ownership enforced by RLS) |
| `joinClassroom` | `learning.ts:74` | `requireActionRole("student")` | `join_classroom_by_code` RPC |
| `saveStudentOnboarding` | `learning.ts:84` | student | `profiles` own row |
| `markLessonStudied` / `FromForm` | `learning.ts:104,114` | student | `mark_lesson_studied` RPC |
| `submitChallenge` | `challenges.ts:21` | student | `submit_challenge` RPC only |
| `askCompanion` | `companion.ts:24` | student | `companion_messages` insert |
| `generateChallenges` | `assessments.ts:47` | teacher | `agent_runs`, `assessments`, `questions`, `answer_keys` |
| `updateQuestion` | `assessments.ts:204` | teacher | `questions`, `answer_keys` upsert, reset to draft |
| `deleteQuestion` | `assessments.ts:259` | teacher | `questions` delete (cascades answers), reset to draft |
| `approveAssessment` | `assessments.ts:282` | teacher + explicit `teacher_id` compare (`:293`) | `assessments.status='approved'` |
| `publishAssessment` | `assessments.ts:311` | teacher + explicit `teacher_id` + `status==='approved'` (`:322-323`) | `assessments.status='published'` |
| `unpublishAssessment` | `assessments.ts:336` | teacher (ownership via RLS only) | `status='approved'` |
| `analyzeLesson` | `lesson-objectives.ts:37` | teacher + `teacher_id` in query | `agent_runs`, `lesson_objectives` |
| `updateObjective` | `lesson-objectives.ts:145` | teacher + `teacher_id` | `lesson_objectives` |
| `deleteObjective` | `lesson-objectives.ts:185` | teacher + `teacher_id` | `lesson_objectives` |
| `addObjective` | `lesson-objectives.ts:204` | teacher + owned lesson | `lesson_objectives` |
| `approveLessonObjectives` | `lesson-objectives.ts:243` | teacher + `teacher_id` | `lesson_objectives` |
| `createIntervention` | `interventions.ts:23` | teacher + classroom/lesson/objective all `teacher_id`-filtered (`:38,41,44-50`) | `agent_runs`, 2×`assessments`, `questions`, `answer_keys`, `interventions` |
| `approveIntervention` | `interventions.ts:179` | teacher + status `draft` (`:195`) | `interventions.status='approved'` |
| `assignIntervention` | `interventions.ts:213` | teacher + status `approved` (`:229`) | publishes both assessments + `interventions.status='assigned'` |
| `generateLearningAnalysis` | `analysis.ts:21` | teacher + owned classroom (`:34`) | `agent_runs`, `learning_analyses` |

**Boundary observations (all P3):**
- Three actions (`unpublishAssessment`, `updateQuestion`, `deleteQuestion`) rely on RLS for
  ownership instead of an explicit `teacher_id` predicate — RLS does enforce it, so this is
  defence-in-depth only (BE-17).
- **Status transitions are application-only.** `assessments.status` is a free text CHECK, so a
  teacher's own client can PATCH `draft → published` directly, bypassing approve. Impact is limited
  to the teacher's own content, but the "AI output needs approval before students see it" invariant
  is not enforced by the database (BE-17).
- **`assignIntervention` publishes both assessments without requiring `status='approved'` on them**
  (`interventions.ts:234-238`); only the *intervention* row is approval-gated. Same class of issue.
- `submitChallenge` forwards the raw Postgres error message to the student
  (`challenges.ts:66`), e.g. a unique-constraint text — information disclosure (BE-19).

**Auth middleware:** `proxy.ts:4-38` refreshes the Supabase session on every non-static route but
does **not** authorize (correct — authorization is per-page via `requireRole` and per-action via
`requireActionRole`). Pages that gate: `teacher/layout.tsx`→`requireRole("teacher")`,
`student/layout.tsx`→`requireRole("student")`, plus each page re-checks.

---

## 7. AI safety

**Approval gates (all good):**

| AI artefact | Persisted where | Student-visible before teacher action? |
|---|---|---|
| Lesson objectives | `lesson_objectives.approved=false` by default (`0004:36`); student policy requires `approved` (`0004:74-83`, fixed by `0013:20-30`) | **No** |
| Challenges + answer keys | `assessments.status='draft'` (`0005:19`); student policy requires `status='published'` (`0005:123-131`, fixed `0013:41-51`); keys never visible | **No** |
| Interventions | `status='draft'` → `approved` → `assigned`; practice/follow-up assessments stay `draft` until assignment publishes them | **No** |
| Learning analysis | `learning_analyses` is teacher-only, no student policy (`0007:54`) | **No** |
| **Companion answer** | `companion_messages.answer`, inserted by the student's own session (`companion.ts:94-104`) | **YES — immediately, without approval** (`.../quest/[assignmentId]/page.tsx:289`) |

**Prompt-injection boundaries (better than typical):**
- Companion receives *only* the lesson text, approved objectives and 3 previous turns — never the
  assessment or key (`companion.ts:50-65`, documented `companion.ts:19-22`).
- Output is JSON-schema validated (`companion.ts:50-55`), and a non-refusal must cite 1–3 quotes
  that are **verified as substrings of the lesson** (`companion.ts:99-105`); a refusal must cite
  nothing (`:95-97`). So an injected instruction that makes the model invent content fails
  validation or forces a lesson quote.
- Challenge generation validates every question against objectives and options count
  (`src/lib/ai/challenge.ts`), and lessons/questions are bounded in size (`prompts.ts:25,58`).
- Residual: the quote-substring check proves *grounding*, not *safety* — an injected answer can
  still be off-topic or age-inappropriate as long as it quotes the lesson. There is **no output
  moderation and no profanity/safeguarding filter** (BE-13).

**Where AI output *is* persisted as student-visible truth without approval:** only the companion
answer, which is by explicit design ("support, not evidence", `0008:1-9`). It cannot award XP or
mark completion. Mitigation present: the teacher can read all transcripts for their classes
(`0008:55-62`). But see BE-10: the same table is writable by the student's own session, so a
teacher reading "what the AI said" is reading an **unauthenticated** transcript.

---

## 8. Migrations

- **Additive and ordered: YES.** 15 files, `202611010001`…`202611010015`, strictly increasing.
  No `drop table`, `truncate`, `delete from`, `drop column`, `drop schema` anywhere in
  `supabase/migrations/` (verified by grep — 0 hits).
- **Destructive statements:** none. The only `drop` statements are
  `drop policy if exists` ×6 (`0011:23`, `0013:18,39,61`, `0015:49,54`) plus
  `drop constraint if exists` / `drop constraint` for the `agent_runs_kind_check` widening
  (`0005:10`, `0007:10`, `0009:19`) and the `assessments` uniqueness move (`0009:14`).
  The constraint drops are **narrowing-safe**: each is immediately re-added with a superset value
  list, and the `assessments` swap (`unique(lesson_id)` → `unique(lesson_id, kind)`) keeps any row
  that satisfied the old constraint.
- **Idempotency:** the numbered files are *not* idempotent by design (fresh-install only);
  `PENDING_MIGRATIONS.sql` is generated to be re-runnable and contains `0010`–`0015`
  (`scripts/db/build-migration-files.mjs:39`).
- **Deployment artefact defect:** `supabase/apply_all.sql` is a **third** bundle that stops at
  migration `0011`. Its header claims it "brings a Supabase project up to the current schema"
  (`apply_all.sql:1-14`) and lists `1/11`…`11/11` (`apply_all.sql:69,1375`). Grep confirms it
  contains **no** `grade_level`, **no** `world_regions`, **no** `0013` policy fixes, **no** `0014`
  revoke. It is also no longer produced by the generator (which writes only
  `ALL_MIGRATIONS.sql` + `PENDING_MIGRATIONS.sql`, `build-migration-files.mjs:57-127`) and is not
  referenced by `docs/DEPLOYMENT.md` (which points to `ALL_MIGRATIONS.sql:42` and
  `PENDING_MIGRATIONS.sql:51`). Finding **BE-11**.

---

## 9. Findings

### P1 — must fix before any pilot

---

#### BE-01 — Classroom join codes are guessable and unthrottled ⇒ unauthorized enrollment, cross-class content access, analytics poisoning

**Type:** CONFIRMED DEFECT (security) · **Role:** any authenticated student · **Area:** enrollment

**Evidence.**
- Code space is **24 bits**: `join_code text not null unique default upper(substring(replace(gen_random_uuid()::text, '-', '') from 1 for 6))` (`0002:15`) — 6 hex characters = 16^6 = **16,777,216** possible codes, no expiry, no rotation.
- The lookup is `SECURITY DEFINER`, so it bypasses the `classrooms` RLS that keeps other teachers' rooms hidden, and it reports success/failure distinctly:
  ```sql
  select id into selected_classroom from public.classrooms where join_code = upper(trim(p_join_code));
  if selected_classroom is null then raise exception 'Class code not found'; end if;
  insert into public.classroom_memberships ... on conflict do nothing;      -- 0002:153-163
  ```
- No attempt counter, no rate limit, no teacher approval, no cap on memberships. The app layer adds nothing either: `joinClassroom` calls the RPC directly (`src/app/actions/learning.ts:74-82`).

**Reproduction.** As any student, loop `POST /rest/v1/rpc/join_classroom_by_code {"p_join_code":"XXXXXX"}`. Each 200 response is a class joined (the RPC returns the classroom id). With N classes in a project, expected guesses to find one is 16.7M/N — for 100 classes, ~168k requests. Persisted membership survives; teachers have a delete policy but no UI to remove (`0002:113-115`).

**Impact.** (a) read access to that class's `lessons` content, approved objectives, published `assessments`/`questions` (`0002:120-125`, `0004:74-83`, `0005:123-152`); (b) write access: submit challenges, append companion messages, mark study — so the intruder appears in **teacher analytics** as an enrolled student (`studentInsights` over `classroom_memberships`, `src/lib/teacher/analytics.ts:222-259`) and can distort completion %, accuracy and objective evidence; (c) teacher join codes are the only access control the product has.

**Fix (cheapest first).** 1) raise entropy to ≥10 chars base32 (`upper(substring(encode(gen_random_bytes(8),'base64'),1,10))`-style, exponent 32) and make codes rotatable; 2) add a per-student attempt ledger + ban after K failures (needs a table + RPC guard); 3) make enrollment request-based (student requests, teacher approves) or invite-link based; 4) log join attempts in `agent_runs`-style audit table.
**Test.** SQL test: 10k random-failure attempts must be blocked/limited; RLS test: a student who never joined must see 0 rows in `classrooms/lessons/assessments` of that room (this is the missing Section I of `docs/TEST_REPORT.md:150-158`).

---

#### BE-02 — Regenerating challenges silently destroys every graded student answer; submissions keep stale scores

**Type:** CONFIRMED DEFECT (data integrity / evidence destruction) · **Role:** teacher · **Area:** assessments

**Evidence.**
- `student_answers.question_id` cascades on question delete: `question_id uuid not null references public.questions (id) on delete cascade` (`0006:25`).
- `generateChallenges` deletes all questions of the assessment before re-inserting:
  `const { error: clearError } = await supabase.from("questions").delete().eq("assessment_id", assessment.id);` (`src/app/actions/assessments.ts:163`).
- The assessment row itself is **upserted on the same id** (`onConflict: "lesson_id,kind"`, `assessments.ts:142-159`), so existing `submissions` stay attached with their old `score/total` while their `student_answers` rows are gone.
- Same pattern in interventions: `await supabase.from("questions").delete().eq("assessment_id", assessment.id);` (`src/app/actions/interventions.ts:126`).
- Single-question delete does the same for that question: `deleteQuestion` → `questions.delete()` (`assessments.ts:272`).
- The UI gives **no warning**: the control is labelled "Regenerate challenges" (`src/features/teacher-studio/components/AssessmentPanel.tsx:79`) and the explanatory copy only mentions losing publication state (`AssessmentPanel.tsx:92-95`).

**Reproduction.** Teacher A publishes a challenge, student submits (4/5). Teacher A clicks "Regenerate challenges". `submissions` still shows 4/5; `student_answers` for that submission is now empty; `/teacher/analytics` objective evidence drops to "none"; class analysis fact sheet reports 0 answers while completion % still counts the pair.

**Impact.** Permanent, unrecoverable loss of the only per-question graded record — the evidence the product's teacher-facing claims rest on (`evidence_snapshot`, objective accuracy, intervention before/after). No backup exists inside the app (no soft delete, no history). Findings BE-02 and BE-25 compound: an analytics figure can change without any new student activity.

**Fix.** Either (a) version assessments: on regenerate create a new `assessments` row and retire the old one (`status='archived'`, add `superseded_by`), so old questions/answers survive; or (b) soft-delete questions (`deleted_at`) and keep them for grading history, hiding only from new submissions; plus (c) block regeneration when submissions exist unless the teacher confirms, and never mutate a published assessment in place. Also add a `student_answers` retention rule: deleting a question must not delete graded answers (make `question_id` nullable / ON DELETE SET NULL + snapshot `prompt`/`options`).
**Test.** Seed 1 submission, run each of `generateChallenges`, `createIntervention` (same lesson), `deleteQuestion`; assert `student_answers` count unchanged and `submissions.score` still reconcilable to stored answers.

---

#### BE-03 — A question with no answer key is silently skipped during grading (`inner join`), while `total` counts it

**Type:** CONFIRMED DEFECT (grading correctness, latent) · **Role:** student (victim) / teacher · **Area:** grading
**Prerequisite state:** a `questions` row without an `answer_keys` row — exactly the invariant the project lists as NOT VERIFIED (DB-06, `docs/SMOKE_TEST_REPORT.md`).

**Evidence.**
```sql
select count(*) into v_total from public.questions q where q.assessment_id = p_assessment;   -- counts ALL questions (0006:186)
for v_question in
  select q.id, q.options, k.correct_index, k.explanation
  from public.questions q
  join public.answer_keys k on k.question_id = q.id        -- INNER JOIN: keyless questions vanish (0006:199-204)
  where q.assessment_id = p_assessment ...
```
So for N questions and K keys, the loop runs K times, `v_total = N`, and:
- no `student_answers` row is written for the keyless question and its submitted choice is never validated;
- `v_score <= K < N`, therefore `perfect_score` (requires `v_score = v_total`, `0006:272`) is **unreachable**;
- the student sees "2/3 correct" and never sees the missed question's feedback;
- analytics counts 2 answers while `submissions.total` says 3.
How the state can arise: `generateChallenges` inserts questions **then** keys one by one; any `keyError` aborts with a redirect after earlier rows have already been committed (`assessments.ts:166-189`). `approveAssessment` only checks `count(questions) > 0` (`assessments.ts:295-299`), and the teacher editor renders `correctIndex: key?.correct_index ?? 0` (`src/app/teacher/page.tsx:87`), so a missing key is displayed as a plausible "option 0". The teacher can then approve and publish.

**Reproduction.** Insert a `questions` row without an `answer_keys` row, publish the assessment, then submit valid choices for every question. Observe `score < total`, no error, no `student_answers` row for the keyless question, and `v_score = v_total` never true.

**Impact.** Silent misgrade + unachievable full marks + wrong feedback shown to a child + analytics undercount. No error is ever surfaced to teacher or student.

**Fix.** In `submit_challenge`: `left join public.answer_keys` and `raise exception 'This question has no answer key'` when `correct_index is null`; assert `count(keys) = v_total` before grading. In `approveAssessment`: refuse approval unless every question has a key. Long-term: a deferred constraint trigger (`after insert/delete on questions/answer_keys`) that rejects publishing an assessment whose questions and keys are not 1:1. Add the DB-06 invariant as a migration test.
**Test.** `select count(*) from questions q left join answer_keys k on k.question_id=q.id where k.question_id is null` must be 0; unit-test the RPC against a keyless question and assert an exception.

---

### P2 — fix before launch

---

#### BE-04 — Teachers cannot read any student profile, so every student renders as "Student"

**Type:** CONFIRMED DEFECT (functional, RLS over-restriction) · **Role:** teacher
**Evidence.** Only profile policies are self-scoped:
```
using ((select auth.uid()) = id)          -- "Users can read their own profile", 0001:18-21
```
No teacher/class-scoped SELECT policy exists in any migration. The app assumes there is one:
`supabase.from("profiles").select("id, display_name").in("id", studentIds)` (`src/app/teacher/analytics/page.tsx:69-74`) and the embedded form `classroom_memberships().select("student_id, profiles(display_name)")` (`src/app/teacher/classrooms/[classroomId]/page.tsx:115`, `src/app/actions/analysis.ts:142`). PostgREST returns `null` for the embed, and both call sites fall back to `"Student"` (`src/lib/teacher/analytics.ts:244`, `classroom/page.tsx:118`, `analysis.ts:148`).
Product intent is explicit: "Choose a learner marker and the name **your teacher will see**" (`src/app/student/page.tsx:204`).
**Impact.** (a) every student row in analytics and the class page is labelled "Student" — unusable for a teacher with >1 student; (b) `evidence_snapshot` / `learning_analyses` persist those placeholder names, so AI observations talk about "Student"; (c) sorting by name degenerates.
**Fix.** Add a scoped policy: teacher may select students who are members of a classroom they teach —
```sql
create policy "Teachers read students in their classes" on public.profiles for select to authenticated
using (exists (select 1 from public.classroom_memberships m join public.classrooms c on c.id = m.classroom_id
               where m.student_id = profiles.id and c.teacher_id = (select auth.uid())));
```
(column-level grant already limits exposure to the row; consider exposing only `id, display_name, xp, level`).
**Test.** As teacher T: `select id, display_name from profiles where id = <own student>` → 1 row; `<other teacher's student>` → 0 rows.

---

#### BE-05 — XP is awarded for ungraded practice and follow-up checks, and labelled "Challenge completed"

**Type:** CONFIRMED DEFECT (economy/progression semantics) · **Role:** student/teacher
**Evidence.**
- `source_type text not null check (source_type in ('assessment'))` — assessment **kind is not recorded** on the ledger (`0006:42`), so `unique (student_id, source_type, source_id)` (`0006:46`) means "once per assessment row", not "once per challenge".
- One lesson can hold three assessments: `kind in ('challenge','practice','follow_up')` + `unique (lesson_id, kind)` (`0009:11-15`). Therefore a single lesson can award XP three times.
- Reason is hardcoded regardless of kind: `values (v_student, v_award, 'Challenge completed', 'assessment', p_assessment)` (`0006:244-245`) — already logged as an open low defect (`docs/TEST_REPORT.md:91-93`).
- The quest page shows the award for practice (`.../quest/[assignmentId]/page.tsx:354`) while its own header says practice "is not graded as mastery — it is here to help the idea settle" (`.../quest/[assignmentId]/page.tsx:28`), and the XP preview only appears for challenges (`.../quest/[assignmentId]/page.tsx:316`).
**Impact.** Level and XP become a function of how many practice sets a teacher generates, not of understanding — directly contradicting the design note "XP rewards understanding, not speed" (`0006:61`). A student's displayed "XP remaining to next level" (`src/lib/learning/xp.ts:21-25`) is not comparable between classes.
**Fix.** Add `kind` (or `source_kind`) to `xp_transactions`, award only for `challenge` (or apply different weights), and make `reason` kind-aware. Consider `unique (student_id, source_type, source_id)` → keep, but gate on kind in the RPC.
**Test.** Seed one lesson with challenge+practice+follow_up, submit all three: assert exactly one `xp_transactions` row and no XP change from practice/follow-up.

---

#### BE-06 — Retakes are reachable via RPC/PostgREST even though the UI hides them; attempt 1 leaks the full key

**Type:** CONFIRMED DEFECT (integrity) + POTENTIAL RISK · **Role:** student · **Area:** grading/analytics
**Evidence.**
- No server-side "one attempt" rule: `select coalesce(max(s.attempt_no), 0) + 1 into v_attempt ... insert into submissions ...` (`0006:191-197`); no check for an existing submission.
- UI-only guard: form renders only when `!submission` (`.../quest/[assignmentId]/page.tsx:320`), and the project's own report says retakes are "not implemented in the UI" (`docs/TEST_REPORT.md:87-90`).
- After attempt 1 the student can read `correct_index` and `explanation` for every question (`0006:22-33`, read policy `0006:105-110`), and can replay the action/RPC to submit a perfect attempt.
- The class fact sheet counts every answer row (`src/lib/learning/analysis.ts:173-205`), so the perfect retake raises the class accuracy — documented as limitation 5a (`docs/KNOWN_LIMITATIONS.md:95-116`) but not as an exploit path.
**Impact.** A student can inflate the accuracy their teacher sees (and the frozen `evidence_snapshot`) without learning anything. Completion and XP are unaffected (good), but grade reporting is steerable.
**Fix.** Pick and encode one policy in the DB: (a) reject a second attempt unless a teacher enables it; (b) keep all attempts but have `buildAnalysisFacts` use latest-per-student-per-assessment (or first) — requires changing the fact sheet contract; (c) if retakes are intended, stop copying `correct_index` into student-readable rows until all attempts are exhausted.
**Test.** Call `submit_challenge` twice → second call must either fail (`attempt_no` unique/explicit guard) or be excluded by an asserted fact-sheet rule.

---

#### BE-07 — Objective/student accuracy mixes challenge, practice and follow-up evidence

**Type:** POTENTIAL RISK (analytics validity) · **Role:** teacher
**Evidence.** The class analysis collects **every** assessment of the class's lessons with no `kind` filter:
`const { data: assessmentRows } = await supabase.from("assessments").select("id").in("lesson_id", lessonIds);` (`src/app/actions/analysis.ts:85-86`), then all submissions/answers for those ids (`:101-136`). Teacher analytics does the same for evidence (`src/app/teacher/analytics/page.tsx:154-157, 206-226`) while filtering **completion** to `kind === "challenge"` (`src/lib/teacher/analytics.ts:99-101`).
**Impact.** Practice is taught content administered *after* the gap was identified; counting it as evidence inflates accuracy and can turn a real "gap" into "on-track" (thresholds in `src/lib/learning/analysis.ts:36-45`). The frozen `evidence_snapshot` then records a blend that cannot be re-derived as "what the class knows before intervention", which undermines the intervention before/after comparison the product sells.
**Fix.** Filter by kind per metric (baseline = `challenge`, movement = `follow_up`, practice = diagnostic only) and carry `kind` into the fact rows; show the kind next to each accuracy figure.
**Test.** Seed challenge 40% + practice 100%; assert class-level accuracy is reported separately by kind and the baseline stays 40%.

---

#### BE-08 — A second intervention on the same lesson silently overwrites the first intervention's practice and follow-up questions

**Type:** CONFIRMED DEFECT (data integrity) · **Role:** teacher
**Evidence.** `writeAssessment` upserts on `(lesson_id, kind)`:
`{ lesson_id: lesson!.id, kind, ... }` `{ onConflict: "lesson_id,kind" }` (`src/app/actions/interventions.ts:106-123`), then deletes and re-inserts that assessment's questions (`:126-150`).
**Impact.** One lesson supports only one practice and one follow-up, ever. Creating practice for a second objective replaces the first intervention's questions; both `interventions` rows keep pointing at the same assessment ids (`0009:33-34`), so the first intervention's "assigned" students get different content than it approved, and the first intervention's before/after comparison now uses the second objective's questions (`sideEvidence` filters by objective, `src/lib/teacher/analytics.ts:374-391` → 0 attempts). Student answers for the replaced questions cascade away (BE-02).
**Fix.** Give assessments a per-intervention identity (`intervention_id` FK, unique `(intervention_id, kind)`) or version them; forbid reusing `(lesson_id, kind)` for `practice`/`follow_up`.
**Test.** Two interventions on one lesson: assert 4 distinct assessment rows and that each intervention's ids resolve to its own questions.

---

#### BE-09 — Re-running "Analyse lesson" deletes previously approved AI objectives and nulls every reference to them

**Type:** CONFIRMED DEFECT (data integrity) · **Role:** teacher
**Evidence.** Re-analysis removes all AI-sourced objectives:
`delete().eq("lesson_id", lesson.id).eq("teacher_id", user.id).eq("source", "ai")` (`src/app/actions/lesson-objectives.ts:117-122`), and the bulk approve action does **not** re-source them to `teacher` (`approveLessonObjectives` updates only `approved`/`updated_at`, `:249-253`). Only the per-row editor flips `source: "teacher"` (`:173`).
**Impact.** Teacher approves 4 objectives via "approve all", clicks Analyse again (a natural action) → objectives vanish; `questions.objective_id` (`0005:39`) and `interventions.objective_id` (`0009:28`) are `ON DELETE SET NULL`, so every generated question loses its objective attribution and every intervention loses its target (analytics then reports "This intervention has no target objective", `src/lib/teacher/analytics.ts:328-330`). Student-visible objectives disappear from the quest page (`.../quest/[assignmentId]/page.tsx:104-109`).
**Fix.** Never delete approved objectives: replace only `approved = false AND source = 'ai'`; mark superseded objectives instead of deleting; keep `objective_id` links intact.
**Test.** Approve objectives → re-run analysis → assert approved rows still exist and `questions.objective_id` is non-null.

---

#### BE-10 — `companion_messages` answers are writable by the student's own session, so a teacher's "AI oversight" transcript can be forged

**Type:** CONFIRMED DEFECT (trust boundary) · **Role:** student (malicious) · **Area:** AI safety
**Evidence.** Students hold `grant select, insert on table public.companion_messages to authenticated` (`0008:34`), and the INSERT policy constrains only ownership/target, never content:
```sql
with check (student_id = (select auth.uid()) and exists (select 1 from lesson_assignments la
  join classroom_memberships m on m.classroom_id = la.classroom_id
  where la.id = assignment_id and la.lesson_id = public.companion_messages.lesson_id
    and m.student_id = (select auth.uid())))      -- 0008:36-52 (fixed 0013:63-75)
```
`answer`, `provider`, `model`, `refused` are unconstrained columns (`0008:11-23`). The product's stated purpose for the table is adult oversight of AI conversations with minors (`0008:7-8`), and teachers read it directly (`0008:55-62`).
**Impact.** A student can `POST /rest/v1/companion_messages` with an arbitrary 3000-char `answer` and `provider: 'gemini'`, fabricating what "the AI told them" — including content that would be a safeguarding incident, or a benign record to cover a real one. Also enables unbounded table growth. The Next.js action (`src/app/actions/companion.ts:94-104`) is bypassable because it is just a client-side helper over the same REST grants.
**Fix.** Remove the client INSERT grant and write the row from a server-only path: either a `SECURITY DEFINER` RPC that performs nothing but storage is not enough (the client could still call it with a fabricated answer), so either (a) generate the answer inside Postgres/an edge function, or (b) delete the INSERT grant and have the Next.js server insert with a privileged credential that is not shipped to the browser (a documented, minimal use of a service credential limited to this one table), or (c) keep the table but add `author = 'student-recorded'` and stop treating it as evidence in safeguarding workflows. Minimum: revoke INSERT and make `askCompanion` the only writer via a signed payload.
**Test.** As a student, attempt a direct PostgREST insert of `companion_messages` with a fabricated answer → must fail; only the server path succeeds.

---

#### BE-11 — `supabase/apply_all.sql` is a stale third bundle that stops at migration 0011 and would deploy the pre-`0013` over-permissive policies

**Type:** CONFIRMED DEFECT (deployment artefact) · **Role:** operator
**Evidence.** Header claims currency (`supabase/apply_all.sql:1-14`: "brings a Supabase project up to the current schema"), but the file enumerates only `1/11 … 11/11` (`apply_all.sql:69,1375`). Grep finds **no** `grade_level`, **no** `world_regions`, **no** `0013` fix, **no** `0014` revoke, **no** `0015` tables. The generator writes only `ALL_MIGRATIONS.sql` and `PENDING_MIGRATIONS.sql` (`scripts/db/build-migration-files.mjs:57-127`), and `docs/DEPLOYMENT.md:42,51` points at those two — so `apply_all.sql` is an orphan.
**Impact if run on a fresh project.** (a) `classrooms.grade_level/subject/curriculum` missing → every `classrooms` select that names them fails (e.g. `src/app/teacher/page.tsx:38`, `classroom/[classroomId]/page.tsx:41`, `src/app/actions/learning.ts:32-38`), i.e. teacher flows broken; (b) `world_regions`/`world_locations` missing → world data absent (degrades gracefully, `src/lib/world/loader.ts:35-39`); (c) **the pre-`0013` policies are installed**, which are the documented over-permissive versions where "any student in any class could read every approved objective" and "any student in any class could read any published assessment" (`docs/KNOWN_LIMITATIONS.md:176-179`, `0013:13-51`). Answer keys remain protected even in that state.
**Fix.** Delete `apply_all.sql` (safest — it is unreferenced) or regenerate it from the 15 migrations and add it to the generator + the S-11 smoke check (which today only checks `ALL_MIGRATIONS`, `scripts/smoke/run.mjs`).
**Test.** `git rm supabase/apply_all.sql` + a check that each `migrations/*.sql` body appears in every advertised bundle.

---

#### BE-12 — Onboarding avatar option "Stone" fails validation (UI offers `stone`, server accepts `leaf`), and `avatar_key` is never rendered

**Type:** CONFIRMED DEFECT (functional) · **Role:** student
**Evidence.** UI radios: `{ value: "sprout" }, { value: "sun" }, { value: "stone" }` (`src/app/student/page.tsx:212-216`). Server schema: `avatarKey: z.enum(["sprout", "sun", "leaf"])` (`src/app/actions/learning.ts:87`). Selecting "Stone" fails `safeParse` and returns "Choose a name and one of the available character markers." — onboarding does not save (`learning.ts:88-92`). Separately, `avatar_key` is written (`learning.ts:91`) but never read by any component (grep `avatarKey|avatar_key` → only these files; the avatar rendered is `name`-based, `src/app/student/page.tsx:158`).
**Impact.** A third of new students hit a dead end on first run; the profile "marker" feature is cosmetic and non-functional even when it saves.
**Fix.** Make both sides agree (`["sprout","sun","stone"]` or change the UI), and either render the chosen marker or drop the column/field.
**Test.** Submit the onboarding form for each of the three options; assert save + `profiles.avatar_key` persisted + visible marker.

---

#### BE-13 — AI answers reach minors with prompt-only safety: no output moderation, no teacher pre-approval, no reporting or retention policy

**Type:** POTENTIAL RISK (safeguarding/compliance) · **Role:** student · **Area:** AI
**Evidence.** Companion answers are shown immediately (`.../quest/[assignmentId]/page.tsx:289`) and persisted (`0008:11-23`) with no human review before display; validation is structural only (`src/lib/ai/companion.ts:69-108`: schema + "quotes must appear in the lesson"). No moderation call, no blocklist, no age-gating beyond the system prompt ("Never ask for personal information", `companion.ts:110-123`). No retention/erasure path: `companion_messages` has INSERT+SELECT only, no DELETE for teacher or student (`0008:34`), and no policy document in `docs/` covers child-data retention. `docs/KNOWN_LIMITATIONS.md:219-221` itself states guardian consent and data-protection requirements are unsettled.
**Impact.** For a minors-facing product: a model can emit age-inappropriate or unsafe text that is immediately visible and permanently stored; there is no incident path, no deletion request path, and no consent basis documented.
**Fix.** Add a moderation step on the answer before insert (block/refuse on failure), a teacher "flag conversation" path, a documented retention window + deletion RPC, and a consent/DPIA note before any real student data. Keep the quote-grounding check (it is genuinely good).
**Test.** Feed an adversarial prompt set through the companion pipeline in live mode; assert unsafe outputs are refused/blocked and nothing unsafe persists.

---

#### BE-14 — No rate limits or quotas on AI-backed actions (cost/abuse)

**Type:** MISSING FEATURE (ops/cost) · **Role:** student/teacher
**Evidence.** `askCompanion` has no per-student throttle (`src/app/actions/companion.ts:24-110`); each call is one model request. `generateChallenges` (`assessments.ts:47`), `createIntervention` (two model calls, `interventions.ts:75-86`) and `generateLearningAnalysis` (`analysis.ts:21`) are equally unbounded. No quota table, no counter, no cooldown anywhere. With a live provider configured (billing per token, `src/lib/ai/index.ts:57-92`), one signed-in user can drive unbounded spend; the repository already notes live AI requires founder approval (`docs/KNOWN_LIMITATIONS.md:222-223`).
**Impact.** Direct cost exposure and a cheap denial-of-service on the AI budget; also unbounded `companion_messages` growth (BE-10).
**Fix.** Per-user rolling quotas (e.g. 20 asks/day/student, 10 generations/day/teacher) enforced in the RPC/action with an attempt ledger; short cooldown to absorb double-submits; alert on spend.
**Test.** 21 sequential companion calls as one student → the 21st returns a friendly quota error; teacher generation quotas likewise.

---

#### BE-24 — Practice is generated from the wrong lesson whenever a class has more than one lesson

**Type:** CONFIRMED DEFECT (product correctness, normal UI path) · **Role:** teacher / student
**Evidence.** The classroom page builds `facts.objectives` from **all** lessons assigned to the class (`src/app/teacher/classrooms/[classroomId]/page.tsx:57-65` via `lessonIds`), but the "Create practice" form always submits the **first** lesson for every objective:
```tsx
const lessonForObjective = lessons[0];              // classroom page:361
<input name="lessonId" type="hidden" value={lessonForObjective.id} />   // :366
```
The server action never verifies the objective belongs to that lesson: `lesson_objectives.select(...).eq("id", objectiveId).eq("teacher_id", user.id)` with no `lesson_id` predicate (`src/app/actions/interventions.ts:44-51`), then generates questions **from `lesson.content`** while tagging every question with the foreign objective (`interventions.ts:58-63,137`).
**Impact.** Any class with ≥2 assigned lessons gets targeted practice whose content comes from lesson 1 but whose evidence is attributed to lesson 2's objective — pedagogically wrong, and it corrupts the intervention comparison and objective accuracy (BE-07/BE-08). In a multi-lesson class this is the *default* path, not an edge case.
**Fix.** Resolve `lesson_id` server-side from the objective row, verify `objective.lesson_id === lessonId`, and derive the lesson (and its class context) from the objective — never trust a form-hidden `lessonId`.
**Test.** Class with lessons A and B, objective of B → create practice → assert `assessments.lesson_id = B` and question text derives from B.

---

### P3 — improvements and hygiene

| ID | Type | Finding | Evidence | Fix / note |
|---|---|---|---|---|
| BE-15 | IMPROVEMENT / reviewed | `world_regions` & `world_locations` use `using (true)` for `authenticated` | `0015:49-57` | **Accepted**: SELECT-only, no write policy, authored content. Revisit when world content becomes per-school or per-student. |
| BE-16 | IMPROVEMENT | `anon` keeps Supabase's default table grants on the `0002` tables (no `revoke ... from anon`), and functions are not revoked from `PUBLIC`/`anon` (Postgres grants EXECUTE to PUBLIC by default; `grant execute ... to authenticated` does not remove it) | `0002:91` (grants listed, no revoke; contrast `0003:19`, `0005:108`, `0006:88`, `0008:31`); `0002:169`, `0003:65`, `0006:295` | RLS (`to authenticated`) and `auth.uid()` null-checks keep these vacuous today — confirmed by reading every entry point. Add explicit `revoke all ... from anon` + `revoke execute ... from public, anon` before release; already acknowledged in `docs/KNOWN_LIMITATIONS.md:190-192`. |
| BE-17 | IMPROVEMENT | Status/approval state machines live only in app code (`assessments.status`, `interventions.status`), so a teacher client can PATCH `draft→published`; `assignIntervention` publishes assessments without requiring their `approved` state | `0005:19`, `0009:32`, `interventions.ts:234-238` | Add DB triggers or a `publish_assessment()` RPC enforcing `draft→approved→published` and `approved_at`/`published_at` consistency. Low impact (teacher's own content) but it is the product's central promise. |
| BE-18 | CONFIRMED DEFECT (minor) | `steady_learner` counts any 3 distinct assessments, so challenge+practice+follow_up from **one** lesson earns it, while UI copy says "Completed three different challenges" | `0006:277-283`; copy `src/app/student/page.tsx:418` | Count distinct `kind='challenge'` assessments only, or rename the achievement. |
| BE-19 | CONFIRMED DEFECT (minor) | Raw Postgres error text is shown to students; attempt-counter read-modify-write surfaces unique-violation text on double submit | `challenges.ts:66`; `0006:191`; `docs/TEST_REPORT.md:94-99` | Map RPC errors to friendly messages; retry on `unique_violation`; use `select ... for update` or an attempts counter table. |
| BE-20 | IMPROVEMENT | `profiles.xp`/`profiles.level` are denormalised with no DB constraint/trigger/reconciliation; `level` is only recomputed on award | `0006:62-80`, `0006:250-253` | Add `check (level = public.level_for_xp(xp))` (as a trigger, since CHECK can't call a function reliably across rows) and/or a `reconcile_xp()` admin RPC + nightly check. |
| BE-21 | MISSING FEATURE | No regrade path. `student_answers.is_correct`/`correct_index` are frozen snapshots, so editing an answer key leaves historical grades inconsistent with the current key ("every stored grade matches its key", DB-02, cannot hold by design) | `0006:28-31`, `assessments.ts:239-253` | Add `regrade_assessment(assessment_id)` that recomputes from the current key and records a regrade event; or explicitly document that grades are immutable snapshots. |
| BE-22 | IMPROVEMENT (data retention) | Destructive cascade chain: deleting an `auth.users` row cascades `profiles → classrooms → lessons → assessments → submissions → student_answers`; likewise a lesson delete (allowed via `lessons for all` policy) destroys all graded evidence | `0001:4`, `0002:13,28,38`, `0005:16,33`, `0006:10,25`; policy `0002:117-119` | No soft delete / archive; no UI to delete lessons, but the API allows it. Add `deleted_at`/archive and restrict hard deletes. |
| BE-23 | CONFIRMED DEFECT (minor) | `learning_analyses.lesson_id` is set to `lessonIds[0]` — an arbitrary first lesson — for a class-wide analysis | `src/app/actions/analysis.ts:200` (`lesson_id: lessonIds[0] ?? null`) | Null it for class-scope analyses, or add a scope column. |
| BE-25 | IMPROVEMENT (docs truthfulness) | Docs drift: `DEPLOYMENT.md` migration table stops at `0013` (omits `0014`,`0015`); `KNOWN_LIMITATIONS.md:130-144` says stages 5–8 "never executed" while `TEST_REPORT.md:65-83` documents real submissions; smoke S-11 checks only `ALL_MIGRATIONS`, not the stale `apply_all.sql` | `docs/DEPLOYMENT.md:55-77`; `docs/KNOWN_LIMITATIONS.md:130-144`; `docs/SMOKE_TEST_REPORT.md` S-11 | Update both docs; make S-11 assert every bundle. |
| BE-26 | MISSING FEATURE | No audit log for security-relevant events (join attempts, role changes, key edits, deletions). `agent_runs` covers AI calls only | `0004:8-22` | Add an append-only `audit_events` table written by SECURITY DEFINER triggers for the sensitive tables. |
| BE-27 | IMPROVEMENT | `xp_transactions` and `achievements` have **no teacher policy**, so no teacher-facing XP/badge audit is possible and the ledger is invisible to the adult | `0006:123-129` | Add a class-scoped teacher SELECT policy if XP is to be shown to teachers. |

---

## 10. Cannot verify without DB access (explicit BLOCKED list)

None of the following could be checked with the tools available (read-only repo, no DB, no
service-role key by instruction). These are the items that would move findings between severities.

1. **Live policy text vs repository.** Whether the deployed project actually has the `0011`/`0013` fixes, the `0014` revoke and the `0015` tables. Repository evidence only (the project's own SQL-editor records in `docs/SMOKE_TEST_REPORT.md` DB-07/08/09 suggest yes).
2. **Any manually created or drifted policy**, `using (true)` added in the dashboard, RLS disabled on a table, `FORCE ROW LEVEL SECURITY` accidentally enabled (would break grading — `answer_keys`, see `docs/KNOWN_LIMITATIONS.md:148-162`).
3. **Grants actually held by `anon`/`authenticated`** (Supabase default privileges) — inferred, not observed.
4. **DB invariants DB-01…DB-06** (`docs/SMOKE_TEST_REPORT.md`): duplicate XP, grade-vs-key match, intervention-without-approval, XP-vs-ledger equality, **questions without answer keys (BE-03 trigger)**, submissions on unpublished assessments.
5. **Whether any `attempt_no > 1` rows exist** (retake practice in production, BE-06) and whether `student_answers` rows are missing for any submission (BE-03 evidence).
6. **Whether a partial generation has ever left keyless questions**, and how many assessments are published without complete keys.
7. **Actual number of classrooms / join codes in existence** — determines the practical success rate of BE-01's guessing attack.
8. **Whether the live AI provider is configured** (`AI_PROVIDER`, mock vs live) — affects BE-13/BE-14 severity; env only, and `.env.local` was not read.
9. **Supabase project settings**: email confirmation, password policy, MFA, PostgREST/auth rate limits, RLS bypass settings, backups. `docs/DEPLOYMENT.md:79-87` is a checklist, not a record.
10. **Whether student-facing tables contain real data** at all (`docs/KNOWN_LIMITATIONS.md:219-221` says synthetic only) — determines BE-13/BE-22 compliance urgency.
11. **Auth-side isolation**: whether `auth.users` has students who signed up from other institutions, and whether any admin has the service-role key in the browser.
12. **Performance**: whether the member-scoped policy subqueries (`is_classroom_member`, `teaches_classroom`) are indexed adequately at scale — read-only `EXPLAIN` needed.
13. **Backups / PITR**: whether the silent data loss in BE-02 is recoverable today.

---

## 11. Positive findings worth keeping (regression-protect these)

1. **Answer keys are structurally unreachable by students** — separate table, no student policy, no correctness flag on questions, one grading function (`0005:31-50,154-168`; §3).
2. **Grading, XP and progress are server-only writes** — students hold `select` alone on `submissions`, `student_answers`, `xp_transactions`, `achievements`, `lesson_study_progress` (`0006:88-89`, `0003:19-20`).
3. **All 26 server actions re-check the DB role** (`src/lib/auth/action-role.ts:12-23`) — no action trusts the UI.
4. **XP is genuinely award-once** under concurrency via pre-check + unique index + `on conflict` + `found` (`0006:236-256`).
5. **Two-layer answer-key integrity** — `answer_keys_in_range` and `questions_answers_in_range` triggers prevent invalid/orphaned keys (`0005:54-102`).
6. **No service-role key in application source** (`grep SERVICE_ROLE src/` → 0 hits); only the dev smoke script optionally reads it and does not use it.
7. **No `dangerouslySetInnerHTML` anywhere**; lesson and AI text render through a React-node Markdown subset (`src/features/learning-path/components/lesson-text.tsx:3-12`), so no XSS surface from AI/teacher/student text.
8. **Every `SECURITY DEFINER` function pins `search_path = ''` and re-checks `auth.uid()`/role** (`0001:33`, `0002:52,65,78,144`, `0003:40`, `0005:58,87`, `0006:141`).
9. **Migrations are additive, ordered, and free of destructive DDL** (§8).
10. **Prompt-injection has a real structural defence**: lesson-quote verification of companion output (`src/lib/ai/companion.ts:99-105`).
