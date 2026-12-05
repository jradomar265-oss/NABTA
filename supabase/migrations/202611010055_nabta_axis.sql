-- NABTA Axis: the follow-up centre, with one level for each plan.
--   Core      core      the agent reads results and names the weak point
--   Growth    expanded  it also prepares practice and compares the result
--   Scale     advanced  owners and admins also see every class in one view
-- A class outside a school keeps the expanded level. An expired plan has no level.
begin;

update public.school_plan_catalog set features = features || '{axis_core}'::text[];
update public.school_plan_catalog set features = features || '{axis_expanded}'::text[] where plan in ('growth', 'scale');
update public.school_plan_catalog set features = features || '{axis_advanced}'::text[] where plan = 'scale';

create function public.classroom_axis_level(p_classroom_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
           when c.school_id is null then 'expanded'
           when public.school_has_feature(c.school_id, 'axis_advanced') then 'advanced'
           when public.school_has_feature(c.school_id, 'axis_expanded') then 'expanded'
           when public.school_has_feature(c.school_id, 'axis_core') then 'core'
           else 'none'
         end
    from public.classrooms c
   where c.id = p_classroom_id
     and public.leads_classroom(c.id);
$$;

-- Every open class of the school, as totals without student names. The rules for "weak"
-- are those of the agent (src/lib/learning/analysis.ts): at least 3 answers from 2
-- students, and at most 60% correct. Only first attempts count, only work done while the
-- student was enrolled, and a follow-up with enough answers replaces the first check.
create function public.school_axis(p_school_id uuid)
returns table (
  classroom_id uuid,
  class_name text,
  teacher_name text,
  students bigint,
  objectives_checked bigint,
  weak_objectives bigint,
  weakest_objective text,
  weakest_percent integer,
  practice_waiting bigint,
  practice_with_students bigint,
  last_before integer,
  last_after integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.has_active_school_role(p_school_id, array['owner', 'admin']) then
    raise exception 'active school Owner or Admin required';
  end if;
  if not public.school_has_feature(p_school_id, 'axis_advanced') then
    raise exception 'school plan does not include this feature';
  end if;

  return query
  with rooms as (
    select c.id, c.name, c.teacher_id
      from public.classrooms c
     where c.school_id = p_school_id and c.archived_at is null
  ),
  goals as (
    select distinct r.id as room, o.id as objective, o.statement, o.lesson_id
      from rooms r
      join public.lesson_assignments la on la.classroom_id = r.id and la.archived_at is null
      join public.lessons l on l.id = la.lesson_id and l.teacher_id = r.teacher_id
      join public.lesson_objectives o on o.lesson_id = l.id and o.approved
  ),
  checks as (
    select g.room, g.objective, g.statement,
           case when a.kind = 'follow_up' then a.id end as follow_up,
           max(a.created_at) as made_at,
           count(*) as answers,
           count(distinct s.student_id) as answered_by,
           avg(sa.is_correct::integer) as accuracy
      from goals g
      join public.assessments a on a.lesson_id = g.lesson_id
      join public.questions q on q.assessment_id = a.id and q.objective_id = g.objective
      join public.submissions s on s.assessment_id = a.id and s.attempt_no = 1
      join public.school_enrollments e
        on e.classroom_id = g.room and e.student_id = s.student_id and e.status = 'active' and s.submitted_at >= e.started_at
      join public.student_answers sa on sa.submission_id = s.id and sa.question_id = q.id
     where a.kind = 'challenge'
        or (a.kind = 'follow_up' and exists (
              select 1 from public.interventions i
               where i.id = a.intervention_id and i.classroom_id = g.room and i.scope = 'class'))
     group by 1, 2, 3, 4
  ),
  newest as (
    select distinct on (k.room, k.objective) k.*
      from checks k
     where k.answers >= 3 and k.answered_by >= 2
     order by k.room, k.objective, (k.follow_up is null), k.made_at desc
  ),
  weakest as (
    select distinct on (w.room) w.room, w.statement, round(w.accuracy * 100)::integer as percent
      from newest w
     where w.accuracy <= 0.6
     order by w.room, w.accuracy, w.answers desc
  ),
  latest as (
    select distinct on (v.classroom_id) v.classroom_id as room,
           round(v.baseline_average)::integer as before, round(v.followup_average)::integer as after
      from public.intervention_evaluations v
      join rooms r on r.id = v.classroom_id
     where v.scope = 'class' and v.comparable
     order by v.classroom_id, v.created_at desc
  )
  select r.id, r.name, coalesce(nullif(p.display_name, ''), 'Teacher'),
         (select count(*) from public.school_enrollments e where e.classroom_id = r.id and e.status = 'active'),
         (select count(*) from newest x where x.room = r.id),
         (select count(*) from newest x where x.room = r.id and x.accuracy <= 0.6),
         w.statement, w.percent,
         (select count(*) from public.interventions i
           where i.classroom_id = r.id and i.scope = 'class' and i.status in ('draft', 'approved')
             and not exists (select 1 from public.main_agent_approvals m where m.step_id = i.id::text and m.status = 'rejected')),
         (select count(*) from public.interventions i
           where i.classroom_id = r.id and i.scope = 'class' and i.status in ('assigned', 'completed')),
         t.before, t.after
    from rooms r
    join public.profiles p on p.id = r.teacher_id
    left join weakest w on w.room = r.id
    left join latest t on t.room = r.id
   order by w.percent nulls last, r.name;
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array['classroom_axis_level(uuid)', 'school_axis(uuid)'] loop
    execute format('alter function public.%s owner to postgres', f);
    execute format('revoke all on function public.%s from public, anon, service_role', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

commit;