-- Individual plans, phase C: the student works through their own plan.
--
-- plan_attempts holds every practice answer (round 0) and every mastery-check answer
-- (rounds 1 and 2). Students never read bank tables; these functions hand them one
-- question at a time without its answer, and grade on the server.
--
-- Rules (owner decision, 2026-12-05, phase C):
--   practice    adaptive: a right answer moves up a level, a wrong one moves down.
--   check opens round 1: 4 practice answers including a right medium or hard one,
--                        or every practice question answered, or 8 answers in all.
--               round 2: 3 more practice answers since round 1, 2 of them right,
--                        or 6 more answers in all.
--   check       3 questions the student has not seen. Mastered = all 3 right, the
--               map's 80% rule on 3 answers. Two failed rounds: "needs your help".
--   mastered    the next waiting step starts, keeping at most 3 in hand.
begin;

create table public.plan_attempts (
  id uuid primary key default gen_random_uuid(),
  step_id uuid not null references public.student_plan_steps(id) on delete cascade,
  question_id uuid not null references public.bank_questions(id) on delete cascade,
  round integer not null check (round between 0 and 2),
  choice_index integer not null check (choice_index between 0 and 5),
  is_correct boolean not null,
  created_at timestamptz not null default clock_timestamp()
);
create index plan_attempts_step_idx on public.plan_attempts (step_id, round, created_at);
create unique index plan_attempts_one_check_answer on public.plan_attempts (step_id, question_id) where round > 0;

alter table public.plan_attempts enable row level security;
revoke all on public.plan_attempts from public, anon, authenticated, service_role;
grant select on public.plan_attempts to authenticated;
-- Through the step: its plan's student, or a teacher of the plan's class.
create policy plan_attempts_read on public.plan_attempts for select to authenticated
  using (exists (select 1 from public.student_plan_steps s where s.id = plan_attempts.step_id));

-- ---------------------------------------------------------------------------
-- Internal helpers (not callable by clients)
-- ---------------------------------------------------------------------------

-- The step, locked, if it belongs to the caller and is one they may work on.
create or replace function public.plan_own_step(p_step_id uuid, p_for_update boolean default false)
returns public.student_plan_steps
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_step public.student_plan_steps;
begin
  if p_for_update then
    select s.* into v_step from public.student_plan_steps s
      join public.student_plans p on p.id = s.plan_id
     where s.id = p_step_id and p.student_id = (select auth.uid()) and p.status = 'active'
     for update of s;
  else
    select s.* into v_step from public.student_plan_steps s
      join public.student_plans p on p.id = s.plan_id
     where s.id = p_step_id and p.student_id = (select auth.uid()) and p.status = 'active';
  end if;
  if v_step.id is null then
    raise exception 'that plan step is not yours';
  end if;
  return v_step;
end;
$$;

-- Whether the next mastery check may start, and why not.
create or replace function public.plan_check_state(p_step public.student_plan_steps)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_since timestamptz;
  v_answers integer;
  v_right integer;
  v_right_hard integer;
  v_distinct integer;
  v_total integer;
begin
  if p_step.status <> 'active' then
    return jsonb_build_object('open', false, 'round', p_step.check_rounds + 1, 'reason', 'closed');
  end if;
  select max(a.created_at) into v_since from public.plan_attempts a where a.step_id = p_step.id and a.round > 0;
  select count(*), count(*) filter (where a.is_correct),
         count(*) filter (where a.is_correct and q.difficulty in ('medium', 'hard')),
         count(distinct a.question_id)
    into v_answers, v_right, v_right_hard, v_distinct
    from public.plan_attempts a join public.bank_questions q on q.id = a.question_id
   where a.step_id = p_step.id and a.round = 0 and (v_since is null or a.created_at > v_since);
  select count(*) into v_total from public.bank_questions q where q.bank_id = p_step.bank_id and q.purpose = 'practice';

  -- A student who keeps missing stays on easy questions, so a fixed number of answers
  -- also opens the check: failing it is what tells the teacher they need help.
  if p_step.check_rounds = 0 then
    return jsonb_build_object('open', (v_answers >= 4 and v_right_hard >= 1) or v_distinct >= v_total or v_answers >= 8,
      'round', 1, 'answers', v_answers, 'needed', 4, 'reason', 'practice');
  end if;
  return jsonb_build_object('open', (v_answers >= 3 and v_right >= 2) or v_answers >= 6,
    'round', 2, 'answers', v_answers, 'right', v_right, 'needed', 3, 'reason', 'practice_again');
end;
$$;

revoke all on function public.plan_own_step(uuid, boolean) from public, anon, authenticated, service_role;
revoke all on function public.plan_check_state(public.student_plan_steps) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- What the student sees
-- ---------------------------------------------------------------------------

-- The caller's own plans: every step, with the bank's explanation, example, the hint for
-- their mistake and their teacher's materials. No question and no answer.
create or replace function public.my_plan()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(step order by step ->> 'classroom_name', (step ->> 'position')::int), '[]'::jsonb)
    from (
      select jsonb_build_object(
               'step_id', s.id,
               'classroom_id', p.classroom_id,
               'classroom_name', c.name,
               'position', s.position,
               'status', s.status,
               'objective', o.statement,
               'lesson_id', l.id,
               'lesson_title', l.title,
               'start_status', s.start_status,
               'start_accuracy', s.start_accuracy,
               'misconception', s.misconception,
               'hint', s.hint,
               'check_rounds', s.check_rounds,
               'mastered_at', s.mastered_at,
               'explanation', case when s.status <> 'queued' then b.explanation end,
               'worked_example', case when s.status <> 'queued' then b.worked_example end,
               'teacher_note', case when s.status <> 'queued' then b.teacher_note end,
               'teacher_link', case when s.status <> 'queued' then b.teacher_link end,
               'practice_answers', (select count(*) from public.plan_attempts a where a.step_id = s.id and a.round = 0),
               'practice_right', (select count(*) from public.plan_attempts a where a.step_id = s.id and a.round = 0 and a.is_correct),
               'check', public.plan_check_state(s),
               'assignment_id', (select la.id from public.lesson_assignments la
                                  where la.lesson_id = l.id and la.classroom_id = p.classroom_id limit 1)
             ) as step
        from public.student_plans p
        join public.classrooms c on c.id = p.classroom_id
        join public.student_plan_steps s on s.plan_id = p.id
        join public.lesson_objectives o on o.id = s.objective_id
        join public.lessons l on l.id = o.lesson_id
        join public.objective_banks b on b.id = s.bank_id
       where p.student_id = (select auth.uid()) and p.status = 'active'
    ) steps;
$$;

-- The next practice question, chosen by level, without its answer.
create or replace function public.next_practice_question(p_step_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_step public.student_plan_steps := public.plan_own_step(p_step_id);
  v_last record;
  v_target integer := 0;
  v_question record;
begin
  if v_step.status <> 'active' then
    raise exception 'this step is not open for practice';
  end if;
  select a.question_id, a.is_correct,
         case q.difficulty when 'easy' then 0 when 'medium' then 1 else 2 end as level
    into v_last
    from public.plan_attempts a join public.bank_questions q on q.id = a.question_id
   where a.step_id = v_step.id and a.round = 0
   order by a.created_at desc limit 1;
  if v_last.question_id is not null then
    v_target := greatest(0, least(2, v_last.level + case when v_last.is_correct then 1 else -1 end));
  end if;

  select q.id, q.prompt, q.kind, q.options, q.difficulty, q.hint
    into v_question
    from public.bank_questions q
    left join lateral (
      select count(*) as tries, max(a.created_at) as last_at
        from public.plan_attempts a where a.step_id = v_step.id and a.question_id = q.id and a.round = 0
    ) t on true
   where q.bank_id = v_step.bank_id and q.purpose = 'practice'
   order by (q.id = v_last.question_id),
            abs(case q.difficulty when 'easy' then 0 when 'medium' then 1 else 2 end - v_target),
            t.tries, t.last_at nulls first, q.position
   limit 1;

  return jsonb_build_object('question_id', v_question.id, 'prompt', v_question.prompt, 'kind', v_question.kind,
    'options', to_jsonb(v_question.options), 'difficulty', v_question.difficulty, 'hint', v_question.hint);
end;
$$;

create or replace function public.answer_practice(p_step_id uuid, p_question_id uuid, p_choice integer)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_step public.student_plan_steps := public.plan_own_step(p_step_id, true);
  v_question public.bank_questions;
  v_correct boolean;
begin
  if v_step.status <> 'active' then
    raise exception 'this step is not open for practice';
  end if;
  select q.* into v_question from public.bank_questions q
   where q.id = p_question_id and q.bank_id = v_step.bank_id and q.purpose = 'practice';
  if v_question.id is null then
    raise exception 'that question is not part of this practice';
  end if;
  if p_choice is null or p_choice < 0 or p_choice >= array_length(v_question.options, 1) then
    raise exception 'choose one of the options';
  end if;
  v_correct := p_choice = v_question.correct_index;
  insert into public.plan_attempts (step_id, question_id, round, choice_index, is_correct)
  values (v_step.id, v_question.id, 0, p_choice, v_correct);
  return jsonb_build_object('correct', v_correct, 'correct_index', v_question.correct_index,
    'explanation', v_question.explanation, 'check', public.plan_check_state(v_step));
end;
$$;

-- The 3 check questions of the next round, once it is open. Never the practice ones.
create or replace function public.mastery_check_questions(p_step_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_step public.student_plan_steps := public.plan_own_step(p_step_id);
  v_state jsonb := public.plan_check_state(v_step);
begin
  if not (v_state ->> 'open')::boolean then
    raise exception 'the mastery check is not open yet';
  end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object('question_id', q.id, 'prompt', q.prompt, 'kind', q.kind,
             'options', to_jsonb(q.options)) order by q.position), '[]'::jsonb)
      from (select * from public.bank_questions
             where bank_id = v_step.bank_id and purpose = 'check'
             order by position offset v_step.check_rounds * 3 limit 3) q
  );
end;
$$;

create or replace function public.submit_mastery_check(p_step_id uuid, p_answers jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_step public.student_plan_steps := public.plan_own_step(p_step_id, true);
  v_state jsonb := public.plan_check_state(v_step);
  v_round integer := v_step.check_rounds + 1;
  v_ids uuid[];
  v_qid uuid;
  v_right integer := 0;
  v_results jsonb := '[]'::jsonb;
  v_question public.bank_questions;
  v_choice integer;
  v_status text;
  v_in_hand integer;
begin
  if not (v_state ->> 'open')::boolean then
    raise exception 'the mastery check is not open yet';
  end if;
  select array_agg(id order by position) into v_ids
    from (select id, position from public.bank_questions
           where bank_id = v_step.bank_id and purpose = 'check'
           order by position offset v_step.check_rounds * 3 limit 3) q;
  if v_ids is null or array_length(v_ids, 1) <> 3
     or jsonb_typeof(p_answers) <> 'object'
     or (select count(*) from jsonb_object_keys(p_answers)) <> 3
     or exists (select 1 from jsonb_object_keys(p_answers) k where k::uuid <> all (v_ids)) then
    raise exception 'answer the 3 questions of this check';
  end if;

  foreach v_qid in array v_ids loop
    select q.* into v_question from public.bank_questions q where q.id = v_qid;
    v_choice := (p_answers ->> v_question.id::text)::integer;
    if v_choice is null or v_choice < 0 or v_choice >= array_length(v_question.options, 1) then
      raise exception 'answer the 3 questions of this check';
    end if;
    insert into public.plan_attempts (step_id, question_id, round, choice_index, is_correct)
    values (v_step.id, v_question.id, v_round, v_choice, v_choice = v_question.correct_index);
    if v_choice = v_question.correct_index then v_right := v_right + 1; end if;
    v_results := v_results || jsonb_build_object('question_id', v_question.id, 'correct', v_choice = v_question.correct_index,
      'correct_index', v_question.correct_index, 'explanation', v_question.explanation);
  end loop;

  if v_right = 3 then
    v_status := 'mastered';
    update public.student_plan_steps set status = 'mastered', mastered_at = now(), check_rounds = v_round where id = v_step.id;
    -- The next waiting step starts, keeping at most 3 in hand.
    select count(*) into v_in_hand from public.student_plan_steps
     where plan_id = v_step.plan_id and status in ('active', 'needs_teacher');
    if v_in_hand < 3 then
      update public.student_plan_steps set status = 'active'
       where id = (select id from public.student_plan_steps
                    where plan_id = v_step.plan_id and status = 'queued' order by position limit 1);
    end if;
  elsif v_round >= 2 then
    v_status := 'needs_teacher';
    update public.student_plan_steps set status = 'needs_teacher', check_rounds = v_round where id = v_step.id;
  else
    v_status := 'active';
    update public.student_plan_steps set check_rounds = v_round where id = v_step.id;
  end if;
  update public.student_plans set updated_at = now() where id = v_step.plan_id;

  return jsonb_build_object('passed', v_right = 3, 'right', v_right, 'total', 3, 'round', v_round,
    'status', v_status, 'results', v_results);
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array['my_plan()', 'next_practice_question(uuid)', 'answer_practice(uuid, uuid, integer)',
                           'mastery_check_questions(uuid)', 'submit_mastery_check(uuid, jsonb)'] loop
    execute format('alter function public.%s owner to postgres', f);
    execute format('revoke all on function public.%s from public, anon, service_role', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end;
$$;

commit;
