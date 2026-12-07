-- Growth and Scale: adoption and impact for the school (approved 2026-12-06), plus three security fixes.
--
-- 1. A new plan feature, adoption_analytics, on Growth and Scale.
-- 2. school_adoption: school totals for a period. No per-teacher rows, so no teacher ranking.
-- 3. school_class_trend: active students per class, week by week.
-- 4. Functions created later are no longer executable by anon or PUBLIC by default.
-- 5. Only teachers may read the global AI budget row.
--
-- Every number comes from rows that already exist. Sign-ins and "recommendations reviewed"
-- have no data source, so they are not returned at all; the page says they are not measured.
begin;

-- ------------------------------------------------------------------ 1. feature

update public.school_plan_catalog
   set features = array_append(features, 'adoption_analytics')
 where plan in ('growth', 'scale')
   and not 'adoption_analytics' = any (features);

-- ------------------------------------------------------------------ 2. school totals

-- Teacher activity counts only work done for an open class of this school, in the period:
-- a lesson assigned (credited to the class lead), a class analysis, an intervention created
-- or approved, an Axis run, or a plan step the teacher resolved.
create or replace function public.school_adoption(p_school_id uuid, p_days integer default 28)
returns table (
  period_days integer,
  teachers bigint,
  active_teachers bigint,
  classes bigint,
  classes_with_lessons bigint,
  lessons_assigned bigint,
  analyses_run bigint,
  interventions_created bigint,
  interventions_approved bigint,
  follow_ups_measured bigint,
  follow_ups_comparable bigint,
  students_waiting bigint,
  flags_resolved bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_days integer := least(greatest(coalesce(p_days, 28), 7), 180);
  v_from timestamptz := now() - make_interval(days => v_days);
begin
  if not public.has_active_school_role(p_school_id, array['owner', 'admin']) then
    raise exception 'active school Owner or Admin required';
  end if;
  if not public.school_has_feature(p_school_id, 'adoption_analytics') then
    raise exception 'school plan does not include this feature';
  end if;

  return query
  with open_classes as (
    select c.id, c.teacher_id from public.classrooms c
     where c.school_id = p_school_id and c.archived_at is null
  ),
  staff as (select t.id from public.school_teacher_ids(p_school_id) t(id)),
  acts as (
    select c.teacher_id as who from public.lesson_assignments la
      join open_classes c on c.id = la.classroom_id
     where la.assigned_at >= v_from and la.archived_at is null
    union all
    select a.teacher_id from public.learning_analyses a
      join open_classes c on c.id = a.classroom_id where a.created_at >= v_from
    union all
    select i.teacher_id from public.interventions i
      join open_classes c on c.id = i.classroom_id
     where i.created_at >= v_from or i.approved_at >= v_from
    union all
    select r.teacher_id from public.main_agent_runs r
      join open_classes c on c.id = r.classroom_id where r.started_at >= v_from
    union all
    select s.resolved_by from public.student_plan_steps s
      join public.student_plans p on p.id = s.plan_id
      join open_classes c on c.id = p.classroom_id
     where s.resolved_at >= v_from and s.resolved_by is not null
  ),
  measured as (
    select e.comparable from public.intervention_evaluations e
      join open_classes c on c.id = e.classroom_id
     where e.scope = 'class' and e.followup_attempts > 0 and e.updated_at >= v_from
  )
  select
    v_days,
    (select count(*) from staff),
    (select count(distinct a.who) from acts a join staff s on s.id = a.who),
    (select count(*) from open_classes),
    (select count(distinct la.classroom_id) from public.lesson_assignments la
       join open_classes c on c.id = la.classroom_id where la.archived_at is null),
    (select count(*) from public.lesson_assignments la
       join open_classes c on c.id = la.classroom_id
      where la.assigned_at >= v_from and la.archived_at is null),
    (select count(*) from public.learning_analyses a
       join open_classes c on c.id = a.classroom_id where a.created_at >= v_from),
    (select count(*) from public.interventions i
       join open_classes c on c.id = i.classroom_id where i.created_at >= v_from),
    (select count(*) from public.interventions i
       join open_classes c on c.id = i.classroom_id where i.approved_at >= v_from),
    (select count(*) from measured),
    (select count(*) from measured m where m.comparable),
    (select count(distinct p.student_id) from public.student_plan_steps s
       join public.student_plans p on p.id = s.plan_id and p.status = 'active'
       join open_classes c on c.id = p.classroom_id
      where s.status = 'needs_teacher'),
    (select count(*) from public.student_plan_steps s
       join public.student_plans p on p.id = s.plan_id
       join open_classes c on c.id = p.classroom_id
      where s.resolved_at >= v_from);
end;
$$;

-- ------------------------------------------------------------------ 3. class trend

-- One row per open class and week. enrolled is the number of students enrolled at the end of
-- that week; active is how many of them studied a lesson or sent a challenge that week.
-- A week with nobody enrolled returns enrolled = 0 so the page can say "no students yet".
create or replace function public.school_class_trend(p_school_id uuid, p_weeks integer default 8)
returns table (
  classroom_id uuid,
  class_name text,
  week_start date,
  enrolled bigint,
  active bigint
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
  if not public.school_has_feature(p_school_id, 'adoption_analytics') then
    raise exception 'school plan does not include this feature';
  end if;

  return query
  with weeks as (
    select (date_trunc('week', now()) - make_interval(weeks => g))::date as start
      from generate_series(0, least(greatest(coalesce(p_weeks, 8), 4), 26) - 1) g
  ),
  open_classes as (
    select c.id, c.name from public.classrooms c
     where c.school_id = p_school_id and c.archived_at is null
  ),
  work as (
    select la.classroom_id, sp.student_id, sp.studied_at as at
      from public.lesson_assignments la
      join open_classes c on c.id = la.classroom_id
      join public.lesson_study_progress sp on sp.assignment_id = la.id
     where la.archived_at is null
    union all
    select la.classroom_id, sb.student_id, sb.submitted_at
      from public.lesson_assignments la
      join open_classes c on c.id = la.classroom_id
      join public.assessments q on q.lesson_id = la.lesson_id and q.kind = 'challenge'
      join public.submissions sb on sb.assessment_id = q.id
     where la.archived_at is null
  )
  select c.id, c.name, w.start,
         (select count(*) from public.school_enrollments e
           where e.classroom_id = c.id
             and e.started_at < w.start + 7
             and (e.ended_at is null or e.ended_at >= w.start + 7)),
         (select count(distinct k.student_id) from work k
            join public.school_enrollments e
              on e.classroom_id = k.classroom_id and e.student_id = k.student_id
             and k.at between e.started_at and coalesce(e.ended_at, now())
           where k.classroom_id = c.id and k.at >= w.start and k.at < w.start + 7)
    from open_classes c
   cross join weeks w
   order by c.name, w.start;
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array['school_adoption(uuid, integer)', 'school_class_trend(uuid, integer)'] loop
    execute format('alter function public.%s owner to postgres', f);
    execute format('revoke all on function public.%s from public, anon, service_role', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- ------------------------------------------------------------------ 4. default privileges

-- Migration 058 revoked anon from every SECURITY DEFINER function that existed then. A function
-- added later was still executable by anon unless its migration revoked it. From here on a new
-- function starts with no EXECUTE for PUBLIC or anon; signed-in users keep the schema default,
-- and each migration still grants what it needs.
alter default privileges revoke execute on functions from public;
alter default privileges in schema public revoke execute on functions from anon;

-- ------------------------------------------------------------------ 5. global AI budget

drop policy if exists main_agent_budget_read on public.main_agent_budget;
create policy main_agent_budget_read
  on public.main_agent_budget for select to authenticated
  using (public.is_teacher());

commit;
