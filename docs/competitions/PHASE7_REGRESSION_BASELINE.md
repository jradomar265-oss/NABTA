# NABTA — Phase 7 Regression Baseline

**Status:** Baseline established
**Date:** 2026-11-19
**Scope:** Competition test harness only. No production behavior, migration, RLS or
authorization change.

## Root cause

`scripts/competitions/verify_016.sql` created a `practice` assessment without an
intervention:

```sql
('...0003', '...lesson A1', '...teacher A', 'Draft A1', 'draft', 'practice');
```

Phase 5 added the intended integrity constraint:

```sql
assessments_intervention_owner_check
CHECK ((kind = 'challenge') OR (intervention_id IS NOT NULL))
```

The fixture therefore failed before any competition assertion ran. The product
constraint is correct; only the fixture was stale.

A second fixture-isolation issue appeared after the first fix: the `G1` regression
check assumed `public.xp_transactions` was empty (`n = 2`), but the local database
already contained 6 legitimate XP rows. The assertion was changed to prove that the
harness adds exactly its own **2 fixture rows** to the pre-existing count, rather than
assuming an empty table.

## Changes

### `scripts/competitions/verify_016.sql`

- Added a fixture-only draft intervention owned by Teacher A for the practice
  assessment.
- Attached the practice assessment to that intervention via `intervention_id`.
- Preserved the original test intent: L2 still checks that a draft/practice assessment
  cannot be used to create a competition.
- Recorded the pre-fixture XP count in a temporary `baseline` table.
- Strengthened G1 to require `current_count = baseline + 2`, detecting both accidental
  inserts and deletions by competition code.
- No RLS, authorization, ownership or competition integrity assertion was removed or
  weakened.

### `scripts/competitions/run.mjs`

New transactional runner for all three suites. It:

- Executes `verify_016.sql`, `verify_017.sql`, `verify_018.sql` exactly once each.
- Fails if `psql` exits non-zero.
- Fails if no `===SUMMARY===` block is found.
- Fails unless `failed = 0`.
- Returns a non-zero process exit code on any suite failure.
- Supports `SUPABASE_DB_CONTAINER`, `SUPABASE_DB_USER` and `SUPABASE_DB_NAME`
  overrides.

### `package.json`

Added:

```text
npm run check:competitions
```

This is the normal targeted check target for Phase 7. It is intentionally separate
from `check:ai` because these suites require the local Supabase database and Docker.

## Test results

| Suite | Result |
|---|---|
| `verify_016.sql` | **32 / 32 passed** |
| `verify_017.sql` | **20 / 20 passed** |
| `verify_018.sql` | **22 / 22 passed** |
| `npm run check:competitions` | **PASS, exit 0** |

The runner's failure path was also verified against a temporary copy containing a
deliberate failed assertion: it reported `FAIL verify_016.sql: 1 failed, 32/33 passed`
and exited with status **1**. The temporary copy was removed.

The harness runs in a transaction and ends with `ROLLBACK`; it leaves no competitions,
awards, submissions, XP rows or fixture users behind.

## Security and regression verification

- `assessments_intervention_owner_check` remains enforced.
- Competition table DML remains unavailable to authenticated users.
- RLS and ownership assertions in migrations 016–018 still run.
- Security assertions include anon denial, direct DML denial, internal function denial,
  cross-teacher rejection, student/peer isolation and leaderboard scoping.
- Phase 5 lifecycle and per-student checks pass.
- Phase 6 recommendation checks pass.
- No production migration or environment change was made.

## Remaining Phase 7 blockers

1. **Competition XP/points semantics** — awards are still not written to the canonical
   `xp_transactions` ledger, and the product decision is unresolved.
2. **Lifecycle/attempt/tie policy** — winner ties currently use a speed-derived order;
   attempt limits are not enforced for competitions; cancellation semantics are absent.
3. **Phase 7 acceptance evidence** — the test baseline is clean, but Phase 7 is not
   closed. No claim of Phase 7 completion is made.

## Next recommended Phase 7 implementation task

**Approve the competition reward contract, then implement idempotent award settlement
into the canonical XP ledger.**

This requires an explicit decision because:

- `xp_transactions` currently accepts only `source_type = 'assessment'`.
- Competition awards are stored separately.
- Phase 8's economy must not be designed on top of ambiguous reward semantics.

Do not implement this until the product decision is approved.

## Commands

```text
npm run check:competitions
npm run typecheck
npm run check:ai
```
