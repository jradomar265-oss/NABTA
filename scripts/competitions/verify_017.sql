-- Verification harness for migration 017 (class_students).
-- Runs inside ONE transaction and ROLLBACKs: no fixture data persists.
\set ON_ERROR_STOP on
\pset pager off

begin;

create temp table tr (id serial, name text, ok boolean, detail text);
grant all on tr to public;
grant all on sequence tr_id_seq to public;

create function pg_temp.chk(p_name text, p_ok boolean, p_detail text default '') returns void
language plpgsql as $$
begin
  insert into tr(name, ok, detail) values (p_name, coalesce(p_ok, false), p_detail);
  raise notice 'CHECK17|%|%|%', p_name, coalesce(p_ok,false), coalesce(p_detail,'');
end $$;

-- ---------- baselines ----------
create temp table pre_counts as
select (select count(*) from public.profiles)                profiles,
       (select count(*) from public.classroom_memberships) memberships,
       (select count(*) from public.classrooms)            classrooms,
       (select count(*) from public.competitions)          competitions,
       (select count(*) from public.competition_awards)    awards,
       (select count(*) from public.assessments)           assessments,
       (select count(*) from public.xp_transactions)       xp,
       (select count(*) from public.submissions)           submissions;

create temp table pre_policies as
select coalesce(string_agg(tablename || '.' || policyname, ',' order by tablename, policyname), '') as sig
from pg_policies where schemaname = 'public'
  and tablename in ('profiles','classroom_memberships','classrooms');

-- ---------- fixtures (postgres/owner; rolled back at the end) ----------
insert into auth.users (id, email) values
 ('a17a0000-0000-4000-8000-00000000000a','tA17@test.local'),
 ('b17b0000-0000-4000-8000-00000000000b','tB17@test.local'),
 ('51000000-0000-4000-8000-000000000001','s1@test.local'),
 ('51000000-0000-4000-8000-000000000002','s2@test.local'),
 ('51000000-0000-4000-8000-000000000003','s3@test.local')
on conflict (id) do nothing;

update public.profiles set display_name = 'Teacher A17', role = 'teacher' where id = 'a17a0000-0000-4000-8000-00000000000a';
update public.profiles set display_name = 'Teacher B17', role = 'teacher' where id = 'b17b0000-0000-4000-8000-00000000000b';
update public.profiles set display_name = 'Zed Student'   where id = '51000000-0000-4000-8000-000000000001';
update public.profiles set display_name = 'Amy Student'   where id = '51000000-0000-4000-8000-000000000002';
update public.profiles set display_name = 'Outside Student' where id = '51000000-0000-4000-8000-000000000003';

insert into public.classrooms (id, teacher_id, name) values
 ('a17c0000-0000-4000-8000-000000000001','a17a0000-0000-4000-8000-00000000000a','Class A17'),
 ('a17c0000-0000-4000-8000-000000000002','b17b0000-0000-4000-8000-00000000000b','Class B17')
on conflict (id) do nothing;

insert into public.classroom_memberships (classroom_id, student_id) values
 ('a17c0000-0000-4000-8000-000000000001','51000000-0000-4000-8000-000000000001'),
 ('a17c0000-0000-4000-8000-000000000001','51000000-0000-4000-8000-000000000002'),
 ('a17c0000-0000-4000-8000-000000000002','51000000-0000-4000-8000-000000000003'),
 -- a TEACHER membership row: proves role filtering (must never be returned)
 ('a17c0000-0000-4000-8000-000000000001','a17a0000-0000-4000-8000-00000000000a')
on conflict do nothing;

-- ---------- S1 authorized teacher ----------
set role authenticated;
set request.jwt.claims = '{"sub":"a17a0000-0000-4000-8000-00000000000a","role":"authenticated"}';

do $$ declare n int; names text; begin
  select count(*) into n from public.class_students('a17c0000-0000-4000-8000-000000000001');
  perform pg_temp.chk('S1 owner teacher gets exactly 2 students', n = 2, 'n=' || n);
  select string_agg(display_name, ',' order by display_name) into names
    from public.class_students('a17c0000-0000-4000-8000-000000000001');
  perform pg_temp.chk('S1b names are correct and sorted', names = 'Amy Student,Zed Student', names);
end $$;

-- ---------- S2 cross-classroom isolation ----------
reset role;
set role authenticated;
set request.jwt.claims = '{"sub":"b17b0000-0000-4000-8000-00000000000b","role":"authenticated"}';
do $$ begin
  begin
    perform public.class_students('a17c0000-0000-4000-8000-000000000001');
    perform pg_temp.chk('S2 other teacher rejected', false, 'call succeeded');
  exception when others then
    perform pg_temp.chk('S2 other teacher rejected', true, sqlerrm);
  end;
end $$;

-- ---------- S3 student access ----------
reset role;
set role authenticated;
set request.jwt.claims = '{"sub":"51000000-0000-4000-8000-000000000001","role":"authenticated"}';
do $$ begin
  begin
    perform public.class_students('a17c0000-0000-4000-8000-000000000001');
    perform pg_temp.chk('S3 student rejected', false, 'call succeeded');
  exception when others then
    perform pg_temp.chk('S3 student rejected', true, sqlerrm);
  end;
end $$;

-- ---------- S4 anonymous ----------
reset role;
set role anon;
set request.jwt.claims = '{"role":"anon"}';
do $$ begin
  begin
    perform public.class_students('a17c0000-0000-4000-8000-000000000001');
    perform pg_temp.chk('S4 anon denied', false, 'call succeeded');
  exception when insufficient_privilege then
    perform pg_temp.chk('S4 anon denied', true, 'insufficient_privilege');
  when others then
    perform pg_temp.chk('S4 anon denied', true, sqlerrm);
  end;
end $$;
reset role;

-- ---------- S5/S6 membership + role filtering (as owner teacher) ----------
set role authenticated;
set request.jwt.claims = '{"sub":"a17a0000-0000-4000-8000-00000000000a","role":"authenticated"}';
do $$ declare n int; has_outside int; has_teacher int; begin
  select count(*) into has_outside from public.class_students('a17c0000-0000-4000-8000-000000000001')
   where student_id = '51000000-0000-4000-8000-000000000003';
  perform pg_temp.chk('S5 non-member excluded', has_outside = 0, 'rows=' || has_outside);
  select count(*) into has_teacher from public.class_students('a17c0000-0000-4000-8000-000000000001')
   where student_id = 'a17a0000-0000-4000-8000-00000000000a';
  perform pg_temp.chk('S6 teacher membership excluded by role filter', has_teacher = 0, 'rows=' || has_teacher);
end $$;
reset role;

-- ---------- S7 minimal exposure: exactly two columns ----------
do $$ declare n int; begin
  select count(*) into n from information_schema.parameters
   where specific_schema = 'public' and specific_name like 'class_students%' and parameter_mode = 'OUT';
  perform pg_temp.chk('S7 exactly 2 output columns', n = 2, 'cols=' || n);
end $$;

-- ---------- S8 RLS preservation ----------
do $$ declare sig text; begin
  select coalesce(string_agg(tablename || '.' || policyname, ',' order by tablename, policyname), '') into sig
    from pg_policies where schemaname='public' and tablename in ('profiles','classroom_memberships','classrooms');
  perform pg_temp.chk('S8 RLS policies unchanged', sig = (select p.sig from pre_policies p), left(sig, 90));
end $$;

-- ---------- S9 migration 016 functions unchanged + grants ----------
do $$ declare n int; bad int; begin
  select count(*) into n from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
   where ns.nspname='public' and p.proname in ('create_competition_draft','update_competition_draft',
     'publish_competition','close_competition','rebuild_competition_results','award_competition_xp',
     'approve_competition_marks','void_competition_award','class_top10');
  perform pg_temp.chk('S9a nine 016 functions still present', n = 9, 'n=' || n);

  select count(*) into bad from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
   where ns.nspname='public' and p.proname in ('create_competition_draft','update_competition_draft',
     'publish_competition','close_competition','rebuild_competition_results','award_competition_xp',
     'approve_competition_marks','void_competition_award','class_top10') and not p.prosecdef;
  perform pg_temp.chk('S9b all 016 functions still SECURITY DEFINER', bad = 0, 'bad=' || bad);

  perform pg_temp.chk('S9c class_students is SECURITY DEFINER',
    (select prosecdef from pg_proc p join pg_namespace ns on ns.oid=p.pronamespace
      where ns.nspname='public' and p.proname='class_students'));
  perform pg_temp.chk('S9d class_students has fixed search_path',
    (select coalesce(array_to_string(p.proconfig,','),'-') from pg_proc p join pg_namespace ns on ns.oid=p.pronamespace
      where ns.nspname='public' and p.proname='class_students') = 'search_path=public, pg_temp');
  perform pg_temp.chk('S9e authenticated can execute',
    has_function_privilege('authenticated','public.class_students(uuid)','EXECUTE'));
  perform pg_temp.chk('S9f anon cannot execute',
    not has_function_privilege('anon','public.class_students(uuid)','EXECUTE'));
end $$;

-- ---------- S10 no pre-existing data modified ----------
do $$ declare d_comp int; d_awards int; d_assess int; d_xp int; d_subs int; begin
  select (select count(*) from public.competitions)       - (select competitions from pre_counts),
         (select count(*) from public.competition_awards)  - (select awards from pre_counts),
         (select count(*) from public.assessments)         - (select assessments from pre_counts),
         (select count(*) from public.xp_transactions)     - (select xp from pre_counts),
         (select count(*) from public.submissions)         - (select submissions from pre_counts)
    into d_comp, d_awards, d_assess, d_xp, d_subs;
  perform pg_temp.chk('S10a competitions unchanged', d_comp = 0, 'delta=' || d_comp);
  perform pg_temp.chk('S10b awards unchanged', d_awards = 0, 'delta=' || d_awards);
  perform pg_temp.chk('S10c assessments unchanged', d_assess = 0, 'delta=' || d_assess);
  perform pg_temp.chk('S10d xp_transactions unchanged', d_xp = 0, 'delta=' || d_xp);
  perform pg_temp.chk('S10e submissions unchanged', d_subs = 0, 'delta=' || d_subs);
end $$;

\echo
\echo ===FAILURES===
select name, ok, detail from tr where ok is not true order by id;
\echo ===SUMMARY===
select count(*) as total, count(*) filter (where ok) as passed, count(*) filter (where ok is not true) as failed from tr;

rollback;
