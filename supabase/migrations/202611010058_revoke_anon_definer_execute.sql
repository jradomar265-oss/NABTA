-- Defence in depth: signed-out visitors (anon) may not call any security-definer function.
--
-- Found by scripts/verify/cloud-readonly.sql on the real project: 17 functions from the
-- early migrations kept PostgreSQL's default EXECUTE grant to PUBLIC. None was exploitable:
-- 11 are trigger functions (PostgreSQL refuses to call them directly), 3 are boolean helpers
-- that answer false without a user, and join_classroom_by_code, mark_lesson_studied and
-- submit_challenge refuse a caller without a student profile on their first line.
--
-- Signed-in users and the server keep exactly the access they had. Triggers still fire:
-- PostgreSQL checks EXECUTE on a trigger function only when the trigger is created.

do $$
declare
  f record;
begin
  for f in
    select p.oid::regprocedure as sig
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.prosecdef
       and has_function_privilege('anon', p.oid, 'execute')
  loop
    execute format('revoke execute on function %s from public, anon', f.sig);
    execute format('grant execute on function %s to authenticated, service_role', f.sig);
  end loop;
end $$;
