-- Rollback for migration 053. Deletes invitations; accepted memberships remain.
begin;

drop function if exists public.school_audit_log(uuid, integer);
drop function if exists public.respond_school_invitation(uuid, boolean);
drop function if exists public.my_school_invitations();
drop function if exists public.cancel_school_invitation(uuid);
drop function if exists public.create_school_invitations(uuid, text[], text, uuid);
drop table if exists public.school_invitations;

delete from supabase_migrations.schema_migrations
where version = '202611010053';

commit;
