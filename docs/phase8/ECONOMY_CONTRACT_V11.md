# NABTA — Phase 8 Economy Contract V1

## Revision 11 — Integrity Correction Pass

**Status:** **FINAL PROPOSED — NOT APPROVED.**
**Supersedes:** Revision 10 only after explicit D1 approval.
**D1:** **PENDING / REVISE.**
**Implementation:** NOT STARTED.
**This document supersedes Revision 10 where it differs. All other Revision 10 rules remain.**

Revision 11 responds to the five remaining owner objections:

1. purchase/debit ownership;
2. inventory/purchase ownership;
3. assessment/event/credit integrity;
4. same-key concurrency serialization;
5. append-only wallet ledger protection.

No application code, migration, database object, balance or XP record has been changed.

---

## 1. Purchase / debit ownership

### Requirement

A wallet debit for a purchase must belong to the same student as the purchase.

### Proposed constraint

`shop_purchases` gets a composite uniqueness target:

```sql
alter table public.shop_purchases
  add constraint shop_purchases_id_student_key
  unique (id, student_id);
```

`wallet_transactions` references it:

```sql
alter table public.wallet_transactions
  add constraint wallet_transactions_purchase_owner_fkey
  foreign key (purchase_id, student_id)
  references public.shop_purchases (id, student_id)
  on delete restrict;
```

The wallet shape check remains:

```sql
check (
  (source_type = 'assessment_award_event'
    and entry_type = 'credit'
    and assessment_event_id is not null
    and source_id = assessment_event_id
    and purchase_id is null)
  or
  (source_type = 'shop_purchase'
    and entry_type = 'debit'
    and purchase_id is not null
    and source_id = purchase_id
    and assessment_event_id is null)
)
```

Exactly one debit per purchase:

```sql
create unique index wallet_transactions_one_purchase_debit
  on public.wallet_transactions (purchase_id)
  where purchase_id is not null;
```

A deferred constraint trigger on `shop_purchases` verifies at commit:

```sql
create constraint trigger shop_purchases_require_one_debit
after insert on public.shop_purchases
deferrable initially deferred
for each row execute function public.assert_purchase_has_one_debit();
```

`assert_purchase_has_one_debit()` requires:

- exactly one `wallet_transactions` row with `purchase_id = NEW.id`;
- `entry_type='debit'`;
- `student_id = NEW.student_id`;
- `amount = NEW.price_wallet_xp`.

A `BEFORE UPDATE OR DELETE` trigger on `wallet_transactions` rejects mutation of any purchase
debit, so the relationship cannot be broken after creation.

### What it prevents

- debit charged to a different student;
- two debits for one purchase;
- a successful purchase with no debit;
- a debit repointed to another purchase;
- a debit deleted after purchase.

### Tests

Positive:

- student A buys item; one debit with purchase_id and student A; amount equals price.

Negative:

- insert debit with purchase_id of A but student B → FK violation;
- insert second debit for same purchase → unique violation;
- commit purchase without debit → deferred trigger failure;
- update/delete debit → append-only trigger failure.

---

## 2. Inventory / purchase ownership

### Requirement

An inventory row must belong to the same student and item as its purchase.

### Proposed constraint

```sql
alter table public.shop_purchases
  add constraint shop_purchases_id_student_item_key
  unique (id, student_id, item_id);

alter table public.student_inventory
  add constraint student_inventory_purchase_owner_fkey
  foreign key (purchase_id, student_id, item_id)
  references public.shop_purchases (id, student_id, item_id)
  on delete restrict;

create unique index student_inventory_one_purchase
  on public.student_inventory (purchase_id);
```

`primary key (student_id, item_id)` continues to prevent duplicate ownership.

### What it prevents

- student A’s inventory pointing to student B’s purchase;
- inventory item differing from purchased item;
- one purchase creating multiple inventory rows;
- inventory without a valid purchase.

### Tests

Positive:

- purchase A/item X creates inventory A/X with same purchase_id.

Negative:

- inventory student B with purchase A → composite FK violation;
- inventory item Y with purchase X → composite FK violation;
- second inventory for same purchase → unique violation.

---

## 3. Assessment / event / credit integrity

### Requirements

The event must match:

- the submission;
- the submission’s assessment;
- the student;
- the exact assessment XP row;
- the assessment ID.

The wallet credit must match the event and the XP amount.

### Required uniqueness targets

```sql
-- submissions must expose the composite target
alter table public.submissions
  add constraint submissions_id_assessment_student_key
  unique (id, assessment_id, student_id);

-- XP must expose assessment source and student
alter table public.xp_transactions
  add constraint xp_transactions_id_source_student_key
  unique (id, source_id, student_id);

-- existing exact submission target
alter table public.xp_transactions
  add constraint xp_transactions_id_submission_student_key
  unique (id, assessment_submission_id, student_id);
```

### Event composite FKs

```sql
alter table public.assessment_award_events
  add constraint assessment_event_submission_assessment_student_fkey
  foreign key (submission_id, assessment_id, student_id)
  references public.submissions (id, assessment_id, student_id)
  on delete restrict;

alter table public.assessment_award_events
  add constraint assessment_event_xp_assessment_student_fkey
  foreign key (xp_transaction_id, assessment_id, student_id)
  references public.xp_transactions (id, source_id, student_id)
  on delete restrict;

alter table public.assessment_award_events
  add constraint assessment_event_xp_submission_student_fkey
  foreign key (xp_transaction_id, submission_id, student_id)
  references public.xp_transactions (id, assessment_submission_id, student_id)
  on delete restrict;
```

The validation trigger additionally requires:

- XP `source_type='assessment'`;
- XP `entry_type='credit'`;
- XP `reversal_of is null`;
- XP `competition_award_id is null`;
- XP `source_id = event.assessment_id`;
- XP `assessment_submission_id = event.submission_id`;
- submission `assessment_id = event.assessment_id`;
- `completed_at = submission.submitted_at`;
- `awarded_at = xp.created_at`;
- both timestamps at/after activation.

### Credit linkage and amount equality

Add to `wallet_transactions`:

```sql
assessment_event_id uuid null
  references public.assessment_award_events(id) on delete restrict;
```

Event-credit shape:

```sql
(source_type='assessment_award_event'
 and entry_type='credit'
 and assessment_event_id is not null
 and source_id=assessment_event_id
 and purchase_id is null)
```

One credit per event:

```sql
create unique index wallet_transactions_one_event_credit
  on public.wallet_transactions (assessment_event_id)
  where assessment_event_id is not null;
```

A `BEFORE INSERT OR UPDATE` validation trigger on `wallet_transactions` requires:

- event exists and belongs to the same student;
- event `submission_id` and `xp_transaction_id` are valid;
- event status is `eligible`;
- `amount = xp_transactions.amount`;
- `source_id = assessment_event_id`.

A deferred constraint trigger on `assessment_award_events` verifies at commit:

- exactly one credit for each `eligible` event;
- zero credits for `excluded_review`.

### What it prevents

- event with a submission from a different assessment/student;
- event with an XP row from a different assessment/student;
- credit for an `excluded_review` event;
- credit amount different from XP amount;
- two credits for one event;
- event created with mismatched timestamps.

### Tests

Positive:

- exact submission/XPreward creates one eligible event, one credit equal to XP.

Negative:

- event assessment differs from submission assessment → FK violation;
- event assessment differs from XP source_id → FK violation;
- event student differs → FK violation;
- credit amount differs → trigger failure;
- `excluded_review` credit → trigger failure;
- two credits per event → unique failure.

---

## 4. Same-key concurrency

### Problem

`FOR KEY SHARE` is a foreign-key-oriented lock and does not serialize two requests taking the
same profile row for idempotency purposes.

### Exact mechanism

At the start of `purchase_shop_item`, take a transaction-scoped advisory lock derived from the
student and idempotency key:

```sql
perform pg_advisory_xact_lock(
  hashtextextended(p_student_id::text || ':' || p_idempotency_key, 0)
);
```

Then:

1. Select the existing purchase for `(student_id,idempotency_key)`.
2. If found with the same item, return its purchase, debit and inventory.
3. If found with another item, raise an idempotency conflict.
4. Otherwise lock profile/settings/wallet and proceed.

Insertion uses non-erroring conflict handling:

```sql
insert into public.shop_purchases (...)
values (...)
on conflict (student_id, idempotency_key) do nothing
returning id;
```

If no row is returned, select the existing purchase and return that original result. Never catch
a unique-violation exception inside the main transaction; catching it would abort the
transaction. Advisory locking plus `ON CONFLICT DO NOTHING` avoids that state.

Hash collisions only cause extra serialization of unrelated keys; they do not relax correctness.

### What it prevents

- two purchases/debits for the same key;
- second request failing due to an aborted transaction;
- one request returning success while another creates a second purchase.

### Tests

Positive:

- simultaneous same-key requests return the same purchase ID, one debit, one inventory row.

Negative:

- same key different item → conflict, no debit;
- direct concurrent inserts without advisory lock → unique constraint still blocks duplicate.

---

## 5. Append-only wallet ledger

### Requirement

Wallet transaction history must not be updated or deleted, including by privileged application
paths.

### Database protections

```sql
revoke update, delete on public.wallet_transactions
  from public, anon, authenticated, service_role;

create or replace function public.reject_wallet_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'wallet_transactions is append-only';
end;
$$;

create trigger wallet_transactions_append_only
before update or delete on public.wallet_transactions
for each row execute function public.reject_wallet_mutation();
```

No client write grants exist in addition to the trigger. The trigger applies to accidental
application/service-role mutation. Database superuser can drop a trigger, but that is a
controlled migration action, not an application path.

### Future corrections without rewriting history

A future approved correction must be a new ledger row:

```text
source_type = 'admin_adjustment'
entry_type = 'credit' | 'debit'
source_id = adjustment UUID
correction_of = original wallet_transaction_id
adjustment_reason = required text
purchase_id = null
assessment_event_id = null
```

No `admin_adjustment` RPC is implemented in the MVP. The source type and columns are reserved
so corrections never mutate prior rows. A correction must not change Learning XP.

### What it prevents

- editing a historical debit/credit;
- deleting a ledger row to hide a purchase;
- “fixing” a balance by rewriting history;
- service-role cleanup accidentally erasing audit history.

### Tests

Positive:

- insert a correction row (when separately authorized) leaves prior row unchanged and
  reconciliation includes both.

Negative:

- update wallet transaction → trigger exception;
- delete wallet transaction → trigger exception;
- authenticated/service_role direct update/delete → denied by grants and trigger.

---

## 6. Revised consolidated tables

Only amended columns/constraints are repeated here; unchanged Revision 10 details remain.

```text
shop_purchases
  id uuid primary key
  student_id uuid not null references profiles(id) on delete restrict
  item_id uuid not null references shop_items(id) on delete restrict
  price_wallet_xp integer not null check (price_wallet_xp > 0)
  idempotency_key text not null check (8..128, pattern)
  created_at timestamptz not null default now()
  unique (student_id, idempotency_key)
  unique (id, student_id)                  -- wallet composite FK target
  unique (id, student_id, item_id)         -- inventory composite FK target

wallet_transactions
  id uuid primary key
  student_id uuid not null references profiles(id) on delete restrict
  amount integer not null check (amount > 0)
  entry_type check (credit|debit)
  source_type check (assessment_award_event|shop_purchase|admin_adjustment)
  source_id uuid not null
  purchase_id uuid null
  assessment_event_id uuid null
  correction_of uuid null references wallet_transactions(id) on delete restrict
  adjustment_reason text null
  created_at timestamptz not null default now()

  foreign key (purchase_id, student_id)
    references shop_purchases(id, student_id) on delete restrict

  foreign key (assessment_event_id)
    references assessment_award_events(id) on delete restrict

  unique (student_id, source_type, source_id)
  unique (purchase_id) where purchase_id is not null
  unique (assessment_event_id) where assessment_event_id is not null

  check (
    (source_type='assessment_award_event' and entry_type='credit'
      and assessment_event_id is not null and source_id=assessment_event_id
      and purchase_id is null and correction_of is null)
    or
    (source_type='shop_purchase' and entry_type='debit'
      and purchase_id is not null and source_id=purchase_id
      and assessment_event_id is null and correction_of is null)
    or
    (source_type='admin_adjustment'
      and correction_of is not null and adjustment_reason is not null
      and purchase_id is null and assessment_event_id is null)
  )

student_inventory
  student_id uuid not null references profiles(id) on delete restrict
  item_id uuid not null references shop_items(id) on delete restrict
  purchase_id uuid not null unique references shop_purchases(id) on delete restrict
  acquired_at timestamptz not null default now()
  primary key (student_id, item_id)

  foreign key (purchase_id, student_id, item_id)
    references shop_purchases(id, student_id, item_id) on delete restrict

assessment_award_events
  id uuid primary key
  student_id uuid not null references profiles(id) on delete restrict
  assessment_id uuid not null references assessments(id) on delete restrict
  submission_id uuid not null unique references submissions(id) on delete restrict
  xp_transaction_id uuid not null unique references xp_transactions(id) on delete restrict
  completed_at timestamptz not null
  awarded_at timestamptz not null
  eligibility_status check (eligible|excluded_review)
  created_at timestamptz not null default now()

  foreign key (submission_id, assessment_id, student_id)
    references submissions(id, assessment_id, student_id)
  foreign key (xp_transaction_id, assessment_id, student_id)
    references xp_transactions(id, source_id, student_id)
  foreign key (xp_transaction_id, submission_id, student_id)
    references xp_transactions(id, assessment_submission_id, student_id)
```

### Circular dependency check

- `shop_purchases` → `shop_items`, `profiles`
- `wallet_transactions` → `shop_purchases`, `assessment_award_events`, `profiles`
- `student_inventory` → `shop_purchases`, `shop_items`, `profiles`
- `assessment_award_events` → `xp_transactions`, `submissions`, `assessments`, `profiles`
- no table references back from purchase to wallet;
- no table references back from event to wallet;
- no table references back from inventory to wallet.

The graph is acyclic. Migration order:

1. add unique targets on `profiles`, `submissions`, `xp_transactions`;
2. create `shop_items`;
3. create `shop_purchases`;
4. create `assessment_award_events`;
5. create `wallet_transactions`;
6. create `student_inventory`;
7. create `student_wallets`, `economy_config`, settings;
8. create triggers/functions;
9. create views/RPCs;
10. wrapper/event cutover.

No forward reference remains.

---

## 7. Revised reconciliation queries

```sql
-- 1. Wallet balance vs ledger
select w.student_id, w.wallet_xp,
       coalesce(sum(case when t.entry_type='credit' then t.amount else -t.amount end),0) ledger
from student_wallets w
left join wallet_transactions t on t.student_id=w.student_id
group by w.student_id, w.wallet_xp
having w.wallet_xp <> ledger;

-- 2. Purchase: same student, exact one debit, exact amount
select p.id, count(t.id) debits,
       coalesce(sum(t.amount),0) paid,
       p.price_wallet_xp
from shop_purchases p
left join wallet_transactions t
  on t.purchase_id=p.id
 and t.source_type='shop_purchase'
 and t.entry_type='debit'
 and t.student_id=p.student_id
group by p.id, p.price_wallet_xp
having count(t.id) <> 1
   or coalesce(sum(t.amount),0) <> p.price_wallet_xp;

-- 3. Inventory: same student/item/purchase
select i.*
from student_inventory i
left join shop_purchases p
  on p.id=i.purchase_id
 and p.student_id=i.student_id
 and p.item_id=i.item_id
where p.id is null;

-- 4. One inventory per purchase
select purchase_id, count(*)
from student_inventory
group by purchase_id
having count(*) <> 1;

-- 5. Event: exact submission/assessment/student
select e.id
from assessment_award_events e
left join submissions s
  on s.id=e.submission_id
 and s.assessment_id=e.assessment_id
 and s.student_id=e.student_id
where s.id is null;

-- 6. Event: exact XP/assessment/student/submission
select e.id
from assessment_award_events e
left join xp_transactions x
  on x.id=e.xp_transaction_id
 and x.student_id=e.student_id
 and x.source_type='assessment'
 and x.source_id=e.assessment_id
 and x.assessment_submission_id=e.submission_id
 and x.entry_type='credit'
 and x.reversal_of is null
 and x.competition_award_id is null
where x.id is null;

-- 7. Event: exact one credit, amount equals XP
select e.id, count(t.id) credits, coalesce(sum(t.amount),0) credited,
       x.amount xp_amount
from assessment_award_events e
join xp_transactions x on x.id=e.xp_transaction_id
left join wallet_transactions t
  on t.assessment_event_id=e.id
 and t.source_type='assessment_award_event'
 and t.entry_type='credit'
 and t.student_id=e.student_id
group by e.id, x.amount
having count(t.id) <> 1 or coalesce(sum(t.amount),0) <> x.amount;

-- 8. No credits for excluded events
select t.id
from wallet_transactions t
join assessment_award_events e on e.id=t.assessment_event_id
where e.eligibility_status <> 'eligible';

-- 9. No negative balance
select student_id from student_wallets where wallet_xp < 0;

-- 10. No duplicate event/credit
select submission_id from assessment_award_events group by submission_id having count(*) > 1;
select xp_transaction_id from assessment_award_events group by xp_transaction_id having count(*) > 1;
select assessment_event_id from wallet_transactions where assessment_event_id is not null
group by assessment_event_id having count(*) > 1;

-- 11. Learning XP unchanged by shop
select count(*) from wallet_transactions t
join xp_transactions x on x.id=t.source_id
where t.source_type='shop_purchase';
-- zero
```

All queries must return zero rows.

---

## 7A. Trigger and transaction pseudocode

Exact constraints above are the primary guarantees. The following trigger logic supplies the
cross-row checks that SQL CHECK constraints cannot express.

```text
assert_purchase_has_one_debit(NEW):
  select count(*), coalesce(sum(amount),0)
  from wallet_transactions
  where purchase_id = NEW.id
    and source_type = 'shop_purchase'
    and entry_type = 'debit'
    and student_id = NEW.student_id;

  if count <> 1 or sum <> NEW.price_wallet_xp:
    raise exception 'purchase must have exactly one matching debit';
```

```text
assert_event_has_one_credit(NEW):
  select count(*), coalesce(sum(t.amount),0), x.amount
  from assessment_award_events e
  join xp_transactions x on x.id=e.xp_transaction_id
  left join wallet_transactions t
    on t.assessment_event_id=e.id
   and t.source_type='assessment_award_event'
   and t.entry_type='credit'
  where e.id=NEW.id
  group by x.amount;

  if NEW.eligibility_status='eligible':
    require count=1 and credited=x.amount;
  else:
    require count=0;
```

```text
validate_event_credit(NEW) before insert/update on wallet_transactions
where NEW.source_type='assessment_award_event':
  select e.student_id, e.eligibility_status, e.xp_transaction_id,
         x.amount, x.source_id, x.assessment_submission_id,
         x.entry_type, x.reversal_of, x.competition_award_id
  from assessment_award_events e
  join xp_transactions x on x.id=e.xp_transaction_id
  where e.id=NEW.assessment_event_id;

  require e.student_id=NEW.student_id;
  require e.eligibility_status='eligible';
  require x.source_type='assessment';
  require x.entry_type='credit';
  require x.reversal_of is null;
  require x.competition_award_id is null;
  require x.source_id=e.assessment_id;
  require x.assessment_submission_id=e.submission_id;
  require NEW.amount=x.amount;
  require NEW.source_id=e.id;
```

```text
purchase_shop_item(student, item, key):
  perform pg_advisory_xact_lock(hash(student || ':' || key));

  existing := select * from shop_purchases
              where student_id=student and idempotency_key=key;
  if existing:
    if existing.item_id=item: return existing + debit + inventory;
    else raise idempotency_conflict;

  lock profile FOR KEY SHARE;
  lock membership settings FOR SHARE ordered by classroom_id;
  recheck existing idempotency row;
  require enabled classroom;
  require active item and server price;
  require not owned and wallet >= price;
  lock wallet FOR UPDATE;

  purchaseId := insert shop_purchases(...)
    on conflict (student_id, idempotency_key) do nothing
    returning id;

  if purchaseId is null:
    existing := select ...;
    return existing + debit + inventory;  -- no exception, no aborted transaction
  end if;

  insert wallet_transactions(
    student_id, amount=price, entry_type='debit',
    source_type='shop_purchase', source_id=purchaseId, purchase_id=purchaseId
  );

  update student_wallets set wallet_xp=wallet_xp-price
  where student_id=student and wallet_xp>=price;

  insert student_inventory(student,item,purchaseId);
  commit;  -- deferred one-debit trigger checks
```

```text
admin correction (future, not implemented):
  insert wallet_transactions(
    student_id,
    amount,
    entry_type in ('credit','debit'),
    source_type='admin_adjustment',
    source_id=adjustment_id,
    correction_of=original_transaction_id,
    adjustment_reason=reason
  );
  -- prior row is never updated or deleted
```

## 8. Tests added by Revision 11

### Positive

- purchase + debit same student and price;
- inventory same student/item/purchase;
- exact event/submission/assessment/XP link;
- credit amount equals XP amount;
- concurrent same-key returns same purchase;
- correction insert leaves original ledger row untouched and reconciles.

### Negative

- cross-student debit;
- second debit;
- purchase without debit;
- debit update/delete;
- inventory cross-student/item;
- duplicate inventory per purchase;
- event wrong assessment/submission/student;
- credit wrong amount or excluded event;
- same key different item;
- duplicate credit;
- wallet update/delete;
- direct table writes.

---

## 9. Migration atomicity

Single transaction:

1. add unique targets on `submissions` / `xp_transactions`;
2. create tables in dependency order;
3. create constraints/indexes;
4. create trigger functions;
5. create views/RPCs;
6. rename core/revoke;
7. add `assessment_submission_id`;
8. create wrapper;
9. create event/funding triggers;
10. commit;
11. reload PostgREST schema cache.

No committed state exposes `submit_challenge_core` or lacks `submit_challenge`. Failure rolls
back all DDL. Phase 5 tests keep calling the same public function.

---

## 10. D7 / catalogue

No items or prices are approved. Initial catalogue is empty. `shop_items.active` defaults
false. Any production catalogue requires separate explicit owner approval.

---

## 11. Confirmation

Documentation only. No application code, migrations, database objects, XP records, balances,
chapters, RLS or API usage were changed. No commits or pushes.

**D1 remains REVISE / NOT APPROVED.** No approval request is made until the owner reviews
Revision 11.
