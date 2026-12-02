# Phase 1 — Provenance B1: HMAC-Signed Lesson-Context Implementation Report

**Date:** 2026-11-17 · **Branch:** `ui/brainly-v2` · **HEAD:** `a75ada0` (unchanged; nothing committed)
**Scope:** B1 only — secure lesson-context generation via HMAC-SHA256-signed SECURITY DEFINER RPC. B2 (other AI writers) deferred.
**Status:** implemented, tested in an isolated rehearsal database; **migration 020 NOT applied to the main database**; no deployment, no commit, no paid API calls.

Legend: **IMPLEMENTED** · **TESTED** (executed) · **REHEARSED** (isolated disposable DB, dropped) · **UNKNOWN** · **REQUIRES APPROVAL**.

---

## 1. Initial and final Git state

| | Initial (preflight) | Final |
|---|---|---|
| Branch | `ui/brainly-v2` | `ui/brainly-v2` |
| HEAD | `a75ada0` | `a75ada0` |
| Working-tree entries | **89** | **93** (22 modified, 71 untracked) |
| Staged changes | 0 | 0 |
| Commits ahead of `a75ada0` | 0 | **0** |
| Migrations on disk | 19 | **20** (020 created, not applied) |
| Migration ledger (local DB) | 19 | **19** (020 not applied) |

Existing user work preserved (all prior Phase-1/upgrade/hardening changes untouched). No reset/clean/stash/checkout/delete.

---

## 2. Files created and modified

**Created**
| File | Purpose |
|---|---|
| `supabase/migrations/202611010020_lesson_context_provenance.sql` | B1 migration: receipts, constant-work compare helper, signed RPC, grants/policy narrowing (389 lines; **not applied**) |
| `scripts/ai-learning/verify_020.sql` | Transactional SQL harness for migration 020 (68 assertions) |
| `src/lib/server/provenance/sign-lesson-context.ts` | Server-only HMAC-SHA256 signer + canonical serialisation (136 lines) |
| `scripts/ai/check_lesson_context_provenance.cjs` | Offline protocol/signer harness (122 checks) |
| `docs/ai-learning/PHASE_1_PROVENANCE_B1_IMPLEMENTATION_REPORT.md` | This report |

**Modified**
| File | Change |
|---|---|
| `src/app/actions/lesson-context.ts` | `generateLessonContext` now fails closed without signing, derives provenance server-side, signs, and persists ONLY through `record_lesson_context_signed`; removed direct `agent_runs`/`lesson_contexts` inserts and version-retry; failed attempts are signed audit requests; approval unchanged |
| `scripts/ai-learning/verify_019.sql` | Updated for post-020 grant reality (authenticated INSERT denial, owner-path fixtures, new grant assertions): **70 assertions** |
| `scripts/ai/tsconfig.check.json` | Includes `src/lib/server/**` so the signer compiles for the offline harness |
| `package.json` | `check:ai` also runs `check_lesson_context_provenance.cjs` (no dependency changes) |
| `.env.example` | Documents server-only `LESSON_CONTEXT_PROVENANCE_SECRET` (placeholder only) |
| `docs/DEPLOYMENT.md` | Canonical B1 env/secret/Vault provisioning, rotation and revocation; no 020 application instructions beyond the approved procedure |

**Not changed:** migrations 001–019, other actions, teacher/student UI, RLS read policies, approval logic, provider adapters, dependencies, `.env.local`, main database.

---

## 3. Migration 020 design (PROPOSED — NOT APPLIED)

### 3.1 Objects

1. **`public.lesson_context_provenance_receipts`** — one-use signed-request receipts:
   `request_id uuid PK`, `teacher_id` FK profiles CASCADE, `lesson_id` FK lessons CASCADE, `agent_run_id` FK agent_runs CASCADE, `context_id` FK lesson_contexts SET NULL, `status check in ('succeeded','failed')`, `issued_at timestamptz`, `created_at` default now().
   Index `(lesson_id, created_at desc)`; RLS enabled; **revoke all from public/anon/authenticated; no policies** (deny).
2. **`public.lesson_context_provenance_ct_eq(text,text)`** — constant-work comparison for two 64-char lowercase hex signatures (length check + full 64-iteration XOR accumulator); `set search_path = public, pg_temp`; execute revoked from public/anon/authenticated (owner-only).
3. **`public.record_lesson_context_signed(...17 args...) returns uuid`** — SECURITY DEFINER, owner migration role, `set search_path = public, extensions, pg_temp`, no dynamic SQL (details §6).
4. **Grants/policies**
   - `agent_runs`: `revoke update, delete from authenticated; grant select, insert` (INSERT retained for the other four AI writers); INSERT policy replaced with
     `teacher_id = auth.uid() AND is_teacher() AND kind <> 'lesson_context_generation'` so direct client writes can never masquerade as signed lesson-context generation.
     (Revoking `agent_runs INSERT` globally is deferred to B2.)
   - `lesson_contexts`: `revoke insert from authenticated; grant select, update`; old INSERT policy dropped → the signed RPC is the only creation path; approval stays a single-statement `UPDATE` on the user client.
   - RPC: `revoke all … from public, anon; grant execute … to authenticated` (RPC re-checks role/ownership/signature itself).
   - Receipts/helper: no client privileges, no RLS policies.
5. **Secret**: no secret in the migration; Vault ops step documented as a comment placeholder only.

### 3.2 Approval safety

The 019 update guard is unchanged: approval remains authenticated (single `{status:'approved'}` statement), immutable provenance/version/payload fields, failed generations unapprovable, one-approved partial unique index, atomic auto-supersede preserving prior audit. `verify_019` (post-020) and `verify_020` prove the approval path still works after the grant changes.

### 3.3 Pre-020 forged drafts

Migration 020 **does not mutate existing data**. Contexts forged before 020 remain approvable (approval is a human action on an existing draft); see §15 for the proposed audit/cleanup plan (not executed).

---

## 4. HMAC protocol and canonicalisation

### 4.1 Canonical payload (server signer and SQL verifier are byte-identical)

Fields, in this exact order (all coerced to strings):
```
["lcs1",
 request_id,
 issued_at_epoch,
 expires_at_epoch,
 teacher_id,
 lesson_id,
 agent_run_id,
 provider,
 model,
 prompt_version,
 schema_version,
 source_hash,
 expected_version,
 previous_context_id || "",
 status,
 error_message || "",
 context_text || ""]
```
- Each field is encoded **UTF-8**, hashed with **SHA-256**, lower-case hex.
- `canonical = "lcs1|" + hex(sha256(field_0)) + "|" + hex(sha256(field_1)) + … | + hex(sha256(field_16))` → 17 hex segments, 1109 chars.
- `signature = hex(HMAC-SHA256(key = Vault secret text, message = canonical UTF-8/ASCII bytes))` — 64 lower-case hex.
- `issued_at_epoch`/`expires_at_epoch` are integer seconds; validity window 300 s by default, enforced 0 < window ≤ 900 s and issued ≤ now+120 s.
- `previous_context_id` null → empty string; failed attempts have empty `context_text` and an error message; provider-config failures may use `provider = "unconfigured"` only for a **failed** audit (success requires `openai|mock`).
- Implementation: `node:crypto` (`createHash`, `createHmac`) in the server signer; `extensions.digest`/`extensions.hmac` (pgcrypto) in SQL. No custom cryptography.

### 4.2 Signed security-sensitive fields

Operation/domain (`lcs1`), request id, issued/expiry, teacher id, lesson id, agent-run id, provider, model, prompt version, schema version, source hash, expected version, previous context id, status, error message, and the **complete context text** are all covered. Any modification invalidates the signature; the RPC additionally validates semantics after signature verification.

### 4.3 Byte/format details

- Canonical string is ASCII hex + `|`, so no Unicode-normalisation ambiguity at HMAC time; field values are UTF-8-hashed.
- Signature comparison uses `lesson_context_provenance_ct_eq` (fixed 64-iteration work).
- Cross-language parity was independently proven twice: DB-agent SQL↔Python vector, and QA JS signer ↔ SQL verifier byte-identical canonical+H MAC for a synthetic test key. The offline harness includes a hardcoded known-vector HMAC test.

---

## 5. Vault secret storage and access-control evidence

**Local probe (non-persistent, rollback-verified):**
- `vault.create_secret('<test>', 'lesson_context_provenance_hmac_v1', …)` succeeds **inside a transaction**; count returns to **0** after `ROLLBACK` (no residue).
- `postgres` can read `vault.decrypted_secrets`; a postgres-owned SECURITY DEFINER function can read the decrypted secret and is callable by `authenticated` without exposing the value.
- `authenticated` is **denied** on schema/objects (`permission denied for schema vault`); `anon` has no grants; no `authenticated`/`anon` table grants on Vault objects; Vault is not exposed through PostgREST to clients.
- `pgcrypto 1.3` (`extensions.hmac`, `extensions.digest`) and `supabase_vault 0.3.1` are installed locally; Vault currently has **0 secrets** on the main DB.

**Storage model:** the same random secret exists in exactly two places — Supabase Vault under `lesson_context_provenance_hmac_v1` (read by the SECURITY DEFINER RPC) and the server-only env `LESSON_CONTEXT_PROVENANCE_SECRET` (used by the signer). The app never stores it in source, migrations, logs, browser bundles or committed env files. No service-role key is used.

**UNKNOWN:** hosted-Supabase Vault ACL/extension parity and the deployed function-owner's ability to read `vault.decrypted_secrets` are not verified in this environment (local proof only). Hosted parity is an explicit approval/verification step.

---

## 6. RPC security and permissions

- **Owner:** migration role (`postgres` locally); SECURITY DEFINER so it can read Vault and write tables while bypassing client RLS.
- **`search_path`:** fixed `public, extensions, pg_temp` (Vault and extensions schema-qualified explicitly).
- **EXECUTE:** revoked from `public` and `anon`; granted to `authenticated` only. Callers still need a valid signature.
- **Input validation:** `auth.uid()` present; `p_teacher_id = auth.uid()`; teacher role; lesson ownership; status allow-list; provider allow-list (success: `openai|mock`; failed audit may use `unconfigured`); model/source-hash/prompt/schema/context length bounds; succeeded requires non-empty model, source hash and JSON-object context; failed rejects non-empty context; version/previous binding; expiry window; request/agent-run ids required.
- **Signature first:** signature is verified (and secret loaded) before the replay lookup, so an invalid/unsigned request learns nothing about request-id state. Constant-work comparison; no secret or field values in errors.
- **Atomicity:** one RPC transaction; `FOR UPDATE` per lesson serialises version allocation; version = signed `expected_version` = `max+1`; previous context id must match signed value; inserts run+context (success) or audit only (failed); receipt inserted last; receipt unique-violation mapped to `request already used` and the whole transaction rolls back.
- **Returns:** only the context id (success) or agent-run id (failed audit) — minimum necessary result.
- **No dynamic SQL.**

---

## 7. Authentication and ownership enforcement

- The server action uses the existing `requireActionRole("teacher")` (session-derived identity, DB role check).
- The lesson is read with the **user-scoped** SSR client and checked to be owned by the session user before any signing/provider work.
- The RPC independently re-derives `auth.uid()`, re-checks the teacher role, re-checks lesson ownership, and requires `p_teacher_id = auth.uid()`; the signed payload binds the teacher and lesson ids.
- Client-supplied provenance is never trusted: provider/model/prompt/schema/source hash/context/expected version/previous id are derived by the server (generator run metadata, `lessonContextSourceHash`, DB latest-context read, parse result) and then signed; the RPC re-validates them against live state.
- Approval still requires the authenticated owner: single `UPDATE {status:'approved'}` gated by role + ownership + 019 guard.

---

## 8. Replay protection

- Server generates a random `request_id` UUID per signed write and `agent_run_id` per attempt.
- The RPC rejects a request id that already exists (checked after signature verification; DB receipt primary key is the final concurrent guard mapped to `request already used`).
- An exact replay of a captured signed request cannot create new rows (request id is bound into the signature and receipt PK); replays are rejected, and the existing context id is **not** returned on replay (fail closed).
- `agent_runs.id` is supplied by the server and is a PK: duplicate audit-row ids also fail.
- Validity window bounds exposure (300 s default; ≤900 s enforced; issued-at future tolerance 120 s).

---

## 9. Transactional guarantees

- Audit row + context row + receipt are written by one PL/pgSQL function = one transaction.
- Failure windows of the old two-call design are closed: no orphan `succeeded` audit row without a context; no context without an audit row; no partial receipt; any trigger/RPC error rolls back all three.
- Per-lesson `FOR UPDATE` plus signed `expected_version`/`previous_context_id` prevents duplicate versions under concurrency (concurrent loser fails closed with a generic save error; no retry/duplicate spend in the action).
- Failed generations (`status='failed'`) insert only the audit row + receipt; no context version is created and none can be approved.
- The 019 context insert triggers still fire inside the RPC transaction (ownership/version/draft/previous/agent-run-owner invariants re-checked).

---

## 10. Existing AI feature compatibility (B1 must not break the other four writers)

`agent_runs` INSERT remains granted to `authenticated`; the existing `requireActionRole` + user-client pattern for the other writers is unchanged. The INSERT policy now excludes only `kind = 'lesson_context_generation'`, so:

| Writer | Effect of B1 |
|---|---|
| `lesson-objectives.ts` (`lesson_analysis`, failure+success) | unaffected (kind allowed) |
| `assessments.ts` (`challenge_generation`, failure+success) | unaffected |
| `interventions.ts` (`intervention_generation`) | unaffected |
| `analysis.ts` (`learning_analysis`) | unaffected |
| `lesson-context.ts` (lesson-context generation) | now signed RPC only |
| `lesson-context.ts` approval (context UPDATE) | unaffected (UPDATE retained) |
| Teacher page reads (`agent_runs` `lesson_analysis`, `lesson_contexts`) | unaffected (SELECT retained + RLS) |
| Students/anon | still denied |

`verify_020` explicitly asserts another AI kind (`lesson_analysis`) remains insertable by an authenticated teacher after 020, and that approval/one-approved/supersede behavior is preserved. `verify_019` re-validates the lesson-context lifecycle under the new grants.

---

## 11. Security test results (executed)

**SQL: `verify_020.sql` — 68/68 PASS** in a fresh 001→020 rehearsal DB, 0 SQL errors, all inside one `BEGIN…ROLLBACK` (`POST_ROLLBACK|0|0|0|0`). Coverage:
- Structure/grants/policies: receipts table/RLS/deny; helper exists owner-only; RPC signature/exists; `agent_runs` SELECT/INSERT only; `lesson_contexts` SELECT/UPDATE only; old INSERT policy dropped; other AI kind still insertable.
- Valid SQL-computed signature succeeds: audit+context+receipt atomic, version/previous correct, draft context.
- Tampering of every signed field rejected (context, provider, model, prompt/schema versions, source hash, teacher, lesson, agent-run, request id, issued/expiry, expected version, previous id, status, error message, signature).
- Expired, future-issued, oversized-window, replayed, duplicate request id rejected; missing Vault secret fails closed.
- Student/anon/other-teacher rejected; receipt/helper not client-readable; direct authenticated `lesson_contexts INSERT` denied; direct `agent_runs UPDATE/DELETE` denied; direct insert of kind `lesson_context_generation` denied.
- Failed-status path: audit row only, no context, receipt status failed/context null; provider-configuration failures are accepted as `provider='unconfigured'` for failed audits only (successful generations require `openai|mock`) — covered by 020.51b–d.
- Exactly one approved preserved; signed v2 approved auto-supersedes v1 with audit preserved.
- Cross-language HMAC vector included (SQL verifier matches independent computation).

**Offline signer harness: `check_lesson_context_provenance.cjs` — 122/122 PASS**:
known-vector signature; 17-field canonical order/length; determinism; per-field tamper matrix; missing/empty/short secret fail-closed; `provenanceSigningConfigured` matrix; no secret in errors; 64 lower-case hex; action RPC contract (all 17 `p_*` params, no direct `agent_runs`/`lesson_contexts` INSERT, signing-config check before provider generation, approval retained); signer server-only guards (window throw, Node runtime, `node:crypto`, not `"use server"`, no service-role usage).

**Auth/ownership:** unauthenticated/student/non-owner rejection and owning-teacher success are covered by `verify_020` (role simulation) and the action's existing `requireActionRole`/ownership gates; no app-level E2E was possible because migration 020 is not applied (see §14).

### 11.1 Corrections made after independent QA review

1. **Provider-configuration failure audit gap (fixed).** Unknown/missing `AI_PROVIDER` is normalized to `provider='unconfigured'` in the action, and the RPC accepts `unconfigured` **only for `status='failed'`** (successful generations still require `openai|mock`). `verify_020` now asserts this path (020.51b–d), so provider-configuration failures produce a signed failed audit row rather than only a console log.
2. **Wrong env name in migration comment (fixed).** The ops comment now consistently says `LESSON_CONTEXT_PROVENANCE_SECRET` (matches the signer, `.env.example`, and deployment docs).
3. **Replay-check ordering (hardened).** Signature verification now runs **before** the replay lookup, so an invalid/unsigned request cannot probe request-id state; the receipt primary key still guards concurrent duplicates.
4. **verify_020 execution independently reproduced** by the Lead in a controlled fresh 001→020 rehearsal DB: **68/68 PASS**, 0 SQL errors, `POST_ROLLBACK|0|0|0|0`.

**Database security:** direct authenticated write paths are denied as above; Vault values are not readable by authenticated/anon (probe evidence §5); RPC cannot be executed without a valid signature; no service-role secret exists client-side (SERVICE_ROLE scan = 0).

---

## 12. Regression test results (executed)

| Check | Result |
|---|---|
| `npx tsc --noEmit` | **exit 0** |
| scoped `npx eslint` (signer, action, harness) | **exit 0** |
| `npm run check:ai` | **PASS** — 7 previous suites + **155** lesson-context checks + **122** provenance checks, exit 0 |
| `npm run check:world` | **PASS** |
| `npm run build` | **PASS** (`Compiled successfully`) |
| `.next/static/**` secret/protocol scan | **0** hits (`LESSON_CONTEXT_PROVENANCE_SECRET`, Vault name, RPC name, `SUPABASE_SERVICE_ROLE_KEY`, key patterns) |
| `src/**` `SERVICE_ROLE` scan | **0** references (existing invariant preserved) |
| Existing `verify_019.sql` (post-020 harness) | **70/70 PASS**, 0 failures, 0 SQL errors (rehearsal DB) |
| Main DB untouched | ledger **19**, no 020 objects, vault **0** secrets, 7 contexts / 9 runs / 1 approved |
| No commits/push/deploy | confirmed (HEAD `a75ada0`, 0 commits ahead, 0 staged) |

`check:smoke` was **not run** (it requires a service-role credential / external configuration; not required for B1 and not authorized). No real OpenAI calls were made; the Mock path is unchanged at the AI layer.

---

## 13. Migration rehearsal results

**Disposable database** created in the local cluster, bootstrapped with a Supabase-compatible minimal `auth` schema (`auth.users`, `uid/jwt/role` SECURITY DEFINER helpers), roles, `extensions` schema + pgcrypto, and `supabase_vault`. Then:

- Applied **migrations 001→020 in one pass: 20/20 OK, 0 errors** (all files in filename order; 019 untouched, 020 new).
- Harnesses:
  - `verify_016.sql` → exit 0, no SQL errors (competition harness summary emitted; DB-agent run reported 32/32).
  - `verify_017.sql` → **20/20**, 0 failures.
  - `verify_018.sql` → **22/22**, 0 failures.
  - `verify_019.sql` (updated) → **70 passed / 0 failed**.
  - `verify_020.sql` → **68 passed / 0 failed**, `POST_ROLLBACK|0|0|0|0` (includes the provider-configuration failure audit path with `provider='unconfigured'`).
- Disposable DB **dropped**; main DB verified unchanged (no 020 objects, ledger 19, 0 Vault secrets).

This independently reproduces `verify_020` execution (QA's earlier attempt on a dropped ad-hoc DB could not be repeated; the Lead re-ran it in this controlled rehearsal).

---

## 14. Known limitations and residual risks

1. **Migration 020 is not applied to the main/local database.** Until it is approved and applied together with the signer and Vault secret, lesson-context generation in the running app **fails closed** (“provenance signing is not configured” / RPC missing). There is no unsigned fallback.
2. **Pre-020 forged drafts remain approvable** (approval is a human action on an existing draft). Migration 020 intentionally does not mutate data; cleanup requires separate approval (§15).
3. **Hosted-Supabase parity UNKNOWN:** Vault ACLs, `extensions`/pgcrypto schema, and whether the deployed SECURITY DEFINER owner can read `vault.decrypted_secrets` are proven only locally. Verify on the target environment before enabling.
4. **Other AI writers remain self-reported (B2 deferred):** `lesson_analysis`, `challenge_generation`, `intervention_generation`, `learning_analysis` audit rows are still client-writable (kind allowed) — their provenance can be forged by the owning teacher and their audit rows deleted? DELETE revoked globally, so deletion is blocked; INSERT remains for those kinds. B2 is required for full audit integrity.
5. **No pre-call idempotency / “started” state:** a retry after a lost HTTP response can duplicate paid AI calls; duplicate audit/context rows are prevented by request id only if the same signed request is retried (the action currently generates a new request id per attempt). Not in B1 scope.
6. **Failed-audit best effort:** if the signing/RPC path itself fails after a generation failure, the action logs one generic console error and still surfaces the original generation error; no unsigned audit fallback exists.
7. **Secrets:** HMAC secret is readable by `service_role` if such a key were ever used (B1 does not use one); any admin/DBA/backup exposure of Vault is outside the app trust boundary. Rotation requires updating Vault + env together.
8. **Clock skew:** server and DB clocks must agree within the 120 s issued-at tolerance; default window 300 s. Hosted clock behaviour UNKNOWN.
9. **Body size:** the RPC bounds context text to 200 000 chars; PostgREST request-body limits for very large contexts are UNKNOWN until tested with the deployed stack.
10. **No proof of a real OpenAI call** is possible from the DB (server-process trust boundary); B1 prevents client forgery, not a compromised/buggy server.
11. **Approval-of-old-drafts** guard remains permissive for pre-020 rows; a future approval-time provenance check is recommended (separate change).
12. **Runtime E2E not performed** because 020 is not applied (and applying it was explicitly out of scope); SQL/offline tests cover protocol and DB behavior.

---

## 15. Pre-020 forged-record cleanup proposal (NOT executed)

Goal: identify lesson-context rows whose stored provenance does not match a legitimate signed generation, then review/quarantine — **no deletions or mutations without separate approval**.

Read-only detection query (proposal):
```sql
select c.id, c.lesson_id, c.version, c.status, c.provider, c.model,
       c.prompt_version, c.schema_version, c.created_at,
       r.id as agent_run_id, r.kind, r.lesson_id as run_lesson, r.status as run_status,
       r.provider as run_provider, r.model as run_model,
       r.prompt_version as run_prompt, r.schema_version as run_schema
from public.lesson_contexts c
left join public.agent_runs r on r.id = c.agent_run_id
where c.agent_run_id is null
   or r.id is null
   or r.kind is distinct from 'lesson_context_generation'
   or r.lesson_id is distinct from c.lesson_id
   or r.status is distinct from c.generation_status
   or r.provider is distinct from c.provider
   or r.model is distinct from c.model
   or r.prompt_version is distinct from c.prompt_version
   or r.schema_version is distinct from c.schema_version
order by c.created_at;
```
Plus: review contexts/agent_runs with suspicious timestamps/large version jumps, and any context whose `source_hash` cannot be reproduced from the current lesson source. On the current local DB, all 7 contexts/9 runs are Phase-1 test/E2E artifacts (v5 approved, v3 superseded, v6/v7 draft mocks) and were already reviewed in earlier phases; a production cleanup is a separate approved operation. Recommended handling: teacher-visible review list → manual quarantine (e.g. mark superseded by a fresh signed generation) → no destructive deletes; optionally add an approval-time provenance check in a later migration.

**Approval required before any cleanup query that writes or any destructive action.**

---

## 16. Exact steps required for a separately approved migration application

1. **Approve this report and B1 scope** (and decide B2 separately).
2. **Snapshot/backup** the target database and record current `schema_migrations`/object state.
3. **Create the Vault secret** on the target (admin/owner, not in source/migration):
   ```sql
   select vault.create_secret('<random 32+ byte secret>', 'lesson_context_provenance_hmac_v1',
     'B1 lesson-context provenance HMAC key');
   ```
4. **Set the server env** `LESSON_CONTEXT_PROVENANCE_SECRET` to the **same value** in the target’s secret manager (server-only, never `NEXT_PUBLIC_`), and confirm `.next/static` contains no secret.
5. **Apply migration 020 and deploy the signer/action together** (migration alone = generation outage; code alone = no protection). Order: secret + env configured → deploy code (fails closed until 020 exists) → apply 020 → restart.
6. **Run `scripts/ai-learning/verify_020.sql`** on the target (transactional, rolls back) and `verify_019.sql` post-020; verify the receipt/RPC exist and grants match.
7. **Smoke test with Mock mode** (`AI_PROVIDER=mock`) as the owning teacher: generate a new context → success (signed), approve it → one approved + previous superseded; then test a failed generation (e.g. missing OPENAI key with `AI_PROVIDER=openai`) → signed failed audit row, no context.
8. **Verify the other four AI features** still write `agent_runs` (objectives, challenges, interventions, analysis) and that direct client INSERT of `lesson_context_generation` / DELETE of agent runs is denied.
9. **Monitor:** logs for generic RPC errors; Vault secret presence; no fallback paths.
10. **Rollback (security regression):** restore prior grants (`insert on lesson_contexts to authenticated`, `update/delete on agent_runs`), redeploy prior code. This re-opens the forgery; an incident review is required. Data written under B1 remains valid.
11. **Rotation/revocation:** update Vault secret + server env together (new value) and restart; emergency revocation = change Vault secret without updating the server (all signed writes fail closed; reads/approval continue), then rotate both.

---

## 17. Confirmation of boundaries

- **No migration was applied** to the main/local database; 020 exists only as a file. The main DB ledger remains **19**; receipts/RPC absent; Vault 0 secrets; 7 contexts/9 runs unchanged.
- **No commits, pushes or deployments.** HEAD `a75ada0`; 0 staged; 0 commits ahead.
- **No real OpenAI requests or paid services** occurred. The signer/protocol tests use synthetic vectors; AI-layer tests remain offline/mocked.
- **No new dependencies**, no service-role client/key, no service-role fallback. `SERVICE_ROLE` references in `src/` remain **0**.
- **No secrets printed or stored** in source, migration, report, logs, `.env.example` (placeholder only) or `.env.local` (not modified).
- **Migrations 001–019 untouched**; other actions/UI/student/game/competition code unchanged.
- **No pre-020 data cleanup performed.**

**Awaiting approval to apply migration 020 + enable signing (steps in §16) and, separately, to proceed with B2.**
