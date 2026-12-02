# NABTA — Production Baseline Report

**Read-only audit status.** No Production SQL was executed in this session. No database, Vault, environment, migration source, original deployment artifact or Git state was modified.

## 1. Evidence Basis

Available evidence is limited to the supplied Production findings and static repository inspection. No approved Production read-only connection is available to this session.

### Verified Production facts supplied

- Project reference: `syihlkyrppoxzajjuplu`
- Present: `profiles`, `classrooms`, `classroom_memberships`, `lessons`, `lesson_assignments`, `lesson_objectives`, `assessments`, `submissions`, `xp_transactions`, `learning_analyses`, `interventions`
- Present functions: `is_classroom_member(uuid)`, `submit_challenge(uuid,jsonb)`
- Absent: `learning_recommendations`, `learning_recommendation_events`, all public objects containing `recommendation` or `improvement`
- Absent: `intervention_evaluations`
- Absent: `student_wallets`, `wallet_transactions`
- Vault schema and views exist.
- `phase6_recommendation_signing_secret` returned zero matching rows.
- Extensions present: `pgcrypto`, `supabase_vault`, `uuid-ossp`; `extensions.hmac`, `gen_random_uuid()`, `auth.uid()` exist.
- No authoritative migration ledger found.

## 2. Production Readiness Matrix

| Area | Status | Evidence |
|---|---|---|
| Core tables | **VERIFIED PRESENT** | Supplied list |
| Core functions | **VERIFIED PRESENT** | `is_classroom_member`, `submit_challenge` |
| `intervention_evaluations` | **VERIFIED ABSENT** | Supplied |
| Migration 021 completeness | **PARTIALLY PRESENT / UNKNOWN** | Evaluation table absent; other 021 objects not inspected |
| Recommendation tables | **VERIFIED ABSENT** | Supplied |
| Recommendation functions 024–028 | **VERIFIED ABSENT** | Supplied |
| `student_wallets` | **VERIFIED ABSENT** | Supplied |
| `wallet_transactions` | **VERIFIED ABSENT** | Supplied |
| Remaining economy tables | **UNKNOWN** | Only two economy tables explicitly confirmed absent |
| Economy migrations 033–039 | **UNKNOWN / incompletely applied** | Named wallet tables absent; full object set not inspected |
| Production Vault secret | **VERIFIED ABSENT** | Zero matching `vault.secrets` rows |
| Vault read capability | **VERIFIED PRESENT** | `vault.decrypted_secrets` exists |
| Migration ledger | **VERIFIED ABSENT** | Not found |
| Migration history | **UNKNOWN** | Manual deployment possible; no authoritative ledger |
| Object definitions/columns/RLS/grants | **UNKNOWN** | No catalog definitions inspected |

## 3. Migration 021 State

Exact source: `supabase/migrations/202611010021_phase5_intervention_intelligence.sql`.

What is proven:

- `interventions` exists.
- `intervention_evaluations` does not exist.
- Therefore migration 021 is **not fully applied**.

What is not proven:

- Whether 021 was never applied or partially applied.
- Whether `assessments.intervention_id`, intervention review columns, constraints, indexes, triggers, policies or functions from 021 exist.
- Whether 023 and 027 dependencies are fully present.

Required before any staging/production application:

- Full 021 object inventory, not just the evaluation table.
- Verification of 021’s assessment/intervention alterations.
- Verification of `evaluate_intervention`, `save_intervention_evaluation`, `assign_intervention`, `practice_completed`, and `student_can_access_activity`.
- Verification of triggers and policies.

## 4. Recommendation Chain 024–028

Order is mandatory:

```text
024 → 025 → 026 → 028
```

Migration 027 is also required by the current application workflow and depends on 021/023.

Security facts:

- 024 creates recommendation storage and an initially unhardened authenticated refresh RPC.
- 024 must never be the final state.
- 025 replaces the one-argument RPC with a two-argument HMAC-authorized RPC.
- 026 corrects token framing to `|`.
- 028 replaces the two-argument RPC with the final three-argument scoped RPC.
- 028 requires a valid Vault secret and `extensions.hmac`.

Current Production state:

- All recommendation objects are absent.
- Vault secret is absent.
- Therefore 024–028 are **not applied** and cannot function until Vault is provisioned.

## 5. Economy Chain 033–039

Order is mandatory:

```text
033 → 034 → 035 → 036 → 037 → 038 → 039
```

Known Production state:

- `student_wallets` absent.
- `wallet_transactions` absent.
- Other economy tables and roles not confirmed.

Security characteristics:

- 033 creates roles and transfers economy table ownership.
- 034’s auth-schema grant was locally ineffective; 035 supplies an actor helper.
- 036 adds internal read policies scoped to the controlled NOLOGIN role.
- 037 replaces functions to avoid unsupported row locks.
- 038 stages private submission functions and does **not** cut over public `submit_challenge`.
- 039 adds the classroom ownership lock.
- No migration inserts an economy activation row, catalogue item or wallet credit.

## 6. Vault State

| Check | Status |
|---|---|
| Vault schema | **VERIFIED PRESENT** |
| `vault.secrets` | **VERIFIED PRESENT** |
| `vault.decrypted_secrets` | **VERIFIED PRESENT** |
| `phase6_recommendation_signing_secret` | **VERIFIED ABSENT** |
| Production server env secret | **UNKNOWN** |
| Application-to-Vault consistency | **UNKNOWN** |
| Vault access for function owner | **UNKNOWN** |

The previous matching Vault fingerprint audit was local, not proven to be Production. No secret value, hash or fingerprint is reproduced.

## 7. Remaining Unknowns

- Exact last fully applied Production migration.
- Exact 021 partial state.
- Full economy schema state.
- Object definitions, columns, constraints, indexes, triggers, policies, grants and owners.
- Production Vault secret and application env consistency.
- Staging project existence and identity.
- PostgREST schema cache state.

## 8. Verdict

**Production baseline is not sufficiently verified for deployment.**
