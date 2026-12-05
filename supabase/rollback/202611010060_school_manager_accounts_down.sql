-- Rollback for 202611010060: restores the four functions as they were and drops the
-- teacher-account triggers. The 'school' enum value from 059 stays (Postgres cannot drop
-- an enum value); without these checks it is simply unused. Move any 'school' Owner back
-- to a teacher account first, or the restored checks will reject later changes to it.
begin;

drop trigger if exists classrooms_require_teacher_account on public.classrooms;
drop trigger if exists school_class_teachers_require_teacher_account on public.school_class_teachers;
drop function if exists public.require_teacher_account();

CREATE OR REPLACE FUNCTION public.request_school_provisioning(p_school_name text, p_owner_user_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
$function$
;

CREATE OR REPLACE FUNCTION public.create_school_with_owner(p_request_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
$function$
;

CREATE OR REPLACE FUNCTION public.create_school_membership(p_school_id uuid, p_user_id uuid, p_school_role text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
$function$
;

CREATE OR REPLACE FUNCTION public.change_school_membership(p_membership_id uuid, p_new_status text DEFAULT NULL::text, p_new_role text DEFAULT NULL::text, p_ended_reason text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
$function$
;

commit;
