-- =============================================================================
-- NABTA — migration 020: signed provenance for lesson-context generation (B1)
-- =============================================================================
--
-- Purpose
--   Close the proven provenance-forgery/audit-deletion gap by removing the
--   client write paths for AI provenance and by making the ONLY way to create a
--   `lesson_contexts` row a narrow, HMAC-signed SECURITY DEFINER RPC that:
--     * independently derives identity/ownership from auth.uid() + lessons,
--     * verifies an HMAC-SHA256 signature (key from Supabase Vault) over a frozen
--       canonical serialisation of every provenance field,
--     * enforces a short validity window and one-use request ids (replay),
--     * inserts the audit row and (on success) the draft context atomically.
--
-- Frozen canonical payload (server signer and SQL verifier MUST match exactly)
--   fields, in order:
--     [ "lcs1", request_id, issued_at_epoch, expires_at_epoch, teacher_id,
--       lesson_id, agent_run_id, provider, model, prompt_version,
--       schema_version, source_hash, expected_version,
--       coalesce(previous_context_id,''), status,
--       coalesce(error_message,''), coalesce(context_text,'') ]
--   canonical = "lcs1|" + hex(sha256(field0)) + "|" + hex(sha256(field1)) ...
--   signature = hex(HMAC-SHA256(key = Vault secret text, msg = canonical ASCII))
--
-- Security boundary
--   * The teacher keeps SELECT on lesson contexts and may still approve
--     (single-statement UPDATE); INSERT is revoked from authenticated and the old
--     INSERT policy is dropped, so the signed RPC is the only creation path.
--   * `agent_runs`: UPDATE and DELETE are revoked from authenticated (audit is
--     append-only); INSERT stays because the other four AI writers still record
--     their own run rows, but the INSERT policy now forbids the signed-RPC kind
--     `lesson_context_generation` for direct client inserts.
--   * The receipts table and the constant-work comparison helper have no client
--     privileges and no RLS policies (deny); the RPC is executable by
--     `authenticated` only and re-validates everything itself.
--   * The HMAC secret is NEVER stored in this migration. It lives only in Vault
--     (read by this postgres-owned SECURITY DEFINER function) and in the server
--     environment of the signer. See the ops command placeholder below.
--
-- This migration is additive; it does not modify migrations 001–019 or any other
-- object, and it performs no data migration. Apply together with the matching
-- server-side signer (migration alone = generation outage; signer alone = no
-- protection).
-- =============================================================================

-- ---------------------------------------------------------------------------
-- OPS STEP (NOT executed by this migration — approved separately)
--
--   The deployment must create the Vault secret whose text is identical to the
--   server-side `LESSON_CONTEXT_PROVENANCE_SECRET` (32+ random bytes, hex/base64):
--
--     select vault.create_secret(
--       '<secret text matching LESSON_CONTEXT_PROVENANCE_SECRET>',
--       'lesson_context_provenance_hmac_v1',
--       'HMAC key for signed lesson-context provenance',
--       null);
--
--   Rotation: create `lesson_context_provenance_hmac_v2` + update the verifier
--   to accept v2 (then remove v1) in a future migration; delete the old secret
--   only after the signer is redeployed. Losing the secret fails closed.
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- 1. One-use provenance receipts (replay protection + audit of signed requests)
-- ---------------------------------------------------------------------------
create table public.lesson_context_provenance_receipts (
  request_id uuid primary key,
  teacher_id uuid not null references public.profiles (id) on delete cascade,
  lesson_id uuid not null references public.lessons (id) on delete cascade,
  agent_run_id uuid not null references public.agent_runs (id) on delete cascade,
  context_id uuid references public.lesson_contexts (id) on delete set null,
  status text not null check (status in ('succeeded', 'failed')),
  issued_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index lesson_context_provenance_receipts_lesson_idx
  on public.lesson_context_provenance_receipts (lesson_id, created_at desc);

alter table public.lesson_context_provenance_receipts enable row level security;

-- No policies and no client grants: deny by default. Only the RPC (owner path)
-- writes/reads receipts.
revoke all on table public.lesson_context_provenance_receipts from public, anon, authenticated;

comment on table public.lesson_context_provenance_receipts is
  'One-use receipts for HMAC-signed lesson-context generation requests (replay protection; internal only).';

-- ---------------------------------------------------------------------------
-- 2. Constant-work comparison for 64-character hex signatures (owner-only)
-- ---------------------------------------------------------------------------
create or replace function public.lesson_context_provenance_ct_eq(
  p_left text, p_right text
) returns boolean
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  i integer;
  v_diff integer := 0;
begin
  if p_left is null or p_right is null then
    return false;
  end if;
  if length(p_left) <> 64 or length(p_right) <> 64 then
    return false;
  end if;
  for i in 1..64 loop
    v_diff := v_diff | (ascii(substr(p_left, i, 1)) # ascii(substr(p_right, i, 1)));
  end loop;
  return v_diff = 0;
end $$;

revoke all on function public.lesson_context_provenance_ct_eq(text, text)
  from public, anon, authenticated;

comment on function public.lesson_context_provenance_ct_eq(text, text) is
  'Constant-work comparison of two 64-char lowercase hex strings; owner-only.';

-- ---------------------------------------------------------------------------
-- 3. Signed RPC — the only lesson-context creation path
-- ---------------------------------------------------------------------------
create or replace function public.record_lesson_context_signed(
  p_request_id uuid,
  p_issued_at_epoch bigint,
  p_expires_at_epoch bigint,
  p_teacher_id uuid,
  p_lesson_id uuid,
  p_agent_run_id uuid,
  p_provider text,
  p_model text,
  p_prompt_version text,
  p_schema_version text,
  p_source_hash text,
  p_expected_version integer,
  p_previous_context_id uuid,
  p_status text,
  p_error_message text,
  p_context_text text,
  p_signature text
) returns uuid
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_lesson_teacher uuid;
  v_secret text;
  v_signature_expected text;
  v_canonical text;
  v_issued timestamptz;
  v_expires timestamptz;
  v_now timestamptz := clock_timestamp();
  v_max_version integer;
  v_previous uuid;
  v_context jsonb;
  v_run_id uuid;
  v_context_id uuid;
begin
  -- 1. Identity and ownership are derived server-side, never trusted from input.
  if v_uid is null then
    raise exception 'not authenticated';
  end if;
  if p_teacher_id is null or p_teacher_id is distinct from v_uid then
    raise exception 'teacher identity mismatch';
  end if;
  if not exists (
    select 1 from public.profiles p where p.id = v_uid and p.role = 'teacher'
  ) then
    raise exception 'teacher role required';
  end if;
  if p_lesson_id is null then
    raise exception 'lesson required';
  end if;
  select l.teacher_id into v_lesson_teacher
    from public.lessons l
   where l.id = p_lesson_id;
  if not found then
    raise exception 'lesson not found';
  end if;
  if v_lesson_teacher is distinct from v_uid then
    raise exception 'not authorized for this lesson';
  end if;

  -- 2. Signed-field presence/bounds (all errors are generic; no field values are
  --    echoed and the secret is never included).
  if p_request_id is null or p_agent_run_id is null then
    raise exception 'request_id and agent_run_id are required';
  end if;
  if p_expected_version is null or p_expected_version < 1 then
    raise exception 'expected_version must be >= 1';
  end if;
  if p_status is null or p_status not in ('succeeded', 'failed') then
    raise exception 'invalid status';
  end if;
  if p_provider is null or p_provider not in ('openai', 'mock', 'unconfigured') then
    raise exception 'unsupported provider';
  end if;
  if p_status = 'succeeded' and p_provider not in ('openai', 'mock') then
    raise exception 'unsupported provider for a successful generation';
  end if;
  if coalesce(trim(p_prompt_version), '') = '' or length(p_prompt_version) > 100 then
    raise exception 'prompt_version is invalid';
  end if;
  if coalesce(trim(p_schema_version), '') = '' or length(p_schema_version) > 100 then
    raise exception 'schema_version is invalid';
  end if;
  if length(coalesce(p_model, '')) > 200 or length(coalesce(p_source_hash, '')) > 200 then
    raise exception 'model or source_hash is too long';
  end if;
  if length(coalesce(p_context_text, '')) > 200000 then
    raise exception 'context_text is too large';
  end if;
  if p_status = 'succeeded' then
    if coalesce(trim(p_model), '') = '' then
      raise exception 'model is required for a successful generation';
    end if;
    if coalesce(trim(p_source_hash), '') = '' then
      raise exception 'source_hash is required for a successful generation';
    end if;
    if p_context_text is null or coalesce(trim(p_context_text), '') = '' then
      raise exception 'context_text is required for a successful generation';
    end if;
  else
    if p_context_text is not null and length(trim(p_context_text)) > 0 then
      raise exception 'a failed generation must not carry a context';
    end if;
  end if;

  -- 3. Validity window: issued_at not more than 120s in the future, expires_at in
  --    the future, and a positive window of at most 900s.
  if p_issued_at_epoch is null or p_expires_at_epoch is null then
    raise exception 'issued_at and expires_at are required';
  end if;
  v_issued := to_timestamp(p_issued_at_epoch);
  v_expires := to_timestamp(p_expires_at_epoch);
  if v_issued > v_now + interval '120 seconds' then
    raise exception 'issued_at is in the future';
  end if;
  if v_expires <= v_now then
    raise exception 'signature expired';
  end if;
  if extract(epoch from (v_expires - v_issued)) <= 0
     or extract(epoch from (v_expires - v_issued)) > 900 then
    raise exception 'signature validity window is invalid';
  end if;

  -- 4. Vault secret (fail closed if absent) and signature verification. Signature
  --    is checked before any replay lookup so an unsigned request learns nothing.
  select decrypted_secret into v_secret
    from vault.decrypted_secrets
   where name = 'lesson_context_provenance_hmac_v1'
   order by created_at desc
   limit 1;
  if v_secret is null or octet_length(v_secret) < 32 then
    raise exception 'signing key not configured';
  end if;

  -- Canonical serialisation: "lcs1|" + 17 SHA-256 hex fields joined by "|".
  v_canonical :=
    'lcs1|' ||
    encode(extensions.digest('lcs1', 'sha256'), 'hex') || '|' ||
    encode(extensions.digest(p_request_id::text, 'sha256'), 'hex') || '|' ||
    encode(extensions.digest(p_issued_at_epoch::text, 'sha256'), 'hex') || '|' ||
    encode(extensions.digest(p_expires_at_epoch::text, 'sha256'), 'hex') || '|' ||
    encode(extensions.digest(p_teacher_id::text, 'sha256'), 'hex') || '|' ||
    encode(extensions.digest(p_lesson_id::text, 'sha256'), 'hex') || '|' ||
    encode(extensions.digest(p_agent_run_id::text, 'sha256'), 'hex') || '|' ||
    encode(extensions.digest(p_provider, 'sha256'), 'hex') || '|' ||
    encode(extensions.digest(p_model, 'sha256'), 'hex') || '|' ||
    encode(extensions.digest(p_prompt_version, 'sha256'), 'hex') || '|' ||
    encode(extensions.digest(p_schema_version, 'sha256'), 'hex') || '|' ||
    encode(extensions.digest(p_source_hash, 'sha256'), 'hex') || '|' ||
    encode(extensions.digest(p_expected_version::text, 'sha256'), 'hex') || '|' ||
    encode(extensions.digest(coalesce(p_previous_context_id::text, ''), 'sha256'), 'hex') || '|' ||
    encode(extensions.digest(p_status, 'sha256'), 'hex') || '|' ||
    encode(extensions.digest(coalesce(p_error_message, ''), 'sha256'), 'hex') || '|' ||
    encode(extensions.digest(coalesce(p_context_text, ''), 'sha256'), 'hex');

  v_signature_expected := encode(extensions.hmac(v_canonical, v_secret, 'sha256'), 'hex');

  if not public.lesson_context_provenance_ct_eq(v_signature_expected, p_signature) then
    raise exception 'invalid provenance signature';
  end if;

  -- 5. Replay: request ids are one-use. Checked only after the signature so an
  --    unauthenticated-forgery attempt cannot probe request-id state; the receipt
  --    primary key remains the concurrent-duplicate guard.
  if exists (
    select 1 from public.lesson_context_provenance_receipts r
     where r.request_id = p_request_id
  ) then
    raise exception 'request already used';
  end if;

  -- 6. Serialise version allocation for this lesson. Signed values are checked
  --    against live state AFTER the signature (payload is bound to expected
  --    version/previous id, so a changed state fails closed).
  perform 1 from public.lessons l where l.id = p_lesson_id for update;

  if p_status = 'succeeded' then
    select coalesce(max(c.version), 0) + 1 into v_max_version
      from public.lesson_contexts c
     where c.lesson_id = p_lesson_id;
    if p_expected_version <> v_max_version then
      raise exception 'expected_version does not match the next version';
    end if;
    select c.id into v_previous
      from public.lesson_contexts c
     where c.lesson_id = p_lesson_id
     order by c.version desc
     limit 1;
    if p_previous_context_id is distinct from v_previous then
      raise exception 'previous context does not match';
    end if;

    begin
      v_context := p_context_text::jsonb;
    exception when others then
      raise exception 'context_text must be valid JSON';
    end;
    if jsonb_typeof(v_context) <> 'object' then
      raise exception 'context_text must be a JSON object';
    end if;

    insert into public.agent_runs
      (id, teacher_id, lesson_id, kind, provider, model, status, duration_ms, input_chars,
       objective_count, repaired, prompt_version, schema_version, error_message)
    values
      (p_agent_run_id, v_uid, p_lesson_id, 'lesson_context_generation', p_provider, p_model,
       'succeeded', 0, 0, 0, false, p_prompt_version, p_schema_version, null)
    returning id into v_run_id;

    insert into public.lesson_contexts
      (lesson_id, teacher_id, version, generation_status, status, prompt_version, schema_version,
       provider, model, source_hash, context, agent_run_id, previous_context_id)
    values
      (p_lesson_id, v_uid, p_expected_version, 'succeeded', 'draft', p_prompt_version,
       p_schema_version, p_provider, p_model, p_source_hash, v_context, p_agent_run_id,
       p_previous_context_id)
    returning id into v_context_id;
  else
    insert into public.agent_runs
      (id, teacher_id, lesson_id, kind, provider, model, status, duration_ms, input_chars,
       objective_count, repaired, prompt_version, schema_version, error_message)
    values
      (p_agent_run_id, v_uid, p_lesson_id, 'lesson_context_generation', p_provider, p_model,
       'failed', 0, 0, 0, false, p_prompt_version, p_schema_version,
       nullif(left(trim(coalesce(p_error_message, '')), 400), ''))
    returning id into v_run_id;
  end if;

  -- 7. Receipt last; the primary key also converts a concurrent duplicate into
  --    the same replay error and the whole RPC transaction rolls back atomically.
  begin
    insert into public.lesson_context_provenance_receipts
      (request_id, teacher_id, lesson_id, agent_run_id, context_id, status, issued_at)
    values
      (p_request_id, v_uid, p_lesson_id, v_run_id, v_context_id, p_status, v_issued);
  exception when unique_violation then
    raise exception 'request already used';
  end;

  if p_status = 'succeeded' then
    return v_context_id;
  end if;
  return v_run_id;
end $$;

revoke all on function public.record_lesson_context_signed(
  uuid, bigint, bigint, uuid, uuid, uuid, text, text, text, text, text, integer, uuid, text, text, text, text
) from public, anon;
grant execute on function public.record_lesson_context_signed(
  uuid, bigint, bigint, uuid, uuid, uuid, text, text, text, text, text, integer, uuid, text, text, text, text
) to authenticated;

comment on function public.record_lesson_context_signed(
  uuid, bigint, bigint, uuid, uuid, uuid, text, text, text, text, text, integer, uuid, text, text, text, text
) is
  'HMAC-verified, one-use, atomic writer for lesson-context generation (auth audit + draft context). The only lesson_contexts creation path.';

-- ---------------------------------------------------------------------------
-- 4. Grant/policy changes
-- ---------------------------------------------------------------------------

-- agent_runs: audit is append-only for clients; UPDATE/DELETE revoked. INSERT
-- stays for the other four AI writers, but the policy excludes the signed-RPC
-- kind so a direct client insert can never masquerade as a signed generation.
revoke update, delete on table public.agent_runs from authenticated;
grant select, insert on table public.agent_runs to authenticated;

drop policy if exists "Teachers record their own agent runs" on public.agent_runs;
create policy "Teachers record their own agent runs"
  on public.agent_runs for insert to authenticated
  with check (
    teacher_id = (select auth.uid())
    and public.is_teacher()
    and kind <> 'lesson_context_generation'
  );

-- lesson_contexts: the signed RPC is the only creation path; approval stays a
-- single-statement UPDATE on the user client.
revoke insert on table public.lesson_contexts from authenticated;
grant select, update on table public.lesson_contexts to authenticated;

drop policy if exists "Teachers create lesson contexts for their own lessons" on public.lesson_contexts;

-- ---------------------------------------------------------------------------
-- 5. Documentation
-- ---------------------------------------------------------------------------
comment on column public.agent_runs.kind is
  'lesson_context_generation rows are writable only by public.record_lesson_context_signed().';

-- ---------------------------------------------------------------------------
-- 6. Residual note (documented, not enforced here)
--   Drafts forged BEFORE this migration remain approvable (approval is a human
--   action on an existing draft). A one-time audit/cleanup of pre-020
--   lesson_context_generation runs/contexts is recommended as a separate step;
--   this migration intentionally does not mutate existing data.
-- ---------------------------------------------------------------------------
