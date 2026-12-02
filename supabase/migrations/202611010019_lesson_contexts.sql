-- =============================================================================
-- NABTA — migration 019: private lesson contexts (AI Layer A)
-- =============================================================================
--
-- Purpose
--   Store the private, structured AI lesson context for a lesson (overview, key
--   concepts, definitions, skills, expected level, misconceptions, assessable
--   concepts, objective links, uncertainties) with strict provenance, version
--   sequencing, human approval and supersede history.
--
-- Design (Phase 1 D1/D2 from docs/ai-learning/AI_SYSTEM_ARCHITECTURE_AUDIT.md §10)
--   * `public.lesson_contexts` — one row per (lesson, version). Versions are
--     immutable after insert; the only client mutation is a single-statement
--     approval, and supersede is performed by the database inside that statement.
--   * Exactly one `approved` row per lesson, enforced by a partial unique index.
--     Approval is a SINGLE client update of `status = 'approved'`: the BEFORE
--     UPDATE trigger atomically supersedes the currently approved row of the same
--     lesson inside the same trigger transaction (preserving its approved_by /
--     approved_at audit trail) BEFORE the new row is written, so the partial
--     unique index is never violated and a lesson is never left without an
--     approved context. Manual client supersede transitions are rejected.
--   * History is append-only: DELETE is always rejected by a trigger and the
--     DELETE privilege is never granted.
--   * `agent_runs` is extended additively with `prompt_version` / `schema_version`
--     (nullable, no backfill) and its kind CHECK additionally accepts
--     'lesson_context_generation'.
--
-- Security boundary
--   * Teacher-only. RLS policies exist for SELECT/INSERT/UPDATE on lessons the
--     caller owns; there is deliberately NO student policy and NO anon policy.
--   * Table privileges: `authenticated` gets SELECT/INSERT/UPDATE only (no
--     DELETE); `anon` and PUBLIC get nothing.
--   * Guard triggers are SECURITY DEFINER with a pinned search_path because they
--     must validate cross-row state (lesson ownership, version sequence, atomic
--     approval supersede) regardless of the caller's RLS
--     visibility; row-level security remains the authority for who may write.
--   * Trigger functions are not client-executable (revoked from PUBLIC/anon/
--     authenticated).
--   * No student-facing object is created or modified in this migration.
--
-- This migration is additive: it does not modify migrations 001–018 or any
-- competition object, and it performs no data migration.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Table
-- ---------------------------------------------------------------------------
create table public.lesson_contexts (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null references public.lessons (id) on delete cascade,
  teacher_id uuid not null references public.profiles (id) on delete cascade,
  version integer not null,
  generation_status text not null default 'succeeded',
  status text not null default 'draft',
  prompt_version text not null,
  schema_version text not null,
  provider text not null,
  model text not null default '',
  source_hash text not null,
  context jsonb not null,
  agent_run_id uuid references public.agent_runs (id) on delete set null,
  previous_context_id uuid references public.lesson_contexts (id) on delete set null,
  approved_by uuid references public.profiles (id) on delete set null,
  approved_at timestamptz,
  superseded_at timestamptz,
  created_at timestamptz not null default now(),
  constraint lesson_contexts_version_check check (version >= 1),
  constraint lesson_contexts_generation_status_check
    check (generation_status in ('succeeded', 'failed')),
  constraint lesson_contexts_status_check
    check (status in ('draft', 'approved', 'superseded')),
  constraint lesson_contexts_context_object_check
    check (jsonb_typeof(context) = 'object'),
  constraint lesson_contexts_lesson_id_version_key unique (lesson_id, version),
  constraint lesson_contexts_lifecycle_check check (
    (approved_by is null or approved_at is not null)
    and (status <> 'approved' or (approved_by is not null and approved_at is not null))
    and (status <> 'superseded' or superseded_at is not null)
    and (status <> 'draft' or (approved_by is null and approved_at is null and superseded_at is null))
    and (superseded_at is null or status = 'superseded')
  )
);

-- Exactly one approved context per lesson.
create unique index lesson_contexts_one_approved_idx
  on public.lesson_contexts (lesson_id)
  where status = 'approved';

create index lesson_contexts_lesson_version_idx
  on public.lesson_contexts (lesson_id, version desc);
create index lesson_contexts_teacher_idx
  on public.lesson_contexts (teacher_id);
create index lesson_contexts_status_idx
  on public.lesson_contexts (status);
create index lesson_contexts_approved_by_idx
  on public.lesson_contexts (approved_by);

-- ---------------------------------------------------------------------------
-- 2. agent_runs additive extension (D2)
--
-- Nullable columns only; no backfill. The kind CHECK is replaced in place so the
-- new generation kind is allowed while every pre-existing kind stays valid.
-- ---------------------------------------------------------------------------
alter table public.agent_runs
  add column if not exists prompt_version text,
  add column if not exists schema_version text;

alter table public.agent_runs drop constraint if exists agent_runs_kind_check;
alter table public.agent_runs add constraint agent_runs_kind_check
  check (kind in (
    'lesson_analysis',
    'challenge_generation',
    'learning_analysis',
    'intervention_generation',
    'lesson_context_generation'
  ));

-- ---------------------------------------------------------------------------
-- 3. Guard functions
--
-- SECURITY DEFINER + pinned search_path: the guards must see lesson ownership
-- and all versions of a lesson even when the caller's RLS would hide them.
-- ---------------------------------------------------------------------------

-- Insert guard: version sequencing, draft-only start, lesson ownership,
-- system-managed approval/supersede fields, previous-link integrity and
-- provenance ownership (agent run must belong to the same teacher).
create or replace function public.lesson_contexts_insert_guard()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_lesson_teacher uuid;
  v_max_version integer;
  v_previous public.lesson_contexts;
  v_run_teacher uuid;
begin
  select l.teacher_id into v_lesson_teacher
    from public.lessons l
   where l.id = new.lesson_id;
  if not found then
    raise exception 'lesson not found';
  end if;
  if v_lesson_teacher is distinct from new.teacher_id then
    raise exception 'teacher_id must match the lesson owner';
  end if;

  if new.status <> 'draft' then
    raise exception 'a new lesson context must start as draft';
  end if;
  if new.approved_by is not null
     or new.approved_at is not null
     or new.superseded_at is not null then
    raise exception 'approval and supersede fields are system-managed';
  end if;

  select coalesce(max(lc.version), 0) into v_max_version
    from public.lesson_contexts lc
   where lc.lesson_id = new.lesson_id;
  if new.version <> v_max_version + 1 then
    raise exception 'version must be the next sequence value (%)', v_max_version + 1;
  end if;

  if new.previous_context_id is not null then
    select * into v_previous
      from public.lesson_contexts lc
     where lc.id = new.previous_context_id;
    if not found then
      raise exception 'previous context not found';
    end if;
    if v_previous.lesson_id is distinct from new.lesson_id then
      raise exception 'previous context belongs to a different lesson';
    end if;
    if v_previous.version >= new.version then
      raise exception 'previous context must have a lower version';
    end if;
  end if;

  if new.agent_run_id is not null then
    select ar.teacher_id into v_run_teacher
      from public.agent_runs ar
     where ar.id = new.agent_run_id;
    if not found then
      raise exception 'agent run not found';
    end if;
    if v_run_teacher is distinct from new.teacher_id then
      raise exception 'agent run belongs to a different teacher';
    end if;
  end if;

  return new;
end $$;

-- Update guard: immutable provenance/payload, system-managed approval fields, and
-- atomic single-statement approval. A single client update of status='approved'
-- retires the currently approved row of the same lesson inside this trigger
-- transaction (so the partial unique index is never violated) before writing the
-- new approved row. Client-driven supersede transitions are rejected; only the
-- internal automatic path may supersede.
create or replace function public.lesson_contexts_update_guard()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_actor uuid;
begin
  -- 1. Identity, provenance and payload are immutable once written.
  if new.lesson_id is distinct from old.lesson_id then raise exception 'lesson_id is immutable'; end if;
  if new.teacher_id is distinct from old.teacher_id then raise exception 'teacher_id is immutable'; end if;
  if new.version is distinct from old.version then raise exception 'version is immutable'; end if;
  if new.generation_status is distinct from old.generation_status then raise exception 'generation_status is immutable'; end if;
  if new.prompt_version is distinct from old.prompt_version then raise exception 'prompt_version is immutable'; end if;
  if new.schema_version is distinct from old.schema_version then raise exception 'schema_version is immutable'; end if;
  if new.provider is distinct from old.provider then raise exception 'provider is immutable'; end if;
  if new.model is distinct from old.model then raise exception 'model is immutable'; end if;
  if new.source_hash is distinct from old.source_hash then raise exception 'source_hash is immutable'; end if;
  if new.context is distinct from old.context then raise exception 'context is immutable'; end if;
  if new.agent_run_id is distinct from old.agent_run_id then raise exception 'agent_run_id is immutable'; end if;
  if new.previous_context_id is distinct from old.previous_context_id then raise exception 'previous_context_id is immutable'; end if;
  if new.created_at is distinct from old.created_at then raise exception 'created_at is immutable'; end if;

  -- 2. A superseded row is terminal.
  if old.status = 'superseded' then
    raise exception 'a superseded lesson context is immutable';
  end if;

  -- 3. Automatic supersede of the previously approved row. Only the internal
  --    update performed by the draft -> approved branch below carries the
  --    transaction-local authorisation flag; clients cannot supersede directly.
  if old.status = 'approved' and new.status = 'superseded' then
    if coalesce(current_setting('nabta.lesson_context_autosupersede', true), '0') <> '1' then
      raise exception 'lesson contexts are superseded automatically on approval; manual supersede is not permitted';
    end if;
    if new.approved_by is distinct from old.approved_by
       or new.approved_at is distinct from old.approved_at then
      raise exception 'approved_by and approved_at are immutable';
    end if;
    new.status := 'superseded';
    new.superseded_at := now();
    return new;
  end if;

  if old.status = 'draft' and new.status = 'superseded' then
    raise exception 'lesson contexts are superseded automatically on approval; manual supersede is not permitted';
  end if;

  -- 4. draft -> approved: atomic single-statement approval.
  if old.status = 'draft' and new.status = 'approved' then
    if old.generation_status <> 'succeeded' then
      raise exception 'a failed generation cannot be approved';
    end if;
    if old.approved_by is not null or old.approved_at is not null or old.superseded_at is not null then
      raise exception 'approval fields were already set';
    end if;
    if new.approved_by is distinct from old.approved_by
       or new.approved_at is distinct from old.approved_at
       or new.superseded_at is distinct from old.superseded_at then
      raise exception 'approved_by, approved_at and superseded_at are system-managed';
    end if;

    v_actor := coalesce(v_uid, old.teacher_id);
    if v_actor is null then
      raise exception 'not authenticated';
    end if;

    -- Retire the currently approved row of this lesson BEFORE the new approved
    -- row is written. The old row keeps its approved_by / approved_at audit trail.
    perform set_config('nabta.lesson_context_autosupersede', '1', true);
    update public.lesson_contexts
       set status = 'superseded', superseded_at = now()
     where lesson_id = old.lesson_id
       and status = 'approved'
       and id <> old.id;
    perform set_config('nabta.lesson_context_autosupersede', '0', true);

    new.status := 'approved';
    new.approved_by := v_actor;
    new.approved_at := now();
    new.superseded_at := null;
    return new;
  end if;

  raise exception 'invalid status transition % -> %', old.status, new.status;
end $$;

-- Delete guard: history is append-only.
create or replace function public.lesson_contexts_no_delete()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  raise exception 'lesson context history cannot be deleted';
end $$;

-- ---------------------------------------------------------------------------
-- 4. Triggers
-- ---------------------------------------------------------------------------
create trigger lesson_contexts_insert_guard_trg
  before insert on public.lesson_contexts
  for each row execute function public.lesson_contexts_insert_guard();

create trigger lesson_contexts_update_guard_trg
  before update on public.lesson_contexts
  for each row execute function public.lesson_contexts_update_guard();

create trigger lesson_contexts_no_delete_trg
  before delete on public.lesson_contexts
  for each row execute function public.lesson_contexts_no_delete();

-- ---------------------------------------------------------------------------
-- 5. Row level security — teacher-only, no student policy, no anon policy
-- ---------------------------------------------------------------------------
alter table public.lesson_contexts enable row level security;

create policy "Teachers read their own lesson contexts"
  on public.lesson_contexts for select to authenticated
  using (
    teacher_id = (select auth.uid())
    and exists (
      select 1 from public.lessons l
       where l.id = lesson_id and l.teacher_id = (select auth.uid())
    )
  );

create policy "Teachers create lesson contexts for their own lessons"
  on public.lesson_contexts for insert to authenticated
  with check (
    teacher_id = (select auth.uid())
    and exists (
      select 1 from public.lessons l
       where l.id = lesson_id and l.teacher_id = (select auth.uid())
    )
  );

create policy "Teachers update their own lesson contexts"
  on public.lesson_contexts for update to authenticated
  using (
    teacher_id = (select auth.uid())
    and exists (
      select 1 from public.lessons l
       where l.id = lesson_id and l.teacher_id = (select auth.uid())
    )
  )
  with check (
    teacher_id = (select auth.uid())
    and exists (
      select 1 from public.lessons l
       where l.id = lesson_id and l.teacher_id = (select auth.uid())
    )
  );

-- ---------------------------------------------------------------------------
-- 6. Privileges — read/write for teachers only; no DELETE for anyone but owner
-- ---------------------------------------------------------------------------
revoke all on table public.lesson_contexts from public, anon, authenticated;
grant select, insert, update on table public.lesson_contexts to authenticated;

-- Trigger functions are internal only.
revoke all on function public.lesson_contexts_insert_guard() from public, anon, authenticated;
revoke all on function public.lesson_contexts_update_guard() from public, anon, authenticated;
revoke all on function public.lesson_contexts_no_delete() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 7. Documentation
-- ---------------------------------------------------------------------------
comment on table public.lesson_contexts is
  'Private, versioned AI lesson context (Layer A). Teacher-only RLS; no student/anon policy; history append-only.';
comment on column public.lesson_contexts.context is
  'Structured LessonContextV1 payload (jsonb object). Never exposed to students.';
comment on column public.lesson_contexts.source_hash is
  'Hash of the lesson source text the context was generated from; used to detect stale contexts.';
comment on column public.lesson_contexts.previous_context_id is
  'Optional link to the previous version of the same lesson.';
comment on function public.lesson_contexts_insert_guard() is
  'Enforces version sequencing (next version only), draft-only inserts and lesson/teacher/agent-run ownership.';
comment on function public.lesson_contexts_update_guard() is
  'Enforces immutable provenance/payload, atomic single-statement approval with automatic supersede of the previously approved row, and system-managed approval metadata.';
comment on function public.lesson_contexts_no_delete() is
  'Append-only history: rejects DELETE on lesson contexts.';
