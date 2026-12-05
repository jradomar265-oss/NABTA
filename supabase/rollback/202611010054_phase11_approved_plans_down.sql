-- Rollback for migration 054. Deletes recorded plans, shared-class teachers and the
-- 054 audit events. Classes, memberships and enrollments are untouched.
begin;

drop trigger school_memberships_enforce_plan on public.school_memberships;
drop trigger classrooms_enforce_plan on public.classrooms;
drop trigger school_enrollments_enforce_plan on public.school_enrollments;
drop trigger interventions_enforce_plan on public.interventions;
drop trigger learning_analyses_enforce_plan on public.learning_analyses;
drop trigger learning_recommendations_enforce_plan on public.learning_recommendations;
drop trigger classrooms_log_change on public.classrooms;
drop trigger school_plans_log_change on public.school_plans;
drop trigger schools_log_change on public.schools;
drop trigger school_invitations_log on public.school_invitations;

drop policy class_teachers_read_classrooms on public.classrooms;
drop policy class_teachers_read_study_progress on public.lesson_study_progress;
drop policy class_teachers_read_submissions on public.submissions;
drop policy class_teachers_read_answers on public.student_answers;
alter policy "Teachers can remove assignments from their classes"
  on public.lesson_assignments using (public.teaches_classroom(classroom_id));
alter policy assignment_teachers_update
  on public.lesson_assignments
  using (public.teaches_classroom(classroom_id))
  with check (public.teaches_classroom(classroom_id));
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

create or replace function public.teaches_classroom(classroom uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.classrooms c
     where c.id = classroom
       and c.teacher_id = (select auth.uid())
       and (
         c.school_id is null
         or public.has_active_school_role(c.school_id, array['owner', 'admin', 'teacher'])
       )
  );
$$;

create or replace function public.protect_school_classroom_scope()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.school_id is not null and new.school_id is distinct from old.school_id then
    raise exception 'school-scoped classrooms cannot change school';
  end if;
  return new;
end;
$$;

create or replace function public.validate_school_assignment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  classroom_school uuid;
  lesson_school uuid;
begin
  select school_id into classroom_school from public.classrooms where id = new.classroom_id;
  select school_id into lesson_school from public.lessons where id = new.lesson_id;

  if classroom_school is null and lesson_school is null then
    return new;
  end if;

  if classroom_school is null or lesson_school is not null and classroom_school is distinct from lesson_school then
    raise exception 'assignment school scope does not match the classroom';
  end if;

  return new;
end;
$$;

create or replace function public.list_school_teachers(p_school_id uuid)
returns table (
  membership_id uuid,
  user_id uuid,
  display_name text,
  school_role text,
  status text,
  classroom_count bigint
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

  return query
    select m.id, p.id, p.display_name, m.school_role, m.status,
      (select count(*) from public.classrooms c where c.school_id = p_school_id and c.teacher_id = p.id)
    from public.school_memberships m
    join public.profiles p on p.id = m.user_id
    where m.school_id = p_school_id
      and m.status in ('active', 'suspended')
      and m.school_role in ('owner', 'admin', 'teacher')
    order by p.display_name;
end;
$$;

create or replace function public.school_audit_log(p_school_id uuid, p_limit integer default 100)
returns table (
  happened_at timestamptz,
  actor_name text,
  subject_name text,
  event text,
  detail text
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

  return query
  select x.at, a.display_name, s.display_name, x.event, x.detail
    from (
      select e.created_at as at, e.actor_user_id as actor, e.subject_user_id as subject,
             'membership ' || replace(e.event_type, '_', ' ') as event,
             case when e.event_type = 'role_changed'
                  then e.previous_role || ' to ' || e.new_role
                  else e.new_role end as detail
        from public.school_membership_events e
       where e.school_id = p_school_id
      union all
      select e.created_at, e.actor_user_id, e.student_id,
             'enrollment ' || e.event_type, c.name
        from public.school_enrollment_events e
        join public.classrooms c on c.id = e.classroom_id
       where e.school_id = p_school_id
    ) x
    join public.profiles a on a.id = x.actor
    join public.profiles s on s.id = x.subject
   order by x.at desc
   limit least(greatest(coalesce(p_limit, 100), 1), 500);
end;
$$;

drop function public.school_class_analytics(uuid);
alter function public.school_class_analytics_data(uuid) rename to school_class_analytics;
grant execute on function public.school_class_analytics(uuid) to authenticated;

drop function public.school_intelligence(uuid, integer);
drop function public.school_overview(uuid);
drop function public.rename_school(uuid, text);
drop function public.add_class_teacher(uuid, uuid);
drop function public.remove_class_teacher(uuid, uuid);
drop table public.school_class_teachers;
drop function public.leads_classroom(uuid);
drop function public.classroom_is_open(uuid);
drop function public.enforce_membership_plan();
drop function public.enforce_class_plan();
drop function public.enforce_enrollment_plan();
drop function public.enforce_class_feature();
drop function public.assert_school_teacher_slot(uuid, uuid, integer);
drop function public.school_teacher_ids(uuid);
drop function public.classroom_has_feature(uuid, text);
drop function public.school_has_feature(uuid, text);
drop function public.require_school_plan(uuid);
drop function public.log_class_change();
drop function public.log_class_teacher_change();
drop function public.log_plan_change();
drop function public.log_school_change();
drop function public.log_invitations();
drop function public.log_school_event(uuid, text, text, uuid);
drop table public.school_admin_events;
drop function public.set_school_plan(uuid, text, text, timestamptz);

delete from public.school_plans;
alter table public.school_plans
  drop constraint school_plans_plan_fkey,
  drop column billing_period,
  add column student_seats integer not null check (student_seats between 0 and 100000),
  add column staff_seats integer not null check (staff_seats between 1 and 10000),
  add constraint school_plans_plan_check check (plan in ('pilot', 'standard', 'premium'));
drop table public.school_plan_catalog;

create or replace function public.set_school_plan(
  p_school_id uuid,
  p_plan text,
  p_student_seats integer,
  p_staff_seats integer,
  p_valid_until timestamptz default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_school_operator() then
    raise exception 'active provisioning operator required';
  end if;

  -- Same lock order as membership creation, so a seat check never races a change.
  perform 1 from public.schools s where s.id = p_school_id for update;
  if not found then
    raise exception 'school not found';
  end if;

  insert into public.school_plans as sp
    (school_id, plan, student_seats, staff_seats, valid_until, updated_by)
  values
    (p_school_id, p_plan, p_student_seats, p_staff_seats, p_valid_until, (select auth.uid()))
  on conflict (school_id) do update
    set plan = excluded.plan,
        student_seats = excluded.student_seats,
        staff_seats = excluded.staff_seats,
        valid_until = excluded.valid_until,
        updated_by = excluded.updated_by,
        updated_at = now();
end;
$$;
alter function public.set_school_plan(uuid, text, integer, integer, timestamptz) owner to postgres;
revoke all on function public.set_school_plan(uuid, text, integer, integer, timestamptz)
  from public, anon, service_role;
grant execute on function public.set_school_plan(uuid, text, integer, integer, timestamptz)
  to authenticated;

-- Suspended members keep their seat. Lowering a plan or letting it expire never
-- removes anyone; it only stops new members from being added.
create or replace function public.enforce_school_seats()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_plan public.school_plans%rowtype;
  v_used bigint;
begin
  select * into v_plan from public.school_plans where school_id = new.school_id;
  if not found then
    return new;
  end if;

  if v_plan.valid_until is not null and v_plan.valid_until <= now() then
    raise exception 'school plan has expired';
  end if;

  select count(*) into v_used
    from public.school_memberships m
   where m.school_id = new.school_id
     and m.status in ('active', 'suspended')
     and (m.school_role = 'student') = (new.school_role = 'student');

  if v_used >= (case when new.school_role = 'student' then v_plan.student_seats else v_plan.staff_seats end) then
    raise exception 'school seat limit reached';
  end if;

  return new;
end;
$$;
alter function public.enforce_school_seats() owner to postgres;
revoke all on function public.enforce_school_seats()
  from public, anon, authenticated, service_role;

create trigger school_memberships_enforce_seats
before insert on public.school_memberships
for each row execute function public.enforce_school_seats();

delete from supabase_migrations.schema_migrations
where version = '202611010054';

commit;
