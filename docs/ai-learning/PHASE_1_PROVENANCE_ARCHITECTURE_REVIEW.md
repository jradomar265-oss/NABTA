# Phase 1 — Provenance Security: Architecture Investigation (Read-Only)

**Date:** 2026-11-17 · **Branch:** `ui/brainly-v2` · **HEAD:** `a75ada0` · **Status:** investigation only — **no implementation, no migration, no database change**
**Scope:** compare two ways to close the proven AI-provenance forgery / audit-deletion vulnerability: **A — server-only trusted writer (service role)** and **B — HMAC-signed SECURITY DEFINER RPC**.
**Method:** Agent Teams (database/security, backend/cross-feature, independent QA) + Lead verification; all DB probes inside `BEGIN … ROLLBACK`; no real OpenAI calls.

Evidence labels: **PROVEN** (observed) · **UNKNOWN** (not provable locally) · **PROPOSED** (design, not applied).

---

## 1. Preflight Git state

- Branch `ui/brainly-v2`, **HEAD `a75ada0`**, **89 working-tree entries** (21 modified, 68 untracked), **0 staged**, **0 commits ahead**.
- Migrations: **19 on disk**; `schema_migrations` ledger **19**; latest `202611010019_lesson_contexts.sql`; 001–018 tracked and untouched; 019 untracked Phase-1 artifact; **no 020 file**.
- Database (local only): 7 lesson-context versions, 1 approved, 9 `agent_runs` lesson-context rows, ledger 19, Vault empty.
- Final state after investigation: identical (worktree fingerprint unchanged; DB counts unchanged; all probes rolled back).
- Local env contains no `SUPABASE_SERVICE_ROLE_KEY` and no provenance secret; `.env.local` was not read for values and not modified.

---

## 2. Exact vulnerability summary (PROVEN)

An authenticated **owning teacher** can, through direct PostgREST calls with their own JWT:

1. **Insert forged `agent_runs`** rows with arbitrary `provider`, `model`, `prompt_version`, `schema_version`, `status` (e.g. `openai` / `forged-model` / `forged-prompt-v9` / `9`) — `INSERT 0 1`.
2. **Insert forged `lesson_contexts`** rows (draft, next version) with fabricated `provider`, `model`, `prompt_version`, `schema_version`, `source_hash`, `context`, linked to the forged run — `INSERT 0 1`. The 019 insert guard passes because it checks **ownership/version/draft/previous/agent-run owner only**, not provenance or content.
3. **Approve the forged context** (`UPDATE 1`), which atomically supersedes the genuine approved version (audit of the genuine row preserved), leaving exactly one approved row — the forged one.
4. **Delete own `agent_runs`** rows — unreferenced runs are deletable (`DELETE 1`); 2 of the 9 current runs are currently unlinked and deletable. Referenced runs are only incidentally protected by the FK → `agent_run_id is immutable` trigger error.
5. Post-hoc **UPDATE of `agent_runs`** is blocked (`UPDATE 0`) because there is no UPDATE policy (the UPDATE grant is dead).

**Denied today (PROVEN):** students see 0 contexts/runs and cannot insert/update; anon is denied; a second teacher sees 0 of teacher A's rows and cannot forge a context for A's lesson (it can insert audit rows only for its own lessons).

Root cause: `authenticated` holds `agent_runs INSERT/UPDATE/DELETE` and `lesson_contexts INSERT`; RLS only enforces ownership; `agent_runs` has **no trigger** and `lesson_contexts`' insert guard does not validate provenance. Application code cannot fix this because direct PostgREST access bypasses it.

---

## 3. Current database permission and policy analysis (PROVEN)

| Object | `authenticated` grants | RLS policies | Triggers |
|---|---|---|---|
| `agent_runs` | SELECT, INSERT, **UPDATE**, **DELETE** | SELECT/INSERT/DELETE own (`teacher_id = auth.uid()`, INSERT also `is_teacher()`); **no UPDATE policy** | **none** |
| `lesson_contexts` | SELECT, INSERT, UPDATE (no DELETE) | teacher-own + lesson-own for SELECT/INSERT/UPDATE | `insert_guard`, `update_guard`, `no_delete` (BEFORE) |
| `service_role` | full including UPDATE/DELETE/TRUNCATE on both | RLS bypassed (`rolbypassrls = true`) | triggers still fire |
| `anon` | none | none | — |

**Guard functions:**
- `lesson_contexts_insert_guard` — SECURITY DEFINER, pinned `search_path`, **does not use `auth.uid()`**. Enforces: lesson exists; `teacher_id = lessons.teacher_id`; `status='draft'`; approval fields NULL; `version = max+1` for the lesson; optional `previous_context_id` same lesson/lower version; optional `agent_run_id` exists and belongs to the same teacher. **Does NOT enforce** provider/model/prompt_version/schema_version/source_hash/context shape, nor agent-run `kind`/`lesson_id`/`status`/prompt/schema.
- `lesson_contexts_update_guard` — uses `auth.uid()` for the actor, and its approval branch uses `v_actor := coalesce(auth.uid(), old.teacher_id)`; immutable fields; approval only from draft+succeeded; client-set approval metadata rejected; atomic supersede of the previous approved row.
- `lesson_contexts_no_delete` — raises unconditionally (history append-only), including for `service_role` (PROVEN: DELETE as service_role rejected).
- `agent_runs` has no integrity trigger and no history protection.

---

## 4. Architecture A — Server-only trusted writer (detailed design)

**Shape:** revoke authenticated direct writes; a narrow server-only write module uses a service-role client (or a single service-role-executed RPC) to record audit + context after the action has verified the teacher session and ownership. Approval remains on the user client.

### 4.1 Identity and ownership proof (CRITICAL: service role does not carry the teacher)

`service_role` has `auth.uid() IS NULL` and bypasses RLS (PROVEN). Therefore:

1. `generateLessonContext` continues to call `requireActionRole("teacher")` → session `user`.
2. It reads the lesson with the **user-scoped client** and checks `lesson.teacher_id === user.id` (RLS plus explicit check).
3. Only then calls the trusted writer with `teacherId = user.id` — never a form/body value.
4. The writer/RPC **re-verifies** independently: `lessons.teacher_id = p_teacher_id`, `profiles[p_teacher_id].role = 'teacher'`, provider/status/version/context/source-hash validation; then inserts. It must not accept arbitrary table/column names or raw rows.

### 4.2 Trigger compatibility

- Insert guard is **`auth.uid()`-independent** → fires and passes under a service-role insert as long as ownership/version fields are correct (PROVEN; forged provenance still passes).
- Update/approval guard uses `coalesce(auth.uid(), old.teacher_id)`; under service role it does **not** reject (PROVEN). Approval therefore must stay authenticated (as today); do not move approval to the trusted writer.
- No-delete trigger still fires for service_role (PROVEN) — context history remains undeletable; `agent_runs` deletion must be prevented by grants (no trigger exists).
- `agent_runs` insert under service role bypasses RLS; the writer must supply `teacher_id` from the session, not from input.

### 4.3 Atomicity and retry

Today audit-first then context insert are **separate PostgREST calls** → failure windows: orphan "succeeded" audit row, context with `agent_run_id = NULL` (audit insert error is swallowed today), duplicate runs on retry, race on `max(version)+1`. A **single SECURITY DEFINER RPC executed via service role** that inserts run+context atomically (per-lesson `FOR UPDATE` serialisation) removes orphan/race windows; a plain helper making two service-role calls does not.

### 4.4 Proposed SQL (PROPOSED — NOT APPLIED, for approval only)

```sql
-- PROPOSED migration 020 candidate for Architecture A; NOT APPLIED.
revoke insert, update, delete on table public.agent_runs       from authenticated;
revoke insert                 on table public.lesson_contexts  from authenticated;
grant  select                 on table public.agent_runs       to authenticated;
grant  select, update         on table public.lesson_contexts  to authenticated;  -- approval stays
-- Optional blast-radius reduction:
revoke update, delete, truncate on table public.agent_runs      from service_role;
revoke update, delete, truncate on table public.lesson_contexts from service_role;

create or replace function public.record_lesson_context_generation(
  p_teacher_id uuid, p_lesson_id uuid, p_provider text, p_model text,
  p_prompt_version text, p_schema_version text, p_source_hash text, p_context jsonb,
  p_duration_ms integer, p_input_chars integer, p_error_message text
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp
as $$
declare v_lesson_teacher uuid; v_status text; v_run uuid; v_ctx uuid; v_version integer; v_prev uuid;
begin
  select teacher_id into v_lesson_teacher from public.lessons where id = p_lesson_id;
  if not found then raise exception 'lesson not found'; end if;
  if v_lesson_teacher is distinct from p_teacher_id then raise exception 'not authorized for this lesson'; end if;
  if not exists (select 1 from public.profiles p where p.id = p_teacher_id and p.role = 'teacher') then
    raise exception 'teacher role required'; end if;
  -- validate provider/model/prompt/schema/source_hash/context/status...
  perform 1 from public.lessons where id = p_lesson_id for update;   -- serialise version allocation
  insert into public.agent_runs (teacher_id, lesson_id, kind, provider, model, status, duration_ms,
    input_chars, objective_count, repaired, prompt_version, schema_version, error_message)
  values (p_teacher_id, p_lesson_id, 'lesson_context_generation', p_provider, p_model, v_status,
    greatest(coalesce(p_duration_ms,0),0), greatest(coalesce(p_input_chars,0),0), 0, false,
    p_prompt_version, p_schema_version, nullif(left(trim(coalesce(p_error_message,'')),400),''))
  returning id into v_run;
  if v_status = 'succeeded' then
    select coalesce(max(version),0)+1 into v_version from public.lesson_contexts where lesson_id = p_lesson_id;
    select id into v_prev from public.lesson_contexts where lesson_id = p_lesson_id order by version desc limit 1;
    insert into public.lesson_contexts (lesson_id, teacher_id, version, generation_status, status,
      prompt_version, schema_version, provider, model, source_hash, context, agent_run_id, previous_context_id)
    values (p_lesson_id, p_teacher_id, v_version, 'succeeded', 'draft', p_prompt_version, p_schema_version,
      p_provider, p_model, p_source_hash, p_context, v_run, v_prev)
    returning id into v_ctx;
  end if;
  return jsonb_build_object('agentRunId', v_run, 'contextId', v_ctx, 'version', v_version, 'status', v_status);
end $$;
revoke all on function public.record_lesson_context_generation(uuid,uuid,text,text,text,text,text,jsonb,integer,integer,text) from public, anon, authenticated;
grant execute on function public.record_lesson_context_generation(uuid,uuid,text,text,text,text,text,jsonb,integer,integer,text) to service_role;
```

### 4.5 Secret handling / server-only guards (no `server-only` package installed)

Available zero-dependency options: `import { cookies } from "next/headers"` as a build-time server marker; `src/lib/server/` folder convention; runtime `typeof window !== "undefined"` throw; CI scans. Recommended layered defences: server folder + `next/headers` marker + runtime window guard + `scripts/smoke/run.mjs` S-13 scan extension + `.next/static` scan. Note S-13 currently **fails** if any `src/**/*.ts` references `SERVICE_ROLE` — Architecture A requires updating that check (allow only the server-only module) and adding the new secret to bundle scans.

### 4.6 Rotation / recovery / residual risks

- Service-role key is a long-lived JWT with **full DB RLS bypass + Vault read** (PROVEN that service_role can read `vault.decrypted_secrets`). Rotation = Supabase dashboard rotation + env update + restart; leaked key = full database and audit-history compromise (agent_runs has no delete-protection trigger; service_role can TRUNCATE/DELETE).
- Trust in provenance becomes trust in the server writer + key custody. A bug in the writer or leaked key re-opens forgery; DB cannot attest a real OpenAI call.
- Benefits: standard Supabase pattern, fewer DB objects, triggers/RLS semantics unchanged, approval untouched.

---

## 5. Architecture B — HMAC-signed trusted database RPC (detailed design)

**Shape:** server action derives provenance, builds a canonical payload, signs it HMAC-SHA256 with a server-only secret; a narrow SECURITY DEFINER RPC validates the signature (secret read from Supabase Vault), verifies ownership/version/agent-run consistency and inserts audit + context atomically. No service-role credential in the app.

### 5.1 Local feasibility (PROVEN / UNKNOWN)

- `pgcrypto 1.3` installed; `extensions.hmac(text,text,text)` and `extensions.digest(...)` available; unqualified `hmac(...)` fails under a pinned `search_path = public, pg_temp` → the RPC must call `extensions.hmac` (PROVEN).
- `supabase_vault 0.3.1`: `vault.secrets` + `vault.decrypted_secrets`; `postgres` can SELECT decrypted view and a postgres-owned SECURITY DEFINER function can read it (PROVEN, 0 secrets created); `authenticated` direct access denied; `vault.create_secret/update_secret` executable by postgres/service_role. **UNKNOWN:** hosted-Supabase Vault ACL/parity, production secret provisioning/rotation, and whether the deployment's function owner will be allowed to read the view.
- `service_role` can also read Vault secrets (PROVEN), so B only removes the service-key blast radius if the app never holds a service key.

### 5.2 Signing and verification design

- Canonical payload (server signs exactly; DB verifies exactly):
  `lcs1|<request_id>|<issued_at UTC ISO-8601>|<teacher_id>|<lesson_id>|<provider>|<model>|<prompt_version>|<schema_version>|<source_hash>|<sha256(exact context text)>`
- Sign the **exact context text** that will be inserted (`p_context_text`), cast to `jsonb` only after verification — avoids JSON canonical-order mismatch.
- RPC validates: `auth.uid()` teacher; timestamp window (e.g. ≤300 s skew); `request_id` unused or returns existing context; teacher owns lesson; provider allow-list; model/prompt/schema/source-hash non-empty; HMAC constant comparison; then atomically inserts `agent_runs` (kind `lesson_context_generation`, status succeeded) + `lesson_contexts` draft + a `provenance_receipts` row. Triggers still fire and enforce version/draft/ownership. Approval stays on the user client.
- Replay: `request_id` primary key in a receipts table; replay returns the already-created context id (idempotent) or fails closed; timestamp window limits stale captures. The teacher never sees signatures (computed server-side), so replay requires capture of the HTTPS request.
- Secret rotation: Vault secret `lesson_context_provenance_hmac` + matching server env (`AI_PROVENANCE_HMAC_SECRET`), versioned names (`_v1`, `_v2`) with dual-verify rollout; mismatch fails closed; rotate both together; old receipts remain valid audit records.

### 5.3 Proposed SQL (PROPOSED — NOT APPLIED, for approval only)

```sql
-- PROPOSED migration 020 candidate for Architecture B; NOT APPLIED.
revoke insert, update, delete on table public.agent_runs from authenticated;  -- full variant
revoke insert on table public.lesson_contexts from authenticated;
grant  select on table public.agent_runs to authenticated;
grant  select, update on table public.lesson_contexts to authenticated;        -- approval stays

create table public.provenance_receipts (
  request_id uuid primary key,
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  lesson_id  uuid not null references public.lessons(id) on delete cascade,
  agent_run_id uuid references public.agent_runs(id) on delete set null,
  context_id   uuid references public.lesson_contexts(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.provenance_receipts enable row level security;
revoke all on public.provenance_receipts from public, anon, authenticated;  -- no policies

create or replace function public.create_lesson_context_signed(
  p_lesson_id uuid, p_provider text, p_model text, p_prompt_version text, p_schema_version text,
  p_source_hash text, p_context_text text, p_duration_ms integer, p_input_chars integer,
  p_request_id uuid, p_issued_at timestamptz, p_signature text
) returns uuid
language plpgsql security definer set search_path = public, extensions, pg_temp
as $$
declare v_teacher uuid := auth.uid(); v_secret text; v_payload text; v_expected text;
        v_context jsonb; v_run uuid; v_ctx uuid; v_version integer; v_existing public.provenance_receipts;
begin
  if v_teacher is null then raise exception 'not authenticated'; end if;
  if not exists (select 1 from public.profiles p where p.id = v_teacher and p.role = 'teacher') then
    raise exception 'teacher role required'; end if;
  if p_issued_at is null or abs(extract(epoch from (clock_timestamp() - p_issued_at))) > 300 then
    raise exception 'signature expired'; end if;
  select * into v_existing from public.provenance_receipts where request_id = p_request_id;
  if found then
    if v_existing.teacher_id is distinct from v_teacher or v_existing.lesson_id is distinct from p_lesson_id then
      raise exception 'request id reused'; end if;
    if v_existing.context_id is not null then return v_existing.context_id; end if;
    raise exception 'request already recorded';
  end if;
  if not exists (select 1 from public.lessons l where l.id = p_lesson_id and l.teacher_id = v_teacher) then
    raise exception 'not authorized for this lesson'; end if;
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'lesson_context_provenance_hmac_v1';
  if v_secret is null then raise exception 'signing key not configured'; end if;
  v_payload := concat_ws('|', 'lcs1', p_request_id::text,
    to_char(p_issued_at at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    v_teacher::text, p_lesson_id::text, p_provider, p_model, p_prompt_version, p_schema_version,
    p_source_hash, encode(extensions.digest(p_context_text, 'sha256'), 'hex'));
  v_expected := encode(extensions.hmac(v_payload, v_secret, 'sha256'), 'hex');
  if p_signature is distinct from v_expected then raise exception 'invalid provenance signature'; end if;
  v_context := p_context_text::jsonb;
  if jsonb_typeof(v_context) <> 'object' then raise exception 'context must be a json object'; end if;
  perform 1 from public.lessons where id = p_lesson_id for update;
  insert into public.agent_runs (teacher_id, lesson_id, kind, provider, model, status, duration_ms,
    input_chars, objective_count, repaired, prompt_version, schema_version)
  values (v_teacher, p_lesson_id, 'lesson_context_generation', p_provider, p_model, 'succeeded',
    greatest(coalesce(p_duration_ms,0),0), greatest(coalesce(p_input_chars,0),0), 0, false,
    p_prompt_version, p_schema_version) returning id into v_run;
  select coalesce(max(version),0)+1 into v_version from public.lesson_contexts where lesson_id = p_lesson_id;
  insert into public.lesson_contexts (lesson_id, teacher_id, version, generation_status, status,
    prompt_version, schema_version, provider, model, source_hash, context, agent_run_id, previous_context_id)
  values (p_lesson_id, v_teacher, v_version, 'succeeded', 'draft', p_prompt_version, p_schema_version,
    p_provider, p_model, p_source_hash, v_context, v_run,
    (select id from public.lesson_contexts where lesson_id = p_lesson_id order by version desc limit 1))
  returning id into v_ctx;
  insert into public.provenance_receipts (request_id, teacher_id, lesson_id, agent_run_id, context_id)
  values (p_request_id, v_teacher, p_lesson_id, v_run, v_ctx);
  return v_ctx;
end $$;
revoke all on function public.create_lesson_context_signed(uuid,text,text,text,text,text,text,integer,integer,uuid,timestamptz,text) from public, anon;
grant execute on function public.create_lesson_context_signed(uuid,text,text,text,text,text,text,integer,integer,uuid,timestamptz,text) to authenticated;
-- Ops step (not in migration): create/rotate the Vault secret to match the server env secret.
```

### 5.4 Security properties and limits

- A teacher can call the RPC directly but cannot mint a valid signature (secret server-side). A captured signed request is bound to teacher/lesson/provenance/payload and idempotent via `request_id`; replay creates no new rows.
- If the HMAC secret leaks: an attacker with a teacher session could forge provenance for that teacher's own lessons (bounded), but cannot read other data, bypass RLS, or delete audit rows. If the **service-role** key leaks under A, the attacker gets full DB/Vault access. This is the key blast-radius difference.
- Neither design can prove that a real OpenAI call happened; both trust the server process. B additionally trusts canonicalisation and Vault secret custody; A additionally trusts a full-privilege key.
- If the app ever holds a service-role key (A) then B's Vault secret is also exposed to it — the designs are not meant to be combined.

---

## 6. Trigger and `auth.uid()` compatibility findings (PROVEN)

1. Insert guard does **not** use `auth.uid()`; works with service role (ownership/version checks only).
2. Update/approval guard uses `auth.uid()` but falls back to `old.teacher_id` → service role can approve as the teacher (`SVC_APPROVE` succeeded). **Approval must remain on the authenticated user client**; a stricter guard (`auth.uid() IS NOT NULL` for draft→approved) is a separate, optional hardening change.
3. `no_delete` trigger fires for every role (service role DELETE of a context rejected).
4. `agent_runs` has no triggers → deletion/forgery must be prevented by grants/RLS (both designs).
5. Insert guard does not validate provenance/context/agent-run kind/status → the trusted writer/RPC must validate in code/SQL; optional migration-020 trigger strengthening could add DB-level consistency checks (agent_run kind/lesson/status/prompt/schema) as defence-in-depth.
6. Approval-of-pre-existing-forged-drafts: a draft forged before migration 020 remains approvable unless data is cleaned/audited; recommend a one-time audit/cleanup step with the migration.

---

## 7. Cross-feature impact matrix

All writers use `requireActionRole("teacher")` + the user-scoped SSR client; no client components or scripts write these tables (test harness excepted).

| ID | Writer (file:line) | Operation | Privileges today | Breaks if grants revoked (full A/B) | A change | B change |
|---|---|---|---|---|---|---|
| W1 | `lesson-context.ts:79-95` (recordRun) | `agent_runs` INSERT (lesson_context_generation, success/failure) | INSERT+SELECT; **errors swallowed** → context with NULL run id | context audit row denied | trusted writer `recordAgentRun` | signed run RPC or combined signed context RPC |
| W2 | `lesson-context.ts:313-348` | `lesson_contexts` INSERT | INSERT | generation cannot persist | trusted writer/RPC | `create_lesson_context_signed` |
| W3 | `lesson-objectives.ts:77-88` | `agent_runs` INSERT failed | INSERT (error ignored) | audit loss | trusted writer | signed run RPC |
| W4 | `lesson-objectives.ts:95-114` | `agent_runs` INSERT succeeded + FK use | INSERT+SELECT (checked) | objective analysis stops | trusted writer | signed run RPC |
| W5 | `assessments.ts:106-117` | `agent_runs` INSERT failed | INSERT (ignored) | audit loss | trusted writer | signed run RPC |
| W6 | `assessments.ts:124-139` | `agent_runs` INSERT succeeded + FK use | INSERT+SELECT (error ignored) | assessment audit link silently NULL | trusted writer | signed run RPC |
| W7 | `interventions.ts:88-103` | `agent_runs` INSERT succeeded (no failed row exists) | INSERT+SELECT (ignored) | audit/link loss; no failure audit | trusted writer + add failed row | signed run RPC + failure path |
| W8 | `analysis.ts:174-190` | `agent_runs` INSERT success/failure | INSERT+SELECT (ignored); live model recorded as analyzer.id + "" | analysis audit/link loss; provenance-quality gap | trusted writer + fix model metadata | signed run RPC + fix |
| W9 | `lesson-context.ts:392-399` | `lesson_contexts` UPDATE approval | UPDATE+SELECT | approval breaks if UPDATE revoked | **keep user-authenticated** | **keep user-authenticated** |
| R1 | `teacher/page.tsx:66-74` | `agent_runs` SELECT (own, kind lesson_analysis) | SELECT/RLS | no | unchanged | unchanged |
| R2 | `teacher/page.tsx:85-92`, `lesson-context.ts:376-382` | `lesson_contexts` SELECT | SELECT/RLS | no | unchanged | unchanged |
| T1 | `scripts/ai-learning/verify_019.sql` | fixtures INSERT contexts/runs; assertions | authenticated inserts (13 context inserts) | harness fails | needs owner/trusted path + new denial assertions | needs signed-path fixtures + verify_020 |
| T2 | `scripts/smoke/run.mjs` S-13 | static scan forbids `SERVICE_ROLE` in `src/**` | — | **A breaks S-13** until scan updated; B unaffected | update scan + bundle scan | add signer/HMAC scan |
| T3 | `scripts/ai/check_lesson_context*.cjs`, live smoke | no DB writes | — | no | no | no |

**Minimal variant (recommended first step):** revoke only `lesson_contexts INSERT` + `agent_runs DELETE/UPDATE`; keep `agent_runs INSERT` for non-context kinds but change its RLS WITH CHECK to `kind <> 'lesson_context_generation'`; add the signed lesson-context RPC. Then only W1/W2 (lesson-context) change; W3–W8 keep working; audit rows for other kinds remain self-reported (documented residual). The full variant moves all six writers to the signed/trusted path for complete audit integrity.

---

## 8. Security invariant comparison

| Invariant | Baseline today | Architecture A | Architecture B |
|---|---|---|---|
| No student/anon access to private contexts | Enforced | **Enforced** (RLS/grants unchanged) | **Enforced** (RLS/grants unchanged) |
| Teachers only their own lessons | Enforced | **Enforced** — RLS/guards stay; service writer must re-check ownership (service role bypasses RLS) | **Enforced** — RPC validates `auth.uid()` + ownership |
| Cannot forge provider/model/prompt/schema/source | **FAIL** (proven) | **Partial** — derived server-side, but trust shifts to server code + full-bypass service key; DB does not attest | **Enforced (design)** — HMAC over canonical provenance+payload; trust shifts to server signer + HMAC secret; no DB-level attestation of a real API call |
| Cannot delete audit records | **FAIL** (proven) | **Enforced** by revoking DELETE; writer has no delete path | **Enforced** by revoking DELETE; RPC has no delete path |
| Context payload/version immutability | Enforced | **Enforced** (update guard unchanged) | **Enforced** (guard unchanged + signature binds payload) |
| Exactly one approved context | Enforced | **Enforced** | **Enforced** |
| Atomic approval/supersede | Enforced | **Enforced** (user client) | **Enforced** (user client) |
| Failed generations cannot be approved | Enforced | **Enforced** | **Enforced** |
| Honest audit | **FAIL** | **Partial** — only as honest as writer/key custody | **Partial** — only as honest as signer/secret custody (Vault readable by service_role) |
| No service-role/HMAC secret client-side | Enforced (no service key today) | **At risk** — introduces full-bypass server secret; needs import guard + bundle scan + rotation | **At risk but capability-limited** — HMAC secret signs only these writes; no DB bypass if never co-located with service key |
| No answer keys/PII/keys to OpenAI | Enforced (prior harnesses) | **Enforced** (AI layer unchanged) | **Enforced** (AI layer unchanged) |

---

## 9. Migration 020 proposals (for approval — NOT CREATED)

### 9.1 Common grant changes (required by BOTH architectures)

```sql
-- PROPOSED, NOT APPLIED
revoke insert, update, delete on table public.agent_runs      from authenticated;  -- full variant
revoke insert                 on table public.lesson_contexts from authenticated;
grant  select                 on table public.agent_runs      to authenticated;
grant  select, update         on table public.lesson_contexts to authenticated;   -- approval stays
```

Minimal variant instead keeps `agent_runs INSERT` and replaces its INSERT policy with:
```sql
-- PROPOSED policy change (minimal variant)
drop policy "Teachers record their own agent runs" on public.agent_runs;
create policy "Teachers record non-context runs" on public.agent_runs for insert to authenticated
  with check (teacher_id = auth.uid() and public.is_teacher() and kind <> 'lesson_context_generation');
```

### 9.2 Architecture A (PROPOSED)

Grant changes + `record_lesson_context_generation(...)` RPC (see §4.4), executable only by `service_role`; optional revoke of `service_role` UPDATE/DELETE/TRUNCATE on both tables. No new table/column strictly required; optional `request_id` idempotency column/index for retry dedupe.

### 9.3 Architecture B (PROPOSED)

Grant changes + `provenance_receipts` table + `create_lesson_context_signed(...)` RPC (see §5.3), executable by `authenticated`, with Vault secret `lesson_context_provenance_hmac_v1` and matching server env secret. Full variant additionally routes W3–W8 through a `record_agent_run_signed(...)` RPC.

### 9.4 Shared prerequisites before applying either migration

- Update `scripts/ai-learning/verify_019.sql` (13 authenticated context inserts) and add `verify_020.sql`.
- Deploy code and migration together (migration alone = AI generation outage; code alone = no protection).
- One-time audit/cleanup of pre-020 forged drafts (they remain approvable otherwise).
- Update `scripts/smoke/run.mjs` (A: S-13 scan; B: add signer scan), `.env.example`, `docs/DEPLOYMENT.md`.
- Clean rehearsal 001→020 + verify suites; local dev/CI needs the new secret configured or AI generation fails closed (no spend).

---

## 10. Exact application files that would change

**Common:** `src/app/actions/lesson-context.ts` (W1/W2), `scripts/ai-learning/verify_019.sql`, new `scripts/ai-learning/verify_020.sql`, `.env.example`, `docs/DEPLOYMENT.md`.

**Architecture A adds:** new `src/lib/supabase/service-role.ts` (server-only client + configured guard), new `src/lib/server/provenance/trusted-writer.ts`, changes to W3–W8 files (`lesson-objectives.ts`, `assessments.ts`, `interventions.ts`, `analysis.ts`) for the full variant, `scripts/smoke/run.mjs` S-13 update.

**Architecture B adds:** new `src/lib/server/provenance/sign-provenance.ts` (canonical serialization + HMAC via `node:crypto`, fail-closed if secret missing), changes to the same W1–W8 files only for the full variant, optional `scripts/ai/check_provenance_hmac.cjs` + `package.json` check:ai entry.

**No changes:** teacher page/panel, auth helpers, `src/lib/supabase/server.ts`, migrations 001–019, RLS read policies, approval logic, AI provider adapter.

---

## 11. Environment / secret requirements

| Design | Secret | Where | Provisioning/rotation | Blast radius if leaked |
|---|---|---|---|---|
| A | `SUPABASE_SERVICE_ROLE_KEY` (server-only env) | Next.js server env (never `NEXT_PUBLIC_`) | Supabase dashboard rotate + env update + restart; bundle scan; CI scan; log hygiene | **Full DB read/write (RLS bypass) + Vault secret read + audit DELETE/TRUNCATE** |
| B | `AI_PROVENANCE_HMAC_SECRET` (server env) + matching `lesson_context_provenance_hmac_v1` in Supabase Vault | App env + Vault (read by postgres-owned SECURITY DEFINER function) | Create/rotate Vault secret + env together; versioned names (`_v1`/`_v2`) dual-verify rollout | Forge provenance for the attacker's own teacher lessons via the RPC (bounded); no DB read/delete beyond grants; still can't read other teachers' data |

**UNKNOWN:** hosted-Supabase Vault availability/ACLs and function-owner rights; whether target environments permit the required `vault.decrypted_secrets` read; PostgREST body limits for signed context text; clock skew tolerance in production.

---

## 12. Rollback and recovery plans

- **A rollback:** re-grant `insert, update, delete on agent_runs` and `insert on lesson_contexts` to authenticated (and restore service_role grants if narrowed); revert action code. Rolling back re-opens the forgery — treat as a security regression, not a normal rollback.
- **B rollback:** re-grant the same; drop/disable the signed RPC (revoke execute) and keep receipts table inert; revert action code. Re-opens the forgery.
- **Incident recovery (common):** rotate the credential (service key or HMAC secret), review `agent_runs`/`lesson_contexts` for suspicious rows, audit pre-existing contexts, add external log retention until audit deletion is closed, and re-run security harnesses.
- **Data cleanup:** pre-020 forged drafts may remain approvable; run a one-time review of existing contexts (provider/model/prompt/schema provenance vs known generation history) and mark/quarantine suspicious rows before enabling approval.

---

## 13. Risks and unresolved questions

1. **Service-key trust (A):** full RLS bypass, Vault read, audit DELETE/TRUNCATE; no existing service-role usage in the app today; smoke S-13 enforces the opposite invariant.
2. **HMAC complexity (B):** canonicalisation (exact text), replay/nonce table, timestamp window, secret rotation dual-custody, production Vault parity — all **UNKNOWN until implemented/rehearsed**.
3. **Neither design attests a real OpenAI call:** both trust server code to report provider/model honestly; DB can only enforce consistency of what the server signs/writes.
4. **Approval guard fallback:** `coalesce(auth.uid(), old.teacher_id)` allows a service-role/owner path to approve; optional stricter guard needed for defence-in-depth (separate change).
5. **Idempotency:** no request id today; retries duplicate audit rows (and paid calls). A needs an optional column; B gets it from receipts. Pre-call idempotency (avoiding double AI spend) needs a new “started” status or separate reservation — out of scope.
6. **Cross-feature scope:** full fix must update 6 writers; minimal fix leaves W3–W8 self-reported (documented residual). Decide scope.
7. **Tests/infra:** `verify_019.sql` (13 authenticated inserts) must be updated; S-13 scan must change under A; clean rehearsal 001→020 needed.
8. **Pre-existing forged rows:** migration 020 does not validate existing data; approval of a pre-020 forged draft remains possible until cleanup.
9. **Local vs hosted parity:** roles/Vault ACLs/pgcrypto schema may differ in hosted Supabase (UNKNOWN).
10. **Locking:** per-lesson `FOR UPDATE` performance at scale untested.

---

## 14. Recommended approach (with evidence)

**Recommend Architecture B — HMAC-signed SECURITY DEFINER RPC — scoped in two steps.**

**Why B (evidence-based, not aesthetics):**

1. **Existing architecture is deliberately service-role-free.** No `src/` file references `SERVICE_ROLE` today; `scripts/smoke/run.mjs` S-13 *enforces* that. Architecture A introduces the first full-RLS-bypass credential into the application server and requires weakening that guard.
2. **Smaller blast radius:** PROVEN that a leaked `service_role` key gives full DB read/write (RLS bypass), audit DELETE/TRUNCATE, **and Vault secret read**. A leaked HMAC secret only allows forging provenance for lessons the attacker can already authenticate for; it cannot read other tenants, bypass RLS, or delete audit rows.
3. **Atomicity:** B's single signed RPC inserts audit + context + receipt in one transaction, fixing the orphan/duplicate/race windows that exist today (and that A only fixes by adding a service-role RPC anyway).
4. **Least privilege on the DB write path:** the RPC is EXECUTE-granted to `authenticated` but gated by a server-held signature; direct INSERT grants are revoked. A's service-role-only RPC is gated only by a credential that can do anything.
5. **Approval stays untouched** on the user client in both designs.

**Why stepwise:** Implement **B1** for lesson-context writes first: revoke `lesson_contexts INSERT`, revoke `agent_runs DELETE/UPDATE`, restrict direct `agent_runs INSERT` to `kind <> 'lesson_context_generation'` via the INSERT policy, add `provenance_receipts` + `create_lesson_context_signed` RPC + signer module; update `lesson-context.ts`, `verify_019`, add `verify_020`. This fixes the proven vulnerability with the smallest cross-feature footprint (other AI writers keep working; their audit rows remain self-reported → documented residual). **B2** extends the signed RPC to W3–W8 and revokes `agent_runs INSERT` entirely for full audit integrity.

**Acceptable fallback:** Architecture A (trusted-writer RPC via service role) if the team cannot commit to Vault provisioning/rotation and accepts the full-DB blast radius; it requires the same migration, service-role secret handling, S-13 update, and the same 6-writer changes. If A is chosen, also revoke `service_role` UPDATE/DELETE/TRUNCATE on these tables and keep approval authenticated.

**Migration 020 is genuinely required either way** — the grant/policy changes and the RPC/receipt objects cannot be expressed in application code; direct PostgREST access would otherwise bypass any client-side change. **The current implementation must remain unchanged until this proposal is approved**, because a partial deployment (migration without writer, or writer without migration) either breaks AI generation or leaves the forgery open.

---

## 15. Actions requiring explicit approval

1. **Choose architecture:** B (recommended) or A (fallback).
2. **Approve migration 020 creation** (not applying yet) for the chosen design, including grant/policy changes + RPC/receipt objects and the optional stricter approval-guard change.
3. **Approve the secret model:** HMAC secret in Vault + server env (B), or `SUPABASE_SERVICE_ROLE_KEY` in server env (A), plus rotation/incident runbook.
4. **Approve scope:** B1/minimal (lesson-context only, W1/W2) vs full (W1–W8, revoke all client `agent_runs` writes).
5. **Approve operational changes:** update `verify_019.sql`, add `verify_020.sql`, update `scripts/smoke/run.mjs` S-13/bundle scans, `.env.example`, `docs/DEPLOYMENT.md`, clean-DB rehearsal 001→020.
6. **Approve a one-time audit/cleanup plan** for pre-020 lesson contexts (forged drafts remain approvable until reviewed).
7. **Approve a separately budgeted live OpenAI smoke test** (still not run; no cost figure asserted without operator-verified pricing).

**No implementation has been started. No source code, migration, database object, RLS/grants, environment file, or dependency was changed; no commit/push/deploy; no real OpenAI call or paid service occurred; migrations 001–019 are untouched.**

---

## Appendix — investigation evidence (commands / probes, all rolled back)

- Vulnerability: forged `agent_runs` + `lesson_contexts` insert + approval under teacher JWT (`INSERT 0 1`, `INSERT 0 1`, `UPDATE 1`; old approved superseded; one approved); `ROLLBACK` restores 7 contexts / 1 approved / 9 runs.
- Grants/policies/triggers queried from `information_schema.role_table_grants`, `pg_policies`, `pg_trigger`, `pg_proc`; insert guard `auth.uid()`-independent; update guard uses `auth.uid()` with `old.teacher_id` fallback.
- Service role: `rolbypassrls = true`; `auth.uid() IS NULL`; context insert allowed; no-delete trigger fires; agent_runs DELETE works.
- Vault/pgcrypto: `supabase_vault 0.3.1`, `pgcrypto 1.3`; `extensions.hmac` works; `postgres` can read `vault.decrypted_secrets` (0 secrets); `authenticated` denied; `service_role` can read.
- Writers/readers enumerated from source (`rg`/grep with line numbers); no client components or scripts write these tables except `verify_019.sql`.
- Repo/DB unchanged before/after (worktree fingerprint identical, ledger 19, no 020).
