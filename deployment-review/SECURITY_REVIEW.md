# NABTA — Candidate Migration Package Security Review

**Review-only.** No migrations were executed.

## 1. Migration 021–028

### 021 — intervention intelligence

- Adds assessment ownership and intervention evaluation state.
- Grants teacher-managed `intervention_evaluations` via RLS `teacher_id = auth.uid()`.
- Creates security-definer evaluation helpers.
- **Risk:** assessment/intervention schema changes and constraints are partly non-idempotent.
- **Risk:** production currently lacks `intervention_evaluations`; do not apply 023/027 until 021 is complete.

### 022 — question editing

- Security-definer guards on question/answer-key edits.
- Depends on 021 intervention ownership state.
- **Risk:** guard correctness cannot be verified without production definitions.

### 023 — persisted evaluation

- Replaces `save_intervention_evaluation`.
- Writes to `intervention_evaluations`; hard dependency on 021.
- **Risk:** applying without 021 fails.

### 024 — recommendation storage

- Creates recommendation tables and RLS.
- Creates an authenticated one-argument refresh RPC **without trusted-server HMAC authorization**.
- **HIGH RISK:** do not stop at 024. It is replaced by 025/026/028.

### 025 — server authorization

- Drops the 024 refresh RPC.
- Creates one-use authorization ledger and Vault/HMAC validator.
- Requires `vault.decrypted_secrets` and `extensions.hmac`.
- **HIGH RISK:** Vault secret is external and currently absent in production.
- Authorization table has RLS and no client grants/policies; only security-definer validator writes.

### 026 — token framing

- Replaces validator to use `|` rather than `.`.
- No new privileges.

### 027 — student improvement projection

- Security-definer stable function exposing only the authenticated student's own intervention-evaluation verdicts.
- Requires `intervention_evaluations` and `interventions`.
- Grants execute to authenticated; revokes anon/public.
- **Risk:** production evaluation table absent.

### 028 — scoped refresh

- Drops the two-argument RPC and creates final three-argument RPC.
- Security definer, fixed empty search_path.
- Requires valid HMAC authorization bound to student, operation, expiry and single-use JTI.
- Validates classroom scope, recommendation shape, references, rationale, evidence and published activity.
- Advisory lock prevents concurrent student refreshes.
- Execute: authenticated only; public/anon/service_role revoked.

## 2. Migration 033–039

### 033 — economy schema

- Creates two NOLOGIN roles and grants `nabta_economy_controls` to `postgres`.
- Creates eight tables owned by the controlled role and `economy_admin_users` owned by postgres.
- Adds assessment submission linkage columns/constraints to XP/submissions.
- Grants the controlled role SELECT on XP/submissions/profiles/assessments/classrooms/memberships.
- Explicitly prevents XP write access.
- Creates append-only guards, purchase RPC and classroom settings RPC.
- **HIGH RISK:** requires hosted role/ownership behavior and `postgres` membership grant; local implementation needed workarounds.
- **HIGH RISK:** 033 is not idempotent.

### 034 — auth schema grant

- Grants USAGE on auth schema to the controlled role.
- Locally this was ineffective due grant authority; 035 provides an alternative actor helper.
- **Risk:** do not assume it succeeds on hosted Supabase.

### 035 — actor helper and RPC replacements

- Adds `economy_actor_id()` reading JWT claims.
- Replaces validation/purchase/settings functions.
- Does not change ownership of the helper or reject trigger functions.
- **Risk:** function ownership assumptions must match the migration plan.

### 036 — internal read policies

- Adds SELECT policies for the controlled role on core tables.
- **Risk:** policies are additive and scoped to the NOLOGIN role; verify no unintended client visibility.

### 037 — lock fix

- Replaces functions to remove row locks the controlled role cannot hold.
- **Risk:** ownership race in classroom settings remains coordinated by 039 advisory lock, not row locks.

### 038 — staged submission

- Creates private `submit_challenge_core` and staged wrapper.
- Revokes execute from client roles.
- **Does not cut over public `submit_challenge`.**
- **Risk:** duplicate submission logic can drift; core must be kept aligned.

### 039 — classroom ownership lock

- Adds trigger and advisory lock helper.
- Replaces settings RPC to take the same lock.
- **Risk:** direct superuser trigger bypass remains a documented trust boundary.

## 3. Other security-sensitive migrations

- **019/020:** lesson context guards and HMAC provenance; Vault secret is external; production secret not verified.
- **029/030:** XP competition settlement and reversal guards; security-definer financial-ledger paths; production state unknown.
- **016/018:** competition result/award guards and repair RPCs; partial deployment could affect XP integrity.

## 4. Secrets and privileges

- No secret values are present in candidate artifacts.
- Vault secret creation is an operations step, not a migration.
- Candidate bundles must never be edited to include secrets or environment values.
- All production function ownership and execute grants remain unverified.

## 5. Blockers

1. Production migration baseline is not validated.
2. Migration 021 is partial/unknown.
3. Recommendation chain 024–028 absent.
4. Vault secret absent in production.
5. Economy chain 033–039 depends on unverified roles/ownership.
6. Existing deployment artifacts are stale.
7. No production backup/staging rehearsal for this candidate.

## Verdict

**NO-GO for production.** Candidate artifacts are for review and staging rehearsal only.
