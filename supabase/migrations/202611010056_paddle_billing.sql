-- Paddle Billing (Sandbox first). Paddle is the source of truth for payment;
-- this schema keeps a verified copy and drives school_plans from it.
--
-- Only the server (service_role, through the webhook route and billing actions)
-- writes here, and only through the functions below. Owners and Admins can read
-- their own school's subscription. Nobody reads the raw event log through the API.

create table public.billing_customers (
  school_id uuid primary key references public.schools(id) on delete restrict,
  paddle_customer_id text not null unique check (paddle_customer_id ~ '^ctm_[a-z0-9]+$'),
  created_at timestamptz not null default now()
);

create table public.billing_subscriptions (
  school_id uuid primary key references public.schools(id) on delete restrict,
  paddle_subscription_id text not null unique check (paddle_subscription_id ~ '^sub_[a-z0-9]+$'),
  paddle_customer_id text not null,
  status text not null check (status in ('active', 'trialing', 'past_due', 'paused', 'canceled')),
  plan text not null references public.school_plan_catalog(plan),
  billing_period text not null check (billing_period in ('monthly', 'annual')),
  price_id text not null,
  current_period_end timestamptz,
  scheduled_action text check (scheduled_action in ('cancel', 'pause', 'resume')),
  scheduled_at timestamptz,
  last_event_at timestamptz not null,
  updated_at timestamptz not null default now()
);

-- One row per Paddle event: the primary key is what makes redelivery harmless.
create table public.billing_events (
  event_id text primary key check (event_id ~ '^evt_[a-z0-9]+$'),
  event_type text not null,
  occurred_at timestamptz not null,
  school_id uuid references public.schools(id) on delete set null,
  outcome text not null check (outcome in ('applied', 'stale', 'logged')),
  received_at timestamptz not null default now()
);

alter table public.billing_customers enable row level security;
alter table public.billing_subscriptions enable row level security;
alter table public.billing_events enable row level security;

revoke all on table public.billing_customers, public.billing_subscriptions, public.billing_events
  from public, anon, authenticated, service_role;
grant select on table public.billing_subscriptions to authenticated;

create policy "School managers read their subscription"
  on public.billing_subscriptions for select
  to authenticated
  using (public.has_active_school_role(school_id, array['owner', 'admin']));

-- Days a past_due school keeps adding members while Paddle retries the payment.
create or replace function public.billing_grace_days()
returns integer language sql immutable as $$ select 7 $$;

-- The school's Paddle customer, created once.
create or replace function public.billing_link_customer(p_school_id uuid, p_customer_id text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'billing is server-only';
  end if;
  insert into public.billing_customers (school_id, paddle_customer_id)
  values (p_school_id, p_customer_id)
  on conflict (school_id) do nothing;
  if not exists (
    select 1 from public.billing_customers
     where school_id = p_school_id and paddle_customer_id = p_customer_id
  ) then
    raise exception 'school already has a different billing customer';
  end if;
end;
$$;

-- Applies one verified subscription event. Returns 'applied', 'duplicate' or 'stale'.
-- Paddle can deliver late or out of order, so an older event never overwrites a newer one.
create or replace function public.billing_apply_subscription(
  p_event_id text,
  p_event_type text,
  p_occurred_at timestamptz,
  p_school_id uuid,
  p_subscription_id text,
  p_customer_id text,
  p_status text,
  p_plan text,
  p_billing_period text,
  p_price_id text,
  p_period_end timestamptz,
  p_scheduled_action text,
  p_scheduled_at timestamptz
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_last timestamptz;
  v_owner uuid;
  v_until timestamptz;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'billing is server-only';
  end if;

  perform 1 from public.schools s where s.id = p_school_id for update;
  if not found then
    raise exception 'school not found';
  end if;

  -- A subscription belongs to one school for life.
  if exists (
    select 1 from public.billing_subscriptions
     where paddle_subscription_id = p_subscription_id and school_id <> p_school_id
  ) then
    raise exception 'subscription belongs to another school';
  end if;

  insert into public.billing_events (event_id, event_type, occurred_at, school_id, outcome)
  values (p_event_id, p_event_type, p_occurred_at, p_school_id, 'applied')
  on conflict (event_id) do nothing;
  if not found then
    return 'duplicate';
  end if;

  select last_event_at into v_last from public.billing_subscriptions where school_id = p_school_id;
  if v_last is not null and v_last > p_occurred_at then
    update public.billing_events set outcome = 'stale' where event_id = p_event_id;
    return 'stale';
  end if;

  insert into public.billing_subscriptions as b (
    school_id, paddle_subscription_id, paddle_customer_id, status, plan, billing_period,
    price_id, current_period_end, scheduled_action, scheduled_at, last_event_at, updated_at
  ) values (
    p_school_id, p_subscription_id, p_customer_id, p_status, p_plan, p_billing_period,
    p_price_id, p_period_end, p_scheduled_action, p_scheduled_at, p_occurred_at, now()
  )
  on conflict (school_id) do update set
    paddle_subscription_id = excluded.paddle_subscription_id,
    paddle_customer_id = excluded.paddle_customer_id,
    status = excluded.status,
    plan = excluded.plan,
    billing_period = excluded.billing_period,
    price_id = excluded.price_id,
    current_period_end = excluded.current_period_end,
    scheduled_action = excluded.scheduled_action,
    scheduled_at = excluded.scheduled_at,
    last_event_at = excluded.last_event_at,
    updated_at = now();

  -- The plan the school may use. Paused or canceled ends it now; members keep access,
  -- but nobody new can be added (the existing rule of require_school_plan).
  v_until := case
    when p_status in ('active', 'trialing') then p_period_end
    when p_status = 'past_due' then coalesce(p_period_end, now()) + make_interval(days => public.billing_grace_days())
    else now()
  end;

  select s.provisioned_by into v_owner from public.schools s where s.id = p_school_id;
  insert into public.school_plans as sp (school_id, plan, billing_period, valid_until, updated_by)
  values (p_school_id, p_plan, p_billing_period, v_until, v_owner)
  on conflict (school_id) do update set
    plan = excluded.plan,
    billing_period = excluded.billing_period,
    valid_until = excluded.valid_until,
    updated_at = now();

  return 'applied';
end;
$$;

-- Events that do not change the subscription (payments, failures) are kept for idempotency.
create or replace function public.billing_log_event(
  p_event_id text, p_event_type text, p_occurred_at timestamptz, p_school_id uuid
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'billing is server-only';
  end if;
  insert into public.billing_events (event_id, event_type, occurred_at, school_id, outcome)
  values (p_event_id, p_event_type, p_occurred_at, p_school_id, 'logged')
  on conflict (event_id) do nothing;
  return case when found then 'logged' else 'duplicate' end;
end;
$$;

-- Read helpers for the server: which school a Paddle customer or subscription belongs to.
create or replace function public.billing_school_for(p_customer_id text, p_subscription_id text)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select school_id from public.billing_subscriptions where paddle_subscription_id = p_subscription_id),
    (select school_id from public.billing_customers where paddle_customer_id = p_customer_id)
  )
  where coalesce(auth.role(), '') = 'service_role';
$$;

create or replace function public.billing_customer_for(p_school_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select paddle_customer_id from public.billing_customers
   where school_id = p_school_id and coalesce(auth.role(), '') = 'service_role';
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.billing_grace_days()',
    'public.billing_link_customer(uuid, text)',
    'public.billing_apply_subscription(text, text, timestamptz, uuid, text, text, text, text, text, text, timestamptz, text, timestamptz)',
    'public.billing_log_event(text, text, timestamptz, uuid)',
    'public.billing_school_for(text, text)',
    'public.billing_customer_for(uuid)'
  ] loop
    execute format('alter function %s owner to postgres', f);
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end;
$$;
grant execute on function public.billing_grace_days() to authenticated;
