-- Phase 11.5: school plans and seat entitlements. No payment is processed:
-- a provisioning operator records the plan agreed with the school.
-- A school without a plan row is not limited, so existing schools keep working.
begin;

create table public.school_plans (
  school_id uuid primary key references public.schools(id) on delete restrict,
  plan text not null check (plan in ('pilot', 'standard', 'premium')),
  student_seats integer not null check (student_seats between 0 and 100000),
  staff_seats integer not null check (staff_seats between 1 and 10000),
  valid_until timestamptz,
  updated_by uuid not null references public.profiles(id) on delete restrict,
  updated_at timestamptz not null default now()
);

alter table public.school_plans enable row level security;
revoke all on public.school_plans from public, anon, authenticated, service_role;
grant select on public.school_plans to authenticated;

create policy school_plans_select_manager
  on public.school_plans for select to authenticated
  using (public.has_active_school_role(school_id, array['owner', 'admin']));

create or replace function public.is_school_operator()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.school_provisioning_operators o
     where o.user_id = (select auth.uid()) and o.is_active
  );
$$;
alter function public.is_school_operator() owner to postgres;
revoke all on function public.is_school_operator() from public, anon, service_role;
grant execute on function public.is_school_operator() to authenticated;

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

commit;
