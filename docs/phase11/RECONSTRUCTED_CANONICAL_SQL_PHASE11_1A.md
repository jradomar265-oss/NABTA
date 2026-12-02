# Reconstructed Canonical SQL - Phase 11.1-A

**Status:** New reconstruction from the prior chat proposal, the attached `Corrected SQL Sections` document, and repository migrations. This is not a recovered original. It has not been executed or database-tested.

## Provenance And Assumptions

- The original assistant SQL response exists in the conversation but is truncated to 5,000 characters in the local session index. No canonical SQL file was found in the repository. The correction attachment is complete and was read in full.
- **Approved product decision (2026-12-02):** `profiles.role` remains `public.app_role` with values `student` and `teacher` (`supabase/migrations/202611010001_profiles.sql`). School Owner/Admin accounts must have `profiles.role = 'teacher'`; `school_memberships.school_role` remains the source of school-level permissions. No profile enum change is proposed.
- Membership is independent per school; there is no global teacher/student membership uniqueness. At most one active/suspended membership exists per `(school_id,user_id)`. Suspended memberships can reactivate; ended memberships are historical and terminal.
- School membership functions permit changes only when the school is active. The initial Owner is created while provisioning through the service-role consumer. School activation is a restricted release action; the SQL does not claim to verify that tests ran.
- `school_provisioning_operators` is bootstrapped by a trusted database operator. No operator identities are present in the repository.
- The repository has no school provisioning application path yet. The required server-only consumer contract is specified below. The service-role credential must never be exposed to a browser.
- Existing standalone records are not backfilled. NULL-scoped legacy classrooms and accounts remain outside these new membership tables.
- PostgreSQL/Supabase execution, role-default behavior, RLS behavior, and race tests remain unverified.

## SQL Proposal

```sql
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

commit;
```

## Server-Only Provisioning Consumer

This is the required application call contract; it is not implemented by this SQL proposal. The existing cookie-session helper in `src/lib/supabase/server.ts`, role gate in `src/lib/auth/require-role.ts`, server-only config helper in `src/lib/supabase/env.ts`, and service-client pattern in `src/lib/agent/budget-rpc.ts` are the relevant repository precedents. They are patterns to reuse, not an existing school provisioning route.

1. A server action/route creates the cookie-scoped Supabase client, calls `auth.getUser()`, and rejects a missing/invalid user. It never accepts `requested_by`, operator ID, role, school ID, or a service key from the browser.
2. The server action sends only school name and the proposed existing Owner profile ID to `request_school_provisioning` using the session-scoped client. The SQL derives `auth.uid()`, requires the authenticated database role, locks and checks the `school_provisioning_operators` row, rejects self-Owner assignment, and verifies that the Owner profile has role `teacher`.
3. Only a successful SQL response yields a provisioning request ID. The server queues that ID in a trusted, server-side job/queue. The consumer accepts only the request ID; it does not accept caller-supplied operator, Owner, school, or role values. The queue item must be integrity-protected and unavailable to browser clients.
4. The consumer obtains the service key only through `getSupabaseServerConfig()` on the server, constructs a service-role client with session persistence and token refresh disabled (following `createServiceRoleBudgetRpc()` in `src/lib/agent/budget-rpc.ts`), and invokes only `create_school_with_owner(request_id)`. The key/client never enters a response, log, client bundle, or model context.
5. The SQL function checks `auth.role() = 'service_role'`, locks the request `FOR UPDATE`, validates pending/unexpired state, locks and rechecks the original operator `FOR SHARE`, and rechecks the Owner profile. School, initial Owner membership, event, and consumed request status commit or roll back atomically.
6. On success, the worker acknowledges the same request ID. If the response is lost, retry that ID: consumed requests return their recorded school ID without duplicate creation. Expired/cancelled requests, inactive operators, profile mismatches, and authorization failures are terminal. Transient transport failures may retry with bounded backoff using the same ID. Return sanitized errors to the user; log request ID and outcome category, never credentials.

**Trust boundary:** the function's service-role JWT check proves only that the caller possesses the service-role credential; it does not identify or authorize the human operator. Human authorization comes from the authenticated request action plus the database operator allowlist. The consumer rechecks the original operator in SQL. Any holder of the service-role key can invoke the function directly, so the server-only key and consumer path remain critical controls.

## Activation Release Gate

`activate_school_for_release(uuid)` is a **restricted operational release operation**, not a database-enforced test attestation. Its SQL verifies only the service-role context, `provisioning` state, and an active Owner. SQL cannot prove that independent tests ran or passed.

Before activation, the release owner must assemble a read-only evidence bundle containing the migration hash, isolated database identifier/version, test runner version, SQL application result in a disposable isolated database, effective table/function privilege results for `anon`/`authenticated`/`service_role`, RLS and direct Data API checks, two-school isolation results (including former-member/former-teacher denial), enrollment/Owner-concurrency results, provisioning atomicity/idempotency/operator-lock results, event FK/append-only/attribution results, and sign-offs with identities and timestamps. The independent security reviewer signs the RLS, privilege, tenant-isolation, and concurrency results; the product owner approves readiness to activate; a separately authorized release operator performs the service-role activation only after both sign-offs are recorded.

No ordinary application route, server action, or authenticated user may call the activation function. Only a controlled release operator/job holding the server-only service credential may invoke it after the evidence is independently reviewed. Record the evidence bundle and sign-off outside the database as the release approval artifact. The ordering is operationally enforced by deployment procedure and credential control; it is not a test attestation enforced by this SQL. A compromised service-role credential can bypass the operational process.

## RLS And Privilege Analysis

- All five tables enable RLS. Explicit table-level revokes include `public`, `anon`, `authenticated`, and `service_role`; only `authenticated` SELECT grants are restored for the listed school/member/request/event tables. The operator allowlist receives no API grants or policies.
- School selection requires an active membership in an active school. Membership and event selection are self-or-active Owner/Admin. Provisioning requests are requester-only. No client DML policy exists for memberships or events.
- `current_school_role`, `has_active_school_role`, lifecycle functions, and the provisioning functions are owned by `postgres`, use `SECURITY DEFINER` and `SET search_path = ''`, and qualify relations with `public.`. Each function has explicit `REVOKE`/`GRANT EXECUTE` boundaries. Trigger functions have no direct execute grant.
- `record_school_membership_event` uses `NEW.created_by` for INSERT attribution and `auth.uid()` for UPDATE attribution. The composite event FK enforces `(membership_id, school_id, subject_user_id)` consistency. The event triggers are each defined once, with one append-only trigger function covering UPDATE/DELETE and TRUNCATE operations. The append-only protection blocks ordinary application roles, not a database superuser able to disable/drop triggers; that is an operational boundary, not a database-proof immutability claim.
- Provisioning request creation locks an active operator row `FOR SHARE`; service-role consumption locks the request `FOR UPDATE`, then locks/rechecks the same operator row `FOR SHARE`. Operator deactivation must update/delete that row and therefore waits for those locks. Request, school, initial Owner membership, creation event, and consumed status update are committed or rolled back together. A consumed request returns its existing school ID for retry idempotency.
- Membership creation and mutation lock the school row before authorization/state checks. All supported membership/Owner changes must use these functions; direct table writes are revoked. This serializes Owner additions/removals per school and preserves the last-active-Owner check.
- **Approved product decision:** `profiles.role` remains `public.app_role` (`student`, `teacher`), and School Owner/Admin accounts require `profiles.role = 'teacher'`. `school_memberships.school_role` is the source of school-level permissions. This is approved, not an unresolved product decision.
- Supabase config leaves `api.auto_expose_new_tables` unset, documenting a default of true for postgres-created objects. The explicit revokes are intended to constrain effective privileges, but they have not been verified against a running Supabase role setup. Isolated SQL tests must check `has_table_privilege` and `has_function_privilege` for `anon`, `authenticated`, and `service_role`.
- The local operator allowlist requires a trusted database-operator bootstrap. The server-only consumer and release caller are not implemented in the repository. Service role itself is not proof of the human operator.
- School activation is restricted by service-role EXECUTE privilege and an external evidence/sign-off release process. The SQL does not attest that tests passed.

## Adversarial Test Plan

These are proposed isolated-database tests only; none were executed.

1. **Authorization and NULL handling:** unaffiliated authenticated user, student, and nonmember teacher call both membership functions; each must fail. Null IDs/roles/statuses and invalid enum-like strings must fail without SQL NULL fall-through.
2. **Profile-role compatibility:** a student profile cannot be added/promoted to teacher/Owner/Admin; a teacher profile cannot be assigned student; mismatched transitions fail.
3. **Provisioning:** non-operator request fails; self-Owner request fails; authenticated direct call to `create_school_with_owner(uuid)` and `activate_school_for_release(uuid)` fails; inactive operator fails in both stages. A valid service-role consumption creates exactly one school, initial Owner and event; a retry returns the same school ID. An injected insert error leaves no partial school/membership/request consumption.
4. **Operator locking:** hold the provisioning request open while another transaction deactivates the operator row; verify the deactivation waits. If deactivation commits first, request/consume fails; if provisioning holds the share lock first, provisioning completes before deactivation.
5. **Membership lifecycle:** active → suspended → active emits suspended/reactivated events; ended emits ended and cannot reactivate. Direct authenticated/service-role INSERT/UPDATE/DELETE/TRUNCATE on memberships/events fails.
6. **Owner races:** with two active Owners, concurrently suspend/end/demote each; the serialized result leaves at least one active Owner. Removing the sole Owner fails. Concurrent Owner addition and removal are serialized on the same school row.
7. **Event integrity:** INSERT actor equals `created_by` even for service-role provisioning; UPDATE actor equals `auth.uid()`. Mismatched event membership/school/user tuple fails FK validation. Append-only UPDATE/DELETE/TRUNCATE triggers each exist exactly once.
8. **Privilege boundaries:** verify table/function privileges for `anon`, `authenticated`, and `service_role`; `school_provisioning_operators` is inaccessible through the API; only the declared function grants work.
9. **Multi-school:** one teacher and one student may each hold active memberships at multiple schools; duplicate current membership for the same school/user fails.
10. **Release state:** membership changes on provisioning/suspended/archived schools fail; activation requires service role, provisioning status, and an active Owner.

## Rollback And Post-Commit Recovery

- **Before COMMIT:** the proposal's DDL is enclosed in one transaction. Any statement error must abort the transaction; explicitly issue `ROLLBACK` and verify the disposable test database has none of the new objects. Do not continue from a partially failed transaction.
- **After COMMIT but before provisioning or membership data exists:** do not drop objects automatically. Disable the new feature by revoking `authenticated` execution on membership/request functions, revoking service-role execution on provisioning/activation functions, and keeping all new school rows inaccessible. A reviewed reverse migration may drop the additive objects only after confirming they contain no rows and no dependent objects.
- **After any school, membership, request, or event data has been committed:** do not drop tables, cascade, reset, or restore broad access. Fail closed by disabling school routes/callers, revoking `authenticated` SELECT on the new school/request/membership/event tables, revoking authenticated membership/request function EXECUTE, and revoking service-role provisioning/activation EXECUTE. If any school is active, a trusted database operator sets its status to `suspended` in a separately authorized containment transaction. Retain every row and event. Restore access only through a reviewed forward fix after tests pass; preserve membership and event history.
- **Data restore:** rollback does not restore deleted or altered data. This proposal performs no legacy backfill; any future backfill requires a separately approved mapping and an independent backup/restore plan before execution.

## Disposable Local Validation Plan

Docker is available. The current local Supabase containers show two existing projects: `Ai_Teacher_Agent` mapped on 54321-54327 and `nabta_phase8_a_20261128` mapped on 55321-55327. Their DB, Auth, and Studio containers are marked healthy; REST containers are running without a health marker; both optional Vector containers are restarting. Local Auth and Studio previously returned HTTP 200. Neither existing project is a disposable test target.

For a future approved test run, create a **third** temporary Supabase workdir outside the repository. Copy only the local Supabase CLI configuration and approved migration/test fixtures into that temporary workdir; do not copy `.env.local`, linked-project state, keys, or credentials. Set a fresh unique `project_id`, disable seed loading, and assign a non-overlapping port family (for example 56320-56327 after confirming every port is free). Run the CLI only with `--workdir` pointing at this temporary directory; do not use `--linked`, `db reset`, or the existing project configuration. Verify the new container/project names, port bindings, and fresh empty database before any approved test migration. The separate project ID/workdir creates a separate CLI/Docker project; port and volume identity must be checked before use. This preparation did not start or create that stack because this task forbids database modification.

After explicit authorization to execute tests, use that disposable instance for:

1. **Syntax/migration compatibility:** apply the proposal transaction once; expected result is all statements succeed or the transaction fully rolls back with no partial objects.
2. **Effective privileges:** inspect table/function privileges for `anon`, `authenticated`, and `service_role`; expect only specified SELECT/EXECUTE grants and no direct membership/event DML or operator-table access.
3. **Definer safety:** inspect `proowner`, `prosecdef`, `proconfig`, and ACLs; expect `postgres` owner, `SECURITY DEFINER`, `search_path = ''`, and exact grants/revokes for each function.
4. **RLS/isolation:** create schools A/B and users from each; expect no cross-school reads, writes, membership enumeration, or event enumeration. Unscoped legacy fixtures remain governed by existing standalone policies.
5. **Provisioning:** non-operator and self-Owner requests fail; inactive operator and expired/cancelled request fail; valid consume creates one school/Owner/event; same request retry returns the same school ID; injected failure leaves no partial committed rows.
6. **Membership/Owner concurrency:** null/nonmember callers fail; role/profile mismatch fails; suspended/ended actor loses active school permission; concurrent removal/demotion of final Owners leaves at least one active Owner.
7. **Events:** INSERT actor equals `created_by`; UPDATE actor equals `auth.uid()`; mismatched composite FK fails; UPDATE/DELETE/TRUNCATE are rejected.
8. **Standalone compatibility:** run existing standalone teacher/student classroom flows and verify the NULL-scoped class behavior and existing grants/policies are unchanged.
9. **Recovery:** force a statement failure inside the migration transaction and verify full rollback. Separately test post-COMMIT fail-closed function revocation in the disposable project; retain committed data and verify no school access remains.

## Traceability And Recovery Map

| Requirement/source | Reconstruction location | Note |
|---|---|---|
| `profiles` and `app_role` | Existing `202611010001_profiles.sql`; approved product decision above | Existing enum is not changed; Owner/Admin/Teacher memberships require teacher profile. |
| School, operator, request, membership, event DDL | Reconstructed from earlier canonical SQL response (turn 13 in local session index; response truncated there) | New reconstruction, not an original file. |
| Provisioning-operator row locks | Attached `Pasted text(20261202-124744).txt`, “Provisioning-Operator Lock” | Applied to both request and service-role consumption, with the consumer keyed by `v_request.requested_by`. |
| `create_school_membership` | Attached correction document, complete function body | Preserved NULL-safe role checks, school status check, owner/admin boundaries, and profile compatibility. |
| `change_school_membership` | Attached correction document, complete function body | Preserved status/role checks and school-row lock/last-Owner count. |
| INSERT actor attribution | Attached correction document plus explicit requirement | `NEW.created_by`; no `coalesce(auth.uid(), NEW.created_by)`. |
| UPDATE actor attribution | Attached correction document | `auth.uid()` remains mandatory. |
| Append-only triggers | Attached requirement and prior canonical conversation | One trigger function and one creation each for update/delete and truncate triggers. |
| Function ownership/search path pattern | Existing `202611010001_profiles.sql`, `202611010002_stage3_learning_core.sql`, and `202611010043_phase10_budget_reservations.sql` | Proposed functions pin search path and state owner/grants explicitly. |

## Differences And Unresolved Decisions

- This is a new reconstruction, not recovered original SQL. No canonical SQL file existed; the previous canonical assistant response was truncated in local session storage. The attached correction document was available and read completely.
- The Owner/Admin-to-teacher `profiles.role` mapping is approved. The trusted provisioning operator identity and allowlist bootstrap are still external prerequisites.
- The provisioning consumer, protected queue/call path, and activation release procedure are not implemented. Their contracts are specified here; service-key possession remains the trust root for direct service-role invocation.
- The API role/default-privilege result, trigger behavior under Supabase roles, transaction concurrency, and SQL syntax have not been tested against PostgreSQL/Supabase.
- The original canonical content beyond what is present in the conversation cannot be compared exactly; no claim of byte-equivalence or original recovery is made.

**Verdict: READY FOR INDEPENDENT SQL REVIEW.** The approved Owner/Admin profile mapping is recorded, and the provisioning consumer and activation release controls are specified. This reconstruction is not implementation-ready: the server-only consumer, operator bootstrap, independent test evidence, and controlled release procedure remain prerequisites. The isolated test strategy is documented but no test database was created or modified. The original canonical SQL remains unavailable as a complete authoritative artifact.