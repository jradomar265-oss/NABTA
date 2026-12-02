# Phase 7 — Canonical Competition XP Settlement

**Status:** Implemented locally; concurrency scenarios NOT RUN.
**Migration:** `202611010029_phase7_xp_settlement.sql`
**Date:** 2026-11-20

## Ledger model

- `competition_awards` is the entitlement/audit source.
- `xp_transactions` is the canonical ledger.
- `profiles.xp` is the materialized balance.
- Existing assessment XP remains unchanged.
- Historical awards are not backfilled.

`xp_transactions` now supports:

```text
entry_type: credit | debit
source_type: assessment | competition_award | competition_award_reversal
competition_award_id: nullable FK to competition_awards
reversal_of: nullable FK to xp_transactions
```

A competition award credit has:

```text
source_type = competition_award
source_id = competition_award_id = award.id
student_id = award.student_id (composite FK)
entry_type = credit
amount = award.amount
reversal_of = NULL
```

A reversal debit has:

```text
source_type = competition_award_reversal
source_id = competition_award_id = award.id
student_id = award.student_id
entry_type = debit
amount = original credit amount
reversal_of = original credit.id
```

## Settlement

`public.settle_competition_awards(uuid)`:

- Teacher-only and classroom-owner checked.
- Locks classroom `FOR SHARE`, competition `FOR UPDATE`, active revision, eligible
  awards, then profiles in sorted student order.
- Preflights every award and every affected profile before any write.
- Requires closed competition, completed active revision, and scheduled reward unlock.
- Only processes `settlement_eligible` XP awards.
- Rejects fractional/out-of-range amounts.
- Rejects profile/ledger drift for the entire settlement.
- Inserts one credit per eligible award; idempotent retries skip existing valid credits.
- Updates profile XP/level only for newly inserted credits.
- All-or-nothing transaction.

`competition_awards.settlement_eligible` defaults to false for historical awards. New
XP awards created by `award_competition_xp()` are eligible; marks awards are not.

## Void/reversal

`void_competition_award(uuid, text)` now locks:

```text
classroom FOR SHARE
→ competition FOR UPDATE
→ award FOR UPDATE
→ exact credit validation
→ profile FOR UPDATE
```

- Unsettled award: void only; no ledger row.
- Settled award: exactly one full debit using the original credit amount.
- Rejects multiple/orphan ledger rows, already-reversed awards, amount mismatch,
  profile/ledger drift, and negative resulting balances.
- Award void and ledger reversal are atomic.

## Application

- Teacher competitions page has an explicit **Settle XP** action.
- Award creation no longer implies spendable XP; the notice says XP is pending settlement.
- Student competition rewards display settled vs pending settlement.
- `class_top10()` remains assessment-XP-only.
- Student cannot write XP directly; settlement RPC execute is restricted to authenticated
 /service roles and internal ownership checks apply.

## Verification

Passed:

- `verify_016.sql`: 32/32
- `verify_017.sql`: 20/20
- `verify_018.sql`: 22/22
- Competition baseline: 74/74
- Phase 5 schema/editing/lifecycle/per-student
- Phase 6 recommendations
- XP reconciliation: 4 profiles, 6 ledger rows, 0 mismatches
- Transactional settlement smoke: 4 credits; retry `settled:0, skipped:4`; one reversal
- No historical award credits

Not run / blocked:

- Real two-session concurrency scenarios A–E.
- Browser verification while the local auth service was restarting.

## Concurrency verification

`scripts/competitions/concurrency.mjs` uses two independent `docker exec psql` processes
with distinct PostgreSQL backend PIDs, per-session application names, lock/view polling,
bounded timeouts, and disposable fixtures from:

- `scripts/competitions/concurrency-fixture-setup.sql`
- `scripts/competitions/concurrency-fixture-teardown.sql`

Results (all observed with `bWaited = true` and distinct backend PIDs):

| Scenario | Result | Final evidence |
|---|---|---|
| A settlement vs submit_challenge | PASS | 5 credits total, competition 4, profile 46/30 |
| B settlement vs settlement | PASS | 4 credits; retry settled 0, skipped 4 |
| C1 settlement then void | PASS | 4 credits, 1 debit; profile reconciles |
| C2 void then settlement | PASS | 3 credits, 0 debit; voided award not credited |
| D concurrent void | PASS | 4 credits, 1 debit; second void rejected as already voided |
| E overlapping competitions | PASS | 8 credits; both shared profiles 60 XP |

Harness output: `docs/competitions/concurrency-results.json`.
All fixture rows were removed; 0 fixture profiles, competitions, or XP rows remained.

## Remaining verification

- Negative/integrity suite is only partial: historical ineligibility, unauthorized teacher
  settlement, and direct student XP insert were verified; drift/corrupt-ledger cases are
  NOT RUN.
- Browser verification is NOT RUN; no app server or eligible persistent fixture was used.