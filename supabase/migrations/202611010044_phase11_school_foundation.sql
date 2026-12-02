begin;

create table public.schools (
  id uuid primary key default gen_random_uuid(),
  name text not null
    check (char_length(trim(name)) between 1 and 160),
  status text not null default 'provisioning'
    check (status in ('provisioning', 'active', 'suspended', 'archived')),
  provisioned_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.school_provisioning_operators (
  user_id uuid primary key references public.profiles(id) on delete restrict,
  is_active boolean not null default true,
  added_by uuid not null references public.profiles(id) on delete restrict,
  added_at timestamptz not null default now()
);

create table public.school_provisioning_requests (
  id uuid primary key default gen_random_uuid(),
  requested_by uuid not null references public.profiles(id) on delete restrict,
  owner_user_id uuid not null references public.profiles(id) on delete restrict,
  school_name text not null
    check (char_length(trim(school_name)) between 1 and 160),
  status text not null default 'pending'
    check (status in ('pending', 'consumed', 'cancelled', 'expired')),
  school_id uuid references public.schools(id) on delete restrict,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '30 minutes'),
  consumed_at timestamptz,
  check (requested_by <> owner_user_id),
  check (
    (status = 'consumed' and school_id is not null and consumed_at is not null)
    or (status <> 'consumed' and school_id is null and consumed_at is null)
  )
);

create table public.school_memberships (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete restrict,
  user_id uuid not null references public.profiles(id) on delete restrict,
  school_role text not null
    check (school_role in ('owner', 'admin', 'teacher', 'student')),
  status text not null default 'active'
    check (status in ('active', 'suspended', 'ended')),
  started_at timestamptz not null default now(),
  status_changed_at timestamptz not null default now(),
  ended_at timestamptz,
  ended_reason text
    check (
      ended_reason is null
      or ended_reason in ('left', 'suspended', 'transferred', 'removed', 'account_closed')
    ),
  created_by uuid not null references public.profiles(id) on delete restrict,
  check (
    (status = 'ended' and ended_at is not null and ended_reason is not null)
    or (status <> 'ended' and ended_at is null and ended_reason is null)
  ),
  unique (id, school_id, user_id)
);

create unique index school_memberships_one_current_per_school
  on public.school_memberships(school_id, user_id)
  where status in ('active', 'suspended');

create index school_memberships_user_school_idx
  on public.school_memberships(user_id, school_id);

create table public.school_membership_events (
  id uuid primary key default gen_random_uuid(),
  membership_id uuid not null,
  school_id uuid not null,
  subject_user_id uuid not null,
  actor_user_id uuid not null references public.profiles(id) on delete restrict,
  event_type text not null
    check (event_type in ('created', 'suspended', 'reactivated', 'ended', 'role_changed')),
  previous_role text,
  new_role text,
  previous_status text,
  new_status text,
  created_at timestamptz not null default now(),
  foreign key (membership_id, school_id, subject_user_id)
    references public.school_memberships(id, school_id, user_id)
    on delete restrict
);

create index school_membership_events_membership_created_idx
  on public.school_membership_events(membership_id, created_at);

alter table public.schools enable row level security;
alter table public.school_provisioning_operators enable row level security;
alter table public.school_provisioning_requests enable row level security;
alter table public.school_memberships enable row level security;
alter table public.school_membership_events enable row level security;

-- Explicitly remove Supabase Data API object privileges, including service_role.
-- SECURITY DEFINER functions below execute as postgres and are the only write path.
revoke all on public.schools,
  public.school_provisioning_operators,
  public.school_provisioning_requests,
  public.school_memberships,
  public.school_membership_events
from public, anon, authenticated, service_role;

grant select on public.schools, public.school_memberships, public.school_membership_events
  to authenticated;
grant select on public.school_provisioning_requests to authenticated;

create or replace function public.current_school_role(p_school_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select m.school_role
    from public.school_memberships m
    join public.schools s on s.id = m.school_id
   where m.school_id = p_school_id
     and m.user_id = (select auth.uid())
     and m.status = 'active'
     and s.status = 'active'
   limit 1;
$$;

alter function public.current_school_role(uuid) owner to postgres;
revoke all on function public.current_school_role(uuid)
  from public, anon, service_role;
grant execute on function public.current_school_role(uuid) to authenticated;

create or replace function public.has_active_school_role(
  p_school_id uuid,
  p_roles text[]
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_school_id is not null
     and p_roles is not null
     and public.current_school_role(p_school_id) = any (p_roles);
$$;

alter function public.has_active_school_role(uuid, text[]) owner to postgres;
revoke all on function public.has_active_school_role(uuid, text[])
  from public, anon, service_role;
grant execute on function public.has_active_school_role(uuid, text[])
  to authenticated;

create policy schools_select_current_member
  on public.schools for select to authenticated
  using (public.current_school_role(id) is not null);

create policy school_provisioning_requests_select_requester
  on public.school_provisioning_requests for select to authenticated
  using (requested_by = (select auth.uid()));

create policy school_memberships_select_self_or_manager
  on public.school_memberships for select to authenticated
  using (
    user_id = (select auth.uid())
    or public.has_active_school_role(school_id, array['owner', 'admin'])
  );

create policy school_membership_events_select_subject_or_manager
  on public.school_membership_events for select to authenticated
  using (
    subject_user_id = (select auth.uid())
    or public.has_active_school_role(school_id, array['owner', 'admin'])
  );

-- No policies or client privileges are granted on school_provisioning_operators.
-- There are no authenticated INSERT/UPDATE/DELETE policies for memberships/events.

create or replace function public.record_school_membership_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid;
  v_event_type text;
begin
  if tg_op = 'INSERT' then
    v_actor := new.created_by;

    insert into public.school_membership_events (
      membership_id, school_id, subject_user_id, actor_user_id,
      event_type, previous_role, new_role, previous_status, new_status
    ) values (
      new.id, new.school_id, new.user_id, v_actor,
      'created', null, new.school_role, null, new.status
    );

    return new;
  end if;

  -- Membership updates are allowed only through authenticated lifecycle RPCs.
  v_actor := (select auth.uid());
  if v_actor is null then
    raise exception 'membership changes require an authenticated actor';
  end if;

  if old.status is distinct from new.status then
    v_event_type := case new.status
      when 'suspended' then 'suspended'
      when 'active' then 'reactivated'
      when 'ended' then 'ended'
    end;

    insert into public.school_membership_events (
      membership_id, school_id, subject_user_id, actor_user_id,
      event_type, previous_role, new_role, previous_status, new_status
    ) values (
      new.id, new.school_id, new.user_id, v_actor,
      v_event_type, old.school_role, new.school_role, old.status, new.status
    );
  end if;

  if old.school_role is distinct from new.school_role then
    insert into public.school_membership_events (
      membership_id, school_id, subject_user_id, actor_user_id,
      event_type, previous_role, new_role, previous_status, new_status
    ) values (
      new.id, new.school_id, new.user_id, v_actor,
      'role_changed', old.school_role, new.school_role, old.status, new.status
    );
  end if;

  return new;
end;
$$;

alter function public.record_school_membership_event() owner to postgres;
revoke all on function public.record_school_membership_event()
  from public, anon, authenticated, service_role;

create trigger school_membership_event_on_insert
after insert on public.school_memberships
for each row execute function public.record_school_membership_event();

create trigger school_membership_event_on_state_or_role_change
after update of status, school_role on public.school_memberships
for each row execute function public.record_school_membership_event();

create or replace function public.reject_school_membership_event_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'school membership events are append-only';
end;
$$;

alter function public.reject_school_membership_event_mutation() owner to postgres;
revoke all on function public.reject_school_membership_event_mutation()
  from public, anon, authenticated, service_role;

-- Exactly one definition of each append-only trigger.
create trigger school_membership_events_no_update_delete
before update or delete on public.school_membership_events
for each row execute function public.reject_school_membership_event_mutation();

create trigger school_membership_events_no_truncate
before truncate on public.school_membership_events
for each statement execute function public.reject_school_membership_event_mutation();

create or replace function public.request_school_provisioning(
  p_school_name text,
  p_owner_user_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_operator_id uuid;
  v_owner_role public.app_role;
  v_request_id uuid := gen_random_uuid();
begin
  if coalesce(auth.role(), '') <> 'authenticated' or v_actor is null then
    raise exception 'authenticated provisioning operator required';
  end if;

  if p_school_name is null
     or char_length(trim(p_school_name)) not between 1 and 160
     or p_owner_user_id is null
     or v_actor is not distinct from p_owner_user_id then
    raise exception 'invalid provisioning request';
  end if;

  select o.user_id into v_operator_id
    from public.school_provisioning_operators o
   where o.user_id = v_actor and o.is_active
   for share;

  if not found then
    raise exception 'not authorized to provision schools';
  end if;

  select p.role into v_owner_role
    from public.profiles p
   where p.id = p_owner_user_id;

  if not found or v_owner_role is distinct from 'teacher' then
    raise exception 'initial Owner must be an existing teacher account';
  end if;

  insert into public.school_provisioning_requests (
    id, requested_by, owner_user_id, school_name
  ) values (
    v_request_id, v_actor, p_owner_user_id, trim(p_school_name)
  );

  return v_request_id;
end;
$$;

alter function public.request_school_provisioning(text, uuid) owner to postgres;
revoke all on function public.request_school_provisioning(text, uuid)
  from public, anon, service_role;
grant execute on function public.request_school_provisioning(text, uuid)
  to authenticated;

create or replace function public.create_school_with_owner(p_request_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_request public.school_provisioning_requests%rowtype;
  v_operator_id uuid;
  v_owner_role public.app_role;
  v_school_id uuid := gen_random_uuid();
begin
  if coalesce(auth.role(), '') <> 'service_role' or p_request_id is null then
    raise exception 'trusted provisioning service required';
  end if;

  select r.* into v_request
    from public.school_provisioning_requests r
   where r.id = p_request_id
   for update;

  if not found then
    raise exception 'provisioning request not found';
  end if;

  -- Idempotent retry after a successful transaction whose response was lost.
  if v_request.status = 'consumed' then
    return v_request.school_id;
  end if;

  if v_request.status is distinct from 'pending'
     or v_request.expires_at <= now()
     or v_request.requested_by is not distinct from v_request.owner_user_id then
    raise exception 'provisioning request is no longer valid';
  end if;

  select o.user_id into v_operator_id
    from public.school_provisioning_operators o
   where o.user_id = v_request.requested_by and o.is_active
   for share;

  if not found then
    raise exception 'provisioning operator is no longer authorized';
  end if;

  select p.role into v_owner_role
    from public.profiles p
   where p.id = v_request.owner_user_id;

  if not found or v_owner_role is distinct from 'teacher' then
    raise exception 'initial Owner must be an existing teacher account';
  end if;

  insert into public.schools (id, name, status, provisioned_by)
  values (
    v_school_id, v_request.school_name, 'provisioning', v_request.requested_by
  );

  insert into public.school_memberships (
    school_id, user_id, school_role, status, created_by
  ) values (
    v_school_id, v_request.owner_user_id, 'owner', 'active', v_request.requested_by
  );

  update public.school_provisioning_requests
     set status = 'consumed', school_id = v_school_id, consumed_at = now()
   where id = p_request_id;

  return v_school_id;
end;
$$;

alter function public.create_school_with_owner(uuid) owner to postgres;
revoke all on function public.create_school_with_owner(uuid)
  from public, anon, authenticated;
grant execute on function public.create_school_with_owner(uuid) to service_role;

create or replace function public.create_school_membership(
  p_school_id uuid,
  p_user_id uuid,
  p_school_role text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_actor_role text;
  v_school_status text;
  v_membership_id uuid := gen_random_uuid();
  v_profile_role public.app_role;
begin
  if v_actor is null
     or p_school_id is null
     or p_user_id is null
     or p_school_role is null
     or p_school_role not in ('owner', 'admin', 'teacher', 'student') then
    raise exception 'invalid membership request';
  end if;

  select s.status into v_school_status
    from public.schools s
   where s.id = p_school_id
   for update;

  if not found or v_school_status is distinct from 'active' then
    raise exception 'membership changes require an active school';
  end if;

  v_actor_role := public.current_school_role(p_school_id);
  if v_actor_role is null
     or v_actor_role not in ('owner', 'admin') then
    raise exception 'active Owner or Admin required';
  end if;

  if p_school_role = 'owner'
     and (
       v_actor_role is distinct from 'owner'
       or v_actor is not distinct from p_user_id
     ) then
    raise exception 'only an Owner may assign Owner to another account';
  end if;

  if p_school_role = 'admin'
     and v_actor_role is distinct from 'owner' then
    raise exception 'only an Owner may assign Admin';
  end if;

  select p.role into v_profile_role
    from public.profiles p
   where p.id = p_user_id;

  if not found then
    raise exception 'membership account not found';
  end if;

  if (p_school_role in ('owner', 'admin', 'teacher')
      and v_profile_role is distinct from 'teacher')
     or (p_school_role = 'student'
      and v_profile_role is distinct from 'student') then
    raise exception 'school role must match the existing profile role';
  end if;

  insert into public.school_memberships (
    id, school_id, user_id, school_role, status, created_by
  ) values (
    v_membership_id, p_school_id, p_user_id, p_school_role, 'active', v_actor
  );

  return v_membership_id;
end;
$$;

alter function public.create_school_membership(uuid, uuid, text) owner to postgres;
revoke all on function public.create_school_membership(uuid, uuid, text)
  from public, anon, service_role;
grant execute on function public.create_school_membership(uuid, uuid, text)
  to authenticated;

create or replace function public.change_school_membership(
  p_membership_id uuid,
  p_new_status text default null,
  p_new_role text default null,
  p_ended_reason text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_school_id uuid;
  v_school_status text;
  v_actor_role text;
  v_membership public.school_memberships%rowtype;
  v_status text;
  v_role text;
  v_profile_role public.app_role;
  v_other_owners bigint;
begin
  if v_actor is null or p_membership_id is null then
    raise exception 'authenticated actor and membership are required';
  end if;

  if p_new_status is null and p_new_role is null then
    raise exception 'membership change is empty';
  end if;

  select m.school_id into v_school_id
    from public.school_memberships m
   where m.id = p_membership_id;

  if not found or v_school_id is null then
    raise exception 'membership not found';
  end if;

  -- All membership creation and mutation functions lock the school row first.
  select s.status into v_school_status
    from public.schools s
   where s.id = v_school_id
   for update;

  if not found or v_school_status is distinct from 'active' then
    raise exception 'membership changes require an active school';
  end if;

  select m.* into v_membership
    from public.school_memberships m
   where m.id = p_membership_id
   for update;

  if not found then
    raise exception 'membership not found';
  end if;

  v_actor_role := public.current_school_role(v_school_id);
  if v_actor_role is null
     or v_actor_role not in ('owner', 'admin') then
    raise exception 'active Owner or Admin required';
  end if;

  if v_membership.status is distinct from 'active'
     and v_membership.status is distinct from 'suspended' then
    raise exception 'ended membership is terminal';
  end if;

  v_status := coalesce(p_new_status, v_membership.status);
  v_role := coalesce(p_new_role, v_membership.school_role);

  if v_status is null
     or v_status not in ('active', 'suspended', 'ended')
     or v_role is null
     or v_role not in ('owner', 'admin', 'teacher', 'student') then
    raise exception 'invalid membership transition';
  end if;

  if v_actor_role = 'admin'
     and (
       v_membership.school_role in ('owner', 'admin')
       or v_role in ('owner', 'admin')
     ) then
    raise exception 'Admin cannot change Owner/Admin memberships';
  end if;

  if v_role = 'owner'
     and (
       v_actor_role is distinct from 'owner'
       or (
         v_actor is not distinct from v_membership.user_id
         and v_membership.school_role is distinct from 'owner'
       )
     ) then
    raise exception 'Owner assignment requires another active Owner';
  end if;

  select p.role into v_profile_role
    from public.profiles p
   where p.id = v_membership.user_id;

  if not found
     or (v_role in ('owner', 'admin', 'teacher')
       and v_profile_role is distinct from 'teacher')
     or (v_role = 'student'
       and v_profile_role is distinct from 'student') then
    raise exception 'school role must match the existing profile role';
  end if;

  if v_membership.school_role = 'owner'
     and v_membership.status = 'active'
     and (v_role is distinct from 'owner' or v_status is distinct from 'active') then
    select count(*) into v_other_owners
      from public.school_memberships m
     where m.school_id = v_school_id
       and m.school_role = 'owner'
       and m.status = 'active'
       and m.id <> v_membership.id;

    if v_other_owners = 0 then
      raise exception 'cannot suspend, end, or demote the last active Owner';
    end if;
  end if;

  if v_status = 'ended' then
    if p_ended_reason is null
       or p_ended_reason not in (
         'left', 'suspended', 'transferred', 'removed', 'account_closed'
       ) then
      raise exception 'valid ended reason is required';
    end if;

    update public.school_memberships
       set status = 'ended',
           ended_at = now(),
           ended_reason = p_ended_reason,
           status_changed_at = now(),
           school_role = v_role
     where id = v_membership.id;
  else
    if p_ended_reason is not null then
      raise exception 'ended reason is valid only when ending a membership';
    end if;

    update public.school_memberships
       set status = v_status,
           ended_at = null,
           ended_reason = null,
           status_changed_at = now(),
           school_role = v_role
     where id = v_membership.id;
  end if;
end;
$$;

alter function public.change_school_membership(uuid, text, text, text) owner to postgres;
revoke all on function public.change_school_membership(uuid, text, text, text)
  from public, anon, service_role;
grant execute on function public.change_school_membership(uuid, text, text, text)
  to authenticated;

create or replace function public.activate_school_for_release(p_school_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(auth.role(), '') is distinct from 'service_role'
     or p_school_id is null then
    raise exception 'restricted release operation required';
  end if;

  perform 1
    from public.schools s
   where s.id = p_school_id and s.status = 'provisioning'
   for update;

  if not found then
    raise exception 'school is missing or is not provisioning';
  end if;

  if not exists (
    select 1
      from public.school_memberships m
     where m.school_id = p_school_id
       and m.school_role = 'owner'
       and m.status = 'active'
  ) then
    raise exception 'school must have an active Owner';
  end if;

  update public.schools
     set status = 'active', updated_at = now()
   where id = p_school_id;
end;
$$;

alter function public.activate_school_for_release(uuid) owner to postgres;
revoke all on function public.activate_school_for_release(uuid)
  from public, anon, authenticated;
grant execute on function public.activate_school_for_release(uuid) to service_role;

-- Phase 11.1: nullable school scope for legacy-compatible classrooms/lessons.
-- Existing rows remain standalone; no backfill is performed.
alter table public.classrooms
  add column if not exists school_id uuid references public.schools(id) on delete restrict;
alter table public.lessons
  add column if not exists school_id uuid references public.schools(id) on delete restrict;
create index if not exists classrooms_school_idx on public.classrooms(school_id);
create index if not exists lessons_school_idx on public.lessons(school_id);

create or replace function public.validate_school_scoped_content()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if new.school_id is null then
    return new;
  end if;

  if v_uid is null then
    if coalesce(auth.role(), '') = 'service_role' then
      return new;
    end if;
    raise exception 'school-scoped content requires an authenticated actor';
  end if;

  if not exists (
    select 1
      from public.schools s
      join public.school_memberships m on m.school_id = s.id
     where s.id = new.school_id
       and s.status = 'active'
       and m.user_id = v_uid
       and m.status = 'active'
       and m.school_role in ('owner', 'admin', 'teacher')
  ) then
    raise exception 'active school teacher membership required';
  end if;

  return new;
end;
$$;
alter function public.validate_school_scoped_content() owner to postgres;
revoke all on function public.validate_school_scoped_content()
  from public, anon, authenticated, service_role;

create trigger classrooms_validate_school_scope
before insert or update of school_id on public.classrooms
for each row execute function public.validate_school_scoped_content();
create trigger lessons_validate_school_scope
before insert or update of school_id on public.lessons
for each row execute function public.validate_school_scoped_content();

create policy school_managers_read_classrooms
  on public.classrooms for select to authenticated
  using (school_id is not null and public.has_active_school_role(school_id, array['owner', 'admin']));
create policy school_managers_read_lessons
  on public.lessons for select to authenticated
  using (school_id is not null and public.has_active_school_role(school_id, array['owner', 'admin']));

-- School-scoped content is not joinable through the legacy join-code path.
-- Standalone classrooms keep the original behavior.
create or replace function public.join_classroom_by_code(p_join_code text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  selected_classroom uuid;
  selected_school uuid;
begin
  if not exists (select 1 from public.profiles where id = auth.uid() and role = 'student') then
    raise exception 'Only student accounts can join a class';
  end if;

  select id, school_id into selected_classroom, selected_school
  from public.classrooms
  where join_code = upper(trim(p_join_code));

  if selected_classroom is null then
    raise exception 'Class code not found';
  end if;

  if selected_school is not null then
    raise exception 'School-scoped classrooms require school enrollment';
  end if;

  insert into public.classroom_memberships (classroom_id, student_id)
  values (selected_classroom, auth.uid())
  on conflict do nothing;

  return selected_classroom;
end;
$$;

-- School Owner/Admin read access to lesson material objects for school lessons.
-- The object path remains lesson-id based; no caller-provided school metadata is trusted.
create policy lesson_materials_storage_school_manager_select
  on storage.objects for select to authenticated
  using (
    bucket_id = 'lesson-materials'
    and exists (
      select 1
        from public.lessons l
        join public.school_memberships m on m.school_id = l.school_id
        join public.schools s on s.id = l.school_id
       where l.id::text = split_part(objects.name, '/', 1)
         and l.school_id is not null
         and s.status = 'active'
         and m.user_id = (select auth.uid())
         and m.status = 'active'
         and m.school_role in ('owner', 'admin')
    )
  );

commit;

