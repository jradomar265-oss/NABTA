-- NABTA-CANDIDATE-BUNDLE: ALL
-- NABTA-CANDIDATE-VERSION: 2
-- NABTA-CANDIDATE-CANONICAL: 0001-0039
-- WARNING: FRESH/EMPTY DATABASE ONLY. NOT IDEMPOTENT.
-- This is a review artifact. Source files remain the source of truth.

-- NABTA-CANDIDATE-PHASE: PHASE 1 - CORE LEARNING FOUNDATION (0001-0015)
-- NABTA-CANDIDATE-SOURCE: 202611010001_profiles.sql
-- NABTA-CANDIDATE-BEGIN: 202611010001_profiles.sql BYTES: 1957
create type public.app_role as enum ('student', 'teacher');

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  role public.app_role not null default 'student',
  display_name text not null default 'Student',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_display_name_length check (char_length(trim(display_name)) between 1 and 80)
);

alter table public.profiles enable row level security;

revoke all on table public.profiles from anon, authenticated;
grant select on table public.profiles to authenticated;
grant update (display_name) on table public.profiles to authenticated;

create policy "Users can read their own profile"
  on public.profiles for select
  to authenticated
  using ((select auth.uid()) = id);

create policy "Users can update their own display name"
  on public.profiles for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, role, display_name)
  values (
    new.id,
    'student',
    coalesce(
      nullif(trim(left(new.raw_user_meta_data ->> 'display_name', 80)), ''),
      nullif(trim(left(split_part(coalesce(new.email, ''), '@', 1), 80)), ''),
      'Student'
    )
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

create function public.set_profile_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger profiles_updated_at
  before update on public.profiles
  for each row execute procedure public.set_profile_updated_at();

-- NABTA-CANDIDATE-END: 202611010001_profiles.sql
-- NABTA-CANDIDATE-SOURCE: 202611010002_stage3_learning_core.sql
-- NABTA-CANDIDATE-BEGIN: 202611010002_stage3_learning_core.sql BYTES: 6559
-- Stage 3: teacher-created classes and lessons, student membership, and saved onboarding.

alter table public.profiles
  add column xp integer not null default 0 check (xp >= 0),
  add column level integer not null default 1 check (level >= 1),
  add column avatar_key text,
  add column onboarding_completed boolean not null default false;

grant update (display_name, avatar_key, onboarding_completed) on public.profiles to authenticated;

create table public.classrooms (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles (id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 80),
  join_code text not null unique default upper(substring(replace(gen_random_uuid()::text, '-', '') from 1 for 6)),
  created_at timestamptz not null default now()
);

create table public.classroom_memberships (
  classroom_id uuid not null references public.classrooms (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (classroom_id, student_id)
);

create table public.lessons (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles (id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 160),
  learning_objective text not null default '' check (char_length(learning_objective) <= 500),
  content text not null check (char_length(trim(content)) between 1 and 20000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.lesson_assignments (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null references public.lessons (id) on delete cascade,
  classroom_id uuid not null references public.classrooms (id) on delete cascade,
  assigned_at timestamptz not null default now(),
  unique (lesson_id, classroom_id)
);

create index classroom_memberships_student_id_idx on public.classroom_memberships (student_id);
create index lesson_assignments_classroom_id_idx on public.lesson_assignments (classroom_id);

create function public.is_teacher()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'teacher'
  );
$$;

create function public.teaches_classroom(classroom uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.classrooms
    where id = classroom and teacher_id = auth.uid()
  );
$$;

create function public.is_classroom_member(classroom uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.classroom_memberships
    where classroom_id = classroom and student_id = auth.uid()
  );
$$;

alter table public.classrooms enable row level security;
alter table public.classroom_memberships enable row level security;
alter table public.lessons enable row level security;
alter table public.lesson_assignments enable row level security;

grant select, insert, update, delete on public.classrooms, public.classroom_memberships, public.lessons, public.lesson_assignments to authenticated;

create policy "Teachers and members can read classrooms"
  on public.classrooms for select to authenticated
  using (teacher_id = auth.uid() or public.is_classroom_member(id));
create policy "Teachers can create classrooms"
  on public.classrooms for insert to authenticated
  with check (teacher_id = auth.uid() and public.is_teacher());
create policy "Teachers can update their classrooms"
  on public.classrooms for update to authenticated
  using (teacher_id = auth.uid()) with check (teacher_id = auth.uid());
create policy "Teachers can delete their classrooms"
  on public.classrooms for delete to authenticated
  using (teacher_id = auth.uid());

create policy "Teachers and students can read their memberships"
  on public.classroom_memberships for select to authenticated
  using (student_id = auth.uid() or public.teaches_classroom(classroom_id));

create policy "Teachers can manage memberships"
  on public.classroom_memberships for insert to authenticated
  with check (public.teaches_classroom(classroom_id));
create policy "Teachers can remove memberships"
  on public.classroom_memberships for delete to authenticated
  using (public.teaches_classroom(classroom_id));

create policy "Teachers can manage their lessons"
  on public.lessons for all to authenticated
  using (teacher_id = auth.uid()) with check (teacher_id = auth.uid() and public.is_teacher());
create policy "Students can read assigned lessons"
  on public.lessons for select to authenticated
  using (exists (
    select 1 from public.lesson_assignments la
    where la.lesson_id = id and public.is_classroom_member(la.classroom_id)
  ));

create policy "Teachers and members can read assignments"
  on public.lesson_assignments for select to authenticated
  using (public.teaches_classroom(classroom_id) or public.is_classroom_member(classroom_id));
create policy "Teachers can create assignments for their classes"
  on public.lesson_assignments for insert to authenticated
  with check (
    public.teaches_classroom(classroom_id)
    and exists (select 1 from public.lessons where id = lesson_id and teacher_id = auth.uid())
  );
create policy "Teachers can remove assignments from their classes"
  on public.lesson_assignments for delete to authenticated
  using (public.teaches_classroom(classroom_id));

create function public.join_classroom_by_code(p_join_code text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  selected_classroom uuid;
begin
  if not exists (select 1 from public.profiles where id = auth.uid() and role = 'student') then
    raise exception 'Only student accounts can join a class';
  end if;

  select id into selected_classroom
  from public.classrooms
  where join_code = upper(trim(p_join_code));

  if selected_classroom is null then
    raise exception 'Class code not found';
  end if;

  insert into public.classroom_memberships (classroom_id, student_id)
  values (selected_classroom, auth.uid())
  on conflict do nothing;

  return selected_classroom;
end;
$$;

grant execute on function public.join_classroom_by_code(text) to authenticated;

create trigger lessons_updated_at
  before update on public.lessons
  for each row execute procedure public.set_profile_updated_at();

-- NABTA-CANDIDATE-END: 202611010002_stage3_learning_core.sql
-- NABTA-CANDIDATE-SOURCE: 202611010003_lesson_study_progress.sql
-- NABTA-CANDIDATE-BEGIN: 202611010003_lesson_study_progress.sql BYTES: 2377
-- Stage 3: per-student quest progress for the learning world.
--
-- A quest is a lesson assignment. Students can only record a *study* step here;
-- mastery completion requires graded assessment evidence and is intentionally not
-- writable in this stage. Nothing in this migration lets a client set 'completed'
-- or award XP.

create table public.lesson_study_progress (
  student_id uuid not null references public.profiles (id) on delete cascade,
  assignment_id uuid not null references public.lesson_assignments (id) on delete cascade,
  studied_at timestamptz not null default now(),
  primary key (student_id, assignment_id)
);

create index lesson_study_progress_student_idx on public.lesson_study_progress (student_id);

alter table public.lesson_study_progress enable row level security;

revoke all on table public.lesson_study_progress from anon, authenticated;
grant select on table public.lesson_study_progress to authenticated;

create policy "Students read their own study progress"
  on public.lesson_study_progress for select to authenticated
  using (student_id = (select auth.uid()));

create policy "Teachers read study progress for their classes"
  on public.lesson_study_progress for select to authenticated
  using (exists (
    select 1
    from public.lesson_assignments la
    join public.classrooms c on c.id = la.classroom_id
    where la.id = assignment_id and c.teacher_id = (select auth.uid())
  ));

-- The only write path: a student marks a lesson they are assigned and enrolled in.
create function public.mark_lesson_studied(p_assignment uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'student'
  ) then
    raise exception 'Only students can record lesson study';
  end if;

  if not exists (
    select 1
    from public.lesson_assignments la
    join public.classroom_memberships m on m.classroom_id = la.classroom_id
    where la.id = p_assignment and m.student_id = auth.uid()
  ) then
    raise exception 'Lesson is not assigned to this student';
  end if;

  insert into public.lesson_study_progress (student_id, assignment_id)
  values (auth.uid(), p_assignment)
  on conflict (student_id, assignment_id) do nothing;
end;
$$;

grant execute on function public.mark_lesson_studied(uuid) to authenticated;

-- NABTA-CANDIDATE-END: 202611010003_lesson_study_progress.sql
-- NABTA-CANDIDATE-SOURCE: 202611010004_stage4_ai_lesson_understanding.sql
-- NABTA-CANDIDATE-BEGIN: 202611010004_stage4_ai_lesson_understanding.sql BYTES: 3979
-- Stage 4: AI lesson understanding.
--
-- Two tables: `agent_runs` records every analysis attempt (success or failure, so a
-- failed call can never look like a success) and `lesson_objectives` stores the
-- structured result for teacher review. Nothing here publishes anything: an
-- objective only reaches students once a teacher marks it approved.

create table public.agent_runs (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles (id) on delete cascade,
  lesson_id uuid references public.lessons (id) on delete cascade,
  kind text not null default 'lesson_analysis' check (kind in ('lesson_analysis')),
  provider text not null,
  model text not null default '',
  status text not null check (status in ('succeeded', 'failed')),
  duration_ms integer not null default 0 check (duration_ms >= 0),
  input_chars integer not null default 0 check (input_chars >= 0),
  objective_count integer not null default 0 check (objective_count >= 0),
  repaired boolean not null default false,
  error_message text,
  created_at timestamptz not null default now()
);

create index agent_runs_teacher_idx on public.agent_runs (teacher_id, created_at desc);
create index agent_runs_lesson_idx on public.agent_runs (lesson_id);

create table public.lesson_objectives (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null references public.lessons (id) on delete cascade,
  teacher_id uuid not null references public.profiles (id) on delete cascade,
  position integer not null default 0,
  statement text not null check (char_length(trim(statement)) between 5 and 500),
  skills text[] not null default '{}',
  evidence text not null default '' check (char_length(evidence) <= 300),
  source text not null default 'ai' check (source in ('ai', 'teacher')),
  approved boolean not null default false,
  agent_run_id uuid references public.agent_runs (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index lesson_objectives_lesson_idx on public.lesson_objectives (lesson_id, position);
create index lesson_objectives_approved_idx on public.lesson_objectives (lesson_id) where approved;

alter table public.agent_runs enable row level security;
alter table public.lesson_objectives enable row level security;

revoke all on table public.agent_runs, public.lesson_objectives from anon, authenticated;
grant select, insert, update, delete on table public.agent_runs, public.lesson_objectives to authenticated;

-- Runs: a teacher sees and writes only their own.
create policy "Teachers read their own agent runs"
  on public.agent_runs for select to authenticated
  using (teacher_id = (select auth.uid()));

create policy "Teachers record their own agent runs"
  on public.agent_runs for insert to authenticated
  with check (teacher_id = (select auth.uid()) and public.is_teacher());

create policy "Teachers delete their own agent runs"
  on public.agent_runs for delete to authenticated
  using (teacher_id = (select auth.uid()));

-- Objectives: teacher-owned, and readable by students only once approved.
create policy "Teachers manage their own objectives"
  on public.lesson_objectives for all to authenticated
  using (teacher_id = (select auth.uid()))
  with check (
    teacher_id = (select auth.uid())
    and public.is_teacher()
    and exists (select 1 from public.lessons l where l.id = lesson_id and l.teacher_id = (select auth.uid()))
  );

create policy "Students read approved objectives for assigned lessons"
  on public.lesson_objectives for select to authenticated
  using (
    approved
    and exists (
      select 1
      from public.lesson_assignments la
      where la.lesson_id = lesson_id and public.is_classroom_member(la.classroom_id)
    )
  );

create trigger lesson_objectives_updated_at
  before update on public.lesson_objectives
  for each row execute procedure public.set_profile_updated_at();

-- NABTA-CANDIDATE-END: 202611010004_stage4_ai_lesson_understanding.sql
-- NABTA-CANDIDATE-SOURCE: 202611010005_stage5_challenges.sql
-- NABTA-CANDIDATE-BEGIN: 202611010005_stage5_challenges.sql BYTES: 6806
-- Stage 5: AI challenge generation and publishing.
--
-- The answer key is structurally separate from the question. `questions.options`
-- is a plain array of strings with no correctness flag, so a leaked question row
-- cannot reveal the answer; correctness lives only in `answer_keys`, which has no
-- student policy at all and is therefore invisible to students at the row level.

-- `agent_runs` already exists from Stage 4; extend it to record challenge generation
-- as well, so every AI call (including failures) is auditable in one place.
alter table public.agent_runs drop constraint agent_runs_kind_check;
alter table public.agent_runs add constraint agent_runs_kind_check
  check (kind in ('lesson_analysis', 'challenge_generation'));

create table public.assessments (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null references public.lessons (id) on delete cascade,
  teacher_id uuid not null references public.profiles (id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 160),
  status text not null default 'draft' check (status in ('draft', 'approved', 'published')),
  agent_run_id uuid references public.agent_runs (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  approved_at timestamptz,
  published_at timestamptz,
  unique (lesson_id)
);

create index assessments_teacher_idx on public.assessments (teacher_id);
create index assessments_published_idx on public.assessments (lesson_id) where status = 'published';

create table public.questions (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references public.assessments (id) on delete cascade,
  position integer not null default 0,
  kind text not null default 'multiple_choice' check (kind in ('multiple_choice', 'true_false')),
  prompt text not null check (char_length(trim(prompt)) between 5 and 600),
  -- No `is_correct` column by design: correctness lives in answer_keys only.
  options text[] not null check (array_length(options, 1) between 2 and 6),
  objective_id uuid references public.lesson_objectives (id) on delete set null,
  created_at timestamptz not null default now()
);

create index questions_assessment_idx on public.questions (assessment_id, position);

create table public.answer_keys (
  question_id uuid primary key references public.questions (id) on delete cascade,
  correct_index integer not null check (correct_index >= 0),
  explanation text not null default '' check (char_length(explanation) <= 600),
  created_at timestamptz not null default now()
);

-- Integrity: an answer index must point at a real option. Cross-table CHECK is not
-- possible, so this is enforced with triggers on both sides.
create function public.assert_answer_in_range()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  option_count integer;
begin
  select array_length(options, 1) into option_count
  from public.questions
  where id = new.question_id;

  if option_count is null then
    raise exception 'Answer key references an unknown question';
  end if;

  if new.correct_index >= option_count then
    raise exception 'correct_index % is outside the % available options', new.correct_index, option_count;
  end if;

  return new;
end;
$$;

create trigger answer_keys_in_range
  before insert or update on public.answer_keys
  for each row execute procedure public.assert_answer_in_range();

create function public.assert_existing_answers_in_range()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.answer_keys
    where question_id = new.id and correct_index >= array_length(new.options, 1)
  ) then
    raise exception 'Shrinking the options would orphan the stored answer key';
  end if;
  return new;
end;
$$;

create trigger questions_answers_in_range
  before update of options on public.questions
  for each row execute procedure public.assert_existing_answers_in_range();

alter table public.assessments enable row level security;
alter table public.questions enable row level security;
alter table public.answer_keys enable row level security;

revoke all on table public.assessments, public.questions, public.answer_keys from anon, authenticated;
grant select, insert, update, delete on public.assessments, public.questions to authenticated;
-- Teacher-only read/write surface for the key; students have no policy at all.
grant select, insert, update, delete on public.answer_keys to authenticated;

-- Assessments
create policy "Teachers manage their own assessments"
  on public.assessments for all to authenticated
  using (teacher_id = (select auth.uid()))
  with check (
    teacher_id = (select auth.uid())
    and public.is_teacher()
    and exists (select 1 from public.lessons l where l.id = lesson_id and l.teacher_id = (select auth.uid()))
  );

create policy "Students read published assessments for assigned lessons"
  on public.assessments for select to authenticated
  using (
    status = 'published'
    and exists (
      select 1 from public.lesson_assignments la
      where la.lesson_id = lesson_id and public.is_classroom_member(la.classroom_id)
    )
  );

-- Questions
create policy "Teachers manage questions on their own assessments"
  on public.questions for all to authenticated
  using (exists (select 1 from public.assessments a where a.id = assessment_id and a.teacher_id = (select auth.uid())))
  with check (exists (
    select 1 from public.assessments a
    where a.id = assessment_id and a.teacher_id = (select auth.uid()) and public.is_teacher()
  ));

create policy "Students read questions of published assessments"
  on public.questions for select to authenticated
  using (exists (
    select 1 from public.assessments a
    where a.id = assessment_id
      and a.status = 'published'
      and exists (
        select 1 from public.lesson_assignments la
        where la.lesson_id = a.lesson_id and public.is_classroom_member(la.classroom_id)
      )
  ));

-- Answer keys: teachers only. There is deliberately no student policy.
create policy "Teachers manage answer keys on their own assessments"
  on public.answer_keys for all to authenticated
  using (exists (
    select 1
    from public.questions q
    join public.assessments a on a.id = q.assessment_id
    where q.id = question_id and a.teacher_id = (select auth.uid())
  ))
  with check (exists (
    select 1
    from public.questions q
    join public.assessments a on a.id = q.assessment_id
    where q.id = question_id and a.teacher_id = (select auth.uid())
  ));

create trigger assessments_updated_at
  before update on public.assessments
  for each row execute procedure public.set_profile_updated_at();

-- NABTA-CANDIDATE-END: 202611010005_stage5_challenges.sql
-- NABTA-CANDIDATE-SOURCE: 202611010006_stage6_study_quests.sql
-- NABTA-CANDIDATE-BEGIN: 202611010006_stage6_study_quests.sql BYTES: 10989
-- Stage 6: student study quests — submissions, server-side grading, XP, achievements.
--
-- Grading happens in this SECURITY DEFINER function and nowhere else. Students have
-- no INSERT/UPDATE grant on submissions, answers, XP or achievements, and cannot
-- read answer_keys, so a score or an XP total cannot be produced or edited by a client.

create table public.submissions (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles (id) on delete cascade,
  assessment_id uuid not null references public.assessments (id) on delete cascade,
  attempt_no integer not null default 1 check (attempt_no >= 1),
  score integer not null default 0 check (score >= 0),
  total integer not null default 0 check (total >= 0),
  xp_awarded integer not null default 0 check (xp_awarded >= 0),
  submitted_at timestamptz not null default now(),
  unique (student_id, assessment_id, attempt_no)
);

create index submissions_student_idx on public.submissions (student_id, submitted_at desc);
create index submissions_assessment_idx on public.submissions (assessment_id);

create table public.student_answers (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references public.submissions (id) on delete cascade,
  question_id uuid not null references public.questions (id) on delete cascade,
  choice_index integer not null check (choice_index >= 0),
  is_correct boolean not null,
  -- Copied at grading time so a student can review their own feedback without ever
  -- being able to read answer_keys. Only exists for a submission they already made.
  correct_index integer not null default 0 check (correct_index >= 0),
  explanation text not null default '',
  unique (submission_id, question_id)
);

create index student_answers_submission_idx on public.student_answers (submission_id);

create table public.xp_transactions (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles (id) on delete cascade,
  amount integer not null check (amount > 0 and amount <= 500),
  reason text not null check (char_length(reason) between 1 and 200),
  source_type text not null check (source_type in ('assessment')),
  source_id uuid not null,
  created_at timestamptz not null default now(),
  -- One award per student per assessment, whatever the client retries.
  unique (student_id, source_type, source_id)
);

create index xp_transactions_student_idx on public.xp_transactions (student_id, created_at desc);

create table public.achievements (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles (id) on delete cascade,
  code text not null check (code in ('first_quest', 'perfect_score', 'steady_learner')),
  earned_at timestamptz not null default now(),
  unique (student_id, code)
);

create index achievements_student_idx on public.achievements (student_id);

-- XP rewards understanding, not speed: 6 per correct answer, +10 for a full set.
create function public.xp_for_questions(p_correct integer, p_total integer)
returns integer
language sql
immutable
as $$
  select case
    when p_total <= 0 or p_correct <= 0 then 0
    when p_correct >= p_total then (p_total * 6) + 10
    else p_correct * 6
  end;
$$;

create function public.level_for_xp(p_xp integer)
returns integer
language sql
immutable
as $$
  select greatest(1, 1 + (greatest(p_xp, 0) / 100));
$$;

alter table public.submissions enable row level security;
alter table public.student_answers enable row level security;
alter table public.xp_transactions enable row level security;
alter table public.achievements enable row level security;

-- Select-only for everyone: rows are written exclusively by submit_challenge().
revoke all on table public.submissions, public.student_answers, public.xp_transactions, public.achievements from anon, authenticated;
grant select on table public.submissions, public.student_answers, public.xp_transactions, public.achievements to authenticated;

create policy "Students read their own submissions"
  on public.submissions for select to authenticated
  using (student_id = (select auth.uid()));

create policy "Teachers read submissions for their classes"
  on public.submissions for select to authenticated
  using (exists (
    select 1
    from public.assessments a
    join public.lesson_assignments la on la.lesson_id = a.lesson_id
    join public.classrooms c on c.id = la.classroom_id
    where a.id = assessment_id and c.teacher_id = (select auth.uid())
  ));

create policy "Students read their own answers"
  on public.student_answers for select to authenticated
  using (exists (
    select 1 from public.submissions s
    where s.id = submission_id and s.student_id = (select auth.uid())
  ));

create policy "Teachers read answers for their classes"
  on public.student_answers for select to authenticated
  using (exists (
    select 1
    from public.submissions s
    join public.assessments a on a.id = s.assessment_id
    join public.lesson_assignments la on la.lesson_id = a.lesson_id
    join public.classrooms c on c.id = la.classroom_id
    where s.id = submission_id and c.teacher_id = (select auth.uid())
  ));

create policy "Students read their own xp"
  on public.xp_transactions for select to authenticated
  using (student_id = (select auth.uid()));

create policy "Students read their own achievements"
  on public.achievements for select to authenticated
  using (student_id = (select auth.uid()));

/**
 * Grades a submitted challenge and awards XP exactly once.
 *
 * Rejects anything that is not a published challenge assigned to the caller, an
 * incomplete answer set, or an option index outside the question's options.
 */
create function public.submit_challenge(p_assessment uuid, p_answers jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_student uuid := auth.uid();
  v_lesson uuid;
  v_status text;
  v_question record;
  v_choice integer;
  v_total integer := 0;
  v_score integer := 0;
  v_submission uuid;
  v_attempt integer;
  v_award integer := 0;
  v_awarded integer := 0;
  v_existing integer := 0;
  v_answers jsonb := '{}'::jsonb;
  v_distinct integer := 0;
begin
  if v_student is null then
    raise exception 'You need to be signed in to submit a challenge';
  end if;

  if not exists (select 1 from public.profiles where id = v_student and role = 'student') then
    raise exception 'Only student accounts can submit challenges';
  end if;

  select a.lesson_id, a.status into v_lesson, v_status
  from public.assessments a where a.id = p_assessment;

  if v_lesson is null then
    raise exception 'That challenge could not be found';
  end if;
  if v_status <> 'published' then
    raise exception 'That challenge is not published yet';
  end if;

  if not exists (
    select 1
    from public.lesson_assignments la
    join public.classroom_memberships m on m.classroom_id = la.classroom_id
    where la.lesson_id = v_lesson and m.student_id = v_student
  ) then
    raise exception 'That challenge is not assigned to you';
  end if;

  select count(*) into v_total from public.questions q where q.assessment_id = p_assessment;
  if v_total = 0 then
    raise exception 'That challenge has no questions yet';
  end if;

  select coalesce(max(s.attempt_no), 0) + 1 into v_attempt
  from public.submissions s
  where s.student_id = v_student and s.assessment_id = p_assessment;

  insert into public.submissions (student_id, assessment_id, attempt_no)
  values (v_student, p_assessment, v_attempt)
  returning id into v_submission;

  for v_question in
    select q.id, q.options, k.correct_index, k.explanation
    from public.questions q
    join public.answer_keys k on k.question_id = q.id
    where q.assessment_id = p_assessment
    order by q.position, q.created_at
  loop
    v_choice := null;
    begin
      v_choice := (p_answers ->> (v_question.id::text))::integer;
    exception when others then
      v_choice := null;
    end;

    if v_choice is null
       or v_choice < 0
       or v_choice >= coalesce(array_length(v_question.options, 1), 0) then
      raise exception 'Every question needs a valid answer before submitting';
    end if;

    if v_choice = v_question.correct_index then
      v_score := v_score + 1;
    end if;

    insert into public.student_answers (submission_id, question_id, choice_index, is_correct, correct_index, explanation)
    values (v_submission, v_question.id, v_choice, v_choice = v_question.correct_index, v_question.correct_index, coalesce(v_question.explanation, ''));

    v_answers := v_answers || jsonb_build_object(
      v_question.id::text,
      jsonb_build_object(
        'correctIndex', v_question.correct_index,
        'isCorrect', v_choice = v_question.correct_index,
        'explanation', coalesce(v_question.explanation, '')
      )
    );
  end loop;

  -- XP is awarded once per assessment, even across retakes.
  select count(*) into v_existing
  from public.xp_transactions t
  where t.student_id = v_student and t.source_type = 'assessment' and t.source_id = p_assessment;

  if v_existing = 0 then
    v_award := public.xp_for_questions(v_score, v_total);
    if v_award > 0 then
      insert into public.xp_transactions (student_id, amount, reason, source_type, source_id)
      values (v_student, v_award, 'Challenge completed', 'assessment', p_assessment)
      on conflict (student_id, source_type, source_id) do nothing;

      if found then
        v_awarded := v_award;
        update public.profiles
        set xp = xp + v_award,
            level = public.level_for_xp(xp + v_award)
        where id = v_student;
      end if;
    end if;
  end if;

  update public.submissions
  set score = v_score, total = v_total, xp_awarded = v_awarded
  where id = v_submission;

  -- Studying is implied by submitting, so the world advances either way.
  insert into public.lesson_study_progress (student_id, assignment_id)
  select v_student, la.id
  from public.lesson_assignments la
  where la.lesson_id = v_lesson
  on conflict (student_id, assignment_id) do nothing;

  insert into public.achievements (student_id, code) values (v_student, 'first_quest')
  on conflict (student_id, code) do nothing;

  if v_score = v_total then
    insert into public.achievements (student_id, code) values (v_student, 'perfect_score')
    on conflict (student_id, code) do nothing;
  end if;

  select count(distinct s.assessment_id) into v_distinct
  from public.submissions s where s.student_id = v_student;

  if v_distinct >= 3 then
    insert into public.achievements (student_id, code) values (v_student, 'steady_learner')
    on conflict (student_id, code) do nothing;
  end if;

  return jsonb_build_object(
    'submissionId', v_submission,
    'score', v_score,
    'total', v_total,
    'xpAwarded', v_awarded,
    'answers', v_answers
  );
end;
$$;

grant execute on function public.submit_challenge(uuid, jsonb) to authenticated;

-- NABTA-CANDIDATE-END: 202611010006_stage6_study_quests.sql
-- NABTA-CANDIDATE-SOURCE: 202611010007_stage7_learning_analysis.sql
-- NABTA-CANDIDATE-BEGIN: 202611010007_stage7_learning_analysis.sql BYTES: 2598
-- Stage 7: learning analysis and teacher analytics.
--
-- Two deliberate stores:
--   `evidence_snapshot` — the numbers the analysis was computed from, frozen at the
--     moment of the run. Facts are never regenerated from a later state, so a report
--     can always be audited against what it actually saw.
--   `observations` — the validated model output, kept separate from the facts and
--     labelled by provider so an interpretation can never masquerade as a measurement.

alter table public.agent_runs drop constraint agent_runs_kind_check;
alter table public.agent_runs add constraint agent_runs_kind_check
  check (kind in ('lesson_analysis', 'challenge_generation', 'learning_analysis'));

create table public.learning_analyses (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles (id) on delete cascade,
  classroom_id uuid not null references public.classrooms (id) on delete cascade,
  lesson_id uuid references public.lessons (id) on delete set null,
  provider text not null,
  model text not null default '',
  agent_run_id uuid references public.agent_runs (id) on delete set null,
  -- What the numbers said. Never AI-authored.
  evidence_snapshot jsonb not null,
  -- What the model concluded, already schema-validated.
  observations jsonb not null,
  insufficient_evidence boolean not null default false,
  created_at timestamptz not null default now()
);

create index learning_analyses_classroom_idx on public.learning_analyses (classroom_id, created_at desc);
create index learning_analyses_teacher_idx on public.learning_analyses (teacher_id, created_at desc);

alter table public.learning_analyses enable row level security;

revoke all on table public.learning_analyses from anon, authenticated;
grant select, insert, delete on table public.learning_analyses to authenticated;

create policy "Teachers read their own class analyses"
  on public.learning_analyses for select to authenticated
  using (teacher_id = (select auth.uid()));

create policy "Teachers record analyses for their own classes"
  on public.learning_analyses for insert to authenticated
  with check (
    teacher_id = (select auth.uid())
    and public.is_teacher()
    and public.teaches_classroom(classroom_id)
  );

create policy "Teachers delete their own analyses"
  on public.learning_analyses for delete to authenticated
  using (teacher_id = (select auth.uid()));

-- No student policy at all: interpretation is a teacher-facing artefact. Students get
-- their own progress from their own answers, computed, never from this table.

-- NABTA-CANDIDATE-END: 202611010007_stage7_learning_analysis.sql
-- NABTA-CANDIDATE-SOURCE: 202611010008_stage8_companion.sql
-- NABTA-CANDIDATE-BEGIN: 202611010008_stage8_companion.sql BYTES: 2899
-- Stage 8 (part 1): the AI Learning Companion.
--
-- A student asks a question about the lesson they are studying and gets a grounded
-- explanation. Three constraints are structural, not stylistic:
--   * a student can only write rows about themselves, in a lesson assigned to a
--     class they belong to;
--   * the transcript is readable by the teacher who teaches that class, because
--     adult oversight of AI conversations with minors is not optional;
--   * nothing here can award XP or mark work complete — this is support, not evidence.

create table public.companion_messages (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles (id) on delete cascade,
  lesson_id uuid not null references public.lessons (id) on delete cascade,
  assignment_id uuid not null references public.lesson_assignments (id) on delete cascade,
  question text not null check (char_length(trim(question)) between 3 and 600),
  answer text not null check (char_length(trim(answer)) between 1 and 3000),
  -- True when the companion declined because the question was outside the lesson.
  refused boolean not null default false,
  provider text not null,
  model text not null default '',
  context_missing boolean not null default false,
  created_at timestamptz not null default now()
);

create index companion_messages_student_idx on public.companion_messages (student_id, created_at desc);
create index companion_messages_lesson_idx on public.companion_messages (lesson_id, created_at desc);

alter table public.companion_messages enable row level security;

revoke all on table public.companion_messages from anon, authenticated;
-- Students may read their own thread and append to it; they may never edit or delete
-- an answer that has already been given.
grant select, insert on table public.companion_messages to authenticated;

create policy "Students read their own companion thread"
  on public.companion_messages for select to authenticated
  using (student_id = (select auth.uid()));

create policy "Students ask about their own assigned lesson"
  on public.companion_messages for insert to authenticated
  with check (
    student_id = (select auth.uid())
    and exists (
      select 1
      from public.lesson_assignments la
      join public.classroom_memberships m on m.classroom_id = la.classroom_id
      where la.id = assignment_id
        and la.lesson_id = lesson_id
        and m.student_id = (select auth.uid())
    )
  );

-- Oversight: a teacher sees the companion conversations in their own classes.
create policy "Teachers read companion threads for their classes"
  on public.companion_messages for select to authenticated
  using (exists (
    select 1
    from public.lesson_assignments la
    join public.classrooms c on c.id = la.classroom_id
    where la.id = assignment_id and c.teacher_id = (select auth.uid())
  ));

-- NABTA-CANDIDATE-END: 202611010008_stage8_companion.sql
-- NABTA-CANDIDATE-SOURCE: 202611010009_stage8_interventions.sql
-- NABTA-CANDIDATE-BEGIN: 202611010009_stage8_interventions.sql BYTES: 3050
-- Stage 8 (part 2): interventions and follow-up evidence.
--
-- Option (a): assessments gain a `kind`, and uniqueness moves from `lesson_id` to
-- `(lesson_id, kind)`. That keeps one grading path, one answer-key table and one
-- XP-once rule, while storing initial challenges, targeted practice and follow-up
-- checks as separate rows — so follow-up evidence can never be confused with the
-- original attempt.

alter table public.assessments
  add column kind text not null default 'challenge'
  check (kind in ('challenge', 'practice', 'follow_up'));

-- One assessment per lesson per kind.
alter table public.assessments drop constraint assessments_lesson_id_key;
alter table public.assessments add constraint assessments_lesson_kind_key unique (lesson_id, kind);

create index assessments_lesson_kind_idx on public.assessments (lesson_id, kind);

alter table public.agent_runs drop constraint agent_runs_kind_check;
alter table public.agent_runs add constraint agent_runs_kind_check
  check (kind in ('lesson_analysis', 'challenge_generation', 'learning_analysis', 'intervention_generation'));

create table public.interventions (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles (id) on delete cascade,
  classroom_id uuid not null references public.classrooms (id) on delete cascade,
  lesson_id uuid not null references public.lessons (id) on delete cascade,
  objective_id uuid references public.lesson_objectives (id) on delete set null,
  title text not null check (char_length(trim(title)) between 1 and 160),
  rationale text not null default '' check (char_length(rationale) <= 1000),
  -- Approval is mandatory and enforced by the actions: draft -> approved -> assigned.
  status text not null default 'draft' check (status in ('draft', 'approved', 'assigned')),
  practice_assessment_id uuid references public.assessments (id) on delete set null,
  follow_up_assessment_id uuid references public.assessments (id) on delete set null,
  agent_run_id uuid references public.agent_runs (id) on delete set null,
  created_at timestamptz not null default now(),
  approved_at timestamptz,
  assigned_at timestamptz
);

create index interventions_classroom_idx on public.interventions (classroom_id, created_at desc);
create index interventions_teacher_idx on public.interventions (teacher_id, created_at desc);

alter table public.interventions enable row level security;

revoke all on table public.interventions from anon, authenticated;
grant select, insert, update, delete on table public.interventions to authenticated;

create policy "Teachers manage interventions for their own classes"
  on public.interventions for all to authenticated
  using (teacher_id = (select auth.uid()))
  with check (
    teacher_id = (select auth.uid())
    and public.is_teacher()
    and public.teaches_classroom(classroom_id)
  );

-- No student policy: students never read the intervention record. They reach the
-- practice and follow-up assessments, which carry their own publication rules.

-- NABTA-CANDIDATE-END: 202611010009_stage8_interventions.sql
-- NABTA-CANDIDATE-SOURCE: 202611010010_stage9_comparability.sql
-- NABTA-CANDIDATE-BEGIN: 202611010010_stage9_comparability.sql BYTES: 1332
-- Stage 9: what a comparability check needs to be honest about.
--
-- Two additions, both nullable so existing rows stay valid:
--   * `questions.difficulty` — a label the generator records, so two assessments can
--     be compared on their mix instead of pretending that is psychometric evidence;
--   * `interventions.scope` — a class-wide intervention is not the same thing as one
--     aimed at a single student's gap, and the data should say which one it is.

alter table public.questions
  add column if not exists difficulty text
  check (difficulty in ('easy', 'medium', 'hard'));

create index if not exists questions_difficulty_idx on public.questions (assessment_id, difficulty);

alter table public.interventions
  add column if not exists scope text not null default 'class'
  check (scope in ('class', 'student'));

-- Reserved for per-student interventions; unused while scope stays 'class'.
alter table public.interventions
  add column if not exists student_id uuid references public.profiles (id) on delete cascade;

alter table public.interventions drop constraint if exists interventions_student_scope_check;
alter table public.interventions add constraint interventions_student_scope_check
  check (
    (scope = 'class' and student_id is null)
    or (scope = 'student' and student_id is not null)
  );

-- NABTA-CANDIDATE-END: 202611010010_stage9_comparability.sql
-- NABTA-CANDIDATE-SOURCE: 202611010011_fix_student_lessons_policy.sql
-- NABTA-CANDIDATE-BEGIN: 202611010011_fix_student_lessons_policy.sql BYTES: 1356
-- Stage 9 (found while verifying the consolidated schema bundle).
--
-- Fix an over-restrictive RLS policy on `lessons`.
--
-- The policy added in 202611010002_stage3_learning_core.sql reads:
--
--   using (exists (
--     select 1 from public.lesson_assignments la
--     where la.lesson_id = id and public.is_classroom_member(la.classroom_id)
--   ));
--
-- Inside the subquery, an unqualified `id` resolves against `lesson_assignments`,
-- which has its own `id` column, so the comparison became `la.lesson_id = la.id`
-- instead of `la.lesson_id = lessons.id`. In practice a student could only read a
-- lesson whose assignment id happened to equal the lesson id — effectively never.
--
-- Effect of the bug: students received no lesson rows from this policy, so any query
-- that embeds `lessons(...)` from an assignment returned null content.
--
-- The fix qualifies the outer column explicitly. It does NOT widen access: a student
-- still only reads lessons assigned to a class they belong to.

drop policy if exists "Students can read assigned lessons" on public.lessons;

create policy "Students can read assigned lessons"
  on public.lessons for select to authenticated
  using (exists (
    select 1
    from public.lesson_assignments la
    where la.lesson_id = public.lessons.id
      and public.is_classroom_member(la.classroom_id)
  ));

-- NABTA-CANDIDATE-END: 202611010011_fix_student_lessons_policy.sql
-- NABTA-CANDIDATE-SOURCE: 202611010012_education_context.sql
-- NABTA-CANDIDATE-BEGIN: 202611010012_education_context.sql BYTES: 1881
-- Stage 9: education context on a class.
--
-- NABTA is not a Grade 6 mathematics product. A class now carries the educational
-- context that prompts, difficulty and safety behaviour need: grade, subject and
-- curriculum.
--
-- All three are NULLABLE on purpose:
--   * existing classrooms keep working untouched (no backfill, no rewrite);
--   * the current Grade 6 mathematics demo remains a valid configuration rather than
--     a hardcoded assumption;
--   * a class with no context still functions — prompts fall back to neutral wording
--     instead of silently pretending to be Grade 6.
--
-- No policy, grant, constraint, trigger or index is removed or weakened here.

alter table public.classrooms
  -- 1-12 covers the school years NABTA targets. Kindergarten and post-12 are a
  -- future widening, not an assumption baked in now.
  add column if not exists grade_level integer,
  add column if not exists subject text,
  add column if not exists curriculum text;

-- Constraints added separately so a re-run cannot duplicate them, and so an existing
-- row with an out-of-range value fails loudly rather than being silently coerced.
alter table public.classrooms drop constraint if exists classrooms_grade_level_check;
alter table public.classrooms add constraint classrooms_grade_level_check
  check (grade_level is null or grade_level between 1 and 12);

alter table public.classrooms drop constraint if exists classrooms_subject_check;
alter table public.classrooms add constraint classrooms_subject_check
  check (subject is null or char_length(trim(subject)) between 1 and 60);

alter table public.classrooms drop constraint if exists classrooms_curriculum_check;
alter table public.classrooms add constraint classrooms_curriculum_check
  check (curriculum is null or char_length(trim(curriculum)) between 1 and 80);

-- Colours are not part of this change.

-- NABTA-CANDIDATE-END: 202611010012_education_context.sql
-- NABTA-CANDIDATE-SOURCE: 202611010013_fix_correlated_policies.sql
-- NABTA-CANDIDATE-BEGIN: 202611010013_fix_correlated_policies.sql BYTES: 4671
-- Stage 9: sweep for the unqualified-correlation bug class.
--
-- Postgres resolves an unqualified column in a subquery against the *innermost* table
-- that owns it. Three policies compared a column of `lesson_assignments` to an
-- unqualified name that also exists on `lesson_assignments`, so the predicate became
-- `la.lesson_id = la.lesson_id` — always true — and the intended join disappeared.
--
-- Found by fixing 202611010011 and then auditing the remaining correlated policies.
-- Each fix below qualifies the outer column. No policy gains access it should not
-- have; two lose access they should never have had.

-- ---------------------------------------------------------------------------
-- 1. Students could read EVERY approved objective (over-permissive).
--    Original: where la.lesson_id = lesson_id   -- both sides resolve to la
--    Effect: any student in any class could read every approved objective, including
--    objectives for lessons never assigned to them.
-- ---------------------------------------------------------------------------
drop policy if exists "Students read approved objectives for assigned lessons" on public.lesson_objectives;

create policy "Students read approved objectives for assigned lessons"
  on public.lesson_objectives for select to authenticated
  using (
    approved
    and exists (
      select 1
      from public.lesson_assignments la
      where la.lesson_id = public.lesson_objectives.lesson_id
        and public.is_classroom_member(la.classroom_id)
    )
  );

-- ---------------------------------------------------------------------------
-- 2. Students could read EVERY published assessment (over-permissive).
--    Original: where la.lesson_id = lesson_id   -- both sides resolve to la
--    Effect: any student in any class could read any published assessment, including
--    assessments for lessons never assigned to them. Unpublished ones stayed hidden,
--    and answer keys were never exposed, but the assessment rows leaked.
-- ---------------------------------------------------------------------------
drop policy if exists "Students read published assessments for assigned lessons" on public.assessments;

create policy "Students read published assessments for assigned lessons"
  on public.assessments for select to authenticated
  using (
    status = 'published'
    and exists (
      select 1
      from public.lesson_assignments la
      where la.lesson_id = public.assessments.lesson_id
        and public.is_classroom_member(la.classroom_id)
    )
  );

-- ---------------------------------------------------------------------------
-- 3. The companion insert check validated the assignment but not the lesson
--    (vacuous condition, not a leak).
--    Original: where la.id = assignment_id and la.lesson_id = lesson_id
--    Effect: `la.lesson_id = lesson_id` was always true, so a student could record a
--    question against their own assignment while claiming any lesson_id. The row was
--    still theirs, so nothing leaked; the label could be wrong.
-- ---------------------------------------------------------------------------
drop policy if exists "Students ask about their own assigned lesson" on public.companion_messages;

create policy "Students ask about their own assigned lesson"
  on public.companion_messages for insert to authenticated
  with check (
    student_id = (select auth.uid())
    and exists (
      select 1
      from public.lesson_assignments la
      join public.classroom_memberships m on m.classroom_id = la.classroom_id
      where la.id = assignment_id
        and la.lesson_id = public.companion_messages.lesson_id
        and m.student_id = (select auth.uid())
    )
  );

-- ---------------------------------------------------------------------------
-- Audited and left unchanged (verified correct, listed for the reviewer):
--   Teachers manage their own objectives / assessments / agent runs
--     -> `l.id = lesson_id` / `a.id = assessment_id`: the inner table has no such
--        column (lessons owns `id`, not `lesson_id`), so it resolves outward. Correct.
--   Students read questions of published assessments
--     -> `a.id = assessment_id` resolves outward, and the inner lesson join is fully
--        qualified (`la.lesson_id = a.lesson_id`). Correct.
--   Students read their own answers / Teachers read submissions for their classes
--     -> `s.id = submission_id` resolves outward. Correct.
--   Membership policies using public.teaches_classroom(classroom_id)
--     -> classroom_id is a column of the policy's own table. Correct.
-- ---------------------------------------------------------------------------

-- NABTA-CANDIDATE-END: 202611010013_fix_correlated_policies.sql
-- NABTA-CANDIDATE-SOURCE: 202611010014_answer_keys_least_privilege.sql
-- NABTA-CANDIDATE-BEGIN: 202611010014_answer_keys_least_privilege.sql BYTES: 1442
-- Stage 9: least-privilege hardening for answer_keys.
--
-- `0005` granted SELECT, INSERT, UPDATE and DELETE on public.answer_keys to
-- `authenticated`. Three of those are used; DELETE never is.
--
-- Evidence, from the application paths:
--   assessments.ts:183  insert  (generating challenges)
--   assessments.ts:246  upsert  (editing a question's key)
--   interventions.ts:144 insert (generating practice and follow-up keys)
--   teacher/page.tsx:63  select  (rendering the key in the teacher editor)
--
-- Keys are removed only through the foreign-key cascade when a question is deleted
-- (`answer_keys.question_id references public.questions (id) on delete cascade`).
-- A cascade is performed internally and does not check the deleting user's DELETE
-- privilege on the child table, so revoking it cannot break question deletion.
--
-- What this migration deliberately does NOT change:
--   * SELECT, INSERT and UPDATE stay — the paths above need them;
--   * RLS is untouched; FORCE ROW LEVEL SECURITY stays off, because
--     submit_challenge() reads this table under SECURITY DEFINER owner privileges and
--     would find no rows if the owner were subject to policies;
--   * no policy is added or dropped.
--
-- The real protection for answer keys remains row-level security: one policy, for
-- teachers on their own assessments, and no student policy at all.

revoke delete on table public.answer_keys from authenticated;

-- NABTA-CANDIDATE-END: 202611010014_answer_keys_least_privilege.sql
-- NABTA-CANDIDATE-SOURCE: 202611010015_world_foundation.sql
-- NABTA-CANDIDATE-BEGIN: 202611010015_world_foundation.sql BYTES: 4094
-- Full-product Stage 2a: the world becomes data, not a hardcoded array.
--
-- Two tables only. `quest_nodes` is deliberately NOT created yet: node-to-lesson
-- binding depends on the loader's mapping rule, which is the next step, and inventing
-- the table now would fix a shape before the code that uses it exists.
--
-- Design notes
--   * World structure is authored content, identical for every student. It is therefore
--     read-only to `authenticated` and has NO student or teacher write path: rows arrive
--     through migrations. Selling per-class ownership of a shared map is a Stage 4
--     question, not one to guess at here.
--   * No per-student world state is stored. Node state is derived from
--     lesson_study_progress, submissions and assessments, because a stored copy drifts
--     from the truth and the vision requires progress to back the world, not decorate it.
--   * Coordinates are percentages of the region canvas (0-100), so the layout survives
--     any viewport and any terrain resolution.

create table if not exists public.world_regions (
  id uuid primary key default gen_random_uuid(),
  key text not null unique check (key ~ '^[a-z0-9-]{2,40}$'),
  name text not null check (char_length(trim(name)) between 1 and 80),
  art_key text not null check (art_key ~ '^[a-z0-9-]{2,40}$'),
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.world_locations (
  id uuid primary key default gen_random_uuid(),
  region_id uuid not null references public.world_regions (id) on delete cascade,
  key text not null check (key ~ '^[a-z0-9-]{2,40}$'),
  name text not null check (char_length(trim(name)) between 1 and 80),
  kind text not null default 'lesson'
    check (kind in ('lesson', 'milestone', 'arena', 'shrine', 'discovery')),
  -- Coordinates as percentages of the region canvas.
  x real not null check (x >= 0 and x <= 100),
  y real not null check (y >= 0 and y <= 100),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  unique (region_id, key)
);

create index if not exists world_locations_region_idx on public.world_locations (region_id, sort_order);

alter table public.world_regions enable row level security;
alter table public.world_locations enable row level security;

-- Read-only for every signed-in user. No write policies exist, so no client can mutate
-- the map: an INSERT would be rejected by RLS with no matching policy.
drop policy if exists "Signed-in users can read world regions" on public.world_regions;
create policy "Signed-in users can read world regions"
  on public.world_regions for select to authenticated
  using (true);

drop policy if exists "Signed-in users can read world locations" on public.world_locations;
create policy "Signed-in users can read world locations"
  on public.world_locations for select to authenticated
  using (true);

revoke all on public.world_regions, public.world_locations from anon;
grant select on public.world_regions, public.world_locations to authenticated;

-- The first region: the reference image's forest clearing. Six named places along the
-- S-curve path, in the order the reference presents them.
insert into public.world_regions (key, name, art_key, sort_order)
values ('forest-clearing', 'Forest Clearing', 'forest-clearing', 0)
on conflict (key) do nothing;

insert into public.world_locations (region_id, key, name, kind, x, y, sort_order)
select r.id, v.key, v.name, v.kind, v.x, v.y, v.sort_order
from public.world_regions r
cross join (values
  ('trailhead',  'Trailhead',        'lesson',    46.0, 84.0, 0),
  ('cabin',      'Learning Cabin',   'lesson',    38.0, 62.0, 1),
  ('bridge',     'River Crossing',   'lesson',    52.0, 46.0, 2),
  ('grove',      'Blossom Grove',    'discovery', 63.0, 33.0, 3),
  ('falls',      'Cascade Falls',    'lesson',    78.0, 20.0, 4),
  ('gate',       'Knowledge Shrine', 'milestone', 86.0, 10.0, 5)
) as v(key, name, kind, x, y, sort_order)
where r.key = 'forest-clearing'
on conflict (region_id, key) do nothing;

-- NABTA-CANDIDATE-END: 202611010015_world_foundation.sql
-- NABTA-CANDIDATE-PHASE: PHASE 2 - COMPETITIONS, CONTEXT, PROVENANCE (0016-0020)
-- NABTA-CANDIDATE-SOURCE: 202611010016_competitions_leaderboard.sql
-- NABTA-CANDIDATE-BEGIN: 202611010016_competitions_leaderboard.sql BYTES: 55424
-- =============================================================================
-- NABTA Competitions + Class Leaderboard — migration 016
-- Implements the accepted V10 SQL design (incl. final micro-correction).
--
-- Ownership model:
--   * authenticated/anon get NO write privilege on any table created here.
--   * All writes go through SECURITY DEFINER functions owned by postgres.
--   * Every function validates auth.uid() and classroom ownership itself.
--
-- Creation order matters: tables -> indexes/constraints -> helpers ->
--   materialisation/builders -> trigger functions -> triggers ->
--   callable functions -> RLS -> policies -> grants.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------------

create table public.competitions (
  id uuid primary key default gen_random_uuid(),
  classroom_id uuid not null references public.classrooms(id) on delete restrict,
  assessment_id uuid not null references public.assessments(id) on delete restrict,
  created_by uuid not null references public.profiles(id) on delete restrict,
  title text not null check (char_length(trim(title)) between 3 and 160),
  opens_at timestamptz not null,
  closes_at timestamptz not null,
  xp_reward integer not null default 0 check (xp_reward between 0 and 500),
  participation_xp integer not null default 0 check (participation_xp between 0 and 500),
  marks_reward numeric(5,2) not null default 0 check (marks_reward between 0 and 100),
  winner_count integer not null default 3 check (winner_count between 1 and 50),
  status text not null default 'draft' check (status in ('draft','published','closed')),
  closed_at timestamptz,
  early_closed_at timestamptz,
  early_close_reason text check (char_length(early_close_reason) <= 300),
  active_revision integer not null default 0 check (active_revision >= 0),
  created_at timestamptz not null default now(),
  check (closes_at > opens_at),
  check (status <> 'closed' or closed_at is not null),
  check (
    (early_closed_at is null and early_close_reason is null)
    or (early_closed_at is not null and char_length(trim(early_close_reason)) >= 10)
  )
);

create table public.competition_result_revisions (
  competition_id uuid not null references public.competitions(id) on delete restrict,
  revision integer not null check (revision >= 1),
  closed_at_cutoff timestamptz not null,
  source_fingerprint text not null check (char_length(source_fingerprint) = 32),
  participant_count integer not null default 0 check (participant_count >= 0),
  winner_count_actual integer not null default 0 check (winner_count_actual >= 0),
  is_complete boolean not null default false,
  built_by uuid not null references public.profiles(id) on delete restrict,
  built_at timestamptz not null default now(),
  completed_at timestamptz,
  superseded_by_revision integer,
  reason text check (char_length(reason) <= 300),
  primary key (competition_id, revision),
  foreign key (competition_id, superseded_by_revision)
    references public.competition_result_revisions (competition_id, revision)
    deferrable initially deferred,
  check (superseded_by_revision is null or superseded_by_revision > revision),
  check ((is_complete and completed_at is not null) or (not is_complete and completed_at is null))
);

create table public.competition_results (
  competition_id uuid not null,
  revision integer not null,
  student_id uuid not null references public.profiles(id) on delete restrict,
  best_score integer not null check (best_score >= 0),
  best_total integer not null check (best_total > 0),
  check (best_score <= best_total),
  best_pct numeric(9,6) generated always as
    (round(best_score::numeric / best_total::numeric, 6)) stored,
  best_at timestamptz not null,
  ord integer not null check (ord >= 1),
  is_winner boolean not null,
  snapshot_at timestamptz not null default now(),
  snapshot_by uuid not null references public.profiles(id) on delete restrict,
  primary key (competition_id, revision, student_id),
  unique (competition_id, revision, ord),
  foreign key (competition_id, revision)
    references public.competition_result_revisions (competition_id, revision)
    on delete restrict
);

create table public.competition_results_history (
  history_id uuid primary key default gen_random_uuid(),
  competition_id uuid not null references public.competitions(id) on delete restrict,
  revision integer not null,
  student_id uuid not null references public.profiles(id) on delete restrict,
  best_score integer not null check (best_score >= 0),
  best_total integer not null check (best_total > 0),
  check (best_score <= best_total),
  best_pct numeric(9,6) generated always as
    (round(best_score::numeric / best_total::numeric, 6)) stored,
  best_at timestamptz not null,
  ord integer not null,
  is_winner boolean not null,
  archived_at timestamptz not null default now(),
  archived_by uuid not null references public.profiles(id) on delete restrict,
  reason text not null check (char_length(trim(reason)) >= 5)
);

create table public.competition_awards (
  id uuid primary key default gen_random_uuid(),
  competition_id uuid not null,
  results_revision integer not null,
  student_id uuid not null references public.profiles(id) on delete restrict,
  kind text not null check (kind in ('xp_winner','xp_participation','marks')),
  amount numeric(6,2) not null check (amount > 0),
  is_winner boolean not null,
  awarded_by uuid not null references public.profiles(id) on delete restrict,
  awarded_at timestamptz not null default now(),
  marks_approved_by uuid references public.profiles(id) on delete restrict,
  marks_approved_at timestamptz,
  voided_at timestamptz,
  voided_by uuid references public.profiles(id) on delete restrict,
  void_reason text check (char_length(void_reason) <= 200),
  foreign key (competition_id, results_revision)
    references public.competition_result_revisions (competition_id, revision)
    on delete restrict,
  check (kind <> 'xp_winner' or is_winner = true),
  check (kind <> 'marks' or (marks_approved_by is not null and marks_approved_at is not null)),
  check (kind = 'marks' or (marks_approved_by is null and marks_approved_at is null)),
  check (voided_at is null or voided_by is not null)
);

-- ---------------------------------------------------------------------------
-- 2. Indexes and constraints
-- ---------------------------------------------------------------------------

create unique index competitions_class_assessment_key
  on public.competitions (classroom_id, assessment_id);
create index competitions_classroom_status_idx
  on public.competitions (classroom_id, status);

create index competition_results_winner_idx
  on public.competition_results (competition_id, revision, is_winner);

create index competition_results_history_comp_idx
  on public.competition_results_history (competition_id, revision);

create unique index competition_awards_active_key
  on public.competition_awards (competition_id, student_id, kind)
  where voided_at is null;
create index competition_awards_student_idx
  on public.competition_awards (student_id, kind) where voided_at is null;

-- ---------------------------------------------------------------------------
-- 3. Exact rational comparison helpers (integer cross-multiplication)
-- ---------------------------------------------------------------------------

create or replace function public.ratio_gt(
  a_score integer, a_total integer, b_score integer, b_total integer
) returns boolean
language sql immutable set search_path = public, pg_temp
as $$ select a_score::numeric * b_total::numeric > b_score::numeric * a_total::numeric $$;

create or replace function public.ratio_eq(
  a_score integer, a_total integer, b_score integer, b_total integer
) returns boolean
language sql immutable set search_path = public, pg_temp
as $$ select a_score::numeric * b_total::numeric = b_score::numeric * a_total::numeric $$;

-- ---------------------------------------------------------------------------
-- 4. Materialisation and result building
-- ---------------------------------------------------------------------------

create or replace function public.materialize_competition_source(
  p_competition_id uuid, p_cutoff timestamptz
) returns text
language plpgsql security definer set search_path = public, pg_temp
as $$
declare v_c public.competitions; v_fp text;
begin
  select c.* into v_c from public.competitions c where c.id = p_competition_id;
  if not found then raise exception 'competition not found'; end if;
  if p_cutoff is null then raise exception 'cutoff required'; end if;

  drop table if exists pg_temp.nabta_comp_src;

  create temp table nabta_comp_src on commit drop as
  select s.id as submission_id, s.student_id, s.assessment_id,
         s.attempt_no, s.score, s.total, s.submitted_at
    from public.submissions s
    join public.classroom_memberships m
      on m.classroom_id = v_c.classroom_id and m.student_id = s.student_id
   where s.assessment_id = v_c.assessment_id
     and s.submitted_at >= v_c.opens_at
     and s.submitted_at <= p_cutoff
     and s.submitted_at >= m.joined_at
     and s.total > 0
     and s.score >= 0
     and s.score <= s.total;

  select md5(string_agg(
           format('%s|%s|%s|%s|%s',
                  student_id, score, total,
                  extract(epoch from submitted_at)::bigint, attempt_no),
           ',' order by student_id, attempt_no))
    into v_fp
    from nabta_comp_src;

  return coalesce(v_fp, md5(''));
end $$;

create or replace function public.build_from_materialized(
  p_competition_id uuid, p_revision integer, p_by uuid
) returns void
language plpgsql security definer set search_path = public, pg_temp
as $$
declare v_c public.competitions; v_complete boolean;
begin
  select c.* into v_c from public.competitions c where c.id = p_competition_id;
  if not found then raise exception 'competition not found'; end if;

  select r.is_complete into v_complete
    from public.competition_result_revisions r
   where r.competition_id = p_competition_id and r.revision = p_revision
   for update;
  if v_complete is null then raise exception 'revision not found'; end if;
  if v_complete then raise exception 'revision already complete'; end if;

  if to_regclass('pg_temp.nabta_comp_src') is null then
    raise exception 'source not materialized';
  end if;

  with best as (
    select e.* from nabta_comp_src e
     where not exists (
       select 1 from nabta_comp_src x
        where x.student_id = e.student_id
          and (
            public.ratio_gt(x.score, x.total, e.score, e.total)
            or (public.ratio_eq(x.score, x.total, e.score, e.total) and x.submitted_at < e.submitted_at)
            or (public.ratio_eq(x.score, x.total, e.score, e.total)
                and x.submitted_at = e.submitted_at and x.attempt_no < e.attempt_no)
          )
     )
  ),
  ranked as (
    select b.*,
           1 + (select count(*) from best o
                 where public.ratio_gt(o.score, o.total, b.score, b.total)
                    or (public.ratio_eq(o.score, o.total, b.score, b.total) and o.submitted_at < b.submitted_at)
                    or (public.ratio_eq(o.score, o.total, b.score, b.total)
                        and o.submitted_at = b.submitted_at and o.student_id < b.student_id)) as ord
      from best b
  ),
  boundary as (
    select r.score as b_score, r.total as b_total
      from ranked r
     where r.ord = least(v_c.winner_count, (select count(*) from ranked))
  )
  insert into public.competition_results
    (competition_id, revision, student_id, best_score, best_total, best_at, ord,
     is_winner, snapshot_at, snapshot_by)
  select v_c.id, p_revision, r.student_id, r.score, r.total, r.submitted_at, r.ord,
         exists (select 1 from boundary bd
                  where public.ratio_eq(r.score, r.total, bd.b_score, bd.b_total)),
         now(), p_by
    from ranked r;

  update public.competition_result_revisions
     set participant_count = (select count(*) from public.competition_results
                               where competition_id = p_competition_id and revision = p_revision),
         winner_count_actual = (select count(*) from public.competition_results
                                 where competition_id = p_competition_id and revision = p_revision
                                   and is_winner)
   where competition_id = p_competition_id and revision = p_revision;
end $$;

-- ---------------------------------------------------------------------------
-- 5. Trigger functions
-- ---------------------------------------------------------------------------

create or replace function public.competitions_guard()
returns trigger language plpgsql set search_path = public, pg_temp as $$
declare v_ok boolean;
begin
  if tg_op = 'INSERT' then
    if new.status <> 'draft' then raise exception 'competitions start as draft'; end if;
    if new.closed_at is not null or new.early_closed_at is not null
       or new.early_close_reason is not null then raise exception 'closure fields system-managed'; end if;
    if new.active_revision <> 0 then raise exception 'active_revision system-managed'; end if;
    return new;
  end if;

  if new.id is distinct from old.id then raise exception 'id is immutable'; end if;
  if new.created_at is distinct from old.created_at then raise exception 'created_at is immutable'; end if;
  if new.created_by is distinct from old.created_by then raise exception 'created_by is immutable'; end if;
  if new.classroom_id is distinct from old.classroom_id then raise exception 'classroom_id is immutable'; end if;
  if new.assessment_id is distinct from old.assessment_id then raise exception 'assessment_id is immutable'; end if;

  if not (
       (old.status = 'draft' and new.status in ('draft','published'))
    or (old.status = 'published' and new.status in ('published','closed'))
    or (old.status = 'closed' and new.status = 'closed')
  ) then raise exception 'invalid transition % -> %', old.status, new.status; end if;

  if old.status <> 'draft' then
    if (new.title, new.opens_at, new.closes_at, new.xp_reward,
        new.participation_xp, new.marks_reward, new.winner_count)
       is distinct from
       (old.title, old.opens_at, old.closes_at, old.xp_reward,
        old.participation_xp, old.marks_reward, old.winner_count) then
      raise exception 'published configuration is immutable';
    end if;
  end if;

  if new.status = 'closed' and old.status = 'published' then
    if new.closed_at is null then raise exception 'closed_at required'; end if;
    if new.closed_at > clock_timestamp() then raise exception 'closed_at cannot be in the future'; end if;

    if new.closed_at >= old.closes_at then
      if new.early_closed_at is not null or new.early_close_reason is not null then
        raise exception 'scheduled closure must not carry early-closure metadata';
      end if;
    else
      if new.early_closed_at is null or new.early_close_reason is null then
        raise exception 'early closure requires timestamp and reason';
      end if;
      if char_length(trim(new.early_close_reason)) < 10 then
        raise exception 'early closure reason too short';
      end if;
      if new.early_closed_at <> new.closed_at then
        raise exception 'early_closed_at must equal closed_at';
      end if;
    end if;
  else
    if new.closed_at is distinct from old.closed_at
       or new.early_closed_at is distinct from old.early_closed_at
       or new.early_close_reason is distinct from old.early_close_reason then
      raise exception 'closure fields are read-only outside closure';
    end if;
  end if;

  if new.active_revision <> old.active_revision then
    if new.status <> 'closed' then raise exception 'active_revision changes only when closed'; end if;
    if new.active_revision <> old.active_revision + 1 then raise exception 'active_revision must advance by one'; end if;
    select (r.is_complete and r.competition_id = old.id) into v_ok
      from public.competition_result_revisions r
     where r.competition_id = old.id and r.revision = new.active_revision;
    if v_ok is null or v_ok is not true then
      raise exception 'active_revision must reference a completed revision of this competition';
    end if;
  end if;

  return new;
end $$;

create or replace function public.competitions_closure_deferred_check()
returns trigger language plpgsql set search_path = public, pg_temp as $$
declare v_active integer; v_complete boolean;
begin
  if new.status <> 'closed' then return new; end if;

  select c.active_revision into v_active
    from public.competitions c where c.id = new.id;
  if v_active is null or v_active < 1 then
    raise exception 'a competition cannot be committed as closed without an active revision';
  end if;

  select r.is_complete into v_complete
    from public.competition_result_revisions r
   where r.competition_id = new.id and r.revision = v_active;
  if v_complete is null or v_complete is not true then
    raise exception 'the active revision must be complete before closure is committed';
  end if;

  return new;
end $$;

create or replace function public.competition_result_revisions_cutoff_guard()
returns trigger language plpgsql set search_path = public, pg_temp as $$
declare v_c public.competitions;
begin
  select c.* into v_c from public.competitions c where c.id = new.competition_id;
  if not found then raise exception 'competition not found'; end if;
  if v_c.closed_at is null then raise exception 'competition is not closed'; end if;

  if v_c.closed_at >= v_c.closes_at then
    if new.closed_at_cutoff <> v_c.closes_at then
      raise exception 'scheduled closure cutoff must equal closes_at';
    end if;
  else
    if new.closed_at_cutoff <> v_c.closed_at then
      raise exception 'early closure cutoff must equal closed_at';
    end if;
  end if;
  return new;
end $$;

create or replace function public.competition_result_revisions_guard()
returns trigger language plpgsql set search_path = public, pg_temp as $$
declare v_target_complete boolean;
begin
  if new.competition_id is distinct from old.competition_id then raise exception 'competition_id is immutable'; end if;
  if new.revision is distinct from old.revision then raise exception 'revision is immutable'; end if;
  if new.closed_at_cutoff is distinct from old.closed_at_cutoff then raise exception 'cutoff is immutable'; end if;
  if new.source_fingerprint is distinct from old.source_fingerprint then raise exception 'fingerprint is immutable'; end if;
  if new.built_by is distinct from old.built_by then raise exception 'built_by is immutable'; end if;
  if new.built_at is distinct from old.built_at then raise exception 'built_at is immutable'; end if;
  if new.reason is distinct from old.reason then raise exception 'reason is immutable'; end if;

  if old.is_complete then
    if new.is_complete is not true then raise exception 'completed revision cannot be reopened'; end if;
    if new.completed_at is distinct from old.completed_at then raise exception 'completed_at is frozen'; end if;
    if new.participant_count is distinct from old.participant_count
       or new.winner_count_actual is distinct from old.winner_count_actual then
      raise exception 'completed revision counts are frozen';
    end if;
  else
    if new.is_complete then
      if new.completed_at is null then raise exception 'completed_at required at completion'; end if;
    else
      if new.completed_at is not null then raise exception 'completed_at only at completion'; end if;
    end if;
  end if;

  if new.superseded_by_revision is distinct from old.superseded_by_revision then
    if not old.is_complete then raise exception 'only a completed revision can be superseded'; end if;
    if old.superseded_by_revision is not null then raise exception 'already superseded'; end if;
    if new.superseded_by_revision is null then raise exception 'cannot clear superseded_by_revision'; end if;
    if new.superseded_by_revision <= old.revision then raise exception 'target must be greater'; end if;
    select r.is_complete into v_target_complete
      from public.competition_result_revisions r
     where r.competition_id = old.competition_id
       and r.revision = new.superseded_by_revision;
    if v_target_complete is null then raise exception 'target revision missing in this competition'; end if;
    if not v_target_complete then raise exception 'target revision is not complete'; end if;
  end if;

  return new;
end $$;

create or replace function public.competition_result_revisions_no_delete()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin raise exception 'revision records cannot be deleted'; end $$;

create or replace function public.competition_results_immutable()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin raise exception 'result snapshots are immutable'; end $$;

create or replace function public.competition_results_insert_guard()
returns trigger language plpgsql set search_path = public, pg_temp as $$
declare v_complete boolean;
begin
  select r.is_complete into v_complete
    from public.competition_result_revisions r
   where r.competition_id = new.competition_id and r.revision = new.revision;
  if v_complete is null then raise exception 'revision record missing'; end if;
  if v_complete then raise exception 'cannot add rows to a completed revision'; end if;
  if new.best_score > new.best_total then raise exception 'score exceeds total'; end if;
  return new;
end $$;

create or replace function public.competition_results_history_immutable()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin raise exception 'result history is append-only'; end $$;

create or replace function public.competition_awards_insert_guard()
returns trigger language plpgsql set search_path = public, pg_temp as $$
declare v_complete boolean; v_snap_winner boolean; v_c public.competitions;
begin
  select r.is_complete into v_complete
    from public.competition_result_revisions r
   where r.competition_id = new.competition_id and r.revision = new.results_revision;
  if v_complete is null then raise exception 'revision does not exist'; end if;
  if v_complete is not true then raise exception 'revision is not complete'; end if;

  select c.* into v_c from public.competitions c where c.id = new.competition_id;
  if v_c.status <> 'closed' then raise exception 'competition is not closed'; end if;
  if new.results_revision <> v_c.active_revision then
    raise exception 'awards must target the active revision';
  end if;

  select r.is_winner into v_snap_winner
    from public.competition_results r
   where r.competition_id = new.competition_id
     and r.revision = new.results_revision
     and r.student_id = new.student_id;
  if v_snap_winner is null then raise exception 'student is not in that revision snapshot'; end if;
  if new.is_winner is distinct from v_snap_winner then
    raise exception 'is_winner must match the snapshot';
  end if;

  if new.kind = 'xp_winner' then
    if v_snap_winner is not true then raise exception 'xp_winner requires a winner'; end if;
    if v_c.xp_reward <= 0 or new.amount <> v_c.xp_reward then
      raise exception 'winner XP amount mismatch';
    end if;
  elsif new.kind = 'xp_participation' then
    if v_c.participation_xp <= 0 or new.amount <> v_c.participation_xp then
      raise exception 'participation XP amount mismatch';
    end if;
  elsif new.kind = 'marks' then
    if new.amount > v_c.marks_reward then raise exception 'marks exceed marks_reward'; end if;
  else
    raise exception 'unknown award kind';
  end if;

  return new;
end $$;

create or replace function public.competition_awards_guard()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if tg_op = 'DELETE' then raise exception 'awards cannot be deleted; void them'; end if;

  if new.competition_id is distinct from old.competition_id
     or new.results_revision is distinct from old.results_revision
     or new.student_id is distinct from old.student_id
     or new.kind is distinct from old.kind
     or new.amount is distinct from old.amount
     or new.is_winner is distinct from old.is_winner
     or new.awarded_by is distinct from old.awarded_by
     or new.awarded_at is distinct from old.awarded_at then
    raise exception 'award fields are immutable';
  end if;

  if new.marks_approved_by is distinct from old.marks_approved_by
     or new.marks_approved_at is distinct from old.marks_approved_at then
    raise exception 'marks approval metadata is immutable';
  end if;

  if old.voided_at is not null then raise exception 'already voided'; end if;
  if new.voided_at is null then raise exception 'only voiding is permitted'; end if;
  if new.voided_by is null then raise exception 'voided_by required'; end if;
  if new.void_reason is null or char_length(trim(new.void_reason)) < 5 then
    raise exception 'voiding requires a meaningful reason';
  end if;

  return new;
end $$;

-- ---------------------------------------------------------------------------
-- 6. Triggers
-- ---------------------------------------------------------------------------

create trigger competitions_guard_trg
  before insert or update on public.competitions
  for each row execute function public.competitions_guard();

create constraint trigger competitions_closure_deferred_trg
  after insert or update on public.competitions
  deferrable initially deferred
  for each row execute function public.competitions_closure_deferred_check();

create trigger competition_result_revisions_cutoff_guard_trg
  before insert on public.competition_result_revisions
  for each row execute function public.competition_result_revisions_cutoff_guard();

create trigger competition_result_revisions_guard_trg
  before update on public.competition_result_revisions
  for each row execute function public.competition_result_revisions_guard();

create trigger competition_result_revisions_no_delete_trg
  before delete on public.competition_result_revisions
  for each row execute function public.competition_result_revisions_no_delete();

create trigger competition_results_immutable_trg
  before update or delete on public.competition_results
  for each row execute function public.competition_results_immutable();

create trigger competition_results_insert_guard_trg
  before insert on public.competition_results
  for each row execute function public.competition_results_insert_guard();

create trigger competition_results_history_immutable_trg
  before update or delete on public.competition_results_history
  for each row execute function public.competition_results_history_immutable();

create trigger competition_awards_insert_guard_trg
  before insert on public.competition_awards
  for each row execute function public.competition_awards_insert_guard();

create trigger competition_awards_guard_trg
  before update or delete on public.competition_awards
  for each row execute function public.competition_awards_guard();

-- ---------------------------------------------------------------------------
-- 7. Callable functions
-- ---------------------------------------------------------------------------

create or replace function public.create_competition_draft(
  p_classroom_id uuid, p_assessment_id uuid, p_title text,
  p_opens_at timestamptz, p_closes_at timestamptz,
  p_xp_reward integer default 0, p_participation_xp integer default 0,
  p_marks_reward numeric default 0, p_winner_count integer default 3
) returns uuid
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_classroom public.classrooms;
  v_a public.assessments;
  v_la public.lesson_assignments;
  v_id uuid;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;

  select r.* into v_classroom from public.classrooms r where r.id = p_classroom_id for share;
  if not found then raise exception 'classroom not found'; end if;
  if v_classroom.teacher_id <> v_uid then raise exception 'not authorized for this classroom'; end if;

  select a.* into v_a from public.assessments a where a.id = p_assessment_id for share;
  if not found then raise exception 'assessment not found'; end if;
  if v_a.status <> 'published' then raise exception 'assessment must be published'; end if;
  if v_a.kind <> 'challenge' then raise exception 'only a challenge can host a competition'; end if;
  if v_a.teacher_id <> v_classroom.teacher_id then raise exception 'assessment belongs to a different teacher'; end if;

  select l.* into v_la from public.lesson_assignments l
   where l.lesson_id = v_a.lesson_id and l.classroom_id = p_classroom_id
   for share;
  if not found then raise exception 'assessment lesson is not assigned to this classroom'; end if;

  if p_title is null or char_length(trim(p_title)) < 3 then raise exception 'title too short'; end if;
  if p_opens_at is null or p_closes_at is null then raise exception 'dates required'; end if;
  if p_closes_at <= p_opens_at then raise exception 'closes_at must follow opens_at'; end if;
  if p_closes_at <= now() then raise exception 'closes_at must be in the future'; end if;
  if p_xp_reward is null or p_xp_reward < 0 or p_xp_reward > 500 then raise exception 'xp_reward out of range'; end if;
  if p_participation_xp is null or p_participation_xp < 0 or p_participation_xp > 500 then raise exception 'participation_xp out of range'; end if;
  if p_marks_reward is null or p_marks_reward < 0 or p_marks_reward > 100 then raise exception 'marks_reward out of range'; end if;
  if p_winner_count is null or p_winner_count < 1 or p_winner_count > 50 then raise exception 'winner_count out of range'; end if;

  insert into public.competitions
    (classroom_id, assessment_id, created_by, title, opens_at, closes_at,
     xp_reward, participation_xp, marks_reward, winner_count, status)
  values (p_classroom_id, p_assessment_id, v_uid, trim(p_title), p_opens_at, p_closes_at,
          p_xp_reward, p_participation_xp, p_marks_reward, p_winner_count, 'draft')
  returning id into v_id;

  return v_id;
end $$;

create or replace function public.update_competition_draft(
  p_competition_id uuid, p_title text, p_opens_at timestamptz, p_closes_at timestamptz,
  p_xp_reward integer, p_participation_xp integer, p_marks_reward numeric, p_winner_count integer
) returns void
language plpgsql security definer set search_path = public, pg_temp
as $$
declare v_uid uuid := auth.uid(); v_c public.competitions; v_owner uuid;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;

  select cl.teacher_id into v_owner
    from public.classrooms cl
    join public.competitions c on c.classroom_id = cl.id
   where c.id = p_competition_id
   for share of cl;
  if v_owner is distinct from v_uid then raise exception 'not authorized for this classroom'; end if;

  select c.* into v_c from public.competitions c where c.id = p_competition_id for update;
  if not found then raise exception 'competition not found'; end if;
  if v_c.status <> 'draft' then raise exception 'only a draft can be edited'; end if;

  if p_title is null or char_length(trim(p_title)) < 3 then raise exception 'title too short'; end if;
  if p_opens_at is null or p_closes_at is null then raise exception 'dates required'; end if;
  if p_closes_at <= p_opens_at then raise exception 'closes_at must follow opens_at'; end if;
  if p_closes_at <= now() then raise exception 'closes_at must be in the future'; end if;
  if p_xp_reward is null or p_xp_reward < 0 or p_xp_reward > 500 then raise exception 'xp_reward out of range'; end if;
  if p_participation_xp is null or p_participation_xp < 0 or p_participation_xp > 500 then raise exception 'participation_xp out of range'; end if;
  if p_marks_reward is null or p_marks_reward < 0 or p_marks_reward > 100 then raise exception 'marks_reward out of range'; end if;
  if p_winner_count is null or p_winner_count < 1 or p_winner_count > 50 then raise exception 'winner_count out of range'; end if;

  update public.competitions
     set title = trim(p_title), opens_at = p_opens_at, closes_at = p_closes_at,
         xp_reward = p_xp_reward, participation_xp = p_participation_xp,
         marks_reward = p_marks_reward, winner_count = p_winner_count
   where id = p_competition_id;
end $$;

create or replace function public.publish_competition(p_competition_id uuid)
returns void
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_c public.competitions;
  v_classroom public.classrooms;
  v_a public.assessments;
  v_la public.lesson_assignments;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;

  select c.* into v_c from public.competitions c where c.id = p_competition_id for update;
  if not found then raise exception 'competition not found'; end if;
  if v_c.status <> 'draft' then raise exception 'only a draft can be published'; end if;

  select r.* into v_classroom from public.classrooms r where r.id = v_c.classroom_id for share;
  if not found then raise exception 'classroom not found'; end if;
  if v_classroom.teacher_id <> v_uid then raise exception 'not authorized for this classroom'; end if;

  select a.* into v_a from public.assessments a where a.id = v_c.assessment_id for share;
  if not found then raise exception 'assessment not found'; end if;
  if v_a.status <> 'published' then raise exception 'assessment must be published'; end if;
  if v_a.kind <> 'challenge' then raise exception 'assessment must be a challenge'; end if;
  if v_a.teacher_id <> v_classroom.teacher_id then raise exception 'assessment belongs to a different teacher'; end if;

  select l.* into v_la from public.lesson_assignments l
   where l.lesson_id = v_a.lesson_id and l.classroom_id = v_c.classroom_id
   for share;
  if not found then raise exception 'assessment lesson is not assigned to this classroom'; end if;

  if v_c.closes_at <= now() then raise exception 'closes_at must be in the future at publication'; end if;
  if v_c.opens_at >= v_c.closes_at then raise exception 'opens_at must precede closes_at'; end if;
  if v_c.closed_at is not null or v_c.early_closed_at is not null then
    raise exception 'closure fields must be empty before publication';
  end if;
  if v_c.active_revision <> 0 then raise exception 'active_revision must be 0 in a draft'; end if;

  update public.competitions set status = 'published' where id = p_competition_id;
end $$;

create or replace function public.close_competition(
  p_competition_id uuid, p_reason text default null
) returns void
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_c public.competitions;
  v_owner uuid;
  v_early boolean;
  v_closed timestamptz;
  v_cutoff timestamptz;
  v_fp text;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;

  select cl.teacher_id into v_owner
    from public.classrooms cl
    join public.competitions c on c.classroom_id = cl.id
   where c.id = p_competition_id
   for share of cl;
  if v_owner is distinct from v_uid then raise exception 'not authorized for this classroom'; end if;

  select c.* into v_c from public.competitions c where c.id = p_competition_id for update;
  if not found then raise exception 'competition not found'; end if;
  if v_c.status <> 'published' then raise exception 'only a published competition can be closed'; end if;
  if v_c.active_revision > 0 then raise exception 'competition already closed'; end if;

  v_closed := clock_timestamp();
  v_early  := v_closed < v_c.closes_at;

  if v_early then
    if p_reason is null or char_length(trim(p_reason)) < 10 then
      raise exception 'early closure requires an audit reason of at least 10 characters';
    end if;
    v_cutoff := v_closed;
  else
    v_cutoff := v_c.closes_at;
  end if;

  update public.competitions
     set status = 'closed',
         closed_at = v_closed,
         early_closed_at = case when v_early then v_closed else null end,
         early_close_reason = case when v_early then trim(p_reason) else null end
   where id = p_competition_id;

  v_fp := public.materialize_competition_source(p_competition_id, v_cutoff);

  insert into public.competition_result_revisions
    (competition_id, revision, closed_at_cutoff, source_fingerprint, built_by, built_at, is_complete)
  values (p_competition_id, 1, v_cutoff, v_fp, v_uid, now(), false);

  perform public.build_from_materialized(p_competition_id, 1, v_uid);

  update public.competition_result_revisions
     set is_complete = true, completed_at = now()
   where competition_id = p_competition_id and revision = 1;

  update public.competitions set active_revision = 1 where id = p_competition_id;
end $$;

create or replace function public.rebuild_competition_results(
  p_competition_id uuid, p_reason text
) returns text
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_c public.competitions;
  v_owner uuid;
  v_prev integer; v_new integer;
  v_cutoff timestamptz; v_active_fp text; v_new_fp text;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;

  select cl.teacher_id into v_owner
    from public.classrooms cl
    join public.competitions c on c.classroom_id = cl.id
   where c.id = p_competition_id
   for share of cl;
  if v_owner is distinct from v_uid then raise exception 'not authorized for this classroom'; end if;

  select c.* into v_c from public.competitions c where c.id = p_competition_id for update;
  if not found then raise exception 'competition not found'; end if;
  if v_c.status <> 'closed' then raise exception 'only a closed competition can be rebuilt'; end if;
  if v_c.active_revision < 1 then raise exception 'no completed revision exists'; end if;
  if p_reason is null or char_length(trim(p_reason)) < 5 then
    raise exception 'an audit reason of at least 5 characters is required';
  end if;

  select r.closed_at_cutoff, r.source_fingerprint into v_cutoff, v_active_fp
    from public.competition_result_revisions r
   where r.competition_id = p_competition_id and r.revision = v_c.active_revision
     and r.is_complete
   for update;
  if v_cutoff is null then raise exception 'active revision is not complete'; end if;

  -- V10: active awards must be voided before any rebuild attempt
  if exists (select 1 from public.competition_awards
              where competition_id = p_competition_id and voided_at is null) then
    raise exception 'void all active awards before rebuilding results';
  end if;

  v_new_fp := public.materialize_competition_source(p_competition_id, v_cutoff);
  if v_new_fp = v_active_fp then
    return 'unchanged';
  end if;

  v_prev := v_c.active_revision;
  v_new  := v_prev + 1;

  insert into public.competition_results_history
    (competition_id, revision, student_id, best_score, best_total, best_at, ord,
     is_winner, archived_by, reason)
  select competition_id, revision, student_id, best_score, best_total, best_at, ord,
         is_winner, v_uid, p_reason
    from public.competition_results
   where competition_id = p_competition_id and revision = v_prev;

  insert into public.competition_result_revisions
    (competition_id, revision, closed_at_cutoff, source_fingerprint, built_by, built_at,
     is_complete, reason)
  values (p_competition_id, v_new, v_cutoff, v_new_fp, v_uid, now(), false, p_reason);

  perform public.build_from_materialized(p_competition_id, v_new, v_uid);

  update public.competition_result_revisions
     set is_complete = true, completed_at = now()
   where competition_id = p_competition_id and revision = v_new;

  update public.competition_result_revisions
     set superseded_by_revision = v_new
   where competition_id = p_competition_id and revision = v_prev;

  update public.competitions set active_revision = v_new where id = p_competition_id;

  return 'rebuilt';
end $$;

create or replace function public.award_competition_xp(
  p_competition_id uuid
) returns table (awarded_student_id uuid, award_kind text, inserted boolean)
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_c public.competitions;
  v_owner uuid;
  r record;
  v_ins boolean;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;

  select cl.teacher_id into v_owner
    from public.classrooms cl
    join public.competitions c on c.classroom_id = cl.id
   where c.id = p_competition_id
   for share of cl;
  if v_owner is distinct from v_uid then raise exception 'not authorized for this classroom'; end if;

  select c.* into v_c from public.competitions c where c.id = p_competition_id for update;
  if not found then raise exception 'competition not found'; end if;

  if v_c.status <> 'closed' or v_c.active_revision < 1 then
    raise exception 'competition must be closed with a completed revision';
  end if;
  if clock_timestamp() < v_c.closes_at then
    raise exception 'rewards unlock at the scheduled closing time (%)', v_c.closes_at;
  end if;
  if v_c.xp_reward <= 0 and v_c.participation_xp <= 0 then
    raise exception 'no XP reward configured';
  end if;

  for r in select * from public.competition_results
            where competition_id = p_competition_id and revision = v_c.active_revision
            order by ord
  loop
    if v_c.participation_xp > 0 then
      insert into public.competition_awards
        (competition_id, results_revision, student_id, kind, amount, is_winner, awarded_by)
      values (p_competition_id, v_c.active_revision, r.student_id, 'xp_participation',
              v_c.participation_xp, r.is_winner, v_uid)
      on conflict (competition_id, student_id, kind) where voided_at is null do nothing;
      v_ins := found;
      awarded_student_id := r.student_id; award_kind := 'xp_participation'; inserted := v_ins;
      return next;
    end if;

    if r.is_winner and v_c.xp_reward > 0 then
      insert into public.competition_awards
        (competition_id, results_revision, student_id, kind, amount, is_winner, awarded_by)
      values (p_competition_id, v_c.active_revision, r.student_id, 'xp_winner',
              v_c.xp_reward, true, v_uid)
      on conflict (competition_id, student_id, kind) where voided_at is null do nothing;
      v_ins := found;
      awarded_student_id := r.student_id; award_kind := 'xp_winner'; inserted := v_ins;
      return next;
    end if;
  end loop;
end $$;

create or replace function public.approve_competition_marks(
  p_competition_id uuid, p_student_id uuid, p_amount numeric
) returns void
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_c public.competitions;
  v_owner uuid;
  v_winner boolean;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;

  select cl.teacher_id into v_owner
    from public.classrooms cl
    join public.competitions c on c.classroom_id = cl.id
   where c.id = p_competition_id
   for share of cl;
  if v_owner is distinct from v_uid then raise exception 'not authorized for this classroom'; end if;

  select c.* into v_c from public.competitions c where c.id = p_competition_id for update;
  if not found then raise exception 'competition not found'; end if;

  if v_c.status <> 'closed' or v_c.active_revision < 1 then
    raise exception 'competition must be closed with a completed revision';
  end if;
  if clock_timestamp() < v_c.closes_at then raise exception 'marks unlock at the scheduled closing time'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'marks must be greater than zero'; end if;
  if p_amount > v_c.marks_reward then raise exception 'marks exceed the configured maximum'; end if;

  select r.is_winner into v_winner
    from public.competition_results r
   where r.competition_id = p_competition_id
     and r.revision = v_c.active_revision
     and r.student_id = p_student_id;
  if v_winner is null then raise exception 'student is not in the active result snapshot'; end if;

  insert into public.competition_awards
    (competition_id, results_revision, student_id, kind, amount, is_winner,
     awarded_by, marks_approved_by, marks_approved_at)
  values (p_competition_id, v_c.active_revision, p_student_id, 'marks', p_amount, v_winner,
          v_uid, v_uid, now())
  on conflict (competition_id, student_id, kind) where voided_at is null do nothing;
  if not found then raise exception 'marks already approved; void the award first'; end if;
end $$;

create or replace function public.void_competition_award(
  p_award_id uuid, p_reason text
) returns void
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_a public.competition_awards;
  v_c public.competitions;
  v_owner uuid;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;

  select c.* into v_c
    from public.competitions c
    join public.competition_awards a on a.competition_id = c.id
   where a.id = p_award_id
   for update of c;
  if not found then raise exception 'award not found'; end if;

  select a.* into v_a from public.competition_awards a where a.id = p_award_id for update;
  if v_a.voided_at is not null then raise exception 'award is already voided'; end if;

  select rr.teacher_id into v_owner from public.classrooms rr where rr.id = v_c.classroom_id;
  if v_owner is distinct from v_uid then raise exception 'not authorized for this classroom'; end if;
  if p_reason is null or char_length(trim(p_reason)) < 5 then
    raise exception 'a reason is required to void an award';
  end if;

  update public.competition_awards
     set voided_at = now(), voided_by = v_uid, void_reason = trim(p_reason)
   where id = p_award_id;
end $$;

create or replace function public.class_top10(p_classroom_id uuid)
returns table (rank bigint, display_name text, class_xp bigint)
language sql stable security definer set search_path = public, pg_temp
as $$
  with me as (select auth.uid() as uid),
  allowed as (
    select 1 from public.classroom_memberships m, me
     where m.classroom_id = p_classroom_id and m.student_id = me.uid
    union all
    select 1 from public.classrooms c, me
     where c.id = p_classroom_id and c.teacher_id = me.uid
  ),
  eligible as (
    select t.student_id, t.amount
      from public.xp_transactions t
      join public.assessments a on a.id = t.source_id and t.source_type = 'assessment'
      join public.lesson_assignments la
        on la.lesson_id = a.lesson_id and la.classroom_id = p_classroom_id
      join public.classroom_memberships m
        on m.classroom_id = p_classroom_id and m.student_id = t.student_id
     where t.created_at >= m.joined_at
       and t.created_at >= la.assigned_at
       and (select count(*) from public.lesson_assignments la2
             where la2.lesson_id = a.lesson_id) = 1
  ),
  per_student as (select student_id, sum(amount)::bigint xp from eligible group by student_id),
  members as (select student_id from public.classroom_memberships where classroom_id = p_classroom_id)
  select row_number() over (order by coalesce(ps.xp,0) desc, p.display_name asc, p.id asc)::bigint,
         p.display_name,
         coalesce(ps.xp,0)::bigint
    from members mm
    join public.profiles p on p.id = mm.student_id
    left join per_student ps on ps.student_id = mm.student_id
   where exists (select 1 from allowed)
   order by 3 desc, 2 asc, mm.student_id asc
   limit 10;
$$;

-- ---------------------------------------------------------------------------
-- 8. RLS
-- ---------------------------------------------------------------------------

alter table public.competitions                  enable row level security;
alter table public.competition_result_revisions  enable row level security;
alter table public.competition_results           enable row level security;
alter table public.competition_results_history   enable row level security;
alter table public.competition_awards            enable row level security;

-- ---------------------------------------------------------------------------
-- 9. Policies
-- ---------------------------------------------------------------------------

create policy "students read live competitions in own classes" on public.competitions
for select to authenticated using (
  status in ('published','closed') and exists (
    select 1 from public.classroom_memberships m
     where m.classroom_id = competitions.classroom_id and m.student_id = auth.uid()));

create policy "teachers read own class competitions" on public.competitions
for select to authenticated using (
  exists (select 1 from public.classrooms c
           where c.id = competitions.classroom_id and c.teacher_id = auth.uid()));

create policy "teachers read own revision records" on public.competition_result_revisions
for select to authenticated using (
  exists (select 1 from public.competitions c
          join public.classrooms r on r.id = c.classroom_id
          where c.id = competition_result_revisions.competition_id and r.teacher_id = auth.uid()));

create policy "students read own active result row" on public.competition_results
for select to authenticated using (
  student_id = auth.uid() and exists (
    select 1 from public.competitions c
    join public.classroom_memberships m on m.classroom_id = c.classroom_id and m.student_id = auth.uid()
    where c.id = competition_results.competition_id
      and competition_results.revision = c.active_revision));

create policy "teachers read class result snapshot" on public.competition_results
for select to authenticated using (
  exists (select 1 from public.competitions c
          join public.classrooms r on r.id = c.classroom_id
          where c.id = competition_results.competition_id and r.teacher_id = auth.uid()));

create policy "teachers read result history of own class" on public.competition_results_history
for select to authenticated using (
  exists (select 1 from public.competitions c
          join public.classrooms r on r.id = c.classroom_id
          where c.id = competition_results_history.competition_id and r.teacher_id = auth.uid()));

create policy "students read own awards" on public.competition_awards
for select to authenticated using (student_id = auth.uid());

create policy "teachers read awards of own competitions" on public.competition_awards
for select to authenticated using (
  exists (select 1 from public.competitions c
          join public.classrooms r on r.id = c.classroom_id
          where c.id = competition_awards.competition_id and r.teacher_id = auth.uid()));

-- ---------------------------------------------------------------------------
-- 10. Grants / revokes
-- ---------------------------------------------------------------------------

revoke all on table public.competitions                 from public, anon, authenticated;
revoke all on table public.competition_result_revisions from public, anon, authenticated;
revoke all on table public.competition_results          from public, anon, authenticated;
revoke all on table public.competition_results_history  from public, anon, authenticated;
revoke all on table public.competition_awards           from public, anon, authenticated;

grant select on table public.competitions                 to authenticated;
grant select on table public.competition_result_revisions to authenticated;
grant select on table public.competition_results          to authenticated;
grant select on table public.competition_results_history  to authenticated;
grant select on table public.competition_awards           to authenticated;

-- internal functions: no grants
revoke all on function public.materialize_competition_source(uuid, timestamptz) from public, anon, authenticated;
revoke all on function public.build_from_materialized(uuid, integer, uuid)      from public, anon, authenticated;
revoke all on function public.ratio_gt(integer, integer, integer, integer)     from public, anon, authenticated;
revoke all on function public.ratio_eq(integer, integer, integer, integer)     from public, anon, authenticated;

-- trigger functions: no grants
revoke all on function public.competitions_guard()                        from public, anon, authenticated;
revoke all on function public.competitions_closure_deferred_check()       from public, anon, authenticated;
revoke all on function public.competition_result_revisions_cutoff_guard() from public, anon, authenticated;
revoke all on function public.competition_result_revisions_guard()        from public, anon, authenticated;
revoke all on function public.competition_result_revisions_no_delete()    from public, anon, authenticated;
revoke all on function public.competition_results_immutable()             from public, anon, authenticated;
revoke all on function public.competition_results_insert_guard()          from public, anon, authenticated;
revoke all on function public.competition_results_history_immutable()     from public, anon, authenticated;
revoke all on function public.competition_awards_insert_guard()           from public, anon, authenticated;
revoke all on function public.competition_awards_guard()                  from public, anon, authenticated;

-- callable functions
revoke all on function public.create_competition_draft(uuid, uuid, text, timestamptz, timestamptz, integer, integer, numeric, integer) from public, anon;
revoke all on function public.update_competition_draft(uuid, text, timestamptz, timestamptz, integer, integer, numeric, integer) from public, anon;
revoke all on function public.publish_competition(uuid)              from public, anon;
revoke all on function public.close_competition(uuid, text)          from public, anon;
revoke all on function public.rebuild_competition_results(uuid, text) from public, anon;
revoke all on function public.award_competition_xp(uuid)             from public, anon;
revoke all on function public.approve_competition_marks(uuid, uuid, numeric) from public, anon;
revoke all on function public.void_competition_award(uuid, text)     from public, anon;
revoke all on function public.class_top10(uuid)                      from public, anon;

grant execute on function public.create_competition_draft(uuid, uuid, text, timestamptz, timestamptz, integer, integer, numeric, integer) to authenticated;
grant execute on function public.update_competition_draft(uuid, text, timestamptz, timestamptz, integer, integer, numeric, integer) to authenticated;
grant execute on function public.publish_competition(uuid)               to authenticated;
grant execute on function public.close_competition(uuid, text)           to authenticated;
grant execute on function public.rebuild_competition_results(uuid, text) to authenticated;
grant execute on function public.award_competition_xp(uuid)              to authenticated;
grant execute on function public.approve_competition_marks(uuid, uuid, numeric) to authenticated;
grant execute on function public.void_competition_award(uuid, text)      to authenticated;
grant execute on function public.class_top10(uuid)                       to authenticated;

-- NABTA-CANDIDATE-END: 202611010016_competitions_leaderboard.sql
-- NABTA-CANDIDATE-SOURCE: 202611010017_class_students.sql
-- NABTA-CANDIDATE-BEGIN: 202611010017_class_students.sql BYTES: 2693
-- =============================================================================
-- Migration 017 — Secure classroom student directory (teacher-only)
--
-- Purpose
--   Teachers can read `competition_results` / `competition_awards` for their own
--   classrooms (migration 016 RLS), but `profiles` RLS is own-row-only, so a
--   teacher cannot resolve a student_id to a display name. This single RPC closes
--   that gap without granting any direct access to `profiles`.
--
-- Security boundary
--   * SECURITY DEFINER, fixed search_path (same convention as migration 016).
--   * Caller identity comes from auth.uid() only. No caller-supplied teacher id
--     is accepted as proof of ownership.
--   * The classroom ownership check (classrooms.teacher_id = auth.uid()) is
--     enforced before any row is produced; unauthorized callers get a safe error.
--   * Results are constrained to members of the requested classroom and to
--     profiles with role = 'student' (teachers/other roles excluded).
--   * Only (student_id, display_name) are exposed. No email, XP, avatar, role,
--     or any other profile column.
--   * No existing policy, grant, function, table or row is modified. Additive.
-- =============================================================================

create or replace function public.class_students(p_classroom_id uuid)
returns table (student_id uuid, display_name text)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_caller uuid := auth.uid();
begin
  if v_caller is null then
    raise exception 'not authenticated';
  end if;

  -- Ownership gate: only the teacher who owns this classroom may list its students.
  if not exists (
    select 1
      from public.classrooms c
     where c.id = p_classroom_id
       and c.teacher_id = v_caller
  ) then
    raise exception 'not authorized for this classroom';
  end if;

  return query
    select m.student_id, p.display_name
      from public.classroom_memberships m
      join public.profiles p on p.id = m.student_id
     where m.classroom_id = p_classroom_id
       and p.role = 'student'
     order by p.display_name asc, m.student_id asc;
end;
$$;

-- Privileges: no anonymous or PUBLIC execution; authenticated only.
revoke all on function public.class_students(uuid) from public;
revoke all on function public.class_students(uuid) from anon;
grant execute on function public.class_students(uuid) to authenticated;

comment on function public.class_students(uuid) is
  'Teacher-only directory: returns (student_id, display_name) for student members of a classroom the caller owns. SECURITY DEFINER; no access to other profile fields, no policy changes.';

-- NABTA-CANDIDATE-END: 202611010017_class_students.sql
-- NABTA-CANDIDATE-SOURCE: 202611010018_competition_winner_repair.sql
-- NABTA-CANDIDATE-BEGIN: 202611010018_competition_winner_repair.sql BYTES: 13553
-- =============================================================================
-- NABTA — migration 018: competition winner predicate repair
-- =============================================================================
--
-- Purpose
--   1. Fix the is_winner predicate in public.build_from_materialized().
--      Migration 016 tested *exact ratio equality* with the boundary row, which
--      omitted the ratio_gt half of an "at or above the cut line" test. With
--      winner_count >= participant_count (or winner_count >= 2 with distinct
--      ratios) the result was that only the boundary-ranked student was flagged.
--      The corrected predicate is: ratio >= boundary ratio
--      (public.ratio_gt(...) OR public.ratio_eq(...)).
--   2. Provide a controlled repair path for already-built revisions. A normal
--      rebuild cannot correct them: the fingerprint is unchanged, so
--      rebuild_competition_results() returns 'unchanged' and creates no revision
--      (and active awards block it beforehand). repair_competition_results()
--      creates a new audited revision using the corrected predicate.
--
-- Scope / safety
--   * Does NOT modify migrations 001-017. Additive CREATE OR REPLACE + grants only.
--   * No table, column, index, policy, trigger, function signature or data change.
--   * Safe to apply once; every statement is idempotent
--     (CREATE OR REPLACE / REVOKE / GRANT).
--   * Applying this migration does not repair anything by itself: the owning
--     teacher must call repair_competition_results() with a reason, after voiding
--     active awards, and the repair only creates a NEW revision.
--
-- Security boundary
--   * public.build_from_materialized is an internal helper. EXECUTE is revoked
--     from public, anon and authenticated; only SECURITY DEFINER callers owned by
--     postgres (close/rebuild/repair) may use it.
--   * public.repair_competition_results is teacher-only. EXECUTE is granted to
--     authenticated, but the function re-checks auth.uid(), classroom ownership,
--     closed status, active-awards state and the repair reason itself. Students
--     and anon cannot execute it.
--   * The repair never bypasses the fingerprint check: if the source submissions
--     no longer hash to the active revision's frozen fingerprint it refuses and
--     points at the existing rebuild path.
--   * Existing rows are preserved: the previous revision is copied to
--     public.competition_results_history and marked superseded; nothing in
--     public.competition_results is UPDATEd or DELETEd, so the 016 immutability
--     triggers remain fully in force. No award/settlement function is called and
--     profiles.xp / xp_transactions are never written.
--
-- =============================================================================

-- ---------------------------------------------------------------------------
-- (A) Corrected build helper.
--
-- Verbatim copy of 202611010016_competitions_leaderboard.sql L208-L272 with a
-- single change: the is_winner predicate now accepts ratios AT OR ABOVE the
-- boundary ratio instead of only ratios exactly equal to it. Signature,
-- volatility (default), SECURITY DEFINER, search_path, the revision guards, the
-- best/ranked/boundary CTEs, the INSERT ... SELECT and the counts UPDATE are
-- untouched.
-- ---------------------------------------------------------------------------

create or replace function public.build_from_materialized(
  p_competition_id uuid, p_revision integer, p_by uuid
) returns void
language plpgsql security definer set search_path = public, pg_temp
as $$
declare v_c public.competitions; v_complete boolean;
begin
  select c.* into v_c from public.competitions c where c.id = p_competition_id;
  if not found then raise exception 'competition not found'; end if;

  select r.is_complete into v_complete
    from public.competition_result_revisions r
   where r.competition_id = p_competition_id and r.revision = p_revision
   for update;
  if v_complete is null then raise exception 'revision not found'; end if;
  if v_complete then raise exception 'revision already complete'; end if;

  if to_regclass('pg_temp.nabta_comp_src') is null then
    raise exception 'source not materialized';
  end if;

  with best as (
    select e.* from nabta_comp_src e
     where not exists (
       select 1 from nabta_comp_src x
        where x.student_id = e.student_id
          and (
            public.ratio_gt(x.score, x.total, e.score, e.total)
            or (public.ratio_eq(x.score, x.total, e.score, e.total) and x.submitted_at < e.submitted_at)
            or (public.ratio_eq(x.score, x.total, e.score, e.total)
                and x.submitted_at = e.submitted_at and x.attempt_no < e.attempt_no)
          )
     )
  ),
  ranked as (
    select b.*,
           1 + (select count(*) from best o
                 where public.ratio_gt(o.score, o.total, b.score, b.total)
                    or (public.ratio_eq(o.score, o.total, b.score, b.total) and o.submitted_at < b.submitted_at)
                    or (public.ratio_eq(o.score, o.total, b.score, b.total)
                        and o.submitted_at = b.submitted_at and o.student_id < b.student_id)) as ord
      from best b
  ),
  boundary as (
    select r.score as b_score, r.total as b_total
      from ranked r
     where r.ord = least(v_c.winner_count, (select count(*) from ranked))
  )
  insert into public.competition_results
    (competition_id, revision, student_id, best_score, best_total, best_at, ord,
     is_winner, snapshot_at, snapshot_by)
  select v_c.id, p_revision, r.student_id, r.score, r.total, r.submitted_at, r.ord,
         exists (select 1 from boundary bd
                  where public.ratio_gt(r.score, r.total, bd.b_score, bd.b_total)
                     or public.ratio_eq(r.score, r.total, bd.b_score, bd.b_total)),
         now(), p_by
    from ranked r;

  update public.competition_result_revisions
     set participant_count = (select count(*) from public.competition_results
                               where competition_id = p_competition_id and revision = p_revision),
         winner_count_actual = (select count(*) from public.competition_results
                                 where competition_id = p_competition_id and revision = p_revision
                                   and is_winner)
   where competition_id = p_competition_id and revision = p_revision;
end $$;

-- ---------------------------------------------------------------------------
-- (B) Controlled repair of an already-built revision.
--
-- Creates a NEW revision with corrected winner flags. It never rewrites the
-- existing snapshot: the previous revision is archived to
-- competition_results_history, superseded, and left readable/immutable.
--
-- Guard order matters and is deliberate:
--   1 identity, 2 ownership, 3 state, 4 reason, 5 active awards,
--   6 revision lock, 7 fingerprint equality, 8 dry-run comparison,
--   9 new revision.
-- The active-awards guard runs before materialisation (V10 ordering) and the
-- fingerprint equality check cannot be skipped: this function is NOT a forced
-- rebuild, it only re-derives the winner flags from an unchanged source.
-- ---------------------------------------------------------------------------

create or replace function public.repair_competition_results(
  p_competition_id uuid, p_reason text
) returns text
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_c public.competitions;
  v_owner uuid;
  v_cutoff timestamptz;
  v_active_fp text;
  v_new_fp text;
  v_prev integer;
  v_new integer;
  v_count integer;
  v_b_score integer;
  v_b_total integer;
  v_stored uuid[];
  v_corrected uuid[];
begin
  -- 1. identity: a session is required; SECURITY DEFINER must not run anonymously.
  if v_uid is null then raise exception 'not authenticated'; end if;

  -- 2. ownership: only the teacher who owns the classroom may repair its data.
  select cl.teacher_id into v_owner
    from public.classrooms cl
    join public.competitions c on c.classroom_id = cl.id
   where c.id = p_competition_id
   for share of cl;
  if v_owner is distinct from v_uid then raise exception 'not authorized for this classroom'; end if;

  -- 3. state: results only exist for a closed competition with a completed revision.
  select c.* into v_c from public.competitions c where c.id = p_competition_id for update;
  if not found then raise exception 'competition not found'; end if;
  if v_c.status <> 'closed' then raise exception 'only a closed competition can be repaired'; end if;
  if v_c.active_revision < 1 then raise exception 'no completed revision exists'; end if;

  -- 4. audit reason: every new revision must carry a meaningful reason.
  if p_reason is null or char_length(trim(p_reason)) < 10 then
    raise exception 'a repair reason of at least 10 characters is required';
  end if;

  -- 5. awards must be voided first: a new revision must never silently orphan
  --    awards that point at the previous revision (same rule as rebuild).
  if exists (select 1 from public.competition_awards
              where competition_id = p_competition_id and voided_at is null) then
    raise exception 'void all active awards before repairing results';
  end if;

  -- 6. lock the active revision and read its frozen cutoff + fingerprint.
  select r.closed_at_cutoff, r.source_fingerprint into v_cutoff, v_active_fp
    from public.competition_result_revisions r
   where r.competition_id = p_competition_id
     and r.revision = v_c.active_revision
     and r.is_complete
   for update;
  if v_cutoff is null then raise exception 'active revision is not complete'; end if;

  -- 7. fingerprint equality: this path only re-derives winner flags from the
  --    SAME source set. If submissions changed, the caller must use the normal
  --    rebuild path instead; this repair must never bypass fingerprint checks.
  v_new_fp := public.materialize_competition_source(p_competition_id, v_cutoff);
  if v_new_fp <> v_active_fp then
    raise exception 'source data changed; use rebuild instead';
  end if;

  -- 8. dry run: compute the corrected winner set in memory (no writes yet).
  --    boundary ratio = ratio of the row ranked least(winner_count, participants);
  --    corrected winners = rows at or above that boundary ratio.
  select count(*) into v_count
    from public.competition_results
   where competition_id = p_competition_id and revision = v_c.active_revision;

  select r.best_score, r.best_total into v_b_score, v_b_total
    from public.competition_results r
   where r.competition_id = p_competition_id
     and r.revision = v_c.active_revision
     and r.ord = least(v_c.winner_count, v_count);

  select coalesce(array_agg(r.student_id order by r.student_id), '{}'::uuid[]) into v_corrected
    from public.competition_results r
   where r.competition_id = p_competition_id
     and r.revision = v_c.active_revision
     and v_b_score is not null
     and (public.ratio_gt(r.best_score, r.best_total, v_b_score, v_b_total)
          or public.ratio_eq(r.best_score, r.best_total, v_b_score, v_b_total));

  select coalesce(array_agg(r.student_id order by r.student_id), '{}'::uuid[]) into v_stored
    from public.competition_results r
   where r.competition_id = p_competition_id
     and r.revision = v_c.active_revision
     and r.is_winner;

  if v_corrected = v_stored then
    return 'unchanged';
  end if;

  -- 9. create the new audited revision. The previous snapshot is archived, never
  --    mutated; competition_results is only INSERTed into (by the build helper).
  v_prev := v_c.active_revision;
  v_new  := v_prev + 1;

  insert into public.competition_results_history
    (competition_id, revision, student_id, best_score, best_total, best_at, ord,
     is_winner, archived_by, reason)
  select competition_id, revision, student_id, best_score, best_total, best_at, ord,
         is_winner, v_uid, p_reason
    from public.competition_results
   where competition_id = p_competition_id and revision = v_prev;

  insert into public.competition_result_revisions
    (competition_id, revision, closed_at_cutoff, source_fingerprint, built_by, built_at,
     is_complete, reason)
  values (p_competition_id, v_new, v_cutoff, v_new_fp, v_uid, now(), false, p_reason);

  perform public.build_from_materialized(p_competition_id, v_new, v_uid);

  update public.competition_result_revisions
     set is_complete = true, completed_at = now()
   where competition_id = p_competition_id and revision = v_new;

  update public.competition_result_revisions
     set superseded_by_revision = v_new
   where competition_id = p_competition_id and revision = v_prev;

  update public.competitions set active_revision = v_new where id = p_competition_id;

  return 'repaired';
end $$;

-- ---------------------------------------------------------------------------
-- (C) Privileges.
--
-- build_from_materialized: internal helper, no client EXECUTE at all.
-- repair_competition_results: execute for authenticated only; ownership, closed
-- state, voided-awards and reason are enforced inside the function body.
-- ---------------------------------------------------------------------------

revoke all on function public.build_from_materialized(uuid, integer, uuid) from public, anon, authenticated;

revoke all on function public.repair_competition_results(uuid, text) from public, anon;
grant execute on function public.repair_competition_results(uuid, text) to authenticated;

-- NABTA-CANDIDATE-END: 202611010018_competition_winner_repair.sql
-- NABTA-CANDIDATE-SOURCE: 202611010019_lesson_contexts.sql
-- NABTA-CANDIDATE-BEGIN: 202611010019_lesson_contexts.sql BYTES: 17786
-- =============================================================================
-- NABTA — migration 019: private lesson contexts (AI Layer A)
-- =============================================================================
--
-- Purpose
--   Store the private, structured AI lesson context for a lesson (overview, key
--   concepts, definitions, skills, expected level, misconceptions, assessable
--   concepts, objective links, uncertainties) with strict provenance, version
--   sequencing, human approval and supersede history.
--
-- Design (Phase 1 D1/D2 from docs/ai-learning/AI_SYSTEM_ARCHITECTURE_AUDIT.md §10)
--   * `public.lesson_contexts` — one row per (lesson, version). Versions are
--     immutable after insert; the only client mutation is a single-statement
--     approval, and supersede is performed by the database inside that statement.
--   * Exactly one `approved` row per lesson, enforced by a partial unique index.
--     Approval is a SINGLE client update of `status = 'approved'`: the BEFORE
--     UPDATE trigger atomically supersedes the currently approved row of the same
--     lesson inside the same trigger transaction (preserving its approved_by /
--     approved_at audit trail) BEFORE the new row is written, so the partial
--     unique index is never violated and a lesson is never left without an
--     approved context. Manual client supersede transitions are rejected.
--   * History is append-only: DELETE is always rejected by a trigger and the
--     DELETE privilege is never granted.
--   * `agent_runs` is extended additively with `prompt_version` / `schema_version`
--     (nullable, no backfill) and its kind CHECK additionally accepts
--     'lesson_context_generation'.
--
-- Security boundary
--   * Teacher-only. RLS policies exist for SELECT/INSERT/UPDATE on lessons the
--     caller owns; there is deliberately NO student policy and NO anon policy.
--   * Table privileges: `authenticated` gets SELECT/INSERT/UPDATE only (no
--     DELETE); `anon` and PUBLIC get nothing.
--   * Guard triggers are SECURITY DEFINER with a pinned search_path because they
--     must validate cross-row state (lesson ownership, version sequence, atomic
--     approval supersede) regardless of the caller's RLS
--     visibility; row-level security remains the authority for who may write.
--   * Trigger functions are not client-executable (revoked from PUBLIC/anon/
--     authenticated).
--   * No student-facing object is created or modified in this migration.
--
-- This migration is additive: it does not modify migrations 001–018 or any
-- competition object, and it performs no data migration.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Table
-- ---------------------------------------------------------------------------
create table public.lesson_contexts (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null references public.lessons (id) on delete cascade,
  teacher_id uuid not null references public.profiles (id) on delete cascade,
  version integer not null,
  generation_status text not null default 'succeeded',
  status text not null default 'draft',
  prompt_version text not null,
  schema_version text not null,
  provider text not null,
  model text not null default '',
  source_hash text not null,
  context jsonb not null,
  agent_run_id uuid references public.agent_runs (id) on delete set null,
  previous_context_id uuid references public.lesson_contexts (id) on delete set null,
  approved_by uuid references public.profiles (id) on delete set null,
  approved_at timestamptz,
  superseded_at timestamptz,
  created_at timestamptz not null default now(),
  constraint lesson_contexts_version_check check (version >= 1),
  constraint lesson_contexts_generation_status_check
    check (generation_status in ('succeeded', 'failed')),
  constraint lesson_contexts_status_check
    check (status in ('draft', 'approved', 'superseded')),
  constraint lesson_contexts_context_object_check
    check (jsonb_typeof(context) = 'object'),
  constraint lesson_contexts_lesson_id_version_key unique (lesson_id, version),
  constraint lesson_contexts_lifecycle_check check (
    (approved_by is null or approved_at is not null)
    and (status <> 'approved' or (approved_by is not null and approved_at is not null))
    and (status <> 'superseded' or superseded_at is not null)
    and (status <> 'draft' or (approved_by is null and approved_at is null and superseded_at is null))
    and (superseded_at is null or status = 'superseded')
  )
);

-- Exactly one approved context per lesson.
create unique index lesson_contexts_one_approved_idx
  on public.lesson_contexts (lesson_id)
  where status = 'approved';

create index lesson_contexts_lesson_version_idx
  on public.lesson_contexts (lesson_id, version desc);
create index lesson_contexts_teacher_idx
  on public.lesson_contexts (teacher_id);
create index lesson_contexts_status_idx
  on public.lesson_contexts (status);
create index lesson_contexts_approved_by_idx
  on public.lesson_contexts (approved_by);

-- ---------------------------------------------------------------------------
-- 2. agent_runs additive extension (D2)
--
-- Nullable columns only; no backfill. The kind CHECK is replaced in place so the
-- new generation kind is allowed while every pre-existing kind stays valid.
-- ---------------------------------------------------------------------------
alter table public.agent_runs
  add column if not exists prompt_version text,
  add column if not exists schema_version text;

alter table public.agent_runs drop constraint if exists agent_runs_kind_check;
alter table public.agent_runs add constraint agent_runs_kind_check
  check (kind in (
    'lesson_analysis',
    'challenge_generation',
    'learning_analysis',
    'intervention_generation',
    'lesson_context_generation'
  ));

-- ---------------------------------------------------------------------------
-- 3. Guard functions
--
-- SECURITY DEFINER + pinned search_path: the guards must see lesson ownership
-- and all versions of a lesson even when the caller's RLS would hide them.
-- ---------------------------------------------------------------------------

-- Insert guard: version sequencing, draft-only start, lesson ownership,
-- system-managed approval/supersede fields, previous-link integrity and
-- provenance ownership (agent run must belong to the same teacher).
create or replace function public.lesson_contexts_insert_guard()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_lesson_teacher uuid;
  v_max_version integer;
  v_previous public.lesson_contexts;
  v_run_teacher uuid;
begin
  select l.teacher_id into v_lesson_teacher
    from public.lessons l
   where l.id = new.lesson_id;
  if not found then
    raise exception 'lesson not found';
  end if;
  if v_lesson_teacher is distinct from new.teacher_id then
    raise exception 'teacher_id must match the lesson owner';
  end if;

  if new.status <> 'draft' then
    raise exception 'a new lesson context must start as draft';
  end if;
  if new.approved_by is not null
     or new.approved_at is not null
     or new.superseded_at is not null then
    raise exception 'approval and supersede fields are system-managed';
  end if;

  select coalesce(max(lc.version), 0) into v_max_version
    from public.lesson_contexts lc
   where lc.lesson_id = new.lesson_id;
  if new.version <> v_max_version + 1 then
    raise exception 'version must be the next sequence value (%)', v_max_version + 1;
  end if;

  if new.previous_context_id is not null then
    select * into v_previous
      from public.lesson_contexts lc
     where lc.id = new.previous_context_id;
    if not found then
      raise exception 'previous context not found';
    end if;
    if v_previous.lesson_id is distinct from new.lesson_id then
      raise exception 'previous context belongs to a different lesson';
    end if;
    if v_previous.version >= new.version then
      raise exception 'previous context must have a lower version';
    end if;
  end if;

  if new.agent_run_id is not null then
    select ar.teacher_id into v_run_teacher
      from public.agent_runs ar
     where ar.id = new.agent_run_id;
    if not found then
      raise exception 'agent run not found';
    end if;
    if v_run_teacher is distinct from new.teacher_id then
      raise exception 'agent run belongs to a different teacher';
    end if;
  end if;

  return new;
end $$;

-- Update guard: immutable provenance/payload, system-managed approval fields, and
-- atomic single-statement approval. A single client update of status='approved'
-- retires the currently approved row of the same lesson inside this trigger
-- transaction (so the partial unique index is never violated) before writing the
-- new approved row. Client-driven supersede transitions are rejected; only the
-- internal automatic path may supersede.
create or replace function public.lesson_contexts_update_guard()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_actor uuid;
begin
  -- 1. Identity, provenance and payload are immutable once written.
  if new.lesson_id is distinct from old.lesson_id then raise exception 'lesson_id is immutable'; end if;
  if new.teacher_id is distinct from old.teacher_id then raise exception 'teacher_id is immutable'; end if;
  if new.version is distinct from old.version then raise exception 'version is immutable'; end if;
  if new.generation_status is distinct from old.generation_status then raise exception 'generation_status is immutable'; end if;
  if new.prompt_version is distinct from old.prompt_version then raise exception 'prompt_version is immutable'; end if;
  if new.schema_version is distinct from old.schema_version then raise exception 'schema_version is immutable'; end if;
  if new.provider is distinct from old.provider then raise exception 'provider is immutable'; end if;
  if new.model is distinct from old.model then raise exception 'model is immutable'; end if;
  if new.source_hash is distinct from old.source_hash then raise exception 'source_hash is immutable'; end if;
  if new.context is distinct from old.context then raise exception 'context is immutable'; end if;
  if new.agent_run_id is distinct from old.agent_run_id then raise exception 'agent_run_id is immutable'; end if;
  if new.previous_context_id is distinct from old.previous_context_id then raise exception 'previous_context_id is immutable'; end if;
  if new.created_at is distinct from old.created_at then raise exception 'created_at is immutable'; end if;

  -- 2. A superseded row is terminal.
  if old.status = 'superseded' then
    raise exception 'a superseded lesson context is immutable';
  end if;

  -- 3. Automatic supersede of the previously approved row. Only the internal
  --    update performed by the draft -> approved branch below carries the
  --    transaction-local authorisation flag; clients cannot supersede directly.
  if old.status = 'approved' and new.status = 'superseded' then
    if coalesce(current_setting('nabta.lesson_context_autosupersede', true), '0') <> '1' then
      raise exception 'lesson contexts are superseded automatically on approval; manual supersede is not permitted';
    end if;
    if new.approved_by is distinct from old.approved_by
       or new.approved_at is distinct from old.approved_at then
      raise exception 'approved_by and approved_at are immutable';
    end if;
    new.status := 'superseded';
    new.superseded_at := now();
    return new;
  end if;

  if old.status = 'draft' and new.status = 'superseded' then
    raise exception 'lesson contexts are superseded automatically on approval; manual supersede is not permitted';
  end if;

  -- 4. draft -> approved: atomic single-statement approval.
  if old.status = 'draft' and new.status = 'approved' then
    if old.generation_status <> 'succeeded' then
      raise exception 'a failed generation cannot be approved';
    end if;
    if old.approved_by is not null or old.approved_at is not null or old.superseded_at is not null then
      raise exception 'approval fields were already set';
    end if;
    if new.approved_by is distinct from old.approved_by
       or new.approved_at is distinct from old.approved_at
       or new.superseded_at is distinct from old.superseded_at then
      raise exception 'approved_by, approved_at and superseded_at are system-managed';
    end if;

    v_actor := coalesce(v_uid, old.teacher_id);
    if v_actor is null then
      raise exception 'not authenticated';
    end if;

    -- Retire the currently approved row of this lesson BEFORE the new approved
    -- row is written. The old row keeps its approved_by / approved_at audit trail.
    perform set_config('nabta.lesson_context_autosupersede', '1', true);
    update public.lesson_contexts
       set status = 'superseded', superseded_at = now()
     where lesson_id = old.lesson_id
       and status = 'approved'
       and id <> old.id;
    perform set_config('nabta.lesson_context_autosupersede', '0', true);

    new.status := 'approved';
    new.approved_by := v_actor;
    new.approved_at := now();
    new.superseded_at := null;
    return new;
  end if;

  raise exception 'invalid status transition % -> %', old.status, new.status;
end $$;

-- Delete guard: history is append-only.
create or replace function public.lesson_contexts_no_delete()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  raise exception 'lesson context history cannot be deleted';
end $$;

-- ---------------------------------------------------------------------------
-- 4. Triggers
-- ---------------------------------------------------------------------------
create trigger lesson_contexts_insert_guard_trg
  before insert on public.lesson_contexts
  for each row execute function public.lesson_contexts_insert_guard();

create trigger lesson_contexts_update_guard_trg
  before update on public.lesson_contexts
  for each row execute function public.lesson_contexts_update_guard();

create trigger lesson_contexts_no_delete_trg
  before delete on public.lesson_contexts
  for each row execute function public.lesson_contexts_no_delete();

-- ---------------------------------------------------------------------------
-- 5. Row level security — teacher-only, no student policy, no anon policy
-- ---------------------------------------------------------------------------
alter table public.lesson_contexts enable row level security;

create policy "Teachers read their own lesson contexts"
  on public.lesson_contexts for select to authenticated
  using (
    teacher_id = (select auth.uid())
    and exists (
      select 1 from public.lessons l
       where l.id = lesson_id and l.teacher_id = (select auth.uid())
    )
  );

create policy "Teachers create lesson contexts for their own lessons"
  on public.lesson_contexts for insert to authenticated
  with check (
    teacher_id = (select auth.uid())
    and exists (
      select 1 from public.lessons l
       where l.id = lesson_id and l.teacher_id = (select auth.uid())
    )
  );

create policy "Teachers update their own lesson contexts"
  on public.lesson_contexts for update to authenticated
  using (
    teacher_id = (select auth.uid())
    and exists (
      select 1 from public.lessons l
       where l.id = lesson_id and l.teacher_id = (select auth.uid())
    )
  )
  with check (
    teacher_id = (select auth.uid())
    and exists (
      select 1 from public.lessons l
       where l.id = lesson_id and l.teacher_id = (select auth.uid())
    )
  );

-- ---------------------------------------------------------------------------
-- 6. Privileges — read/write for teachers only; no DELETE for anyone but owner
-- ---------------------------------------------------------------------------
revoke all on table public.lesson_contexts from public, anon, authenticated;
grant select, insert, update on table public.lesson_contexts to authenticated;

-- Trigger functions are internal only.
revoke all on function public.lesson_contexts_insert_guard() from public, anon, authenticated;
revoke all on function public.lesson_contexts_update_guard() from public, anon, authenticated;
revoke all on function public.lesson_contexts_no_delete() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 7. Documentation
-- ---------------------------------------------------------------------------
comment on table public.lesson_contexts is
  'Private, versioned AI lesson context (Layer A). Teacher-only RLS; no student/anon policy; history append-only.';
comment on column public.lesson_contexts.context is
  'Structured LessonContextV1 payload (jsonb object). Never exposed to students.';
comment on column public.lesson_contexts.source_hash is
  'Hash of the lesson source text the context was generated from; used to detect stale contexts.';
comment on column public.lesson_contexts.previous_context_id is
  'Optional link to the previous version of the same lesson.';
comment on function public.lesson_contexts_insert_guard() is
  'Enforces version sequencing (next version only), draft-only inserts and lesson/teacher/agent-run ownership.';
comment on function public.lesson_contexts_update_guard() is
  'Enforces immutable provenance/payload, atomic single-statement approval with automatic supersede of the previously approved row, and system-managed approval metadata.';
comment on function public.lesson_contexts_no_delete() is
  'Append-only history: rejects DELETE on lesson contexts.';

-- NABTA-CANDIDATE-END: 202611010019_lesson_contexts.sql
-- NABTA-CANDIDATE-SOURCE: 202611010020_lesson_context_provenance.sql
-- NABTA-CANDIDATE-BEGIN: 202611010020_lesson_context_provenance.sql BYTES: 19171
-- =============================================================================
-- NABTA — migration 020: signed provenance for lesson-context generation (B1)
-- =============================================================================
--
-- Purpose
--   Close the proven provenance-forgery/audit-deletion gap by removing the
--   client write paths for AI provenance and by making the ONLY way to create a
--   `lesson_contexts` row a narrow, HMAC-signed SECURITY DEFINER RPC that:
--     * independently derives identity/ownership from auth.uid() + lessons,
--     * verifies an HMAC-SHA256 signature (key from Supabase Vault) over a frozen
--       canonical serialisation of every provenance field,
--     * enforces a short validity window and one-use request ids (replay),
--     * inserts the audit row and (on success) the draft context atomically.
--
-- Frozen canonical payload (server signer and SQL verifier MUST match exactly)
--   fields, in order:
--     [ "lcs1", request_id, issued_at_epoch, expires_at_epoch, teacher_id,
--       lesson_id, agent_run_id, provider, model, prompt_version,
--       schema_version, source_hash, expected_version,
--       coalesce(previous_context_id,''), status,
--       coalesce(error_message,''), coalesce(context_text,'') ]
--   canonical = "lcs1|" + hex(sha256(field0)) + "|" + hex(sha256(field1)) ...
--   signature = hex(HMAC-SHA256(key = Vault secret text, msg = canonical ASCII))
--
-- Security boundary
--   * The teacher keeps SELECT on lesson contexts and may still approve
--     (single-statement UPDATE); INSERT is revoked from authenticated and the old
--     INSERT policy is dropped, so the signed RPC is the only creation path.
--   * `agent_runs`: UPDATE and DELETE are revoked from authenticated (audit is
--     append-only); INSERT stays because the other four AI writers still record
--     their own run rows, but the INSERT policy now forbids the signed-RPC kind
--     `lesson_context_generation` for direct client inserts.
--   * The receipts table and the constant-work comparison helper have no client
--     privileges and no RLS policies (deny); the RPC is executable by
--     `authenticated` only and re-validates everything itself.
--   * The HMAC secret is NEVER stored in this migration. It lives only in Vault
--     (read by this postgres-owned SECURITY DEFINER function) and in the server
--     environment of the signer. See the ops command placeholder below.
--
-- This migration is additive; it does not modify migrations 001–019 or any other
-- object, and it performs no data migration. Apply together with the matching
-- server-side signer (migration alone = generation outage; signer alone = no
-- protection).
-- =============================================================================

-- ---------------------------------------------------------------------------
-- OPS STEP (NOT executed by this migration — approved separately)
--
--   The deployment must create the Vault secret whose text is identical to the
--   server-side `LESSON_CONTEXT_PROVENANCE_SECRET` (32+ random bytes, hex/base64):
--
--     select vault.create_secret(
--       '<secret text matching LESSON_CONTEXT_PROVENANCE_SECRET>',
--       'lesson_context_provenance_hmac_v1',
--       'HMAC key for signed lesson-context provenance',
--       null);
--
--   Rotation: create `lesson_context_provenance_hmac_v2` + update the verifier
--   to accept v2 (then remove v1) in a future migration; delete the old secret
--   only after the signer is redeployed. Losing the secret fails closed.
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- 1. One-use provenance receipts (replay protection + audit of signed requests)
-- ---------------------------------------------------------------------------
create table public.lesson_context_provenance_receipts (
  request_id uuid primary key,
  teacher_id uuid not null references public.profiles (id) on delete cascade,
  lesson_id uuid not null references public.lessons (id) on delete cascade,
  agent_run_id uuid not null references public.agent_runs (id) on delete cascade,
  context_id uuid references public.lesson_contexts (id) on delete set null,
  status text not null check (status in ('succeeded', 'failed')),
  issued_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index lesson_context_provenance_receipts_lesson_idx
  on public.lesson_context_provenance_receipts (lesson_id, created_at desc);

alter table public.lesson_context_provenance_receipts enable row level security;

-- No policies and no client grants: deny by default. Only the RPC (owner path)
-- writes/reads receipts.
revoke all on table public.lesson_context_provenance_receipts from public, anon, authenticated;

comment on table public.lesson_context_provenance_receipts is
  'One-use receipts for HMAC-signed lesson-context generation requests (replay protection; internal only).';

-- ---------------------------------------------------------------------------
-- 2. Constant-work comparison for 64-character hex signatures (owner-only)
-- ---------------------------------------------------------------------------
create or replace function public.lesson_context_provenance_ct_eq(
  p_left text, p_right text
) returns boolean
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  i integer;
  v_diff integer := 0;
begin
  if p_left is null or p_right is null then
    return false;
  end if;
  if length(p_left) <> 64 or length(p_right) <> 64 then
    return false;
  end if;
  for i in 1..64 loop
    v_diff := v_diff | (ascii(substr(p_left, i, 1)) # ascii(substr(p_right, i, 1)));
  end loop;
  return v_diff = 0;
end $$;

revoke all on function public.lesson_context_provenance_ct_eq(text, text)
  from public, anon, authenticated;

comment on function public.lesson_context_provenance_ct_eq(text, text) is
  'Constant-work comparison of two 64-char lowercase hex strings; owner-only.';

-- ---------------------------------------------------------------------------
-- 3. Signed RPC — the only lesson-context creation path
-- ---------------------------------------------------------------------------
create or replace function public.record_lesson_context_signed(
  p_request_id uuid,
  p_issued_at_epoch bigint,
  p_expires_at_epoch bigint,
  p_teacher_id uuid,
  p_lesson_id uuid,
  p_agent_run_id uuid,
  p_provider text,
  p_model text,
  p_prompt_version text,
  p_schema_version text,
  p_source_hash text,
  p_expected_version integer,
  p_previous_context_id uuid,
  p_status text,
  p_error_message text,
  p_context_text text,
  p_signature text
) returns uuid
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_lesson_teacher uuid;
  v_secret text;
  v_signature_expected text;
  v_canonical text;
  v_issued timestamptz;
  v_expires timestamptz;
  v_now timestamptz := clock_timestamp();
  v_max_version integer;
  v_previous uuid;
  v_context jsonb;
  v_run_id uuid;
  v_context_id uuid;
begin
  -- 1. Identity and ownership are derived server-side, never trusted from input.
  if v_uid is null then
    raise exception 'not authenticated';
  end if;
  if p_teacher_id is null or p_teacher_id is distinct from v_uid then
    raise exception 'teacher identity mismatch';
  end if;
  if not exists (
    select 1 from public.profiles p where p.id = v_uid and p.role = 'teacher'
  ) then
    raise exception 'teacher role required';
  end if;
  if p_lesson_id is null then
    raise exception 'lesson required';
  end if;
  select l.teacher_id into v_lesson_teacher
    from public.lessons l
   where l.id = p_lesson_id;
  if not found then
    raise exception 'lesson not found';
  end if;
  if v_lesson_teacher is distinct from v_uid then
    raise exception 'not authorized for this lesson';
  end if;

  -- 2. Signed-field presence/bounds (all errors are generic; no field values are
  --    echoed and the secret is never included).
  if p_request_id is null or p_agent_run_id is null then
    raise exception 'request_id and agent_run_id are required';
  end if;
  if p_expected_version is null or p_expected_version < 1 then
    raise exception 'expected_version must be >= 1';
  end if;
  if p_status is null or p_status not in ('succeeded', 'failed') then
    raise exception 'invalid status';
  end if;
  if p_provider is null or p_provider not in ('openai', 'mock', 'unconfigured') then
    raise exception 'unsupported provider';
  end if;
  if p_status = 'succeeded' and p_provider not in ('openai', 'mock') then
    raise exception 'unsupported provider for a successful generation';
  end if;
  if coalesce(trim(p_prompt_version), '') = '' or length(p_prompt_version) > 100 then
    raise exception 'prompt_version is invalid';
  end if;
  if coalesce(trim(p_schema_version), '') = '' or length(p_schema_version) > 100 then
    raise exception 'schema_version is invalid';
  end if;
  if length(coalesce(p_model, '')) > 200 or length(coalesce(p_source_hash, '')) > 200 then
    raise exception 'model or source_hash is too long';
  end if;
  if length(coalesce(p_context_text, '')) > 200000 then
    raise exception 'context_text is too large';
  end if;
  if p_status = 'succeeded' then
    if coalesce(trim(p_model), '') = '' then
      raise exception 'model is required for a successful generation';
    end if;
    if coalesce(trim(p_source_hash), '') = '' then
      raise exception 'source_hash is required for a successful generation';
    end if;
    if p_context_text is null or coalesce(trim(p_context_text), '') = '' then
      raise exception 'context_text is required for a successful generation';
    end if;
  else
    if p_context_text is not null and length(trim(p_context_text)) > 0 then
      raise exception 'a failed generation must not carry a context';
    end if;
  end if;

  -- 3. Validity window: issued_at not more than 120s in the future, expires_at in
  --    the future, and a positive window of at most 900s.
  if p_issued_at_epoch is null or p_expires_at_epoch is null then
    raise exception 'issued_at and expires_at are required';
  end if;
  v_issued := to_timestamp(p_issued_at_epoch);
  v_expires := to_timestamp(p_expires_at_epoch);
  if v_issued > v_now + interval '120 seconds' then
    raise exception 'issued_at is in the future';
  end if;
  if v_expires <= v_now then
    raise exception 'signature expired';
  end if;
  if extract(epoch from (v_expires - v_issued)) <= 0
     or extract(epoch from (v_expires - v_issued)) > 900 then
    raise exception 'signature validity window is invalid';
  end if;

  -- 4. Vault secret (fail closed if absent) and signature verification. Signature
  --    is checked before any replay lookup so an unsigned request learns nothing.
  select decrypted_secret into v_secret
    from vault.decrypted_secrets
   where name = 'lesson_context_provenance_hmac_v1'
   order by created_at desc
   limit 1;
  if v_secret is null or octet_length(v_secret) < 32 then
    raise exception 'signing key not configured';
  end if;

  -- Canonical serialisation: "lcs1|" + 17 SHA-256 hex fields joined by "|".
  v_canonical :=
    'lcs1|' ||
    encode(extensions.digest('lcs1', 'sha256'), 'hex') || '|' ||
    encode(extensions.digest(p_request_id::text, 'sha256'), 'hex') || '|' ||
    encode(extensions.digest(p_issued_at_epoch::text, 'sha256'), 'hex') || '|' ||
    encode(extensions.digest(p_expires_at_epoch::text, 'sha256'), 'hex') || '|' ||
    encode(extensions.digest(p_teacher_id::text, 'sha256'), 'hex') || '|' ||
    encode(extensions.digest(p_lesson_id::text, 'sha256'), 'hex') || '|' ||
    encode(extensions.digest(p_agent_run_id::text, 'sha256'), 'hex') || '|' ||
    encode(extensions.digest(p_provider, 'sha256'), 'hex') || '|' ||
    encode(extensions.digest(p_model, 'sha256'), 'hex') || '|' ||
    encode(extensions.digest(p_prompt_version, 'sha256'), 'hex') || '|' ||
    encode(extensions.digest(p_schema_version, 'sha256'), 'hex') || '|' ||
    encode(extensions.digest(p_source_hash, 'sha256'), 'hex') || '|' ||
    encode(extensions.digest(p_expected_version::text, 'sha256'), 'hex') || '|' ||
    encode(extensions.digest(coalesce(p_previous_context_id::text, ''), 'sha256'), 'hex') || '|' ||
    encode(extensions.digest(p_status, 'sha256'), 'hex') || '|' ||
    encode(extensions.digest(coalesce(p_error_message, ''), 'sha256'), 'hex') || '|' ||
    encode(extensions.digest(coalesce(p_context_text, ''), 'sha256'), 'hex');

  v_signature_expected := encode(extensions.hmac(v_canonical, v_secret, 'sha256'), 'hex');

  if not public.lesson_context_provenance_ct_eq(v_signature_expected, p_signature) then
    raise exception 'invalid provenance signature';
  end if;

  -- 5. Replay: request ids are one-use. Checked only after the signature so an
  --    unauthenticated-forgery attempt cannot probe request-id state; the receipt
  --    primary key remains the concurrent-duplicate guard.
  if exists (
    select 1 from public.lesson_context_provenance_receipts r
     where r.request_id = p_request_id
  ) then
    raise exception 'request already used';
  end if;

  -- 6. Serialise version allocation for this lesson. Signed values are checked
  --    against live state AFTER the signature (payload is bound to expected
  --    version/previous id, so a changed state fails closed).
  perform 1 from public.lessons l where l.id = p_lesson_id for update;

  if p_status = 'succeeded' then
    select coalesce(max(c.version), 0) + 1 into v_max_version
      from public.lesson_contexts c
     where c.lesson_id = p_lesson_id;
    if p_expected_version <> v_max_version then
      raise exception 'expected_version does not match the next version';
    end if;
    select c.id into v_previous
      from public.lesson_contexts c
     where c.lesson_id = p_lesson_id
     order by c.version desc
     limit 1;
    if p_previous_context_id is distinct from v_previous then
      raise exception 'previous context does not match';
    end if;

    begin
      v_context := p_context_text::jsonb;
    exception when others then
      raise exception 'context_text must be valid JSON';
    end;
    if jsonb_typeof(v_context) <> 'object' then
      raise exception 'context_text must be a JSON object';
    end if;

    insert into public.agent_runs
      (id, teacher_id, lesson_id, kind, provider, model, status, duration_ms, input_chars,
       objective_count, repaired, prompt_version, schema_version, error_message)
    values
      (p_agent_run_id, v_uid, p_lesson_id, 'lesson_context_generation', p_provider, p_model,
       'succeeded', 0, 0, 0, false, p_prompt_version, p_schema_version, null)
    returning id into v_run_id;

    insert into public.lesson_contexts
      (lesson_id, teacher_id, version, generation_status, status, prompt_version, schema_version,
       provider, model, source_hash, context, agent_run_id, previous_context_id)
    values
      (p_lesson_id, v_uid, p_expected_version, 'succeeded', 'draft', p_prompt_version,
       p_schema_version, p_provider, p_model, p_source_hash, v_context, p_agent_run_id,
       p_previous_context_id)
    returning id into v_context_id;
  else
    insert into public.agent_runs
      (id, teacher_id, lesson_id, kind, provider, model, status, duration_ms, input_chars,
       objective_count, repaired, prompt_version, schema_version, error_message)
    values
      (p_agent_run_id, v_uid, p_lesson_id, 'lesson_context_generation', p_provider, p_model,
       'failed', 0, 0, 0, false, p_prompt_version, p_schema_version,
       nullif(left(trim(coalesce(p_error_message, '')), 400), ''))
    returning id into v_run_id;
  end if;

  -- 7. Receipt last; the primary key also converts a concurrent duplicate into
  --    the same replay error and the whole RPC transaction rolls back atomically.
  begin
    insert into public.lesson_context_provenance_receipts
      (request_id, teacher_id, lesson_id, agent_run_id, context_id, status, issued_at)
    values
      (p_request_id, v_uid, p_lesson_id, v_run_id, v_context_id, p_status, v_issued);
  exception when unique_violation then
    raise exception 'request already used';
  end;

  if p_status = 'succeeded' then
    return v_context_id;
  end if;
  return v_run_id;
end $$;

revoke all on function public.record_lesson_context_signed(
  uuid, bigint, bigint, uuid, uuid, uuid, text, text, text, text, text, integer, uuid, text, text, text, text
) from public, anon;
grant execute on function public.record_lesson_context_signed(
  uuid, bigint, bigint, uuid, uuid, uuid, text, text, text, text, text, integer, uuid, text, text, text, text
) to authenticated;

comment on function public.record_lesson_context_signed(
  uuid, bigint, bigint, uuid, uuid, uuid, text, text, text, text, text, integer, uuid, text, text, text, text
) is
  'HMAC-verified, one-use, atomic writer for lesson-context generation (auth audit + draft context). The only lesson_contexts creation path.';

-- ---------------------------------------------------------------------------
-- 4. Grant/policy changes
-- ---------------------------------------------------------------------------

-- agent_runs: audit is append-only for clients; UPDATE/DELETE revoked. INSERT
-- stays for the other four AI writers, but the policy excludes the signed-RPC
-- kind so a direct client insert can never masquerade as a signed generation.
revoke update, delete on table public.agent_runs from authenticated;
grant select, insert on table public.agent_runs to authenticated;

drop policy if exists "Teachers record their own agent runs" on public.agent_runs;
create policy "Teachers record their own agent runs"
  on public.agent_runs for insert to authenticated
  with check (
    teacher_id = (select auth.uid())
    and public.is_teacher()
    and kind <> 'lesson_context_generation'
  );

-- lesson_contexts: the signed RPC is the only creation path; approval stays a
-- single-statement UPDATE on the user client.
revoke insert on table public.lesson_contexts from authenticated;
grant select, update on table public.lesson_contexts to authenticated;

drop policy if exists "Teachers create lesson contexts for their own lessons" on public.lesson_contexts;

-- ---------------------------------------------------------------------------
-- 5. Documentation
-- ---------------------------------------------------------------------------
comment on column public.agent_runs.kind is
  'lesson_context_generation rows are writable only by public.record_lesson_context_signed().';

-- ---------------------------------------------------------------------------
-- 6. Residual note (documented, not enforced here)
--   Drafts forged BEFORE this migration remain approvable (approval is a human
--   action on an existing draft). A one-time audit/cleanup of pre-020
--   lesson_context_generation runs/contexts is recommended as a separate step;
--   this migration intentionally does not mutate existing data.
-- ---------------------------------------------------------------------------

-- NABTA-CANDIDATE-END: 202611010020_lesson_context_provenance.sql
-- NABTA-CANDIDATE-PHASE: PHASE 3 - INTERVENTIONS AND RECOMMENDATIONS (0021-0028)
-- NABTA-CANDIDATE-SOURCE: 202611010021_phase5_intervention_intelligence.sql
-- NABTA-CANDIDATE-BEGIN: 202611010021_phase5_intervention_intelligence.sql BYTES: 18684
-- =============================================================================
-- NABTA Phase 5 — Intervention Intelligence (Design A)
--
-- One intervention owns its own practice and follow-up assessments. The lesson
-- challenge remains lesson-owned. This migration adds ownership, review/plan
-- fields, access helpers, ordering enforcement, and persisted evaluation.
--
-- Additive with respect to existing challenge/grading/XP behavior. It does not
-- delete or rewrite lesson contexts, submissions, or unrelated records.
-- =============================================================================

-- 1. Assessment ownership + intervention review/plan state -------------------
alter table public.assessments
  add column if not exists intervention_id uuid
  references public.interventions (id) on delete restrict;

-- Existing practice/follow-up rows must be uniquely attributable. The local
-- target has none, but fail closed for any environment with ambiguous data.
do $$
begin
  if exists (
    select 1
    from public.assessments a
    where a.kind in ('practice', 'follow_up')
      and (
        select count(distinct i.id)
        from public.interventions i
        where i.practice_assessment_id = a.id or i.follow_up_assessment_id = a.id
      ) <> 1
  ) then
    raise exception 'Cannot migrate: practice/follow-up assessment is orphaned or multiply owned';
  end if;
end $$;

update public.assessments a
set intervention_id = i.id
from public.interventions i
where a.kind in ('practice', 'follow_up')
  and a.intervention_id is null
  and (i.practice_assessment_id = a.id or i.follow_up_assessment_id = a.id);

do $$
begin
  if exists (
    select 1 from public.assessments
    where kind in ('practice', 'follow_up') and intervention_id is null
  ) then
    raise exception 'Cannot migrate: practice/follow-up assessment lacks an intervention owner';
  end if;
end $$;

alter table public.interventions
  add column if not exists plan jsonb not null default '{}'::jsonb,
  add column if not exists reviewed_at timestamptz,
  add column if not exists reviewed_by uuid references public.profiles (id) on delete set null,
  add column if not exists reviewed_revision text,
  add column if not exists completed_at timestamptz,
  add column if not exists evaluated_at timestamptz;

alter table public.interventions
  drop constraint if exists interventions_status_check;
alter table public.interventions
  add constraint interventions_status_check
  check (status in ('draft', 'approved', 'assigned', 'completed', 'evaluated'));

-- Replace lesson/kind uniqueness with intervention-owned variants.
alter table public.assessments
  drop constraint if exists assessments_lesson_kind_key;

create unique index if not exists assessments_one_challenge_per_lesson
  on public.assessments (lesson_id)
  where kind = 'challenge';

create unique index if not exists assessments_one_kind_per_intervention
  on public.assessments (intervention_id, kind)
  where kind in ('practice', 'follow_up') and intervention_id is not null;

alter table public.assessments
  add constraint assessments_challenge_owner_check
  check (kind <> 'challenge' or intervention_id is null) not valid;
alter table public.assessments
  add constraint assessments_intervention_owner_check
  check (kind = 'challenge' or intervention_id is not null) not valid;
alter table public.assessments validate constraint assessments_challenge_owner_check;
alter table public.assessments validate constraint assessments_intervention_owner_check;

create index if not exists assessments_intervention_idx
  on public.assessments (intervention_id, kind);

-- 2. Access helpers -----------------------------------------------------------
create or replace function public.student_can_access_activity(p_assessment uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_student uuid := auth.uid();
  v_lesson uuid;
  v_kind text;
  v_a_status text;
  v_i_id uuid;
  v_i_status text;
  v_scope text;
  v_target uuid;
  v_classroom uuid;
  v_practice uuid;
  v_follow_up uuid;
begin
  if v_student is null then return false; end if;

  select a.lesson_id, a.kind, a.status, i.id, i.status, i.scope, i.student_id,
         i.classroom_id, i.practice_assessment_id, i.follow_up_assessment_id
    into v_lesson, v_kind, v_a_status, v_i_id, v_i_status, v_scope, v_target,
         v_classroom, v_practice, v_follow_up
    from public.assessments a
    join public.interventions i on i.id = a.intervention_id
   where a.id = p_assessment;

  if v_i_id is null or v_a_status <> 'published' or v_i_status <> 'assigned' then
    return false;
  end if;
  if v_kind not in ('practice', 'follow_up') then return false; end if;
  if v_scope = 'student' and v_target is distinct from v_student then return false; end if;

  if not exists (
    select 1
      from public.lesson_assignments la
      join public.classroom_memberships m on m.classroom_id = la.classroom_id
     where la.lesson_id = v_lesson
       and la.classroom_id = v_classroom
       and m.student_id = v_student
  ) then
    return false;
  end if;

  if v_kind = 'practice' then
    return v_practice = p_assessment;
  end if;
  if v_kind = 'follow_up' then
    return v_follow_up = p_assessment and public.practice_completed(v_i_id);
  end if;
  return false;
end $$;

create or replace function public.practice_completed(p_intervention uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_student uuid := auth.uid();
  v_practice uuid;
  v_question_count integer;
begin
  if v_student is null then return false; end if;
  select i.practice_assessment_id into v_practice
    from public.interventions i
   where i.id = p_intervention and i.status = 'assigned';
  if v_practice is null then return false; end if;
  select count(*) into v_question_count
    from public.questions q where q.assessment_id = v_practice;
  if v_question_count = 0 then return false; end if;

  return exists (
    select 1
      from public.submissions s
     where s.assessment_id = v_practice
       and s.student_id = v_student
       and s.total = v_question_count
       and s.total > 0
       and not exists (
         select 1
           from public.questions q
          where q.assessment_id = v_practice
            and not exists (
              select 1 from public.student_answers sa
               where sa.submission_id = s.id and sa.question_id = q.id
            )
       )
  );
end $$;

revoke all on function public.student_can_access_activity(uuid) from public, anon;
revoke all on function public.practice_completed(uuid) from public, anon;
grant execute on function public.student_can_access_activity(uuid) to authenticated;
grant execute on function public.practice_completed(uuid) to authenticated;

-- 3. RLS: challenge stays lesson-wide; intervention activities are scoped. ----
drop policy if exists "Students read published assessments for assigned lessons" on public.assessments;
create policy "Students read published challenge assessments for assigned lessons"
  on public.assessments for select to authenticated
  using (
    kind = 'challenge'
    and status = 'published'
    and exists (
      select 1 from public.lesson_assignments la
       where la.lesson_id = lesson_id and public.is_classroom_member(la.classroom_id)
    )
  );
create policy "Students read assigned intervention assessments"
  on public.assessments for select to authenticated
  using (
    kind in ('practice', 'follow_up')
    and public.student_can_access_activity(id)
  );

drop policy if exists "Students read questions of published assessments" on public.questions;
create policy "Students read questions of published challenges"
  on public.questions for select to authenticated
  using (exists (
    select 1 from public.assessments a
     where a.id = assessment_id and a.kind = 'challenge' and a.status = 'published'
       and exists (
         select 1 from public.lesson_assignments la
          where la.lesson_id = a.lesson_id and public.is_classroom_member(la.classroom_id)
       )
  ));
create policy "Students read questions of assigned intervention activities"
  on public.questions for select to authenticated
  using (public.student_can_access_activity(assessment_id));

-- 4. Server-side ordering gate on submissions (submit_challenge path) ---------
create or replace function public.intervention_submission_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_kind text;
begin
  select a.kind into v_kind from public.assessments a where a.id = new.assessment_id;
  if v_kind in ('practice', 'follow_up') then
    if new.student_id is distinct from auth.uid() then
      raise exception 'That activity is not available';
    end if;
    if not public.student_can_access_activity(new.assessment_id) then
      raise exception 'That activity is not available';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists intervention_submission_guard_trg on public.submissions;
create trigger intervention_submission_guard_trg
  before insert on public.submissions
  for each row execute function public.intervention_submission_guard();

-- 5. Review/approval/publish/assignment transition guards ---------------------
create or replace function public.intervention_review_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status in ('approved', 'assigned') then
    if new.reviewed_at is null
       or new.reviewed_by is null
       or new.reviewed_by is distinct from auth.uid()
       or new.reviewed_revision is null
       or length(trim(new.reviewed_revision)) = 0 then
      raise exception 'Intervention must be reviewed by the owning teacher before approval';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists intervention_review_guard_trg on public.interventions;
create trigger intervention_review_guard_trg
  before update on public.interventions
  for each row execute function public.intervention_review_guard();

create or replace function public.intervention_assessment_publish_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
  v_reviewed timestamptz;
begin
  if new.kind in ('practice', 'follow_up') and new.status = 'published' then
    select i.status, i.reviewed_at into v_status, v_reviewed
      from public.interventions i
     where i.id = new.intervention_id;
    if v_status is distinct from 'assigned' or v_reviewed is null then
      raise exception 'Intervention must be reviewed and assigned before publishing activities';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists intervention_assessment_publish_guard_trg on public.assessments;
create trigger intervention_assessment_publish_guard_trg
  before update of status on public.assessments
  for each row execute function public.intervention_assessment_publish_guard();

create or replace function public.assign_intervention(p_intervention uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_i record;
  v_practice uuid;
  v_follow_up uuid;
begin
  select i.id, i.teacher_id, i.classroom_id, i.status, i.reviewed_at, i.reviewed_by,
         i.reviewed_revision, i.practice_assessment_id, i.follow_up_assessment_id,
         a.intervention_id as practice_owner, f.intervention_id as followup_owner
    into v_i
    from public.interventions i
    left join public.assessments a on a.id = i.practice_assessment_id
    left join public.assessments f on f.id = i.follow_up_assessment_id
   where i.id = p_intervention and i.teacher_id = auth.uid();
  if v_i.id is null then raise exception 'intervention not found'; end if;
  if v_i.status <> 'approved' then raise exception 'intervention is not approved'; end if;
  if v_i.reviewed_at is null or v_i.reviewed_by is distinct from auth.uid() or v_i.reviewed_revision is null then
    raise exception 'intervention is not reviewed';
  end if;
  if v_i.practice_assessment_id is null or v_i.follow_up_assessment_id is null
     or v_i.practice_owner is distinct from v_i.id or v_i.followup_owner is distinct from v_i.id then
    raise exception 'intervention assessment ownership is inconsistent';
  end if;

  update public.interventions
     set status = 'assigned', assigned_at = now()
   where id = v_i.id;
  update public.assessments
     set status = 'published', published_at = now(), updated_at = now()
   where id in (v_i.practice_assessment_id, v_i.follow_up_assessment_id);
end $$;

revoke all on function public.assign_intervention(uuid) from public, anon;
grant execute on function public.assign_intervention(uuid) to authenticated;

-- 6. Persisted evaluation -----------------------------------------------------
create table if not exists public.intervention_evaluations (
  id uuid primary key default gen_random_uuid(),
  intervention_id uuid not null references public.interventions (id) on delete cascade,
  teacher_id uuid not null references public.profiles (id) on delete cascade,
  classroom_id uuid not null references public.classrooms (id) on delete cascade,
  scope text not null check (scope in ('class', 'student')),
  student_id uuid references public.profiles (id) on delete cascade,
  baseline_assessment_id uuid references public.assessments (id) on delete set null,
  followup_assessment_id uuid references public.assessments (id) on delete set null,
  baseline_attempts integer not null default 0,
  followup_attempts integer not null default 0,
  baseline_average numeric,
  followup_average numeric,
  delta numeric,
  comparable boolean not null default false,
  limitations text[] not null default '{}',
  evidence jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((scope = 'class' and student_id is null) or (scope = 'student' and student_id is not null))
);
create index if not exists intervention_evaluations_intervention_idx
  on public.intervention_evaluations (intervention_id, created_at desc);
create unique index if not exists intervention_evaluations_class_key
  on public.intervention_evaluations (intervention_id)
  where student_id is null;
create unique index if not exists intervention_evaluations_student_key
  on public.intervention_evaluations (intervention_id, student_id)
  where student_id is not null;

alter table public.intervention_evaluations enable row level security;
revoke all on table public.intervention_evaluations from anon, authenticated;
grant select, insert, update on table public.intervention_evaluations to authenticated;
create policy "Teachers manage evaluations for their own interventions"
  on public.intervention_evaluations for all to authenticated
  using (teacher_id = auth.uid())
  with check (teacher_id = auth.uid());

create or replace function public.evaluate_intervention(p_intervention uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_i record;
  v_student uuid;
  v_scope text;
  v_before_count integer := 0;
  v_after_count integer := 0;
  v_before_avg numeric;
  v_after_avg numeric;
  v_eval_id uuid;
  v_comparable boolean := false;
  v_limitations text[] := '{}';
begin
  select i.*, a.id as challenge_id
    into v_i
    from public.interventions i
    left join public.assessments a on a.lesson_id = i.lesson_id and a.kind = 'challenge'
   where i.id = p_intervention and i.teacher_id = auth.uid();
  if v_i.id is null then raise exception 'intervention not found'; end if;
  if v_i.status not in ('assigned', 'completed', 'evaluated') then raise exception 'intervention is not assigned'; end if;
  if v_i.follow_up_assessment_id is null then raise exception 'follow-up assessment missing'; end if;

  v_scope := v_i.scope;
  v_student := case when v_i.scope = 'student' then v_i.student_id else null end;

  select count(*), avg(s.score::numeric / nullif(s.total,0) * 100)
    into v_before_count, v_before_avg
    from (
      select distinct on (s.student_id) s.student_id, s.score, s.total
        from public.submissions s
       where s.assessment_id = v_i.challenge_id
         and (v_student is null or s.student_id = v_student)
       order by s.student_id, s.submitted_at desc
    ) s;

  select count(*), avg(s.score::numeric / nullif(s.total,0) * 100)
    into v_after_count, v_after_avg
    from (
      select distinct on (s.student_id) s.student_id, s.score, s.total
        from public.submissions s
       where s.assessment_id = v_i.follow_up_assessment_id
         and (v_student is null or s.student_id = v_student)
       order by s.student_id, s.submitted_at desc
    ) s;

  v_comparable := v_before_count > 0 and v_after_count > 0;
  if not v_comparable then
    v_limitations := array['No comparable baseline and follow-up submissions yet'];
  else
    v_limitations := array['Before/after is descriptive, not causal; question sets and difficulty may differ'];
  end if;

  delete from public.intervention_evaluations
   where intervention_id = p_intervention
     and student_id is not distinct from v_student;

  insert into public.intervention_evaluations
    (intervention_id, teacher_id, classroom_id, scope, student_id,
     baseline_assessment_id, followup_assessment_id, baseline_attempts,
     followup_attempts, baseline_average, followup_average, delta,
     comparable, limitations, evidence)
  values
    (p_intervention, v_i.teacher_id, v_i.classroom_id, v_scope, v_student,
     v_i.challenge_id, v_i.follow_up_assessment_id, v_before_count,
     v_after_count, v_before_avg, v_after_avg, v_after_avg - v_before_avg,
     v_comparable, v_limitations,
     jsonb_build_object('baseline_assessment_id', v_i.challenge_id,
                        'followup_assessment_id', v_i.follow_up_assessment_id,
                        'baseline_attempts', v_before_count,
                        'followup_attempts', v_after_count))
  returning id into v_eval_id;

  update public.interventions
     set status = 'evaluated', evaluated_at = now()
   where id = p_intervention;

  return v_eval_id;
end $$;

revoke all on function public.evaluate_intervention(uuid) from public, anon;
grant execute on function public.evaluate_intervention(uuid) to authenticated;

-- 7. Basic comments ----------------------------------------------------------
comment on column public.assessments.intervention_id is
  'Intervention-owned practice/follow-up assessment; challenge assessments keep this null.';
comment on table public.intervention_evaluations is
  'Persisted descriptive before/after evidence for one intervention and scope.';

-- NABTA-CANDIDATE-END: 202611010021_phase5_intervention_intelligence.sql
-- NABTA-CANDIDATE-SOURCE: 202611010022_phase5_question_editing.sql
-- NABTA-CANDIDATE-BEGIN: 202611010022_phase5_question_editing.sql BYTES: 7926
-- =============================================================================
-- Phase 5 remediation — teacher-editable intervention questions
--
-- Editing intervention-owned questions is a single SECURITY DEFINER operation.
-- It verifies ownership, status and absence of submissions, validates every
-- editable field, updates questions + answer keys, and invalidates the review
-- and approval markers atomically. Direct client question/answer-key updates are
-- guarded by triggers for the same invalidation rule.
-- =============================================================================

create or replace function public.intervention_question_edit_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_assessment uuid;
  v_intervention uuid;
  v_status text;
begin
  if tg_op = 'DELETE' then
    v_assessment := old.assessment_id;
  else
    v_assessment := new.assessment_id;
  end if;

  select a.intervention_id into v_intervention
    from public.assessments a where a.id = v_assessment;
  if v_intervention is null then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;

  select i.status into v_status from public.interventions i where i.id = v_intervention;
  if v_status not in ('draft', 'approved') then
    raise exception 'Intervention questions cannot be edited after assembly';
  end if;
  if exists (
    select 1 from public.submissions s
      join public.assessments a on a.id = s.assessment_id
     where a.intervention_id = v_intervention
  ) then
    raise exception 'Intervention questions cannot be edited after student submissions exist';
  end if;

  update public.interventions
     set status = 'draft', approved_at = null,
         reviewed_at = null, reviewed_by = null, reviewed_revision = null
   where id = v_intervention;

  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;

drop trigger if exists intervention_question_edit_guard_trg on public.questions;
create trigger intervention_question_edit_guard_trg
  before insert or update or delete on public.questions
  for each row execute function public.intervention_question_edit_guard();

create or replace function public.intervention_answer_key_edit_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_assessment uuid;
  v_intervention uuid;
  v_status text;
begin
  select q.assessment_id into v_assessment
    from public.questions q where q.id = new.question_id;
  select a.intervention_id into v_intervention
    from public.assessments a where a.id = v_assessment;
  if v_intervention is null then return new; end if;

  select i.status into v_status from public.interventions i where i.id = v_intervention;
  if v_status not in ('draft', 'approved') then
    raise exception 'Intervention answer keys cannot be edited after assembly';
  end if;
  if exists (
    select 1 from public.submissions s
      join public.assessments a on a.id = s.assessment_id
     where a.intervention_id = v_intervention
  ) then
    raise exception 'Intervention answer keys cannot be edited after student submissions exist';
  end if;

  update public.interventions
     set status = 'draft', approved_at = null,
         reviewed_at = null, reviewed_by = null, reviewed_revision = null
   where id = v_intervention;
  return new;
end $$;

drop trigger if exists intervention_answer_key_edit_guard_trg on public.answer_keys;
create trigger intervention_answer_key_edit_guard_trg
  before update on public.answer_keys
  for each row execute function public.intervention_answer_key_edit_guard();

create or replace function public.save_intervention_questions(
  p_intervention uuid,
  p_questions jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_i record;
  v_total integer;
  v_item jsonb;
  v_id uuid;
  v_prompt text;
  v_options text[];
  v_correct integer;
  v_position integer;
  v_explanation text;
  v_assessment uuid;
begin
  select i.id, i.teacher_id, i.status, i.practice_assessment_id, i.follow_up_assessment_id
    into v_i
    from public.interventions i
   where i.id = p_intervention;

  if v_i.id is null or v_i.teacher_id is distinct from auth.uid() then
    raise exception 'intervention not found';
  end if;
  if v_i.status not in ('draft', 'approved') then
    raise exception 'Intervention questions cannot be edited after assembly';
  end if;
  if v_i.practice_assessment_id is null or v_i.follow_up_assessment_id is null then
    raise exception 'intervention assessments are missing';
  end if;
  if exists (
    select 1 from public.submissions s
     where s.assessment_id in (v_i.practice_assessment_id, v_i.follow_up_assessment_id)
  ) then
    raise exception 'Intervention questions cannot be edited after student submissions exist';
  end if;
  if p_questions is null or jsonb_typeof(p_questions) <> 'array' then
    raise exception 'questions must be an array';
  end if;

  select count(*) into v_total
    from public.questions q
    join public.assessments a on a.id = q.assessment_id
   where a.intervention_id = p_intervention;
  if v_total = 0 or jsonb_array_length(p_questions) <> v_total then
    raise exception 'all intervention questions must be supplied exactly once';
  end if;

  for v_item in select value from jsonb_array_elements(p_questions) loop
    begin
      v_id := (v_item ->> 'id')::uuid;
      v_prompt := trim(v_item ->> 'prompt');
      v_correct := (v_item ->> 'correctIndex')::integer;
      v_position := (v_item ->> 'position')::integer;
      v_explanation := coalesce(v_item ->> 'explanation', '');
    exception when others then
      raise exception 'invalid question payload';
    end;

    if v_id is null or v_prompt is null or length(v_prompt) < 5 or length(v_prompt) > 600 then
      raise exception 'question prompt is invalid';
    end if;
    if jsonb_typeof(v_item -> 'options') <> 'array' then
      raise exception 'question options are invalid';
    end if;
    v_options := array(select trim(value) from jsonb_array_elements_text(v_item -> 'options'));
    if array_length(v_options, 1) < 2 or array_length(v_options, 1) > 6
       or exists (select 1 from unnest(v_options) option where option = '') then
      raise exception 'question options are invalid';
    end if;
    if v_correct is null or v_correct < 0 or v_correct >= array_length(v_options, 1) then
      raise exception 'correct answer is invalid';
    end if;
    if v_position is null or v_position < 0 or v_position > 999 then
      raise exception 'question position is invalid';
    end if;
    if length(v_explanation) > 600 then
      raise exception 'question explanation is too long';
    end if;

    select q.assessment_id into v_assessment
      from public.questions q
      join public.assessments a on a.id = q.assessment_id
     where q.id = v_id and a.intervention_id = p_intervention;
    if v_assessment is null then
      raise exception 'question does not belong to this intervention';
    end if;

    update public.questions
       set prompt = v_prompt, options = v_options, position = v_position
     where id = v_id;
    update public.answer_keys
       set correct_index = v_correct, explanation = trim(v_explanation)
     where question_id = v_id;
    if not found then
      raise exception 'answer key is missing for question';
    end if;
  end loop;

  update public.interventions
     set status = 'draft', approved_at = null,
         reviewed_at = null, reviewed_by = null, reviewed_revision = null
   where id = p_intervention;
end $$;

revoke all on function public.save_intervention_questions(uuid, jsonb) from public, anon;
grant execute on function public.save_intervention_questions(uuid, jsonb) to authenticated;

comment on function public.save_intervention_questions(uuid, jsonb) is
  'Owner-only, review-invalidating edit of intervention questions and answer keys.';

-- NABTA-CANDIDATE-END: 202611010022_phase5_question_editing.sql
-- NABTA-CANDIDATE-SOURCE: 202611010023_phase5_persisted_evaluation.sql
-- NABTA-CANDIDATE-BEGIN: 202611010023_phase5_persisted_evaluation.sql BYTES: 3977
-- Phase 5 P5-5 — persist the application-computed FollowUpEvaluationV1.
-- The comparison logic lives in src/lib/learning/comparability.ts and
-- src/lib/learning/compare.ts; this RPC only validates ownership/snapshots and
-- writes the immutable evaluation payload atomically.

create or replace function public.save_intervention_evaluation(
  p_intervention uuid,
  p_evaluation jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_i record;
  v_student uuid;
  v_baseline uuid;
  v_followup uuid;
  v_evidence jsonb;
  v_id uuid;
  v_limitations text[];
begin
  select i.id, i.teacher_id, i.classroom_id, i.lesson_id, i.scope, i.student_id,
         i.status, i.practice_assessment_id, i.follow_up_assessment_id
    into v_i
    from public.interventions i
   where i.id = p_intervention;

  if v_i.id is null or v_i.teacher_id is distinct from auth.uid() then
    raise exception 'intervention not found';
  end if;
  if v_i.status not in ('assigned', 'completed', 'evaluated') then
    raise exception 'intervention is not assigned';
  end if;
  if p_evaluation is null or jsonb_typeof(p_evaluation) <> 'object' then
    raise exception 'evaluation payload is invalid';
  end if;
  if coalesce((p_evaluation ->> 'causalClaim')::boolean, true) <> false then
    raise exception 'evaluations must not make causal claims';
  end if;

  v_baseline := nullif(p_evaluation ->> 'baselineAssessmentId', '')::uuid;
  v_followup := nullif(p_evaluation ->> 'followupAssessmentId', '')::uuid;
  if v_baseline is null or v_followup is null then
    raise exception 'baseline and follow-up snapshot references are required';
  end if;
  if not exists (
    select 1 from public.assessments a
     where a.id = v_baseline and a.lesson_id = v_i.lesson_id and a.kind = 'challenge'
  ) then
    raise exception 'baseline assessment does not belong to the intervention lesson';
  end if;
  if v_followup is distinct from v_i.follow_up_assessment_id then
    raise exception 'follow-up assessment does not belong to this intervention';
  end if;
  if v_i.scope = 'student' then
    v_student := v_i.student_id;
  else
    v_student := null;
  end if;

  v_limitations := array(
    select jsonb_array_elements_text(coalesce(p_evaluation -> 'limitations', '[]'::jsonb))
  );
  v_evidence := p_evaluation || jsonb_build_object(
    'version', 'FollowUpEvaluationV1',
    'interventionId', p_intervention,
    'scope', v_i.scope,
    'studentId', v_student,
    'causalClaim', false
  );

  delete from public.intervention_evaluations
   where intervention_id = p_intervention
     and student_id is not distinct from v_student;

  insert into public.intervention_evaluations
    (intervention_id, teacher_id, classroom_id, scope, student_id,
     baseline_assessment_id, followup_assessment_id, baseline_attempts,
     followup_attempts, baseline_average, followup_average, delta,
     comparable, limitations, evidence)
  values
    (p_intervention, v_i.teacher_id, v_i.classroom_id, v_i.scope, v_student,
     v_baseline, v_followup,
     coalesce((p_evaluation ->> 'baselineAttempts')::integer, 0),
     coalesce((p_evaluation ->> 'followupAttempts')::integer, 0),
     nullif(p_evaluation ->> 'baselineAverage', '')::numeric,
     nullif(p_evaluation ->> 'followupAverage', '')::numeric,
     nullif(p_evaluation ->> 'delta', '')::numeric,
     coalesce((p_evaluation ->> 'comparable')::boolean, false),
     v_limitations, v_evidence)
  returning id into v_id;

  update public.interventions
     set status = 'evaluated', evaluated_at = now()
   where id = p_intervention;

  return v_id;
end $$;

revoke all on function public.save_intervention_evaluation(uuid, jsonb) from public, anon;
grant execute on function public.save_intervention_evaluation(uuid, jsonb) to authenticated;
comment on function public.save_intervention_evaluation(uuid, jsonb) is
  'Owner-only persistence of a deterministic FollowUpEvaluationV1 with no causal claim.';

-- NABTA-CANDIDATE-END: 202611010023_phase5_persisted_evaluation.sql
-- NABTA-CANDIDATE-SOURCE: 202611010024_phase6_learning_recommendations.sql
-- NABTA-CANDIDATE-BEGIN: 202611010024_phase6_learning_recommendations.sql BYTES: 19049
-- Phase 6 Step 3 — persisted learning recommendations and lifecycle events.
-- The pure recommendation policy lives in src/lib/learning/improvement.ts;
-- this migration stores and protects its output. No Phase 5 behavior is changed.

create table public.learning_recommendations (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles (id) on delete cascade,
  classroom_id uuid not null references public.classrooms (id) on delete cascade,
  lesson_id uuid not null references public.lessons (id) on delete cascade,
  objective_id uuid not null references public.lesson_objectives (id) on delete cascade,
  assessment_id uuid references public.assessments (id) on delete set null,
  source text not null
    check (source in ('objective_gap', 'phase5_followup', 'teacher')),
  status text not null default 'active'
    check (status in ('active', 'shown', 'started', 'completed', 'dismissed', 'superseded')),
  rationale text not null
    check (char_length(btrim(rationale)) between 10 and 400),
  evidence jsonb not null default '{}'::jsonb
    check (jsonb_typeof(evidence) = 'object'),
  evidence_state text not null
    check (evidence_state in ('none', 'insufficient', 'usable')),
  comparable boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  shown_at timestamptz,
  started_at timestamptz,
  completed_at timestamptz,
  dismissed_at timestamptz
);

create index learning_recommendations_student_status_idx
  on public.learning_recommendations (student_id, status, updated_at desc);
create index learning_recommendations_classroom_idx
  on public.learning_recommendations (classroom_id, updated_at desc);
create index learning_recommendations_objective_idx
  on public.learning_recommendations (objective_id);
create unique index learning_recommendations_one_active_objective_idx
  on public.learning_recommendations (student_id, objective_id)
  where status in ('active', 'shown', 'started');

create table public.learning_recommendation_events (
  id uuid primary key default gen_random_uuid(),
  recommendation_id uuid not null
    references public.learning_recommendations (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete cascade,
  event_type text not null
    check (event_type in ('shown', 'started', 'completed', 'dismissed')),
  assessment_id uuid references public.assessments (id) on delete set null,
  submission_id uuid references public.submissions (id) on delete set null,
  metadata jsonb not null default '{}'::jsonb
    check (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz not null default now(),
  constraint learning_recommendation_events_completion_submission_check
    check (event_type <> 'completed' or submission_id is not null)
);

create index learning_recommendation_events_recommendation_idx
  on public.learning_recommendation_events (recommendation_id, created_at);
create index learning_recommendation_events_student_idx
  on public.learning_recommendation_events (student_id, created_at desc);
create unique index learning_recommendation_events_once_idx
  on public.learning_recommendation_events (recommendation_id, event_type);

create or replace function public.set_learning_recommendation_updated_at()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger learning_recommendations_set_updated_at
  before update on public.learning_recommendations
  for each row execute procedure public.set_learning_recommendation_updated_at();

create or replace function public.learning_recommendation_limits_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_active_count integer;
begin
  if new.status not in ('active', 'shown', 'started') then
    return new;
  end if;

  -- Serialize active-slot decisions per student, so two concurrent refreshes
  -- cannot both pass the three-slot check.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(new.student_id::text, 0)
  );

  if exists (
    select 1
      from public.learning_recommendations r
     where r.student_id = new.student_id
       and r.objective_id = new.objective_id
       and r.id <> new.id
       and r.status in ('active', 'shown', 'started')
  ) then
    raise exception 'An active recommendation already exists for this objective.';
  end if;

  select count(*)
    into v_active_count
    from public.learning_recommendations r
   where r.student_id = new.student_id
     and r.id <> new.id
     and r.status in ('active', 'shown', 'started');
  if v_active_count >= 3 then
    raise exception 'A student may have at most three active recommendations.';
  end if;

  if exists (
    select 1
      from public.learning_recommendations r
     where r.student_id = new.student_id
       and r.objective_id = new.objective_id
       and r.id <> new.id
       and r.status = 'dismissed'
       and r.dismissed_at is not null
       and r.dismissed_at > now() - interval '14 days'
  ) then
    raise exception 'This objective was dismissed recently; the 14-day cooldown is still active.';
  end if;

  return new;
end;
$$;

create trigger learning_recommendations_limits_guard
  before insert or update of status, student_id, objective_id
  on public.learning_recommendations
  for each row execute procedure public.learning_recommendation_limits_guard();

create or replace function public.learning_recommendation_event_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid;
begin
  select r.student_id into v_owner
    from public.learning_recommendations r
   where r.id = new.recommendation_id;
  if v_owner is null then
    raise exception 'Recommendation not found.';
  end if;
  if v_owner <> new.student_id then
    raise exception 'Recommendation event ownership does not match.';
  end if;
  if new.event_type = 'completed' and new.submission_id is null then
    raise exception 'Completion requires a submission.';
  end if;
  return new;
end;
$$;

create trigger learning_recommendation_events_guard
  before insert on public.learning_recommendation_events
  for each row execute procedure public.learning_recommendation_event_guard();

alter table public.learning_recommendations enable row level security;
alter table public.learning_recommendation_events enable row level security;

revoke all on table public.learning_recommendations, public.learning_recommendation_events
  from anon, authenticated;
grant select on table public.learning_recommendations to authenticated;
grant select on table public.learning_recommendation_events to authenticated;

create policy "Students read their own recommendations"
  on public.learning_recommendations for select
  to authenticated
  using ((select auth.uid()) = student_id);

create policy "Teachers read recommendations for their classrooms"
  on public.learning_recommendations for select
  to authenticated
  using (exists (
    select 1
      from public.classroom_memberships cm
      join public.classrooms c on c.id = cm.classroom_id
     where cm.student_id = learning_recommendations.student_id
       and c.id = learning_recommendations.classroom_id
       and c.teacher_id = (select auth.uid())
  ));

create policy "Students read their own recommendation events"
  on public.learning_recommendation_events for select
  to authenticated
  using ((select auth.uid()) = student_id);

create policy "Teachers read recommendation events for their classrooms"
  on public.learning_recommendation_events for select
  to authenticated
  using (exists (
    select 1
      from public.learning_recommendations lr
      join public.classroom_memberships cm on cm.student_id = lr.student_id
      join public.classrooms c on c.id = cm.classroom_id
     where lr.id = learning_recommendation_events.recommendation_id
       and c.id = lr.classroom_id
       and c.teacher_id = (select auth.uid())
  ));

create or replace function public.refresh_learning_recommendations(p_recommendations jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_item jsonb;
  v_count integer := 0;
  v_assessment uuid;
  v_classroom uuid;
  v_lesson uuid;
  v_objective uuid;
  v_source text;
  v_rationale text;
  v_evidence jsonb;
  v_evidence_state text;
  v_comparable boolean;
  v_existing uuid;
  v_recent_dismissal boolean;
begin
  if v_uid is null then
    raise exception 'Authentication required.';
  end if;
  if p_recommendations is null or jsonb_typeof(p_recommendations) <> 'array' then
    raise exception 'Recommendations must be a JSON array.';
  end if;
  if jsonb_array_length(p_recommendations) > 3 then
    raise exception 'At most three recommendations may be persisted.';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_uid::text, 0));

  -- Supersede active recommendations that are no longer supported by the
  -- current evidence/availability. Completed and dismissed history is retained.
  update public.learning_recommendations r
     set status = 'superseded', updated_at = now()
   where r.student_id = v_uid
     and r.status in ('active', 'shown', 'started')
     and not exists (
       select 1
         from jsonb_array_elements(p_recommendations) candidate
        where (candidate ->> 'objectiveId')::uuid = r.objective_id
     );

  for v_item in select * from jsonb_array_elements(p_recommendations)
  loop
    if jsonb_typeof(v_item) <> 'object' then
      raise exception 'Each recommendation must be an object.';
    end if;
    begin
      v_assessment := nullif(v_item ->> 'assessmentId', '')::uuid;
      v_classroom := nullif(v_item ->> 'classroomId', '')::uuid;
      v_lesson := nullif(v_item ->> 'lessonId', '')::uuid;
      v_objective := nullif(v_item ->> 'objectiveId', '')::uuid;
    exception when others then
      raise exception 'Recommendation contains an invalid identifier.';
    end;
    v_source := coalesce(v_item ->> 'source', 'objective_gap');
    v_rationale := btrim(coalesce(v_item ->> 'rationale', ''));
    v_evidence := coalesce(v_item -> 'evidence', '{}'::jsonb);
    v_evidence_state := coalesce(v_item ->> 'evidenceState', 'insufficient');
    v_comparable := coalesce((v_item ->> 'comparable')::boolean, false);

    if v_assessment is null or v_classroom is null or v_lesson is null or v_objective is null then
      raise exception 'Recommendation is missing a required reference.';
    end if;
    if v_source not in ('objective_gap', 'phase5_followup', 'teacher') then
      raise exception 'Recommendation source is invalid.';
    end if;
    if char_length(v_rationale) < 10 or char_length(v_rationale) > 400 then
      raise exception 'Recommendation rationale is invalid.';
    end if;
    if v_evidence_state not in ('none', 'insufficient', 'usable') then
      raise exception 'Recommendation evidence state is invalid.';
    end if;
    if jsonb_typeof(v_evidence) <> 'object' then
      raise exception 'Recommendation evidence must be an object.';
    end if;
    if exists (
      select 1 from jsonb_object_keys(v_evidence) key
       where key not in ('answers', 'correct', 'accuracy', 'occasions', 'evidenceState')
    ) then
      raise exception 'Recommendation evidence contains unsupported fields.';
    end if;
    if not public.is_classroom_member(v_classroom) then
      raise exception 'Student is not a member of this classroom.';
    end if;
    if not exists (
      select 1 from public.lesson_assignments la
       where la.lesson_id = v_lesson and la.classroom_id = v_classroom
    ) then
      raise exception 'Lesson is not assigned to this classroom.';
    end if;
    if not exists (
      select 1 from public.lesson_objectives lo
       where lo.id = v_objective and lo.lesson_id = v_lesson
    ) then
      raise exception 'Objective does not belong to this lesson.';
    end if;
    if not exists (
      select 1 from public.assessments a
       where a.id = v_assessment
         and a.lesson_id = v_lesson
         and a.status = 'published'
         and a.kind in ('practice', 'challenge')
    ) then
      raise exception 'Recommended activity must be a published practice or challenge.';
    end if;

    select r.id into v_existing
      from public.learning_recommendations r
     where r.student_id = v_uid
       and r.objective_id = v_objective
       and r.status in ('active', 'shown', 'started')
     limit 1;

    select exists (
      select 1 from public.learning_recommendations r
       where r.student_id = v_uid
         and r.objective_id = v_objective
         and r.status = 'dismissed'
         and r.dismissed_at is not null
         and r.dismissed_at > now() - interval '14 days'
    ) into v_recent_dismissal;
    if v_recent_dismissal and v_existing is null then
      continue;
    end if;

    if v_existing is not null then
      update public.learning_recommendations
         set assessment_id = v_assessment,
             rationale = v_rationale,
             evidence = v_evidence,
             evidence_state = v_evidence_state,
             comparable = v_comparable,
             updated_at = now()
       where id = v_existing;
    else
      insert into public.learning_recommendations
        (student_id, classroom_id, lesson_id, objective_id, assessment_id,
         source, status, rationale, evidence, evidence_state, comparable)
      values
        (v_uid, v_classroom, v_lesson, v_objective, v_assessment,
         v_source, 'active', v_rationale, v_evidence, v_evidence_state, v_comparable);
    end if;
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

create or replace function public.record_learning_recommendation_event(
  p_recommendation_id uuid,
  p_event text,
  p_metadata jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_rec record;
  v_event_id uuid;
begin
  if v_uid is null then raise exception 'Authentication required.'; end if;
  if p_event not in ('shown', 'started', 'dismissed') then
    raise exception 'Unsupported recommendation event.';
  end if;
  select * into v_rec
    from public.learning_recommendations
   where id = p_recommendation_id and student_id = v_uid
   for update;
  if v_rec.id is null then raise exception 'Recommendation not found.'; end if;
  if p_metadata is null or jsonb_typeof(p_metadata) <> 'object' then
    raise exception 'Event metadata must be an object.';
  end if;

  if p_event = 'shown' then
    if v_rec.status not in ('active', 'shown') then raise exception 'Invalid recommendation transition.'; end if;
    if v_rec.status = 'active' then
      update public.learning_recommendations
         set status = 'shown', shown_at = coalesce(shown_at, now()), updated_at = now()
       where id = p_recommendation_id;
    end if;
  elsif p_event = 'started' then
    if v_rec.status = 'shown' then
      update public.learning_recommendations
         set status = 'started', started_at = coalesce(started_at, now()), updated_at = now()
       where id = p_recommendation_id;
    elsif v_rec.status <> 'started' then
      raise exception 'Invalid recommendation transition.';
    end if;
  else
    if v_rec.status in ('completed', 'dismissed', 'superseded') then raise exception 'Invalid recommendation transition.'; end if;
    update public.learning_recommendations
       set status = 'dismissed', dismissed_at = coalesce(dismissed_at, now()), updated_at = now()
     where id = p_recommendation_id;
  end if;

  insert into public.learning_recommendation_events
    (recommendation_id, student_id, event_type, metadata)
  values (p_recommendation_id, v_uid, p_event, p_metadata)
  on conflict (recommendation_id, event_type) do nothing
  returning id into v_event_id;

  if v_event_id is null then
    select id into v_event_id from public.learning_recommendation_events
     where recommendation_id = p_recommendation_id and event_type = p_event;
  end if;
  return v_event_id;
end;
$$;

create or replace function public.record_learning_recommendation_completion(
  p_recommendation_id uuid,
  p_submission_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_rec record;
  v_submission record;
  v_event_id uuid;
begin
  if v_uid is null then raise exception 'Authentication required.'; end if;
  select * into v_rec
    from public.learning_recommendations
   where id = p_recommendation_id and student_id = v_uid
   for update;
  if v_rec.id is null then raise exception 'Recommendation not found.'; end if;
  if v_rec.assessment_id is null then raise exception 'Recommendation has no linked activity.'; end if;
  if v_rec.status not in ('shown', 'started') then raise exception 'Invalid recommendation transition.'; end if;

  select * into v_submission
    from public.submissions
   where id = p_submission_id
     and student_id = v_uid
     and assessment_id = v_rec.assessment_id;
  if v_submission.id is null then
    raise exception 'Completion requires the student''s genuine submission for the linked activity.';
  end if;

  update public.learning_recommendations
     set status = 'completed', completed_at = now(), updated_at = now()
   where id = p_recommendation_id;

  insert into public.learning_recommendation_events
    (recommendation_id, student_id, event_type, assessment_id, submission_id,
     metadata)
  values
    (p_recommendation_id, v_uid, 'completed', v_rec.assessment_id, p_submission_id,
     jsonb_build_object('score', v_submission.score, 'total', v_submission.total))
  on conflict (recommendation_id, event_type) do nothing
  returning id into v_event_id;

  if v_event_id is null then
    select id into v_event_id from public.learning_recommendation_events
     where recommendation_id = p_recommendation_id and event_type = 'completed';
  end if;
  return v_event_id;
end;
$$;

revoke all on function public.refresh_learning_recommendations(jsonb) from public, anon;
revoke all on function public.record_learning_recommendation_event(uuid, text, jsonb) from public, anon;
revoke all on function public.record_learning_recommendation_completion(uuid, uuid) from public, anon;
grant execute on function public.refresh_learning_recommendations(jsonb) to authenticated;
grant execute on function public.record_learning_recommendation_event(uuid, text, jsonb) to authenticated;
grant execute on function public.record_learning_recommendation_completion(uuid, uuid) to authenticated;

comment on table public.learning_recommendations is
  'Phase 6 persisted learning recommendations. Evidence is aggregate-only; teacher raw evaluations and answer keys are never stored here.';
comment on table public.learning_recommendation_events is
  'Phase 6 recommendation lifecycle history. Generated by server-side RPCs, not direct client writes.';

-- NABTA-CANDIDATE-END: 202611010024_phase6_learning_recommendations.sql
-- NABTA-CANDIDATE-SOURCE: 202611010025_phase6_server_authorization.sql
-- NABTA-CANDIDATE-BEGIN: 202611010025_phase6_server_authorization.sql BYTES: 9240
-- Phase 6 Step 3 hardening — server-only recommendation generation.
--
-- The trusted server signs a short-lived, operation- and student-bound token.
-- The HMAC secret lives in Supabase Vault and in trusted server runtime only.
-- Students/teachers cannot mint a valid token; the refresh RPC rejects missing,
-- forged, expired, reused or cross-student authorizations.

drop function if exists public.refresh_learning_recommendations(jsonb);

create table public.learning_recommendation_authorizations (
  jti uuid primary key,
  student_id uuid not null references public.profiles (id) on delete cascade,
  operation text not null check (operation = 'refresh'),
  expires_at timestamptz not null,
  used_at timestamptz not null default now()
);

alter table public.learning_recommendation_authorizations enable row level security;
revoke all on table public.learning_recommendation_authorizations from anon, authenticated;

create or replace function public.learning_recommendation_authorization_valid(
  p_authorization text,
  p_student_id uuid,
  p_operation text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_secret text;
  v_payload text;
  v_signature text;
  v_expected text;
  v_json jsonb;
  v_jti uuid;
  v_expires_at timestamptz;
begin
  if p_authorization is null or length(p_authorization) < 20 then
    return false;
  end if;
  if p_student_id is null or p_operation <> 'refresh' then
    return false;
  end if;

  v_payload := split_part(p_authorization, '.', 1);
  v_signature := split_part(p_authorization, '.', 2);
  if v_payload = '' or v_signature = '' or position('.' in substr(v_payload, 1, length(v_payload))) > 0 then
    return false;
  end if;

  select decrypted_secret into v_secret
    from vault.decrypted_secrets
   where name = 'phase6_recommendation_signing_secret'
   limit 1;
  if v_secret is null or v_secret = '' then
    return false;
  end if;

  v_expected := encode(extensions.hmac(v_payload::bytea, v_secret::bytea, 'sha256'), 'hex');
  if v_signature <> v_expected then
    return false;
  end if;

  begin
    v_json := v_payload::jsonb;
  exception when others then
    return false;
  end;
  if jsonb_typeof(v_json) <> 'object' then
    return false;
  end if;
  if (v_json ->> 'studentId')::uuid is distinct from p_student_id then
    return false;
  end if;
  if (v_json ->> 'operation') is distinct from p_operation then
    return false;
  end if;
  begin
    v_jti := (v_json ->> 'jti')::uuid;
    v_expires_at := to_timestamp((v_json ->> 'exp')::double precision);
  exception when others then
    return false;
  end;
  if v_expires_at <= now() then
    return false;
  end if;

  insert into public.learning_recommendation_authorizations
    (jti, student_id, operation, expires_at)
  values (v_jti, p_student_id, p_operation, v_expires_at)
  on conflict (jti) do nothing;
  if not found then
    return false;
  end if;
  return true;
end;
$$;

create or replace function public.refresh_learning_recommendations(
  p_recommendations jsonb,
  p_authorization text
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_item jsonb;
  v_count integer := 0;
  v_assessment uuid;
  v_classroom uuid;
  v_lesson uuid;
  v_objective uuid;
  v_source text;
  v_rationale text;
  v_evidence jsonb;
  v_evidence_state text;
  v_comparable boolean;
  v_existing uuid;
  v_recent_dismissal boolean;
begin
  if v_uid is null then
    raise exception 'Authentication required.';
  end if;
  if not public.learning_recommendation_authorization_valid(p_authorization, v_uid, 'refresh') then
    raise exception 'Recommendation refresh requires trusted server authorization.';
  end if;
  if p_recommendations is null or jsonb_typeof(p_recommendations) <> 'array' then
    raise exception 'Recommendations must be a JSON array.';
  end if;
  if jsonb_array_length(p_recommendations) > 3 then
    raise exception 'At most three recommendations may be persisted.';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_uid::text, 0));

  update public.learning_recommendations r
     set status = 'superseded', updated_at = now()
   where r.student_id = v_uid
     and r.status in ('active', 'shown', 'started')
     and not exists (
       select 1
         from jsonb_array_elements(p_recommendations) candidate
        where (candidate ->> 'objectiveId')::uuid = r.objective_id
     );

  for v_item in select * from jsonb_array_elements(p_recommendations)
  loop
    if jsonb_typeof(v_item) <> 'object' then
      raise exception 'Each recommendation must be an object.';
    end if;
    begin
      v_assessment := nullif(v_item ->> 'assessmentId', '')::uuid;
      v_classroom := nullif(v_item ->> 'classroomId', '')::uuid;
      v_lesson := nullif(v_item ->> 'lessonId', '')::uuid;
      v_objective := nullif(v_item ->> 'objectiveId', '')::uuid;
    exception when others then
      raise exception 'Recommendation contains an invalid identifier.';
    end;
    v_source := coalesce(v_item ->> 'source', 'objective_gap');
    v_rationale := btrim(coalesce(v_item ->> 'rationale', ''));
    v_evidence := coalesce(v_item -> 'evidence', '{}'::jsonb);
    v_evidence_state := coalesce(v_item ->> 'evidenceState', 'insufficient');
    v_comparable := coalesce((v_item ->> 'comparable')::boolean, false);

    if v_assessment is null or v_classroom is null or v_lesson is null or v_objective is null then
      raise exception 'Recommendation is missing a required reference.';
    end if;
    if v_source not in ('objective_gap', 'phase5_followup', 'teacher') then
      raise exception 'Recommendation source is invalid.';
    end if;
    if char_length(v_rationale) < 10 or char_length(v_rationale) > 400 then
      raise exception 'Recommendation rationale is invalid.';
    end if;
    if v_evidence_state not in ('none', 'insufficient', 'usable') then
      raise exception 'Recommendation evidence state is invalid.';
    end if;
    if jsonb_typeof(v_evidence) <> 'object' then
      raise exception 'Recommendation evidence must be an object.';
    end if;
    if exists (
      select 1 from jsonb_object_keys(v_evidence) key
       where key not in ('answers', 'correct', 'accuracy', 'occasions', 'evidenceState')
    ) then
      raise exception 'Recommendation evidence contains unsupported fields.';
    end if;
    if not public.is_classroom_member(v_classroom) then
      raise exception 'Student is not a member of this classroom.';
    end if;
    if not exists (
      select 1 from public.lesson_assignments la
       where la.lesson_id = v_lesson and la.classroom_id = v_classroom
    ) then
      raise exception 'Lesson is not assigned to this classroom.';
    end if;
    if not exists (
      select 1 from public.lesson_objectives lo
       where lo.id = v_objective and lo.lesson_id = v_lesson
    ) then
      raise exception 'Objective does not belong to this lesson.';
    end if;
    if not exists (
      select 1 from public.assessments a
       where a.id = v_assessment
         and a.lesson_id = v_lesson
         and a.status = 'published'
         and a.kind in ('practice', 'challenge')
    ) then
      raise exception 'Recommended activity must be a published practice or challenge.';
    end if;

    select r.id into v_existing
      from public.learning_recommendations r
     where r.student_id = v_uid
       and r.objective_id = v_objective
       and r.status in ('active', 'shown', 'started')
     limit 1;

    select exists (
      select 1 from public.learning_recommendations r
       where r.student_id = v_uid
         and r.objective_id = v_objective
         and r.status = 'dismissed'
         and r.dismissed_at is not null
         and r.dismissed_at > now() - interval '14 days'
    ) into v_recent_dismissal;
    if v_recent_dismissal and v_existing is null then
      continue;
    end if;

    if v_existing is not null then
      update public.learning_recommendations
         set assessment_id = v_assessment,
             rationale = v_rationale,
             evidence = v_evidence,
             evidence_state = v_evidence_state,
             comparable = v_comparable,
             updated_at = now()
       where id = v_existing;
    else
      insert into public.learning_recommendations
        (student_id, classroom_id, lesson_id, objective_id, assessment_id,
         source, status, rationale, evidence, evidence_state, comparable)
      values
        (v_uid, v_classroom, v_lesson, v_objective, v_assessment,
         v_source, 'active', v_rationale, v_evidence, v_evidence_state, v_comparable);
    end if;
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

revoke all on function public.learning_recommendation_authorization_valid(text, uuid, text) from public, anon, authenticated;
revoke all on function public.refresh_learning_recommendations(jsonb, text) from public, anon, service_role;
grant execute on function public.refresh_learning_recommendations(jsonb, text) to authenticated;

comment on function public.refresh_learning_recommendations(jsonb, text) is
  'Server-only refresh: requires a short-lived HMAC token bound to auth.uid and refresh.';

-- NABTA-CANDIDATE-END: 202611010025_phase6_server_authorization.sql
-- NABTA-CANDIDATE-SOURCE: 202611010026_phase6_token_framing_fix.sql
-- NABTA-CANDIDATE-BEGIN: 202611010026_phase6_token_framing_fix.sql BYTES: 2359
-- Phase 6 Step 3 hardening follow-up — use a delimiter that cannot occur in the
-- signed JSON payload. The epoch value in the payload contains a decimal point,
-- so the original dot delimiter was unsafe.

create or replace function public.learning_recommendation_authorization_valid(
  p_authorization text,
  p_student_id uuid,
  p_operation text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_secret text;
  v_payload text;
  v_signature text;
  v_expected text;
  v_json jsonb;
  v_jti uuid;
  v_expires_at timestamptz;
begin
  if p_authorization is null or length(p_authorization) < 20 then
    return false;
  end if;
  if p_student_id is null or p_operation <> 'refresh' then
    return false;
  end if;

  v_payload := split_part(p_authorization, '|', 1);
  v_signature := split_part(p_authorization, '|', 2);
  if v_payload = '' or v_signature = '' or position('|' in substr(v_payload, 1, length(v_payload))) > 0 then
    return false;
  end if;

  select decrypted_secret into v_secret
    from vault.decrypted_secrets
   where name = 'phase6_recommendation_signing_secret'
   limit 1;
  if v_secret is null or v_secret = '' then
    return false;
  end if;

  v_expected := encode(extensions.hmac(v_payload::bytea, v_secret::bytea, 'sha256'), 'hex');
  if v_signature <> v_expected then
    return false;
  end if;

  begin
    v_json := v_payload::jsonb;
  exception when others then
    return false;
  end;
  if jsonb_typeof(v_json) <> 'object' then
    return false;
  end if;
  if (v_json ->> 'studentId')::uuid is distinct from p_student_id then
    return false;
  end if;
  if (v_json ->> 'operation') is distinct from p_operation then
    return false;
  end if;
  begin
    v_jti := (v_json ->> 'jti')::uuid;
    v_expires_at := to_timestamp((v_json ->> 'exp')::double precision);
  exception when others then
    return false;
  end;
  if v_expires_at <= now() then
    return false;
  end if;

  insert into public.learning_recommendation_authorizations
    (jti, student_id, operation, expires_at)
  values (v_jti, p_student_id, p_operation, v_expires_at)
  on conflict (jti) do nothing;
  if not found then
    return false;
  end if;
  return true;
end;
$$;

revoke all on function public.learning_recommendation_authorization_valid(text, uuid, text) from public, anon, authenticated;

-- NABTA-CANDIDATE-END: 202611010026_phase6_token_framing_fix.sql
-- NABTA-CANDIDATE-SOURCE: 202611010027_phase6_student_improvement_projection.sql
-- NABTA-CANDIDATE-BEGIN: 202611010027_phase6_student_improvement_projection.sql BYTES: 1798
-- Phase 6 Step 4 — student-safe Phase 5 improvement projection.
-- Teacher-only intervention_evaluations remain protected; this function exposes
-- only the authenticated student's own comparable objective verdicts.

create or replace function public.student_improvement_signals()
returns table (
  objective_id uuid,
  comparable boolean,
  verdict text,
  delta_points numeric,
  evaluated_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select distinct on (signals.objective_id)
    signals.objective_id,
    true as comparable,
    signals.verdict,
    signals.delta_points,
    signals.evaluated_at
  from (
    select
      (objective ->> 'objectiveId')::uuid as objective_id,
      objective ->> 'verdict' as verdict,
      nullif(objective ->> 'deltaPoints', '')::numeric as delta_points,
      evaluation.created_at as evaluated_at
    from public.intervention_evaluations evaluation
    join public.interventions intervention on intervention.id = evaluation.intervention_id
    cross join lateral jsonb_array_elements(
      coalesce(evaluation.evidence -> 'objectives', '[]'::jsonb)
    ) objective
    where intervention.student_id = auth.uid()
      and evaluation.scope = 'student'
      and evaluation.comparable = true
      and objective ->> 'objectiveId' is not null
      and objective ->> 'verdict' in ('improved', 'lower', 'unchanged')
  ) signals
  order by signals.objective_id, signals.evaluated_at desc
$$;

revoke all on function public.student_improvement_signals() from public, anon;
grant execute on function public.student_improvement_signals() to authenticated;

comment on function public.student_improvement_signals() is
  'Student-safe projection of comparable Phase 5 objective verdicts for the authenticated student only.';

-- NABTA-CANDIDATE-END: 202611010027_phase6_student_improvement_projection.sql
-- NABTA-CANDIDATE-SOURCE: 202611010028_phase6_scoped_refresh.sql
-- NABTA-CANDIDATE-BEGIN: 202611010028_phase6_scoped_refresh.sql BYTES: 6690
-- Phase 6 Step 4 — allow a refresh to be scoped to one authorized classroom.
-- A scoped refresh must not supersede active recommendations in other classrooms.

drop function public.refresh_learning_recommendations(jsonb, text);

create or replace function public.refresh_learning_recommendations(
  p_recommendations jsonb,
  p_authorization text,
  p_classroom_id uuid default null
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_item jsonb;
  v_count integer := 0;
  v_assessment uuid;
  v_classroom uuid;
  v_lesson uuid;
  v_objective uuid;
  v_source text;
  v_rationale text;
  v_evidence jsonb;
  v_evidence_state text;
  v_comparable boolean;
  v_existing uuid;
  v_recent_dismissal boolean;
begin
  if v_uid is null then
    raise exception 'Authentication required.';
  end if;
  if not public.learning_recommendation_authorization_valid(p_authorization, v_uid, 'refresh') then
    raise exception 'Recommendation refresh requires trusted server authorization.';
  end if;
  if p_classroom_id is not null and not public.is_classroom_member(p_classroom_id) then
    raise exception 'Classroom is not available to this student.';
  end if;
  if p_recommendations is null or jsonb_typeof(p_recommendations) <> 'array' then
    raise exception 'Recommendations must be a JSON array.';
  end if;
  if jsonb_array_length(p_recommendations) > 3 then
    raise exception 'At most three recommendations may be persisted.';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_uid::text, 0));

  update public.learning_recommendations r
     set status = 'superseded', updated_at = now()
   where r.student_id = v_uid
     and r.status in ('active', 'shown', 'started')
     and (p_classroom_id is null or r.classroom_id = p_classroom_id)
     and not exists (
       select 1
         from jsonb_array_elements(p_recommendations) candidate
        where (candidate ->> 'objectiveId')::uuid = r.objective_id
     );

  for v_item in select * from jsonb_array_elements(p_recommendations)
  loop
    if jsonb_typeof(v_item) <> 'object' then
      raise exception 'Each recommendation must be an object.';
    end if;
    begin
      v_assessment := nullif(v_item ->> 'assessmentId', '')::uuid;
      v_classroom := nullif(v_item ->> 'classroomId', '')::uuid;
      v_lesson := nullif(v_item ->> 'lessonId', '')::uuid;
      v_objective := nullif(v_item ->> 'objectiveId', '')::uuid;
    exception when others then
      raise exception 'Recommendation contains an invalid identifier.';
    end;
    v_source := coalesce(v_item ->> 'source', 'objective_gap');
    v_rationale := btrim(coalesce(v_item ->> 'rationale', ''));
    v_evidence := coalesce(v_item -> 'evidence', '{}'::jsonb);
    v_evidence_state := coalesce(v_item ->> 'evidenceState', 'insufficient');
    v_comparable := coalesce((v_item ->> 'comparable')::boolean, false);

    if v_assessment is null or v_classroom is null or v_lesson is null or v_objective is null then
      raise exception 'Recommendation is missing a required reference.';
    end if;
    if p_classroom_id is not null and v_classroom is distinct from p_classroom_id then
      raise exception 'Recommendation classroom is outside the requested scope.';
    end if;
    if v_source not in ('objective_gap', 'phase5_followup', 'teacher') then
      raise exception 'Recommendation source is invalid.';
    end if;
    if char_length(v_rationale) < 10 or char_length(v_rationale) > 400 then
      raise exception 'Recommendation rationale is invalid.';
    end if;
    if v_evidence_state not in ('none', 'insufficient', 'usable') then
      raise exception 'Recommendation evidence state is invalid.';
    end if;
    if jsonb_typeof(v_evidence) <> 'object' then
      raise exception 'Recommendation evidence must be an object.';
    end if;
    if exists (
      select 1 from jsonb_object_keys(v_evidence) key
       where key not in ('answers', 'correct', 'accuracy', 'occasions', 'evidenceState')
    ) then
      raise exception 'Recommendation evidence contains unsupported fields.';
    end if;
    if not public.is_classroom_member(v_classroom) then
      raise exception 'Student is not a member of this classroom.';
    end if;
    if not exists (
      select 1 from public.lesson_assignments la
       where la.lesson_id = v_lesson and la.classroom_id = v_classroom
    ) then
      raise exception 'Lesson is not assigned to this classroom.';
    end if;
    if not exists (
      select 1 from public.lesson_objectives lo
       where lo.id = v_objective and lo.lesson_id = v_lesson
    ) then
      raise exception 'Objective does not belong to this lesson.';
    end if;
    if not exists (
      select 1 from public.assessments a
       where a.id = v_assessment
         and a.lesson_id = v_lesson
         and a.status = 'published'
         and a.kind in ('practice', 'challenge')
    ) then
      raise exception 'Recommended activity must be a published practice or challenge.';
    end if;

    select r.id into v_existing
      from public.learning_recommendations r
     where r.student_id = v_uid
       and r.objective_id = v_objective
       and r.status in ('active', 'shown', 'started')
     limit 1;

    select exists (
      select 1 from public.learning_recommendations r
       where r.student_id = v_uid
         and r.objective_id = v_objective
         and r.status = 'dismissed'
         and r.dismissed_at is not null
         and r.dismissed_at > now() - interval '14 days'
    ) into v_recent_dismissal;
    if v_recent_dismissal and v_existing is null then
      continue;
    end if;

    if v_existing is not null then
      update public.learning_recommendations
         set assessment_id = v_assessment,
             rationale = v_rationale,
             evidence = v_evidence,
             evidence_state = v_evidence_state,
             comparable = v_comparable,
             updated_at = now()
       where id = v_existing;
    else
      insert into public.learning_recommendations
        (student_id, classroom_id, lesson_id, objective_id, assessment_id,
         source, status, rationale, evidence, evidence_state, comparable)
      values
        (v_uid, v_classroom, v_lesson, v_objective, v_assessment,
         v_source, 'active', v_rationale, v_evidence, v_evidence_state, v_comparable);
    end if;
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

revoke all on function public.refresh_learning_recommendations(jsonb, text, uuid) from public, anon, service_role;
grant execute on function public.refresh_learning_recommendations(jsonb, text, uuid) to authenticated;

-- NABTA-CANDIDATE-END: 202611010028_phase6_scoped_refresh.sql
-- NABTA-CANDIDATE-PHASE: PHASE 4 - XP SETTLEMENT AND CHAPTERS (0029-0032)
-- NABTA-CANDIDATE-SOURCE: 202611010029_phase7_xp_settlement.sql
-- NABTA-CANDIDATE-BEGIN: 202611010029_phase7_xp_settlement.sql BYTES: 21492
-- NABTA Phase 7 — canonical competition XP settlement.
--
-- Competition awards remain the entitlement/audit source. xp_transactions is the
-- canonical ledger. profiles.xp is a materialized balance.
--
-- This migration does not backfill any historical award and does not alter any
-- existing XP balance.

-- ---------------------------------------------------------------------------
-- 1. Ledger columns
-- ---------------------------------------------------------------------------
alter table public.xp_transactions
  add column entry_type text not null default 'credit',
  add column reversal_of uuid null,
  add column competition_award_id uuid null;

-- Existing assessment rows are credits with no competition association.
-- The default is retained because submit_challenge() writes assessment XP without
-- specifying entry_type.

alter table public.xp_transactions
  drop constraint xp_transactions_source_type_check;

alter table public.xp_transactions
  add constraint xp_transactions_source_type_check
  check (source_type in (
    'assessment',
    'competition_award',
    'competition_award_reversal'
  ));

alter table public.xp_transactions
  add constraint xp_transactions_entry_type_check
  check (entry_type in ('credit', 'debit'));

alter table public.xp_transactions
  add constraint xp_transactions_competition_shape_check
  check (
    (
      source_type = 'assessment'
      and entry_type = 'credit'
      and reversal_of is null
      and competition_award_id is null
    )
    or
    (
      source_type = 'competition_award'
      and entry_type = 'credit'
      and reversal_of is null
      and competition_award_id is not null
    )
    or
    (
      source_type = 'competition_award_reversal'
      and entry_type = 'debit'
      and reversal_of is not null
      and competition_award_id is not null
    )
  );

alter table public.xp_transactions
  add constraint xp_transactions_competition_source_id_check
  check (
    competition_award_id is null
    or source_id = competition_award_id
  );

-- ---------------------------------------------------------------------------
-- 2. Award eligibility
-- ---------------------------------------------------------------------------
alter table public.competition_awards
  add column settlement_eligible boolean not null default false;

-- Existing awards (including the five historical active awards) remain false.
-- Only newly-created XP awards are eligible. Marks awards are never eligible.

alter table public.competition_awards
  add constraint competition_awards_id_student_key
  unique (id, student_id);

-- ---------------------------------------------------------------------------
-- 3. Award association foreign keys
-- ---------------------------------------------------------------------------
-- Composite FK also proves that the ledger row's student matches the award.
alter table public.xp_transactions
  add constraint xp_transactions_competition_award_fkey
  foreign key (competition_award_id, student_id)
  references public.competition_awards(id, student_id)
  on delete restrict;

alter table public.xp_transactions
  add constraint xp_transactions_reversal_of_fkey
  foreign key (reversal_of)
  references public.xp_transactions(id)
  on delete restrict;

-- Reversal must point to a transaction for the same award and student.
alter table public.xp_transactions
  add constraint xp_transactions_id_award_student_key
  unique (id, competition_award_id, student_id);

alter table public.xp_transactions
  add constraint xp_transactions_reversal_link_fkey
  foreign key (reversal_of, competition_award_id, student_id)
  references public.xp_transactions(id, competition_award_id, student_id)
  on delete restrict;

-- ---------------------------------------------------------------------------
-- 4. Indexes
-- ---------------------------------------------------------------------------
create unique index xp_transactions_award_entry_key
  on public.xp_transactions (competition_award_id, entry_type)
  where competition_award_id is not null;

create unique index xp_transactions_reversal_of_key
  on public.xp_transactions (reversal_of)
  where reversal_of is not null;

create index xp_transactions_competition_award_idx
  on public.xp_transactions (competition_award_id)
  where competition_award_id is not null;

-- ---------------------------------------------------------------------------
-- 5. New awards are settlement eligible; historical awards are not.
-- ---------------------------------------------------------------------------
create or replace function public.award_competition_xp(
  p_competition_id uuid
) returns table (awarded_student_id uuid, award_kind text, inserted boolean)
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_c public.competitions;
  v_owner uuid;
  r record;
  v_ins boolean;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;

  select cl.teacher_id into v_owner
    from public.classrooms cl
    join public.competitions c on c.classroom_id = cl.id
   where c.id = p_competition_id
   for share of cl;
  if v_owner is distinct from v_uid then raise exception 'not authorized for this classroom'; end if;

  select c.* into v_c from public.competitions c where c.id = p_competition_id for update;
  if not found then raise exception 'competition not found'; end if;

  if v_c.status <> 'closed' or v_c.active_revision < 1 then
    raise exception 'competition must be closed with a completed revision';
  end if;
  if clock_timestamp() < v_c.closes_at then
    raise exception 'rewards unlock at the scheduled closing time (%)', v_c.closes_at;
  end if;
  if v_c.xp_reward <= 0 and v_c.participation_xp <= 0 then
    raise exception 'no XP reward configured';
  end if;

  for r in select * from public.competition_results
            where competition_id = p_competition_id and revision = v_c.active_revision
            order by ord
  loop
    if v_c.participation_xp > 0 then
      insert into public.competition_awards
        (competition_id, results_revision, student_id, kind, amount, is_winner, awarded_by, settlement_eligible)
      values (p_competition_id, v_c.active_revision, r.student_id, 'xp_participation',
              v_c.participation_xp, r.is_winner, v_uid, true)
      on conflict (competition_id, student_id, kind) where voided_at is null do nothing;
      v_ins := found;
      awarded_student_id := r.student_id; award_kind := 'xp_participation'; inserted := v_ins;
      return next;
    end if;

    if r.is_winner and v_c.xp_reward > 0 then
      insert into public.competition_awards
        (competition_id, results_revision, student_id, kind, amount, is_winner, awarded_by, settlement_eligible)
      values (p_competition_id, v_c.active_revision, r.student_id, 'xp_winner',
              v_c.xp_reward, true, v_uid, true)
      on conflict (competition_id, student_id, kind) where voided_at is null do nothing;
      v_ins := found;
      awarded_student_id := r.student_id; award_kind := 'xp_winner'; inserted := v_ins;
      return next;
    end if;
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 6. Settlement RPC
-- ---------------------------------------------------------------------------
create or replace function public.settle_competition_awards(
  p_competition_id uuid
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_c public.competitions;
  v_owner uuid;
  v_revision public.competition_result_revisions;
  v_award public.competition_awards;
  v_credit public.xp_transactions;
  v_profile public.profiles;
  v_students uuid[] := array[]::uuid[];
  v_student uuid;
  v_credit_count integer;
  v_debit_count integer;
  v_settled integer := 0;
  v_skipped integer := 0;
  v_net integer;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;

  -- Lock classroom and prove ownership before any competition state is read.
  select cl.teacher_id into v_owner
    from public.classrooms cl
    join public.competitions c on c.classroom_id = cl.id
   where c.id = p_competition_id
   for share of cl;
  if not found then raise exception 'competition not found'; end if;
  if v_owner is distinct from v_uid then raise exception 'not authorized for this classroom'; end if;

  select c.* into v_c
    from public.competitions c
   where c.id = p_competition_id
   for update;
  if not found then raise exception 'competition not found'; end if;
  if v_c.status <> 'closed' then raise exception 'competition must be closed'; end if;
  if v_c.active_revision < 1 then raise exception 'no completed revision exists'; end if;
  if clock_timestamp() < v_c.closes_at then
    raise exception 'rewards unlock at the scheduled closing time (%)', v_c.closes_at;
  end if;

  select r.* into v_revision
    from public.competition_result_revisions r
   where r.competition_id = p_competition_id
     and r.revision = v_c.active_revision
     and r.is_complete
   for share;
  if not found then raise exception 'active revision is not complete'; end if;

  -- Lock every eligible award deterministically before touching profiles.
  for v_award in
    select a.*
      from public.competition_awards a
     where a.competition_id = p_competition_id
       and a.results_revision = v_c.active_revision
       and a.voided_at is null
       and a.settlement_eligible
       and a.kind in ('xp_winner', 'xp_participation')
     order by a.student_id, a.id
     for update
  loop
    if not (v_award.student_id = any(v_students)) then
      v_students := array_append(v_students, v_award.student_id);
    end if;
  end loop;

  -- Sort students and lock their profiles in deterministic order.
  select array_agg(x order by x) into v_students
    from unnest(v_students) x;

  if v_students is not null then
    foreach v_student in array v_students loop
      select p.* into v_profile
        from public.profiles p
       where p.id = v_student
       for update;
      if not found then raise exception 'student profile not found'; end if;

      select coalesce(sum(case when entry_type = 'credit' then amount else -amount end), 0)::integer
        into v_net
        from public.xp_transactions
       where student_id = v_student;

      if v_net <> v_profile.xp then
        raise exception 'profile/ledger drift for student %', v_student;
      end if;
    end loop;
  end if;

  -- Preflight every award before any ledger insert or profile update.
  for v_award in
    select a.*
      from public.competition_awards a
     where a.competition_id = p_competition_id
       and a.results_revision = v_c.active_revision
       and a.voided_at is null
       and a.settlement_eligible
       and a.kind in ('xp_winner', 'xp_participation')
     order by a.student_id, a.id
     for update
  loop
    if v_award.amount is null
       or v_award.amount <= 0
       or v_award.amount > 500
       or v_award.amount <> trunc(v_award.amount) then
      raise exception 'invalid competition award amount for award %', v_award.id;
    end if;

    -- Any row with an award source ID but no association is corrupt.
    if exists (
      select 1 from public.xp_transactions t
       where t.source_id = v_award.id
         and t.source_type in ('competition_award', 'competition_award_reversal')
         and t.competition_award_id is null
    ) then
      raise exception 'unassociated competition ledger row for award %', v_award.id;
    end if;

    select
      count(*) filter (where entry_type = 'credit'),
      count(*) filter (where entry_type = 'debit')
      into v_credit_count, v_debit_count
      from public.xp_transactions
     where competition_award_id = v_award.id;

    if v_credit_count > 1 or v_debit_count > 1 then
      raise exception 'multiple competition ledger rows for award %', v_award.id;
    end if;

    if v_credit_count = 1 then
      select t.* into strict v_credit
        from public.xp_transactions t
       where t.competition_award_id = v_award.id
         and t.entry_type = 'credit'
       for update;
      if v_credit.student_id <> v_award.student_id
         or v_credit.source_id <> v_award.id
         or v_credit.source_type <> 'competition_award'
         or v_credit.reversal_of is not null
         or v_credit.amount <> v_award.amount then
        raise exception 'settlement credit does not match award %', v_award.id;
      end if;
      if v_debit_count > 0 then
        raise exception 'award % is already reversed', v_award.id;
      end if;
    elsif v_debit_count > 0 then
      raise exception 'orphan reversal for award %', v_award.id;
    end if;
  end loop;

  -- Apply settlement. Existing valid credits are idempotent retries.
  for v_award in
    select a.*
      from public.competition_awards a
     where a.competition_id = p_competition_id
       and a.results_revision = v_c.active_revision
       and a.voided_at is null
       and a.settlement_eligible
       and a.kind in ('xp_winner', 'xp_participation')
     order by a.student_id, a.id
  loop
    select count(*) into v_credit_count
      from public.xp_transactions
     where competition_award_id = v_award.id
       and entry_type = 'credit';

    if v_credit_count = 1 then
      v_skipped := v_skipped + 1;
      continue;
    end if;

    insert into public.xp_transactions (
      student_id, amount, reason, source_type, source_id,
      entry_type, reversal_of, competition_award_id
    ) values (
      v_award.student_id, v_award.amount::integer, 'Competition reward',
      'competition_award', v_award.id, 'credit', null, v_award.id
    )
    on conflict (student_id, source_type, source_id) do nothing;

    if found then
      v_settled := v_settled + 1;
      update public.profiles
         set xp = xp + v_award.amount::integer,
             level = public.level_for_xp(xp + v_award.amount::integer)
       where id = v_award.student_id;
    else
      -- A conflict appeared after preflight: only an exact valid credit is safe.
      select t.* into v_credit
        from public.xp_transactions t
       where t.student_id = v_award.student_id
         and t.source_type = 'competition_award'
         and t.source_id = v_award.id
         and t.entry_type = 'credit'
         and t.reversal_of is null
         and t.competition_award_id = v_award.id
       for update;
      if not found
         or v_credit.amount <> v_award.amount
         or exists (
           select 1 from public.xp_transactions d
            where d.reversal_of = v_credit.id
         ) then
        raise exception 'conflicting settlement credit for award %', v_award.id;
      end if;
      v_skipped := v_skipped + 1;
    end if;
  end loop;

  return jsonb_build_object(
    'settled', v_settled,
    'skipped', v_skipped
  );
end $$;

-- ---------------------------------------------------------------------------
-- 7. Void/reversal RPC
-- ---------------------------------------------------------------------------
create or replace function public.void_competition_award(
  p_award_id uuid,
  p_reason text
) returns void
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_a public.competition_awards;
  v_c public.competitions;
  v_owner uuid;
  v_credit public.xp_transactions;
  v_profile public.profiles;
  v_credit_count integer;
  v_debit_count integer;
  v_net integer;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;

  -- Classroom lock before competition, matching close/award/rebuild/settlement.
  select cl.teacher_id into v_owner
    from public.classrooms cl
    join public.competitions c on c.classroom_id = cl.id
    join public.competition_awards a on a.competition_id = c.id
   where a.id = p_award_id
   for share of cl;
  if not found then raise exception 'award not found'; end if;
  if v_owner is distinct from v_uid then raise exception 'not authorized for this classroom'; end if;

  select c.* into v_c
    from public.competitions c
   where c.id = (select competition_id from public.competition_awards where id = p_award_id)
   for update;
  if not found then raise exception 'award not found'; end if;

  select a.* into v_a
    from public.competition_awards a
   where a.id = p_award_id
   for update;
  if not found then raise exception 'award not found'; end if;
  if v_a.voided_at is not null then raise exception 'award is already voided'; end if;
  if p_reason is null or char_length(trim(p_reason)) < 5 then
    raise exception 'a reason is required to void an award';
  end if;

  -- Detect any ledger row associated with this award through either identity path.
  if exists (
    select 1 from public.xp_transactions t
     where t.source_id = v_a.id
       and t.source_type in ('competition_award', 'competition_award_reversal')
       and t.competition_award_id is null
  ) then
    raise exception 'unassociated competition ledger row for award %', v_a.id;
  end if;

  select
    count(*) filter (where entry_type = 'credit'),
    count(*) filter (where entry_type = 'debit')
    into v_credit_count, v_debit_count
    from public.xp_transactions
   where competition_award_id = v_a.id;

  if v_credit_count > 1 or v_debit_count > 1 then
    raise exception 'multiple competition ledger rows for award %', v_a.id;
  end if;

  if v_credit_count = 0 then
    if v_debit_count > 0 then
      raise exception 'orphan reversal for award %', v_a.id;
    end if;
    update public.competition_awards
       set voided_at = now(), voided_by = v_uid, void_reason = trim(p_reason)
     where id = p_award_id;
    return;
  end if;

  select t.* into strict v_credit
    from public.xp_transactions t
   where t.competition_award_id = v_a.id
     and t.source_type = 'competition_award'
     and t.source_id = v_a.id
     and t.student_id = v_a.student_id
     and t.entry_type = 'credit'
     and t.reversal_of is null
   for update;

  if v_credit.amount <> v_a.amount then
    raise exception 'settlement amount does not match award';
  end if;

  if exists (
    select 1 from public.xp_transactions t
     where t.reversal_of = v_credit.id
        or (t.source_type = 'competition_award_reversal' and t.source_id = v_a.id)
  ) then
    raise exception 'award is already reversed';
  end if;

  select p.* into v_profile
    from public.profiles p
   where p.id = v_a.student_id
   for update;
  if not found then raise exception 'student profile not found'; end if;

  select coalesce(sum(case when entry_type = 'credit' then amount else -amount end), 0)::integer
    into v_net
    from public.xp_transactions
   where student_id = v_a.student_id;

  if v_net <> v_profile.xp then
    raise exception 'profile/ledger drift prevents reversal';
  end if;
  if v_profile.xp < v_credit.amount then
    raise exception 'reversal would make profile XP negative';
  end if;

  insert into public.xp_transactions (
    student_id, amount, reason, source_type, source_id,
    entry_type, reversal_of, competition_award_id
  ) values (
    v_a.student_id, v_credit.amount, 'Competition reward reversed',
    'competition_award_reversal', v_a.id, 'debit', v_credit.id, v_a.id
  )
  on conflict (student_id, source_type, source_id) do nothing;

  if not found then
    raise exception 'award is already reversed';
  end if;

  update public.profiles
     set xp = xp - v_credit.amount,
         level = public.level_for_xp(xp - v_credit.amount)
   where id = v_a.student_id;

  update public.competition_awards
     set voided_at = now(), voided_by = v_uid, void_reason = trim(p_reason)
   where id = p_award_id;
end $$;

-- Read-only settlement status for the owning teacher or an affected student.
create or replace function public.competition_award_settlement_state(
  p_competition_id uuid
) returns table (award_id uuid, settled boolean, reversed boolean)
language plpgsql stable security definer set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_is_teacher boolean := false;
  v_is_member boolean := false;
begin
  if v_uid is null then return; end if;

  select exists (
    select 1 from public.classrooms cl
     join public.competitions c on c.classroom_id = cl.id
     where c.id = p_competition_id and cl.teacher_id = v_uid
  ) into v_is_teacher;

  select exists (
    select 1 from public.classroom_memberships m
     join public.competitions c on c.classroom_id = m.classroom_id
     where c.id = p_competition_id and m.student_id = v_uid
  ) into v_is_member;

  if not (v_is_teacher or v_is_member) then return; end if;

  return query
  select a.id,
         exists (
           select 1 from public.xp_transactions t
            where t.competition_award_id = a.id and t.entry_type = 'credit'
         ),
         exists (
           select 1 from public.xp_transactions t
            where t.competition_award_id = a.id and t.entry_type = 'debit'
         )
    from public.competition_awards a
   where a.competition_id = p_competition_id
     and (v_is_teacher or a.student_id = v_uid);
end $$;

revoke all on function public.competition_award_settlement_state(uuid) from public, anon;
grant execute on function public.competition_award_settlement_state(uuid) to authenticated, service_role;
revoke all on function public.settle_competition_awards(uuid) from public, anon;
grant execute on function public.settle_competition_awards(uuid) to authenticated, service_role;

-- NABTA-CANDIDATE-END: 202611010029_phase7_xp_settlement.sql
-- NABTA-CANDIDATE-SOURCE: 202611010030_phase7_reversal_integrity.sql
-- NABTA-CANDIDATE-BEGIN: 202611010030_phase7_reversal_integrity.sql BYTES: 1857
-- Phase 7 follow-up: enforce that a competition reversal references exactly one
-- matching original credit. This closes the direct-SQL amount-mismatch gap found
-- by the final integrity review.
--
-- Additive only. No historical XP or award is changed.

create or replace function public.xp_transactions_reversal_guard()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_credit public.xp_transactions;
begin
  if new.source_type <> 'competition_award_reversal' then
    return new;
  end if;

  if new.reversal_of is null then
    raise exception 'competition reversal requires an original credit';
  end if;

  select t.* into v_credit
    from public.xp_transactions t
   where t.id = new.reversal_of
   for share;

  if not found then
    raise exception 'competition reversal original credit not found';
  end if;

  if v_credit.source_type <> 'competition_award'
     or v_credit.entry_type <> 'credit'
     or v_credit.reversal_of is not null then
    raise exception 'competition reversal must reference an original credit';
  end if;

  if new.student_id <> v_credit.student_id
     or new.competition_award_id is distinct from v_credit.competition_award_id
     or new.source_id <> v_credit.source_id
     or new.amount <> v_credit.amount then
    raise exception 'competition reversal does not match its original credit';
  end if;

  if exists (
    select 1
      from public.xp_transactions t
     where t.reversal_of = v_credit.id
       and t.id <> new.id
  ) then
    raise exception 'original credit is already reversed';
  end if;

  return new;
end $$;

drop trigger if exists xp_transactions_reversal_guard_trg on public.xp_transactions;
create trigger xp_transactions_reversal_guard_trg
before insert on public.xp_transactions
for each row execute function public.xp_transactions_reversal_guard();

-- NABTA-CANDIDATE-END: 202611010030_phase7_reversal_integrity.sql
-- NABTA-CANDIDATE-SOURCE: 202611010031_chapters.sql
-- NABTA-CANDIDATE-BEGIN: 202611010031_chapters.sql BYTES: 3523
-- Academic chapter organization. Additive only: existing lessons, assignments,
-- progress, submissions, and XP history are untouched. XP rules are intentionally
-- not changed in this migration.

create table public.chapters (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles (id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 120),
  description text not null default '' check (char_length(description) <= 1000),
  xp_target integer not null default 100 check (xp_target between 50 and 500),
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index chapters_teacher_position_idx
  on public.chapters (teacher_id, position, created_at);

create table public.chapter_lessons (
  chapter_id uuid not null references public.chapters (id) on delete cascade,
  lesson_id uuid not null references public.lessons (id) on delete cascade,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  primary key (chapter_id, lesson_id)
);

create index chapter_lessons_chapter_position_idx
  on public.chapter_lessons (chapter_id, position, created_at);
create index chapter_lessons_lesson_idx
  on public.chapter_lessons (lesson_id);

create or replace function public.is_chapter_visible(p_chapter_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.chapter_lessons cl
    join public.lesson_assignments la on la.lesson_id = cl.lesson_id
    join public.classroom_memberships m on m.classroom_id = la.classroom_id
    where cl.chapter_id = p_chapter_id
      and m.student_id = auth.uid()
  );
$$;

revoke all on function public.is_chapter_visible(uuid) from public, anon;
grant execute on function public.is_chapter_visible(uuid) to authenticated;

alter table public.chapters enable row level security;
alter table public.chapter_lessons enable row level security;

grant select, insert, update, delete on public.chapters to authenticated;
grant select, insert, update, delete on public.chapter_lessons to authenticated;

create policy "Teachers manage their own chapters"
on public.chapters for all to authenticated
using (teacher_id = (select auth.uid()))
with check (teacher_id = (select auth.uid()));

create policy "Teachers manage their own chapter lessons"
on public.chapter_lessons for all to authenticated
using (
  exists (
    select 1 from public.chapters c
    where c.id = chapter_id and c.teacher_id = (select auth.uid())
  )
  and exists (
    select 1 from public.lessons l
    where l.id = lesson_id and l.teacher_id = (select auth.uid())
  )
)
with check (
  exists (
    select 1 from public.chapters c
    where c.id = chapter_id and c.teacher_id = (select auth.uid())
  )
  and exists (
    select 1 from public.lessons l
    where l.id = lesson_id and l.teacher_id = (select auth.uid())
  )
);

create policy "Students read chapters for assigned lessons"
on public.chapters for select to authenticated
using (public.is_chapter_visible(id));

create policy "Students read assigned chapter lessons"
on public.chapter_lessons for select to authenticated
using (
  exists (
    select 1
    from public.lesson_assignments la
    join public.classroom_memberships m on m.classroom_id = la.classroom_id
    where la.lesson_id = chapter_lessons.lesson_id
      and m.student_id = (select auth.uid())
  )
);

-- NABTA-CANDIDATE-END: 202611010031_chapters.sql
-- NABTA-CANDIDATE-SOURCE: 202611010032_chapter_lesson_uniqueness.sql
-- NABTA-CANDIDATE-BEGIN: 202611010032_chapter_lesson_uniqueness.sql BYTES: 2073
-- One lesson may belong to at most one chapter. Preflight audit confirmed no duplicates.
-- Additive data-integrity migration only; lessons, assignments, progress, submissions and
-- XP history are untouched.

alter table public.chapter_lessons
  add constraint chapter_lessons_lesson_id_key unique (lesson_id);

-- Atomically move an existing owned lesson into an owned chapter. The delete and insert
-- share one function transaction, so a failed insert restores the original relationship.
create or replace function public.move_lesson_to_chapter(
  p_chapter_id uuid,
  p_lesson_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_teacher uuid := auth.uid();
  v_position integer;
begin
  if v_teacher is null then
    raise exception 'You need to be signed in.';
  end if;

  if not exists (
    select 1 from public.profiles p
    where p.id = v_teacher and p.role = 'teacher'
  ) then
    raise exception 'Only teachers can organize chapters.';
  end if;

  perform 1
  from public.chapters c
  where c.id = p_chapter_id and c.teacher_id = v_teacher
  for update;
  if not found then
    raise exception 'That chapter is not yours to edit.';
  end if;

  if not exists (
    select 1 from public.lessons l
    where l.id = p_lesson_id and l.teacher_id = v_teacher
  ) then
    raise exception 'That lesson is not yours to organize.';
  end if;

  -- Serialize moves for this lesson; the unique constraint remains the final guard.
  perform 1 from public.chapter_lessons cl where cl.lesson_id = p_lesson_id for update;

  select coalesce(max(cl.position) + 1, 0)
  into v_position
  from public.chapter_lessons cl
  where cl.chapter_id = p_chapter_id;

  delete from public.chapter_lessons where lesson_id = p_lesson_id;

  insert into public.chapter_lessons (chapter_id, lesson_id, position)
  values (p_chapter_id, p_lesson_id, v_position);
end;
$$;

revoke all on function public.move_lesson_to_chapter(uuid, uuid) from public, anon;
grant execute on function public.move_lesson_to_chapter(uuid, uuid) to authenticated;

-- NABTA-CANDIDATE-END: 202611010032_chapter_lesson_uniqueness.sql
-- NABTA-CANDIDATE-PHASE: PHASE 5 - ECONOMY (0033-0039)
-- NABTA-CANDIDATE-SOURCE: 202611010033_phase8_economy_schema.sql
-- NABTA-CANDIDATE-BEGIN: 202611010033_phase8_economy_schema.sql BYTES: 33912
-- Phase 8 schema-only local/staging implementation.
-- GATE-1 authorized under D5-B: no activation timestamp, no wallet funding,
-- no purchases, no catalogue, no public submit_challenge cutover.

begin;

-- 1. Exact assessment submission linkage.
alter table public.xp_transactions
  add column assessment_submission_id uuid null;

alter table public.xp_transactions
  add constraint xp_transactions_assessment_submission_fkey
  foreign key (assessment_submission_id) references public.submissions(id) on delete restrict;

alter table public.submissions
  add constraint submissions_id_assessment_student_key
  unique (id, assessment_id, student_id);

alter table public.xp_transactions
  add constraint xp_transactions_id_source_student_key
  unique (id, source_id, student_id);

alter table public.xp_transactions
  add constraint xp_transactions_id_submission_student_key
  unique (id, assessment_submission_id, student_id);

-- 2. Economy role. Cluster-level roles; no client membership.
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'nabta_economy_controls') then
    create role nabta_economy_controls
      nologin nosuperuser nocreatedb nocreaterole noinherit noreplication nobypassrls;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'nabta_admin_economy') then
    create role nabta_admin_economy
      nologin nosuperuser nocreatedb nocreaterole noinherit noreplication nobypassrls;
  end if;
end $$;

-- Required for the migration role to transfer table/function ownership.
grant nabta_economy_controls to postgres;
grant usage, create on schema public to nabta_economy_controls;

-- 3. Configuration and wallet, with zero-balance backfill for existing students.
create table public.economy_config (
  id boolean primary key default true check (id),
  wallet_funding_started_at timestamptz not null,
  created_at timestamptz not null default now()
);

create table public.student_wallets (
  student_id uuid primary key references public.profiles(id) on delete restrict,
  wallet_xp integer not null default 0 check (wallet_xp >= 0),
  updated_at timestamptz not null default now()
);

insert into public.student_wallets(student_id)
select id from public.profiles where role = 'student'
on conflict (student_id) do nothing;

do $$
declare v_expected integer; v_actual integer;
begin
  select count(*) into v_expected from public.profiles where role = 'student';
  select count(*) into v_actual
  from public.student_wallets w
  join public.profiles p on p.id = w.student_id and p.role = 'student';

  if exists (
    select 1 from public.student_wallets w
    join public.profiles p on p.id = w.student_id
    where p.role <> 'student'
  ) then
    raise exception 'non-student wallet row exists';
  end if;
  if v_actual <> v_expected then
    raise exception 'wallet backfill mismatch: expected %, found %', v_expected, v_actual;
  end if;
end $$;

-- 4. Catalogue and classroom settings. Catalogue remains empty.
create table public.shop_items (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (char_length(trim(code)) between 2 and 64),
  title text not null check (char_length(trim(title)) between 1 and 120),
  description text not null default '' check (char_length(description) <= 600),
  kind text not null check (kind in ('avatar_accessory','profile_theme','badge','title')),
  price_wallet_xp integer not null check (price_wallet_xp > 0),
  active boolean not null default false,
  asset_key text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index shop_items_active_idx on public.shop_items(active) where active;
create index shop_items_kind_idx on public.shop_items(kind);

create table public.classroom_shop_settings (
  classroom_id uuid primary key references public.classrooms(id) on delete cascade,
  shop_enabled boolean not null default false,
  updated_by uuid not null references public.profiles(id) on delete restrict,
  updated_at timestamptz not null default now()
);

create table public.shop_purchases (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete restrict,
  item_id uuid not null references public.shop_items(id) on delete restrict,
  price_wallet_xp integer not null check (price_wallet_xp > 0),
  idempotency_key text not null
    check (char_length(idempotency_key) between 8 and 128)
    check (idempotency_key ~ '^[A-Za-z0-9._:-]+$'),
  created_at timestamptz not null default now(),
  unique (student_id, idempotency_key),
  unique (id, student_id),
  unique (id, student_id, item_id)
);
create index shop_purchases_student_created_idx on public.shop_purchases(student_id, created_at desc);
create index shop_purchases_item_idx on public.shop_purchases(item_id);

-- 5. Assessment events and wallet ledger.
create table public.assessment_award_events (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete restrict,
  assessment_id uuid not null references public.assessments(id) on delete restrict,
  submission_id uuid not null unique references public.submissions(id) on delete restrict,
  xp_transaction_id uuid not null unique references public.xp_transactions(id) on delete restrict,
  completed_at timestamptz not null,
  awarded_at timestamptz not null,
  eligibility_status text not null default 'eligible'
    check (eligibility_status in ('eligible','excluded_review')),
  created_at timestamptz not null default now(),
  foreign key (submission_id, assessment_id, student_id)
    references public.submissions(id, assessment_id, student_id) on delete restrict,
  foreign key (xp_transaction_id, assessment_id, student_id)
    references public.xp_transactions(id, source_id, student_id) on delete restrict,
  foreign key (xp_transaction_id, submission_id, student_id)
    references public.xp_transactions(id, assessment_submission_id, student_id) on delete restrict
);

create table public.wallet_transactions (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete restrict,
  amount integer not null check (amount > 0),
  entry_type text not null check (entry_type in ('credit','debit')),
  source_type text not null
    check (source_type in ('assessment_award_event','shop_purchase','admin_adjustment')),
  source_id uuid not null,
  purchase_id uuid null,
  assessment_event_id uuid null,
  correction_of uuid null,
  adjustment_reason text null,
  created_at timestamptz not null default now(),
  unique (student_id, source_type, source_id),
  unique (id, student_id),
  check (
    (source_type = 'assessment_award_event'
      and entry_type = 'credit'
      and assessment_event_id is not null
      and source_id = assessment_event_id
      and purchase_id is null
      and correction_of is null)
    or
    (source_type = 'shop_purchase'
      and entry_type = 'debit'
      and purchase_id is not null
      and source_id = purchase_id
      and assessment_event_id is null
      and correction_of is null)
    or
    (source_type = 'admin_adjustment'
      and correction_of is not null
      and adjustment_reason is not null
      and char_length(trim(adjustment_reason)) > 0
      and source_id = id
      and purchase_id is null
      and assessment_event_id is null)
  ),
  check (correction_of is null or correction_of <> id),
  foreign key (purchase_id, student_id)
    references public.shop_purchases(id, student_id) on delete restrict,
  foreign key (assessment_event_id)
    references public.assessment_award_events(id) on delete restrict,
  foreign key (correction_of, student_id)
    references public.wallet_transactions(id, student_id) on delete restrict
);
create unique index wallet_one_purchase_debit
  on public.wallet_transactions(purchase_id) where purchase_id is not null;
create unique index wallet_one_event_credit
  on public.wallet_transactions(assessment_event_id) where assessment_event_id is not null;
create unique index wallet_one_adjustment_per_original
  on public.wallet_transactions(correction_of)
  where source_type = 'admin_adjustment' and correction_of is not null;
create index wallet_student_created_idx
  on public.wallet_transactions(student_id, created_at desc);

create table public.student_inventory (
  student_id uuid not null references public.profiles(id) on delete restrict,
  item_id uuid not null references public.shop_items(id) on delete restrict,
  purchase_id uuid not null unique references public.shop_purchases(id) on delete restrict,
  acquired_at timestamptz not null default now(),
  primary key (student_id, item_id),
  foreign key (purchase_id, student_id, item_id)
    references public.shop_purchases(id, student_id, item_id) on delete restrict
);
create index student_inventory_item_idx on public.student_inventory(item_id);

create table public.economy_admin_users (
  user_id uuid primary key references public.profiles(id) on delete restrict,
  granted_by uuid not null references public.profiles(id) on delete restrict,
  granted_at timestamptz not null default now()
);

-- 6. Ownership and base grants.
alter table public.economy_config owner to nabta_economy_controls;
alter table public.student_wallets owner to nabta_economy_controls;
alter table public.shop_items owner to nabta_economy_controls;
alter table public.classroom_shop_settings owner to nabta_economy_controls;
alter table public.shop_purchases owner to nabta_economy_controls;
alter table public.assessment_award_events owner to nabta_economy_controls;
alter table public.wallet_transactions owner to nabta_economy_controls;
alter table public.student_inventory owner to nabta_economy_controls;

grant select on public.xp_transactions, public.submissions, public.profiles,
  public.assessments, public.classrooms, public.classroom_memberships
to nabta_economy_controls;

revoke insert, update, delete, truncate
  on public.xp_transactions from nabta_economy_controls;
revoke insert, update, delete on public.profiles from nabta_economy_controls;

-- 7. Trigger functions.
create or replace function public.reject_purchase_mutation() returns trigger
language plpgsql set search_path='' as $$ begin
  raise exception 'shop_purchases is immutable';
end; $$;

create or replace function public.reject_event_mutation() returns trigger
language plpgsql set search_path='' as $$ begin
  raise exception 'assessment_award_events is immutable';
end; $$;

create or replace function public.reject_inventory_mutation() returns trigger
language plpgsql set search_path='' as $$ begin
  raise exception 'student_inventory is immutable';
end; $$;

create or replace function public.reject_wallet_mutation() returns trigger
language plpgsql set search_path='' as $$ begin
  raise exception 'wallet_transactions is append-only';
end; $$;

create or replace function public.reject_economy_config_mutation() returns trigger
language plpgsql set search_path='' as $$ begin
  raise exception 'economy_config is immutable';
end; $$;

create or replace function public.reject_truncate() returns trigger
language plpgsql set search_path='' as $$ begin
  raise exception 'truncate is not allowed on economy history';
end; $$;

create or replace function public.assert_purchase_has_one_debit() returns trigger
language plpgsql security definer set search_path='' as $$
declare v_count integer; v_sum integer;
begin
  select count(*), coalesce(sum(amount),0) into v_count,v_sum
  from public.wallet_transactions
  where purchase_id=new.id and student_id=new.student_id
    and source_type='shop_purchase' and entry_type='debit';
  if v_count<>1 or v_sum<>new.price_wallet_xp then
    raise exception 'purchase needs exactly one matching debit';
  end if;
  return new;
end; $$;

create or replace function public.assert_purchase_has_one_inventory() returns trigger
language plpgsql security definer set search_path='' as $$
declare v_count integer; v_bad integer;
begin
  select count(*) into v_count from public.student_inventory where purchase_id=new.id;
  select count(*) into v_bad from public.student_inventory
  where purchase_id=new.id and (student_id<>new.student_id or item_id<>new.item_id);
  if v_count<>1 or v_bad<>0 then
    raise exception 'purchase needs exactly one matching inventory row';
  end if;
  return new;
end; $$;

create or replace function public.assert_event_has_one_credit() returns trigger
language plpgsql security definer set search_path='' as $$
declare v_count integer; v_sum integer; v_xp integer;
begin
  select count(*), coalesce(sum(amount),0) into v_count,v_sum
  from public.wallet_transactions
  where assessment_event_id=new.id and source_type='assessment_award_event' and entry_type='credit';
  select amount into v_xp from public.xp_transactions where id=new.xp_transaction_id;
  if new.eligibility_status='eligible' then
    if v_count<>1 or v_sum<>v_xp then
      raise exception 'eligible event needs exactly one matching credit';
    end if;
  elsif v_count<>0 then
    raise exception 'excluded event must have no credit';
  end if;
  return new;
end; $$;

create or replace function public.assert_wallet_integrity() returns trigger
language plpgsql security definer set search_path='' as $$
declare v_balance integer; v_ledger integer;
begin
  select wallet_xp into v_balance from public.student_wallets where student_id=new.student_id;
  select coalesce(sum(case when entry_type='credit' then amount else -amount end),0)
    into v_ledger from public.wallet_transactions where student_id=new.student_id;
  if v_balance is null or v_balance<0 or v_balance<>v_ledger then
    raise exception 'wallet balance/ledger mismatch';
  end if;
  return new;
end; $$;

create or replace function public.validate_event() returns trigger
language plpgsql security definer set search_path='' as $$
declare s record; x record; v_activation timestamptz; v_count integer;
begin
  select count(*) into v_count from public.economy_config;
  select wallet_funding_started_at into v_activation from public.economy_config;
  if v_count<>1 or v_activation is null then
    raise exception 'exactly one approved activation row is required';
  end if;
  select id,assessment_id,student_id,submitted_at into s
  from public.submissions where id=new.submission_id;
  select id,student_id,amount,source_type,source_id,assessment_submission_id,
         entry_type,reversal_of,competition_award_id,created_at into x
  from public.xp_transactions where id=new.xp_transaction_id;
  if s.id is null or x.id is null
    or s.student_id<>new.student_id or s.assessment_id<>new.assessment_id
    or x.student_id<>new.student_id or x.source_type<>'assessment'
    or x.source_id<>new.assessment_id or x.assessment_submission_id<>new.submission_id
    or x.entry_type<>'credit' or x.reversal_of is not null or x.competition_award_id is not null
    or new.completed_at<>s.submitted_at or new.awarded_at<>x.created_at
    or new.completed_at<v_activation or new.awarded_at<v_activation then
    raise exception 'assessment event linkage/activation is invalid';
  end if;
  return new;
end; $$;

create or replace function public.validate_event_credit() returns trigger
language plpgsql security definer set search_path='' as $$
declare e record; x record;
begin
  if new.source_type='assessment_award_event' then
    select * into e from public.assessment_award_events where id=new.assessment_event_id;
    select * into x from public.xp_transactions where id=e.xp_transaction_id;
    if e.id is null or e.student_id<>new.student_id or e.eligibility_status<>'eligible'
      or x.id is null or x.amount<>new.amount or x.source_id<>e.assessment_id
      or x.assessment_submission_id<>e.submission_id or x.entry_type<>'credit'
      or x.reversal_of is not null or x.competition_award_id is not null then
      raise exception 'event credit linkage/amount is invalid';
    end if;
  elsif new.source_type='shop_purchase' then
    if new.purchase_id is null or new.source_id<>new.purchase_id
      or not exists (select 1 from public.shop_purchases p
        where p.id=new.purchase_id and p.student_id=new.student_id) then
      raise exception 'purchase debit linkage is invalid';
    end if;
  elsif new.source_type='admin_adjustment' then
    if not exists (select 1 from public.economy_admin_users a where a.user_id=auth.uid()) then
      raise exception 'admin adjustment is not authorized';
    end if;
  end if;
  return new;
end; $$;

create or replace function public.fund_event() returns trigger
language plpgsql security definer set search_path='' as $$
declare v_amount integer;
begin
  if new.eligibility_status='eligible' then
    select amount into v_amount from public.xp_transactions where id=new.xp_transaction_id;
    insert into public.wallet_transactions
      (student_id,amount,entry_type,source_type,source_id,assessment_event_id)
    values(new.student_id,v_amount,'credit','assessment_award_event',new.id,new.id);
    update public.student_wallets
      set wallet_xp=wallet_xp+v_amount, updated_at=now()
      where student_id=new.student_id;
    if not found then raise exception 'wallet missing'; end if;
  end if;
  return new;
end; $$;

create or replace function public.provision_wallet() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.role='student' then
    insert into public.student_wallets(student_id) values(new.id)
    on conflict (student_id) do nothing;
  end if;
  return new;
end; $$;

-- 8. Function ownership and execute ACL.
alter function public.assert_purchase_has_one_debit() owner to nabta_economy_controls;
alter function public.assert_purchase_has_one_inventory() owner to nabta_economy_controls;
alter function public.assert_event_has_one_credit() owner to nabta_economy_controls;
alter function public.assert_wallet_integrity() owner to nabta_economy_controls;
alter function public.validate_event() owner to nabta_economy_controls;
alter function public.validate_event_credit() owner to nabta_economy_controls;
alter function public.fund_event() owner to nabta_economy_controls;
alter function public.provision_wallet() owner to nabta_economy_controls;

revoke all on function public.assert_purchase_has_one_debit() from public, anon, authenticated, service_role;
revoke all on function public.assert_purchase_has_one_inventory() from public, anon, authenticated, service_role;
revoke all on function public.assert_event_has_one_credit() from public, anon, authenticated, service_role;
revoke all on function public.assert_wallet_integrity() from public, anon, authenticated, service_role;
revoke all on function public.validate_event() from public, anon, authenticated, service_role;
revoke all on function public.validate_event_credit() from public, anon, authenticated, service_role;
revoke all on function public.fund_event() from public, anon, authenticated, service_role;
revoke all on function public.provision_wallet() from public, anon, authenticated, service_role;

-- 9. Triggers.
create trigger shop_purchases_immutable before update or delete on public.shop_purchases
for each row execute function public.reject_purchase_mutation();
create trigger assessment_events_immutable before update or delete on public.assessment_award_events
for each row execute function public.reject_event_mutation();
create trigger student_inventory_immutable before update or delete on public.student_inventory
for each row execute function public.reject_inventory_mutation();
create trigger wallet_transactions_append_only before update or delete on public.wallet_transactions
for each row execute function public.reject_wallet_mutation();
create trigger economy_config_immutable before update or delete on public.economy_config
for each row execute function public.reject_economy_config_mutation();

create trigger wallet_transactions_no_truncate before truncate on public.wallet_transactions
for each statement execute function public.reject_truncate();
create trigger shop_purchases_no_truncate before truncate on public.shop_purchases
for each statement execute function public.reject_truncate();
create trigger assessment_events_no_truncate before truncate on public.assessment_award_events
for each statement execute function public.reject_truncate();
create trigger student_inventory_no_truncate before truncate on public.student_inventory
for each statement execute function public.reject_truncate();
create trigger student_wallets_no_delete before delete on public.student_wallets
for each row execute function public.reject_wallet_mutation();
create trigger student_wallets_no_truncate before truncate on public.student_wallets
for each statement execute function public.reject_truncate();

create constraint trigger shop_purchases_one_debit after insert on public.shop_purchases
deferrable initially deferred for each row execute function public.assert_purchase_has_one_debit();
create constraint trigger shop_purchases_one_inventory after insert on public.shop_purchases
deferrable initially deferred for each row execute function public.assert_purchase_has_one_inventory();
create constraint trigger assessment_events_one_credit after insert on public.assessment_award_events
deferrable initially deferred for each row execute function public.assert_event_has_one_credit();
create constraint trigger wallet_integrity_on_tx after insert on public.wallet_transactions
deferrable initially deferred for each row execute function public.assert_wallet_integrity();
create constraint trigger wallet_integrity_on_wallet after insert or update on public.student_wallets
deferrable initially deferred for each row execute function public.assert_wallet_integrity();

create trigger assessment_events_validate before insert on public.assessment_award_events
for each row execute function public.validate_event();
create trigger assessment_events_fund after insert on public.assessment_award_events
for each row execute function public.fund_event();
create trigger wallet_transactions_validate before insert or update on public.wallet_transactions
for each row execute function public.validate_event_credit();
create trigger profiles_wallet_provision after insert on public.profiles
for each row execute function public.provision_wallet();

-- 10. RLS, policies and grants.
alter table public.student_wallets enable row level security;
alter table public.wallet_transactions enable row level security;
alter table public.assessment_award_events enable row level security;
alter table public.shop_purchases enable row level security;
alter table public.student_inventory enable row level security;
alter table public.shop_items enable row level security;
alter table public.classroom_shop_settings enable row level security;
alter table public.economy_config enable row level security;
alter table public.economy_admin_users enable row level security;

revoke all on public.economy_admin_users from public, anon, authenticated, service_role;
grant select on public.economy_admin_users to nabta_economy_controls;
create policy economy_admin_users_select_controls
  on public.economy_admin_users for select to nabta_economy_controls using (true);

create policy student_wallets_select_own on public.student_wallets
for select to authenticated using (student_id=auth.uid());
create policy wallet_transactions_select_own on public.wallet_transactions
for select to authenticated using (student_id=auth.uid());
create policy assessment_events_select_own on public.assessment_award_events
for select to authenticated using (student_id=auth.uid());
create policy shop_purchases_select_own on public.shop_purchases
for select to authenticated using (student_id=auth.uid());
create policy student_inventory_select_own on public.student_inventory
for select to authenticated using (student_id=auth.uid());
create policy classroom_settings_select_teacher on public.classroom_shop_settings
for select to authenticated using (
  exists (select 1 from public.classrooms c
    where c.id=classroom_id and c.teacher_id=auth.uid())
);

grant select on public.student_wallets, public.wallet_transactions,
  public.assessment_award_events, public.shop_purchases, public.student_inventory
to authenticated;
grant select on public.classroom_shop_settings to authenticated;
revoke insert, update, delete, truncate on public.student_wallets,
  public.wallet_transactions, public.assessment_award_events,
  public.shop_purchases, public.student_inventory
from public, authenticated, anon;
revoke all on public.shop_items, public.economy_config, public.economy_admin_users
from public, authenticated, anon, service_role;
revoke all on
  public.student_wallets, public.wallet_transactions, public.assessment_award_events,
  public.shop_items, public.shop_purchases, public.student_inventory,
  public.classroom_shop_settings, public.economy_config, public.economy_admin_users
from service_role;

create view public.student_shop_items
with (security_invoker=false, security_barrier=true) as
select i.id,i.code,i.title,i.description,i.kind,i.price_wallet_xp,i.asset_key,i.metadata,i.created_at
from public.shop_items i
where i.active and exists (
  select 1 from public.classroom_memberships m
  join public.classroom_shop_settings s on s.classroom_id=m.classroom_id
  where m.student_id=auth.uid() and s.shop_enabled
);
alter view public.student_shop_items owner to nabta_economy_controls;
grant select on public.student_shop_items to authenticated;

create view public.classroom_shop_status
with (security_invoker=false, security_barrier=true) as
select s.classroom_id,s.shop_enabled
from public.classroom_shop_settings s
where exists (
  select 1 from public.classroom_memberships m
  where m.classroom_id=s.classroom_id and m.student_id=auth.uid()
);
alter view public.classroom_shop_status owner to nabta_economy_controls;
grant select on public.classroom_shop_status to authenticated;

-- 11. Complete purchase RPC (defined but not exerciseable until funding/activation).
create or replace function public.purchase_shop_item(p_item_id uuid, p_idempotency_key text)
returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  v_student uuid := auth.uid();
  v_role text;
  v_existing public.shop_purchases%rowtype;
  v_item public.shop_items%rowtype;
  v_purchase uuid;
  v_wallet integer;
  v_debit uuid;
  v_inventory public.student_inventory%rowtype;
begin
  if v_student is null then raise exception 'not authenticated'; end if;
  if p_idempotency_key is null
     or char_length(p_idempotency_key) not between 8 and 128
     or p_idempotency_key !~ '^[A-Za-z0-9._:-]+$' then
    raise exception 'invalid idempotency key';
  end if;
  select role into v_role from public.profiles where id=v_student;
  if v_role is distinct from 'student' then raise exception 'only students can purchase'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_student::text || ':' || p_idempotency_key, 0));
  select * into v_existing from public.shop_purchases
  where student_id=v_student and idempotency_key=p_idempotency_key;
  if found then
    if v_existing.item_id<>p_item_id then raise exception 'idempotency conflict'; end if;
    select id into v_debit from public.wallet_transactions
    where purchase_id=v_existing.id and source_type='shop_purchase' and entry_type='debit';
    select * into v_inventory from public.student_inventory where purchase_id=v_existing.id;
    select wallet_xp into v_wallet from public.student_wallets where student_id=v_student;
    if v_debit is null or v_inventory.purchase_id is null or v_wallet is null then
      raise exception 'existing purchase is incomplete';
    end if;
    return jsonb_build_object('purchase_id',v_existing.id,'wallet_transaction_id',v_debit,
      'item_id',v_existing.item_id,'inventory',v_inventory.purchase_id,'wallet_xp',v_wallet);
  end if;
  perform 1 from public.profiles where id=v_student for key share;
  perform 1 from public.classroom_shop_settings s
  where exists (select 1 from public.classroom_memberships m
    where m.student_id=v_student and m.classroom_id=s.classroom_id)
  order by s.classroom_id for share;
  if not exists (
    select 1 from public.classroom_memberships m
    join public.classroom_shop_settings s on s.classroom_id=m.classroom_id
    where m.student_id=v_student and s.shop_enabled
  ) then raise exception 'shop is disabled'; end if;
  select * into v_item from public.shop_items where id=p_item_id for share;
  if not found or not v_item.active then raise exception 'item unavailable'; end if;
  select * into v_existing from public.shop_purchases
  where student_id=v_student and idempotency_key=p_idempotency_key;
  if found then
    if v_existing.item_id<>p_item_id then raise exception 'idempotency conflict'; end if;
    select id into v_debit from public.wallet_transactions
    where purchase_id=v_existing.id and source_type='shop_purchase' and entry_type='debit';
    select * into v_inventory from public.student_inventory where purchase_id=v_existing.id;
    select wallet_xp into v_wallet from public.student_wallets where student_id=v_student;
    if v_debit is null or v_inventory.purchase_id is null or v_wallet is null then
      raise exception 'existing purchase is incomplete';
    end if;
    return jsonb_build_object('purchase_id',v_existing.id,'wallet_transaction_id',v_debit,
      'item_id',v_existing.item_id,'inventory',v_inventory.purchase_id,'wallet_xp',v_wallet);
  end if;
  if exists (select 1 from public.student_inventory
             where student_id=v_student and item_id=p_item_id) then
    raise exception 'item already owned';
  end if;
  select wallet_xp into v_wallet from public.student_wallets
  where student_id=v_student for update;
  if v_wallet is null or v_wallet<v_item.price_wallet_xp then
    raise exception 'insufficient wallet XP';
  end if;
  insert into public.shop_purchases(student_id,item_id,price_wallet_xp,idempotency_key)
  values(v_student,p_item_id,v_item.price_wallet_xp,p_idempotency_key)
  on conflict (student_id,idempotency_key) do nothing returning id into v_purchase;
  if v_purchase is null then
    select * into v_existing from public.shop_purchases
    where student_id=v_student and idempotency_key=p_idempotency_key;
    if v_existing.item_id<>p_item_id then raise exception 'idempotency conflict'; end if;
    select id into v_debit from public.wallet_transactions
    where purchase_id=v_existing.id and source_type='shop_purchase' and entry_type='debit';
    select * into v_inventory from public.student_inventory where purchase_id=v_existing.id;
    select wallet_xp into v_wallet from public.student_wallets where student_id=v_student;
    if v_debit is null or v_inventory.purchase_id is null or v_wallet is null then
      raise exception 'existing purchase is incomplete';
    end if;
    return jsonb_build_object('purchase_id',v_existing.id,'wallet_transaction_id',v_debit,
      'item_id',v_existing.item_id,'inventory',v_inventory.purchase_id,'wallet_xp',v_wallet);
  end if;
  insert into public.wallet_transactions
    (student_id,amount,entry_type,source_type,source_id,purchase_id)
  values(v_student,v_item.price_wallet_xp,'debit','shop_purchase',v_purchase,v_purchase)
  returning id into v_debit;
  update public.student_wallets
  set wallet_xp=wallet_xp-v_item.price_wallet_xp, updated_at=now()
  where student_id=v_student and wallet_xp>=v_item.price_wallet_xp;
  if not found then raise exception 'wallet debit failed'; end if;
  insert into public.student_inventory(student_id,item_id,purchase_id)
  values(v_student,p_item_id,v_purchase);
  return jsonb_build_object('purchase_id',v_purchase,'wallet_transaction_id',v_debit,
    'item_id',p_item_id,'inventory',v_purchase,
    'wallet_xp',v_wallet-v_item.price_wallet_xp);
end; $$;
alter function public.purchase_shop_item(uuid,text) owner to nabta_economy_controls;
revoke all on function public.purchase_shop_item(uuid,text) from public, anon, service_role;
grant execute on function public.purchase_shop_item(uuid,text) to authenticated;

create or replace function public.set_classroom_shop_enabled(p_classroom_id uuid, p_enabled boolean)
returns void
language plpgsql security definer set search_path='' as $$
declare v_teacher uuid := auth.uid();
begin
  if v_teacher is null then raise exception 'not authenticated'; end if;
  perform 1 from public.profiles where id=v_teacher for key share;
  perform 1 from public.classrooms c
  where c.id=p_classroom_id and c.teacher_id=v_teacher for share;
  if not found then raise exception 'classroom not owned'; end if;
  insert into public.classroom_shop_settings(classroom_id,shop_enabled,updated_by)
  values(p_classroom_id,p_enabled,v_teacher)
  on conflict(classroom_id) do update
  set shop_enabled=excluded.shop_enabled, updated_by=excluded.updated_by, updated_at=now();
end; $$;
alter function public.set_classroom_shop_enabled(uuid,boolean) owner to nabta_economy_controls;
revoke all on function public.set_classroom_shop_enabled(uuid,boolean) from public, anon, service_role;
grant execute on function public.set_classroom_shop_enabled(uuid,boolean) to authenticated;

revoke create on schema public from nabta_economy_controls;

commit;

-- NABTA-CANDIDATE-END: 202611010033_phase8_economy_schema.sql
-- NABTA-CANDIDATE-SOURCE: 202611010034_phase8_economy_auth_grant.sql
-- NABTA-CANDIDATE-BEGIN: 202611010034_phase8_economy_auth_grant.sql BYTES: 232
-- Phase 8 schema-only follow-up: allow the controlled economy owner to call auth.uid()
-- from its SECURITY DEFINER RPCs and triggers. No application role gains this privilege.
grant usage on schema auth to nabta_economy_controls;

-- NABTA-CANDIDATE-END: 202611010034_phase8_economy_auth_grant.sql
-- NABTA-CANDIDATE-SOURCE: 202611010035_phase8_economy_actor.sql
-- NABTA-CANDIDATE-BEGIN: 202611010035_phase8_economy_actor.sql BYTES: 9375
-- Phase 8 schema-only follow-up: avoid requiring USAGE on the auth schema for the
-- controlled economy owner. Actor identity is read from the Supabase JWT claims GUC.
create or replace function public.economy_actor_id()
returns uuid
language sql
stable
set search_path = ''
as $$
  select (
    nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'
  )::uuid;
$$;

revoke all on function public.economy_actor_id() from public, anon, authenticated, service_role;
grant execute on function public.economy_actor_id() to nabta_economy_controls;

-- Re-create the three functions that previously called auth.uid() directly.
create or replace function public.validate_event_credit()
returns trigger
language plpgsql security definer set search_path='' as $$
declare e record; x record;
begin
  if new.source_type='assessment_award_event' then
    select * into e from public.assessment_award_events where id=new.assessment_event_id;
    select * into x from public.xp_transactions where id=e.xp_transaction_id;
    if e.id is null or e.student_id<>new.student_id or e.eligibility_status<>'eligible'
      or x.id is null or x.amount<>new.amount or x.source_id<>e.assessment_id
      or x.assessment_submission_id<>e.submission_id or x.entry_type<>'credit'
      or x.reversal_of is not null or x.competition_award_id is not null then
      raise exception 'event credit linkage/amount is invalid';
    end if;
  elsif new.source_type='shop_purchase' then
    if new.purchase_id is null or new.source_id<>new.purchase_id
      or not exists (select 1 from public.shop_purchases p
        where p.id=new.purchase_id and p.student_id=new.student_id) then
      raise exception 'purchase debit linkage is invalid';
    end if;
  elsif new.source_type='admin_adjustment' then
    if not exists (
      select 1 from public.economy_admin_users a
      where a.user_id = public.economy_actor_id()
    ) then
      raise exception 'admin adjustment is not authorized';
    end if;
  end if;
  return new;
end; $$;
alter function public.validate_event_credit() owner to nabta_economy_controls;
revoke all on function public.validate_event_credit() from public, anon, authenticated, service_role;

create or replace function public.set_classroom_shop_enabled(
  p_classroom_id uuid, p_enabled boolean
) returns void
language plpgsql security definer set search_path='' as $$
declare v_teacher uuid := public.economy_actor_id();
begin
  if v_teacher is null then raise exception 'not authenticated'; end if;
  perform 1 from public.profiles where id=v_teacher for key share;
  perform 1 from public.classrooms c
  where c.id=p_classroom_id and c.teacher_id=v_teacher for share;
  if not found then raise exception 'classroom not owned'; end if;
  insert into public.classroom_shop_settings(classroom_id,shop_enabled,updated_by)
  values(p_classroom_id,p_enabled,v_teacher)
  on conflict(classroom_id) do update
  set shop_enabled=excluded.shop_enabled, updated_by=excluded.updated_by, updated_at=now();
end; $$;
alter function public.set_classroom_shop_enabled(uuid,boolean) owner to nabta_economy_controls;
revoke all on function public.set_classroom_shop_enabled(uuid,boolean) from public, anon, service_role;
grant execute on function public.set_classroom_shop_enabled(uuid,boolean) to authenticated;

create or replace function public.purchase_shop_item(p_item_id uuid, p_idempotency_key text)
returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  v_student uuid := public.economy_actor_id();
  v_role text;
  v_existing public.shop_purchases%rowtype;
  v_item public.shop_items%rowtype;
  v_purchase uuid;
  v_wallet integer;
  v_debit uuid;
  v_inventory public.student_inventory%rowtype;
begin
  if v_student is null then raise exception 'not authenticated'; end if;
  if p_idempotency_key is null
     or char_length(p_idempotency_key) not between 8 and 128
     or p_idempotency_key !~ '^[A-Za-z0-9._:-]+$' then
    raise exception 'invalid idempotency key';
  end if;
  select role into v_role from public.profiles where id=v_student;
  if v_role is distinct from 'student' then raise exception 'only students can purchase'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_student::text || ':' || p_idempotency_key, 0));
  select * into v_existing from public.shop_purchases
  where student_id=v_student and idempotency_key=p_idempotency_key;
  if found then
    if v_existing.item_id<>p_item_id then raise exception 'idempotency conflict'; end if;
    select id into v_debit from public.wallet_transactions
    where purchase_id=v_existing.id and source_type='shop_purchase' and entry_type='debit';
    select * into v_inventory from public.student_inventory where purchase_id=v_existing.id;
    select wallet_xp into v_wallet from public.student_wallets where student_id=v_student;
    if v_debit is null or v_inventory.purchase_id is null or v_wallet is null then
      raise exception 'existing purchase is incomplete';
    end if;
    return jsonb_build_object('purchase_id',v_existing.id,'wallet_transaction_id',v_debit,
      'item_id',v_existing.item_id,'inventory',v_inventory.purchase_id,'wallet_xp',v_wallet);
  end if;
  perform 1 from public.profiles where id=v_student for key share;
  perform 1 from public.classroom_shop_settings s
  where exists (select 1 from public.classroom_memberships m
    where m.student_id=v_student and m.classroom_id=s.classroom_id)
  order by s.classroom_id for share;
  if not exists (
    select 1 from public.classroom_memberships m
    join public.classroom_shop_settings s on s.classroom_id=m.classroom_id
    where m.student_id=v_student and s.shop_enabled
  ) then raise exception 'shop is disabled'; end if;
  select * into v_item from public.shop_items where id=p_item_id for share;
  if not found or not v_item.active then raise exception 'item unavailable'; end if;
  select * into v_existing from public.shop_purchases
  where student_id=v_student and idempotency_key=p_idempotency_key;
  if found then
    if v_existing.item_id<>p_item_id then raise exception 'idempotency conflict'; end if;
    select id into v_debit from public.wallet_transactions
    where purchase_id=v_existing.id and source_type='shop_purchase' and entry_type='debit';
    select * into v_inventory from public.student_inventory where purchase_id=v_existing.id;
    select wallet_xp into v_wallet from public.student_wallets where student_id=v_student;
    if v_debit is null or v_inventory.purchase_id is null or v_wallet is null then
      raise exception 'existing purchase is incomplete';
    end if;
    return jsonb_build_object('purchase_id',v_existing.id,'wallet_transaction_id',v_debit,
      'item_id',v_existing.item_id,'inventory',v_inventory.purchase_id,'wallet_xp',v_wallet);
  end if;
  if exists (select 1 from public.student_inventory
             where student_id=v_student and item_id=p_item_id) then
    raise exception 'item already owned';
  end if;
  select wallet_xp into v_wallet from public.student_wallets
  where student_id=v_student for update;
  if v_wallet is null or v_wallet<v_item.price_wallet_xp then
    raise exception 'insufficient wallet XP';
  end if;
  insert into public.shop_purchases(student_id,item_id,price_wallet_xp,idempotency_key)
  values(v_student,p_item_id,v_item.price_wallet_xp,p_idempotency_key)
  on conflict (student_id,idempotency_key) do nothing returning id into v_purchase;
  if v_purchase is null then
    select * into v_existing from public.shop_purchases
    where student_id=v_student and idempotency_key=p_idempotency_key;
    if v_existing.item_id<>p_item_id then raise exception 'idempotency conflict'; end if;
    select id into v_debit from public.wallet_transactions
    where purchase_id=v_existing.id and source_type='shop_purchase' and entry_type='debit';
    select * into v_inventory from public.student_inventory where purchase_id=v_existing.id;
    select wallet_xp into v_wallet from public.student_wallets where student_id=v_student;
    if v_debit is null or v_inventory.purchase_id is null or v_wallet is null then
      raise exception 'existing purchase is incomplete';
    end if;
    return jsonb_build_object('purchase_id',v_existing.id,'wallet_transaction_id',v_debit,
      'item_id',v_existing.item_id,'inventory',v_inventory.purchase_id,'wallet_xp',v_wallet);
  end if;
  insert into public.wallet_transactions
    (student_id,amount,entry_type,source_type,source_id,purchase_id)
  values(v_student,v_item.price_wallet_xp,'debit','shop_purchase',v_purchase,v_purchase)
  returning id into v_debit;
  update public.student_wallets
  set wallet_xp=wallet_xp-v_item.price_wallet_xp, updated_at=now()
  where student_id=v_student and wallet_xp>=v_item.price_wallet_xp;
  if not found then raise exception 'wallet debit failed'; end if;
  insert into public.student_inventory(student_id,item_id,purchase_id)
  values(v_student,p_item_id,v_purchase);
  return jsonb_build_object('purchase_id',v_purchase,'wallet_transaction_id',v_debit,
    'item_id',p_item_id,'inventory',v_purchase,
    'wallet_xp',v_wallet-v_item.price_wallet_xp);
end; $$;
alter function public.purchase_shop_item(uuid,text) owner to nabta_economy_controls;
revoke all on function public.purchase_shop_item(uuid,text) from public, anon, service_role;
grant execute on function public.purchase_shop_item(uuid,text) to authenticated;

-- NABTA-CANDIDATE-END: 202611010035_phase8_economy_actor.sql
-- NABTA-CANDIDATE-SOURCE: 202611010036_phase8_economy_internal_reads.sql
-- NABTA-CANDIDATE-BEGIN: 202611010036_phase8_economy_internal_reads.sql BYTES: 787
-- Phase 8 schema-only follow-up: internal read access for the controlled economy owner.
-- These policies apply only to the NOLOGIN economy role; client roles are unchanged.
create policy economy_controls_read_profiles
  on public.profiles for select to nabta_economy_controls using (true);
create policy economy_controls_read_classrooms
  on public.classrooms for select to nabta_economy_controls using (true);
create policy economy_controls_read_memberships
  on public.classroom_memberships for select to nabta_economy_controls using (true);
create policy economy_controls_read_xp
  on public.xp_transactions for select to nabta_economy_controls using (true);
create policy economy_controls_read_submissions
  on public.submissions for select to nabta_economy_controls using (true);

-- NABTA-CANDIDATE-END: 202611010036_phase8_economy_internal_reads.sql
-- NABTA-CANDIDATE-SOURCE: 202611010037_phase8_economy_lock_fix.sql
-- NABTA-CANDIDATE-BEGIN: 202611010037_phase8_economy_lock_fix.sql BYTES: 9231
-- Phase 8 schema-only follow-up: avoid requiring USAGE on the auth schema for the
-- controlled economy owner. Actor identity is read from the Supabase JWT claims GUC.
create or replace function public.economy_actor_id()
returns uuid
language sql
stable
set search_path = ''
as $$
  select (
    nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'
  )::uuid;
$$;

revoke all on function public.economy_actor_id() from public, anon, authenticated, service_role;
grant execute on function public.economy_actor_id() to nabta_economy_controls;

-- Re-create the three functions that previously called auth.uid() directly.
create or replace function public.validate_event_credit()
returns trigger
language plpgsql security definer set search_path='' as $$
declare e record; x record;
begin
  if new.source_type='assessment_award_event' then
    select * into e from public.assessment_award_events where id=new.assessment_event_id;
    select * into x from public.xp_transactions where id=e.xp_transaction_id;
    if e.id is null or e.student_id<>new.student_id or e.eligibility_status<>'eligible'
      or x.id is null or x.amount<>new.amount or x.source_id<>e.assessment_id
      or x.assessment_submission_id<>e.submission_id or x.entry_type<>'credit'
      or x.reversal_of is not null or x.competition_award_id is not null then
      raise exception 'event credit linkage/amount is invalid';
    end if;
  elsif new.source_type='shop_purchase' then
    if new.purchase_id is null or new.source_id<>new.purchase_id
      or not exists (select 1 from public.shop_purchases p
        where p.id=new.purchase_id and p.student_id=new.student_id) then
      raise exception 'purchase debit linkage is invalid';
    end if;
  elsif new.source_type='admin_adjustment' then
    if not exists (
      select 1 from public.economy_admin_users a
      where a.user_id = public.economy_actor_id()
    ) then
      raise exception 'admin adjustment is not authorized';
    end if;
  end if;
  return new;
end; $$;
alter function public.validate_event_credit() owner to nabta_economy_controls;
revoke all on function public.validate_event_credit() from public, anon, authenticated, service_role;

create or replace function public.set_classroom_shop_enabled(
  p_classroom_id uuid, p_enabled boolean
) returns void
language plpgsql security definer set search_path='' as $$
declare v_teacher uuid := public.economy_actor_id();
begin
  if v_teacher is null then raise exception 'not authenticated'; end if;
  perform 1 from public.classrooms c
  where c.id=p_classroom_id and c.teacher_id=v_teacher;
  if not found then raise exception 'classroom not owned'; end if;
  insert into public.classroom_shop_settings(classroom_id,shop_enabled,updated_by)
  values(p_classroom_id,p_enabled,v_teacher)
  on conflict(classroom_id) do update
  set shop_enabled=excluded.shop_enabled, updated_by=excluded.updated_by, updated_at=now();
end; $$;
alter function public.set_classroom_shop_enabled(uuid,boolean) owner to nabta_economy_controls;
revoke all on function public.set_classroom_shop_enabled(uuid,boolean) from public, anon, service_role;
grant execute on function public.set_classroom_shop_enabled(uuid,boolean) to authenticated;

create or replace function public.purchase_shop_item(p_item_id uuid, p_idempotency_key text)
returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  v_student uuid := public.economy_actor_id();
  v_role text;
  v_existing public.shop_purchases%rowtype;
  v_item public.shop_items%rowtype;
  v_purchase uuid;
  v_wallet integer;
  v_debit uuid;
  v_inventory public.student_inventory%rowtype;
begin
  if v_student is null then raise exception 'not authenticated'; end if;
  if p_idempotency_key is null
     or char_length(p_idempotency_key) not between 8 and 128
     or p_idempotency_key !~ '^[A-Za-z0-9._:-]+$' then
    raise exception 'invalid idempotency key';
  end if;
  select role into v_role from public.profiles where id=v_student;
  if v_role is distinct from 'student' then raise exception 'only students can purchase'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_student::text || ':' || p_idempotency_key, 0));
  select * into v_existing from public.shop_purchases
  where student_id=v_student and idempotency_key=p_idempotency_key;
  if found then
    if v_existing.item_id<>p_item_id then raise exception 'idempotency conflict'; end if;
    select id into v_debit from public.wallet_transactions
    where purchase_id=v_existing.id and source_type='shop_purchase' and entry_type='debit';
    select * into v_inventory from public.student_inventory where purchase_id=v_existing.id;
    select wallet_xp into v_wallet from public.student_wallets where student_id=v_student;
    if v_debit is null or v_inventory.purchase_id is null or v_wallet is null then
      raise exception 'existing purchase is incomplete';
    end if;
    return jsonb_build_object('purchase_id',v_existing.id,'wallet_transaction_id',v_debit,
      'item_id',v_existing.item_id,'inventory',v_inventory.purchase_id,'wallet_xp',v_wallet);
  end if;
  perform 1 from public.classroom_shop_settings s
  where exists (select 1 from public.classroom_memberships m
    where m.student_id=v_student and m.classroom_id=s.classroom_id)
  order by s.classroom_id for share;
  if not exists (
    select 1 from public.classroom_memberships m
    join public.classroom_shop_settings s on s.classroom_id=m.classroom_id
    where m.student_id=v_student and s.shop_enabled
  ) then raise exception 'shop is disabled'; end if;
  select * into v_item from public.shop_items where id=p_item_id for share;
  if not found or not v_item.active then raise exception 'item unavailable'; end if;
  select * into v_existing from public.shop_purchases
  where student_id=v_student and idempotency_key=p_idempotency_key;
  if found then
    if v_existing.item_id<>p_item_id then raise exception 'idempotency conflict'; end if;
    select id into v_debit from public.wallet_transactions
    where purchase_id=v_existing.id and source_type='shop_purchase' and entry_type='debit';
    select * into v_inventory from public.student_inventory where purchase_id=v_existing.id;
    select wallet_xp into v_wallet from public.student_wallets where student_id=v_student;
    if v_debit is null or v_inventory.purchase_id is null or v_wallet is null then
      raise exception 'existing purchase is incomplete';
    end if;
    return jsonb_build_object('purchase_id',v_existing.id,'wallet_transaction_id',v_debit,
      'item_id',v_existing.item_id,'inventory',v_inventory.purchase_id,'wallet_xp',v_wallet);
  end if;
  if exists (select 1 from public.student_inventory
             where student_id=v_student and item_id=p_item_id) then
    raise exception 'item already owned';
  end if;
  select wallet_xp into v_wallet from public.student_wallets
  where student_id=v_student for update;
  if v_wallet is null or v_wallet<v_item.price_wallet_xp then
    raise exception 'insufficient wallet XP';
  end if;
  insert into public.shop_purchases(student_id,item_id,price_wallet_xp,idempotency_key)
  values(v_student,p_item_id,v_item.price_wallet_xp,p_idempotency_key)
  on conflict (student_id,idempotency_key) do nothing returning id into v_purchase;
  if v_purchase is null then
    select * into v_existing from public.shop_purchases
    where student_id=v_student and idempotency_key=p_idempotency_key;
    if v_existing.item_id<>p_item_id then raise exception 'idempotency conflict'; end if;
    select id into v_debit from public.wallet_transactions
    where purchase_id=v_existing.id and source_type='shop_purchase' and entry_type='debit';
    select * into v_inventory from public.student_inventory where purchase_id=v_existing.id;
    select wallet_xp into v_wallet from public.student_wallets where student_id=v_student;
    if v_debit is null or v_inventory.purchase_id is null or v_wallet is null then
      raise exception 'existing purchase is incomplete';
    end if;
    return jsonb_build_object('purchase_id',v_existing.id,'wallet_transaction_id',v_debit,
      'item_id',v_existing.item_id,'inventory',v_inventory.purchase_id,'wallet_xp',v_wallet);
  end if;
  insert into public.wallet_transactions
    (student_id,amount,entry_type,source_type,source_id,purchase_id)
  values(v_student,v_item.price_wallet_xp,'debit','shop_purchase',v_purchase,v_purchase)
  returning id into v_debit;
  update public.student_wallets
  set wallet_xp=wallet_xp-v_item.price_wallet_xp, updated_at=now()
  where student_id=v_student and wallet_xp>=v_item.price_wallet_xp;
  if not found then raise exception 'wallet debit failed'; end if;
  insert into public.student_inventory(student_id,item_id,purchase_id)
  values(v_student,p_item_id,v_purchase);
  return jsonb_build_object('purchase_id',v_purchase,'wallet_transaction_id',v_debit,
    'item_id',p_item_id,'inventory',v_purchase,
    'wallet_xp',v_wallet-v_item.price_wallet_xp);
end; $$;
alter function public.purchase_shop_item(uuid,text) owner to nabta_economy_controls;
revoke all on function public.purchase_shop_item(uuid,text) from public, anon, service_role;
grant execute on function public.purchase_shop_item(uuid,text) to authenticated;

-- NABTA-CANDIDATE-END: 202611010037_phase8_economy_lock_fix.sql
-- NABTA-CANDIDATE-SOURCE: 202611010038_phase8_staged_submission.sql
-- NABTA-CANDIDATE-BEGIN: 202611010038_phase8_staged_submission.sql BYTES: 7135
-- GATE-1 remediation: private staged D2/D4 definitions only.
-- The live public submit_challenge is not renamed, replaced, revoked or granted.
-- These functions are owner-only and are not referenced by application code.
create or replace function public.submit_challenge_core(p_assessment uuid, p_answers jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_student uuid := auth.uid();
  v_lesson uuid;
  v_status text;
  v_question record;
  v_choice integer;
  v_total integer := 0;
  v_score integer := 0;
  v_submission uuid;
  v_attempt integer;
  v_award integer := 0;
  v_awarded integer := 0;
  v_existing integer := 0;
  v_answers jsonb := '{}'::jsonb;
  v_distinct integer := 0;
begin
  if v_student is null then
    raise exception 'You need to be signed in to submit a challenge';
  end if;

  if not exists (select 1 from public.profiles where id = v_student and role = 'student') then
    raise exception 'Only student accounts can submit challenges';
  end if;

  select a.lesson_id, a.status into v_lesson, v_status
  from public.assessments a where a.id = p_assessment;

  if v_lesson is null then
    raise exception 'That challenge could not be found';
  end if;
  if v_status <> 'published' then
    raise exception 'That challenge is not published yet';
  end if;

  if not exists (
    select 1
    from public.lesson_assignments la
    join public.classroom_memberships m on m.classroom_id = la.classroom_id
    where la.lesson_id = v_lesson and m.student_id = v_student
  ) then
    raise exception 'That challenge is not assigned to you';
  end if;

  select count(*) into v_total from public.questions q where q.assessment_id = p_assessment;
  if v_total = 0 then
    raise exception 'That challenge has no questions yet';
  end if;

  select coalesce(max(s.attempt_no), 0) + 1 into v_attempt
  from public.submissions s
  where s.student_id = v_student and s.assessment_id = p_assessment;

  insert into public.submissions (student_id, assessment_id, attempt_no)
  values (v_student, p_assessment, v_attempt)
  returning id into v_submission;

  for v_question in
    select q.id, q.options, k.correct_index, k.explanation
    from public.questions q
    join public.answer_keys k on k.question_id = q.id
    where q.assessment_id = p_assessment
    order by q.position, q.created_at
  loop
    v_choice := null;
    begin
      v_choice := (p_answers ->> (v_question.id::text))::integer;
    exception when others then
      v_choice := null;
    end;

    if v_choice is null
       or v_choice < 0
       or v_choice >= coalesce(array_length(v_question.options, 1), 0) then
      raise exception 'Every question needs a valid answer before submitting';
    end if;

    if v_choice = v_question.correct_index then
      v_score := v_score + 1;
    end if;

    insert into public.student_answers (submission_id, question_id, choice_index, is_correct, correct_index, explanation)
    values (v_submission, v_question.id, v_choice, v_choice = v_question.correct_index, v_question.correct_index, coalesce(v_question.explanation, ''));

    v_answers := v_answers || jsonb_build_object(
      v_question.id::text,
      jsonb_build_object(
        'correctIndex', v_question.correct_index,
        'isCorrect', v_choice = v_question.correct_index,
        'explanation', coalesce(v_question.explanation, '')
      )
    );
  end loop;

  -- XP is awarded once per assessment, even across retakes.
  select count(*) into v_existing
  from public.xp_transactions t
  where t.student_id = v_student and t.source_type = 'assessment' and t.source_id = p_assessment;

  if v_existing = 0 then
    v_award := public.xp_for_questions(v_score, v_total);
    if v_award > 0 then
      insert into public.xp_transactions (student_id, amount, reason, source_type, source_id, assessment_submission_id)
      values (v_student, v_award, 'Challenge completed', 'assessment', p_assessment, v_submission)
      on conflict (student_id, source_type, source_id) do nothing;

      if found then
        v_awarded := v_award;
        update public.profiles
        set xp = xp + v_award,
            level = public.level_for_xp(xp + v_award)
        where id = v_student;
      end if;
    end if;
  end if;

  update public.submissions
  set score = v_score, total = v_total, xp_awarded = v_awarded
  where id = v_submission;

  -- Studying is implied by submitting, so the world advances either way.
  insert into public.lesson_study_progress (student_id, assignment_id)
  select v_student, la.id
  from public.lesson_assignments la
  where la.lesson_id = v_lesson
  on conflict (student_id, assignment_id) do nothing;

  insert into public.achievements (student_id, code) values (v_student, 'first_quest')
  on conflict (student_id, code) do nothing;

  if v_score = v_total then
    insert into public.achievements (student_id, code) values (v_student, 'perfect_score')
    on conflict (student_id, code) do nothing;
  end if;

  select count(distinct s.assessment_id) into v_distinct
  from public.submissions s where s.student_id = v_student;

  if v_distinct >= 3 then
    insert into public.achievements (student_id, code) values (v_student, 'steady_learner')
    on conflict (student_id, code) do nothing;
  end if;

  return jsonb_build_object(
    'submissionId', v_submission,
    'score', v_score,
    'total', v_total,
    'xpAwarded', v_awarded,
    'answers', v_answers
  );
end;
$$;


create or replace function public.submit_challenge_phase8_staged(
  p_assessment uuid,
  p_answers jsonb
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_result jsonb;
  v_submission uuid;
  v_xp uuid;
  v_submitted timestamptz;
  v_awarded timestamptz;
  v_xp_awarded integer;
begin
  v_result := public.submit_challenge_core(p_assessment, p_answers);
  if v_result is null then
    raise exception 'staged submission returned no result';
  end if;

  v_submission := (v_result ->> 'submissionId')::uuid;
  v_xp_awarded := coalesce((v_result ->> 'xpAwarded')::integer, 0);
  if v_xp_awarded = 0 then
    return v_result;
  end if;

  select submitted_at into v_submitted
  from public.submissions
  where id = v_submission and student_id = auth.uid();

  select id, created_at into v_xp, v_awarded
  from public.xp_transactions
  where student_id = auth.uid()
    and source_type = 'assessment'
    and source_id = p_assessment
    and assessment_submission_id = v_submission
    and entry_type = 'credit';

  if v_xp is null then
    raise exception 'staged submission has no exact linked XP row';
  end if;

  insert into public.assessment_award_events(
    student_id, assessment_id, submission_id, xp_transaction_id,
    completed_at, awarded_at, eligibility_status
  ) values (
    auth.uid(), p_assessment, v_submission, v_xp,
    v_submitted, v_awarded, 'eligible'
  );

  return v_result;
end;
$$;

revoke all on function public.submit_challenge_phase8_staged(uuid,jsonb)
  from public, anon, authenticated, service_role;
revoke all on function public.submit_challenge_core(uuid,jsonb)
  from public, anon, authenticated, service_role;
-- NABTA-CANDIDATE-END: 202611010038_phase8_staged_submission.sql
-- NABTA-CANDIDATE-SOURCE: 202611010039_phase8_classroom_ownership_lock.sql
-- NABTA-CANDIDATE-BEGIN: 202611010039_phase8_classroom_ownership_lock.sql BYTES: 1814
-- GATE-1 remediation: coordinate classroom ownership changes with the shop toggle.
-- No broad UPDATE grant on classrooms is introduced.

create or replace function public.lock_classroom_ownership_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(
    hashtextextended('classroom-shop:' || new.id::text, 0)
  );
  return new;
end;
$$;

revoke all on function public.lock_classroom_ownership_change()
  from public, anon, authenticated, service_role;

create trigger classrooms_lock_shop_ownership
before update of teacher_id on public.classrooms
for each row execute function public.lock_classroom_ownership_change();

create or replace function public.set_classroom_shop_enabled(
  p_classroom_id uuid, p_enabled boolean
) returns void
language plpgsql security definer set search_path='' as $$
declare v_teacher uuid := public.economy_actor_id();
begin
  if v_teacher is null then raise exception 'not authenticated'; end if;

  perform pg_advisory_xact_lock(
    hashtextextended('classroom-shop:' || p_classroom_id::text, 0)
  );

  perform 1 from public.classrooms c
  where c.id=p_classroom_id and c.teacher_id=v_teacher;
  if not found then raise exception 'classroom not owned'; end if;

  insert into public.classroom_shop_settings(classroom_id,shop_enabled,updated_by)
  values(p_classroom_id,p_enabled,v_teacher)
  on conflict(classroom_id) do update
  set shop_enabled=excluded.shop_enabled, updated_by=excluded.updated_by, updated_at=now();
end; $$;

alter function public.set_classroom_shop_enabled(uuid,boolean) owner to nabta_economy_controls;
revoke all on function public.set_classroom_shop_enabled(uuid,boolean) from public, anon, service_role;
grant execute on function public.set_classroom_shop_enabled(uuid,boolean) to authenticated;

-- NABTA-CANDIDATE-END: 202611010039_phase8_classroom_ownership_lock.sql
