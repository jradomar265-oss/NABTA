-- Rollback for migration 052. Deletes recorded plans; memberships are untouched.
begin;

drop trigger if exists school_memberships_enforce_seats on public.school_memberships;
drop function if exists public.enforce_school_seats();
drop function if exists public.set_school_plan(uuid, text, integer, integer, timestamptz);
drop function if exists public.is_school_operator();
drop table if exists public.school_plans;

delete from supabase_migrations.schema_migrations
where version = '202611010052';

commit;
