# NABTA — Phase 8 Economy Contract V1

## Revision 14 — Privilege, RLS, Wallet and RPC Completion

**Status:** **FINAL PROPOSED — NOT APPROVED.**
**D1:** **PENDING / REVISE / NOT APPROVED.**
**Supersedes:** Revision 13 only after D1 approval.
**Implementation:** NOT STARTED.
**Documentation only.**

---

## 1. Changes from Revision 13

1. Added a complete trigger-function privilege audit and corrected execution roles.
2. Added actual RLS policy SQL for every new table and view.
3. Added wallet balance/ledger binding and direct-balance denial.
4. Expanded `purchase_shop_item` to a complete transaction specification.
5. Wallet provisioning is restricted to student profiles.
6. Added admin-adjustment role boundary, executable preflight checks and test separation.
7. D5 remains unresolved; no activation timestamp is chosen.

---

## 2. Trigger-function privilege audit

### Principle

Trigger logic that needs to read/write Learning XP or wallet rows must not run as an
uncontrolled application role. The controlled economy owner is separate from the
submission/XP writer.

- `nabta_economy_controls`: owner of new economy tables, purchase/settings RPCs and
  validation/funding triggers. It has SELECT on XP/submissions for validation, but **no
  INSERT/UPDATE/DELETE on `xp_transactions`**; it has no UPDATE on `profiles`. It can write only
  wallet/shop tables. Its functions have fixed `search_path` and revoked client EXECUTE.
- `nabta_submission_owner`: existing submission/XP writer. Not used by purchase.
- `nabta_admin_economy`: reserved future adjustment role. No grants in MVP.

### Audit table

| Function | Reads | Writes | Execution mode | Why |
|---|---|---|---|---|
| `reject_purchase_mutation` | none | none | invoker | raises only |
| `reject_event_mutation` | none | none | invoker | raises only |
| `reject_inventory_mutation` | none | none | invoker | raises only |
| `reject_wallet_mutation` | none | none | invoker | raises only |
| `reject_economy_config_mutation` | none | none | invoker | raises only |
| `assert_purchase_has_one_debit` | wallet_transactions | none | SECURITY DEFINER owner controls | needs read across RLS |
| `assert_purchase_has_one_inventory` | student_inventory | none | SECURITY DEFINER controls | cross-table read |
| `assert_event_has_one_credit` | events, wallet, XP | none | SECURITY DEFINER controls | cross-table read |
| `assert_wallet_integrity` | wallet, wallet_transactions | none | SECURITY DEFINER controls | balance/ledger read |
| `validate_event` | submissions, XP, config | none | SECURITY DEFINER controls | exact linkage |
| `validate_event_credit` | events, XP, purchases | none | SECURITY DEFINER controls | credit validation |
| `fund_event` | XP | wallet_transactions, student_wallets | SECURITY DEFINER controls | funding |
| `validate_purchase_debit` | purchases | none | SECURITY DEFINER controls | debit validation |
| `provision_wallet` | profiles | student_wallets | SECURITY DEFINER controls | wallet provisioning |
| `set_classroom_shop_enabled` | classrooms, profiles | classroom_shop_settings | SECURITY DEFINER controls | teacher RPC |
| `purchase_shop_item` | profile, items, settings, wallets | purchases, wallet, inventory | SECURITY DEFINER controls | purchase |
| `submit_challenge_core` | existing tables | XP, profiles, submissions | SECURITY DEFINER submission owner | existing Phase 6 |

All SECURITY DEFINER functions use `SET search_path = ''` and fully qualified names.

### Function ACL

```sql
revoke all on function public.assert_purchase_has_one_debit() from public, anon, authenticated, service_role;
revoke all on function public.assert_purchase_has_one_inventory() from public, anon, authenticated, service_role;
revoke all on function public.assert_event_has_one_credit() from public, anon, authenticated, service_role;
revoke all on function public.assert_wallet_integrity() from public, anon, authenticated, service_role;
revoke all on function public.validate_event() from public, anon, authenticated, service_role;
revoke all on function public.validate_event_credit() from public, anon, authenticated, service_role;
revoke all on function public.fund_event() from public, anon, authenticated, service_role;
revoke all on function public.validate_purchase_debit() from public, anon, authenticated, service_role;
revoke all on function public.provision_wallet() from public, anon, authenticated, service_role;
```

Trigger functions are trigger-only. Revoking EXECUTE does not prevent trigger firing.

### Why this prevents a write path

`nabta_economy_controls` has SELECT on XP, but no INSERT/UPDATE/DELETE on XP or `profiles.xp`.
`fund_event` writes only wallet rows. `purchase_shop_item` owner `nabta_economy_controls` has no
XP DML. A trigger function cannot be invoked by an application role because EXECUTE is revoked
and it is not a normal RPC.

---

## 3. Complete migration order

```text
0. Preflight duplicate checks; abort if any.
1. Add xp_transactions.assessment_submission_id.
2. Add its FK to submissions.
3. Add submissions(id,assessment_id,student_id) unique.
4. Add xp(id,source_id,student_id) unique.
5. Add xp(id,assessment_submission_id,student_id) unique.
6. Create economy_config.
7. Create student_wallets.
8. Create shop_items.
9. Create classroom_shop_settings.
10. Create shop_purchases + unique targets.
11. Create assessment_award_events + composite FKs.
12. Create wallet_transactions + FKs.
13. Create student_inventory + composite FK.
14. Create economy roles.
15. Create trigger functions (SECURITY DEFINER/owner as audited).
16. Create triggers (including deferred).
17. Create views.
18. Enable RLS + create policies + grants.
19. Create purchase/settings RPCs.
20. Rename/revoke core; create wrapper.
21. Commit; reload PostgREST.
```

No table references a later table. Deferred triggers exist only after all tables.

---

## 4. Complete SQL — tables and constraints

```sql
-- 4.1 XP prerequisite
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

-- 4.2 config / wallets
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

-- 4.3 catalogue / settings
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
create table public.classroom_shop_settings (
  classroom_id uuid primary key references public.classrooms(id) on delete cascade,
  shop_enabled boolean not null default false,
  updated_by uuid not null references public.profiles(id) on delete restrict,
  updated_at timestamptz not null default now()
);

-- 4.4 purchases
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
create index shop_purchases_student_created_idx on public.shop_purchases (student_id, created_at desc);
create index shop_purchases_item_idx on public.shop_purchases (item_id);

-- 4.5 events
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
create index assessment_events_student_created_idx on public.assessment_award_events (student_id, created_at desc);
create index assessment_events_assessment_idx on public.assessment_award_events (assessment_id);

-- 4.6 wallet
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
  foreign key (purchase_id, student_id) references public.shop_purchases(id, student_id) on delete restrict,
  foreign key (assessment_event_id) references public.assessment_award_events(id) on delete restrict,
  foreign key (correction_of, student_id) references public.wallet_transactions(id, student_id) on delete restrict
);
create unique index wallet_transactions_one_purchase_debit on public.wallet_transactions (purchase_id) where purchase_id is not null;
create unique index wallet_transactions_one_event_credit on public.wallet_transactions (assessment_event_id) where assessment_event_id is not null;
create unique index wallet_transactions_one_adjustment_per_original on public.wallet_transactions (correction_of) where source_type='admin_adjustment' and correction_of is not null;
create index wallet_transactions_student_created_idx on public.wallet_transactions (student_id, created_at desc);

-- 4.7 inventory
create table public.student_inventory (
  student_id uuid not null references public.profiles(id) on delete restrict,
  item_id uuid not null references public.shop_items(id) on delete restrict,
  purchase_id uuid not null unique references public.shop_purchases(id) on delete restrict,
  acquired_at timestamptz not null default now(),
  primary key (student_id, item_id),
  foreign key (purchase_id, student_id, item_id)
    references public.shop_purchases(id, student_id, item_id) on delete restrict
);
create index student_inventory_item_idx on public.student_inventory (item_id);
```

---

## 5. Complete security-critical functions

All functions below are created by `postgres`, then owned by the stated role. All SECURITY
DEFINER functions use `set search_path = ''`.

```sql
create role nabta_economy_controls nologin;
create role nabta_admin_economy nologin;

alter table public.student_wallets owner to nabta_economy_controls;
alter table public.wallet_transactions owner to nabta_economy_controls;
alter table public.assessment_award_events owner to nabta_economy_controls;
alter table public.shop_items owner to nabta_economy_controls;
alter table public.shop_purchases owner to nabta_economy_controls;
alter table public.student_inventory owner to nabta_economy_controls;
alter table public.classroom_shop_settings owner to nabta_economy_controls;
alter table public.economy_config owner to nabta_economy_controls;

grant usage on schema public to nabta_economy_controls;
grant select on public.xp_transactions, public.submissions, public.profiles,
  public.assessments to nabta_economy_controls;
grant select, insert, update, delete on public.student_wallets, public.wallet_transactions,
  public.assessment_award_events, public.shop_items, public.shop_purchases,
  public.student_inventory, public.classroom_shop_settings
  to nabta_economy_controls;
grant select on public.profiles, public.classroom_memberships,
  public.classroom_shop_settings, public.classrooms,
  public.shop_items, public.shop_purchases, public.student_wallets, public.student_inventory,
  public.wallet_transactions to nabta_economy_controls;
grant insert, update on public.shop_purchases, public.student_wallets,
  public.wallet_transactions, public.student_inventory to nabta_economy_controls;
grant insert, update on public.classroom_shop_settings to nabta_economy_controls;
revoke all on public.xp_transactions from nabta_economy_controls;
revoke insert, update, delete on public.profiles from nabta_economy_controls;
```

`nabta_economy_controls` owns the economy tables, so it bypasses their RLS as table owner.
It has **SELECT only** on `xp_transactions` and `submissions`; it cannot write Learning XP.
`nabta_economy_controls` has no XP privileges and no UPDATE on profiles.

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

create or replace function public.assert_purchase_has_one_debit() returns trigger
language plpgsql security definer set search_path='' as $$
declare v_count integer; v_sum integer;
begin
  select count(*), coalesce(sum(amount),0) into v_count, v_sum
  from public.wallet_transactions
  where purchase_id=new.id and student_id=new.student_id
    and source_type='shop_purchase' and entry_type='debit';
  if v_count<>1 or v_sum<>new.price_wallet_xp then
    raise exception 'purchase % needs exactly one matching debit', new.id;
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
    raise exception 'purchase % needs exactly one matching inventory row', new.id;
  end if;
  return new;
end; $$;

create or replace function public.assert_event_has_one_credit() returns trigger
language plpgsql security definer set search_path='' as $$
declare v_count integer; v_sum integer; v_xp integer;
begin
  select count(*), coalesce(sum(amount),0) into v_count, v_sum
  from public.wallet_transactions
  where assessment_event_id=new.id and source_type='assessment_award_event' and entry_type='credit';
  select amount into v_xp from public.xp_transactions where id=new.xp_transaction_id;
  if new.eligibility_status='eligible' then
    if v_count<>1 or v_sum<>v_xp then
      raise exception 'eligible event % needs exactly one matching credit', new.id;
    end if;
  elsif v_count<>0 then
    raise exception 'excluded event % must have no credit', new.id;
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
    raise exception 'wallet balance/ledger mismatch for %', new.student_id;
  end if;
  return new;
end; $$;

create or replace function public.validate_event() returns trigger
language plpgsql security definer set search_path='' as $$
declare s record; x record; v_activation timestamptz;
begin
  select id,assessment_id,student_id,submitted_at into s
  from public.submissions where id=new.submission_id;
  select id,student_id,amount,source_type,source_id,assessment_submission_id,
         entry_type,reversal_of,competition_award_id,created_at into x
  from public.xp_transactions where id=new.xp_transaction_id;
  select wallet_funding_started_at into v_activation from public.economy_config;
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
    if current_user <> 'nabta_admin_economy' then
      raise exception 'admin adjustments require the approved administrator role';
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
    values (new.student_id,v_amount,'credit','assessment_award_event',new.id,new.id);
    update public.student_wallets
      set wallet_xp=wallet_xp+v_amount, updated_at=now()
      where student_id=new.student_id;
    if not found then raise exception 'wallet missing for %',new.student_id; end if;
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

### Trigger creation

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

---

## 6. Complete RLS definitions

```sql
alter table public.student_wallets enable row level security;
alter table public.wallet_transactions enable row level security;
alter table public.assessment_award_events enable row level security;
alter table public.shop_purchases enable row level security;
alter table public.student_inventory enable row level security;
alter table public.shop_items enable row level security;
alter table public.classroom_shop_settings enable row level security;
alter table public.economy_config enable row level security;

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

-- Teacher settings visibility only; mutation is RPC-only.
create policy classroom_settings_select_teacher on public.classroom_shop_settings
for select to authenticated using (
  exists (select 1 from public.classrooms c
          where c.id=classroom_id and c.teacher_id=auth.uid())
);

-- No student/anon table policy for shop_items or economy_config.
-- No INSERT/UPDATE/DELETE policies for wallet/event/purchase/inventory.
```

Grants:

```sql
grant select on public.student_wallets, public.wallet_transactions,
  public.assessment_award_events, public.shop_purchases, public.student_inventory
to authenticated;
grant select on public.classroom_shop_settings to authenticated;
revoke insert, update, delete on public.student_wallets, public.wallet_transactions,
  public.assessment_award_events, public.shop_purchases, public.student_inventory
from authenticated, anon;
revoke all on public.shop_items, public.economy_config from authenticated, anon;
```

Views (owned by `nabta_economy_controls`, security barrier, security definer):

```sql
create view public.student_shop_items
with (security_invoker=false, security_barrier=true) as
select i.id,i.code,i.title,i.description,i.kind,i.price_wallet_xp,i.asset_key,i.metadata,i.created_at
from public.shop_items i
where i.active
  and exists (
    select 1 from public.classroom_memberships m
    join public.classroom_shop_settings s on s.classroom_id=m.classroom_id
    where m.student_id=auth.uid() and s.shop_enabled
  );
grant select on public.student_shop_items to authenticated;

create view public.classroom_shop_status
with (security_invoker=false, security_barrier=true) as
select s.classroom_id,s.shop_enabled
from public.classroom_shop_settings s
where exists (
  select 1 from public.classroom_memberships m
  where m.classroom_id=s.classroom_id and m.student_id=auth.uid()
);
grant select on public.classroom_shop_status to authenticated;
```

### RLS and security-definer interaction

- `nabta_economy_controls` owns economy tables; owners bypass RLS by design so trigger
  validation/funding can read across rows.
- `nabta_economy_controls` is not a table owner; RPC inserts are granted explicitly and RLS
  would apply unless the function owner has a privilege that bypasses it. Because RPC functions
  are `SECURITY DEFINER` owned by `nabta_economy_controls`, and the RPCs are the only write path,
  the student access policies are not used for writes.
- `nabta_economy_controls` has no XP table privileges, so it cannot write Learning XP.
- `authenticated` users have SELECT-only policies on their own rows; no write policies.
- `anon` has no grants/policies.
- Views run as `nabta_economy_controls` and filter by `auth.uid()`.

---

## 7. Wallet balance integrity

Guarantees:

- no authenticated direct INSERT/UPDATE/DELETE on `student_wallets`;
- no economy-writer direct balance update outside approved RPC;
- every wallet debit is inserted with a purchase/event link;
- every wallet credit is linked to an eligible event;
- deferred `assert_wallet_integrity` compares `wallet_xp` to the ledger for the affected
  student at commit;
- append-only wallet ledger prevents rewriting history;
- negative balance CHECK and trigger.

Direct balance update negative test:

```sql
update public.student_wallets set wallet_xp=999999 where student_id=:student;
-- expected: permission denied (authenticated) or integrity trigger failure (owner test)
```

Purchase debit, assessment credit, adjustment:

- purchase: debit + wallet decrement + inventory in one transaction;
- assessment: event credit + wallet increment in one transaction;
- adjustment (future): debit/credit + wallet update, locked and authorized.

---

## 8. Complete purchase RPC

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
    if v_debit is null or v_inventory.purchase_id is null then
      raise exception 'existing purchase is incomplete';
    end if;
    return jsonb_build_object('purchase_id',v_existing.id,'wallet_transaction_id',v_debit,
      'item_id',v_existing.item_id,'inventory',v_inventory.purchase_id);
  end if;

  perform 1 from public.profiles where id=v_student for key share;

  perform 1 from public.classroom_shop_settings s
  where exists (
    select 1 from public.classroom_memberships m
    where m.student_id=v_student and m.classroom_id=s.classroom_id
  )
  order by s.classroom_id
  for share;

  if not exists (
    select 1 from public.classroom_memberships m
    join public.classroom_shop_settings s on s.classroom_id=m.classroom_id
    where m.student_id=v_student and s.shop_enabled
  ) then raise exception 'shop is disabled'; end if;

  select * into v_item from public.shop_items where id=p_item_id for share;
  if not found or not v_item.active then raise exception 'item unavailable'; end if;

  -- recheck idempotency after advisory/profile/settings locks
  select * into v_existing from public.shop_purchases
  where student_id=v_student and idempotency_key=p_idempotency_key;
  if found then
    if v_existing.item_id<>p_item_id then raise exception 'idempotency conflict'; end if;
    return jsonb_build_object('purchase_id',v_existing.id,'item_id',v_existing.item_id);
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
    return jsonb_build_object('purchase_id',v_existing.id,'item_id',v_existing.item_id);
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
  values (v_student,p_item_id,v_purchase);

  return jsonb_build_object('purchase_id',v_purchase,'wallet_transaction_id',v_debit,
    'item_id',p_item_id,'wallet_xp',v_wallet-v_item.price_wallet_xp);
end; $$;

alter function public.purchase_shop_item(uuid,text) owner to nabta_economy_controls;
revoke all on function public.purchase_shop_item(uuid,text) from public, anon;
grant execute on function public.purchase_shop_item(uuid,text) to authenticated;
```

Every failure rolls back the purchase, debit, inventory and balance update. `ON CONFLICT DO
NOTHING` avoids aborting the transaction.

---

## 9. Classroom settings RPC

```sql
create or replace function public.set_classroom_shop_enabled(
  p_classroom_id uuid, p_enabled boolean
) returns void
language plpgsql security definer set search_path='' as $$
declare v_teacher uuid:=auth.uid();
begin
  if v_teacher is null then raise exception 'not authenticated'; end if;
  perform 1 from public.profiles where id=v_teacher for key share;
  perform 1 from public.classrooms c where c.id=p_classroom_id and c.teacher_id=v_teacher
  for update;
  if not found then raise exception 'classroom not owned'; end if;
  insert into public.classroom_shop_settings(classroom_id,shop_enabled,updated_by)
  values(p_classroom_id,p_enabled,v_teacher)
  on conflict(classroom_id) do update
  set shop_enabled=excluded.shop_enabled, updated_by=excluded.updated_by, updated_at=now();
end; $$;
```

---


```sql
alter function public.set_classroom_shop_enabled(uuid,boolean) owner to nabta_economy_controls;
revoke all on function public.set_classroom_shop_enabled(uuid,boolean) from public, anon;
grant execute on function public.set_classroom_shop_enabled(uuid,boolean) to authenticated;
```

## 10. Preflight checks

```sql
-- Duplicate submission/assessment/student
select id,assessment_id,student_id,count(*) from public.submissions
group by id,assessment_id,student_id having count(*)>1;
-- Duplicate XP source/student
select id,source_id,student_id,count(*) from public.xp_transactions
group by id,source_id,student_id having count(*)>1;
-- Duplicate XP submission/student
select id,assessment_submission_id,student_id,count(*) from public.xp_transactions
group by id,assessment_submission_id,student_id having count(*)>1;
-- Duplicate historical wallet/event/shop objects (must be empty before creation)
select count(*) from pg_class where relnamespace='public'::regnamespace
and relname in ('student_wallets','wallet_transactions','shop_items','shop_purchases',
'student_inventory','classroom_shop_settings','assessment_award_events','economy_config');
```

All duplicate queries must return no rows; object-count must be 0 before applying.

---

## 11. Tests

### Proposed (not executed)

Positive:

- student purchase with exact debit/inventory; wallet/ledger reconcile;
- eligible event one exact credit; wallet/ledger reconcile;
- excluded event no credit;
- same-key concurrent request returns one purchase;
- admin adjustment (future approval) same student/reason/non-negative/one per original;
- teacher toggles only own classroom;
- disabled shop returns no items and blocks purchase;
- purchase snapshot shows all XP rows and profile XP unchanged.

Negative:

- direct wallet update/insert/delete as authenticated;
- direct purchase/wallet/event/inventory insert as authenticated;
- purchase without debit/inventory;
- duplicate debit/inventory;
- cross-student debit/inventory;
- wrong price/amount;
- insufficient balance;
- shop disabled;
- inactive item;
- wrong idempotency item;
- event linkage/credit amount/eligibility violations;
- admin adjustment by economy writer/authenticated;
- wallet ledger mutation;
- XP mutation by economy role;
- teacher toggling another classroom.

### Executed in this revision

**None.** This is documentation only. No Phase 8 tests were executed.

---

## 12. Wallet provisioning

Wallets are provisioned only for **student** profiles.

- New student profile → insert zero wallet.
- Teacher profile → no wallet.
- Existing backfill only `where role='student'`.
- If a student later becomes a teacher, existing wallet history is retained but the teacher has
  no shop access; no new wallet provisioning.
- No wallet row for non-students in normal flow.

---

## 13. Unresolved owner decisions

- D1 Revision 14 approval.
- D2 wrapper approval.
- D3 submission-linkage column approval.
- D4 old-core revocation approval.
- D5 exact UTC activation timestamp — **still unresolved; no timestamp selected**.
- D6 permanent exclusions.
- D7 empty catalogue or approved catalogue/prices.
- D8 zero-spend commitment.
- GATE-1 separate authorization.
- GATE-2 separate production cutover.

---

## 14. Final regression

Preserved:

- existing XP formula, ledger and balances;
- Phase 7 competition settlement/reversal;
- chapters and chapter XP behavior;
- existing assessment submission flow and public `submit_challenge` name;
- existing RLS/authentication/authorization;
- teacher/student workflows.

No implementation, migration, database object, XP record, wallet balance, chapter, RLS,
environment variable, paid API call, commit or push was performed.

**D1 remains PENDING / REVISE / NOT APPROVED. No approval is requested.**
