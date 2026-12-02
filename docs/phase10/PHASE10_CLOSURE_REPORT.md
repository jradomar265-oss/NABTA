# Phase 10 — Main Agent Closure Report

**Closure date:** 2026-12-01  
**Status:** COMPLETED — PASS WITH EXTERNAL BLOCKERS  
**Production readiness:** NOT PRODUCTION-READY

## 1. Final Status

Phase 10 source implementation is complete and locally verified.

The remaining gaps are external verification constraints:

1. DB-backed legacy runtime execution.
2. Live OpenAI provider verification.
3. External provider usage ingestion.
4. Cloud deployment verification.

These gaps do not reopen the source-level budget, authorization, or dispatch-claim work.

## 2. Delivered Implementation

- Official `@openai/agents` SDK runtime.
- Retained legacy runtime behind `AGENT_RUNTIME=custom`.
- Shared reserve → claim → provider → settle budget lifecycle.
- Durable dispatch claims with unique claim tokens.
- Token-bound settlement and separate pre-dispatch release.
- Frozen-budget protection.
- Durable global and per-run accounting.
- Historical usage backfill.
- Trusted provider-usage importer interface with validation and idempotency.
- Server-only service-role adapters.
- Local/Cloud environment separation through `SUPABASE_ENV`.
- Read-only tool registry and existing teacher/RLS authorization.

## 3. Database Status

Migration `202611010043_phase10_budget_reservations.sql` is applied to the local NABTA database.

```text
Local migration ledger: 43
Local max version:      202611010043
```

Verified local budget state:

```text
main_agent_budget.spent_usd:       0.002091
main_agent_budget.reserved_usd:    0.000000
sum(run_budgets.settled_usd):      0.002091
sum(run_budgets.reserved_usd):     0.000000
```

No Cloud database migration or write was performed. No user data was reset or deleted.

## 4. Environment Separation

Local/Cloud selection is implemented in `src/lib/supabase/env.ts`.

```text
SUPABASE_ENV=local → LOCAL_SUPABASE_* only
SUPABASE_ENV=cloud → CLOUD_SUPABASE_* only
```

Confirmed for local execution:

- local URL selected;
- local anon key selected;
- local service-role credential works;
- no cloud credential was used;
- no service-role credential is exposed through `NEXT_PUBLIC_*`;
- no Local/Cloud fallback exists.

## 5. Verification Evidence

Local service-role RPC verification passed:

```text
SUPABASE_SECRET_CLIENT=PASS
SUPABASE_RESERVE_RPC=PASS
SUPABASE_RELEASE_RPC=PASS
SUPABASE_CLAIM_RPC=PASS
SUPABASE_TOKEN_AND_AMBIGUOUS_RPC=PASS
SUPABASE_BUDGET_CLEANUP=PASS
```

Source and runtime checks passed:

```text
npx tsc --noEmit                          PASS
npm run build                             PASS
Targeted ESLint                           PASS
BUDGET_SERVICE_TESTS                      PASS
BUDGET_LIFECYCLE_TESTS                    PASS
PROVIDER_USAGE_TESTS                      PASS
SDK_ADAPTER_TESTS                         PASS
SDK_AUTHORIZATION_TESTS                   PASS
PLAN_RATIONALE_TESTS                      PASS
RUNTIME_INTEGRATION_CONTRACTS             PASS
```

Isolated PostgreSQL verification passed for migration application, historical backfill, per-run and global ceilings, concurrent reservations, concurrent claims, frozen rejection, token mismatch, losing-worker denial, release, ambiguous retention, duplicate settlement, provider reconciliation, overage freeze, RLS, and function privileges.

All synthetic test runs, reservations, claims, usage rows, and test audit rows were removed.

## 6. Security Closure

- Teacher identity remains server-derived.
- RLS and ownership checks remain enforced.
- Tool inputs remain validated.
- Only read-only tools are registered.
- No consequential tools are enabled.
- The model has no arbitrary SQL, filesystem, URL, or service-role access.
- Claim tokens remain server-side and are not returned to clients.
- Provider usage is accepted only through a trusted server-side importer boundary.
- No paid provider calls were made.

## 7. External Gaps

The following are explicitly outside the completed local closure:

1. **DB-backed legacy runtime execution** — source contract verified; full DB-backed execution not run.
2. **Live OpenAI provider verification** — no live call was permitted; provider path uses mocks/fakes.
3. **External provider usage ingestion** — interface implemented; provider API credentials/job are absent.
4. **Cloud deployment verification** — Cloud environment intentionally untouched.

## 8. Next Phase

**Phase 10.5 — Commercial Foundation & NABTA Axis** is the next development phase.

Phase 10.5 has **not started**. No Axis, landing-page, Paddle, or commercial implementation changes are included in this closure.
