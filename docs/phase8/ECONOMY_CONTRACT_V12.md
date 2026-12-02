# NABTA — Phase 8 Economy Contract V1

## Revision 12 — Final Integrity Correction Pass

**Status:** **FINAL PROPOSED — NOT APPROVED.**
**D1:** **PENDING / REVISE / NOT APPROVED.**
**Supersedes:** Revision 11 only after explicit D1 approval.
**Implementation:** NOT STARTED.
**This revision is documentation only.**

Revision 12 resolves the remaining migration-order, immutability, adjustment, reconciliation and
consistency issues. Where this document differs from Revision 11, this document controls.

---

## 0. Plain-language model

- **Learning XP** remains unchanged and cannot be spent.
- **Wallet XP** is a separate cosmetic currency funded only by exact future assessment events.
- A purchase has exactly one debit, one inventory row, and one student.
- Purchases and assessment events are append-only. Corrections are new wallet entries, not
  edits.
- The initial catalogue is empty; no items or prices are approved.
- Nothing is implemented until D1–D8 and GATE-1 are explicitly approved.

---

## 1. Migration dependency order

### Exact executable order

All steps run in **one transaction**. Preflight duplicates before starting.

```sql
begin;

-- 0. Preflight (abort if any query returns a row)
-- duplicate submissions (id,assessment_id,student_id) impossible via PK id, but verify
-- duplicate xp (id,source_id,student_id) impossible via PK id, but verify
-- duplicate xp (id,assessment_submission_id,student_id) impossible via PK id, but verify
-- existing xp rows may have NULL assessment_submission_id; allowed

-- 1. Add the column BEFORE any constraint or FK references it
alter table public.xp_transactions
  add column assessment_submission_id uuid null;

alter table public.xp_transactions
  add constraint xp_transactions_assessment_submission_fkey
  foreign key (assessment_submission_id)
  references public.submissions(id)
  on delete restrict;

-- 2. Unique targets used by events and purchase/debit links
alter table public.submissions
  add constraint submissions_id_assessment_student_key
  unique (id, assessment_id, student_id);

alter table public.xp_transactions
  add constraint xp_transactions_id_source_student_key
  unique (id, source_id, student_id);

alter table public.xp_transactions
  add constraint xp_transactions_id_submission_student_key
  unique (id, assessment_submission_id, student_id);

-- 3. Independent wallet/config/shop foundations
create table public.economy_config (...);
create table public.student_wallets (...);
create table public.shop_items (...);
create table public.classroom_shop_settings (...);

-- 4. Purchase table before wallet's purchase FK and inventory
create table public.shop_purchases (...);
alter table public.shop_purchases
  add constraint shop_purchases_id_student_key unique (id, student_id);
alter table public.shop_purchases
  add constraint shop_purchases_id_student_item_key unique (id, student_id, item_id);

-- 5. Event table after xp/submissions unique targets exist
create table public.assessment_award_events (...);
alter table public.assessment_award_events
  add constraint assessment_event_submission_fkey
  foreign key (submission_id, assessment_id, student_id)
  references public.submissions(id, assessment_id, student_id)
  on delete restrict;
alter table public.assessment_award_events
  add constraint assessment_event_xp_source_fkey
  foreign key (xp_transaction_id, assessment_id, student_id)
  references public.xp_transactions(id, source_id, student_id)
  on delete restrict;
alter table public.assessment_award_events
  add constraint assessment_event_xp_submission_fkey
  foreign key (xp_transaction_id, submission_id, student_id)
  references public.xp_transactions(id, assessment_submission_id, student_id)
  on delete restrict;

-- 6. Wallet after purchases and events; purchase/event links exist
create table public.wallet_transactions (...);
alter table public.wallet_transactions
  add constraint wallet_transactions_id_student_key
  unique (id, student_id);
alter table public.wallet_transactions
  add constraint wallet_transactions_purchase_owner_fkey
  foreign key (purchase_id, student_id)
  references public.shop_purchases(id, student_id)
  on delete restrict;
alter table public.wallet_transactions
  add constraint wallet_transactions_event_fkey
  foreign key (assessment_event_id)
  references public.assessment_award_events(id)
  on delete restrict;
alter table public.wallet_transactions
  add constraint wallet_transactions_correction_owner_fkey
  foreign key (correction_of, student_id)
  references public.wallet_transactions(id, student_id)
  on delete restrict;

-- 7. Inventory after purchases/items
create table public.student_inventory (...);
alter table public.student_inventory
  add constraint student_inventory_purchase_owner_fkey
  foreign key (purchase_id, student_id, item_id)
  references public.shop_purchases(id, student_id, item_id)
  on delete restrict;

-- 8. Trigger functions and triggers
-- wallet append-only, purchase append-only, event append-only, inventory append-only
-- deferred one-debit, deferred one-credit/excluded-zero, wallet non-negative
-- event validation, credit amount, purchase debit amount, activation guard

-- 9. Views and RPCs
-- student_shop_items, classroom_shop_status
-- purchase_shop_item, set_classroom_shop_enabled
-- submit_challenge_core/submit_challenge cutover

commit;
-- after commit: NOTIFY pgrst, 'reload schema';
```

### Dependency rules

- `xp_transactions.assessment_submission_id` is created **first**, before its FK and before the
  two composite unique constraints.
- `shop_purchases` is created before `wallet_transactions` and `student_inventory`.
- `assessment_award_events` is created before the wallet event FK.
- `wallet_transactions` is created before triggers/RPCs that write it.
- Deferred triggers are created only after all referenced tables exist.
- No table references a table created later.
- No circular schema FK exists:
  - purchases do not reference wallet;
  - events do not reference wallet;
  - wallet references purchases, events and itself only through `correction_of`.

### Preflight failure rule

If any preflight duplicate or conflicting constraint exists, abort the transaction and report;
do not mutate data. Existing XP rows keep `assessment_submission_id = NULL`.

---

## 2. Purchase immutability

### Policy

A `shop_purchases` row is immutable after insertion.

Immutable fields:

- `id`
- `student_id`
- `item_id`
- `price_wallet_xp`
- `idempotency_key`
- `created_at`

No later update may change them.

### Enforcement

```sql
revoke update, delete on public.shop_purchases
  from public, anon, authenticated, service_role;

create or replace function public.reject_purchase_mutation()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'shop_purchases is immutable';
end;
$$;

create trigger shop_purchases_immutable
before update or delete on public.shop_purchases
for each row execute function public.reject_purchase_mutation();
```

The deferred one-debit trigger runs after insert and requires exactly one matching debit at
commit.

### What it prevents

- changing buyer, item, price or idempotency key after a debit;
- invalidating the purchase/debit/inventory relationship;
- deleting a purchase to hide a debit.

### Tests

Positive:

- insert purchase and one matching debit; commit succeeds; all fields match.

Negative:

- update `student_id`, `item_id`, `price_wallet_xp` or `idempotency_key` → trigger failure;
- delete purchase → trigger failure;
- update purchase to a different item after debit → prevented.

---

## 3. Assessment-event immutability and eligibility

### Policy

`assessment_award_events` rows are append-only and immutable after insertion.

- No UPDATE.
- No DELETE.
- An `eligible` event cannot become `excluded_review`.
- An `excluded_review` event cannot become `eligible`.
- A credited event cannot lose or change its linkage.

### Enforcement

```sql
revoke update, delete on public.assessment_award_events
  from public, anon, authenticated, service_role;

create trigger assessment_award_events_immutable
before update or delete on public.assessment_award_events
for each row execute function public.reject_assessment_event_mutation();
```

`reject_assessment_event_mutation()` raises unconditionally.

The deferred event check runs after insert:

- `eligible` → exactly one credit, amount equals linked XP amount;
- `excluded_review` → zero credits.

The wallet credit is itself append-only and directly references the event. Therefore the event,
credit and XP relationship cannot later change.

### Allowed changes

None after insert. A future correction must be a new wallet adjustment; it cannot mutate the
event or eligibility status. An event correction process is **not implemented**.

### What it prevents

- flipping eligibility after funding;
- deleting an event while a credit exists;
- changing submission/XP/assessment links;
- creating a second credit by reclassifying an event.

### Tests

Positive:

- insert `eligible` event with exact links; one credit; commit succeeds.

Negative:

- update event assessment/submission/student/status → immutable trigger;
- delete event → immutable trigger;
- flip `excluded_review` to `eligible` → immutable trigger;
- flip `eligible` to `excluded_review` after credit → immutable trigger.

---

## 4. Admin adjustment integrity

### Reserved source

`source_type='admin_adjustment'`. No adjustment RPC is implemented in the MVP.

### Proposed row shape

```text
source_type       = 'admin_adjustment'
source_id         = id                 -- the adjustment row itself
id                = generated UUID
correction_of     = prior wallet_transaction_id
adjustment_reason = must be non-empty
entry_type        = 'credit' or 'debit'
purchase_id       = null
assessment_event_id = null
```

### Same-student correction

`wallet_transactions` gets a unique target:

```sql
alter table public.wallet_transactions
  add constraint wallet_transactions_id_student_key
  unique (id, student_id);
```

Composite self-FK:

```sql
alter table public.wallet_transactions
  add constraint wallet_transactions_correction_owner_fkey
  foreign key (correction_of, student_id)
  references public.wallet_transactions(id, student_id)
  on delete restrict;
```

This prevents a correction from referencing another student’s transaction.

### Non-empty reason

```sql
check (
  source_type <> 'admin_adjustment'
  or (adjustment_reason is not null
      and char_length(trim(adjustment_reason)) > 0)
)
```

### No self-correction cycle

```sql
check (correction_of is null or correction_of <> id)
```

Only new rows may reference prior rows. Because wallet transactions are append-only, a forward
reference cycle cannot be introduced later.

### Negative balance prevention

Add a deferred constraint trigger on `wallet_transactions`:

```sql
create constraint trigger wallet_transactions_nonnegative
after insert on public.wallet_transactions
deferrable initially deferred
for each row execute function public.assert_wallet_nonnegative();
```

`assert_wallet_nonnegative()` checks `student_wallets.wallet_xp >= 0` for `NEW.student_id` at
commit. The adjustment RPC must:

1. lock the wallet `FOR UPDATE`;
2. verify balance >= debit amount;
3. insert the adjustment debit;
4. decrement wallet;
5. commit.

The CHECK `wallet_xp >= 0` remains the last guard. An adjustment cannot commit a negative
balance even if the RPC logic is wrong.

### Duplicate adjustment prevention

- `source_id = id` for admin adjustments;
- `id` is primary key;
- `unique (student_id, source_type, source_id)` also applies;
- the same adjustment UUID cannot be recorded twice.

### Tests

Positive:

- adjustment credit/debit same student; prior row unchanged; wallet non-negative; reason
  present; `source_id=id`.

Negative:

- correction_of another student → composite FK failure;
- empty/whitespace reason → CHECK failure;
- debit larger than balance → deferred non-negative trigger / RPC failure;
- duplicate adjustment ID/source → PK/unique failure;
- `source_id <> id` → check failure;
- self-correction → check failure.

---

## 5. Learning XP reconciliation

### Corrected rule

A shop purchase's `source_id` identifies a **purchase**, not an XP transaction. Do not join
`wallet_transactions.source_id` to `xp_transactions`.

### Reconciliation statements

```sql
-- A. Existing Learning XP ledger equals profiles.xp
select p.id, p.xp,
       coalesce(sum(case when x.entry_type='credit' then x.amount else -x.amount end),0) ledger
from profiles p
left join xp_transactions x on x.student_id=p.id
group by p.id, p.xp
having p.xp <> ledger;
-- zero rows

-- B. XP source types are only the approved learning/competition sources
select id, source_type
from xp_transactions
where source_type not in
  ('assessment','competition_award','competition_award_reversal');
-- zero rows

-- C. No shop purchase created an XP transaction
select count(*) from xp_transactions x
where exists (
  select 1 from shop_purchases p
  where p.id = x.source_id
);
-- zero rows

-- D. Shop ledger and XP ledger are independent
select count(*) from wallet_transactions w
join xp_transactions x
  on x.id = w.source_id
where w.source_type='shop_purchase';
-- zero rows; purchase source IDs are not XP IDs

-- E. XP totals unchanged by a purchase snapshot test
-- before purchase:
select count(*), coalesce(sum(case when entry_type='credit' then amount else -amount end),0),
       (select xp from profiles where id = :student)
from xp_transactions where student_id = :student;
-- after purchase: rerun and compare; all three values must be identical.
```

### Positive/negative test

Positive:

- record XP ledger count/sum/profile before purchase;
- perform purchase;
- rerun all three; identical; purchase not in XP ledger.

Negative:

- manually insert an XP row with a purchase ID source → query C fails;
- change profile XP without ledger → query A fails.

---

## 6. Final consistency review

### Trigger event coverage

| Object | INSERT | UPDATE | DELETE |
|---|---|---|---|
| `shop_purchases` | deferred one-debit check | blocked | blocked |
| `assessment_award_events` | validation + deferred credit check | blocked | blocked |
| `wallet_transactions` | credit/debit validation; non-negative deferred | blocked | blocked |
| `student_inventory` | FK/PK ownership | blocked | blocked |
| `student_wallets` | non-negative check | function-only | restricted |

`student_inventory` immutability trigger:

```sql
create trigger student_inventory_immutable
before update or delete on public.student_inventory
for each row execute function public.reject_inventory_mutation();
```

### Deferred constraints and order

- Purchase row → deferred one-debit trigger → debit row → wallet update → commit check.
- Event row → validation → funding credit → deferred one-credit check → commit.
- Excluded event → no credit → deferred zero-credit check → commit.
- Wallet adjustment → deferred non-negative check → commit.
- All deferred triggers are created after their referenced tables and functions.
- No trigger fires before the object it validates exists.
- No append-only trigger allows an UPDATE/DELETE that a deferred check would otherwise permit.

### Reconciliation coverage

The queries above detect:

- cross-student purchase/debit;
- missing or duplicate debit;
- wrong debit amount;
- cross-student/item inventory;
- duplicate inventory;
- mismatched event/submission/XP/assessment;
- wrong credit amount;
- excluded-event credit;
- duplicate credit;
- negative wallet;
- Learning XP ledger/balance drift;
- shop-induced XP rows.

Queries must be run independently; zero rows means pass.

### Migration atomicity

- One transaction.
- `xp_transactions.assessment_submission_id` added before any FK/unique that references it.
- Unique targets added before event/wallet composite FKs.
- Tables created in dependency order.
- Triggers/functions created after referenced tables.
- Core rename/revoke/wrapper cutover in the same transaction.
- Commit; then reload PostgREST cache.
- Failure rolls back all DDL; existing submissions remain on the old public function until
  commit.

No committed state exposes `submit_challenge_core`.

---

## 7. Consolidated tables (amended)

```text
shop_purchases
  id uuid primary key
  student_id uuid not null references profiles(id) on delete restrict
  item_id uuid not null references shop_items(id) on delete restrict
  price_wallet_xp integer not null check (>0)
  idempotency_key text not null check (8..128, pattern)
  created_at timestamptz not null default now()
  unique (student_id, idempotency_key)
  unique (id, student_id)
  unique (id, student_id, item_id)

wallet_transactions
  id uuid primary key
  student_id uuid not null references profiles(id) on delete restrict
  amount integer not null check (>0)
  entry_type check (credit|debit)
  source_type check (assessment_award_event|shop_purchase|admin_adjustment)
  source_id uuid not null
  purchase_id uuid null
  assessment_event_id uuid null
  correction_of uuid null
  adjustment_reason text null
  created_at timestamptz not null default now()

  FK (purchase_id, student_id) -> shop_purchases(id, student_id)
  FK assessment_event_id -> assessment_award_events(id)
  FK (correction_of, student_id) -> wallet_transactions(id, student_id)
  unique (student_id, source_type, source_id)
  unique (id, student_id)                 -- correction_of composite FK target
  unique (purchase_id) where not null
  unique (assessment_event_id) where not null

  check (
    (source_type='assessment_award_event'
      and entry_type='credit'
      and assessment_event_id is not null
      and source_id=assessment_event_id
      and purchase_id is null
      and correction_of is null)
    or
    (source_type='shop_purchase'
      and entry_type='debit'
      and purchase_id is not null
      and source_id=purchase_id
      and assessment_event_id is null
      and correction_of is null)
    or
    (source_type='admin_adjustment'
      and correction_of is not null
      and adjustment_reason is not null
      and char_length(trim(adjustment_reason)) > 0
      and source_id=id
      and purchase_id is null
      and assessment_event_id is null)
  )
  check (correction_of is null or correction_of <> id)

student_inventory
  student_id, item_id, purchase_id unique, acquired_at
  PK (student_id,item_id)
  FK (purchase_id,student_id,item_id) -> shop_purchases(id,student_id,item_id)

assessment_award_events
  id, student_id, assessment_id, submission_id unique,
  xp_transaction_id unique, completed_at, awarded_at,
  eligibility_status, created_at
  FK (submission_id,assessment_id,student_id) -> submissions(...)
  FK (xp_transaction_id,assessment_id,student_id) -> xp(...)
  FK (xp_transaction_id,submission_id,student_id) -> xp(...)
```

`economy_config`, `student_wallets`, `shop_items`, `classroom_shop_settings`, and the two
views remain as Revision 11.

---

## 8. Change summary from Revision 11

1. **Migration order corrected:** column is added before its FK/unique constraints; exact
   dependency order supplied.
2. **Purchase immutability:** all fields immutable; UPDATE/DELETE blocked by trigger and
   grants; tests added.
3. **Event immutability:** all fields immutable; eligibility cannot flip; UPDATE/DELETE
   blocked; tests added.
4. **Admin adjustments:** same-student composite FK, non-empty reason, `source_id=id`,
   duplicate prevention, self-correction check, deferred non-negative balance guard.
5. **Learning XP query corrected:** removed invalid purchase→XP join; replaced with XP
   ledger/balance checks and a before/after purchase snapshot test.
6. **Consistency:** all INSERT/UPDATE/DELETE trigger paths reviewed; deferred checks placed
   after their dependencies; reconciliation coverage expanded.

---

## 9. Tests summary

Positive:

- migration order executes with column before constraints;
- purchase/debit/inventory same student/item/amount;
- eligible event one exact credit;
- excluded event zero credits;
- same-key concurrent request returns one purchase;
- admin correction same student with reason and non-negative balance;
- purchase leaves Learning XP count/sum/profile unchanged.

Negative:

- cross-student purchase debit;
- duplicate/missing purchase debit;
- update/delete purchase;
- event eligibility flip/update/delete;
- wrong event submission/XP/assessment/student;
- wrong credit amount;
- duplicate credit;
- cross-student correction, empty reason, duplicate adjustment, negative balance;
- shop source in XP ledger;
- wallet history update/delete;
- inventory cross-student/item or duplicate.

---

## 10. Confirmation

This revision is documentation only.

- No application code changed.
- No migration created or applied.
- No database object changed.
- No XP record, wallet balance or profile changed.
- No chapter, RLS or environment change.
- No paid API calls.
- No commits, pushes, resets or stashes.

**D1 remains PENDING / REVISE / NOT APPROVED. No approval is requested in this revision.**
