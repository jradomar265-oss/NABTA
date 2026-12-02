# Phase 8 — Implementation-Ready XP Economy Package

**Status:** Prepared for owner review. **No XP economy implementation authorized.**
**Contract:** Revision 9 — FINAL PROPOSED, NOT APPROVED.
**Gates:** GATE-0, GATE-1 and GATE-2 are NOT AUTHORIZED.

## 1. Unresolved owner decisions

All D1–D8 remain **PENDING** in `docs/phase8/PHASE8_OWNER_DECISIONS.md`.

| ID | Required owner decision | Blocks |
|---|---|---|
| D1 | Approve Revision 9 economy contract | All implementation |
| D2 | Approve same-signature `submit_challenge` wrapper | Exact funding |
| D3 | Approve `xp_transactions.assessment_submission_id` | Exact funding |
| D4 | Approve old-core execute revocation | Bypass closure |
| D5 | Supply exact UTC activation timestamp | Funding activation |
| D6 | Confirm permanent MVP exclusions | Funding fairness |
| D7 | Approve empty catalog deferral or real catalog/prices | Shop launch |
| D8 | Confirm $0 new spending | Implementation plan |

Unresolved architecture points:

1. Exact funding source: new future assessment events only (recommended) vs historical conversion
   (not recommended; would violate D6).
2. Purchase inventory semantics: permanent ownership vs consumable. Revision 9 is cosmetic,
   permanent ownership; no consumables proposed.
3. Refund/admin correction policy: not approved; no refund path in MVP.
4. Multi-classroom shop visibility: deterministic rule needs final approval (classroom shop
   enabled for any current membership; catalog global).
5. Teacher/admin catalog management: Revision 9 defers catalog launch; no product prices
   approved.

## 2. Proposed database package

No object exists yet.

```text
economy_config
  id boolean primary key default true check (id)
  wallet_funding_started_at timestamptz unique

student_wallets
  student_id uuid primary key references profiles(id) on delete restrict
  wallet_xp integer not null default 0 check (wallet_xp >= 0)
  updated_at timestamptz

wallet_transactions
  id uuid primary key
  student_id uuid not null references student_wallets(student_id) on delete restrict
  amount integer not null check (amount > 0)
  direction text check (direction in ('credit','debit'))
  source_type text check (source_type in ('assessment_event','purchase','adjustment'))
  source_id uuid not null
  reason text
  created_at timestamptz
  unique (student_id, source_type, source_id, direction)

assessment_award_events
  id uuid primary key
  student_id uuid not null references profiles(id) on delete restrict
  assessment_id uuid not null references assessments(id) on delete restrict
  submission_id uuid not null unique references submissions(id) on delete restrict
  xp_transaction_id uuid not null unique references xp_transactions(id) on delete restrict
  eligibility_status text check (eligible, excluded_review)
  completed_at timestamptz not null
  awarded_at timestamptz not null
  created_at timestamptz

shop_items
  id uuid primary key
  name, description, category, asset_key
  price_wallet_xp integer check (> 0)
  active boolean default false
  created_at, updated_at

shop_purchases
  id uuid primary key
  student_id uuid not null references profiles(id) on delete restrict
  item_id uuid not null references shop_items(id) on delete restrict
  idempotency_key text not null
  price_paid integer not null check (> 0)
  wallet_transaction_id uuid unique references wallet_transactions(id)
  purchased_at timestamptz
  unique (student_id, idempotency_key)

student_inventory
  student_id uuid references profiles(id) on delete restrict
  item_id uuid references shop_items(id) on delete restrict
  purchase_id uuid unique references shop_purchases(id)
  acquired_at timestamptz
  primary key (student_id, item_id)

classroom_shop_settings
  classroom_id uuid primary key references classrooms(id) on delete cascade
  enabled boolean not null default false
  updated_by uuid references profiles(id)
  updated_at timestamptz
```

## 3. RLS and grants

- RLS enabled on every new table.
- `student_wallets`: student SELECT own row only; no insert/update/delete grants.
- `wallet_transactions`: student SELECT own; no client writes.
- `shop_items`: student SELECT active items through a safe view only when a shop-enabled
  classroom membership exists; teacher/admin catalogue management deferred.
- `shop_purchases`: student SELECT own only; no client writes.
- `student_inventory`: student SELECT own only; no client writes.
- `classroom_shop_settings`: teacher SELECT/UPDATE own classes through RPC only.
- No `anon` access.
- No service-role key in browser.
- All balance changes via `SECURITY DEFINER` functions owned by migration owner with
  `SET search_path = ''` and authenticated-only execute.

## 4. Atomic purchase RPC

```text
purchase_shop_item(p_item_id uuid, p_idempotency_key text)
```

Algorithm:

1. Reject null auth and empty/oversized idempotency key.
2. Resolve student profile; require role student.
3. Lock profile row.
4. Lock classroom shop settings rows in deterministic `classroom_id` order.
5. Require at least one current membership whose classroom shop is enabled.
6. Select active item and authoritative database price; ignore client price.
7. Lock wallet row.
8. Return existing purchase for `(student_id, idempotency_key)` before eligibility rechecks.
9. Reject insufficient wallet balance.
10. Debit wallet, insert wallet transaction, purchase with price snapshot, inventory row.
11. Update wallet balance atomically.
12. Return purchase and new balance.

All steps in one PostgreSQL transaction. Unique constraints are final duplicate guards.

## 5. Idempotency and concurrency

- `(student_id, idempotency_key)` unique.
- Unique wallet source per purchase.
- Deterministic lock order: profile → settings → wallet.
- Concurrent duplicate purchase: one inserts, loser returns existing purchase.
- Concurrent different purchases: serialized on wallet; second rechecks balance.
- Positive amounts only; wallet CHECK prevents negative.
- Price is read from DB inside the transaction, not client.
- Inventory unique prevents duplicate ownership.

## 6. Reconciliation

Definitions:

```text
wallet balance = sum(credits) - sum(debits) from wallet_transactions
learning balance = sum(credits) - sum(debits) from xp_transactions
```

Checks:

- every wallet transaction belongs to matching student;
- no negative wallet;
- one wallet row per profile;
- every purchase has one debit and one inventory row;
- inventory references a completed purchase;
- assessment event has exact XP/submission link;
- no assessment event funds competition or historical XP;
- Learning XP is never changed by a purchase;
- class_top10 ignores wallet XP.

## 7. Student and teacher UX

Student:

- Shop entry in navigation.
- Honest empty state until catalog approved.
- Wallet balance distinct from Learning XP.
- Item cards with ownership/price/affordability.
- Confirm purchase; pending state; success/failure feedback.
- Owned inventory and purchase history.
- Disabled-classroom state.

Teacher:

- “Classroom shop” toggle, default off.
- Clear explanation that wallet XP is separate from learning XP.
- No catalog editing until approved.
- Ownership/error/loading states.

## 8. Testing plan

Schema/security:

- table/constraint/index/RLS existence;
- anon and student direct DML denied;
- teacher cannot edit another class;
- cross-student wallet/purchase/inventory isolation.

Purchase:

- exact price; client price ignored;
- insufficient funds;
- duplicate idempotency key;
- simultaneous duplicate purchase;
- simultaneous purchases against one balance;
- no negative wallet;
- inventory uniqueness;
- shop disabled;
- inactive item;
- cross-class visibility.

Funding:

- exact submission/XP/event;
- excluded events no funding;
- historical/competition excluded;
- retakes no duplicate event;
- activation boundary.

Reconciliation/regression:

- wallet ledger vs balance;
- purchase vs debit/inventory;
- Learning XP unchanged;
- Phase 5/6/7 tests unchanged.

## 9. Required approvals

Implementation cannot start until the owner explicitly approves D1–D8 and GATE-1. GATE-2
requires a separate production cutover approval and the exact D5 timestamp.

No tables, functions, grants, migrations or XP changes were made in preparing this package.
