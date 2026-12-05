-- Phase 11.1 rollback / recovery rehearsal.
-- This script is intentionally destructive: it removes only Phase 11 school
-- foundation objects. It does not delete classroom, lesson, profile, or
-- learning rows. Back up and review before using it outside an isolated database.

begin;

-- Later Phase 11 migrations depend on these objects. In particular, 047 and 048
-- make core teacher policies depend on school_id: dropping the column with
-- CASCADE while they are applied would delete those policies.
do $$
begin
  if exists (
    select 1 from supabase_migrations.schema_migrations
     where version between '202611010045' and '202611010053'
  ) then
    raise exception 'roll back migrations 053 to 045, newest first, before 044';
  end if;
end;
$$;

drop policy if exists lesson_materials_storage_school_manager_select on storage.objects;
drop trigger if exists classrooms_validate_school_scope on public.classrooms;
drop trigger if exists lessons_validate_school_scope on public.lessons;

alter table public.classrooms drop column if exists school_id cascade;
alter table public.lessons drop column if exists school_id cascade;

drop function if exists public.validate_school_scoped_content() cascade;
drop function if exists public.activate_school_for_release(uuid) cascade;
drop function if exists public.change_school_membership(uuid, text, text, text) cascade;
drop function if exists public.create_school_membership(uuid, uuid, text) cascade;
drop function if exists public.create_school_with_owner(uuid) cascade;
drop function if exists public.request_school_provisioning(text, uuid) cascade;
drop function if exists public.reject_school_membership_event_mutation() cascade;
drop function if exists public.record_school_membership_event() cascade;
drop function if exists public.has_active_school_role(uuid, text[]) cascade;
drop function if exists public.current_school_role(uuid) cascade;

drop table if exists public.school_membership_events cascade;
drop table if exists public.school_memberships cascade;
drop table if exists public.school_provisioning_requests cascade;
drop table if exists public.school_provisioning_operators cascade;
drop table if exists public.schools cascade;

-- Restore the pre-Phase-11 legacy join behavior exactly as it existed before
-- migration 044. Standalone classrooms are the only valid target again.
create or replace function public.join_classroom_by_code(p_join_code text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  selected_classroom uuid;
begin
  if not exists (select 1 from public.profiles where id = auth.uid() and role = 'student') then
    raise exception 'Only student accounts can join a class';
  end if;

  select id into selected_classroom
  from public.classrooms
  where join_code = upper(trim(p_join_code));

  if selected_classroom is null then
    raise exception 'Class code not found';
  end if;

  insert into public.classroom_memberships (classroom_id, student_id)
  values (selected_classroom, auth.uid())
  on conflict do nothing;

  return selected_classroom;
end;
$$;

delete from supabase_migrations.schema_migrations
where version = '202611010044';

commit;
