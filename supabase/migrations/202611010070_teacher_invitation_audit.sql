-- Audit rows for teacher invitations sent again (src/app/actions/school-accounts.ts).
--
-- Account creation already leaves an audit row (the membership trigger). Re-sending an invitation
-- changed nothing in the database, so it left no trace. This adds one narrow function that a
-- school Owner or Admin may call after the server has re-sent an invitation.
--
-- Safety:
--   * additive only: one new function, no table, column, policy or data change;
--   * the caller must be an active Owner or Admin of the school (has_active_school_role);
--   * the subject must be a current (active or suspended) member of that same school;
--   * only two fixed event names are accepted; no free text from the caller reaches the log;
--   * the app works without this migration: a failed call is logged on the server and ignored.

create or replace function public.log_teacher_invitation_event(p_school_id uuid, p_user_id uuid, p_event text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.has_active_school_role(p_school_id, array['owner', 'admin']) then
    raise exception 'active school Owner or Admin required';
  end if;
  if p_event not in ('invitation_resent', 'existing_pending_reinvited') then
    raise exception 'unknown invitation event';
  end if;
  if not exists (
    select 1 from public.school_memberships m
    where m.school_id = p_school_id and m.user_id = p_user_id and m.status in ('active', 'suspended')
  ) then
    raise exception 'not a current member of this school';
  end if;
  perform public.log_school_event(
    p_school_id,
    case p_event when 'invitation_resent' then 'invitation sent again' else 'pending teacher invited again' end,
    null,
    p_user_id
  );
end;
$$;

alter function public.log_teacher_invitation_event(uuid, uuid, text) owner to postgres;
revoke all on function public.log_teacher_invitation_event(uuid, uuid, text) from public, anon, service_role;
grant execute on function public.log_teacher_invitation_event(uuid, uuid, text) to authenticated;
