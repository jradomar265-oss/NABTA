-- Phase 11: the approved Core / Growth / Scale plans, enforced in the database.
-- Also closes gaps found in the 2026-12-04 audit: unlimited classes, enrollment into
-- archived classes, standalone classes moved into a school, and missing audit events.
--
-- Rules:
-- * A school without an active plan cannot add teachers, students, classes or enrollments.
-- * Lowering a plan or letting it expire removes nobody. It only stops new additions.
-- * Prices live in the app (src/lib/plans.ts). No payment is processed here.
begin;

do $$
begin
  if exists (select 1 from public.school_plans) then
    raise exception 'move existing school plans to core, growth or scale before applying 054';
  end if;
end $$;

-- ---------------------------------------------------------------- plan catalogue

create table public.school_plan_catalog (
  plan text primary key,
  max_teachers integer not null check (max_teachers > 0),
  max_classes integer not null check (max_classes > 0),
  max_students_per_class integer not null check (max_students_per_class > 0),
  max_teachers_per_class integer not null check (max_teachers_per_class > 0),
  features text[] not null
);

insert into public.school_plan_catalog values
  ('core', 10, 5, 20, 8, '{}'),
  ('growth', 30, 15, 25, 8,
    '{advanced_ai,recommendations,interventions,cross_class_reports}'),
  ('scale', 60, 30, 30, 10,
    '{advanced_ai,recommendations,interventions,cross_class_reports,school_intelligence}');

alter table public.school_plan_catalog enable row level security;
revoke all on public.school_plan_catalog from public, anon, authenticated, service_role;
grant select on public.school_plan_catalog to authenticated;
create policy school_plan_catalog_read
  on public.school_plan_catalog for select to authenticated using (true);

drop trigger school_memberships_enforce_seats on public.school_memberships;
drop function public.enforce_school_seats();
drop function public.set_school_plan(uuid, text, integer, integer, timestamptz);

alter table public.school_plans
  drop constraint school_plans_plan_check,
  drop column student_seats,
  drop column staff_seats,
  add column billing_period text not null check (billing_period in ('monthly', 'annual')),
  add constraint school_plans_plan_fkey foreign key (plan) references public.school_plan_catalog(plan);

create or replace function public.set_school_plan(
  p_school_id uuid,
  p_plan text,
  p_billing_period text,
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

  perform 1 from public.schools s where s.id = p_school_id for update;
  if not found then
    raise exception 'school not found';
  end if;

  insert into public.school_plans as sp
    (school_id, plan, billing_period, valid_until, updated_by)
  values
    (p_school_id, p_plan, p_billing_period, p_valid_until, (select auth.uid()))
  on conflict (school_id) do update
    set plan = excluded.plan,
        billing_period = excluded.billing_period,
        valid_until = excluded.valid_until,
        updated_by = excluded.updated_by,
        updated_at = now();
end;
$$;
alter function public.set_school_plan(uuid, text, text, timestamptz) owner to postgres;
revoke all on function public.set_school_plan(uuid, text, text, timestamptz)
  from public, anon, service_role;
grant execute on function public.set_school_plan(uuid, text, text, timestamptz) to authenticated;

-- Locks the school row so two additions can never pass the same check together.
create or replace function public.require_school_plan(p_school_id uuid)
returns public.school_plan_catalog
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_plan public.school_plan_catalog%rowtype;
begin
  perform 1 from public.schools s where s.id = p_school_id for update;

  select c.* into v_plan
    from public.school_plans p
    join public.school_plan_catalog c on c.plan = p.plan
   where p.school_id = p_school_id
     and (p.valid_until is null or p.valid_until > now());
  if not found then
    raise exception 'school has no active plan';
  end if;
  return v_plan;
end;
$$;
alter function public.require_school_plan(uuid) owner to postgres;
revoke all on function public.require_school_plan(uuid) from public, anon, authenticated, service_role;

-- Standalone classrooms (no school) keep every feature. An expired plan has none.
create or replace function public.school_has_feature(p_school_id uuid, p_feature text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_school_id is null or exists (
    select 1
      from public.school_plans p
      join public.school_plan_catalog c on c.plan = p.plan
     where p.school_id = p_school_id
       and (p.valid_until is null or p.valid_until > now())
       and p_feature = any (c.features)
  );
$$;
alter function public.school_has_feature(uuid, text) owner to postgres;
revoke all on function public.school_has_feature(uuid, text) from public, anon, authenticated, service_role;

create or replace function public.classroom_has_feature(p_classroom_id uuid, p_feature text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.school_has_feature(c.school_id, p_feature)
    from public.classrooms c where c.id = p_classroom_id;
$$;
alter function public.classroom_has_feature(uuid, text) owner to postgres;
revoke all on function public.classroom_has_feature(uuid, text) from public, anon, service_role;
grant execute on function public.classroom_has_feature(uuid, text) to authenticated;

-- ------------------------------------------------------- several teachers per class

-- The class keeps one lead teacher (classrooms.teacher_id). The others teach their
-- own lessons in it. Only the lead runs competitions, the shop and interventions.
create table public.school_class_teachers (
  classroom_id uuid not null references public.classrooms(id) on delete restrict,
  user_id uuid not null references public.profiles(id) on delete restrict,
  added_by uuid not null references public.profiles(id) on delete restrict,
  added_at timestamptz not null default now(),
  primary key (classroom_id, user_id)
);
create index school_class_teachers_user_idx on public.school_class_teachers(user_id);
alter table public.school_class_teachers enable row level security;
revoke all on public.school_class_teachers from public, anon, authenticated, service_role;
grant select on public.school_class_teachers to authenticated;

create or replace function public.leads_classroom(classroom uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.classrooms c
     where c.id = classroom
       and c.teacher_id = (select auth.uid())
       and (c.school_id is null
            or public.has_active_school_role(c.school_id, array['owner', 'admin', 'teacher']))
  );
$$;
alter function public.leads_classroom(uuid) owner to postgres;
revoke all on function public.leads_classroom(uuid) from public, anon, service_role;
grant execute on function public.leads_classroom(uuid) to authenticated;

create or replace function public.teaches_classroom(classroom uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.leads_classroom(classroom) or exists (
    select 1
      from public.school_class_teachers t
      join public.classrooms c on c.id = t.classroom_id
     where t.classroom_id = classroom
       and t.user_id = (select auth.uid())
       and public.has_active_school_role(c.school_id, array['owner', 'admin', 'teacher'])
  );
$$;

create policy school_class_teachers_select
  on public.school_class_teachers for select to authenticated
  using (
    user_id = (select auth.uid())
    or public.leads_classroom(classroom_id)
    or exists (
      select 1 from public.classrooms c
       where c.id = classroom_id
         and public.has_active_school_role(c.school_id, array['owner', 'admin'])
    )
  );

create policy class_teachers_read_classrooms
  on public.classrooms for select to authenticated
  using (school_id is not null and public.teaches_classroom(id));

-- A teacher must not change or remove a colleague's assignment in a shared class.
alter policy "Teachers can remove assignments from their classes"
  on public.lesson_assignments
  using (
    public.leads_classroom(classroom_id)
    or (public.teaches_classroom(classroom_id) and exists (
      select 1 from public.lessons l where l.id = lesson_id and l.teacher_id = (select auth.uid())))
  );
alter policy assignment_teachers_update
  on public.lesson_assignments
  using (
    public.leads_classroom(classroom_id)
    or (public.teaches_classroom(classroom_id) and exists (
      select 1 from public.lessons l where l.id = lesson_id and l.teacher_id = (select auth.uid())))
  )
  with check (public.teaches_classroom(classroom_id));

-- Results of their own lessons, for students of the shared class only.
create policy class_teachers_read_study_progress
  on public.lesson_study_progress for select to authenticated
  using (exists (
    select 1 from public.lesson_assignments la
      join public.lessons l on l.id = la.lesson_id
     where la.id = assignment_id
       and l.teacher_id = (select auth.uid())
       and public.teaches_classroom(la.classroom_id)
  ));
create policy class_teachers_read_submissions
  on public.submissions for select to authenticated
  using (exists (
    select 1 from public.assessments a
      join public.lesson_assignments la on la.lesson_id = a.lesson_id
      join public.classroom_memberships m
        on m.classroom_id = la.classroom_id and m.student_id = submissions.student_id
     where a.id = assessment_id
       and a.teacher_id = (select auth.uid())
       and public.teaches_classroom(la.classroom_id)
  ));
create policy class_teachers_read_answers
  on public.student_answers for select to authenticated
  using (exists (
    select 1 from public.submissions s
      join public.assessments a on a.id = s.assessment_id
      join public.lesson_assignments la on la.lesson_id = a.lesson_id
      join public.classroom_memberships m
        on m.classroom_id = la.classroom_id and m.student_id = s.student_id
     where s.id = submission_id
       and a.teacher_id = (select auth.uid())
       and public.teaches_classroom(la.classroom_id)
  ));

create or replace function public.add_class_teacher(p_classroom_id uuid, p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_class public.classrooms%rowtype;
  v_plan public.school_plan_catalog%rowtype;
begin
  select * into v_class from public.classrooms where id = p_classroom_id;
  if v_class.school_id is null
     or not public.has_active_school_role(v_class.school_id, array['owner', 'admin']) then
    raise exception 'active school Owner or Admin required';
  end if;
  v_plan := public.require_school_plan(v_class.school_id);
  if v_class.archived_at is not null then
    raise exception 'class is archived';
  end if;
  if not exists (
    select 1 from public.school_memberships m
     where m.school_id = v_class.school_id and m.user_id = p_user_id
       and m.status = 'active' and m.school_role in ('owner', 'admin', 'teacher')
  ) then
    raise exception 'teacher must be an active member of the school';
  end if;
  if p_user_id = v_class.teacher_id or exists (
    select 1 from public.school_class_teachers t
     where t.classroom_id = p_classroom_id and t.user_id = p_user_id
  ) then
    return;
  end if;
  if (select count(*) from (
        select v_class.teacher_id
        union
        select t.user_id from public.school_class_teachers t where t.classroom_id = p_classroom_id
      ) x) >= v_plan.max_teachers_per_class then
    raise exception 'school plan limit: teachers in class';
  end if;
  perform public.assert_school_teacher_slot(v_class.school_id, p_user_id, v_plan.max_teachers);

  insert into public.school_class_teachers (classroom_id, user_id, added_by)
  values (p_classroom_id, p_user_id, (select auth.uid()));
end;
$$;

create or replace function public.remove_class_teacher(p_classroom_id uuid, p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.classrooms c
     where c.id = p_classroom_id
       and public.has_active_school_role(c.school_id, array['owner', 'admin'])
  ) then
    raise exception 'active school Owner or Admin required';
  end if;
  delete from public.school_class_teachers
   where classroom_id = p_classroom_id and user_id = p_user_id;
end;
$$;

-- --------------------------------------------------------------- plan limits

-- Counts everyone who teaches: the teacher role, plus an Owner or Admin who leads or
-- shares an open class. Otherwise the Admin role would be a way around the limit.
create or replace function public.school_teacher_ids(p_school_id uuid)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.user_id
    from public.school_memberships m
   where m.school_id = p_school_id
     and m.status in ('active', 'suspended')
     and (
       m.school_role = 'teacher'
       or (m.school_role in ('owner', 'admin') and exists (
         select 1 from public.classrooms c
          where c.school_id = p_school_id
            and c.archived_at is null
            and (c.teacher_id = m.user_id or exists (
              select 1 from public.school_class_teachers t
               where t.classroom_id = c.id and t.user_id = m.user_id))
       ))
     );
$$;

create or replace function public.assert_school_teacher_slot(p_school_id uuid, p_user_id uuid, p_max integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.school_teacher_ids(p_school_id) x where x = p_user_id) then
    return;
  end if;
  if (select count(*) from public.school_teacher_ids(p_school_id)) >= p_max then
    raise exception 'school plan limit: teachers';
  end if;
end;
$$;

create or replace function public.enforce_membership_plan()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_plan public.school_plan_catalog%rowtype;
begin
  if new.school_role in ('owner', 'admin') or new.status = 'ended' then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.school_role = old.school_role then
    return new;
  end if;
  v_plan := public.require_school_plan(new.school_id);
  if new.school_role = 'teacher' then
    perform public.assert_school_teacher_slot(new.school_id, new.user_id, v_plan.max_teachers);
  end if;
  return new;
end;
$$;
create trigger school_memberships_enforce_plan
before insert or update of school_role on public.school_memberships
for each row execute function public.enforce_membership_plan();

create or replace function public.enforce_class_plan()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_plan public.school_plan_catalog%rowtype;
  v_opening boolean;
begin
  if new.school_id is null or new.archived_at is not null then
    return new;
  end if;
  v_opening := tg_op = 'INSERT' or old.archived_at is not null or old.school_id is null;
  if not v_opening and new.teacher_id = old.teacher_id then
    return new;
  end if;

  v_plan := public.require_school_plan(new.school_id);
  if v_opening and (
    select count(*) from public.classrooms c
     where c.school_id = new.school_id and c.archived_at is null and c.id <> new.id
  ) >= v_plan.max_classes then
    raise exception 'school plan limit: classes';
  end if;
  perform public.assert_school_teacher_slot(new.school_id, new.teacher_id, v_plan.max_teachers);
  return new;
end;
$$;
create trigger classrooms_enforce_plan
before insert or update of school_id, archived_at, teacher_id on public.classrooms
for each row execute function public.enforce_class_plan();

create or replace function public.enforce_enrollment_plan()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_plan public.school_plan_catalog%rowtype;
begin
  if new.status <> 'active' then
    return new;
  end if;
  -- Already enrolled: the unique index decides, not the limit.
  if exists (
    select 1 from public.school_enrollments e
     where e.classroom_id = new.classroom_id and e.student_id = new.student_id and e.status = 'active'
  ) then
    return new;
  end if;

  v_plan := public.require_school_plan(new.school_id);
  if exists (select 1 from public.classrooms c where c.id = new.classroom_id and c.archived_at is not null) then
    raise exception 'class is archived';
  end if;
  if (select count(*) from public.school_enrollments e
       where e.classroom_id = new.classroom_id and e.status = 'active') >= v_plan.max_students_per_class then
    raise exception 'school plan limit: students in class';
  end if;
  return new;
end;
$$;
create trigger school_enrollments_enforce_plan
before insert or update of status on public.school_enrollments
for each row execute function public.enforce_enrollment_plan();

-- Feature limits sit on the tables, so every path that writes them is covered.
create or replace function public.enforce_class_feature()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if public.classroom_has_feature(new.classroom_id, tg_argv[0]) then
    return new;
  end if;
  -- Suggestions are computed in the background for a student: skip, do not fail.
  if tg_argv[0] = 'recommendations' then
    return null;
  end if;
  raise exception 'school plan does not include this feature';
end;
$$;
create trigger interventions_enforce_plan
before insert on public.interventions
for each row execute function public.enforce_class_feature('interventions');
create trigger learning_analyses_enforce_plan
before insert on public.learning_analyses
for each row execute function public.enforce_class_feature('advanced_ai');
create trigger learning_recommendations_enforce_plan
before insert on public.learning_recommendations
for each row execute function public.enforce_class_feature('recommendations');

-- --------------------------------------------------------------- integrity fixes

-- Moving a standalone class into a school would bring in students with no
-- enrollment record and no consent. Create a school class instead.
create or replace function public.protect_school_classroom_scope()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.school_id is distinct from old.school_id then
    raise exception 'a class cannot change school';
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
  classroom_archived timestamptz;
  lesson_school uuid;
begin
  select school_id, archived_at into classroom_school, classroom_archived
    from public.classrooms where id = new.classroom_id;
  select school_id into lesson_school from public.lessons where id = new.lesson_id;

  if classroom_archived is not null then
    raise exception 'class is archived';
  end if;
  if classroom_school is null and lesson_school is null then
    return new;
  end if;
  if classroom_school is null or lesson_school is not null and classroom_school is distinct from lesson_school then
    raise exception 'assignment school scope does not match the classroom';
  end if;
  return new;
end;
$$;

create or replace function public.classroom_is_open(p_classroom_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.classrooms c where c.id = p_classroom_id and c.archived_at is null);
$$;
alter function public.classroom_is_open(uuid) owner to postgres;
revoke all on function public.classroom_is_open(uuid) from public, anon, service_role;
grant execute on function public.classroom_is_open(uuid) to authenticated;

-- Archiving a class closes its lessons for students. Their results stay.
alter policy "Teachers and members can read assignments"
  on public.lesson_assignments
  using (
    public.teaches_classroom(classroom_id)
    or (
      archived_at is null
      and (available_from is null or available_from <= now())
      and public.is_classroom_member(classroom_id)
      and public.classroom_is_open(classroom_id)
    )
  );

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
      (select count(*) from public.classrooms c
        where c.school_id = p_school_id and c.archived_at is null
          and (c.teacher_id = p.id or exists (
            select 1 from public.school_class_teachers t where t.classroom_id = c.id and t.user_id = p.id)))
    from public.school_memberships m
    join public.profiles p on p.id = m.user_id
    where m.school_id = p_school_id
      and m.status in ('active', 'suspended')
      and m.school_role in ('owner', 'admin', 'teacher')
    order by p.display_name;
end;
$$;

-- --------------------------------------------------------------- school settings

create or replace function public.rename_school(p_school_id uuid, p_name text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.has_active_school_role(p_school_id, array['owner']) then
    raise exception 'active school Owner required';
  end if;
  update public.schools set name = trim(p_name), updated_at = now() where id = p_school_id;
end;
$$;

-- --------------------------------------------------------------- audit events

create table public.school_admin_events (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete restrict,
  actor_user_id uuid references public.profiles(id) on delete restrict,
  subject_user_id uuid references public.profiles(id) on delete restrict,
  event text not null,
  detail text,
  created_at timestamptz not null default now()
);
create index school_admin_events_school_idx on public.school_admin_events(school_id, created_at desc);
alter table public.school_admin_events enable row level security;
revoke all on public.school_admin_events from public, anon, authenticated, service_role;

create or replace function public.log_school_event(
  p_school_id uuid, p_event text, p_detail text, p_subject uuid default null
)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.school_admin_events (school_id, actor_user_id, subject_user_id, event, detail)
  values (p_school_id, (select auth.uid()), p_subject, p_event, p_detail);
$$;

create or replace function public.log_class_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.school_id is null then
    return null;
  end if;
  if tg_op = 'INSERT' then
    perform public.log_school_event(new.school_id, 'class created', new.name, new.teacher_id);
  else
    if new.archived_at is not null and old.archived_at is null then
      perform public.log_school_event(new.school_id, 'class archived', new.name);
    elsif new.archived_at is null and old.archived_at is not null then
      perform public.log_school_event(new.school_id, 'class reopened', new.name);
    end if;
    if new.teacher_id is distinct from old.teacher_id then
      perform public.log_school_event(new.school_id, 'class teacher changed', new.name, new.teacher_id);
    end if;
  end if;
  return null;
end;
$$;
create trigger classrooms_log_change
after insert or update on public.classrooms
for each row execute function public.log_class_change();

create or replace function public.log_class_teacher_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.school_class_teachers%rowtype;
begin
  if tg_op = 'DELETE' then v_row := old; else v_row := new; end if;
  perform public.log_school_event(
    c.school_id,
    case when tg_op = 'DELETE' then 'teacher removed from class' else 'teacher added to class' end,
    c.name, v_row.user_id)
    from public.classrooms c where c.id = v_row.classroom_id;
  return null;
end;
$$;
create trigger school_class_teachers_log_change
after insert or delete on public.school_class_teachers
for each row execute function public.log_class_teacher_change();

create or replace function public.log_plan_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.log_school_event(new.school_id, 'plan saved', new.plan || ', ' || new.billing_period);
  return null;
end;
$$;
create trigger school_plans_log_change
after insert or update on public.school_plans
for each row execute function public.log_plan_change();

create or replace function public.log_school_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.name is distinct from old.name then
    perform public.log_school_event(new.id, 'school renamed', new.name);
  end if;
  if new.status is distinct from old.status then
    perform public.log_school_event(new.id, 'school status changed', new.status);
  end if;
  return null;
end;
$$;
create trigger schools_log_change
after update on public.schools
for each row execute function public.log_school_change();

-- One event per import. Addresses are not copied into the log.
create or replace function public.log_invitations()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.log_school_event(x.school_id, 'invitations sent', x.n || ' ' || x.school_role || case when x.n = 1 then '' else 's' end)
    from (select school_id, school_role, count(*) as n from added group by 1, 2) x;
  return null;
end;
$$;
create trigger school_invitations_log
after insert on public.school_invitations
referencing new table as added
for each statement execute function public.log_invitations();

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
  select x.at, coalesce(a.display_name, 'NABTA'), s.display_name, x.event, x.detail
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
      union all
      select e.created_at, e.actor_user_id, e.subject_user_id, e.event, e.detail
        from public.school_admin_events e
       where e.school_id = p_school_id
    ) x
    left join public.profiles a on a.id = x.actor
    left join public.profiles s on s.id = x.subject
   order by x.at desc
   limit least(greatest(coalesce(p_limit, 100), 1), 500);
end;
$$;

-- --------------------------------------------------------------- dashboard data

create or replace function public.school_overview(p_school_id uuid)
returns table (
  students bigint,
  teachers bigint,
  classes bigint,
  active_students bigint,
  assigned_lessons bigint,
  study_rate numeric,
  average_score numeric,
  pending_invitations bigint,
  classes_without_teacher text[],
  plan text,
  billing_period text,
  valid_until timestamptz,
  plan_active boolean,
  max_teachers integer,
  max_classes integer,
  max_students_per_class integer,
  max_teachers_per_class integer,
  features text[]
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
  with open_classes as (
    select c.id, c.name, c.teacher_id from public.classrooms c
     where c.school_id = p_school_id and c.archived_at is null
  ),
  enrolled as (
    select e.classroom_id, e.student_id, e.started_at
      from public.school_enrollments e join open_classes c on c.id = e.classroom_id
     where e.status = 'active'
  ),
  -- One row for each lesson each enrolled student was given.
  given as (
    select la.id, la.classroom_id, la.lesson_id, e.student_id, e.started_at
      from enrolled e
      join public.lesson_assignments la on la.classroom_id = e.classroom_id and la.archived_at is null
  ),
  studied as (
    select g.student_id, sp.studied_at as at
      from given g
      join public.lesson_study_progress sp on sp.assignment_id = g.id and sp.student_id = g.student_id
     where sp.studied_at >= g.started_at
  ),
  attempts as (
    select g.classroom_id, sb.student_id, sb.assessment_id, sb.submitted_at as at,
           sb.score::numeric / nullif(sb.total, 0) * 100 as percent
      from given g
      join public.assessments q on q.lesson_id = g.lesson_id and q.kind = 'challenge'
      join public.submissions sb on sb.assessment_id = q.id and sb.student_id = g.student_id
     where sb.submitted_at >= g.started_at
  )
  select
    (select count(*) from public.school_memberships m
      where m.school_id = p_school_id and m.school_role = 'student' and m.status = 'active'),
    (select count(*) from public.school_teacher_ids(p_school_id)),
    (select count(*) from open_classes),
    (select count(distinct w.student_id)
       from (select d.student_id, d.at from studied d union all select t.student_id, t.at from attempts t) w
      where w.at >= now() - interval '7 days'),
    (select count(*) from public.lesson_assignments la join open_classes c on c.id = la.classroom_id
      where la.archived_at is null),
    (select round((select count(*) from studied)::numeric * 100 / nullif(count(*), 0), 0) from given),
    (select round(avg(b.percent), 0)
       from (select max(t.percent) as percent from attempts t group by t.classroom_id, t.student_id, t.assessment_id) b),
    (select count(*) from public.school_invitations i
      where i.school_id = p_school_id and i.status = 'pending' and i.expires_at > now()),
    (select coalesce(array_agg(c.name order by c.name), '{}') from open_classes c
      where not exists (select 1 from public.school_memberships m
                         where m.school_id = p_school_id and m.user_id = c.teacher_id and m.status = 'active')),
    p.plan, p.billing_period, p.valid_until,
    p.plan is not null and (p.valid_until is null or p.valid_until > now()),
    k.max_teachers, k.max_classes, k.max_students_per_class, k.max_teachers_per_class,
    coalesce(k.features, '{}')
  from (select 1) one
  left join public.school_plans p on p.school_id = p_school_id
  left join public.school_plan_catalog k on k.plan = p.plan;
end;
$$;

-- Comparing classes is part of Growth and Scale. A teacher still reads their own.
alter function public.school_class_analytics(uuid) rename to school_class_analytics_data;
revoke all on function public.school_class_analytics_data(uuid) from public, anon, authenticated, service_role;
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
begin
  if public.has_active_school_role(p_school_id, array['owner', 'admin'])
     and not public.school_has_feature(p_school_id, 'cross_class_reports') then
    raise exception 'school plan does not include this feature';
  end if;
  return query select * from public.school_class_analytics_data(p_school_id);
end;
$$;

-- Scale: how the whole school moves week by week. Same scope as the class analytics:
-- open school classes, and only work done while the student was enrolled.
create or replace function public.school_intelligence(p_school_id uuid, p_weeks integer default 8)
returns table (
  week_start date,
  active_students bigint,
  lessons_studied bigint,
  challenges_submitted bigint,
  average_score numeric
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
  if not public.school_has_feature(p_school_id, 'school_intelligence') then
    raise exception 'school plan does not include this feature';
  end if;

  return query
  with weeks as (
    select (date_trunc('week', now()) - make_interval(weeks => g))::date as start
      from generate_series(0, least(greatest(coalesce(p_weeks, 8), 1), 26) - 1) g
  ),
  assigned as (
    select la.id, la.lesson_id, e.student_id, e.started_at
      from public.school_enrollments e
      join public.classrooms c on c.id = e.classroom_id and c.archived_at is null
      join public.lesson_assignments la on la.classroom_id = c.id and la.archived_at is null
     where e.school_id = p_school_id and e.status = 'active'
  ),
  work as (
    select sp.student_id, sp.studied_at as at, sp.assignment_id as item, 'study' as kind, null::numeric as percent
      from assigned a
      join public.lesson_study_progress sp on sp.assignment_id = a.id and sp.student_id = a.student_id
     where sp.studied_at >= a.started_at
    union
    select sb.student_id, sb.submitted_at, sb.id, 'challenge', sb.score::numeric / nullif(sb.total, 0) * 100
      from assigned a
      join public.assessments q on q.lesson_id = a.lesson_id and q.kind = 'challenge'
      join public.submissions sb on sb.assessment_id = q.id and sb.student_id = a.student_id
     where sb.submitted_at >= a.started_at
  )
  select w.start,
         count(distinct k.student_id),
         count(*) filter (where k.kind = 'study'),
         count(*) filter (where k.kind = 'challenge'),
         round(avg(k.percent), 0)
    from weeks w
    left join work k on k.at >= w.start and k.at < w.start + 7
   group by w.start
   order by w.start;
end;
$$;

-- --------------------------------------------------------------- grants

do $$
declare
  f text;
begin
  -- Trigger and helper functions: never callable by a client.
  foreach f in array array[
    'school_teacher_ids(uuid)', 'assert_school_teacher_slot(uuid, uuid, integer)',
    'enforce_membership_plan()', 'enforce_class_plan()', 'enforce_enrollment_plan()',
    'enforce_class_feature()', 'log_school_event(uuid, text, text, uuid)', 'log_class_change()',
    'log_class_teacher_change()', 'log_plan_change()', 'log_school_change()', 'log_invitations()'
  ] loop
    execute format('alter function public.%s owner to postgres', f);
    execute format('revoke all on function public.%s from public, anon, authenticated, service_role', f);
  end loop;
  -- Called by signed-in people. Each one checks the caller itself.
  foreach f in array array[
    'add_class_teacher(uuid, uuid)', 'remove_class_teacher(uuid, uuid)', 'rename_school(uuid, text)',
    'school_overview(uuid)', 'school_class_analytics(uuid)', 'school_intelligence(uuid, integer)'
  ] loop
    execute format('alter function public.%s owner to postgres', f);
    execute format('revoke all on function public.%s from public, anon, service_role', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

commit;
