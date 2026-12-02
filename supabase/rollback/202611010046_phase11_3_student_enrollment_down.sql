-- Phase 11.3 rollback. Destructive only to Phase 11.3 enrollment objects.
-- Classroom enrollment rows created through the school workflow are removed by
-- dropping the new tables; standalone classroom memberships are untouched.
begin;

drop trigger if exists school_memberships_revoke_access on public.school_memberships;
drop function if exists public.revoke_school_access_on_membership_change() cascade;
drop trigger if exists classroom_memberships_protect_school_delete on public.classroom_memberships;
drop trigger if exists classroom_memberships_protect_school_insert on public.classroom_memberships;
drop function if exists public.protect_school_classroom_membership_delete() cascade;
drop function if exists public.protect_school_classroom_membership() cascade;

drop function if exists public.list_school_students(uuid) cascade;
drop function if exists public.end_school_enrollment(uuid) cascade;
drop function if exists public.enroll_school_student(uuid, uuid, uuid) cascade;

drop table if exists public.school_enrollment_events cascade;
drop table if exists public.school_enrollments cascade;

delete from supabase_migrations.schema_migrations
where version = '202611010046';

commit;
