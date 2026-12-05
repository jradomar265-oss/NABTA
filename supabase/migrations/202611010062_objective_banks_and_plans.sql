-- Individual plans, phase B: a practice bank per objective, the teacher's approval,
-- and a plan per student built from the mastery map.
--
-- 1. objective_banks / bank_questions: written once per objective by the AI, owned by
--    the lesson's teacher, approved once. Students never read these tables: answers
--    and per-option notes live here, so phase C serves questions through functions.
-- 2. student_plans / student_plan_steps: one active plan per student per class. A step
--    is one objective the student has not mastered, with the hint matched to the
--    student's own repeated mistake. At most 3 steps are active at a time; the rest wait.
-- 3. build_class_plans(class): reads classroom_mastery() and the approved banks and adds
--    the missing steps. No AI call: plans are tailored from approved content only.
begin;

alter table public.agent_runs drop constraint if exists agent_runs_kind_check;
alter table public.agent_runs add constraint agent_runs_kind_check
  check (kind in (
    'lesson_analysis',
    'challenge_generation',
    'learning_analysis',
    'intervention_generation',
    'lesson_context_generation',
    'objective_bank_generation'
  ));

-- ---------------------------------------------------------------------------
-- Banks
-- ---------------------------------------------------------------------------
create table public.objective_banks (
  id uuid primary key default gen_random_uuid(),
  objective_id uuid not null unique references public.lesson_objectives(id) on delete cascade,
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'draft' check (status in ('draft', 'approved')),
  explanation text not null check (char_length(explanation) between 40 and 1500),
  worked_example jsonb not null check (jsonb_typeof(worked_example) = 'object' and pg_column_size(worked_example) <= 4000),
  remedies jsonb not null default '[]'::jsonb
    check (jsonb_typeof(remedies) = 'array' and jsonb_array_length(remedies) <= 6 and pg_column_size(remedies) <= 4000),
  teacher_note text check (teacher_note is null or char_length(teacher_note) <= 600),
  teacher_link text check (teacher_link is null or (teacher_link ~ '^https://[^\s]+$' and char_length(teacher_link) <= 500)),
  agent_run_id uuid references public.agent_runs(id) on delete set null,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint objective_banks_approval_time check ((status = 'approved') = (approved_at is not null))
);
create index objective_banks_lesson_idx on public.objective_banks (lesson_id);
create index objective_banks_teacher_idx on public.objective_banks (teacher_id);

comment on table public.objective_banks is
  'Per objective: another way in, a worked example, hints per misconception and the teacher''s materials. Teacher-only; approved once.';

create table public.bank_questions (
  id uuid primary key default gen_random_uuid(),
  bank_id uuid not null references public.objective_banks(id) on delete cascade,
  position integer not null check (position between 0 and 23),
  purpose text not null check (purpose in ('practice', 'check')),
  difficulty text not null check (difficulty in ('easy', 'medium', 'hard')),
  kind text not null check (kind in ('multiple_choice', 'true_false')),
  prompt text not null check (char_length(prompt) between 10 and 600),
  options text[] not null check (array_length(options, 1) between 2 and 6),
  correct_index integer not null check (correct_index >= 0 and correct_index < array_length(options, 1)),
  explanation text not null check (char_length(explanation) between 10 and 600),
  hint text not null check (char_length(hint) between 5 and 300),
  option_misconceptions text[] check (
    option_misconceptions is null
    or (array_length(option_misconceptions, 1) = array_length(options, 1)
        and char_length(array_to_string(option_misconceptions, '')) <= 1200)
  ),
  unique (bank_id, position)
);
create index bank_questions_bank_idx on public.bank_questions (bank_id, purpose);

comment on table public.bank_questions is
  'Practice and mastery-check questions of a bank, with their answers. Teacher-only; students get them through functions.';

-- ---------------------------------------------------------------------------
-- Plans
-- ---------------------------------------------------------------------------
create table public.student_plans (
  id uuid primary key default gen_random_uuid(),
  classroom_id uuid not null references public.classrooms(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'active' check (status in ('active', 'closed')),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index student_plans_one_active on public.student_plans (classroom_id, student_id) where status = 'active';
create index student_plans_student_idx on public.student_plans (student_id);

create table public.student_plan_steps (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.student_plans(id) on delete cascade,
  objective_id uuid not null references public.lesson_objectives(id) on delete cascade,
  bank_id uuid not null references public.objective_banks(id) on delete cascade,
  position integer not null check (position >= 0),
  status text not null default 'queued' check (status in ('active', 'queued', 'mastered', 'needs_teacher')),
  start_status text not null check (start_status in ('gap', 'developing')),
  start_accuracy integer not null check (start_accuracy between 0 and 100),
  misconception text check (misconception is null or char_length(misconception) <= 200),
  hint text check (hint is null or char_length(hint) <= 300),
  check_rounds integer not null default 0 check (check_rounds >= 0),
  created_at timestamptz not null default now(),
  mastered_at timestamptz,
  unique (plan_id, objective_id)
);
create index student_plan_steps_bank_idx on public.student_plan_steps (bank_id) where status in ('active', 'queued', 'needs_teacher');

comment on table public.student_plan_steps is
  'One objective a student is working on: where they started, their repeated mistake and the hint chosen for it.';

-- ---------------------------------------------------------------------------
-- Guards
-- ---------------------------------------------------------------------------
create or replace function public.objective_banks_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_counts record;
begin
  if tg_op = 'INSERT' then
    if not exists (
      select 1 from public.lesson_objectives o join public.lessons l on l.id = o.lesson_id
       where o.id = new.objective_id and o.lesson_id = new.lesson_id and l.teacher_id = new.teacher_id
    ) then
      raise exception 'a practice bank belongs to the teacher of the objective''s lesson';
    end if;
    new.status := 'draft';
    new.approved_at := null;
    return new;
  end if;

  if new.objective_id <> old.objective_id or new.lesson_id <> old.lesson_id or new.teacher_id <> old.teacher_id then
    raise exception 'a practice bank cannot move to another objective or teacher';
  end if;

  if old.status = 'approved' and new.status = 'approved' then
    if new.explanation is distinct from old.explanation
       or new.worked_example is distinct from old.worked_example
       or new.remedies is distinct from old.remedies then
      raise exception 'return the practice bank to draft before changing it';
    end if;
  elsif old.status = 'draft' and new.status = 'approved' then
    select count(*) filter (where purpose = 'practice' and difficulty = 'easy') as easy,
           count(*) filter (where purpose = 'practice' and difficulty = 'medium') as medium,
           count(*) filter (where purpose = 'practice' and difficulty = 'hard') as hard,
           count(*) filter (where purpose = 'check') as checks
      into v_counts
      from public.bank_questions where bank_id = new.id;
    if v_counts.easy < 2 or v_counts.medium < 2 or v_counts.hard < 2 or v_counts.checks < 6 then
      raise exception 'a practice bank needs 2 easy, 2 medium and 2 hard practice questions and 6 check questions before approval';
    end if;
    new.approved_at := now();
  elsif old.status = 'approved' and new.status = 'draft' then
    if exists (select 1 from public.student_plan_steps s where s.bank_id = old.id and s.status in ('active', 'queued', 'needs_teacher')) then
      raise exception 'students are working on this practice bank, so it stays approved';
    end if;
    new.approved_at := null;
  end if;

  new.updated_at := now();
  return new;
end;
$$;

create trigger objective_banks_guard
  before insert or update on public.objective_banks
  for each row execute function public.objective_banks_guard();

-- Questions change only while their bank is a draft. A bank that is gone (a lesson
-- deleted with its objectives) lets its questions go with it.
create or replace function public.bank_questions_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_bank uuid := case when tg_op = 'DELETE' then old.bank_id else new.bank_id end;
begin
  if tg_op = 'UPDATE' and new.bank_id <> old.bank_id then
    raise exception 'a question cannot move to another bank';
  end if;
  if exists (select 1 from public.objective_banks b where b.id = v_bank and b.status = 'approved') then
    raise exception 'return the practice bank to draft before changing its questions';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

create trigger bank_questions_guard
  before insert or update or delete on public.bank_questions
  for each row execute function public.bank_questions_guard();

revoke all on function public.objective_banks_guard() from public, anon, authenticated, service_role;
revoke all on function public.bank_questions_guard() from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Access
-- ---------------------------------------------------------------------------
alter table public.objective_banks enable row level security;
alter table public.bank_questions enable row level security;
alter table public.student_plans enable row level security;
alter table public.student_plan_steps enable row level security;

revoke all on public.objective_banks, public.bank_questions, public.student_plans, public.student_plan_steps
  from public, anon, authenticated, service_role;
grant select, insert, update, delete on public.objective_banks, public.bank_questions to authenticated;
grant select on public.student_plans, public.student_plan_steps to authenticated;

-- The bank's owner writes it; any teacher of a class the lesson is assigned to may read it.
create policy objective_banks_read on public.objective_banks for select to authenticated
  using (
    teacher_id = (select auth.uid())
    or exists (select 1 from public.lesson_assignments la
                where la.lesson_id = objective_banks.lesson_id and public.teaches_classroom(la.classroom_id))
  );
create policy objective_banks_insert on public.objective_banks for insert to authenticated
  with check (teacher_id = (select auth.uid()));
create policy objective_banks_update on public.objective_banks for update to authenticated
  using (teacher_id = (select auth.uid())) with check (teacher_id = (select auth.uid()));
create policy objective_banks_delete on public.objective_banks for delete to authenticated
  using (teacher_id = (select auth.uid()) and status = 'draft');

create policy bank_questions_read on public.bank_questions for select to authenticated
  using (exists (select 1 from public.objective_banks b where b.id = bank_questions.bank_id));
create policy bank_questions_write on public.bank_questions for all to authenticated
  using (exists (select 1 from public.objective_banks b where b.id = bank_questions.bank_id and b.teacher_id = (select auth.uid())))
  with check (exists (select 1 from public.objective_banks b where b.id = bank_questions.bank_id and b.teacher_id = (select auth.uid())));

-- Plans are written only by functions. Teachers of the class read them; a student reads their own.
create policy student_plans_read on public.student_plans for select to authenticated
  using (student_id = (select auth.uid()) or public.teaches_classroom(classroom_id));
create policy student_plan_steps_read on public.student_plan_steps for select to authenticated
  using (exists (select 1 from public.student_plans p where p.id = student_plan_steps.plan_id));

-- ---------------------------------------------------------------------------
-- Building plans
-- ---------------------------------------------------------------------------
create or replace function public.build_class_plans(p_classroom_id uuid)
returns table (plans_created integer, steps_added integer, students_with_plans integer, objectives_waiting integer)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_created integer;
  v_added integer;
  v_waiting integer;
begin
  if p_classroom_id is null or not public.teaches_classroom(p_classroom_id) then
    raise exception 'only a teacher of this class can build its plans';
  end if;

  -- 1. A plan for each student who has a gap or a developing objective with an approved bank.
  with needs as (
    select m.student_id
      from public.classroom_mastery(p_classroom_id) m
      join public.objective_banks b on b.objective_id = m.objective_id and b.status = 'approved'
     where m.status in ('gap', 'developing')
  )
  insert into public.student_plans (classroom_id, student_id, created_by)
  select distinct p_classroom_id, n.student_id, (select auth.uid())
    from needs n
   where not exists (select 1 from public.student_plans p
                      where p.classroom_id = p_classroom_id and p.student_id = n.student_id and p.status = 'active')
  on conflict do nothing;
  get diagnostics v_created = row_count;

  -- 2. The missing steps: gaps first, weakest first, then lesson order.
  with needs as (
    select m.student_id, m.objective_id, m.status, m.accuracy, m.objective_position, m.top_misconception,
           b.id as bank_id, b.remedies
      from public.classroom_mastery(p_classroom_id) m
      join public.objective_banks b on b.objective_id = m.objective_id and b.status = 'approved'
     where m.status in ('gap', 'developing')
  ),
  fresh as (
    select p.id as plan_id, n.*,
           coalesce((select max(s.position) + 1 from public.student_plan_steps s where s.plan_id = p.id), 0)
             + row_number() over (partition by p.id order by (n.status = 'gap') desc, n.accuracy, n.objective_position, n.objective_id) - 1
             as position
      from needs n
      join public.student_plans p on p.classroom_id = p_classroom_id and p.student_id = n.student_id and p.status = 'active'
     where not exists (select 1 from public.student_plan_steps s where s.plan_id = p.id and s.objective_id = n.objective_id)
  )
  insert into public.student_plan_steps (plan_id, objective_id, bank_id, position, status, start_status, start_accuracy, misconception, hint)
  select f.plan_id, f.objective_id, f.bank_id, f.position, 'queued', f.status, f.accuracy, f.top_misconception,
         (select r ->> 'hint' from jsonb_array_elements(f.remedies) r
           where f.top_misconception is not null and r ->> 'misconception' = f.top_misconception limit 1)
    from fresh f;
  get diagnostics v_added = row_count;

  -- 3. At most 3 steps in hand at a time (a step waiting for the teacher counts).
  with queued as (
    select s.id,
           row_number() over (partition by s.plan_id order by s.position) as rn,
           (select count(*) from public.student_plan_steps a
             where a.plan_id = s.plan_id and a.status in ('active', 'needs_teacher')) as in_hand
      from public.student_plan_steps s
      join public.student_plans p on p.id = s.plan_id
     where p.classroom_id = p_classroom_id and p.status = 'active' and s.status = 'queued'
  )
  update public.student_plan_steps s
     set status = 'active'
    from queued q
   where s.id = q.id and q.in_hand + q.rn <= 3;

  update public.student_plans p set updated_at = now()
   where p.classroom_id = p_classroom_id and p.status = 'active' and (v_created > 0 or v_added > 0);

  select count(distinct m.objective_id)::int into v_waiting
    from public.classroom_mastery(p_classroom_id) m
   where m.status in ('gap', 'developing')
     and not exists (select 1 from public.objective_banks b where b.objective_id = m.objective_id and b.status = 'approved');

  return query
  select v_created, v_added,
         (select count(*)::int from public.student_plans p where p.classroom_id = p_classroom_id and p.status = 'active'),
         v_waiting;
end;
$$;

alter function public.build_class_plans(uuid) owner to postgres;
revoke all on function public.build_class_plans(uuid) from public, anon, service_role;
grant execute on function public.build_class_plans(uuid) to authenticated;

commit;
