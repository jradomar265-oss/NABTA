-- A school that ends up above its plan's limits, whatever the cause.
--
-- The in-app plan change only moves up (canChangeTo), and checkout checks that the school
-- fits. A downgrade made on Paddle's side (dashboard or API) or by an operator with
-- set_school_plan skipped those checks: the school kept more teachers and classes than it
-- pays for, with no limit in time. This closes that gap in the database, so every path is
-- covered, including ones added later.
--
-- Rules:
-- * Nothing is deleted, archived or ended automatically. The school decides what to remove.
-- * From the moment the school is over its plan, school_plans.over_limit_since records it,
--   and the existing limits keep blocking new teachers, classes and enrollments.
-- * After a grace period (billing_overage_grace_days, 14 days), teachers cannot start new
--   work in the school's classes (assign a lesson, run an analysis, prepare an
--   intervention, start an agent run) until the school is within its plan again.
--   Students keep everything they already have.
-- * Back within the plan, by removing usage or by a bigger plan, the restriction lifts at once.
begin;

alter table public.school_plans add column over_limit_since timestamptz;

create or replace function public.billing_overage_grace_days()
returns integer language sql immutable as $$ select 14 $$;

-- The school's usage measured against one plan's limits. Internal: no grant.
create or replace function public.school_usage_against(p_school_id uuid, p_plan text)
returns table (
  plan text,
  max_teachers integer,
  teachers integer,
  max_classes integer,
  classes integer,
  max_students_per_class integer,
  classes_over_students integer,
  max_teachers_per_class integer,
  classes_over_teachers integer,
  over boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  with c as (
    select * from public.school_plan_catalog where school_plan_catalog.plan = p_plan
  ),
  open_classes as (
    select k.id, k.teacher_id from public.classrooms k
     where k.school_id = p_school_id and k.archived_at is null
  ),
  u as (
    select
      (select count(*) from public.school_teacher_ids(p_school_id))::integer as teachers,
      (select count(*) from open_classes)::integer as classes,
      (select count(*) from open_classes o
        where (select count(*) from public.school_enrollments e
                where e.classroom_id = o.id and e.status = 'active')
              > (select c.max_students_per_class from c))::integer as classes_over_students,
      (select count(*) from open_classes o
        where (select count(*) from (
                 select o.teacher_id
                 union
                 select t.user_id from public.school_class_teachers t where t.classroom_id = o.id
               ) x)
              > (select c.max_teachers_per_class from c))::integer as classes_over_teachers
  )
  select c.plan, c.max_teachers, u.teachers, c.max_classes, u.classes,
         c.max_students_per_class, u.classes_over_students,
         c.max_teachers_per_class, u.classes_over_teachers,
         (u.teachers > c.max_teachers or u.classes > c.max_classes
           or u.classes_over_students > 0 or u.classes_over_teachers > 0)
    from c, u;
$$;

-- When the plan itself changes (Paddle webhook, operator, renewal), note whether the school fits.
create or replace function public.school_plans_note_overage()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_over boolean;
begin
  select u.over into v_over from public.school_usage_against(new.school_id, new.plan) u;
  if coalesce(v_over, false) then
    new.over_limit_since := case when tg_op = 'UPDATE' then coalesce(old.over_limit_since, now()) else now() end;
  else
    new.over_limit_since := null;
  end if;
  return new;
end;
$$;
create trigger school_plans_note_overage
before insert or update of plan on public.school_plans
for each row execute function public.school_plans_note_overage();

-- When usage changes, check again. Writes only when the state flips, and never touches `plan`,
-- so the trigger above does not run again.
create or replace function public.school_refresh_overage(p_school_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_plan text;
  v_since timestamptz;
  v_over boolean;
begin
  if p_school_id is null then
    return;
  end if;
  select p.plan, p.over_limit_since into v_plan, v_since from public.school_plans p where p.school_id = p_school_id;
  if v_plan is null then
    return;
  end if;
  select u.over into v_over from public.school_usage_against(p_school_id, v_plan) u;
  v_over := coalesce(v_over, false);
  if v_over and v_since is null then
    update public.school_plans set over_limit_since = now() where school_id = p_school_id;
  elsif not v_over and v_since is not null then
    update public.school_plans set over_limit_since = null where school_id = p_school_id;
  end if;
end;
$$;

create or replace function public.school_usage_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_new uuid;
  v_old uuid;
begin
  if tg_table_name = 'school_class_teachers' then
    if tg_op <> 'DELETE' then select k.school_id into v_new from public.classrooms k where k.id = new.classroom_id; end if;
    if tg_op <> 'INSERT' then select k.school_id into v_old from public.classrooms k where k.id = old.classroom_id; end if;
  else
    if tg_op <> 'DELETE' then v_new := new.school_id; end if;
    if tg_op <> 'INSERT' then v_old := old.school_id; end if;
  end if;
  perform public.school_refresh_overage(v_new);
  if v_old is distinct from v_new then
    perform public.school_refresh_overage(v_old);
  end if;
  return null;
end;
$$;

create trigger classrooms_usage_changed
after insert or delete or update of school_id, archived_at, teacher_id on public.classrooms
for each row execute function public.school_usage_changed();
create trigger school_memberships_usage_changed
after insert or delete or update of status, school_role on public.school_memberships
for each row execute function public.school_usage_changed();
create trigger school_class_teachers_usage_changed
after insert or delete on public.school_class_teachers
for each row execute function public.school_usage_changed();
create trigger school_enrollments_usage_changed
after insert or delete or update of status on public.school_enrollments
for each row execute function public.school_usage_changed();

-- When the restriction starts for a school, or null if it is within its plan.
create or replace function public.school_restricted_from(p_school_id uuid)
returns timestamptz
language sql
stable
security definer
set search_path = ''
as $$
  select p.over_limit_since + make_interval(days => public.billing_overage_grace_days())
    from public.school_plans p
   where p.school_id = p_school_id and p.over_limit_since is not null;
$$;

-- New teaching work in a school class stops once the grace period is over.
create or replace function public.enforce_school_within_plan()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_school uuid;
  v_from timestamptz;
begin
  if new.classroom_id is null then
    return new;
  end if;
  select k.school_id into v_school from public.classrooms k where k.id = new.classroom_id;
  if v_school is null then
    return new;
  end if;
  v_from := public.school_restricted_from(v_school);
  if v_from is not null and v_from <= now() then
    raise exception 'school is over its plan limits';
  end if;
  return new;
end;
$$;

create trigger lesson_assignments_within_plan
before insert on public.lesson_assignments
for each row execute function public.enforce_school_within_plan();
create trigger learning_analyses_within_plan
before insert on public.learning_analyses
for each row execute function public.enforce_school_within_plan();
create trigger interventions_within_plan
before insert on public.interventions
for each row execute function public.enforce_school_within_plan();
create trigger main_agent_runs_within_plan
before insert on public.main_agent_runs
for each row execute function public.enforce_school_within_plan();

-- For the school portal: the plan's limits, what the school uses, and since when it is over.
-- p_plan measures against another plan (checkout uses it); null means the current plan.
create or replace function public.school_plan_status(p_school_id uuid, p_plan text default null)
returns table (
  plan text,
  max_teachers integer,
  teachers integer,
  max_classes integer,
  classes integer,
  max_students_per_class integer,
  classes_over_students integer,
  max_teachers_per_class integer,
  classes_over_teachers integer,
  over boolean,
  over_limit_since timestamptz,
  restricted_from timestamptz,
  restricted boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_plan text;
begin
  if not public.has_active_school_role(p_school_id, array['owner', 'admin']) then
    raise exception 'active school Owner or Admin required';
  end if;
  select p.plan into v_plan from public.school_plans p where p.school_id = p_school_id;
  if p_plan is not null and not exists (select 1 from public.school_plan_catalog c where c.plan = p_plan) then
    raise exception 'unknown plan';
  end if;
  return query
    select u.*,
           case when p_plan is null or p_plan = v_plan then p.over_limit_since end,
           case when p_plan is null or p_plan = v_plan then public.school_restricted_from(p_school_id) end,
           (p_plan is null or p_plan = v_plan) and coalesce(public.school_restricted_from(p_school_id) <= now(), false)
      from public.school_usage_against(p_school_id, coalesce(p_plan, v_plan)) u
      left join public.school_plans p on p.school_id = p_school_id;
end;
$$;

-- For a teacher's home page: which of my schools are restricted now, and since when.
-- Staff only; students are not told about the school's billing.
create or replace function public.my_school_restrictions()
returns table (school_id uuid, school_name text, restricted_from timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select s.id, s.name, public.school_restricted_from(s.id)
    from public.school_memberships m
    join public.schools s on s.id = m.school_id
   where m.user_id = (select auth.uid())
     and m.status = 'active'
     and m.school_role in ('owner', 'admin', 'teacher')
     and public.school_restricted_from(s.id) <= now();
$$;

-- Schools already over their plan when this is applied start their grace period now.
update public.school_plans p
   set over_limit_since = now()
  from public.school_plan_catalog c
 where c.plan = p.plan
   and (select u.over from public.school_usage_against(p.school_id, p.plan) u);

do $$
declare f text;
begin
  foreach f in array array[
    'public.billing_overage_grace_days()',
    'public.school_usage_against(uuid, text)',
    'public.school_plans_note_overage()',
    'public.school_refresh_overage(uuid)',
    'public.school_usage_changed()',
    'public.school_restricted_from(uuid)',
    'public.enforce_school_within_plan()',
    'public.school_plan_status(uuid, text)',
    'public.my_school_restrictions()'
  ] loop
    execute format('alter function %s owner to postgres', f);
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
  end loop;
end;
$$;
grant execute on function public.school_plan_status(uuid, text) to authenticated;
grant execute on function public.billing_overage_grace_days() to authenticated;
grant execute on function public.my_school_restrictions() to authenticated;

commit;
