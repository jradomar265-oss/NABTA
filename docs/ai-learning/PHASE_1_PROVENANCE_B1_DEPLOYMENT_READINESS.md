# B1 Deployment Readiness — Lean Review

**Date:** 2026-11-17 · **Branch:** `ui/brainly-v2` · **HEAD:** `a75ada0` · **Review type:** read-only, one lead agent, no tests rerun.
**Status:** **READY WITH EXPLICIT CONDITIONS** (see §7).

---

## 1. What was actually verified in this review (read-only inspection)

- Repo/DB state unchanged: HEAD `a75ada0`, **93 working-tree entries, 0 staged**; migration ledger **19**, migration 020 **not applied**, receipts table/RPC **absent**, Vault **0** secrets, main DB still 7 contexts / 9 runs.
- **Signer** (`src/lib/server/provenance/sign-lesson-context.ts`): all 16 variable fields are present and canonicalised — request id, issued/expiry epoch, teacher id, lesson id, agent-run id, provider, model, prompt version, schema version, source hash, expected version, previous context id, status, error message, context text; `node:crypto` `createHash`/`createHmac`; secret must be ≥32 UTF-8 bytes, missing/short fails closed.
- **Migration 020** (`202611010020_lesson_context_provenance.sql`):
  - RPC `record_lesson_context_signed(...)` is `security definer` with `set search_path = public, extensions, pg_temp`, reads `vault.decrypted_secrets` by fixed name `lesson_context_provenance_hmac_v1`, fails closed if the secret is null, verifies HMAC with constant-work comparison, then checks replay, expiry, ownership, version/previous and inserts atomically.
  - `revoke all … from public, anon; grant execute … to authenticated` for the RPC; helper and receipts table have no client grants/policies.
  - `agent_runs`: `revoke update, delete from authenticated; grant select, insert`; INSERT policy `teacher_id=auth.uid() AND is_teacher() AND kind <> 'lesson_context_generation'`.
  - `lesson_contexts`: `revoke insert; grant select, update`; old INSERT policy dropped (RPC is the only creation path); approval UPDATE retained.
- **Action** (`src/app/actions/lesson-context.ts`): signing-config check and secret read happen **before** provider resolution/generation; persistence only through `record_lesson_context_signed`; **no direct `agent_runs`/`lesson_contexts` inserts**; the three `lesson_contexts` table references are reads/approval UPDATE; approval remains the authenticated single-statement UPDATE; failure paths are signed failed-audit requests; no unsigned fallback and no service-role client.

## 2. Reused from previous, already-executed results (not rerun)

| Evidence | Result (prior run) |
|---|---|
| Offline signer/protocol harness | **122/122 PASS** (known vector, canonical order, tamper matrix, fail-closed secret, action contract) |
| `verify_020.sql` (fresh 001→020 rehearsal DB) | **68/68 PASS**, 0 SQL errors, rollback clean |
| `verify_019.sql` (post-020) | **70/70 PASS** |
| Clean 001→020 rehearsal | **20/20 migrations**, 0 errors; verify_016/017/018 also exited 0 |
| `tsc`, scoped ESLint, `check:ai`, `check:world` | all pass; production build PASS |
| Secret/bundle scans | `.next/static` secret/protocol hits 0; `src/** SERVICE_ROLE` 0 |

No targeted test was rerun; no unresolved property required one.

## 3. Critical security properties — assessment

| Property | Verdict | Basis |
|---|---|---|
| HMAC covers all security-sensitive fields | **PASS (static + prior tests)** | 17 fields incl. teacher/lesson/run/provider/model/prompt/schema/source/version/previous/status/error/context/request/expiry; tamper matrix passed |
| Replay protection | **PASS** | one-use request id in signed payload; receipt PK; duplicate → `request already used`; checked after signature (no oracle) |
| RPC ownership / `search_path` / EXECUTE | **PASS** | definer, pinned `public, extensions, pg_temp`; public/anon revoked; authenticated execute only; RPC re-checks `auth.uid()`+role+ownership |
| Direct forge/delete by authenticated | **PASS by SQL design** | context INSERT revoked+policy dropped; agent_runs UPDATE/DELETE revoked; kind-exclusion prevents fake signed-generation audit rows |
| Vault secret closed to untrusted roles | **PASS locally / UNKNOWN hosted** | local probe: authenticated/anon denied; postgres-owned function can read; no client grants; hosted ACL parity not proven |
| Missing/mismatched secret fails closed | **PASS** | signer returns null/throws and action stops before provider call; RPC raises if secret absent; mismatch → invalid signature |

## 4. Hosted Supabase items still UNKNOWN

1. Vault extension availability/ACL parity and whether the deployed SECURITY DEFINER owner (migration role) can read `vault.decrypted_secrets`.
2. `extensions` schema/pgcrypto availability and schema-qualified `hmac`/`digest` resolution on the hosted project.
3. PostgREST body limit vs. the RPC's 200 k context-text bound.
4. Server/DB clock-skew tolerance for the 120 s issued-at window.
5. Secret-manager/env propagation and restart behavior on the hosting platform.
6. `service_role` (if ever used elsewhere) can read Vault secrets; B1 does not use it.

These are **verification conditions**, not code defects; all must be confirmed on a staging/target copy before enabling signing.

## 5. Legacy forged-record risk

Migration 020 does not mutate existing data. Drafts/contexts forged before 020 remain **approvable** by the owning teacher (approval is a human action on an existing draft). Recommendation (no data change performed):

1. Run the read-only audit query from the B1 report §15: contexts with missing/mismatched `agent_run_id`, kind, lesson, status, provider, model, prompt/schema, or unreproducible `source_hash`.
2. Have an operator/teacher review the flagged list; quarantine by regenerating a signed context version (not by deleting rows).
3. Preserve audit rows; no destructive cleanup without separate approval.
4. Optional later hardening: approval-time provenance check (e.g. require a matching signed receipt) — not part of B1.

## 6. Deployment sequence (for the separate approval)

1. **Approve** migration 020 + signer deployment and the secret model.
2. Backup/snapshot target; record `schema_migrations` and object state.
3. On a staging/target copy, **prove hosted Vault prerequisites** (§4) before touching production.
4. Generate a random ≥32-byte secret; create Vault secret `lesson_context_provenance_hmac_v1`; set the **same** value in the server-only env `LESSON_CONTEXT_PROVENANCE_SECRET` (never client/source/chat).
5. Apply migration 020, then deploy the signer/action in the same window (generation fails closed in between; no unsigned fallback).
6. Run `verify_020.sql` and post-020 `verify_019.sql` on the target.
7. Mock-mode smoke: generate → new signed version; approve → one approved + previous superseded; provider-config failure → signed failed audit, no context; verify other AI writers still insert `agent_runs`; verify direct context INSERT / audit DELETE are denied.
8. Monitor generic RPC errors; keep rollback runbook. **Rollback re-opens the forgery** — treat as security regression and require incident review. Rotate/revoke by updating Vault + env together (emergency revocation = change Vault first; writes fail closed).

## 7. Final status

**READY WITH EXPLICIT CONDITIONS.**

- **No code/migration blocker found** in the reviewed B1 design.
- Conditions: (a) hosted Vault/pgcrypto/function-owner parity proven on a target copy; (b) secret provisioned and matching in both Vault and server env; (c) migration 020 + signer deployed together; (d) post-apply verification + Mock smoke completed; (e) pre-020 forged drafts audited/reviewed (no destructive cleanup); (f) rollback acknowledged as a security regression.
- Migration 020 remains **not applied**; no deployment, no commits, no paid API calls, no data modified.
