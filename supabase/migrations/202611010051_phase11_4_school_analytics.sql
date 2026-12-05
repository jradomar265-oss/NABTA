-- Phase 11.4: read-only school analytics and the scoped student academic record.
-- No new learning data is stored. Both functions are limited to school
-- classrooms, and to work done while the student was enrolled, so a school never
-- sees a student's standalone learning or activity from before they joined.
-- Owner/Admin see the whole school; a teacher sees only their own classes.
begin;

create or replace function public.school_class_analytics(p_school_id uuid)
returns table (
  classroom_id uuid,
  class_name text,
  teacher_name text,
  student_count bigint,
  active_students bigint,
  assignment_count bigint,
  study_rate numeric,
  average_score numeric,
  last_activity timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_role text := public.current_school_role(p_school_id);
begin
  if v_role is null or v_role not in ('owner', 'admin', 'teacher') then
    raise exception 'active school staff membership required';
  end if;

  return query
  with scoped as (
    select c.id, c.name, p.display_name as teacher
      from public.classrooms c
      join public.profiles p on p.id = c.teacher_id
     where c.school_id = p_school_id
       and c.archived_at is null
       and (v_role in ('owner', 'admin') or c.teacher_id = (select auth.uid()))
  ),
  enrolled as (
    select e.classroom_id, e.student_id, e.started_at
      from public.school_enrollments e
      join scoped s on s.id = e.classroom_id
     where e.status = 'active'
  ),
  assigned as (
    select la.id, la.classroom_id, la.lesson_id
      from public.lesson_assignments la
      join scoped s on s.id = la.classroom_id
     where la.archived_at is null
  ),
  studied as (
    select a.classroom_id, sp.student_id, sp.studied_at
      from assigned a
      join public.lesson_study_progress sp on sp.assignment_id = a.id
      join enrolled e on e.classroom_id = a.classroom_id and e.student_id = sp.student_id
     where sp.studied_at >= e.started_at
  ),
  attempts as (
    select a.classroom_id, sb.student_id, sb.assessment_id, sb.submitted_at,
           sb.score::numeric / nullif(sb.total, 0) * 100 as percent
      from assigned a
      join public.assessments q on q.lesson_id = a.lesson_id and q.kind = 'challenge'
      join public.submissions sb on sb.assessment_id = q.id
      join enrolled e on e.classroom_id = a.classroom_id and e.student_id = sb.student_id
     where sb.submitted_at >= e.started_at
  ),
  best as (
    select t.classroom_id, t.student_id, t.assessment_id, max(t.percent) as percent
      from attempts t group by 1, 2, 3
  ),
  activity as (
    select d.classroom_id, d.student_id, d.studied_at as at from studied d
    union all
    select t.classroom_id, t.student_id, t.submitted_at from attempts t
  )
  select s.id, s.name, s.teacher,
         (select count(*) from enrolled e where e.classroom_id = s.id),
         (select count(distinct v.student_id) from activity v
           where v.classroom_id = s.id and v.at >= now() - interval '7 days'),
         (select count(*) from assigned a where a.classroom_id = s.id),
         (select round(count(*)::numeric * 100 / nullif(
             (select count(*) from enrolled e where e.classroom_id = s.id)
             * (select count(*) from assigned a where a.classroom_id = s.id), 0), 0)
            from studied d where d.classroom_id = s.id),
         (select round(avg(b.percent), 0) from best b where b.classroom_id = s.id),
         (select max(v.at) from activity v where v.classroom_id = s.id)
    from scoped s
   order by s.name;
end;
$$;
alter function public.school_class_analytics(uuid) owner to postgres;
revoke all on function public.school_class_analytics(uuid) from public, anon, service_role;
grant execute on function public.school_class_analytics(uuid) to authenticated;

create or replace function public.school_student_record(p_school_id uuid, p_student_id uuid)
returns table (
  classroom_id uuid,
  class_name text,
  lesson_title text,
  assigned_at timestamptz,
  due_at timestamptz,
  studied_at timestamptz,
  attempts bigint,
  best_percent numeric,
  last_submitted timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_role text := public.current_school_role(p_school_id);
begin
  if v_role is null or v_role not in ('owner', 'admin', 'teacher') then
    raise exception 'active school staff membership required';
  end if;

  return query
  select c.id, c.name, l.title, la.assigned_at, la.due_at,
         sp.studied_at, work.attempts, work.best_percent, work.last_submitted
    from public.school_enrollments e
    join public.classrooms c on c.id = e.classroom_id
    join public.lesson_assignments la on la.classroom_id = c.id and la.archived_at is null
    join public.lessons l on l.id = la.lesson_id
    left join public.lesson_study_progress sp
      on sp.assignment_id = la.id and sp.student_id = e.student_id
     and sp.studied_at between e.started_at and coalesce(e.ended_at, now())
    left join lateral (
      select count(*) as attempts,
             round(max(sb.score::numeric / nullif(sb.total, 0) * 100), 0) as best_percent,
             max(sb.submitted_at) as last_submitted
        from public.assessments q
        join public.submissions sb on sb.assessment_id = q.id
       where q.lesson_id = la.lesson_id
         and q.kind = 'challenge'
         and sb.student_id = e.student_id
         and sb.submitted_at between e.started_at and coalesce(e.ended_at, now())
    ) work on true
   where e.school_id = p_school_id
     and e.student_id = p_student_id
     and (v_role in ('owner', 'admin') or c.teacher_id = (select auth.uid()))
   order by c.name, la.assigned_at desc;
end;
$$;
alter function public.school_student_record(uuid, uuid) owner to postgres;
revoke all on function public.school_student_record(uuid, uuid) from public, anon, service_role;
grant execute on function public.school_student_record(uuid, uuid) to authenticated;

-- Assignment list for school staff. Owner/Admin see titles and dates, never the
-- content of a teacher's own lesson, so this does not widen the lessons policy.
create or replace function public.school_assignments(p_school_id uuid)
returns table (
  assignment_id uuid,
  lesson_title text,
  class_name text,
  instructions text,
  available_from timestamptz,
  due_at timestamptz,
  archived_at timestamptz,
  can_archive boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_role text := public.current_school_role(p_school_id);
begin
  if v_role is null or v_role not in ('owner', 'admin', 'teacher') then
    raise exception 'active school staff membership required';
  end if;

  return query
  select la.id, l.title, c.name, la.instructions, la.available_from, la.due_at, la.archived_at,
         c.teacher_id = (select auth.uid())
    from public.lesson_assignments la
    join public.classrooms c on c.id = la.classroom_id
    join public.lessons l on l.id = la.lesson_id
   where c.school_id = p_school_id
     and c.archived_at is null
     and (v_role in ('owner', 'admin') or c.teacher_id = (select auth.uid()))
   order by la.assigned_at desc;
end;
$$;
alter function public.school_assignments(uuid) owner to postgres;
revoke all on function public.school_assignments(uuid) from public, anon, service_role;
grant execute on function public.school_assignments(uuid) to authenticated;

-- 045 added archiving and a start date, but students could still read both
-- archived assignments and ones that had not opened yet.
alter policy "Teachers and members can read assignments"
  on public.lesson_assignments
  using (
    public.teaches_classroom(classroom_id)
    or (
      archived_at is null
      and (available_from is null or available_from <= now())
      and public.is_classroom_member(classroom_id)
    )
  );

commit;
