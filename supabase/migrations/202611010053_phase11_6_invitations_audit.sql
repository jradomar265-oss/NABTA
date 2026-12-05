-- Phase 11.6: bulk invitations (import), in-app notification of an invitation,
-- and a readable audit log. No email is sent.
--
-- Importing creates invitations, not memberships. The invited person accepts
-- after signing in with that confirmed address. This keeps a school from learning
-- which addresses have accounts, and from attaching a student without consent.
begin;

create table public.school_invitations (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete restrict,
  email text not null check (email = lower(trim(email)) and char_length(email) between 3 and 254),
  school_role text not null check (school_role in ('teacher', 'student')),
  classroom_id uuid references public.classrooms(id) on delete set null,
  status text not null default 'pending'
    check (status in ('pending', 'accepted', 'declined', 'cancelled')),
  invited_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '30 days'),
  responded_at timestamptz,
  check (classroom_id is null or school_role = 'student')
);

create unique index school_invitations_one_pending
  on public.school_invitations(school_id, email) where status = 'pending';
create index school_invitations_email_idx
  on public.school_invitations(email) where status = 'pending';

alter table public.school_invitations enable row level security;
revoke all on public.school_invitations from public, anon, authenticated, service_role;
grant select on public.school_invitations to authenticated;

create policy school_invitations_select_manager
  on public.school_invitations for select to authenticated
  using (public.has_active_school_role(school_id, array['owner', 'admin']));

create or replace function public.create_school_invitations(
  p_school_id uuid,
  p_emails text[],
  p_school_role text,
  p_classroom_id uuid default null
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_created integer;
begin
  if not public.has_active_school_role(p_school_id, array['owner', 'admin']) then
    raise exception 'active school Owner or Admin required';
  end if;
  if coalesce(array_length(p_emails, 1), 0) not between 1 and 500 then
    raise exception 'between 1 and 500 addresses are required';
  end if;
  if p_classroom_id is not null and not exists (
    select 1 from public.classrooms c
     where c.id = p_classroom_id and c.school_id = p_school_id and c.archived_at is null
  ) then
    raise exception 'classroom does not belong to the school';
  end if;

  -- An expired invitation must not block a new one.
  update public.school_invitations
     set status = 'cancelled', responded_at = now()
   where school_id = p_school_id and status = 'pending' and expires_at <= now();

  insert into public.school_invitations (school_id, email, school_role, classroom_id, invited_by)
  select distinct p_school_id, lower(trim(e)), p_school_role, p_classroom_id, (select auth.uid())
    from unnest(p_emails) e
   where lower(trim(e)) ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'
  on conflict (school_id, email) where status = 'pending' do nothing;

  get diagnostics v_created = row_count;
  return v_created;
end;
$$;
alter function public.create_school_invitations(uuid, text[], text, uuid) owner to postgres;
revoke all on function public.create_school_invitations(uuid, text[], text, uuid)
  from public, anon, service_role;
grant execute on function public.create_school_invitations(uuid, text[], text, uuid)
  to authenticated;

create or replace function public.cancel_school_invitation(p_invitation_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.school_invitations i
     set status = 'cancelled', responded_at = now()
   where i.id = p_invitation_id
     and i.status = 'pending'
     and public.has_active_school_role(i.school_id, array['owner', 'admin']);
  if not found then
    raise exception 'pending invitation not found';
  end if;
end;
$$;
alter function public.cancel_school_invitation(uuid) owner to postgres;
revoke all on function public.cancel_school_invitation(uuid) from public, anon, service_role;
grant execute on function public.cancel_school_invitation(uuid) to authenticated;

-- Only a confirmed address counts: otherwise anyone could register with someone
-- else's email and accept their invitation.
create or replace function public.my_school_invitations()
returns table (
  invitation_id uuid,
  school_name text,
  school_role text,
  class_name text,
  expires_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select i.id, s.name, i.school_role, c.name, i.expires_at
    from auth.users u
    join public.profiles p on p.id = u.id
    join public.school_invitations i on i.email = lower(u.email)
    join public.schools s on s.id = i.school_id and s.status = 'active'
    left join public.classrooms c on c.id = i.classroom_id
   where u.id = (select auth.uid())
     and u.email_confirmed_at is not null
     and i.status = 'pending'
     and i.expires_at > now()
     and i.school_role = p.role::text
   order by i.created_at;
$$;
alter function public.my_school_invitations() owner to postgres;
revoke all on function public.my_school_invitations() from public, anon, service_role;
grant execute on function public.my_school_invitations() to authenticated;

create or replace function public.respond_school_invitation(p_invitation_id uuid, p_accept boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_invite public.school_invitations%rowtype;
  v_school uuid;
  v_enrollment uuid;
begin
  select i.school_id into v_school
    from public.school_invitations i where i.id = p_invitation_id;

  -- School row first, like every other membership change.
  perform 1 from public.schools s where s.id = v_school and s.status = 'active' for update;

  -- Reuses the caller's own list, so address, role, expiry and status are all checked.
  if v_uid is null or p_accept is null or not exists (
    select 1 from public.my_school_invitations() m where m.invitation_id = p_invitation_id
  ) then
    raise exception 'invitation is not available';
  end if;

  select * into v_invite
    from public.school_invitations where id = p_invitation_id for update;

  update public.school_invitations
     set status = case when p_accept then 'accepted' else 'declined' end,
         responded_at = now()
   where id = p_invitation_id;

  if not p_accept then
    return;
  end if;

  -- The inviter must still be allowed to add members.
  if not exists (
    select 1 from public.school_memberships m
     where m.school_id = v_invite.school_id and m.user_id = v_invite.invited_by
       and m.status = 'active' and m.school_role in ('owner', 'admin')
  ) then
    raise exception 'invitation is not available';
  end if;

  if exists (
    select 1 from public.school_memberships m
     where m.school_id = v_invite.school_id and m.user_id = v_uid and m.status = 'suspended'
  ) then
    raise exception 'school membership is suspended';
  end if;

  if not exists (
    select 1 from public.school_memberships m
     where m.school_id = v_invite.school_id and m.user_id = v_uid and m.status = 'active'
  ) then
    insert into public.school_memberships (school_id, user_id, school_role, created_by)
    values (v_invite.school_id, v_uid, v_invite.school_role, v_invite.invited_by);
  end if;

  if v_invite.classroom_id is null or not exists (
    select 1 from public.classrooms c
     where c.id = v_invite.classroom_id and c.school_id = v_invite.school_id and c.archived_at is null
  ) then
    return;
  end if;

  insert into public.school_enrollments (school_id, classroom_id, student_id, created_by)
  values (v_invite.school_id, v_invite.classroom_id, v_uid, v_invite.invited_by)
  on conflict (school_id, classroom_id, student_id) where status = 'active' do nothing
  returning id into v_enrollment;

  if v_enrollment is not null then
    insert into public.school_enrollment_events
      (enrollment_id, school_id, classroom_id, student_id, actor_user_id, event_type)
    values
      (v_enrollment, v_invite.school_id, v_invite.classroom_id, v_uid, v_uid, 'enrolled');
  end if;

  perform set_config('nabta.school_enrollment', 'allowed', true);
  insert into public.classroom_memberships (classroom_id, student_id)
  values (v_invite.classroom_id, v_uid)
  on conflict (classroom_id, student_id) do nothing;
  perform set_config('nabta.school_enrollment', '', true);
end;
$$;
alter function public.respond_school_invitation(uuid, boolean) owner to postgres;
revoke all on function public.respond_school_invitation(uuid, boolean) from public, anon, service_role;
grant execute on function public.respond_school_invitation(uuid, boolean) to authenticated;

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
alter function public.school_audit_log(uuid, integer) owner to postgres;
revoke all on function public.school_audit_log(uuid, integer) from public, anon, service_role;
grant execute on function public.school_audit_log(uuid, integer) to authenticated;

commit;
