-- Individual plans, phase A: what each wrong option reveals, and a mastery map per student.
--
-- 1. answer_keys.option_misconceptions: one note per option, aligned with questions.options.
--    The correct option's note is ''. It lives in answer_keys, so students can never read it
--    (answer_keys has no student policy), because it would reveal which options are wrong.
-- 2. classroom_mastery(classroom): for every current student of the class and every
--    objective the class was assessed on, the answers, the share correct and a status.
--    It is computed from stored answers only: no AI, no estimates.
--
-- Status policy (owner decision, 2026-12-05):
--   insufficient  fewer than 3 answers on the objective
--   mastered      80% or more correct
--   developing    60% to 79%
--   gap           below 60%
begin;

alter table public.answer_keys
  add column if not exists option_misconceptions text[]
  check (
    option_misconceptions is null
    or (array_length(option_misconceptions, 1) between 2 and 6
        and char_length(array_to_string(option_misconceptions, '')) <= 1200)
  );

comment on column public.answer_keys.option_misconceptions is
  'Per option, the misunderstanding that leads to choosing it; empty for the correct option. Teacher-only.';

create or replace function public.classroom_mastery(p_classroom_id uuid)
returns table (
  student_id uuid,
  student_name text,
  lesson_id uuid,
  lesson_title text,
  objective_id uuid,
  objective_statement text,
  objective_position integer,
  answers integer,
  correct integer,
  accuracy integer,
  status text,
  top_misconception text,
  misconception_count integer,
  last_answered_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_classroom_id is null or not public.teaches_classroom(p_classroom_id) then
    raise exception 'only a teacher of this class can read its mastery map';
  end if;

  return query
  with members as (
    select m.student_id
      from public.classroom_memberships m
     where m.classroom_id = p_classroom_id
  ),
  graded as (
    select s.student_id,
           q.objective_id,
           a.is_correct,
           s.submitted_at,
           case when not a.is_correct and k.option_misconceptions is not null
                then nullif(btrim(k.option_misconceptions[a.choice_index + 1]), '')
           end as misconception
      from public.submissions s
      join members mb on mb.student_id = s.student_id
      join public.student_answers a on a.submission_id = s.id
      join public.questions q on q.id = a.question_id
      join public.assessments asm on asm.id = s.assessment_id
      left join public.answer_keys k on k.question_id = q.id
     where q.objective_id is not null
       and exists (
         select 1 from public.lesson_assignments la
          where la.lesson_id = asm.lesson_id and la.classroom_id = p_classroom_id
       )
  ),
  totals as (
    select g.student_id, g.objective_id,
           count(*)::int as answers,
           count(*) filter (where g.is_correct)::int as correct,
           max(g.submitted_at) as last_answered_at
      from graded g
     group by g.student_id, g.objective_id
  ),
  mistakes as (
    select distinct on (g.student_id, g.objective_id)
           g.student_id, g.objective_id, g.misconception, count(*)::int as times
      from graded g
     where g.misconception is not null
     group by g.student_id, g.objective_id, g.misconception
     order by g.student_id, g.objective_id, count(*) desc, g.misconception
  )
  select t.student_id,
         coalesce(nullif(btrim(p.display_name), ''), 'Student'),
         o.lesson_id,
         l.title,
         t.objective_id,
         o.statement,
         o.position,
         t.answers,
         t.correct,
         round(100.0 * t.correct / t.answers)::int,
         case
           when t.answers < 3 then 'insufficient'
           when t.correct * 100 >= t.answers * 80 then 'mastered'
           when t.correct * 100 >= t.answers * 60 then 'developing'
           else 'gap'
         end,
         -- A single slip is not a pattern: a misconception is named after two picks.
         case when mi.times >= 2 then mi.misconception end,
         coalesce(mi.times, 0),
         t.last_answered_at
    from totals t
    join public.lesson_objectives o on o.id = t.objective_id
    join public.lessons l on l.id = o.lesson_id
    join public.profiles p on p.id = t.student_id
    left join mistakes mi on mi.student_id = t.student_id and mi.objective_id = t.objective_id
   order by l.title, o.position, p.display_name;
end;
$$;

alter function public.classroom_mastery(uuid) owner to postgres;
revoke all on function public.classroom_mastery(uuid) from public, anon, service_role;
grant execute on function public.classroom_mastery(uuid) to authenticated;

commit;
