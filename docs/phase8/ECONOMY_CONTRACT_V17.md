# NABTA — Phase 8 Economy Contract V1

## Revision 17 — Targeted XP Privilege Correction

**Status:** **FINAL PROPOSED — NOT APPROVED.**
**D1:** **PENDING / REVISE / NOT APPROVED.**
**Supersedes:** Revision 16 only after D1 approval.
**Implementation:** NOT STARTED.
**Documentation only.**

**Targeted change:** preserve `SELECT` on `xp_transactions` for `nabta_economy_controls`;
correct the erroneous `REVOKE ALL`; add privilege assertions and dependent-function verification.
All other Revision 16 SQL is retained unchanged.
---

## 1. Changes from Revision 15

1. **Locking:** Replaced `set_classroom_shop_enabled` classroom `FOR UPDATE` with
   `FOR SHARE`. `FOR UPDATE` requires UPDATE privilege; `FOR SHARE` requires only SELECT and
   still blocks concurrent ownership-changing UPDATE/DELETE of the classroom.
2. **Wallet protection:** Added `BEFORE DELETE` and `BEFORE TRUNCATE` triggers and explicit
   revocations on `student_wallets`; legitimate wallet UPDATEs remain allowed inside the
   controlled RPCs.
3. **service_role:** Explicitly revoked all table, sequence and function privileges from
   `service_role` on the economy surface; service_role is not an economy execution path.
4. **Default privileges:** Moved the intended default-privilege lockdown before object
   creation and added explicit post-creation revokes for every existing object.
5. **Backfill verification:** Counts only student wallets, detects non-student wallets,
   missing student wallets, duplicates and orphans.
6. **Admin authorization:** `economy_admin_users` remains owned by the database owner;
   `nabta_economy_controls` receives SELECT only and cannot grant itself admin access.
7. **Response consistency:** `wallet_xp` is required on every idempotent purchase return path.

---

## 2. Migration order

```text
0. Preflight duplicate checks
1. Add xp_transactions.assessment_submission_id
2. Add its FK to submissions
3. Add submissions composite unique
4. Add xp composite unique target (source/student)
5. Add xp composite unique target (submission/student)
6. Create roles
7. Create economy_config (empty; D5 unresolved)
8. Create student_wallets
9. Backfill existing student wallets + verify count
10. Create shop_items
11. Create classroom_shop_settings
12. Create shop_purchases + unique targets
13. Create assessment_award_events + composite FKs
14. Create wallet_transactions + FKs
15. Create student_inventory + composite FK
16. Create economy_admin_users
17. Explicit post-creation privilege revokes/verification
18. Create trigger functions
19. Create triggers
20. Create views and set owner
21. Enable RLS + policies + grants
22. Create purchase/settings RPCs
23. Rename/revoke core; create wrapper
24. Commit; reload PostgREST
```

No table references a later table. Deferred triggers exist only after their tables.

---

## 3. Complete corrected SQL

### 3.1 XP prerequisite

```sql
alter table public.xp_transactions
  add column assessment_submission_id uuid null;
alter table public.xp_transactions
  add constraint xp_transactions_assessment_submission_fkey
  foreign key (assessment_submission_id) references public.submissions(id) on delete restrict;
alter table public.submissions
  add constraint submissions_id_assessment_student_key unique (id, assessment_id, student_id);
alter table public.xp_transactions
  add constraint xp_transactions_id_source_student_key unique (id, source_id, student_id);
alter table public.xp_transactions
  add constraint xp_transactions_id_submission_student_key unique (id, assessment_submission_id, student_id);
```

### 3.2 Roles

```sql
create role nabta_economy_controls
  nologin nosuperuser nocreatedb nocreaterole noinherit noreplication nobypassrls;
create role nabta_admin_economy
  nologin nosuperuser nocreatedb nocreaterole noinherit noreplication nobypassrls;

-- No client role membership.
-- nabta_economy_writer is removed/superseded by nabta_economy_controls.
```

### 3.3 Config and wallet backfill

```sql
create table public.economy_config (
  id boolean primary key default true check (id),
  wallet_funding_started_at timestamptz not null,
  created_at timestamptz not null default now()
);

create table public.student_wallets (
  student_id uuid primary key references public.profiles(id) on delete restrict,
  wallet_xp integer not null default 0 check (wallet_xp >= 0),
  updated_at timestamptz not null default now()
);
```

Backfill **after** table creation and **before** purchase/event activation:

```sql
insert into public.student_wallets(student_id)
select id from public.profiles where role='student'
on conflict (student_id) do nothing;

do $$
declare v_expected integer; v_actual integer;
begin
  select count(*) into v_expected from public.profiles where role='student';
  select count(*) into v_actual from public.student_wallets w
  join public.profiles p on p.id=w.student_id and p.role='student';
  if exists (
    select 1 from public.student_wallets w
    join public.profiles p on p.id=w.student_id
    where p.role <> 'student'
  ) then
    raise exception 'non-student wallet row exists';
  end if;
  if v_actual <> v_expected then
    raise exception 'wallet backfill mismatch: expected %, found %', v_expected, v_actual;
  end if;
end $$;
```

Existing rows are idempotent; no duplicate wallets.

### 3.4 Catalogue/settings/purchases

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
create index shop_items_active_idx on public.shop_items(active) where active;
create index shop_items_kind_idx on public.shop_items(kind);

create table public.classroom_shop_settings (
  classroom_id uuid primary key references public.classrooms(id) on delete cascade,
  shop_enabled boolean not null default false,
  updated_by uuid not null references public.profiles(id) on delete restrict,
  updated_at timestamptz not null default now()
);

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
create index shop_purchases_student_created_idx on public.shop_purchases(student_id, created_at desc);
create index shop_purchases_item_idx on public.shop_purchases(item_id);
```

### 3.5 Events and wallet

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
    references public.submissions(id, assessment_id, student_id) on delete restrict,
  foreign key (xp_transaction_id, assessment_id, student_id)
    references public.xp_transactions(id, source_id, student_id) on delete restrict,
  foreign key (xp_transaction_id, submission_id, student_id)
    references public.xp_transactions(id, assessment_submission_id, student_id) on delete restrict
);

create table public.wallet_transactions (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete restrict,
  amount integer not null check (amount > 0),
  entry_type text not null check (entry_type in ('credit','debit')),
  source_type text not null check (source_type in ('assessment_award_event','shop_purchase','admin_adjustment')),
  source_id uuid not null,
  purchase_id uuid null,
  assessment_event_id uuid null,
  correction_of uuid null,
  adjustment_reason text null,
  created_at timestamptz not null default now(),
  unique (student_id, source_type, source_id),
  unique (id, student_id),
  check (
    (source_type='assessment_award_event' and entry_type='credit'
      and assessment_event_id is not null and source_id=assessment_event_id
      and purchase_id is null and correction_of is null)
    or
    (source_type='shop_purchase' and entry_type='debit'
      and purchase_id is not null and source_id=purchase_id
      and assessment_event_id is null and correction_of is null)
    or
    (source_type='admin_adjustment' and correction_of is not null
      and adjustment_reason is not null and char_length(trim(adjustment_reason)) > 0
      and source_id=id and purchase_id is null and assessment_event_id is null)
  ),
  check (correction_of is null or correction_of <> id),
  foreign key (purchase_id, student_id)
    references public.shop_purchases(id, student_id) on delete restrict,
  foreign key (assessment_event_id)
    references public.assessment_award_events(id) on delete restrict,
  foreign key (correction_of, student_id)
    references public.wallet_transactions(id, student_id) on delete restrict
);
create unique index wallet_one_purchase_debit on public.wallet_transactions(purchase_id) where purchase_id is not null;
create unique index wallet_one_event_credit on public.wallet_transactions(assessment_event_id) where assessment_event_id is not null;
create unique index wallet_one_adjustment_per_original on public.wallet_transactions(correction_of) where source_type='admin_adjustment' and correction_of is not null;
create index wallet_student_created_idx on public.wallet_transactions(student_id, created_at desc);
```

### 3.6 Inventory

```sql
create table public.student_inventory (
  student_id uuid not null references public.profiles(id) on delete restrict,
  item_id uuid not null references public.shop_items(id) on delete restrict,
  purchase_id uuid not null unique references public.shop_purchases(id) on delete restrict,
  acquired_at timestamptz not null default now(),
  primary key (student_id, item_id),
  foreign key (purchase_id, student_id, item_id)
    references public.shop_purchases(id, student_id, item_id) on delete restrict
);
create index student_inventory_item_idx on public.student_inventory(item_id);
```

### 3.7 Admin authorization table

No admin RPC is created. The table is reserved for a separately approved future operation.

```sql
create table public.economy_admin_users (
  user_id uuid primary key references public.profiles(id) on delete restrict,
  granted_by uuid not null references public.profiles(id) on delete restrict,
  granted_at timestamptz not null default now()
);
alter table public.economy_admin_users enable row level security;
revoke all on public.economy_admin_users from public, anon, authenticated, service_role;
grant select on public.economy_admin_users to nabta_economy_controls;
create policy economy_admin_users_select_controls
  on public.economy_admin_users for select to nabta_economy_controls using (true);
```

The database owner seeds this table after a separate owner approval. No client can read or write
it.

---

### 3.8 Ownership and grants

```sql
alter table public.economy_config owner to nabta_economy_controls;
alter table public.student_wallets owner to nabta_economy_controls;
alter table public.shop_items owner to nabta_economy_controls;
alter table public.classroom_shop_settings owner to nabta_economy_controls;
alter table public.shop_purchases owner to nabta_economy_controls;
alter table public.assessment_award_events owner to nabta_economy_controls;
alter table public.wallet_transactions owner to nabta_economy_controls;
alter table public.student_inventory owner to nabta_economy_controls;
-- economy_admin_users stays owned by the database owner (postgres)

grant usage on schema public to nabta_economy_controls;
grant select on public.xp_transactions, public.submissions, public.profiles,
  public.assessments, public.classrooms, public.classroom_memberships
to nabta_economy_controls;

revoke insert, update, delete, truncate
on public.xp_transactions
from nabta_economy_controls;

-- Assertions: SELECT must remain; write privileges and memberships must not exist.
do $$
begin
  if not has_table_privilege('nabta_economy_controls','public.xp_transactions','SELECT') then
    raise exception 'economy role lost SELECT on xp_transactions';
  end if;
  if has_table_privilege('nabta_economy_controls','public.xp_transactions','INSERT')
     or has_table_privilege('nabta_economy_controls','public.xp_transactions','UPDATE')
     or has_table_privilege('nabta_economy_controls','public.xp_transactions','DELETE')
     or has_table_privilege('nabta_economy_controls','public.xp_transactions','TRUNCATE') then
    raise exception 'economy role has unintended XP write privileges';
  end if;
  if exists (
    select 1 from pg_auth_members
    where member = 'nabta_economy_controls'::regrole
  ) then
    raise exception 'economy role has unexpected memberships';
  end if;
end $$;
revoke insert, update, delete on public.profiles from nabta_economy_controls;
```

Ownership of economy tables gives the controlled role the RLS bypass needed by its
security-definer triggers and RPCs. It has **SELECT only** on XP/submissions, and no UPDATE on
profiles, so ownership cannot be used to alter Learning XP.

---

### 3.9 Dependent-function privilege verification

All four functions execute as `SECURITY DEFINER`; owner `nabta_economy_controls`; search path is empty and all objects are schema-qualified.

**Owner-approved reconciliation:** `reject_*` trigger helpers and `economy_actor_id()` remain
owned by `postgres`. They are not transferred to `nabta_economy_controls`; this supersedes any
conflicting ownership expectation. No ownership migration is required.

| Function | Needs | Has |
|---|---|---|
| `validate_event()` | SELECT on submissions, xp_transactions, economy_config | controls has SELECT on all three |
| `validate_event_credit()` | SELECT on assessment_award_events, xp_transactions, shop_purchases, economy_admin_users | controls owns the event/purchase tables, has XP SELECT and admin-table SELECT |
| `assert_event_has_one_credit()` | SELECT on wallet_transactions and xp_transactions | controls owns wallet, has XP SELECT |
| `fund_event()` | SELECT on xp_transactions; INSERT wallet_transactions; UPDATE student_wallets | controls has XP SELECT and owns wallet tables |

No function needs INSERT/UPDATE/DELETE on `xp_transactions`. The corrected grant therefore makes all four functions executable without granting Learning XP write access.

## 4. Trigger functions and ACL

```sql
create or replace function public.reject_purchase_mutation() returns trigger
language plpgsql set search_path='' as $$ begin
  raise exception 'shop_purchases is immutable';
end; $$;

create or replace function public.reject_event_mutation() returns trigger
language plpgsql set search_path='' as $$ begin
  raise exception 'assessment_award_events is immutable';
end; $$;

create or replace function public.reject_inventory_mutation() returns trigger
language plpgsql set search_path='' as $$ begin
  raise exception 'student_inventory is immutable';
end; $$;

create or replace function public.reject_wallet_mutation() returns trigger
language plpgsql set search_path='' as $$ begin
  raise exception 'wallet_transactions is append-only';
end; $$;

create or replace function public.reject_economy_config_mutation() returns trigger
language plpgsql set search_path='' as $$ begin
  raise exception 'economy_config is immutable';
end; $$;

create or replace function public.reject_truncate() returns trigger
language plpgsql set search_path='' as $$ begin
  raise exception 'truncate is not allowed on economy history';
end; $$;

create or replace function public.assert_purchase_has_one_debit() returns trigger
language plpgsql security definer set search_path='' as $$
declare v_count integer; v_sum integer;
begin
  select count(*), coalesce(sum(amount),0) into v_count,v_sum
  from public.wallet_transactions
  where purchase_id=new.id and student_id=new.student_id
    and source_type='shop_purchase' and entry_type='debit';
  if v_count<>1 or v_sum<>new.price_wallet_xp then
    raise exception 'purchase needs exactly one matching debit';
  end if;
  return new;
end; $$;

create or replace function public.assert_purchase_has_one_inventory() returns trigger
language plpgsql security definer set search_path='' as $$
declare v_count integer; v_bad integer;
begin
  select count(*) into v_count from public.student_inventory where purchase_id=new.id;
  select count(*) into v_bad from public.student_inventory
  where purchase_id=new.id and (student_id<>new.student_id or item_id<>new.item_id);
  if v_count<>1 or v_bad<>0 then
    raise exception 'purchase needs exactly one matching inventory row';
  end if;
  return new;
end; $$;

create or replace function public.assert_event_has_one_credit() returns trigger
language plpgsql security definer set search_path='' as $$
declare v_count integer; v_sum integer; v_xp integer;
begin
  select count(*),coalesce(sum(amount),0) into v_count,v_sum
  from public.wallet_transactions
  where assessment_event_id=new.id and source_type='assessment_award_event' and entry_type='credit';
  select amount into v_xp from public.xp_transactions where id=new.xp_transaction_id;
  if new.eligibility_status='eligible' then
    if v_count<>1 or v_sum<>v_xp then raise exception 'eligible event needs one exact credit'; end if;
  elsif v_count<>0 then
    raise exception 'excluded event must have no credit';
  end if;
  return new;
end; $$;

create or replace function public.assert_wallet_integrity() returns trigger
language plpgsql security definer set search_path='' as $$
declare v_balance integer; v_ledger integer;
begin
  select wallet_xp into v_balance from public.student_wallets where student_id=new.student_id;
  select coalesce(sum(case when entry_type='credit' then amount else -amount end),0)
    into v_ledger from public.wallet_transactions where student_id=new.student_id;
  if v_balance is null or v_balance<0 or v_balance<>v_ledger then
    raise exception 'wallet balance/ledger mismatch';
  end if;
  return new;
end; $$;

create or replace function public.validate_event() returns trigger
language plpgsql security definer set search_path='' as $$
declare s record; x record; v_activation timestamptz; v_count integer;
begin
  select count(*) into v_count from public.economy_config;
  select wallet_funding_started_at into v_activation from public.economy_config;
  if v_count<>1 or v_activation is null then
    raise exception 'exactly one approved activation row is required';
  end if;

  select id,assessment_id,student_id,submitted_at into s
  from public.submissions where id=new.submission_id;
  select id,student_id,amount,source_type,source_id,assessment_submission_id,
         entry_type,reversal_of,competition_award_id,created_at into x
  from public.xp_transactions where id=new.xp_transaction_id;

  if s.id is null or x.id is null
    or s.student_id<>new.student_id or s.assessment_id<>new.assessment_id
    or x.student_id<>new.student_id or x.source_type<>'assessment'
    or x.source_id<>new.assessment_id or x.assessment_submission_id<>new.submission_id
    or x.entry_type<>'credit' or x.reversal_of is not null or x.competition_award_id is not null
    or new.completed_at<>s.submitted_at or new.awarded_at<>x.created_at
    or new.completed_at<v_activation or new.awarded_at<v_activation then
    raise exception 'assessment event linkage/activation is invalid';
  end if;
  return new;
end; $$;

create or replace function public.validate_event_credit() returns trigger
language plpgsql security definer set search_path='' as $$
declare e record; x record;
begin
  if new.source_type='assessment_award_event' then
    select * into e from public.assessment_award_events where id=new.assessment_event_id;
    select * into x from public.xp_transactions where id=e.xp_transaction_id;
    if e.id is null or e.student_id<>new.student_id or e.eligibility_status<>'eligible'
      or x.id is null or x.amount<>new.amount or x.source_id<>e.assessment_id
      or x.assessment_submission_id<>e.submission_id or x.entry_type<>'credit'
      or x.reversal_of is not null or x.competition_award_id is not null then
      raise exception 'event credit linkage/amount is invalid';
    end if;
  elsif new.source_type='shop_purchase' then
    if new.purchase_id is null or new.source_id<>new.purchase_id
      or not exists (select 1 from public.shop_purchases p
        where p.id=new.purchase_id and p.student_id=new.student_id) then
      raise exception 'purchase debit linkage is invalid';
    end if;
  elsif new.source_type='admin_adjustment' then
    if not exists (select 1 from public.economy_admin_users a where a.user_id=auth.uid()) then
      raise exception 'admin adjustment is not authorized';
    end if;
  end if;
  return new;
end; $$;

create or replace function public.fund_event() returns trigger
language plpgsql security definer set search_path='' as $$
declare v_amount integer;
begin
  if new.eligibility_status='eligible' then
    select amount into v_amount from public.xp_transactions where id=new.xp_transaction_id;
    insert into public.wallet_transactions
      (student_id,amount,entry_type,source_type,source_id,assessment_event_id)
    values(new.student_id,v_amount,'credit','assessment_award_event',new.id,new.id);
    update public.student_wallets
      set wallet_xp=wallet_xp+v_amount, updated_at=now()
      where student_id=new.student_id;
    if not found then raise exception 'wallet missing'; end if;
  end if;
  return new;
end; $$;

create or replace function public.provision_wallet() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.role='student' then
    insert into public.student_wallets(student_id) values(new.id)
    on conflict (student_id) do nothing;
  end if;
  return new;
end; $$;
```

### Function ownership and ACL

```sql
alter function public.assert_purchase_has_one_debit() owner to nabta_economy_controls;
alter function public.assert_purchase_has_one_inventory() owner to nabta_economy_controls;
alter function public.assert_event_has_one_credit() owner to nabta_economy_controls;
alter function public.assert_wallet_integrity() owner to nabta_economy_controls;
alter function public.validate_event() owner to nabta_economy_controls;
alter function public.validate_event_credit() owner to nabta_economy_controls;
alter function public.fund_event() owner to nabta_economy_controls;
alter function public.provision_wallet() owner to nabta_economy_controls;

revoke all on function public.assert_purchase_has_one_debit() from public, anon, authenticated, service_role;
revoke all on function public.assert_purchase_has_one_inventory() from public, anon, authenticated, service_role;
revoke all on function public.assert_event_has_one_credit() from public, anon, authenticated, service_role;
revoke all on function public.assert_wallet_integrity() from public, anon, authenticated, service_role;
revoke all on function public.validate_event() from public, anon, authenticated, service_role;
revoke all on function public.validate_event_credit() from public, anon, authenticated, service_role;
revoke all on function public.fund_event() from public, anon, authenticated, service_role;
revoke all on function public.provision_wallet() from public, anon, authenticated, service_role;
```

No `validate_purchase_debit` exists.

---

## 5. Trigger creation

```sql
create trigger shop_purchases_immutable before update or delete on public.shop_purchases
for each row execute function public.reject_purchase_mutation();
create trigger assessment_events_immutable before update or delete on public.assessment_award_events
for each row execute function public.reject_event_mutation();
create trigger student_inventory_immutable before update or delete on public.student_inventory
for each row execute function public.reject_inventory_mutation();
create trigger wallet_transactions_append_only before update or delete on public.wallet_transactions
for each row execute function public.reject_wallet_mutation();
create trigger economy_config_immutable before update or delete on public.economy_config
for each row execute function public.reject_economy_config_mutation();

create trigger wallet_transactions_no_truncate before truncate on public.wallet_transactions
for each statement execute function public.reject_truncate();
create trigger shop_purchases_no_truncate before truncate on public.shop_purchases
for each statement execute function public.reject_truncate();
create trigger assessment_events_no_truncate before truncate on public.assessment_award_events
for each statement execute function public.reject_truncate();
create trigger student_inventory_no_truncate before truncate on public.student_inventory
for each statement execute function public.reject_truncate();

create trigger student_wallets_no_delete before delete on public.student_wallets
for each row execute function public.reject_wallet_mutation();
create trigger student_wallets_no_truncate before truncate on public.student_wallets
for each statement execute function public.reject_truncate();

create constraint trigger shop_purchases_one_debit after insert on public.shop_purchases
deferrable initially deferred for each row execute function public.assert_purchase_has_one_debit();
create constraint trigger shop_purchases_one_inventory after insert on public.shop_purchases
deferrable initially deferred for each row execute function public.assert_purchase_has_one_inventory();
create constraint trigger assessment_events_one_credit after insert on public.assessment_award_events
deferrable initially deferred for each row execute function public.assert_event_has_one_credit();
create constraint trigger wallet_integrity_on_tx after insert on public.wallet_transactions
deferrable initially deferred for each row execute function public.assert_wallet_integrity();
create constraint trigger wallet_integrity_on_wallet after insert or update on public.student_wallets
deferrable initially deferred for each row execute function public.assert_wallet_integrity();

create trigger assessment_events_validate before insert on public.assessment_award_events
for each row execute function public.validate_event();
create trigger assessment_events_fund after insert on public.assessment_award_events
for each row execute function public.fund_event();
create trigger wallet_transactions_validate before insert or update on public.wallet_transactions
for each row execute function public.validate_event_credit();
create trigger profiles_wallet_provision after insert on public.profiles
for each row execute function public.provision_wallet();
```

TRUNCATE triggers fire even for table owners; only database-owner/superuser bypass (drop trigger)
is outside the application trust boundary.

---

## 6. RLS, views and grants

```sql
alter table public.student_wallets enable row level security;
alter table public.wallet_transactions enable row level security;
alter table public.assessment_award_events enable row level security;
alter table public.shop_purchases enable row level security;
alter table public.student_inventory enable row level security;
alter table public.shop_items enable row level security;
alter table public.classroom_shop_settings enable row level security;
alter table public.economy_config enable row level security;
alter table public.economy_admin_users enable row level security;

create policy student_wallets_select_own on public.student_wallets
for select to authenticated using (student_id=auth.uid());
create policy wallet_transactions_select_own on public.wallet_transactions
for select to authenticated using (student_id=auth.uid());
create policy assessment_events_select_own on public.assessment_award_events
for select to authenticated using (student_id=auth.uid());
create policy shop_purchases_select_own on public.shop_purchases
for select to authenticated using (student_id=auth.uid());
create policy student_inventory_select_own on public.student_inventory
for select to authenticated using (student_id=auth.uid());
create policy classroom_settings_select_teacher on public.classroom_shop_settings
for select to authenticated using (
  exists (select 1 from public.classrooms c
    where c.id=classroom_id and c.teacher_id=auth.uid())
);
```

Grants:

```sql
grant select on public.student_wallets, public.wallet_transactions,
  public.assessment_award_events, public.shop_purchases, public.student_inventory
to authenticated;
grant select on public.classroom_shop_settings to authenticated;
revoke insert, update, delete, truncate on public.student_wallets,
  public.wallet_transactions, public.assessment_award_events,
  public.shop_purchases, public.student_inventory
from public, authenticated, anon;
revoke all on public.shop_items, public.economy_config, public.economy_admin_users
from public, authenticated, anon, service_role;

revoke all on
  public.student_wallets, public.wallet_transactions, public.assessment_award_events,
  public.shop_items, public.shop_purchases, public.student_inventory,
  public.classroom_shop_settings, public.economy_config, public.economy_admin_users
from service_role;

```

Views:

```sql
create view public.student_shop_items
with (security_invoker=false, security_barrier=true) as
select i.id,i.code,i.title,i.description,i.kind,i.price_wallet_xp,i.asset_key,i.metadata,i.created_at
from public.shop_items i
where i.active and exists (
  select 1 from public.classroom_memberships m
  join public.classroom_shop_settings s on s.classroom_id=m.classroom_id
  where m.student_id=auth.uid() and s.shop_enabled
);
alter view public.student_shop_items owner to nabta_economy_controls;
grant select on public.student_shop_items to authenticated;

create view public.classroom_shop_status
with (security_invoker=false, security_barrier=true) as
select s.classroom_id,s.shop_enabled
from public.classroom_shop_settings s
where exists (
  select 1 from public.classroom_memberships m
  where m.classroom_id=s.classroom_id and m.student_id=auth.uid()
);
alter view public.classroom_shop_status owner to nabta_economy_controls;
grant select on public.classroom_shop_status to authenticated;
```

Controlled owner `nabta_economy_controls` owns economy tables and views; table-owner/RLS
bypass is intentional and limited to this NOLOGIN role. It has no XP DML.

---

## 7. Wallet integrity and admin boundary

Wallet rules:

- only `nabta_economy_controls` (table owner) can write wallet tables;
- authenticated has SELECT-own only;
- app roles have no INSERT/UPDATE/DELETE/TRUNCATE;
- ledger UPDATE/DELETE and TRUNCATE blocked;
- deferred balance/ledger comparison;
- purchase debit, assessment credit and future adjustment update balance in the same
  transaction;
- no direct authenticated balance update.

Admin boundary:

- no admin adjustment RPC in MVP;
- `economy_admin_users` is seeded only by the database owner after separate approval;
- ordinary/economy roles cannot insert admin adjustments;
- admin trigger checks `auth.uid()` membership, not `current_user`;
- future RPC must be separately approved, use wallet profile→wallet lock order, idempotency,
  non-empty reason, one correction per original, and negative-balance check.

---

## 8. Complete purchase RPC

The complete function from Revision 14 is retained with these corrections:

- no undefined helper references;
- both existing-key return paths return the same complete JSON shape;
- existing purchase is verified for debit and inventory before return;
- `ON CONFLICT DO NOTHING` keeps the transaction alive;
- owner `nabta_economy_controls`; fixed search path; authenticated-only execute.

Existing-key return shape:

```json
{
  "purchase_id": "uuid",
  "wallet_transaction_id": "uuid",
  "item_id": "uuid",
  "inventory": "uuid",
  "wallet_xp": 0
}
```
`wallet_xp` is required on every idempotent purchase response. All identity/linkage fields and the current balance are mandatory.

### 8.1 Complete `purchase_shop_item` SQL

```sql
create or replace function public.purchase_shop_item(
  p_item_id uuid,
  p_idempotency_key text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_student uuid := auth.uid();
  v_role text;
  v_existing public.shop_purchases%rowtype;
  v_item public.shop_items%rowtype;
  v_purchase uuid;
  v_wallet integer;
  v_debit uuid;
  v_inventory public.student_inventory%rowtype;
begin
  if v_student is null then raise exception 'not authenticated'; end if;
  if p_idempotency_key is null
     or char_length(p_idempotency_key) not between 8 and 128
     or p_idempotency_key !~ '^[A-Za-z0-9._:-]+$' then
    raise exception 'invalid idempotency key';
  end if;

  select role into v_role from public.profiles where id=v_student;
  if v_role is distinct from 'student' then raise exception 'only students can purchase'; end if;

  perform pg_advisory_xact_lock(
    hashtextextended(v_student::text || ':' || p_idempotency_key, 0)
  );

  select * into v_existing from public.shop_purchases
  where student_id=v_student and idempotency_key=p_idempotency_key;
  if found then
    if v_existing.item_id<>p_item_id then raise exception 'idempotency conflict'; end if;
    select id into v_debit from public.wallet_transactions
    where purchase_id=v_existing.id and source_type='shop_purchase' and entry_type='debit';
    select * into v_inventory from public.student_inventory where purchase_id=v_existing.id;
    select wallet_xp into v_wallet from public.student_wallets where student_id=v_student;
    if v_debit is null or v_inventory.purchase_id is null then
      raise exception 'existing purchase is incomplete';
    end if;
    return jsonb_build_object(
      'purchase_id',v_existing.id,'wallet_transaction_id',v_debit,
      'item_id',v_existing.item_id,'inventory',v_inventory.purchase_id,
      'wallet_xp',v_wallet
    );
  end if;

  perform 1 from public.profiles where id=v_student for key share;
  perform 1 from public.classroom_shop_settings s
  where exists (
    select 1 from public.classroom_memberships m
    where m.student_id=v_student and m.classroom_id=s.classroom_id
  )
  order by s.classroom_id for share;

  if not exists (
    select 1 from public.classroom_memberships m
    join public.classroom_shop_settings s on s.classroom_id=m.classroom_id
    where m.student_id=v_student and s.shop_enabled
  ) then raise exception 'shop is disabled'; end if;

  select * into v_item from public.shop_items where id=p_item_id for share;
  if not found or not v_item.active then raise exception 'item unavailable'; end if;

  select * into v_existing from public.shop_purchases
  where student_id=v_student and idempotency_key=p_idempotency_key;
  if found then
    if v_existing.item_id<>p_item_id then raise exception 'idempotency conflict'; end if;
    select id into v_debit from public.wallet_transactions
    where purchase_id=v_existing.id and source_type='shop_purchase' and entry_type='debit';
    select * into v_inventory from public.student_inventory where purchase_id=v_existing.id;
    select wallet_xp into v_wallet from public.student_wallets where student_id=v_student;
    if v_debit is null or v_inventory.purchase_id is null then
      raise exception 'existing purchase is incomplete';
    end if;
    return jsonb_build_object(
      'purchase_id',v_existing.id,'wallet_transaction_id',v_debit,
      'item_id',v_existing.item_id,'inventory',v_inventory.purchase_id,
      'wallet_xp',v_wallet
    );
  end if;

  if exists (select 1 from public.student_inventory
             where student_id=v_student and item_id=p_item_id) then
    raise exception 'item already owned';
  end if;

  select wallet_xp into v_wallet from public.student_wallets
  where student_id=v_student for update;
  if v_wallet is null or v_wallet<v_item.price_wallet_xp then
    raise exception 'insufficient wallet XP';
  end if;

  insert into public.shop_purchases
    (student_id,item_id,price_wallet_xp,idempotency_key)
  values (v_student,p_item_id,v_item.price_wallet_xp,p_idempotency_key)
  on conflict (student_id,idempotency_key) do nothing
  returning id into v_purchase;

  if v_purchase is null then
    select * into v_existing from public.shop_purchases
    where student_id=v_student and idempotency_key=p_idempotency_key;
    if v_existing.item_id<>p_item_id then raise exception 'idempotency conflict'; end if;
    select id into v_debit from public.wallet_transactions
    where purchase_id=v_existing.id and source_type='shop_purchase' and entry_type='debit';
    select * into v_inventory from public.student_inventory where purchase_id=v_existing.id;
    select wallet_xp into v_wallet from public.student_wallets where student_id=v_student;
    if v_debit is null or v_inventory.purchase_id is null then
      raise exception 'existing purchase is incomplete';
    end if;
    return jsonb_build_object(
      'purchase_id',v_existing.id,'wallet_transaction_id',v_debit,
      'item_id',v_existing.item_id,'inventory',v_inventory.purchase_id,
      'wallet_xp',v_wallet
    );
  end if;

  insert into public.wallet_transactions
    (student_id,amount,entry_type,source_type,source_id,purchase_id)
  values (v_student,v_item.price_wallet_xp,'debit','shop_purchase',v_purchase,v_purchase)
  returning id into v_debit;

  update public.student_wallets
  set wallet_xp=wallet_xp-v_item.price_wallet_xp, updated_at=now()
  where student_id=v_student and wallet_xp>=v_item.price_wallet_xp;
  if not found then raise exception 'wallet debit failed'; end if;

  insert into public.student_inventory(student_id,item_id,purchase_id)
  values(v_student,p_item_id,v_purchase);

  return jsonb_build_object(
    'purchase_id',v_purchase,'wallet_transaction_id',v_debit,
    'item_id',p_item_id,'inventory',v_purchase,
    'wallet_xp',v_wallet-v_item.price_wallet_xp
  );
end; $$;

alter function public.purchase_shop_item(uuid,text) owner to nabta_economy_controls;
revoke all on function public.purchase_shop_item(uuid,text) from public, anon, service_role;
grant execute on function public.purchase_shop_item(uuid,text) to authenticated;
```

### 8.2 Complete `set_classroom_shop_enabled` SQL

```sql
create or replace function public.set_classroom_shop_enabled(
  p_classroom_id uuid, p_enabled boolean
) returns void
language plpgsql security definer set search_path='' as $$
declare v_teacher uuid:=auth.uid();
begin
  if v_teacher is null then raise exception 'not authenticated'; end if;
  perform 1 from public.profiles where id=v_teacher for key share;
  perform 1 from public.classrooms c
  where c.id=p_classroom_id and c.teacher_id=v_teacher for share;
  if not found then raise exception 'classroom not owned'; end if;
  insert into public.classroom_shop_settings(classroom_id,shop_enabled,updated_by)
  values(p_classroom_id,p_enabled,v_teacher)
  on conflict(classroom_id) do update
  set shop_enabled=excluded.shop_enabled, updated_by=excluded.updated_by, updated_at=now();
end; $$;

alter function public.set_classroom_shop_enabled(uuid,boolean) owner to nabta_economy_controls;
revoke all on function public.set_classroom_shop_enabled(uuid,boolean) from public, anon, service_role;
grant execute on function public.set_classroom_shop_enabled(uuid,boolean) to authenticated;
```

---

These default-privilege statements MUST execute **before** the economy tables/functions are created. They are shown in this section for completeness; the migration order above places them at step 6. Explicit post-creation revokes at step 17 protect already-created objects from inherited grants.

### Locking privilege note

PostgreSQL requires UPDATE privilege for `FOR UPDATE` and `FOR NO KEY UPDATE`; `FOR SHARE` and
`FOR KEY SHARE` require only SELECT. `FOR SHARE` is used here because it blocks concurrent
ownership-changing UPDATE/DELETE of the classroom, while `FOR KEY SHARE` would not block a
non-key `teacher_id` update. The settings row itself is then locked with `FOR UPDATE` by the
economy owner.

## 9. Default privileges, explicit revokes and verification

Default privileges are intentionally **not** applied schema-wide to `postgres`; that would
change unrelated future tables/functions. Economy objects are explicitly revoked after creation.
The only default-privilege block retained is scoped to future objects created by
`nabta_economy_controls`.

```sql
alter default privileges for role nabta_economy_controls in schema public
  revoke all on tables from public, anon, authenticated, service_role;
alter default privileges for role nabta_economy_controls in schema public
  revoke all on sequences from public, anon, authenticated, service_role;
alter default privileges for role nabta_economy_controls in schema public
  revoke execute on functions from public, anon, authenticated, service_role;
```

Explicit post-creation revokes (applies to already-created economy objects):

```sql
revoke all on
  public.student_wallets, public.wallet_transactions, public.assessment_award_events,
  public.shop_items, public.shop_purchases, public.student_inventory,
  public.classroom_shop_settings, public.economy_config, public.economy_admin_users
from public, anon, authenticated, service_role;

grant select on public.student_wallets, public.wallet_transactions,
  public.assessment_award_events, public.shop_purchases, public.student_inventory
to authenticated;
grant select on public.classroom_shop_settings to authenticated;
```

Verification:

```sql
select
  has_table_privilege('authenticated','public.wallet_transactions','INSERT') as auth_wallet_insert,
  has_table_privilege('authenticated','public.student_wallets','UPDATE') as auth_wallet_update,
  has_table_privilege('authenticated','public.shop_purchases','DELETE') as auth_purchase_delete,
  has_table_privilege('service_role','public.wallet_transactions','INSERT') as service_wallet_insert,
  has_table_privilege('service_role','public.shop_purchases','UPDATE') as service_purchase_update,
  has_table_privilege('nabta_economy_controls','public.xp_transactions','INSERT') as eco_xp_insert,
  has_table_privilege('nabta_economy_controls','public.xp_transactions','UPDATE') as eco_xp_update,
  has_column_privilege('nabta_economy_controls','public.profiles','xp','UPDATE') as eco_profile_xp_update,
  has_table_privilege('nabta_economy_controls','public.xp_transactions','TRUNCATE') as eco_xp_truncate;
```

Expected: all `false`.

---

## 10. Preflight

```sql
select id,assessment_id,student_id,count(*) from public.submissions
group by id,assessment_id,student_id having count(*)>1;

select id,source_id,student_id,count(*) from public.xp_transactions
group by id,source_id,student_id having count(*)>1;

select id,assessment_submission_id,student_id,count(*) from public.xp_transactions
group by id,assessment_submission_id,student_id having count(*)>1;

select count(*) from pg_class
where relnamespace='public'::regnamespace
and relname in ('student_wallets','wallet_transactions','shop_items','shop_purchases',
'student_inventory','classroom_shop_settings','assessment_award_events','economy_config',
'economy_admin_users');
```

Duplicate queries return no rows; object count must be 0 before migration.

---

## 11. Tests

### 11.1 Focused Revision 17 privilege tests

Positive:

1. `nabta_economy_controls` can `SELECT` the exact XP transaction linked to a test event.
2. `validate_event()` succeeds for a valid eligible event with matching submission/XP/assessment.
3. `fund_event()` inserts one wallet credit and increments the correct wallet.
4. `validate_event_credit()` accepts the resulting exact event credit.

Negative:

1. `nabta_economy_controls` direct `INSERT` into `xp_transactions` is denied.
2. Direct `UPDATE` of `xp_transactions` is denied.
3. Direct `DELETE` of `xp_transactions` is denied.
4. Direct `TRUNCATE` of `xp_transactions` is denied.
5. An `excluded_review` event creates no Wallet XP credit.
6. An invalid/mismatched event is rejected before funding.

All tests are specifications only and were not executed.

### Proposed — not executed

Positive:

- backfill creates one zero wallet per existing student; count matches;
- purchase complete result with purchase/debit/inventory;
- same-key retry returns complete result;
- eligible event exact credit; excluded event no credit;
- wallet/ledger reconcile;
- all XP rows and profile XP unchanged after purchase;
- teacher settings RLS/RPC own-class;
- admin authorization only via seeded admin identity when future approved;
- TRUNCATE denied.

Negative:

- migration with missing `validate_purchase_debit` reference (removed);
- wallet backfill duplicate attempt;
- purchase without debit/inventory;
- cross-student debit/inventory;
- duplicate debit/inventory/credit;
- direct wallet update/insert/delete/truncate;
- admin adjustment by non-admin/economy role;
- negative wallet;
- activation NULL/config count not exactly one;
- event/Xp/submission mismatch;
- default grants to authenticated.

### Executed

**None.** Documentation only; no database, migration, build or test run.

---

## 12. Remaining owner decisions

- D1 V17 approval.
- D2 wrapper.
- D3 linkage column.
- D4 old-core revocation.
- D5 exact UTC activation timestamp — unresolved.
- D6 permanent exclusions.
- D7 empty catalogue or catalogue/prices.
- D8 zero-spend.
- GATE-1 and GATE-2.

## 13. Confirmation

No source code, migration, database object, XP/wallet record, chapter, RLS, environment or
Git history was changed. No builds, tests, paid API calls, commits or pushes were performed.

**D1 remains PENDING / NOT APPROVED. No approval is requested.**
