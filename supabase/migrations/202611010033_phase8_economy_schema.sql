-- Phase 8 schema-only local/staging implementation.
-- GATE-1 authorized under D5-B: no activation timestamp, no wallet funding,
-- no purchases, no catalogue, no public submit_challenge cutover.

begin;

-- 1. Exact assessment submission linkage.
alter table public.xp_transactions
  add column assessment_submission_id uuid null;

alter table public.xp_transactions
  add constraint xp_transactions_assessment_submission_fkey
  foreign key (assessment_submission_id) references public.submissions(id) on delete restrict;

alter table public.submissions
  add constraint submissions_id_assessment_student_key
  unique (id, assessment_id, student_id);

alter table public.xp_transactions
  add constraint xp_transactions_id_source_student_key
  unique (id, source_id, student_id);

alter table public.xp_transactions
  add constraint xp_transactions_id_submission_student_key
  unique (id, assessment_submission_id, student_id);

-- 2. Economy role. Cluster-level roles; no client membership.
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'nabta_economy_controls') then
    create role nabta_economy_controls
      nologin nosuperuser nocreatedb nocreaterole noinherit noreplication nobypassrls;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'nabta_admin_economy') then
    create role nabta_admin_economy
      nologin nosuperuser nocreatedb nocreaterole noinherit noreplication nobypassrls;
  end if;
end $$;

-- Required for the migration role to transfer table/function ownership.
grant nabta_economy_controls to postgres;
grant usage, create on schema public to nabta_economy_controls;

-- 3. Configuration and wallet, with zero-balance backfill for existing students.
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

insert into public.student_wallets(student_id)
select id from public.profiles where role = 'student'
on conflict (student_id) do nothing;

do $$
declare v_expected integer; v_actual integer;
begin
  select count(*) into v_expected from public.profiles where role = 'student';
  select count(*) into v_actual
  from public.student_wallets w
  join public.profiles p on p.id = w.student_id and p.role = 'student';

  if exists (
    select 1 from public.student_wallets w
    join public.profiles p on p.id = w.student_id
    where p.role <> 'student'
  ) then
    raise exception 'non-student wallet row exists';
  end if;
  if v_actual <> v_expected then
    raise exception 'wallet backfill mismatch: expected %, found %', v_expected, v_actual;
  end if;
end $$;

-- 4. Catalogue and classroom settings. Catalogue remains empty.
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

-- 5. Assessment events and wallet ledger.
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
    (source_type = 'assessment_award_event'
      and entry_type = 'credit'
      and assessment_event_id is not null
      and source_id = assessment_event_id
      and purchase_id is null
      and correction_of is null)
    or
    (source_type = 'shop_purchase'
      and entry_type = 'debit'
      and purchase_id is not null
      and source_id = purchase_id
      and assessment_event_id is null
      and correction_of is null)
    or
    (source_type = 'admin_adjustment'
      and correction_of is not null
      and adjustment_reason is not null
      and char_length(trim(adjustment_reason)) > 0
      and source_id = id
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
create unique index wallet_one_purchase_debit
  on public.wallet_transactions(purchase_id) where purchase_id is not null;
create unique index wallet_one_event_credit
  on public.wallet_transactions(assessment_event_id) where assessment_event_id is not null;
create unique index wallet_one_adjustment_per_original
  on public.wallet_transactions(correction_of)
  where source_type = 'admin_adjustment' and correction_of is not null;
create index wallet_student_created_idx
  on public.wallet_transactions(student_id, created_at desc);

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

create table public.economy_admin_users (
  user_id uuid primary key references public.profiles(id) on delete restrict,
  granted_by uuid not null references public.profiles(id) on delete restrict,
  granted_at timestamptz not null default now()
);

-- 6. Ownership and base grants.
alter table public.economy_config owner to nabta_economy_controls;
alter table public.student_wallets owner to nabta_economy_controls;
alter table public.shop_items owner to nabta_economy_controls;
alter table public.classroom_shop_settings owner to nabta_economy_controls;
alter table public.shop_purchases owner to nabta_economy_controls;
alter table public.assessment_award_events owner to nabta_economy_controls;
alter table public.wallet_transactions owner to nabta_economy_controls;
alter table public.student_inventory owner to nabta_economy_controls;

grant select on public.xp_transactions, public.submissions, public.profiles,
  public.assessments, public.classrooms, public.classroom_memberships
to nabta_economy_controls;

revoke insert, update, delete, truncate
  on public.xp_transactions from nabta_economy_controls;
revoke insert, update, delete on public.profiles from nabta_economy_controls;

-- 7. Trigger functions.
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
  select count(*), coalesce(sum(amount),0) into v_count,v_sum
  from public.wallet_transactions
  where assessment_event_id=new.id and source_type='assessment_award_event' and entry_type='credit';
  select amount into v_xp from public.xp_transactions where id=new.xp_transaction_id;
  if new.eligibility_status='eligible' then
    if v_count<>1 or v_sum<>v_xp then
      raise exception 'eligible event needs exactly one matching credit';
    end if;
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

-- 8. Function ownership and execute ACL.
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

-- 9. Triggers.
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

-- 10. RLS, policies and grants.
alter table public.student_wallets enable row level security;
alter table public.wallet_transactions enable row level security;
alter table public.assessment_award_events enable row level security;
alter table public.shop_purchases enable row level security;
alter table public.student_inventory enable row level security;
alter table public.shop_items enable row level security;
alter table public.classroom_shop_settings enable row level security;
alter table public.economy_config enable row level security;
alter table public.economy_admin_users enable row level security;

revoke all on public.economy_admin_users from public, anon, authenticated, service_role;
grant select on public.economy_admin_users to nabta_economy_controls;
create policy economy_admin_users_select_controls
  on public.economy_admin_users for select to nabta_economy_controls using (true);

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

-- 11. Complete purchase RPC (defined but not exerciseable until funding/activation).
create or replace function public.purchase_shop_item(p_item_id uuid, p_idempotency_key text)
returns jsonb
language plpgsql security definer set search_path='' as $$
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
  perform pg_advisory_xact_lock(hashtextextended(v_student::text || ':' || p_idempotency_key, 0));
  select * into v_existing from public.shop_purchases
  where student_id=v_student and idempotency_key=p_idempotency_key;
  if found then
    if v_existing.item_id<>p_item_id then raise exception 'idempotency conflict'; end if;
    select id into v_debit from public.wallet_transactions
    where purchase_id=v_existing.id and source_type='shop_purchase' and entry_type='debit';
    select * into v_inventory from public.student_inventory where purchase_id=v_existing.id;
    select wallet_xp into v_wallet from public.student_wallets where student_id=v_student;
    if v_debit is null or v_inventory.purchase_id is null or v_wallet is null then
      raise exception 'existing purchase is incomplete';
    end if;
    return jsonb_build_object('purchase_id',v_existing.id,'wallet_transaction_id',v_debit,
      'item_id',v_existing.item_id,'inventory',v_inventory.purchase_id,'wallet_xp',v_wallet);
  end if;
  perform 1 from public.profiles where id=v_student for key share;
  perform 1 from public.classroom_shop_settings s
  where exists (select 1 from public.classroom_memberships m
    where m.student_id=v_student and m.classroom_id=s.classroom_id)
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
    if v_debit is null or v_inventory.purchase_id is null or v_wallet is null then
      raise exception 'existing purchase is incomplete';
    end if;
    return jsonb_build_object('purchase_id',v_existing.id,'wallet_transaction_id',v_debit,
      'item_id',v_existing.item_id,'inventory',v_inventory.purchase_id,'wallet_xp',v_wallet);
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
  insert into public.shop_purchases(student_id,item_id,price_wallet_xp,idempotency_key)
  values(v_student,p_item_id,v_item.price_wallet_xp,p_idempotency_key)
  on conflict (student_id,idempotency_key) do nothing returning id into v_purchase;
  if v_purchase is null then
    select * into v_existing from public.shop_purchases
    where student_id=v_student and idempotency_key=p_idempotency_key;
    if v_existing.item_id<>p_item_id then raise exception 'idempotency conflict'; end if;
    select id into v_debit from public.wallet_transactions
    where purchase_id=v_existing.id and source_type='shop_purchase' and entry_type='debit';
    select * into v_inventory from public.student_inventory where purchase_id=v_existing.id;
    select wallet_xp into v_wallet from public.student_wallets where student_id=v_student;
    if v_debit is null or v_inventory.purchase_id is null or v_wallet is null then
      raise exception 'existing purchase is incomplete';
    end if;
    return jsonb_build_object('purchase_id',v_existing.id,'wallet_transaction_id',v_debit,
      'item_id',v_existing.item_id,'inventory',v_inventory.purchase_id,'wallet_xp',v_wallet);
  end if;
  insert into public.wallet_transactions
    (student_id,amount,entry_type,source_type,source_id,purchase_id)
  values(v_student,v_item.price_wallet_xp,'debit','shop_purchase',v_purchase,v_purchase)
  returning id into v_debit;
  update public.student_wallets
  set wallet_xp=wallet_xp-v_item.price_wallet_xp, updated_at=now()
  where student_id=v_student and wallet_xp>=v_item.price_wallet_xp;
  if not found then raise exception 'wallet debit failed'; end if;
  insert into public.student_inventory(student_id,item_id,purchase_id)
  values(v_student,p_item_id,v_purchase);
  return jsonb_build_object('purchase_id',v_purchase,'wallet_transaction_id',v_debit,
    'item_id',p_item_id,'inventory',v_purchase,
    'wallet_xp',v_wallet-v_item.price_wallet_xp);
end; $$;
alter function public.purchase_shop_item(uuid,text) owner to nabta_economy_controls;
revoke all on function public.purchase_shop_item(uuid,text) from public, anon, service_role;
grant execute on function public.purchase_shop_item(uuid,text) to authenticated;

create or replace function public.set_classroom_shop_enabled(p_classroom_id uuid, p_enabled boolean)
returns void
language plpgsql security definer set search_path='' as $$
declare v_teacher uuid := auth.uid();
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

revoke create on schema public from nabta_economy_controls;

commit;
