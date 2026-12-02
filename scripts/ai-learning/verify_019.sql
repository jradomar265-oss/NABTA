-- =============================================================================
-- NABTA migration 019 — local verification harness (v2: atomic approval)
--   Table: public.lesson_contexts (+ agent_runs additive extension)
--
-- Single transaction, ROLLBACK at end: no fixture data persists.
-- Emits `CHECK19|name|ok|detail` NOTICE lines; prints a summary; rolls back.
--
-- Approval semantics under test: a SINGLE client update of status='approved'
--   (a) validates draft + generation_status='succeeded',
--   (b) rejects any client-supplied approved_by/approved_at/superseded_at,
--   (c) atomically supersedes the lesson's currently approved row inside the
--       same trigger transaction (preserving its approval audit trail),
--   (d) stamps the new row approved — exactly one approved row remains.
-- Client-driven supersede transitions are rejected.
--
-- Run AFTER migration 019 is applied:
--   docker exec -i supabase_db_Ai_Teacher_Agent psql -U postgres -d postgres \
--     -v ON_ERROR_STOP=1 -f - < scripts/ai-learning/verify_019.sql
-- =============================================================================
\set ON_ERROR_STOP on
\pset pager off

begin;

-- ---------------------------------------------------------------------------
-- Harness plumbing
-- ---------------------------------------------------------------------------
create temp table tr19 (id serial, name text, ok boolean, detail text);
grant all on tr19 to public;
grant all on sequence tr19_id_seq to public;

create function pg_temp.chk(p_name text, p_ok boolean, p_detail text default '') returns void
language plpgsql as $$
begin
  insert into tr19(name, ok, detail) values (p_name, coalesce(p_ok, false), coalesce(p_detail, ''));
  raise notice 'CHECK19|%|%|%', p_name, coalesce(p_ok, false), coalesce(p_detail, '');
end $$;

-- Executes p_sql and asserts it raises. When p_like is given, the error message
-- must contain it (case-insensitive).
create function pg_temp.expect_error(p_name text, p_sql text, p_like text default null) returns void
language plpgsql as $$
begin
  begin
    execute p_sql;
    perform pg_temp.chk(p_name, false, 'no error raised');
  exception when others then
    if p_like is null or sqlerrm ilike '%' || p_like || '%' then
      perform pg_temp.chk(p_name, true, 'raised: ' || left(sqlerrm, 110));
    else
      perform pg_temp.chk(p_name, false, 'wrong error: ' || left(sqlerrm, 110));
    end if;
  end;
end $$;

-- Executes a DML statement (e.g. an UPDATE that RLS silently filters) and asserts
-- that it affected zero rows. An unexpected exception is recorded as a failure.
create function pg_temp.expect_zero_rows(p_name text, p_sql text) returns void
language plpgsql as $$
declare n integer;
begin
  begin
    execute p_sql;
    get diagnostics n = row_count;
    perform pg_temp.chk(p_name, n = 0, 'rows=' || n);
  exception when others then
    perform pg_temp.chk(p_name, false, 'unexpected error: ' || left(sqlerrm, 110));
  end;
end $$;

grant execute on function pg_temp.chk(text, boolean, text) to public;
grant execute on function pg_temp.expect_error(text, text, text) to public;
grant execute on function pg_temp.expect_zero_rows(text, text) to public;

-- ---------------------------------------------------------------------------
-- Fixtures (as DB owner, inside the transaction; rolled back at the end)
--   teacher A owns lesson A / A2 / A3; teacher B owns lesson B; student A is
--   enrolled in teacher A's classroom so lesson A is "assigned" to them.
-- ---------------------------------------------------------------------------
insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at) values
  ('00000000-0000-0000-0000-000000000000','19aa0000-0000-4000-8000-000000000001','authenticated','authenticated','ctx-teachA@test.local', now(), now()),
  ('00000000-0000-0000-0000-000000000000','19bb0000-0000-4000-8000-000000000002','authenticated','authenticated','ctx-teachB@test.local', now(), now()),
  ('00000000-0000-0000-0000-000000000000','19cc0000-0000-4000-8000-000000000003','authenticated','authenticated','ctx-studA@test.local', now(), now());

update public.profiles set display_name = 'Teacher A 19', role = 'teacher'
 where id = '19aa0000-0000-4000-8000-000000000001';
update public.profiles set display_name = 'Teacher B 19', role = 'teacher'
 where id = '19bb0000-0000-4000-8000-000000000002';
update public.profiles set display_name = 'Student A 19'
 where id = '19cc0000-0000-4000-8000-000000000003';

insert into public.classrooms (id, teacher_id, name)
values ('19c1a550-0000-4000-8000-000000000004','19aa0000-0000-4000-8000-000000000001','Context Class 19');

insert into public.classroom_memberships (classroom_id, student_id)
values ('19c1a550-0000-4000-8000-000000000004','19cc0000-0000-4000-8000-000000000003');

insert into public.lessons (id, teacher_id, title, content) values
  ('191e5500-0000-4000-8000-000000000005','19aa0000-0000-4000-8000-000000000001','Lesson A 19','content a'),
  ('191e5500-0000-4000-8000-000000000006','19bb0000-0000-4000-8000-000000000002','Lesson B 19','content b'),
  ('191e5500-0000-4000-8000-000000000007','19aa0000-0000-4000-8000-000000000001','Lesson A2 19','content a2'),
  ('191e5500-0000-4000-8000-000000000008','19aa0000-0000-4000-8000-000000000001','Lesson A3 19','content a3');

insert into public.lesson_assignments (lesson_id, classroom_id) values
  ('191e5500-0000-4000-8000-000000000005','19c1a550-0000-4000-8000-000000000004');

-- agent_runs: one new-kind success (new columns set), one failure (new kind),
-- one teacher-B run (for the cross-teacher provenance test), one legacy row
-- without the new columns (proves the additive columns are nullable).
insert into public.agent_runs
  (id, teacher_id, lesson_id, kind, provider, model, status, duration_ms, input_chars, objective_count, repaired, prompt_version, schema_version)
values
  ('19a90000-0000-4000-8000-000000000009','19aa0000-0000-4000-8000-000000000001','191e5500-0000-4000-8000-000000000005','lesson_context_generation','mock','','succeeded',12,400,1,false,'ctx-prompt-v1','ctx-schema-v1'),
  ('19a90000-0000-4000-8000-00000000000a','19bb0000-0000-4000-8000-000000000002','191e5500-0000-4000-8000-000000000006','lesson_context_generation','mock','','succeeded',10,200,1,false,'ctx-prompt-v1','ctx-schema-v1'),
  ('19a90000-0000-4000-8000-00000000000b','19aa0000-0000-4000-8000-000000000001','191e5500-0000-4000-8000-000000000005','lesson_context_generation','mock','','failed',8,400,0,false,'ctx-prompt-v1','ctx-schema-v1');

insert into public.agent_runs
  (id, teacher_id, lesson_id, kind, provider, model, status, duration_ms, input_chars, objective_count, repaired)
values
  ('19a90000-0000-4000-8000-00000000000c','19aa0000-0000-4000-8000-000000000001','191e5500-0000-4000-8000-000000000005','lesson_analysis','mock','','succeeded',9,400,2,false);

-- ===========================================================================
-- A. Structure (as DB owner)
-- ===========================================================================
select pg_temp.chk('019.01 table exists',
  to_regclass('public.lesson_contexts') is not null, 'public.lesson_contexts');

select pg_temp.chk('019.02 all 18 columns present', (
  select count(*) from information_schema.columns
   where table_schema = 'public' and table_name = 'lesson_contexts'
     and column_name in ('id','lesson_id','teacher_id','version','generation_status','status',
                         'prompt_version','schema_version','provider','model','source_hash','context',
                         'agent_run_id','previous_context_id','approved_by','approved_at',
                         'superseded_at','created_at')
) = 18, 'id..created_at');

select pg_temp.chk('019.03 RLS enabled',
  (select relrowsecurity from pg_class where oid = 'public.lesson_contexts'::regclass), '');

select pg_temp.chk('019.04 five foreign keys', (
  select count(*) from pg_constraint
   where conrelid = 'public.lesson_contexts'::regclass and contype = 'f'
) = 5, 'lesson_id, teacher_id, agent_run_id, previous_context_id, approved_by');

select pg_temp.chk('019.05 lesson_id FK ON DELETE CASCADE', exists (
  select 1 from pg_constraint
   where conrelid = 'public.lesson_contexts'::regclass and contype = 'f'
     and pg_get_constraintdef(oid) like 'FOREIGN KEY (lesson_id)%ON DELETE CASCADE%'
), '');

select pg_temp.chk('019.06 teacher_id FK ON DELETE CASCADE', exists (
  select 1 from pg_constraint
   where conrelid = 'public.lesson_contexts'::regclass and contype = 'f'
     and pg_get_constraintdef(oid) like 'FOREIGN KEY (teacher_id)%ON DELETE CASCADE%'
), '');

select pg_temp.chk('019.07 agent_run_id FK ON DELETE SET NULL', exists (
  select 1 from pg_constraint
   where conrelid = 'public.lesson_contexts'::regclass and contype = 'f'
     and pg_get_constraintdef(oid) like 'FOREIGN KEY (agent_run_id)%ON DELETE SET NULL%'
), '');

select pg_temp.chk('019.08 previous_context_id FK ON DELETE SET NULL', exists (
  select 1 from pg_constraint
   where conrelid = 'public.lesson_contexts'::regclass and contype = 'f'
     and pg_get_constraintdef(oid) like 'FOREIGN KEY (previous_context_id)%ON DELETE SET NULL%'
), '');

select pg_temp.chk('019.09 approved_by FK ON DELETE SET NULL', exists (
  select 1 from pg_constraint
   where conrelid = 'public.lesson_contexts'::regclass and contype = 'f'
     and pg_get_constraintdef(oid) like 'FOREIGN KEY (approved_by)%ON DELETE SET NULL%'
), '');

select pg_temp.chk('019.10 UNIQUE (lesson_id, version)', exists (
  select 1 from pg_constraint
   where conrelid = 'public.lesson_contexts'::regclass and contype = 'u'
     and pg_get_constraintdef(oid) = 'UNIQUE (lesson_id, version)'
), '');

select pg_temp.chk('019.11 partial unique one-approved index', exists (
  select 1 from pg_indexes
   where schemaname = 'public' and indexname = 'lesson_contexts_one_approved_idx'
     and indexdef like 'CREATE UNIQUE INDEX%'
     and position('WHERE' in indexdef) > 0
     and position('approved' in indexdef) > 0
), 'lesson_contexts_one_approved_idx');

select pg_temp.chk('019.12 four secondary indexes', (
  select count(*) from pg_indexes
   where schemaname = 'public' and tablename = 'lesson_contexts'
     and indexname in ('lesson_contexts_lesson_version_idx','lesson_contexts_teacher_idx',
                       'lesson_contexts_status_idx','lesson_contexts_approved_by_idx')
) = 4, '');

select pg_temp.chk('019.13 check constraints present', (
  select count(*) from pg_constraint
   where conrelid = 'public.lesson_contexts'::regclass and contype = 'c'
     and conname in ('lesson_contexts_version_check','lesson_contexts_generation_status_check',
                     'lesson_contexts_status_check','lesson_contexts_context_object_check',
                     'lesson_contexts_lifecycle_check')
) = 5, '');

select pg_temp.chk('019.14 exactly two policies after migration 020', (
  select count(*) from pg_policies
   where schemaname = 'public' and tablename = 'lesson_contexts'
) = 2, '');

select pg_temp.chk('019.15 policy commands are SELECT/UPDATE after migration 020', (
  select array_agg(cmd order by cmd) from pg_policies
   where schemaname = 'public' and tablename = 'lesson_contexts'
) = array['SELECT','UPDATE'], '');

select pg_temp.chk('019.16 no DELETE/ALL policy; authenticated role only', not exists (
  select 1 from pg_policies
   where schemaname = 'public' and tablename = 'lesson_contexts'
     and (cmd in ('DELETE','ALL') or roles <> array['authenticated']::name[])
), '');

select pg_temp.chk('019.17 each policy is teacher/lesson scoped', (
  select count(*) from pg_policies
   where schemaname = 'public' and tablename = 'lesson_contexts'
     and coalesce(qual, with_check) like '%teacher_id%'
     and coalesce(qual, with_check) like '%lessons%'
) = 2, '');

select pg_temp.chk('019.18 lesson_contexts grants: SELECT+UPDATE only after 020',
  has_table_privilege('authenticated','public.lesson_contexts','SELECT')
  and has_table_privilege('authenticated','public.lesson_contexts','UPDATE')
  and not has_table_privilege('authenticated','public.lesson_contexts','INSERT')
  and not has_table_privilege('authenticated','public.lesson_contexts','DELETE'), '');

select pg_temp.chk('019.18b agent_runs grants: SELECT+INSERT only after 020',
  has_table_privilege('authenticated','public.agent_runs','SELECT')
  and has_table_privilege('authenticated','public.agent_runs','INSERT')
  and not has_table_privilege('authenticated','public.agent_runs','UPDATE')
  and not has_table_privilege('authenticated','public.agent_runs','DELETE'), '');

select pg_temp.chk('019.18c lesson_contexts INSERT policy dropped after 020', not exists (
  select 1 from pg_policies
   where schemaname = 'public' and tablename = 'lesson_contexts' and cmd = 'INSERT'
), '');

select pg_temp.chk('019.19 anon has no privilege',
  not has_table_privilege('anon','public.lesson_contexts','SELECT')
  and not has_table_privilege('anon','public.lesson_contexts','INSERT')
  and not has_table_privilege('anon','public.lesson_contexts','UPDATE')
  and not has_table_privilege('anon','public.lesson_contexts','DELETE'), '');

select pg_temp.chk('019.20 no PUBLIC grant on the table', not exists (
  select 1 from pg_class c, aclexplode(c.relacl) a
   where c.oid = 'public.lesson_contexts'::regclass and a.grantee = 0
), '');

select pg_temp.chk('019.21 trigger functions not executable by authenticated',
  not has_function_privilege('authenticated','public.lesson_contexts_insert_guard()','EXECUTE')
  and not has_function_privilege('authenticated','public.lesson_contexts_update_guard()','EXECUTE')
  and not has_function_privilege('authenticated','public.lesson_contexts_no_delete()','EXECUTE'), '');

select pg_temp.chk('019.22 trigger functions not executable by anon',
  not has_function_privilege('anon','public.lesson_contexts_insert_guard()','EXECUTE')
  and not has_function_privilege('anon','public.lesson_contexts_update_guard()','EXECUTE')
  and not has_function_privilege('anon','public.lesson_contexts_no_delete()','EXECUTE'), '');

select pg_temp.chk('019.23 three triggers installed', (
  select count(*) from pg_trigger
   where tgrelid = 'public.lesson_contexts'::regclass and not tgisinternal
     and tgname in ('lesson_contexts_insert_guard_trg','lesson_contexts_update_guard_trg',
                    'lesson_contexts_no_delete_trg')
) = 3, '');

select pg_temp.chk('019.24 agent_runs new columns nullable', (
  select count(*) from information_schema.columns
   where table_schema = 'public' and table_name = 'agent_runs'
     and column_name in ('prompt_version','schema_version') and is_nullable = 'YES'
) = 2, 'prompt_version, schema_version');

select pg_temp.chk('019.25 agent_runs kind allows lesson_context_generation', exists (
  select 1 from pg_constraint
   where conrelid = 'public.agent_runs'::regclass and conname = 'agent_runs_kind_check'
     and pg_get_constraintdef(oid) like '%lesson_context_generation%'
), '');

select pg_temp.chk('019.26 agent_runs keeps all previous kinds',
  (select pg_get_constraintdef(oid) from pg_constraint
    where conrelid = 'public.agent_runs'::regclass and conname = 'agent_runs_kind_check')
    like '%lesson_analysis%'
  and (select pg_get_constraintdef(oid) from pg_constraint
        where conrelid = 'public.agent_runs'::regclass and conname = 'agent_runs_kind_check')
    like '%challenge_generation%'
  and (select pg_get_constraintdef(oid) from pg_constraint
        where conrelid = 'public.agent_runs'::regclass and conname = 'agent_runs_kind_check')
    like '%learning_analysis%'
  and (select pg_get_constraintdef(oid) from pg_constraint
        where conrelid = 'public.agent_runs'::regclass and conname = 'agent_runs_kind_check')
    like '%intervention_generation%', '');

select pg_temp.chk('019.27 legacy agent_runs row accepted (nullable columns)', (
  select count(*) from public.agent_runs where id = '19a90000-0000-4000-8000-00000000000c'
) = 1, 'lesson_analysis row without prompt_version/schema_version');

select pg_temp.chk('019.28 new-kind agent_runs row accepted', (
  select count(*) from public.agent_runs
   where id = '19a90000-0000-4000-8000-000000000009'
     and kind = 'lesson_context_generation'
     and prompt_version = 'ctx-prompt-v1'
) = 1, '');

-- ===========================================================================
-- B. Teacher A — single-statement approval with automatic supersede
-- ===========================================================================
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"19aa0000-0000-4000-8000-000000000001","role":"authenticated"}';

reset role;
insert into public.lesson_contexts
  (id, lesson_id, teacher_id, version, generation_status, status, prompt_version, schema_version,
   provider, model, source_hash, context, agent_run_id)
values
  ('191e0000-0000-4000-8000-000000000101','191e5500-0000-4000-8000-000000000005',
   '19aa0000-0000-4000-8000-000000000001', 1, 'succeeded', 'draft',
   'ctx-prompt-v1','ctx-schema-v1','mock','','hash-a1',
   '{"overview":"lesson a v1","keyConcepts":["c1"]}'::jsonb,
   '19a90000-0000-4000-8000-000000000009');
set local role authenticated;

select pg_temp.chk('019.29 teacher A inserts version 1 (draft)', (
  select status = 'draft' and version = 1 and approved_by is null and approved_at is null
     and agent_run_id = '19a90000-0000-4000-8000-000000000009'
    from public.lesson_contexts where id = '191e0000-0000-4000-8000-000000000101'
), '');

reset role;
insert into public.lesson_contexts
  (id, lesson_id, teacher_id, version, generation_status, status, prompt_version, schema_version,
   provider, model, source_hash, context)
values
  ('191e0000-0000-4000-8000-000000000102','191e5500-0000-4000-8000-000000000005',
   '19aa0000-0000-4000-8000-000000000001', 2, 'succeeded', 'draft',
   'ctx-prompt-v1','ctx-schema-v1','mock','','hash-a2',
   '{"overview":"lesson a v2","keyConcepts":["c2"]}'::jsonb);
set local role authenticated;

select pg_temp.chk('019.30 teacher A inserts version 2 (draft)', (
  select status = 'draft' and version = 2 from public.lesson_contexts
   where id = '191e0000-0000-4000-8000-000000000102'
), '');

reset role;
select pg_temp.expect_error('019.31 duplicate version rejected', $q$
  insert into public.lesson_contexts
    (id, lesson_id, teacher_id, version, generation_status, status, prompt_version, schema_version,
     provider, model, source_hash, context)
  values
    ('191e0000-0000-4000-8000-0000000001ff','191e5500-0000-4000-8000-000000000005',
     '19aa0000-0000-4000-8000-000000000001', 2, 'succeeded', 'draft',
     'ctx-prompt-v1','ctx-schema-v1','mock','','hash-dup','{"overview":"dup"}'::jsonb)
$q$, 'next sequence');
set local role authenticated;

reset role;
select pg_temp.expect_error('019.32 version gap rejected', $q$
  insert into public.lesson_contexts
    (id, lesson_id, teacher_id, version, generation_status, status, prompt_version, schema_version,
     provider, model, source_hash, context)
  values
    ('191e0000-0000-4000-8000-0000000001fe','191e5500-0000-4000-8000-000000000005',
     '19aa0000-0000-4000-8000-000000000001', 6, 'succeeded', 'draft',
     'ctx-prompt-v1','ctx-schema-v1','mock','','hash-gap','{"overview":"gap"}'::jsonb)
$q$, 'next sequence');
set local role authenticated;

-- (a) Single-statement approval of v1: the trigger sets the audit metadata.
update public.lesson_contexts set status = 'approved'
 where id = '191e0000-0000-4000-8000-000000000101';

select pg_temp.chk('019.33 single-statement approval sets approved_by/approved_at', (
  select status = 'approved'
     and approved_by = '19aa0000-0000-4000-8000-000000000001'
     and approved_at is not null
     and superseded_at is null
    from public.lesson_contexts where id = '191e0000-0000-4000-8000-000000000101'
), '');

create temp table saved19 as
  select approved_by, approved_at
    from public.lesson_contexts where id = '191e0000-0000-4000-8000-000000000101';
grant select on saved19 to public;

-- (b) Approving v2 in ONE statement must automatically supersede v1.
update public.lesson_contexts set status = 'approved'
 where id = '191e0000-0000-4000-8000-000000000102';

select pg_temp.chk('019.34 single-statement approval of v2 succeeds', (
  select status = 'approved'
     and approved_by = '19aa0000-0000-4000-8000-000000000001'
     and approved_at is not null
    from public.lesson_contexts where id = '191e0000-0000-4000-8000-000000000102'
), '');

select pg_temp.chk('019.35 approving v2 automatically superseded v1', (
  select status = 'superseded' and superseded_at is not null
    from public.lesson_contexts where id = '191e0000-0000-4000-8000-000000000101'
), '');

select pg_temp.chk('019.36 automatic supersede preserved v1 approved_by/approved_at', (
  select lc.approved_by is not distinct from s.approved_by
     and lc.approved_at is not distinct from s.approved_at
    from public.lesson_contexts lc, saved19 s
   where lc.id = '191e0000-0000-4000-8000-000000000101'
), '');

select pg_temp.chk('019.37 exactly one approved context after automatic supersede', (
  select count(*) from public.lesson_contexts
   where lesson_id = '191e5500-0000-4000-8000-000000000005' and status = 'approved'
) = 1, '');

-- Failed generation row: can be recorded, can never be approved.
reset role;
insert into public.lesson_contexts
  (id, lesson_id, teacher_id, version, generation_status, status, prompt_version, schema_version,
   provider, model, source_hash, context, agent_run_id)
values
  ('191e0000-0000-4000-8000-000000000103','191e5500-0000-4000-8000-000000000005',
   '19aa0000-0000-4000-8000-000000000001', 3, 'failed', 'draft',
   'ctx-prompt-v1','ctx-schema-v1','mock','','hash-a3-failed',
   '{"overview":"failed generation"}'::jsonb,
   '19a90000-0000-4000-8000-00000000000b');
set local role authenticated;

select pg_temp.chk('019.38 failed generation row can be recorded', (
  select generation_status = 'failed' and status = 'draft'
    from public.lesson_contexts where id = '191e0000-0000-4000-8000-000000000103'
), '');

select pg_temp.expect_error('019.39 failed generation cannot be approved', $q$
  update public.lesson_contexts set status = 'approved'
   where id = '191e0000-0000-4000-8000-000000000103'
$q$, 'failed generation cannot be approved');

-- A succeeded draft after an approved version (for metadata / re-approval tests).
reset role;
insert into public.lesson_contexts
  (id, lesson_id, teacher_id, version, generation_status, status, prompt_version, schema_version,
   provider, model, source_hash, context)
values
  ('191e0000-0000-4000-8000-000000000104','191e5500-0000-4000-8000-000000000005',
   '19aa0000-0000-4000-8000-000000000001', 4, 'succeeded', 'draft',
   'ctx-prompt-v1','ctx-schema-v1','mock','','hash-a4',
   '{"overview":"lesson a v4"}'::jsonb);
set local role authenticated;

select pg_temp.chk('019.40 succeeded draft added while another version approved', (
  select status = 'draft' and version = 4 from public.lesson_contexts
   where id = '191e0000-0000-4000-8000-000000000104'
), '');

-- (c) Client-supplied approval metadata is still rejected, even in a single update.
select pg_temp.expect_error('019.41 client-approved_by rejected', $q$
  update public.lesson_contexts set status = 'approved',
         approved_by = '19aa0000-0000-4000-8000-000000000001'
   where id = '191e0000-0000-4000-8000-000000000104'
$q$, 'system-managed');

select pg_temp.expect_error('019.42 client-approved_at rejected', $q$
  update public.lesson_contexts set status = 'approved', approved_at = now()
   where id = '191e0000-0000-4000-8000-000000000104'
$q$, 'system-managed');

select pg_temp.expect_error('019.43 client-superseded_at rejected', $q$
  update public.lesson_contexts set status = 'approved', superseded_at = now()
   where id = '191e0000-0000-4000-8000-000000000104'
$q$, 'system-managed');

-- Immutable provenance/payload fields.
select pg_temp.expect_error('019.44 context update rejected', $q$
  update public.lesson_contexts set context = '{"overview":"tampered"}'::jsonb
   where id = '191e0000-0000-4000-8000-000000000103'
$q$, 'context is immutable');

select pg_temp.expect_error('019.45 teacher_id update rejected', $q$
  update public.lesson_contexts set teacher_id = '19bb0000-0000-4000-8000-000000000002'
   where id = '191e0000-0000-4000-8000-000000000103'
$q$, 'teacher_id is immutable');

select pg_temp.expect_error('019.46 version update rejected', $q$
  update public.lesson_contexts set version = 99
   where id = '191e0000-0000-4000-8000-000000000103'
$q$, 'version is immutable');

select pg_temp.expect_error('019.47 prompt_version update rejected', $q$
  update public.lesson_contexts set prompt_version = 'tampered'
   where id = '191e0000-0000-4000-8000-000000000103'
$q$, 'prompt_version is immutable');

select pg_temp.expect_error('019.48 approved row cannot go back to draft', $q$
  update public.lesson_contexts set status = 'draft'
   where id = '191e0000-0000-4000-8000-000000000102'
$q$, 'invalid status transition');

select pg_temp.expect_error('019.49 approved row payload edit rejected', $q$
  update public.lesson_contexts set context = '{"overview":"tampered v2"}'::jsonb
   where id = '191e0000-0000-4000-8000-000000000102'
$q$, 'context is immutable');

select pg_temp.expect_error('019.50 superseded row is terminal', $q$
  update public.lesson_contexts set status = 'approved'
   where id = '191e0000-0000-4000-8000-000000000101'
$q$, 'superseded');

-- (e) A second single-statement approval cannot end with two approved rows:
--     v4 replaces v2, and exactly one approved row remains.
update public.lesson_contexts set status = 'approved'
 where id = '191e0000-0000-4000-8000-000000000104';

select pg_temp.chk('019.51 repeat approval supersedes v2, exactly one approved', (
  select (select status from public.lesson_contexts where id = '191e0000-0000-4000-8000-000000000104') = 'approved'
     and (select status from public.lesson_contexts where id = '191e0000-0000-4000-8000-000000000102') = 'superseded'
     and (select count(*) from public.lesson_contexts
           where lesson_id = '191e5500-0000-4000-8000-000000000005' and status = 'approved') = 1
), '');

-- Client manual supersede is rejected (only approval may supersede).
select pg_temp.expect_error('019.52 manual supersede of approved rejected', $q$
  update public.lesson_contexts set status = 'superseded'
   where id = '191e0000-0000-4000-8000-000000000104'
$q$, 'manual supersede is not permitted');

-- Cross-teacher agent-run provenance is rejected (defensive check).
reset role;
select pg_temp.expect_error('019.53 agent run of another teacher rejected', $q$
  insert into public.lesson_contexts
    (id, lesson_id, teacher_id, version, generation_status, status, prompt_version, schema_version,
     provider, model, source_hash, context, agent_run_id)
  values
    ('191e0000-0000-4000-8000-000000000108','191e5500-0000-4000-8000-000000000005',
     '19aa0000-0000-4000-8000-000000000001', 5, 'succeeded', 'draft',
     'ctx-prompt-v1','ctx-schema-v1','mock','','hash-cross',
     '{"overview":"cross teacher run"}'::jsonb,
     '19a90000-0000-4000-8000-00000000000a')
$q$, 'different teacher');
set local role authenticated;

-- ===========================================================================
-- C. Previous-version links + manual supersede rejection (separate lessons)
-- ===========================================================================
reset role;
insert into public.lesson_contexts
  (id, lesson_id, teacher_id, version, generation_status, status, prompt_version, schema_version,
   provider, model, source_hash, context)
values
  ('191e0000-0000-4000-8000-000000000105','191e5500-0000-4000-8000-000000000007',
   '19aa0000-0000-4000-8000-000000000001', 1, 'succeeded', 'draft',
   'ctx-prompt-v1','ctx-schema-v1','mock','','hash-a2-v1','{"overview":"a2 v1"}'::jsonb);
set local role authenticated;

reset role;
insert into public.lesson_contexts
  (id, lesson_id, teacher_id, version, generation_status, status, prompt_version, schema_version,
   provider, model, source_hash, context, previous_context_id)
values
  ('191e0000-0000-4000-8000-000000000106','191e5500-0000-4000-8000-000000000007',
   '19aa0000-0000-4000-8000-000000000001', 2, 'succeeded', 'draft',
   'ctx-prompt-v1','ctx-schema-v1','mock','','hash-a2-v2','{"overview":"a2 v2"}'::jsonb,
   '191e0000-0000-4000-8000-000000000105');
set local role authenticated;

select pg_temp.chk('019.54 previous_context_id same lesson lower version accepted', (
  select previous_context_id = '191e0000-0000-4000-8000-000000000105'
    from public.lesson_contexts where id = '191e0000-0000-4000-8000-000000000106'
), '');

reset role;
select pg_temp.expect_error('019.55 previous_context_id of another lesson rejected', $q$
  insert into public.lesson_contexts
    (id, lesson_id, teacher_id, version, generation_status, status, prompt_version, schema_version,
     provider, model, source_hash, context, previous_context_id)
  values
    ('191e0000-0000-4000-8000-000000000107','191e5500-0000-4000-8000-000000000007',
     '19aa0000-0000-4000-8000-000000000001', 3, 'succeeded', 'draft',
     'ctx-prompt-v1','ctx-schema-v1','mock','','hash-a2-v3','{"overview":"a2 v3"}'::jsonb,
     '191e0000-0000-4000-8000-000000000101')
$q$, 'different lesson');
set local role authenticated;

-- Former "manual draft supersede" lifecycle assertion, updated to the new
-- semantics: clients may no longer supersede; only approval does.
select pg_temp.expect_error('019.56 manual draft supersede rejected', $q$
  update public.lesson_contexts set status = 'superseded'
   where id = '191e0000-0000-4000-8000-000000000105'
$q$, 'manual supersede is not permitted');

reset role;
insert into public.lesson_contexts
  (id, lesson_id, teacher_id, version, generation_status, status, prompt_version, schema_version,
   provider, model, source_hash, context)
values
  ('191e0000-0000-4000-8000-000000000109','191e5500-0000-4000-8000-000000000008',
   '19aa0000-0000-4000-8000-000000000001', 1, 'succeeded', 'draft',
   'ctx-prompt-v1','ctx-schema-v1','mock','','hash-a3-v1','{"overview":"a3 v1"}'::jsonb);
set local role authenticated;

-- Former "supersede without newer version rejected" assertion, updated: manual
-- supersede is now rejected for the same reason regardless of newer versions.
select pg_temp.expect_error('019.57 lone draft manual supersede rejected', $q$
  update public.lesson_contexts set status = 'superseded'
   where id = '191e0000-0000-4000-8000-000000000109'
$q$, 'manual supersede is not permitted');

-- ===========================================================================
-- D. Teacher B — denied on teacher A's lesson
-- ===========================================================================
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"19bb0000-0000-4000-8000-000000000002","role":"authenticated"}';

select pg_temp.chk('019.58 teacher B reads zero rows', (
  select count(*) from public.lesson_contexts
) = 0, '');

select pg_temp.expect_error('019.59 teacher B insert denied by revoked grant', $q$
  insert into public.lesson_contexts
    (id, lesson_id, teacher_id, version, generation_status, status, prompt_version, schema_version,
     provider, model, source_hash, context)
  values
    ('191e0000-0000-4000-8000-0000000001aa','191e5500-0000-4000-8000-000000000005',
     '19aa0000-0000-4000-8000-000000000001', 5, 'succeeded', 'draft',
     'ctx-prompt-v1','ctx-schema-v1','mock','','hash-intruder','{"overview":"intruder"}'::jsonb)
$q$, 'permission denied');

select pg_temp.expect_zero_rows('019.60 teacher B cannot approve teacher A context', $q$
  update public.lesson_contexts set status = 'approved'
   where id = '191e0000-0000-4000-8000-000000000104'
$q$);

-- ===========================================================================
-- E. Student — denied even though the lesson is assigned to their class
-- ===========================================================================
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"19cc0000-0000-4000-8000-000000000003","role":"authenticated"}';

select pg_temp.chk('019.61 student reads zero rows despite assignment', (
  select count(*) from public.lesson_contexts
) = 0, '');

select pg_temp.expect_error('019.62 student insert denied by revoked grant', $q$
  insert into public.lesson_contexts
    (id, lesson_id, teacher_id, version, generation_status, status, prompt_version, schema_version,
     provider, model, source_hash, context)
  values
    ('191e0000-0000-4000-8000-0000000001bb','191e5500-0000-4000-8000-000000000005',
     '19aa0000-0000-4000-8000-000000000001', 5, 'succeeded', 'draft',
     'ctx-prompt-v1','ctx-schema-v1','mock','','hash-student','{"overview":"student"}'::jsonb)
$q$, 'permission denied');

select pg_temp.expect_zero_rows('019.63 student cannot approve contexts', $q$
  update public.lesson_contexts set status = 'approved'
   where id = '191e0000-0000-4000-8000-000000000104'
$q$);

-- ===========================================================================
-- F. Anon — denied at the privilege layer
-- ===========================================================================
reset role;
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';

select pg_temp.expect_error('019.64 anon select denied', $q$
  select count(*) from public.lesson_contexts
$q$, 'permission denied');

select pg_temp.expect_error('019.65 anon insert denied', $q$
  insert into public.lesson_contexts
    (id, lesson_id, teacher_id, version, generation_status, status, prompt_version, schema_version,
     provider, model, source_hash, context)
  values
    ('191e0000-0000-4000-8000-0000000001cc','191e5500-0000-4000-8000-000000000005',
     '19aa0000-0000-4000-8000-000000000001', 6, 'succeeded', 'draft',
     'ctx-prompt-v1','ctx-schema-v1','mock','','hash-anon','{"overview":"anon"}'::jsonb)
$q$, 'permission denied');

-- ===========================================================================
-- G. DELETE — denied to clients, and rejected by the trigger for the owner
-- ===========================================================================
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"19aa0000-0000-4000-8000-000000000001","role":"authenticated"}';

select pg_temp.expect_error('019.66 delete denied to teacher (no DELETE grant)', $q$
  delete from public.lesson_contexts where id = '191e0000-0000-4000-8000-000000000103'
$q$, 'permission denied');

reset role;

select pg_temp.expect_error('019.67 delete rejected by append-only trigger', $q$
  delete from public.lesson_contexts where id = '191e0000-0000-4000-8000-000000000103'
$q$, 'cannot be deleted');

select pg_temp.chk('019.68 history intact after delete attempts', (
  select count(*) from public.lesson_contexts where lesson_id = '191e5500-0000-4000-8000-000000000005'
) = 4, 'v1..v4');

-- ===========================================================================
-- H. Summary
-- ===========================================================================
select 'CHECK19|SUMMARY|' || count(*) filter (where ok)::text || ' passed|'
       || count(*) filter (where not ok)::text || ' failed' as summary
  from tr19;

select name as failed_check, detail
  from tr19 where not ok order by id;

rollback;
