-- Phase 11.3: school student management and classroom enrollment history.
-- Existing classroom_memberships remains the active-access table. Historical
-- enrollment and audit live in the new school_enrollments/events tables.

begin;

create table public.school_enrollments (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete restrict,
  classroom_id uuid not null references public.classrooms(id) on delete restrict,
  student_id uuid not null references public.profiles(id) on delete restrict,
  status text not null default 'active' check (status in ('active', 'ended')),
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  ended_by uuid references public.profiles(id) on delete restrict,
  ended_reason text check (ended_reason is null or ended_reason in ('completed','transferred','removed','left','school_ended')),
  created_by uuid not null references public.profiles(id) on delete restrict,
  check (
    (status = 'active' and ended_at is null and ended_by is null and ended_reason is null)
    or (status = 'ended' and ended_at is not null and ended_reason is not null)
  ),
  unique (id, school_id, classroom_id, student_id)
);

create unique index school_enrollments_one_active
  on public.school_enrollments(school_id, classroom_id, student_id)
  where status = 'active';
create index school_enrollments_student_idx on public.school_enrollments(student_id, school_id);
create index school_enrollments_classroom_idx on public.school_enrollments(classroom_id, status);

create table public.school_enrollment_events (
  id uuid primary key default gen_random_uuid(),
  enrollment_id uuid not null,
  school_id uuid not null,
  classroom_id uuid not null,
  student_id uuid not null,
  actor_user_id uuid not null references public.profiles(id) on delete restrict,
  event_type text not null check (event_type in ('enrolled','ended','reactivated')),
  created_at timestamptz not null default now(),
  foreign key (enrollment_id, school_id, classroom_id, student_id)
    references public.school_enrollments(id, school_id, classroom_id, student_id)
    on delete restrict
);
create index school_enrollment_events_enrollment_idx on public.school_enrollment_events(enrollment_id, created_at);

alter table public.school_enrollments enable row level security;
alter table public.school_enrollment_events enable row level security;
revoke all on public.school_enrollments, public.school_enrollment_events
  from public, anon, authenticated, service_role;

create policy school_enrollments_select_scoped
  on public.school_enrollments for select to authenticated
  using (
    student_id = (select auth.uid())
    or public.has_active_school_role(school_id, array['owner', 'admin'])
    or exists (
      select 1 from public.classrooms c
       where c.id = classroom_id
         and c.teacher_id = (select auth.uid())
         and public.has_active_school_role(school_id, array['teacher'])
    )
  );

create policy school_enrollment_events_select_scoped
  on public.school_enrollment_events for select to authenticated
  using (
    student_id = (select auth.uid())
    or public.has_active_school_role(school_id, array['owner', 'admin'])
    or exists (
      select 1 from public.classrooms c
       where c.id = classroom_id
         and c.teacher_id = (select auth.uid())
         and public.has_active_school_role(school_id, array['teacher'])
    )
  );

grant select on public.school_enrollments, public.school_enrollment_events to authenticated;

-- Only the enrollment RPCs may mutate classroom_memberships for school classes.
create or replace function public.protect_school_classroom_membership()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_school uuid;
begin
  select school_id into v_school from public.classrooms where id = new.classroom_id;
  if v_school is null then
    return new;
  end if;

  if coalesce(current_setting('nabta.school_enrollment', true), '') <> 'allowed'
     and coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'school classroom enrollment must use the enrollment workflow';
  end if;
  return new;
end;
$$;
alter function public.protect_school_classroom_membership() owner to postgres;
revoke all on function public.protect_school_classroom_membership() from public, anon, authenticated, service_role;

create trigger classroom_memberships_protect_school_insert
before insert on public.classroom_memberships
for each row execute function public.protect_school_classroom_membership();

create or replace function public.protect_school_classroom_membership_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_school uuid;
begin
  select school_id into v_school from public.classrooms where id = old.classroom_id;
  if v_school is null then
    return old;
  end if;
  if coalesce(current_setting('nabta.school_enrollment', true), '') <> 'allowed'
     and coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'school classroom enrollment must use the enrollment workflow';
  end if;
  return old;
end;
$$;
alter function public.protect_school_classroom_membership_delete() owner to postgres;
revoke all on function public.protect_school_classroom_membership_delete() from public, anon, authenticated, service_role;

create trigger classroom_memberships_protect_school_delete
before delete on public.classroom_memberships
for each row execute function public.protect_school_classroom_membership_delete();

create or replace function public.enroll_school_student(
  p_school_id uuid,
  p_classroom_id uuid,
  p_student_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_classroom_teacher uuid;
  v_classroom_school uuid;
  v_actor_role text;
  v_student_role public.app_role;
  v_enrollment public.school_enrollments%rowtype;
begin
  if v_actor is null or p_school_id is null or p_classroom_id is null or p_student_id is null then
    raise exception 'enrollment requires an authenticated actor and identifiers';
  end if;

  select teacher_id, school_id into v_classroom_teacher, v_classroom_school
    from public.classrooms where id = p_classroom_id;
  if v_classroom_school is distinct from p_school_id then
    raise exception 'classroom does not belong to the school';
  end if;

  if not exists (select 1 from public.schools where id = p_school_id and status = 'active') then
    raise exception 'school is not active';
  end if;

  select role into v_student_role from public.profiles where id = p_student_id;
  if v_student_role is distinct from 'student' then
    raise exception 'student profile required';
  end if;

  if not exists (
    select 1 from public.school_memberships m
     where m.school_id = p_school_id and m.user_id = p_student_id
       and m.status = 'active' and m.school_role = 'student'
  ) then
    raise exception 'student must have an active school membership';
  end if;

  v_actor_role := public.current_school_role(p_school_id);
  if v_actor_role is null then
    raise exception 'school membership required';
  end if;
  if v_actor_role not in ('owner', 'admin') and v_classroom_teacher is distinct from v_actor then
    raise exception 'only the classroom teacher or an Owner/Admin may enroll';
  end if;

  select * into v_enrollment
    from public.school_enrollments
   where school_id = p_school_id and classroom_id = p_classroom_id and student_id = p_student_id
     and status = 'active'
   for update;

  if found then
    return v_enrollment.id;
  end if;

  select * into v_enrollment
    from public.school_enrollments
   where school_id = p_school_id and classroom_id = p_classroom_id and student_id = p_student_id
     and status = 'ended'
   order by ended_at desc nulls last
   limit 1
   for update;

  if found then
    update public.school_enrollments
       set status = 'active', started_at = now(), ended_at = null, ended_by = null, ended_reason = null
     where id = v_enrollment.id;
    insert into public.school_enrollment_events(enrollment_id, school_id, classroom_id, student_id, actor_user_id, event_type)
      values (v_enrollment.id, p_school_id, p_classroom_id, p_student_id, v_actor, 'reactivated');
  else
    insert into public.school_enrollments(school_id, classroom_id, student_id, created_by)
      values (p_school_id, p_classroom_id, p_student_id, v_actor)
      returning * into v_enrollment;
    insert into public.school_enrollment_events(enrollment_id, school_id, classroom_id, student_id, actor_user_id, event_type)
      values (v_enrollment.id, p_school_id, p_classroom_id, p_student_id, v_actor, 'enrolled');
  end if;

  perform set_config('nabta.school_enrollment', 'allowed', true);
  insert into public.classroom_memberships(classroom_id, student_id)
    values (p_classroom_id, p_student_id)
    on conflict (classroom_id, student_id) do nothing;

  return v_enrollment.id;
end;
$$;
alter function public.enroll_school_student(uuid, uuid, uuid) owner to postgres;
revoke all on function public.enroll_school_student(uuid, uuid, uuid) from public, anon, service_role;
grant execute on function public.enroll_school_student(uuid, uuid, uuid) to authenticated;

create or replace function public.end_school_enrollment(p_enrollment_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_row public.school_enrollments%rowtype;
  v_teacher uuid;
  v_role text;
begin
  if v_actor is null or p_enrollment_id is null then
    raise exception 'authenticated actor and enrollment required';
  end if;
  select * into v_row from public.school_enrollments where id = p_enrollment_id for update;
  if not found or v_row.status <> 'active' then
    raise exception 'active enrollment not found';
  end if;
  select teacher_id into v_teacher from public.classrooms where id = v_row.classroom_id;
  v_role := public.current_school_role(v_row.school_id);
  if v_role is null then raise exception 'school membership required'; end if;
  if v_role not in ('owner','admin') and v_teacher is distinct from v_actor then
    raise exception 'only the classroom teacher or an Owner/Admin may end enrollment';
  end if;

  update public.school_enrollments
     set status='ended', ended_at=now(), ended_by=v_actor, ended_reason='removed'
   where id=v_row.id;
  insert into public.school_enrollment_events(enrollment_id, school_id, classroom_id, student_id, actor_user_id, event_type)
    values (v_row.id, v_row.school_id, v_row.classroom_id, v_row.student_id, v_actor, 'ended');
  perform set_config('nabta.school_enrollment', 'allowed', true);
  delete from public.classroom_memberships
   where classroom_id=v_row.classroom_id and student_id=v_row.student_id;
end;
$$;
alter function public.end_school_enrollment(uuid) owner to postgres;
revoke all on function public.end_school_enrollment(uuid) from public, anon, service_role;
grant execute on function public.end_school_enrollment(uuid) to authenticated;

create or replace function public.list_school_students(p_school_id uuid)
returns table (
  user_id uuid,
  display_name text,
  membership_status text,
  enrollment_count bigint,
  class_names text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_role text;
begin
  v_role := public.current_school_role(p_school_id);
  if v_role is null or v_role not in ('owner','admin','teacher') then
    raise exception 'active school staff membership required';
  end if;

  return query
    select p.id, p.display_name, m.status,
      (select count(*) from public.school_enrollments e where e.student_id=p.id and e.school_id=p_school_id and e.status='active'),
      (select string_agg(c.name, ', ' order by c.name) from public.school_enrollments e join public.classrooms c on c.id=e.classroom_id where e.student_id=p.id and e.school_id=p_school_id and e.status='active')
    from public.school_memberships m
    join public.profiles p on p.id=m.user_id
    where m.school_id=p_school_id and m.school_role='student' and m.status in ('active','suspended')
      and (
        v_role in ('owner','admin')
        or exists (
          select 1 from public.school_enrollments e
          join public.classrooms c on c.id=e.classroom_id
          where e.student_id=p.id and e.school_id=p_school_id and e.status='active'
            and c.teacher_id=(select auth.uid())
        )
      )
    order by p.display_name;
end;
$$;
alter function public.list_school_students(uuid) owner to postgres;
revoke all on function public.list_school_students(uuid) from public, anon;
grant execute on function public.list_school_students(uuid) to authenticated;

create or replace function public.revoke_school_access_on_membership_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_enrollment record;
begin
  if old.status = 'active' and new.status is distinct from 'active' then
    for v_enrollment in
      select * from public.school_enrollments
       where school_id = new.school_id and student_id = new.user_id and status = 'active'
       for update
    loop
      update public.school_enrollments
         set status = 'ended', ended_at = now(), ended_by = v_actor, ended_reason = 'removed'
       where id = v_enrollment.id;
      insert into public.school_enrollment_events(enrollment_id, school_id, classroom_id, student_id, actor_user_id, event_type)
        values (v_enrollment.id, v_enrollment.school_id, v_enrollment.classroom_id, v_enrollment.student_id, coalesce(v_actor, new.user_id), 'ended');
    end loop;

    perform set_config('nabta.school_enrollment', 'allowed', true);
    delete from public.classroom_memberships cm
      using public.classrooms c
     where cm.classroom_id = c.id
       and c.school_id = new.school_id
       and cm.student_id = new.user_id;
  end if;
  return new;
end;
$$;
alter function public.revoke_school_access_on_membership_change() owner to postgres;
revoke all on function public.revoke_school_access_on_membership_change() from public, anon, authenticated, service_role;

create trigger school_memberships_revoke_access
after update of status on public.school_memberships
for each row execute function public.revoke_school_access_on_membership_change();

commit;

