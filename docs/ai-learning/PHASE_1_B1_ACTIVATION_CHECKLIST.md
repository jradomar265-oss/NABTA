# Phase 1 — B1 Activation Checklist

**Date:** 2026-11-17 · **Branch:** `ui/brainly-v2` · **HEAD:** `a75ada0` · **Status:** READY WITH EXPLICIT CONDITIONS
**Do not apply 020, create secrets, connect to hosted DB, or change env until the approvals below.**

## 1. Hosted Supabase checks still required (run on a staging/target copy; read-only unless noted)

| # | Check | How / expected |
|---|---|---|
| H1 | Vault extension + ACL | `select extname from pg_extension where extname='supabase_vault';` exists; `postgres` (or the migration owner) can `select count(*) from vault.decrypted_secrets`; `authenticated`/`anon` get permission denied; no client grants on `vault.*`. |
| H2 | Vault secret read by definer | After 020+secret: a `security definer` function owned by the migration role can read `vault.decrypted_secrets` and `authenticated` direct access stays denied. |
| H3 | RPC ownership / EXECUTE | `select pg_get_userbyid(proowner) from pg_proc where oid='public.record_lesson_context_signed(uuid,bigint,bigint,uuid,uuid,uuid,text,text,text,text,text,integer,uuid,text,text,text,text)'::regprocedure;` → expected owner; `has_function_privilege('authenticated', …, 'execute') = true`, `anon = false`; `proconfig` includes `search_path=public, extensions, pg_temp`. |
| H4 | Extensions / schema resolution | `pgcrypto` in `extensions`; `extensions.hmac` and `extensions.digest` callable; function body uses schema-qualified calls (inspect `pg_get_functiondef`). |
| H5 | Request/body size | PostgREST max body vs RPC's 200 000-char context bound; verify a normal and a near-limit context pass, and confirm the limit/error behaviour. |
| H6 | Clock skew | Server/DB clock difference within the RPC's 120 s issued-at tolerance; document observed skew. |
| H7 | Server secret config | `LESSON_CONTEXT_PROVENANCE_SECRET` present only in server env, **byte-identical** to Vault `lesson_context_provenance_hmac_v1`, ≥32 bytes; restart applied; `.next/static` scan shows 0 secret/protocol hits. |

## 2. Operator actions and approvals

**Requires explicit approval:** (a) the B1 implementation/readiness reports; (b) applying migration 020; (c) the Vault+env secret model; (d) the deployment window; (e) the pre-020 forged-record review plan; (f) acknowledging rollback as a security regression.

**Operator (after approval):**
1. Backup/snapshot target and record `schema_migrations`/object state.
2. Complete H1–H6 on a staging/target copy; stop if any fails.
3. Generate a random ≥32-byte secret; create Vault `lesson_context_provenance_hmac_v1`; set the same `LESSON_CONTEXT_PROVENANCE_SECRET` in the server secret manager (never source/chat/client).
4. Apply migration 020, then deploy the signer/action in the same window (generation fails closed in between).
5. Run `verify_020.sql` and post-020 `verify_019.sql` on the target.
6. Mock-mode smoke: generate → signed draft; approve → one approved + previous superseded; provider-config failure → signed failed audit (no context); other AI writers still insert `agent_runs`; direct context INSERT and audit DELETE/UPDATE denied. Check H7.
7. Run the §5 pre-020 review; monitor generic RPC errors.

## 3. Deployment sequence (short)

Approval → backup → H1–H6 → Vault secret + env → apply 020 → deploy signer/action → verify_020/019 → Mock smoke + H7 → audit/review → monitor.

## 4. Rollback checklist

1. Record the incident and why (rollback re-opens the forgery).
2. Revoke RPC EXECUTE from `authenticated` if needed; restore prior grants: `grant insert on lesson_contexts to authenticated; grant update, delete on agent_runs to authenticated;` (restore the old INSERT policy only if reverting fully).
3. Redeploy the previous code revision; restart; verify generation/approval.
4. Rotate/revoke the Vault secret and `LESSON_CONTEXT_PROVENANCE_SECRET` together after recovery; audit `agent_runs`/`lesson_contexts` written during the window.

## 5. Read-only pre-020 forged-record review (no data modification)

- Run the B1 report §15 `SELECT` (contexts with missing/mismatched `agent_run_id`, kind, lesson, status, provider, model, prompt/schema, or unreproducible `source_hash`).
- Export the result and its counts as evidence; have an operator/teacher review each row.
- Quarantine by generating a fresh signed version (once B1 is live), not by deleting rows; preserve audit rows. No destructive cleanup without separate approval.

## 6. Tests reusable without rerunning (already passed)

**Do not rerun locally:** offline HMAC protocol **122/122**; `verify_020` **68/68**; `verify_019` **70/70**; clean 001→020 rehearsal **20/20** (+ verify_016/017/018 exit 0); `tsc`, scoped ESLint, `check:ai`, `check:world`, production build; `.next/static`/`SERVICE_ROLE` scans (0).
**Run once on the target after applying 020:** `verify_020`, `verify_019`, and the Mock smoke in §2.6.

## 7. Remaining for explicit approval

Approve migration 020 application + signer deployment, the secret model, and the deployment window; accept hosted H1–H7 as gating checks; approve the pre-020 review/quarantine plan and rollback-as-regression policy.
