-- =============================================================================
-- NABTA migration 020 — local verification harness (B1 signed provenance)
--   Single transaction, ROLLBACK at end: no fixture data persists.
--   Emits `CHECK20|name|ok|detail` NOTICE lines; prints a summary; rolls back.
--
-- Run AFTER migration 020 is applied:
--   docker exec -i supabase_db_Ai_Teacher_Agent psql -U postgres -d postgres \
--     -v ON_ERROR_STOP=1 -f - < scripts/ai-learning/verify_020.sql
-- =============================================================================
\set ON_ERROR_STOP on
\pset pager off

begin;

-- ---------------------------------------------------------------------------
-- Harness plumbing
-- ---------------------------------------------------------------------------
create temp table tr20 (id serial, name text, ok boolean, detail text);
grant all on tr20 to public;
grant all on sequence tr20_id_seq to public;

create function pg_temp.chk(p_name text, p_ok boolean, p_detail text default '') returns void
language plpgsql as $$
begin
  insert into tr20(name, ok, detail) values (p_name, coalesce(p_ok, false), coalesce(p_detail, ''));
  raise notice 'CHECK20|%|%|%', p_name, coalesce(p_ok, false), coalesce(p_detail, '');
end $$;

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

grant execute on function pg_temp.chk(text, boolean, text) to public;
grant execute on function pg_temp.expect_error(text, text, text) to public;

-- Canonical/SQL-side signer (exactly the frozen contract).
create function pg_temp.sign020(
  p_request_id uuid, p_issued bigint, p_expires bigint, p_teacher uuid, p_lesson uuid,
  p_agent_run uuid, p_provider text, p_model text, p_prompt text, p_schema text,
  p_source text, p_expected integer, p_previous uuid, p_status text, p_error text,
  p_context text
) returns text
language plpgsql as $$
declare
  v_secret text;
  v_canonical text;
begin
  select decrypted_secret into v_secret
    from vault.decrypted_secrets
   where name = 'lesson_context_provenance_hmac_v1'
   order by created_at desc limit 1;
  if v_secret is null then
    raise exception 'test signer: vault secret missing';
  end if;
  v_canonical :=
    'lcs1|' ||
    encode(extensions.digest('lcs1', 'sha256'), 'hex') || '|' ||
    encode(extensions.digest(p_request_id::text, 'sha256'), 'hex') || '|' ||
    encode(extensions.digest(p_issued::text, 'sha256'), 'hex') || '|' ||
    encode(extensions.digest(p_expires::text, 'sha256'), 'hex') || '|' ||
    encode(extensions.digest(p_teacher::text, 'sha256'), 'hex') || '|' ||
    encode(extensions.digest(p_lesson::text, 'sha256'), 'hex') || '|' ||
    encode(extensions.digest(p_agent_run::text, 'sha256'), 'hex') || '|' ||
    encode(extensions.digest(p_provider, 'sha256'), 'hex') || '|' ||
    encode(extensions.digest(p_model, 'sha256'), 'hex') || '|' ||
    encode(extensions.digest(p_prompt, 'sha256'), 'hex') || '|' ||
    encode(extensions.digest(p_schema, 'sha256'), 'hex') || '|' ||
    encode(extensions.digest(p_source, 'sha256'), 'hex') || '|' ||
    encode(extensions.digest(p_expected::text, 'sha256'), 'hex') || '|' ||
    encode(extensions.digest(coalesce(p_previous::text, ''), 'sha256'), 'hex') || '|' ||
    encode(extensions.digest(p_status, 'sha256'), 'hex') || '|' ||
    encode(extensions.digest(coalesce(p_error, ''), 'sha256'), 'hex') || '|' ||
    encode(extensions.digest(coalesce(p_context, ''), 'sha256'), 'hex');
  return encode(extensions.hmac(v_canonical, v_secret, 'sha256'), 'hex');
end $$;
grant execute on function pg_temp.sign020(
  uuid, bigint, bigint, uuid, uuid, uuid, text, text, text, text, text, integer, uuid, text, text, text
) to public;

create temp table payload20 (
  name text primary key,
  request_id uuid not null,
  issued bigint not null,
  expires bigint not null,
  teacher uuid not null,
  lesson uuid not null,
  agent_run uuid not null,
  provider text not null,
  model text not null,
  prompt text not null,
  schema text not null,
  source text not null,
  expected integer not null,
  previous uuid,
  status text not null,
  error text not null,
  context text not null,
  sig text not null
);
grant select on payload20 to public;

-- Convenience: register a signed payload.
create function pg_temp.add_payload(
  p_name text, p_request uuid, p_issued bigint, p_expires bigint, p_teacher uuid,
  p_lesson uuid, p_agent_run uuid, p_provider text, p_model text, p_prompt text,
  p_schema text, p_source text, p_expected integer, p_previous uuid, p_status text,
  p_error text, p_context text
) returns void
language plpgsql as $$
begin
  insert into payload20 values (
    p_name, p_request, p_issued, p_expires, p_teacher, p_lesson, p_agent_run,
    p_provider, p_model, p_prompt, p_schema, p_source, p_expected, p_previous,
    p_status, p_error, p_context,
    pg_temp.sign020(p_request, p_issued, p_expires, p_teacher, p_lesson, p_agent_run,
                    p_provider, p_model, p_prompt, p_schema, p_source, p_expected,
                    p_previous, p_status, p_error, p_context));
end $$;
grant execute on function pg_temp.add_payload(
  text, uuid, bigint, bigint, uuid, uuid, uuid, text, text, text, text, text, integer, uuid, text, text, text
) to public;

-- Call the RPC using a registered payload (optionally overriding individual args
-- via p_mode for the tamper matrix).
create function pg_temp.call_rpc(p_name text, p_mode text default 'exact') returns uuid
language plpgsql as $$
declare
  v_payload payload20;
  v_result uuid;
begin
  select * into v_payload from payload20 where name = p_name;
  if not found then raise exception 'unknown payload %', p_name; end if;
  select public.record_lesson_context_signed(
    case when p_mode = 'tamper_request' then gen_random_uuid() else v_payload.request_id end,
    case when p_mode = 'tamper_issued' then v_payload.issued - 1 else v_payload.issued end,
    case when p_mode = 'tamper_expires' then v_payload.expires + 1 else v_payload.expires end,
    case when p_mode = 'tamper_teacher' then '20bb0000-0000-4000-8000-000000000002'::uuid else v_payload.teacher end,
    case when p_mode = 'tamper_lesson' then '201e5500-0000-4000-8000-000000000007'::uuid else v_payload.lesson end,
    case when p_mode = 'tamper_agent_run' then gen_random_uuid() else v_payload.agent_run end,
    case when p_mode = 'tamper_provider' then (case when v_payload.provider = 'openai' then 'mock' else 'openai' end) else v_payload.provider end,
    case when p_mode = 'tamper_model' then v_payload.model || 'x' else v_payload.model end,
    case when p_mode = 'tamper_prompt' then v_payload.prompt || 'x' else v_payload.prompt end,
    case when p_mode = 'tamper_schema' then v_payload.schema || 'x' else v_payload.schema end,
    case when p_mode = 'tamper_source' then v_payload.source || 'x' else v_payload.source end,
    case when p_mode = 'tamper_expected' then v_payload.expected + 1 else v_payload.expected end,
    case when p_mode = 'tamper_previous' then (case when v_payload.previous is null then gen_random_uuid() else null end) else v_payload.previous end,
    case when p_mode = 'tamper_status' then (case when v_payload.status = 'succeeded' then 'failed' else 'succeeded' end) else v_payload.status end,
    case when p_mode = 'tamper_error' then v_payload.error || 'x' else v_payload.error end,
    case when p_mode = 'tamper_context' then v_payload.context || ' ' else v_payload.context end,
    case when p_mode = 'tamper_signature' then overlay(v_payload.sig placing (case when left(v_payload.sig,1)='0' then '1' else '0' end) from 1 for 1) else v_payload.sig end
  ) into v_result;
  return v_result;
end $$;

grant execute on function pg_temp.call_rpc(text, text) to public;

-- ---------------------------------------------------------------------------
-- Fixtures (owner path)
-- ---------------------------------------------------------------------------
insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at) values
  ('00000000-0000-0000-0000-000000000000','20aa0000-0000-4000-8000-000000000001','authenticated','authenticated','b1-teachA@test.local', now(), now()),
  ('00000000-0000-0000-0000-000000000000','20bb0000-0000-4000-8000-000000000002','authenticated','authenticated','b1-teachB@test.local', now(), now()),
  ('00000000-0000-0000-0000-000000000000','20cc0000-0000-4000-8000-000000000003','authenticated','authenticated','b1-studA@test.local', now(), now());
update public.profiles set display_name='B1 Teacher A', role='teacher' where id='20aa0000-0000-4000-8000-000000000001';
update public.profiles set display_name='B1 Teacher B', role='teacher' where id='20bb0000-0000-4000-8000-000000000002';
update public.profiles set display_name='B1 Student A' where id='20cc0000-0000-4000-8000-000000000003';

insert into public.classrooms (id, teacher_id, name)
values ('20c1a550-0000-4000-8000-000000000004','20aa0000-0000-4000-8000-000000000001','B1 Class');
insert into public.classroom_memberships (classroom_id, student_id)
values ('20c1a550-0000-4000-8000-000000000004','20cc0000-0000-4000-8000-000000000003');
insert into public.lessons (id, teacher_id, title, content) values
  ('201e5500-0000-4000-8000-000000000005','20aa0000-0000-4000-8000-000000000001','B1 Lesson A','content a'),
  ('201e5500-0000-4000-8000-000000000006','20aa0000-0000-4000-8000-000000000001','B1 Lesson B','content b'),
  ('201e5500-0000-4000-8000-000000000007','20bb0000-0000-4000-8000-000000000002','B1 Lesson C','content c');
insert into public.lesson_assignments (lesson_id, classroom_id)
values ('201e5500-0000-4000-8000-000000000005','20c1a550-0000-4000-8000-000000000004');

-- ===========================================================================
-- A. Structure, grants, policies (as DB owner)
-- ===========================================================================
select pg_temp.chk('020.01 receipts table exists',
  to_regclass('public.lesson_context_provenance_receipts') is not null, '');
select pg_temp.chk('020.02 receipts columns present', (
  select count(*) from information_schema.columns
   where table_schema='public' and table_name='lesson_context_provenance_receipts'
     and column_name in ('request_id','teacher_id','lesson_id','agent_run_id','context_id','status','issued_at','created_at')
) = 8, '');
select pg_temp.chk('020.03 receipts primary key on request_id', exists (
  select 1 from pg_constraint where conrelid='public.lesson_context_provenance_receipts'::regclass
    and contype='p' and pg_get_constraintdef(oid) = 'PRIMARY KEY (request_id)'), '');
select pg_temp.chk('020.04 receipts four foreign keys', (
  select count(*) from pg_constraint where conrelid='public.lesson_context_provenance_receipts'::regclass and contype='f'
) = 4, '');
select pg_temp.chk('020.05 receipts lesson index', exists (
  select 1 from pg_indexes where schemaname='public'
    and indexname='lesson_context_provenance_receipts_lesson_idx'), '');
select pg_temp.chk('020.06 receipts RLS enabled with no policies', (
  select relrowsecurity from pg_class where oid='public.lesson_context_provenance_receipts'::regclass
) and not exists (
  select 1 from pg_policies where schemaname='public' and tablename='lesson_context_provenance_receipts'), '');
select pg_temp.chk('020.07 receipts no client privileges',
  not has_table_privilege('authenticated','public.lesson_context_provenance_receipts','SELECT')
  and not has_table_privilege('authenticated','public.lesson_context_provenance_receipts','INSERT')
  and not has_table_privilege('anon','public.lesson_context_provenance_receipts','SELECT')
  and not exists (
    select 1 from pg_class c, aclexplode(c.relacl) a
     where c.oid='public.lesson_context_provenance_receipts'::regclass and a.grantee = 0), '');

select pg_temp.chk('020.08 ct_eq helper exists and behaves', (
  select public.lesson_context_provenance_ct_eq(
    'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa')
  and not public.lesson_context_provenance_ct_eq(
    'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaab')
  and not public.lesson_context_provenance_ct_eq(
    'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa')), '');
select pg_temp.chk('020.09 ct_eq not client-executable',
  not has_function_privilege('authenticated','public.lesson_context_provenance_ct_eq(text,text)','EXECUTE')
  and not has_function_privilege('anon','public.lesson_context_provenance_ct_eq(text,text)','EXECUTE'), '');

select pg_temp.chk('020.10 RPC signature exact', (
  select pg_get_function_identity_arguments(p.oid) from pg_proc p
   where p.oid = to_regprocedure('public.record_lesson_context_signed(uuid,bigint,bigint,uuid,uuid,uuid,text,text,text,text,text,integer,uuid,text,text,text,text)')
) = 'p_request_id uuid, p_issued_at_epoch bigint, p_expires_at_epoch bigint, p_teacher_id uuid, p_lesson_id uuid, p_agent_run_id uuid, p_provider text, p_model text, p_prompt_version text, p_schema_version text, p_source_hash text, p_expected_version integer, p_previous_context_id uuid, p_status text, p_error_message text, p_context_text text, p_signature text', '');
select pg_temp.chk('020.11 RPC security definer + pinned search_path', (
  select p.prosecdef and array_to_string(p.proconfig, ',') like '%search_path=public, extensions, pg_temp%'
    from pg_proc p where p.oid = to_regprocedure('public.record_lesson_context_signed(uuid,bigint,bigint,uuid,uuid,uuid,text,text,text,text,text,integer,uuid,text,text,text,text)')
), '');
select pg_temp.chk('020.12 RPC returns uuid and owner is postgres', (
  select pg_get_function_result(p.oid) = 'uuid' and pg_get_userbyid(p.proowner) = 'postgres'
    from pg_proc p where p.oid = to_regprocedure('public.record_lesson_context_signed(uuid,bigint,bigint,uuid,uuid,uuid,text,text,text,text,text,integer,uuid,text,text,text,text)')
), '');
select pg_temp.chk('020.13 RPC execute: authenticated yes, anon no',
  has_function_privilege('authenticated','public.record_lesson_context_signed(uuid,bigint,bigint,uuid,uuid,uuid,text,text,text,text,text,integer,uuid,text,text,text,text)','EXECUTE')
  and not has_function_privilege('anon','public.record_lesson_context_signed(uuid,bigint,bigint,uuid,uuid,uuid,text,text,text,text,text,integer,uuid,text,text,text,text)','EXECUTE'), '');

select pg_temp.chk('020.14 agent_runs grants SELECT+INSERT only',
  has_table_privilege('authenticated','public.agent_runs','SELECT')
  and has_table_privilege('authenticated','public.agent_runs','INSERT')
  and not has_table_privilege('authenticated','public.agent_runs','UPDATE')
  and not has_table_privilege('authenticated','public.agent_runs','DELETE'), '');
select pg_temp.chk('020.15 lesson_contexts grants SELECT+UPDATE only',
  has_table_privilege('authenticated','public.lesson_contexts','SELECT')
  and has_table_privilege('authenticated','public.lesson_contexts','UPDATE')
  and not has_table_privilege('authenticated','public.lesson_contexts','INSERT')
  and not has_table_privilege('authenticated','public.lesson_contexts','DELETE'), '');
select pg_temp.chk('020.16 agent_runs INSERT policy excludes signed kind', exists (
  select 1 from pg_policies where schemaname='public' and tablename='agent_runs' and cmd='INSERT'
    and with_check like '%lesson_context_generation%'
    and with_check like '%<>%'
), '');
select pg_temp.chk('020.17 lesson_contexts has no INSERT policy', not exists (
  select 1 from pg_policies where schemaname='public' and tablename='lesson_contexts' and cmd='INSERT'
), '');
select pg_temp.chk('020.18 lesson_contexts policies are SELECT+UPDATE only', (
  select array_agg(cmd order by cmd) from pg_policies
   where schemaname='public' and tablename='lesson_contexts'
) = array['SELECT','UPDATE'], '');

-- ===========================================================================
-- B. Vault secret (temporary, inside this transaction only)
-- ===========================================================================
select pg_temp.chk('020.19 vault secret absent before test', (
  select count(*) from vault.decrypted_secrets where name='lesson_context_provenance_hmac_v1'
) = 0, '');
select vault.create_secret(
  'b1-rehearsal-hmac-secret-0123456789abcdef0123456789abcdef',
  'lesson_context_provenance_hmac_v1',
  'B1 verify_020 temporary secret (rolled back)',
  null);
select pg_temp.chk('020.20 temporary vault secret readable', (
  select count(*) from vault.decrypted_secrets where name='lesson_context_provenance_hmac_v1'
) = 1, '');

-- Register signed payloads (issued/expires relative to now).
do $$
declare
  v_now bigint := extract(epoch from clock_timestamp())::bigint;
  ta uuid := '20aa0000-0000-4000-8000-000000000001';
  tb uuid := '20bb0000-0000-4000-8000-000000000002';
  l1 uuid := '201e5500-0000-4000-8000-000000000005';
  l2 uuid := '201e5500-0000-4000-8000-000000000006';
  l3 uuid := '201e5500-0000-4000-8000-000000000007';
begin
  perform pg_temp.add_payload('ok1',
    '21a00000-0000-4000-8000-000000000001', v_now - 5, v_now + 300, ta, l1,
    '21b00000-0000-4000-8000-000000000001', 'openai', 'gpt-test', 'lcs-prompt-v1', 'lcs-schema-1',
    'source-hash-1', 1, null, 'succeeded', '', '{' || '"overview":"valid context"' || '}');
  perform pg_temp.add_payload('base2',
    '21a00000-0000-4000-8000-000000000002', v_now - 5, v_now + 300, ta, l2,
    '21b00000-0000-4000-8000-000000000002', 'openai', 'gpt-test', 'lcs-prompt-v1', 'lcs-schema-1',
    'source-hash-2', 1, null, 'succeeded', '', '{' || '"overview":"tamper base"' || '}');
  perform pg_temp.add_payload('expired',
    '21a00000-0000-4000-8000-000000000003', v_now - 200, v_now - 10, ta, l2,
    '21b00000-0000-4000-8000-000000000003', 'openai', 'gpt-test', 'lcs-prompt-v1', 'lcs-schema-1',
    'source-hash-3', 1, null, 'succeeded', '', '{' || '"overview":"expired"' || '}');
  perform pg_temp.add_payload('future',
    '21a00000-0000-4000-8000-000000000004', v_now + 200, v_now + 400, ta, l2,
    '21b00000-0000-4000-8000-000000000004', 'openai', 'gpt-test', 'lcs-prompt-v1', 'lcs-schema-1',
    'source-hash-4', 1, null, 'succeeded', '', '{' || '"overview":"future"' || '}');
  perform pg_temp.add_payload('window',
    '21a00000-0000-4000-8000-000000000005', v_now - 20, v_now + 1000, ta, l2,
    '21b00000-0000-4000-8000-000000000005', 'openai', 'gpt-test', 'lcs-prompt-v1', 'lcs-schema-1',
    'source-hash-5', 1, null, 'succeeded', '', '{' || '"overview":"window"' || '}');
  perform pg_temp.add_payload('failed1',
    '21a00000-0000-4000-8000-000000000006', v_now - 5, v_now + 300, ta, l2,
    '21b00000-0000-4000-8000-000000000006', 'openai', 'gpt-test', 'lcs-prompt-v1', 'lcs-schema-1',
    'source-hash-6', 1, null, 'failed', 'provider timeout', '');
  perform pg_temp.add_payload('failed_cfg',
    '21a00000-0000-4000-8000-000000000010', v_now - 5, v_now + 300, ta, l2,
    '21b00000-0000-4000-8000-000000000010', 'unconfigured', '', 'lcs-prompt-v1', 'lcs-schema-1',
    'source-hash-10', 1, null, 'failed', 'provider configuration: missing', '');
  perform pg_temp.add_payload('teacherB_on_A',
    '21a00000-0000-4000-8000-000000000007', v_now - 5, v_now + 300, tb, l1,
    '21b00000-0000-4000-8000-000000000007', 'openai', 'gpt-test', 'lcs-prompt-v1', 'lcs-schema-1',
    'source-hash-7', 1, null, 'succeeded', '', '{' || '"overview":"other teacher"' || '}');
end $$;

-- ===========================================================================
-- C. Success path (teacher A, authenticated) — atomic run+context+receipt
-- ===========================================================================
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"20aa0000-0000-4000-8000-000000000001","role":"authenticated"}';

select pg_temp.chk('020.21 valid signed request succeeds', (
  select pg_temp.call_rpc('ok1') is not null
), '');
select pg_temp.chk('020.22 audit row created with explicit id/kind/status', (
  select count(*) from public.agent_runs
   where id='21b00000-0000-4000-8000-000000000001'
     and teacher_id='20aa0000-0000-4000-8000-000000000001'
     and lesson_id='201e5500-0000-4000-8000-000000000005'
     and kind='lesson_context_generation' and status='succeeded'
     and provider='openai' and model='gpt-test'
     and prompt_version='lcs-prompt-v1' and schema_version='lcs-schema-1'
) = 1, '');
select pg_temp.chk('020.23 context row created as draft v1 linked to run', (
  select count(*) from public.lesson_contexts
   where lesson_id='201e5500-0000-4000-8000-000000000005' and version=1 and status='draft'
     and generation_status='succeeded' and provider='openai' and model='gpt-test'
     and prompt_version='lcs-prompt-v1' and schema_version='lcs-schema-1'
     and source_hash='source-hash-1'
     and agent_run_id='21b00000-0000-4000-8000-000000000001'
     and previous_context_id is null
     and context = ('{' || '"overview":"valid context"' || '}')::jsonb
) = 1, '');
select pg_temp.expect_error('020.24b receipts are not client-readable',
  'select count(*) from public.lesson_context_provenance_receipts', 'permission denied');
reset role;
select pg_temp.chk('020.24 receipt created (succeeded, linked context)', (
  select count(*) from public.lesson_context_provenance_receipts
   where request_id='21a00000-0000-4000-8000-000000000001'
     and teacher_id='20aa0000-0000-4000-8000-000000000001'
     and lesson_id='201e5500-0000-4000-8000-000000000005'
     and agent_run_id='21b00000-0000-4000-8000-000000000001'
     and status='succeeded' and context_id is not null
) = 1, '');
set local role authenticated;
set local request.jwt.claims = '{"sub":"20aa0000-0000-4000-8000-000000000001","role":"authenticated"}';

-- ===========================================================================
-- D. Tamper matrix — every signed field rejected
-- ===========================================================================
select pg_temp.expect_error('020.25 tampered context rejected', 'select pg_temp.call_rpc(''base2'', ''tamper_context'')', 'invalid provenance signature');
select pg_temp.expect_error('020.26 tampered provider rejected', 'select pg_temp.call_rpc(''base2'', ''tamper_provider'')', 'invalid provenance signature');
select pg_temp.expect_error('020.27 tampered model rejected', 'select pg_temp.call_rpc(''base2'', ''tamper_model'')', 'invalid provenance signature');
select pg_temp.expect_error('020.28 tampered prompt_version rejected', 'select pg_temp.call_rpc(''base2'', ''tamper_prompt'')', 'invalid provenance signature');
select pg_temp.expect_error('020.29 tampered schema_version rejected', 'select pg_temp.call_rpc(''base2'', ''tamper_schema'')', 'invalid provenance signature');
select pg_temp.expect_error('020.30 tampered source_hash rejected', 'select pg_temp.call_rpc(''base2'', ''tamper_source'')', 'invalid provenance signature');
select pg_temp.expect_error('020.31 tampered agent_run_id rejected', 'select pg_temp.call_rpc(''base2'', ''tamper_agent_run'')', 'invalid provenance signature');
select pg_temp.expect_error('020.32 tampered request_id rejected', 'select pg_temp.call_rpc(''base2'', ''tamper_request'')', 'invalid provenance signature');
select pg_temp.expect_error('020.33 tampered issued_at rejected', 'select pg_temp.call_rpc(''base2'', ''tamper_issued'')', 'invalid provenance signature');
select pg_temp.expect_error('020.34 tampered expires_at rejected', 'select pg_temp.call_rpc(''base2'', ''tamper_expires'')', 'invalid provenance signature');
select pg_temp.expect_error('020.35 tampered expected_version rejected', 'select pg_temp.call_rpc(''base2'', ''tamper_expected'')', 'invalid provenance signature');
select pg_temp.expect_error('020.36 tampered previous_context_id rejected', 'select pg_temp.call_rpc(''base2'', ''tamper_previous'')', 'invalid provenance signature');
select pg_temp.expect_error('020.37 tampered status rejected', 'select pg_temp.call_rpc(''base2'', ''tamper_status'')', null);
select pg_temp.expect_error('020.38 tampered error_message rejected', 'select pg_temp.call_rpc(''base2'', ''tamper_error'')', 'invalid provenance signature');
select pg_temp.expect_error('020.39 tampered signature rejected', 'select pg_temp.call_rpc(''base2'', ''tamper_signature'')', 'invalid provenance signature');
select pg_temp.expect_error('020.40 tampered teacher rejected', 'select pg_temp.call_rpc(''base2'', ''tamper_teacher'')', null);
select pg_temp.expect_error('020.41 tampered lesson rejected', 'select pg_temp.call_rpc(''base2'', ''tamper_lesson'')', null);

-- ===========================================================================
-- E. Window / replay / missing secret
-- ===========================================================================
select pg_temp.expect_error('020.42 expired signature rejected', 'select pg_temp.call_rpc(''expired'')', 'signature expired');
select pg_temp.expect_error('020.43 future issued_at rejected', 'select pg_temp.call_rpc(''future'')', 'issued_at is in the future');
select pg_temp.expect_error('020.44 oversized window rejected', 'select pg_temp.call_rpc(''window'')', 'validity window');
select pg_temp.expect_error('020.45 replay rejected', 'select pg_temp.call_rpc(''ok1'')', 'request already used');

reset role;
delete from vault.secrets where name='lesson_context_provenance_hmac_v1';
select pg_temp.chk('020.46 vault secret removed for fail-closed test', (
  select count(*) from vault.decrypted_secrets where name='lesson_context_provenance_hmac_v1'
) = 0, '');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"20aa0000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select pg_temp.expect_error('020.47 missing vault secret fails closed', 'select pg_temp.call_rpc(''base2'')', 'signing key not configured');
reset role;
select vault.create_secret(
  'b1-rehearsal-hmac-secret-0123456789abcdef0123456789abcdef',
  'lesson_context_provenance_hmac_v1',
  'B1 verify_020 temporary secret (rolled back)',
  null);
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"20aa0000-0000-4000-8000-000000000001","role":"authenticated"}', true);

-- ===========================================================================
-- F. Failed-status path: audit only, no context, no approvable row
-- ===========================================================================
select pg_temp.chk('020.48 failed signed request returns agent-run id', (
  pg_temp.call_rpc('failed1') = '21b00000-0000-4000-8000-000000000006'::uuid
), '');
select pg_temp.chk('020.49 failed audit row created (status failed, error left 400)', (
  select count(*) from public.agent_runs
   where id='21b00000-0000-4000-8000-000000000006' and status='failed'
     and kind='lesson_context_generation' and error_message='provider timeout'
) = 1, '');
select pg_temp.chk('020.50 failed request creates no context row', (
  select count(*) from public.lesson_contexts
   where agent_run_id='21b00000-0000-4000-8000-000000000006'
) = 0, '');
reset role;
select pg_temp.chk('020.51 failed receipt has null context id', (
  select count(*) from public.lesson_context_provenance_receipts
   where request_id='21a00000-0000-4000-8000-000000000006' and status='failed' and context_id is null
) = 1, '');
set local role authenticated;
set local request.jwt.claims = '{"sub":"20aa0000-0000-4000-8000-000000000001","role":"authenticated"}';

-- Provider-configuration failures are audited as provider='unconfigured' (failed
-- only; a successful generation can never use that provider value).
select pg_temp.chk('020.51b unconfigured-provider failed request audited', (
  pg_temp.call_rpc('failed_cfg') = '21b00000-0000-4000-8000-000000000010'::uuid
), '');
select pg_temp.chk('020.51c unconfigured failed audit stored honestly', (
  select count(*) from public.agent_runs
   where id='21b00000-0000-4000-8000-000000000010' and status='failed'
     and provider='unconfigured' and kind='lesson_context_generation'
     and error_message='provider configuration: missing'
) = 1, '');
select pg_temp.chk('020.51d unconfigured failed request creates no context', (
  select count(*) from public.lesson_contexts
   where agent_run_id='21b00000-0000-4000-8000-000000000010'
) = 0, '');

-- ===========================================================================
-- G. Unauthorized callers
-- ===========================================================================
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"20cc0000-0000-4000-8000-000000000003","role":"authenticated"}', true);
select pg_temp.expect_error('020.52 student cannot call signed RPC', 'select pg_temp.call_rpc(''teacherB_on_A'')', null);
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"20bb0000-0000-4000-8000-000000000002","role":"authenticated"}', true);
select pg_temp.expect_error('020.53 other teacher cannot write teacher A lesson', 'select pg_temp.call_rpc(''teacherB_on_A'')', null);
reset role;
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select pg_temp.expect_error('020.54 anon cannot execute signed RPC',
  'select public.record_lesson_context_signed(null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null)', 'permission denied');
reset role;

-- ===========================================================================
-- H. Direct client write denials + other-writer preservation
-- ===========================================================================
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"20aa0000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select pg_temp.expect_error('020.55 direct lesson_contexts INSERT denied',
  'insert into public.lesson_contexts (lesson_id,teacher_id,version,generation_status,status,prompt_version,schema_version,provider,model,source_hash,context) values (''201e5500-0000-4000-8000-000000000006'',''20aa0000-0000-4000-8000-000000000001'',1,''succeeded'',''draft'',''p'',''s'',''openai'',''m'',''h'', ''{}''::jsonb)', 'permission denied');
select pg_temp.expect_error('020.56 direct agent_runs UPDATE denied',
  'update public.agent_runs set provider = ''x'' where id = ''21b00000-0000-4000-8000-000000000001''', 'permission denied');
select pg_temp.expect_error('020.57 direct agent_runs DELETE denied',
  'delete from public.agent_runs where id = ''21b00000-0000-4000-8000-000000000001''', 'permission denied');
select pg_temp.expect_error('020.58 direct generation-kind agent_runs INSERT denied',
  'insert into public.agent_runs (id,teacher_id,lesson_id,kind,provider,model,status) values (''21b00000-0000-4000-8000-0000000000ff'',''20aa0000-0000-4000-8000-000000000001'',''201e5500-0000-4000-8000-000000000005'',''lesson_context_generation'',''openai'',''m'',''succeeded'')', 'row-level security');
do $$ declare v uuid; begin
  insert into public.agent_runs (id,teacher_id,lesson_id,kind,provider,model,status)
  values ('21b00000-0000-4000-8000-0000000000aa','20aa0000-0000-4000-8000-000000000001',
          '201e5500-0000-4000-8000-000000000005','lesson_analysis','mock','mock','succeeded')
  returning id into v;
  perform pg_temp.chk('020.59 other AI writer kind still insertable', v = '21b00000-0000-4000-8000-0000000000aa'::uuid, '');
end $$;

-- ===========================================================================
-- I. Approval still works; one-approved/atomic supersede preserved
-- ===========================================================================
update public.lesson_contexts set status='approved'
 where lesson_id='201e5500-0000-4000-8000-000000000005' and version=1;
select pg_temp.chk('020.60 approval update still works (approved_by/at set)', (
  select count(*) from public.lesson_contexts
   where lesson_id='201e5500-0000-4000-8000-000000000005' and version=1 and status='approved'
     and approved_by='20aa0000-0000-4000-8000-000000000001' and approved_at is not null
) = 1, '');

-- Register a v2-signed payload for the same lesson and approve it: v1 must be
-- superseded atomically with its approval metadata preserved.
reset role;
do $$
declare
  v_now bigint := extract(epoch from clock_timestamp())::bigint;
  v_prev uuid;
begin
  select id into v_prev from public.lesson_contexts
   where lesson_id='201e5500-0000-4000-8000-000000000005' and version=1;
  perform pg_temp.add_payload('ok2',
    '21a00000-0000-4000-8000-000000000008', v_now - 5, v_now + 300,
    '20aa0000-0000-4000-8000-000000000001', '201e5500-0000-4000-8000-000000000005',
    '21b00000-0000-4000-8000-000000000008', 'openai', 'gpt-test', 'lcs-prompt-v1',
    'lcs-schema-1', 'source-hash-8', 2, v_prev, 'succeeded', '',
    '{' || '"overview":"valid context v2"' || '}');
end $$;
set local role authenticated;
set local request.jwt.claims = '{"sub":"20aa0000-0000-4000-8000-000000000001","role":"authenticated"}';
select pg_temp.chk('020.61 signed v2 accepted (expected version/previous bound)', (
  pg_temp.call_rpc('ok2') is not null
), '');
update public.lesson_contexts set status='approved'
 where lesson_id='201e5500-0000-4000-8000-000000000005' and version=2;
select pg_temp.chk('020.62 one approved; v1 superseded with metadata preserved', (
  select (select count(*) from public.lesson_contexts
           where lesson_id='201e5500-0000-4000-8000-000000000005' and status='approved') = 1
     and (select status from public.lesson_contexts
           where lesson_id='201e5500-0000-4000-8000-000000000005' and version=1) = 'superseded'
     and (select approved_by is not null and approved_at is not null
            from public.lesson_contexts
           where lesson_id='201e5500-0000-4000-8000-000000000005' and version=1)
), '');

-- Student read isolation (lesson context rows remain teacher-only).
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"20cc0000-0000-4000-8000-000000000003","role":"authenticated"}', true);
select pg_temp.chk('020.63 student reads no lesson contexts', (
  select count(*) from public.lesson_contexts
) = 0, '');
reset role;

-- Cross-language canonical/HMAC test vector (independently computed with Python
-- hmac/hashlib): proves the SQL verifier matches the frozen contract byte-for-byte.
select pg_temp.chk('020.64 canonical test vector matches independent HMAC (cross-language)', (
  pg_temp.sign020(
    '21a00000-0000-4000-8000-0000000000ff'::uuid, 1700000000, 1700000300,
    '20aa0000-0000-4000-8000-000000000001'::uuid, '201e5500-0000-4000-8000-000000000005'::uuid,
    '21b00000-0000-4000-8000-0000000000ff'::uuid, 'openai', 'gpt-test', 'p1', 's1', 'src1',
    1, null, 'succeeded', '', '{' || '"overview":"vector"' || '}')
) = 'c919c2ca297b555632c98245ee67c6193a8007c26348e3443ee0ffe1154b0413', '');

-- ===========================================================================
-- J. Summary + rollback
-- ===========================================================================
select 'CHECK20|SUMMARY|' || count(*) filter (where ok)::text || ' passed|'
       || count(*) filter (where not ok)::text || ' failed' as summary
  from tr20;
select name as failed_check, detail from tr20 where not ok order by id;

rollback;

-- Post-rollback checks (non-persistent verification)
select 'POST_ROLLBACK' as k,
  (select count(*) from public.lesson_context_provenance_receipts)::text as receipts,
  (select count(*) from public.lesson_contexts)::text as contexts,
  (select count(*) from public.agent_runs where teacher_id in ('20aa0000-0000-4000-8000-000000000001','20bb0000-0000-4000-8000-000000000002'))::text as fixture_runs,
  (select count(*) from vault.decrypted_secrets where name='lesson_context_provenance_hmac_v1')::text as temp_secrets;
