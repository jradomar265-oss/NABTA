-- Read-only security checks for the real Supabase project. Run with:
--   supabase db query --remote --read-only -f scripts/verify/cloud-readonly.sql
-- Every row returned is a finding; the last row is the summary.
with
no_rls as (
  select 'table without RLS' as finding, c.relname::text as object
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity
),
definer_no_path as (
  select 'security definer without search_path', p.proname::text
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.prosecdef
     and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) cfg where cfg like 'search_path=%')
),
anon_tables as (
  select 'anon can access table', table_name::text || ' (' || string_agg(privilege_type, ',') || ')'
    from information_schema.role_table_grants
   where table_schema = 'public' and grantee = 'anon'
   group by table_name
),
anon_functions as (
  select 'anon can execute definer function', p.proname::text
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.prosecdef and has_function_privilege('anon', p.oid, 'execute')
),
tautology as (
  select 'policy compares a column with itself', tablename || '.' || policyname
    from pg_policies
   where schemaname = 'public'
     and (coalesce(qual, '') ~ '(\m\w+\.\w+) = \1\M' or coalesce(with_check, '') ~ '(\m\w+\.\w+) = \1\M')
),
open_policies as (
  select 'policy open to everyone (true) on a non-catalog table', tablename || '.' || policyname
    from pg_policies
   where schemaname = 'public' and qual = 'true' and tablename not in ('school_plan_catalog')
     and 'authenticated' = any(roles) and cmd in ('SELECT', 'ALL')
),
catalog as (
  select 'plan catalog', plan || ': ' || max_teachers || '/' || max_classes || '/' || max_students_per_class || '/' || max_teachers_per_class || ' ' || array_to_string(features, ',')
    from public.school_plan_catalog
),
findings as (
  select * from no_rls union all select * from definer_no_path union all select * from anon_tables
  union all select * from anon_functions union all select * from tautology union all select * from open_policies
)
select * from findings
union all select * from catalog
union all select 'summary', (select count(*) from findings)::text || ' findings; '
  || (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r')::text || ' tables; '
  || (select count(*) from pg_policies where schemaname = 'public')::text || ' policies';
