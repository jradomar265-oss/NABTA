# NABTA — Phase 8 Economy Contract V1

## Revision 13 — Complete Integrity & Migration Specification

**Status:** **FINAL PROPOSED — NOT APPROVED.**
**D1:** **PENDING / REVISE / NOT APPROVED.**
**Supersedes:** Revision 12 only after explicit D1 approval.
**Implementation:** NOT STARTED.
**Documentation only.**

Revision 13 closes the remaining gaps: inventory existence, Learning XP role isolation,
admin-adjustment authorization, complete SQL definitions and final regression review.

---

## 1. Exact changes from Revision 12

1. Added a **deferred `shop_purchases` inventory trigger**: exactly one matching inventory row
   at commit, with student/item checks.
2. Removed cross-domain UUID comparisons from XP reconciliation. Added **role-level
   permissions** and **row-by-row snapshot comparison** for Learning XP isolation.
3. Defined `admin_adjustment` security boundary: no application role can insert; no RPC in
   MVP; future operation requires separate approval, dedicated authorization, wallet lock and
   idempotency.
4. Replaced `CREATE TABLE ...` placeholders with complete proposed SQL for tables, constraints,
   indexes, trigger functions and triggers.
5. Added final regression checks for existing XP, chapters, RLS, submission and application
   workflows.

---

## 2. Migration dependency order

All in one transaction. Preflight duplicates before `begin`.

```text
0. Preflight duplicate checks; abort if any.
1. ALTER xp_transactions ADD assessment_submission_id.
2. ADD FK assessment_submission_id -> submissions.
3. ADD unique submissions(id,assessment_id,student_id).
4. ADD unique xp(id,source_id,student_id).
5. ADD unique xp(id,assessment_submission_id,student_id).
6. CREATE economy_config.
7. CREATE student_wallets.
8. CREATE shop_items.
9. CREATE classroom_shop_settings.
10. CREATE shop_purchases and its unique targets.
11. CREATE assessment_award_events and composite FKs.
12. CREATE wallet_transactions and owner FKs.
13. CREATE student_inventory and composite FK.
14. CREATE trigger functions.
15. CREATE triggers (including deferred).
16. CREATE views.
17. CREATE economy role, grants, RLS policies.
18. CREATE purchase/settings RPCs.
19. Rename/revoke core; create wrapper.
20. Commit; reload PostgREST.
```

No table references a table created later. Deferred triggers are created after their tables.

---

## 3. Complete proposed SQL

### 3.1 Existing-column prerequisite

```sql
alter table public.xp_transactions
  add column assessment_submission_id uuid null;

alter table public.xp_transactions
  add constraint xp_transactions_assessment_submission_fkey
  foreign key (assessment_submission_id)
  references public.submissions(id)
  on delete restrict;

alter table public.submissions
  add constraint submissions_id_assessment_student_key
  unique (id, assessment_id, student_id);

alter table public.xp_transactions
  add constraint xp_transactions_id_source_student_key
  unique (id, source_id, student_id);

alter table public.xp_transactions
  add constraint xp_transactions_id_submission_student_key
  unique (id, assessment_submission_id, student_id);
```

### 3.2 Economy config

```sql
create table public.economy_config (
  id boolean primary key default true check (id),
  wallet_funding_started_at timestamptz not null,
  created_at timestamptz not null default now()
);
```

### 3.3 Wallets

```sql
create table public.student_wallets (
  student_id uuid primary key references public.profiles(id) on delete restrict,
  wallet_xp integer not null default 0 check (wallet_xp >= 0),
  updated_at timestamptz not null default now()
);
```

### 3.4 Shop items

```sql
create table public.shop_items (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (char_length(trim(code)) between 2 and 64),
  title text not null check (char_length(trim(title)) between 1 and 120),
  description text not null default '' check (char_length(description) <= 600),
  kind text not null check (kind in ('avatar_accessory','profile_theme','badge','title')),
  price_wallet_xp integer not null check (price_wallet_xp > 0),
  active boolean not null default false,
  asset_key text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index shop_items_active_idx on public.shop_items (active) where active;
create index shop_items_kind_idx on public.shop_items (kind);
```

No items or prices are approved.

### 3.5 Classroom settings

```sql
create table public.classroom_shop_settings (
  classroom_id uuid primary key references public.classrooms(id) on delete cascade,
  shop_enabled boolean not null default false,
  updated_by uuid not null references public.profiles(id) on delete restrict,
  updated_at timestamptz not null default now()
);
```

### 3.6 Purchases

```sql
create table public.shop_purchases (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete restrict,
  item_id uuid not null references public.shop_items(id) on delete restrict,
  price_wallet_xp integer not null check (price_wallet_xp > 0),
  idempotency_key text not null
    check (char_length(idempotency_key) between 8 and 128)
    check (idempotency_key ~ '^[A-Za-z0-9._:-]+$'),
  created_at timestamptz not null default now(),
  unique (student_id, idempotency_key),
  unique (id, student_id),
  unique (id, student_id, item_id)
);

create index shop_purchases_student_created_idx
  on public.shop_purchases (student_id, created_at desc);
create index shop_purchases_item_idx on public.shop_purchases (item_id);
```

### 3.7 Assessment events

```sql
create table public.assessment_award_events (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete restrict,
  assessment_id uuid not null references public.assessments(id) on delete restrict,
  submission_id uuid not null unique references public.submissions(id) on delete restrict,
  xp_transaction_id uuid not null unique references public.xp_transactions(id) on delete restrict,
  completed_at timestamptz not null,
  awarded_at timestamptz not null,
  eligibility_status text not null default 'eligible'
    check (eligibility_status in ('eligible','excluded_review')),
  created_at timestamptz not null default now(),

  foreign key (submission_id, assessment_id, student_id)
    references public.submissions(id, assessment_id, student_id)
    on delete restrict,

  foreign key (xp_transaction_id, assessment_id, student_id)
    references public.xp_transactions(id, source_id, student_id)
    on delete restrict,

  foreign key (xp_transaction_id, submission_id, student_id)
    references public.xp_transactions(id, assessment_submission_id, student_id)
    on delete restrict
);

create index assessment_events_student_created_idx
  on public.assessment_award_events (student_id, created_at desc);
create index assessment_events_assessment_idx
  on public.assessment_award_events (assessment_id);
```

### 3.8 Wallet ledger

```sql
create table public.wallet_transactions (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete restrict,
  amount integer not null check (amount > 0),
  entry_type text not null check (entry_type in ('credit','debit')),
  source_type text not null
    check (source_type in ('assessment_award_event','shop_purchase','admin_adjustment')),
  source_id uuid not null,
  purchase_id uuid null,
  assessment_event_id uuid null,
  correction_of uuid null,
  adjustment_reason text null,
  created_at timestamptz not null default now(),

  unique (student_id, source_type, source_id),
  unique (id, student_id),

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
  ),
  check (correction_of is null or correction_of <> id),

  foreign key (purchase_id, student_id)
    references public.shop_purchases(id, student_id) on delete restrict,

  foreign key (assessment_event_id)
    references public.assessment_award_events(id) on delete restrict,

  foreign key (correction_of, student_id)
    references public.wallet_transactions(id, student_id) on delete restrict
);

create unique index wallet_transactions_one_purchase_debit
  on public.wallet_transactions (purchase_id)
  where purchase_id is not null;

create unique index wallet_transactions_one_event_credit
  on public.wallet_transactions (assessment_event_id)
  where assessment_event_id is not null;

create unique index wallet_transactions_one_adjustment_per_original
  on public.wallet_transactions (correction_of)
  where source_type = 'admin_adjustment' and correction_of is not null;

create index wallet_transactions_student_created_idx
  on public.wallet_transactions (student_id, created_at desc);
```

### 3.9 Inventory

```sql
create table public.student_inventory (
  student_id uuid not null references public.profiles(id) on delete restrict,
  item_id uuid not null references public.shop_items(id) on delete restrict,
  purchase_id uuid not null unique references public.shop_purchases(id) on delete restrict,
  acquired_at timestamptz not null default now(),
  primary key (student_id, item_id),

  foreign key (purchase_id, student_id, item_id)
    references public.shop_purchases(id, student_id, item_id)
    on delete restrict
);

create index student_inventory_item_idx on public.student_inventory (item_id);
```

---

## 4. Complete trigger functions

```sql
create or replace function public.reject_purchase_mutation()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'shop_purchases is immutable';
end; $$;

create or replace function public.reject_event_mutation()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'assessment_award_events is immutable';
end; $$;

create or replace function public.reject_inventory_mutation()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'student_inventory is immutable';
end; $$;

create or replace function public.reject_wallet_mutation()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'wallet_transactions is append-only';
end; $$;

create or replace function public.reject_economy_config_mutation()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'economy_config is immutable';
end; $$;

create or replace function public.assert_purchase_has_one_debit()
returns trigger language plpgsql set search_path = '' as $$
declare v_count integer; v_sum integer;
begin
  select count(*), coalesce(sum(amount),0)
    into v_count, v_sum
  from public.wallet_transactions
  where purchase_id = new.id
    and student_id = new.student_id
    and source_type = 'shop_purchase'
    and entry_type = 'debit';

  if v_count <> 1 or v_sum <> new.price_wallet_xp then
    raise exception 'purchase % must have exactly one matching debit', new.id;
  end if;
  return new;
end; $$;

create or replace function public.assert_purchase_has_one_inventory()
returns trigger language plpgsql set search_path = '' as $$
declare v_count integer; v_bad integer;
begin
  select count(*) into v_count
  from public.student_inventory
  where purchase_id = new.id;

  select count(*) into v_bad
  from public.student_inventory
  where purchase_id = new.id
    and (student_id <> new.student_id or item_id <> new.item_id);

  if v_count <> 1 or v_bad <> 0 then
    raise exception 'purchase % must have exactly one matching inventory row', new.id;
  end if;
  return new;
end; $$;

create or replace function public.assert_event_has_one_credit()
returns trigger language plpgsql set search_path = '' as $$
declare v_count integer; v_sum integer; v_xp integer;
begin
  select count(*), coalesce(sum(amount),0)
    into v_count, v_sum
  from public.wallet_transactions
  where assessment_event_id = new.id
    and source_type = 'assessment_award_event'
    and entry_type = 'credit';

  select amount into v_xp
  from public.xp_transactions
  where id = new.xp_transaction_id;

  if new.eligibility_status = 'eligible' then
    if v_count <> 1 or v_sum <> v_xp then
      raise exception 'eligible event % must have exactly one credit equal to XP', new.id;
    end if;
  elsif v_count <> 0 then
    raise exception 'excluded event % must have no credit', new.id;
  end if;
  return new;
end; $$;

create or replace function public.assert_wallet_nonnegative()
returns trigger language plpgsql set search_path = '' as $$
declare v_balance integer;
begin
  select wallet_xp into v_balance
  from public.student_wallets
  where student_id = new.student_id;

  if v_balance is null or v_balance < 0 then
    raise exception 'wallet balance cannot be negative';
  end if;
  return new;
end; $$;

create or replace function public.validate_event()
returns trigger language plpgsql set search_path = '' as $$
declare v_sub record; v_xp record;
begin
  select s.id, s.assessment_id, s.student_id, s.submitted_at into v_sub
  from public.submissions s where s.id = new.submission_id;

  select x.id, x.student_id, x.amount, x.source_type, x.source_id,
         x.assessment_submission_id, x.entry_type, x.reversal_of,
         x.competition_award_id, x.created_at
    into v_xp
  from public.xp_transactions x where x.id = new.xp_transaction_id;

  if v_sub.id is null or v_xp.id is null
     or v_sub.student_id <> new.student_id
     or v_sub.assessment_id <> new.assessment_id
     or v_xp.student_id <> new.student_id
     or v_xp.source_type <> 'assessment'
     or v_xp.source_id <> new.assessment_id
     or v_xp.assessment_submission_id <> new.submission_id
     or v_xp.entry_type <> 'credit'
     or v_xp.reversal_of is not null
     or v_xp.competition_award_id is not null
     or new.completed_at <> v_sub.submitted_at
     or new.awarded_at <> v_xp.created_at then
    raise exception 'assessment event linkage is inconsistent';
  end if;

  if new.completed_at < (select wallet_funding_started_at from public.economy_config)
     or new.awarded_at < (select wallet_funding_started_at from public.economy_config) then
    raise exception 'assessment event is before activation';
  end if;
  return new;
end; $$;

create or replace function public.validate_event_credit()
returns trigger language plpgsql set search_path = '' as $$
declare e record; x record;
begin
  if new.source_type = 'assessment_award_event' then
    select * into e from public.assessment_award_events
    where id = new.assessment_event_id;
    select * into x from public.xp_transactions
    where id = e.xp_transaction_id;

    if e.id is null or e.student_id <> new.student_id
       or e.eligibility_status <> 'eligible'
       or x.id is null or x.amount <> new.amount
       or x.source_id <> e.assessment_id
       or x.assessment_submission_id <> e.submission_id
       or x.entry_type <> 'credit'
       or x.reversal_of is not null
       or x.competition_award_id is not null then
      raise exception 'event credit linkage/amount is invalid';
    end if;
  elsif new.source_type = 'shop_purchase' then
    if new.purchase_id is null
       or new.source_id <> new.purchase_id
       or not exists (
         select 1 from public.shop_purchases p
         where p.id=new.purchase_id and p.student_id=new.student_id
       ) then
      raise exception 'purchase debit linkage is invalid';
    end if;
  elsif new.source_type = 'admin_adjustment' then
    if current_user <> 'nabta_admin_economy' then
      raise exception 'admin adjustments require the approved administrator role';
    end if;
  end if;
  return new;
end; $$;

create or replace function public.fund_event()
returns trigger language plpgsql set search_path = '' as $$
declare v_amount integer;
begin
  if new.eligibility_status = 'eligible' then
    select amount into v_amount from public.xp_transactions where id=new.xp_transaction_id;
    insert into public.wallet_transactions (
      student_id, amount, entry_type, source_type, source_id,
      assessment_event_id
    ) values (
      new.student_id, v_amount, 'credit', 'assessment_award_event',
      new.id, new.id
    );
  end if;
  return new;
end; $$;

create or replace function public.provision_wallet()
returns trigger language plpgsql set search_path = '' as $$
begin
  insert into public.student_wallets(student_id)
  values (new.id) on conflict (student_id) do nothing;
  return new;
end; $$;
```

### Trigger creation

```sql
create trigger shop_purchases_immutable
before update or delete on public.shop_purchases
for each row execute function public.reject_purchase_mutation();

create trigger assessment_events_immutable
before update or delete on public.assessment_award_events
for each row execute function public.reject_event_mutation();

create trigger student_inventory_immutable
before update or delete on public.student_inventory
for each row execute function public.reject_inventory_mutation();

create trigger wallet_transactions_append_only
before update or delete on public.wallet_transactions
for each row execute function public.reject_wallet_mutation();

create trigger economy_config_immutable
before update or delete on public.economy_config
for each row execute function public.reject_economy_config_mutation();

create constraint trigger shop_purchases_one_debit
after insert on public.shop_purchases
deferrable initially deferred
for each row execute function public.assert_purchase_has_one_debit();

create constraint trigger shop_purchases_one_inventory
after insert on public.shop_purchases
deferrable initially deferred
for each row execute function public.assert_purchase_has_one_inventory();

create constraint trigger assessment_events_one_credit
after insert on public.assessment_award_events
deferrable initially deferred
for each row execute function public.assert_event_has_one_credit();

create constraint trigger wallet_transactions_nonnegative
after insert on public.wallet_transactions
deferrable initially deferred
for each row execute function public.assert_wallet_nonnegative();

create trigger assessment_events_validate
before insert on public.assessment_award_events
for each row execute function public.validate_event();

create trigger assessment_events_fund
after insert on public.assessment_award_events
for each row execute function public.fund_event();

create trigger wallet_transactions_validate
before insert or update on public.wallet_transactions
for each row execute function public.validate_event_credit();

create trigger profiles_wallet_provision
after insert on public.profiles
for each row execute function public.provision_wallet();
```

**Deferred compatibility:** purchase inserts purchase → debit → inventory; both deferred checks run at
commit and see all rows. Event inserts event → funding credit; deferred credit check runs at
commit. Wallet nonnegative runs after the wallet update in the same transaction.

---

## 5. Learning XP isolation

### Permissions

The purchase workflow runs as a dedicated `nabta_economy_writer` role, not as the migration
owner.

```sql
create role nabta_economy_writer nologin;
create role nabta_admin_economy nologin;  -- no grants until a separate adjustment approval
grant usage on schema public to nabta_economy_writer;

-- Economy writes only:
grant select, insert, update on
  public.shop_purchases, public.student_wallets,
  public.wallet_transactions, public.student_inventory,
  public.classroom_shop_settings
to nabta_economy_writer;

grant select on
  public.profiles, public.shop_items, public.classroom_memberships
to nabta_economy_writer;

-- Explicit denial of XP / profile XP mutation:
revoke all on public.xp_transactions from nabta_economy_writer;
revoke update on public.profiles from nabta_economy_writer;
```

The `purchase_shop_item` function is `SECURITY DEFINER` owned by
`nabta_economy_writer`; it has no DML privilege on `xp_transactions` and no UPDATE privilege on
`profiles`. It cannot change Learning XP even if its code is wrong.

The existing `submit_challenge` owner remains the submission/XP owner and is separate from the
economy writer.

### Profile XP

`profiles.xp` is not in the economy role’s column update grants. The only authenticated
profile update grants remain `display_name`, `avatar_key`, `onboarding_completed`.

### Snapshot test

```sql
create temp table xp_before as select * from public.xp_transactions;
create temp table profile_before as select id, xp from public.profiles;

-- perform purchase

select count(*) as changed_xp_rows
from (
  (select * from public.xp_transactions
   except
   select * from xp_before)
  union all
  (select * from xp_before
   except
   select * from public.xp_transactions)
) d;
-- expected 0

select count(*) as changed_profiles
from (
  (select id, xp from public.profiles
   except
   select id, xp from profile_before)
  union all
  (select id, xp from profile_before
   except
   select id, xp from public.profiles)
) d;
-- expected 0
```

`COUNT(*)` returns exactly one result row; the expected value is **0**, not “zero rows.”

---

## 6. Admin adjustments

No `admin_adjustment` RPC is implemented.

Security boundary:

- `admin_adjustment` is a reserved source type only.
- Ordinary application roles (`anon`, `authenticated`, `service_role`) have no insert/update/
  delete grant on `wallet_transactions`.
- `nabta_economy_writer` is not an adjustment authorizer.
- A future adjustment requires a separate owner approval, a dedicated admin role
  (`nabta_admin_economy`), and a separately reviewed RPC.
- The `wallet_transactions` validation trigger rejects `admin_adjustment` unless
  `current_user = 'nabta_admin_economy'`, so the purchase role cannot create an adjustment
  even though it can insert ordinary purchase debits.
- No direct table-write path for ordinary roles exists.

Future adjustment requirements:

1. authenticated admin identity and explicit approval;
2. profile row `FOR KEY SHARE`;
3. wallet row `FOR UPDATE`;
4. verify balance for debits;
5. insert one adjustment row;
6. update wallet;
7. commit;
8. audit reason.

Idempotency:

- `source_id = id`;
- `id` primary key;
- unique `(student_id, source_type, source_id)`;
- unique `(correction_of)` for admin adjustments means **one correction per original
  transaction** in MVP;
- further corrections require a separate policy.

`correction_of` composite FK enforces the same student.

---

## 7. Complete recovery order / no placeholders

The SQL above is the complete proposed schema for all eight tables plus the added XP column,
constraints, indexes, triggers and functions. The only deliberately omitted material is the
full `purchase_shop_item` and `set_classroom_shop_enabled` RPC bodies, which are specified in
pseudocode below; they are not placeholder table definitions.

### `set_classroom_shop_enabled`

```text
require auth.uid() and teacher role
lock teacher profile FOR KEY SHARE
lock target classroom_shop_settings FOR UPDATE
require classroom teacher_id = auth.uid()
insert/update settings
  updated_by=auth.uid(), updated_at=now()
return
```

### `purchase_shop_item`

```text
require auth.uid() and student role
validate idempotency key
advisory lock hash(student_id || ':' || key)

existing := select * from shop_purchases
where student_id=auth.uid() and idempotency_key=key
if existing and item matches: return existing debit/inventory
if existing and item differs: raise conflict

lock profile FOR KEY SHARE
lock all membership settings FOR SHARE ordered by classroom_id
recheck existing key
require EXISTS enabled classroom
require active item and current price
require not owned and wallet >= price
lock wallet FOR UPDATE

insert purchase on conflict do nothing returning id
if no row: select existing and return
insert wallet debit with purchase_id + student_id
update wallet balance
insert inventory
commit
```

---

## 8. Reconciliation

### Wallet / purchase / inventory

```sql
-- Balance equals ledger; COUNT returns a row, expected 0
select count(*) as mismatches from (
  select w.student_id
  from student_wallets w
  left join wallet_transactions t on t.student_id=w.student_id
  group by w.student_id, w.wallet_xp
  having w.wallet_xp <> coalesce(sum(case when t.entry_type='credit' then t.amount else -t.amount end),0)
) q;

-- Every purchase exactly one matching debit
select count(*) as bad_purchases from (
  select p.id
  from shop_purchases p
  left join wallet_transactions t
    on t.purchase_id=p.id
   and t.source_type='shop_purchase'
   and t.entry_type='debit'
   and t.student_id=p.student_id
  group by p.id, p.price_wallet_xp
  having count(t.id) <> 1 or coalesce(sum(t.amount),0) <> p.price_wallet_xp
) q;

-- Every purchase exactly one matching inventory
select count(*) as bad_inventory from (
  select p.id
  from shop_purchases p
  left join student_inventory i
    on i.purchase_id=p.id
   and i.student_id=p.student_id
   and i.item_id=p.item_id
  group by p.id
  having count(i.purchase_id) <> 1
) q;

-- Events: exact submission/XP/assessment/student and credit amount
select count(*) as bad_events from (
  select e.id
  from assessment_award_events e
  join submissions s on s.id=e.submission_id
  join xp_transactions x on x.id=e.xp_transaction_id
  left join wallet_transactions t
    on t.assessment_event_id=e.id
   and t.source_type='assessment_award_event'
   and t.entry_type='credit'
  where s.assessment_id <> e.assessment_id
     or s.student_id <> e.student_id
     or x.source_type <> 'assessment'
     or x.source_id <> e.assessment_id
     or x.assessment_submission_id <> e.submission_id
     or x.student_id <> e.student_id
     or x.entry_type <> 'credit'
     or x.reversal_of is not null
     or x.competition_award_id is not null
     or e.completed_at <> s.submitted_at
     or e.awarded_at <> x.created_at
  group by e.id, x.amount
  having count(t.id) <> 1 or coalesce(sum(t.amount),0) <> x.amount
) q;

-- No negative wallets
select count(*) as negative_wallets from student_wallets where wallet_xp < 0;
```

### Learning XP

```sql
select count(*) as xp_balance_mismatches from (
  select p.id
  from profiles p
  left join xp_transactions x on x.student_id=p.id
  group by p.id, p.xp
  having p.xp <> coalesce(sum(case when x.entry_type='credit' then x.amount else -x.amount end),0)
) q;

-- Actual rows snapshot
select count(*) as changed_rows from (
  (select * from xp_transactions except select * from xp_before)
  union all
  (select * from xp_before except select * from xp_transactions)
) q;
```

No cross-domain UUID comparison is used.

---

## 9. Tests

Positive:

- purchase + one debit + one inventory, same student/item/amount;
- purchase commit succeeds only with inventory;
- eligible event + one exact credit;
- excluded event + zero credits;
- snapshot XP rows and profile XP unchanged after purchase;
- future adjustment, when authorized, same student/reason/non-negative/one per original.

Negative:

- purchase without inventory → deferred trigger fail;
- inventory wrong student/item → FK/trigger fail;
- purchase update/delete → immutable trigger fail;
- event update/delete/eligibility flip → immutable trigger fail;
- event wrong submission/assessment/XP/student → FK/trigger fail;
- credit amount mismatch/duplicate/excluded → trigger/unique fail;
- ordinary role inserts admin adjustment → privilege denied;
- correction cross-student/empty reason/negative balance/duplicate → denied;
- wallet update/delete → append-only fail;
- Learning XP change by purchase → snapshot difference;
- any direct xp write by economy role → privilege denied.

---

## 10. Final regression

Preserved:

- existing `xp_transactions` and `profiles.xp` values;
- existing assessment XP formula/behavior;
- Phase 7 competition settlement/reversal;
- chapter organization and chapter XP behavior;
- existing RLS and submission flow;
- teacher/student access;
- no changes to existing application workflows outside the proposed Phase 8 scope.

No source, migration, database object, balance, RLS or environment changed by this revision.

**D1 remains PENDING / REVISE / NOT APPROVED. No approval requested.**
