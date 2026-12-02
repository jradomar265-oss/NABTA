# NABTA — Phase 8 XP Shop & Economy Audit

**Audit date:** 2026-11-24
**Type:** Read-only audit. No implementation or data changes.
**Phase 8 status:** NOT STARTED — NOT AUTHORIZED.
**Phase 7:** COMPLETE & CLOSED.
**Chapter system:** Implemented; chapter XP and XP Bonus remain unapproved.

## 1. Executive summary

NABTA has a mature **earning** ledger but **no implemented XP shop or economy**.

- `xp_transactions` is the canonical XP ledger.
- `profiles.xp` is the materialized balance.
- Assessment and competition XP paths are implemented and reconciled.
- The student shop is a deliberate empty-state page.
- There are **no** wallet, shop item, purchase, inventory, or classroom-shop
  tables/functions/policies.
- Phase 8 has a detailed proposed contract (Revision 9), implementation plan, and pending
  owner decisions; none is approved.

Current XP data is clean:

- 4 profiles
- 6 XP transactions, all assessment credits
- 0 profile/ledger mismatches
- 0 level mismatches
- 0 negative balances
- 0 orphan ledger rows

## 2. Current XP architecture and data flow

### Assessment XP

1. Student submits a challenge through `submit_challenge()`.
2. `xp_for_questions(correct,total)` computes `correct*6` + 10 for a perfect result.
3. `submit_challenge()` inserts an `assessment` credit into `xp_transactions`.
4. `(student_id, source_type, source_id)` unique constraint prevents duplicate awards.
5. In the same transaction, `profiles.xp` is incremented and `profiles.level` is recomputed
   with `level_for_xp()`.

Source:

- `supabase/migrations/202611010006_stage6_study_quests.sql`
  - `xp_for_questions` — line 62
  - `submit_challenge` — lines 137–293
  - XP insert / profile update — lines 242–253

### Competition XP

- `settle_competition_awards()` writes competition credits and updates profile XP.
- `void_competition_award()` writes reversal debits.
- Migration 030 enforces reversal amount/association integrity.
- Competition sources are `competition_award` and `competition_award_reversal`.

Source:

- `supabase/migrations/202611010029_phase7_xp_settlement.sql`
- `supabase/migrations/202611010030_phase7_reversal_integrity.sql`

### Materialized balance and RLS

- `profiles.xp` is the materialized learning balance.
- `xp_transactions` authenticated ACL is **SELECT only** (`authenticated=r`); no direct
  insert/update/delete table privilege.
- Students have select-own RLS on `xp_transactions`.
- `profiles` has select-own plus column-level update grants only for `display_name`,
  `avatar_key`, `onboarding_completed`; there is no authenticated update grant for `xp`.
- No client path can directly change XP with the current grants.

### XP data currently

```text
source_type | entry_type | count
assessment  | credit     | 6
```

No competition rows currently exist.

## 3. Existing XP Shop implementation inventory

| Area | Status | Evidence |
|---|---|---|
| Student shop page | Partially implemented | `src/app/student/shop/page.tsx` is an empty state only |
| Shop catalogue | Missing | No `shop_items` table, data, component, or query |
| Wallet XP | Missing | No `student_wallets` or wallet table |
| Wallet ledger | Missing | No wallet transactions; XP ledger has no shop source |
| Purchase RPC | Missing | No purchase function/action |
| Purchase history | Missing | No purchases table |
| Inventory/owned items | Missing | No inventory table or ownership UI |
| XP spending/deduction | Missing | No debit path except competition reversals |
| Price validation | Missing | No prices or purchase path |
| Teacher shop controls | Missing | No classroom shop settings |
| Admin reward management | Missing | No admin UI/action |
| Shop RLS | Missing | No shop tables/policies |
| Shop navigation | Implemented | `src/components/student-sidebar.tsx`, `student-nav.tsx` link `/student/shop` |
| Empty-state honesty | Implemented | Shop page clearly says nothing can be purchased |

## 4. Feature status table

| Feature | Classification | Notes |
|---|---|---|
| Canonical assessment XP | Implemented and verified | Durable ledger + profile update; unique source |
| Competition settlement XP | Implemented and verified | Phase 7 closure evidence |
| XP display | Implemented | Dashboard, profile, competitions, leaderboards |
| XP reconciliation | Verified | 0 mismatches |
| Shop page | Partially implemented | Empty state only |
| Cosmetic catalogue | Missing | No schema or content |
| Wallet balance | Missing | Not present |
| Purchase transaction | Missing | No RPC |
| Inventory | Missing | No owned-items model |
| Purchase history | Missing | No history model |
| Teacher shop toggle | Missing | Not present |
| Admin/teacher reward management | Missing | Only competition rewards exist |

## 5. Security and economy risk assessment

### Current XP security — mostly sound

- XP writes are server/database-controlled.
- Authenticated clients cannot insert/update/delete `xp_transactions`.
- `profiles.xp` is not in the authenticated update column grants.
- Assessment and competition writes use transactional functions.
- Unique source keys prevent duplicate assessment/competition credits.

### Current concerns

1. **Chapter tables have broad table ACLs for `anon`** (`arwdDxtm`) despite RLS. RLS has no
   anon policies, so this does not currently expose rows, but it violates least privilege.
   This is a chapter-system issue, not a shop implementation.
2. **No shop yet**, so client-side price, ownership and purchase attacks are not currently
   possible; they become relevant only when Phase 8 is implemented.
3. `profiles` update policy is row-scoped but protected by column-level grants; any future
   wallet balance must not be added to the same updateable profile columns.

### Risks the future shop must address

- Client-supplied price or balance.
- Negative balance.
- Duplicate purchase/retry.
- Concurrent purchases.
- Non-atomic debit + inventory + history.
- Missing ownership/classroom checks.
- Direct student writes to wallet/inventory/history.
- RLS that exposes another student's purchases.
- Price changes after purchase.
- Refund/admin correction bypass.

## 6. Student UX assessment

Where XP is visible:

- Student dashboard HUD.
- Profile page.
- Competition page (settled/pending/legacy distinction).
- Leaderboards.
- Quest/challenge reward previews.

Shop UX:

- Shop route is present and linked in desktop/mobile nav.
- It displays an honest empty state.
- No owned rewards, purchase confirmation, balance wallet, history, or feedback because the
  feature does not exist.
- Desktop/mobile consistency for the empty state is plausible from shared shell but was not
  browser-tested in this audit.

## 7. Data integrity and reconciliation

```text
Profiles: 4
XP transactions: 6
XP/profile mismatches: 0
Level mismatches: 0
Negative balances: 0
Orphan ledger rows: 0
Source breakdown: assessment credit = 6
```

No changes were made to any XP row or balance during this audit.

## 8. Exact files and objects relevant to Phase 8

### Existing XP

- `supabase/migrations/202611010006_stage6_study_quests.sql`
- `supabase/migrations/202611010029_phase7_xp_settlement.sql`
- `supabase/migrations/202611010030_phase7_reversal_integrity.sql`
- `src/lib/learning/xp.ts`
- `src/components/ui` XP meter components
- `src/app/student/page.tsx`
- `src/app/student/profile/page.tsx`
- `src/app/student/competitions/page.tsx`
- `src/app/student/leaderboards/page.tsx`

### Shop placeholder

- `src/app/student/shop/page.tsx`
- `src/components/student-sidebar.tsx`
- `src/components/student-nav.tsx`

### Phase 8 planning

- `docs/phase8/ECONOMY_CONTRACT_V1.md`
- `docs/phase8/PHASE8_IMPLEMENTATION_PLAN.md`
- `docs/phase8/PHASE8_OWNER_DECISIONS.md`

## 9. Missing functionality

- Wallet XP ledger and balance.
- Shop catalogue.
- Server-side purchase validation.
- Atomic purchase transaction and idempotency.
- Inventory/ownership.
- Purchase history.
- Student purchase UX.
- Teacher classroom shop enable/disable.
- RLS/grants for all shop tables.
- Tests for price, balance, duplicate, concurrent purchase, ownership and privacy.

## 10. Recommended implementation sequence

1. Owner decisions D1–D8 and GATE-1 authorization.
2. Additive schema: wallet, shop catalogue, purchase history, inventory, classroom settings,
   RLS/grants.
3. Wallet funding per approved contract.
4. Atomic purchase RPC with server-side price/balance checks and idempotency.
5. Student shop UI with owned/affordable/disabled states.
6. Teacher shop toggle.
7. Security/concurrency/reconciliation tests.
8. Separate GATE-2 production funding activation.

No implementation is authorized by this audit.

## 11. Required migrations — describe only

A future migration would need:

- `student_wallets` (profile FK, non-negative balance);
- `wallet_transactions` (source/direction constraints);
- `shop_items` (central catalogue);
- `shop_purchases` (idempotency key, price snapshot);
- `student_inventory` (one ownership per item);
- `classroom_shop_settings` (default off, teacher-owned);
- classroom shop status/catalog views;
- RLS policies and grants;
- purchase/funding functions and tests.

No migration was created or applied.

## 12. Testing strategy

Zero-cost tests:

- schema/constraint presence;
- RLS select/write denial;
- direct student wallet/inventory denial;
- balance non-negative;
- duplicate purchase/idempotency;
- price tampering;
- teacher ownership;
- catalogue visibility;
- XP reconciliation;
- existing Phase 5/6/7 regression.

Live AI tests are unrelated and were not run.

## 13. Estimated complexity and dependencies

- Wallet/shop schema: medium.
- Atomic purchase/idempotency: medium-high.
- RLS/security: high-risk, requires careful testing.
- UI: medium.
- Dependency: owner decisions, contract approval, migration authorization, GATE-1/GATE-2.
- No external paid service is required.
- Do not reuse `profiles.xp` as a spendable wallet without the approved two-balance model.

## 14. Confirmation

- No source code changed.
- No migration created or applied.
- No database objects changed.
- No XP records, profiles, balances or historical transactions changed.
- No paid AI/API request was made.
- Git branch: `ui/brainly-v2`
- HEAD: `a75ada0`
- Working tree before audit: **213 entries**
- Staged: **0**

**Phase 8 remains NOT STARTED and NOT AUTHORIZED.**
