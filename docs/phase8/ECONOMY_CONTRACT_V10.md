# NABTA — Phase 8 Economy Contract V1

## Revision 10 — Proposed Correction Pass

**Status:** **FINAL PROPOSED — NOT APPROVED.**
**Supersedes:** Revision 9 only after explicit D1 approval.
**Phase 8:** NOT STARTED.
**D1:** **PENDING.**
**No database, XP, wallet or shop changes have been made.**

Revision 10 responds to owner review of Revision 9. It corrects the purchase/debit link,
timestamp mapping, table consolidation, classroom policy, D7 ambiguity, reconciliation and
migration atomicity. All corrections are documentation-only.

## 0. Plain-language summary

- **Learning XP** stays exactly as it is. It is never spent.
- **Wallet XP** is a new cosmetic currency funded only by approved future assessment events.
- A purchase must debit exactly one wallet ledger row.
- The exact assessment submission and exact XP row are database-linked; client input cannot
  change timestamps.
- A student sees the shop only when at least one of their classrooms enables it.
- No shop items or prices are approved. The catalogue is empty by default.
- Nothing is approved for implementation until D1–D8 and GATE-1 are explicitly approved.

---

## 1. Balances and boundaries

### Learning XP

Unchanged:

- canonical ledger: `xp_transactions`;
- materialized balance: `profiles.xp`;
- drives levels, academic progress and assessment-only `class_top10()`;
- never reduced by a shop purchase;
- Phase 7 competition settlement/reversal remains unchanged.

### Wallet XP

- append-only `wallet_transactions`;
- materialized `student_wallets.wallet_xp`;
- cosmetic purchases only;
- cannot be converted to Learning XP;
- ignored by levels and `class_top10()`.

---

## 2. Consolidated table definitions

All objects are **proposed**; none exists.

### 2.1 `economy_config`

Purpose: one approved activation boundary.

```text
id boolean primary key default true check (id)
wallet_funding_started_at timestamptz not null
created_at timestamptz not null default now()
```

Constraints:

- primary key allows exactly one row;
- `wallet_funding_started_at` is the owner-approved UTC instant;
- no authenticated/anon grants;
- immutability trigger rejects UPDATE/DELETE except controlled migration owner.

Index:

- primary key only.

### 2.2 `student_wallets`

Purpose: materialized Wallet XP balance.

```text
student_id uuid primary key references profiles(id) on delete restrict
wallet_xp integer not null default 0
updated_at timestamptz not null default now()

check (wallet_xp >= 0)
```

Indexes/constraints:

- primary key (`student_id`);
- non-negative CHECK;
- one row per profile;
- no client INSERT/UPDATE/DELETE grants.

### 2.3 `wallet_transactions`

Purpose: append-only Wallet XP credit/debit ledger and the **explicit purchase-debit link**.

```text
id uuid primary key default gen_random_uuid()
student_id uuid not null references profiles(id) on delete restrict
amount integer not null check (amount > 0)
entry_type text not null check (entry_type in ('credit','debit'))
source_type text not null
  check (source_type in ('assessment_award_event','shop_purchase'))
source_id uuid not null
purchase_id uuid null references shop_purchases(id) on delete restrict
created_at timestamptz not null default now()

check (
  (source_type = 'assessment_award_event'
     and entry_type = 'credit'
     and purchase_id is null)
  or
  (source_type = 'shop_purchase'
     and entry_type = 'debit'
     and purchase_id is not null
     and source_id = purchase_id)
)

unique (student_id, source_type, source_id)
```

Indexes:

```text
unique (student_id, source_type, source_id)
unique (purchase_id) where purchase_id is not null
index (student_id, created_at desc)
index (source_id)
```

Required purchase-debit relationship:

- every `shop_purchase` debit has `purchase_id` referencing the purchase;
- `source_type='shop_purchase'` must have `purchase_id` and `source_id=purchase_id`;
- `unique (purchase_id)` guarantees **at most one** debit per purchase;
- a deferred constraint trigger on `shop_purchases` requires **at least one** debit at commit;
- a guard trigger rejects deleting or reassigning a purchase debit.

This is a direct FK relationship, not an inferred join.

### 2.4 `assessment_award_events`

Purpose: exact audit record connecting submission, XP and eligibility.

```text
id uuid primary key default gen_random_uuid()
student_id uuid not null references profiles(id) on delete restrict
assessment_id uuid not null references assessments(id) on delete restrict
submission_id uuid not null unique references submissions(id) on delete restrict
xp_transaction_id uuid not null unique references xp_transactions(id) on delete restrict
completed_at timestamptz not null
awarded_at timestamptz not null
eligibility_status text not null default 'eligible'
  check (eligibility_status in ('eligible','excluded_review'))
created_at timestamptz not null default now()

foreign key (xp_transaction_id, submission_id, student_id)
  references xp_transactions (id, assessment_submission_id, student_id)
  on delete restrict
```

Required indexes:

```text
unique (submission_id)
unique (xp_transaction_id)
composite unique FK support (id, assessment_submission_id, student_id) on xp_transactions
index (student_id, created_at desc)
index (assessment_id)
```

Timestamp mapping:

- `completed_at` **must equal** `submissions.submitted_at`;
- `awarded_at` **must equal** `xp_transactions.created_at`;
- both must be `>= economy_config.wallet_funding_started_at`;
- these values are copied from authoritative rows by the server-side wrapper/trigger;
- no client-controlled timestamp is accepted.

The validation trigger checks equality, not merely ordering.

### 2.5 `shop_items`

Purpose: central cosmetic catalogue, server-priced.

```text
id uuid primary key default gen_random_uuid()
code text not null unique check (char_length(trim(code)) between 2 and 64)
title text not null check (char_length(trim(title)) between 1 and 120)
description text not null default '' check (char_length(description) <= 600)
kind text not null
  check (kind in ('avatar_accessory','profile_theme','badge','title'))
price_wallet_xp integer not null check (price_wallet_xp > 0)
active boolean not null default false
asset_key text not null
metadata jsonb not null default '{}'::jsonb
created_at timestamptz not null default now()
updated_at timestamptz not null default now()
```

Indexes:

```text
unique (code)
index (active) where active
index (kind)
```

No items or prices are approved by this contract.

### 2.6 `shop_purchases`

Purpose: successful purchase record and idempotency owner.

```text
id uuid primary key default gen_random_uuid()
student_id uuid not null references profiles(id) on delete restrict
item_id uuid not null references shop_items(id) on delete restrict
price_wallet_xp integer not null check (price_wallet_xp > 0)
idempotency_key text not null
  check (char_length(idempotency_key) between 8 and 128)
  check (idempotency_key ~ '^[A-Za-z0-9._:-]+$')
created_at timestamptz not null default now()

unique (student_id, idempotency_key)
```

Indexes:

```text
unique (student_id, idempotency_key)
index (student_id, created_at desc)
index (item_id)
```

Debit relationship is owned by `wallet_transactions.purchase_id`; there is no circular
purchase→wallet FK.

### 2.7 `student_inventory`

Purpose: permanent ownership.

```text
student_id uuid not null references profiles(id) on delete restrict
item_id uuid not null references shop_items(id) on delete restrict
purchase_id uuid not null unique references shop_purchases(id) on delete restrict
acquired_at timestamptz not null default now()

primary key (student_id, item_id)
```

Indexes:

```text
primary key (student_id, item_id)
unique (purchase_id)
index (item_id)
```

One student owns an item once; one purchase produces one inventory row.

### 2.8 `classroom_shop_settings`

Purpose: teacher-controlled, default-off shop switch.

```text
classroom_id uuid primary key references classrooms(id) on delete cascade
shop_enabled boolean not null default false
updated_by uuid not null references profiles(id)
updated_at timestamptz not null default now()
```

Indexes:

- primary key;
- no separate index required in MVP.

Only the teacher ownership RPC mutates this table.

### 2.9 `xp_transactions` added column

```text
assessment_submission_id uuid null
  references submissions(id) on delete restrict

unique (id, assessment_submission_id, student_id)
```

Historical assessment XP rows remain `NULL`; no backfill.

### 2.10 Read-only views

`student_shop_items`: security-definer/security-barrier view exposing active catalogue items
only when an enabled classroom membership exists.

`classroom_shop_status`: security-definer/security-barrier view exposing only the student’s
own classroom IDs and enabled state.

No direct student table access.

---

## 3. Wallet eligibility and funding

A Wallet XP credit is created only when:

1. a new assessment XP row exists through the approved wrapper;
2. `submission_id` is present on the XP row;
3. event links exactly match student, assessment, submission and XP;
4. `completed_at = submissions.submitted_at`;
5. `awarded_at = xp_transactions.created_at`;
6. both timestamps are at/after activation;
7. event status is `eligible`.

Funding path:

```text
submit_challenge wrapper
→ core submission/XP/profile update
→ exact event insert
→ event validation
→ funding trigger
→ one wallet credit
→ wallet balance increment
```

Wallet credit amount is `xp_transactions.amount`. Event rows have no amount column.

Excluded from funding:

- all historical XP;
- competition XP and reversals;
- late/backfilled/ambiguous awards;
- pre-activation submissions/XP;
- `excluded_review` events;
- direct owner/service-role awards with no event.

---

## 4. Purchase transaction and atomic rollback

```text
purchase_shop_item(p_item_id uuid, p_idempotency_key text)
```

Lock order:

```text
1. profiles (student)                 FOR KEY SHARE
2. classroom_shop_settings             FOR SHARE, classroom_id ascending
3. student_wallets                     FOR UPDATE
4. shop_purchases/debit/inventory
```

Steps:

1. Authenticate student; validate key.
2. Look up existing `(student_id, idempotency_key)` **before** price/availability checks.
3. Same item → return original purchase/debit/inventory.
4. Different item → idempotency conflict.
5. New key:
   - lock profile;
   - lock all current membership settings in ascending classroom order;
   - recheck existing key;
   - require at least one enabled classroom;
   - require active item and authoritative current price;
   - require no existing inventory and sufficient wallet balance;
   - lock wallet;
   - insert purchase;
   - insert exactly one wallet debit with `purchase_id`;
   - decrement wallet;
   - insert inventory;
   - commit.
6. Any failure rolls back all steps.

Deferred constraint trigger verifies at commit that every inserted purchase has exactly one
debit. A purchase cannot commit without its debit; a debit cannot commit without a purchase.

---

## 5. Idempotency and duplicate protection

- Per-student key, 8–128 chars, `[A-Za-z0-9._:-]`.
- Unique `(student_id, idempotency_key)`.
- Existing key same item returns original result even if item inactive, price changed or shop
  disabled.
- Existing key different item rejects.
- Concurrent same-key requests serialize on profile/unique key.
- At most one purchase, one debit and one inventory row survive.
- The wallet ledger itself has no separate idempotency key; purchase idempotency owns retries.

---

## 6. Inventory ownership

- Permanent cosmetic ownership in MVP.
- `primary key (student_id, item_id)` prevents duplicate ownership.
- `purchase_id` unique links one inventory row to one purchase.
- No consumables, trading, gifting, resale or public inventory ranking.
- Deleting users/items/purchases is restricted where history exists.

---

## 7. XP ledger integration and reconciliation

### Learning XP

- Purchases never change `xp_transactions` or `profiles.xp`.
- Competition behavior remains independent.
- `class_top10()` remains assessment-only.

### Exact reconciliation queries

```sql
-- 1. Wallet balance matches ledger
select w.student_id, w.wallet_xp,
       coalesce(sum(case when t.entry_type='credit' then t.amount else -t.amount end),0) as ledger
from student_wallets w
left join wallet_transactions t on t.student_id = w.student_id
group by w.student_id, w.wallet_xp
having w.wallet_xp <> ledger;
-- must return zero rows

-- 2. No negative wallets
select student_id from student_wallets where wallet_xp < 0;
-- zero rows

-- 3. Every purchase has exactly one debit
select p.id, count(t.id) as debits
from shop_purchases p
left join wallet_transactions t
  on t.purchase_id = p.id and t.source_type='shop_purchase'
group by p.id
having count(t.id) <> 1;
-- zero rows

-- 4. Every shop debit belongs to one purchase
select t.id
from wallet_transactions t
left join shop_purchases p on p.id = t.purchase_id
where t.source_type='shop_purchase'
  and (t.purchase_id is null or p.id is null or t.student_id <> p.student_id);
-- zero rows

-- 5. Every purchase has exactly one inventory row
select p.id, count(i.purchase_id) as inventory_rows
from shop_purchases p
left join student_inventory i on i.purchase_id = p.id
group by p.id
having count(i.purchase_id) <> 1;
-- zero rows

-- 6. Every inventory row has one purchase and is owned by the same student
select i.*
from student_inventory i
left join shop_purchases p on p.id = i.purchase_id
where p.id is null or p.student_id <> i.student_id or p.item_id <> i.item_id;
-- zero rows

-- 7. Every wallet credit maps to one eligible exact event
select t.id
from wallet_transactions t
left join assessment_award_events e on e.id = t.source_id
where t.source_type='assessment_award_event'
  and (e.id is null or e.student_id <> t.student_id
       or e.eligibility_status <> 'eligible'
       or e.xp_transaction_id is null);
-- zero rows

-- 8. No duplicate event/XP/credit/purchase/inventory
select submission_id from assessment_award_events group by submission_id having count(*) > 1;
select xp_transaction_id from assessment_award_events group by xp_transaction_id having count(*) > 1;
-- zero rows

-- 9. Learning XP unchanged by purchases
select count(*) from shop_purchases p
where exists (
  select 1 from xp_transactions t
  where t.student_id=p.student_id
    and t.source_type='shop_purchase'
);
-- must be zero; purchases have no XP source type
```

---

## 8. RLS and security boundaries

Select-own policies:

```text
student_wallets           student_id = auth.uid()
wallet_transactions       student_id = auth.uid()
assessment_award_events  student_id = auth.uid()
shop_purchases            student_id = auth.uid()
student_inventory         student_id = auth.uid()
```

Views:

- `student_shop_items`: active items only when `exists` enabled classroom for `auth.uid()`;
- `classroom_shop_status`: own classroom IDs only.

Denied:

- direct `shop_items` and `classroom_shop_settings` table access;
- all authenticated/anon writes to wallet/event/shop tables;
- `anon` access to everything;
- service role execute of core;
- client execution of trigger/helper functions.

Function ACL matrix remains as Revision 9:

```text
submit_challenge              authenticated
submit_challenge_core         owner only
purchase_shop_item            authenticated
set_classroom_shop_enabled    authenticated teacher owner
triggers/helpers              owner only
```

All SECURITY DEFINER functions use fixed `search_path` and qualified names.

---

## 9. Assessment submission integration and atomic deployment

### Wrapper migration

One transaction:

1. Rename `submit_challenge` to `submit_challenge_core`.
2. Revoke core from `PUBLIC`, `anon`, `authenticated`, `service_role`.
3. Add `assessment_submission_id` and composite uniqueness.
4. Update core XP insert to set exact submission ID.
5. Create wrapper `submit_challenge(uuid,jsonb)`.
6. Grant wrapper to `authenticated`, revoke PUBLIC/anon.
7. Create event validation/funding triggers.
8. Create purchase and settings RPCs.
9. Commit.
10. Reload PostgREST schema cache.

Atomicity guarantee:

- DDL/privilege changes are transactional;
- no committed state exposes the core;
- no committed state lacks the wrapper;
- Phase 5 tests keep calling `submit_challenge`;
- wrapper preserves core errors/response shape;
- null auth fails before core;
- if any step fails, whole migration rolls back;
- after commit, verify function ACLs and schema cache.

No window where an authenticated student can call the core between rename and wrapper creation.

---

## 10. Multiple-classroom policy

A student may belong to many classrooms.

**Policy:** shop-eligible if **at least one** current classroom membership has
`classroom_shop_settings.shop_enabled = true`.

Implications:

- one enabled classroom unlocks the central catalogue;
- disabling one classroom does not hide the shop if another enabled classroom exists;
- a teacher cannot disable the shop for a student through their own classroom when another
  classroom enables it;
- students see a central catalogue, not classroom-specific items;
- catalogue items cannot be hidden per classroom in MVP;
- purchase RPC rechecks the same `EXISTS` predicate under locks;
- no classroom parameter is accepted by the purchase RPC.

Future classroom-specific catalogues would require a new availability model; they are out of
scope.

---

## 11. D7 — corrected catalogue decision

**Decision:** no shop items and no prices are approved by this contract.

- The initial catalogue is **empty**.
- `shop_items.active` defaults false.
- The shop UI must show an honest empty state.
- No placeholder items, prices or rewards may be created for production.
- Enabling a catalogue requires a separate explicit owner approval with exact items/prices.
- Test fixtures may use disposable local items, never production catalogue data.

This replaces the contradictory “Initial cosmetic catalog and prices” wording.

---

## 12. Concurrency test plan

### A. Simultaneous purchases, different keys

Two purchases by one student with sufficient balance:

- lock order must not deadlock;
- both may succeed if balance allows;
- wallet debits must equal both prices;
- balance must be non-negative.

### B. Same idempotency key

Two concurrent purchases with the same key:

- exactly one purchase;
- exactly one debit;
- exactly one inventory row;
- both requests return the same purchase or a conflict-safe result.

### C. Shop disablement during purchase

Teacher disables the classroom while a purchase is in flight:

- disable-first → purchase rechecks and rejects;
- purchase-locks-first → purchase commits against validated state, then disable commits;
- no purchase against a disabled state after commit.

### D. Assessment funding concurrency

Concurrent submissions/events:

- one XP row per assessment;
- one event per submission/XP;
- one wallet credit;
- no duplicate balance increment.

### E. Purchase vs assessment funding

Purchase and assessment funding for the same student:

- profile→settings→wallet order prevents deadlock;
- one does not overwrite the other’s wallet increment/decrement;
- both reconcile.

### F. Retry after item deactivation/price change/shop disable

Same idempotency key returns the original purchase without a second debit.

### G. Inventory race

Same student buys same item twice:

- one purchase/inventory row;
- second rejects or returns existing entitlement;
- no duplicate ownership.

### H. Migration cutover

During transactional migration:

- no client can call the core;
- wrapper appears only after commit;
- Phase 5 tests pass after cutover;
- rollback leaves old function intact.

---

## 13. Risks and limitations

- No refunds, manual corrections or defective-purchase resolution.
- No consumables, trading, resale or cash value.
- No catalogue items/prices approved.
- Multi-classroom “any enabled” policy limits teacher control.
- Purchase/debit relationship relies on a deferred constraint trigger for “at least one” debit;
  direct table grants are revoked and history is append-only.
- `shop_purchases` does not store `wallet_transaction_id`; the debit links via
  `wallet_transactions.purchase_id`. Reconciliation uses that join.
- Contract is 777+ lines of proposed rules; implementation must preserve Phase 5/6/7.
- Production funding remains blocked until D5 and GATE-2.

---

## 14. Owner approval questions

D1 remains **PENDING**. Please decide:

1. **D1:** Approve Revision 10 as the Phase 8 economy contract? Yes / No / Revise.
2. **D2:** Approve the same-signature wrapper? Yes / No.
3. **D3:** Approve `assessment_submission_id` linkage? Yes / No.
4. **D4:** Approve old-core execute revocation? Yes / No.
5. **D5:** Supply exact `YYYY-MM-DDTHH:MM:SSZ` activation timestamp, or explicitly defer
   funding activation.
6. **D6:** Approve permanent historical/competition/backfill exclusions? Yes / No.
7. **D7:** Approve **empty catalogue** until a separately approved catalogue/prices? Yes / No.
8. **D8:** Confirm **$0 new spending**? Yes / No.
9. **GATE-1:** After D1–D8, authorize local/staging implementation? Yes / No.

No implementation until explicit approval.

---

## 15. Confirmation

- Documentation only.
- No application code changed.
- No migrations or database objects created.
- No XP formula, records or balances changed.
- No chapters or RLS changed.
- No API credits spent.
- No commits or pushes.
