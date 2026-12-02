begin;

-- Quiesce legacy accounting writes before the reconciliation preflight.
-- The legacy trigger writes main_agent_usage first, then main_agent_budget,
-- so lock in that same order. These transaction-level locks block new usage
-- inserts and budget updates until this migration commits or rolls back.
lock table public.main_agent_usage in share row exclusive mode;
lock table public.main_agent_budget in share row exclusive mode;

-- Migration 043 (PROPOSED, NOT APPLIED)
-- Budget reservations, trusted provider reconciliation and immutable accounting audit.
--
-- Compatibility:
--   * Existing legacy usage rows have reservation_id IS NULL and continue to use
--     main_agent_usage_budget_trigger.
--   * New settlement rows carry reservation_id and are not counted by that trigger.
--   * Historical spent_usd must already equal SUM(main_agent_usage.cost_usd).

do $$
declare
  v_spent numeric;
  v_usage numeric;
begin
  select spent_usd into v_spent from public.main_agent_budget where id = true;
  select coalesce(sum(cost_usd), 0) into v_usage from public.main_agent_usage;
  if v_spent is null or abs(v_spent - v_usage) > 0.000001 then
    raise exception 'budget/usage precondition failed: spent=% usage=%', v_spent, v_usage;
  end if;
end $$;

alter table public.main_agent_budget
  add column if not exists reserved_usd numeric(10,6) not null default 0
    check (reserved_usd >= 0),
  add column if not exists frozen boolean not null default false,
  add column if not exists freeze_reason text,
  add column if not exists updated_at timestamptz not null default now();

alter table public.main_agent_usage
  alter column run_id drop not null;
alter table public.main_agent_usage
  drop constraint if exists main_agent_usage_run_id_fkey;
alter table public.main_agent_usage
  add constraint main_agent_usage_run_id_fkey
  foreign key (run_id) references public.main_agent_runs(id) on delete set null;

alter table public.main_agent_usage
  add column if not exists reservation_id uuid;

create unique index if not exists main_agent_usage_one_per_reservation
  on public.main_agent_usage(reservation_id)
  where reservation_id is not null;

create table if not exists public.main_agent_budget_reservations (
  id uuid primary key default gen_random_uuid(),
  attempt_key text not null unique,
  run_id uuid null references public.main_agent_runs(id) on delete set null,
  teacher_id uuid not null references public.profiles(id) on delete restrict,
  model text not null,
  amount_usd numeric(10,6) not null
    check (amount_usd > 0 and amount_usd <= 0.25),
  status text not null default 'reserved'
    check (status in ('reserved','dispatched','settled','released','ambiguous','expired')),
  actual_cost_usd numeric(10,6)
    check (actual_cost_usd is null or actual_cost_usd >= 0),
  overage_usd numeric(10,6) not null default 0
    check (overage_usd >= 0),
  outcome text
    check (outcome is null or outcome in ('succeeded','failed','ambiguous','expired','reconciled')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  dispatched_at timestamptz,
  expired_at timestamptz,
  settled_at timestamptz
);

create index if not exists main_agent_reservations_run_idx
  on public.main_agent_budget_reservations(run_id, created_at);

-- Durable per-run accounting. This is authoritative for the $0.25 run ceiling.
create table if not exists public.main_agent_run_budgets (
  run_id uuid primary key references public.main_agent_runs(id) on delete cascade,
  teacher_id uuid not null references public.profiles(id) on delete restrict,
  settled_usd numeric(10,6) not null default 0 check (settled_usd >= 0),
  reserved_usd numeric(10,6) not null default 0 check (reserved_usd >= 0),
  updated_at timestamptz not null default now()
);

insert into public.main_agent_run_budgets(run_id, teacher_id, settled_usd, reserved_usd)
select r.id, r.teacher_id,
       coalesce((select sum(u.cost_usd) from public.main_agent_usage u where u.run_id = r.id), 0),
       0
  from public.main_agent_runs r
on conflict (run_id) do nothing;

update public.main_agent_run_budgets b
   set reserved_usd = coalesce((
     select sum(r.amount_usd)
       from public.main_agent_budget_reservations r
      where r.run_id = b.run_id
        and r.status in ('reserved','dispatched','ambiguous','expired')
   ), 0),
   updated_at = now();

-- Durable dispatch-claim capability. Only the winning claim receives the token.
create table if not exists public.main_agent_dispatch_claims (
  reservation_id uuid primary key
    references public.main_agent_budget_reservations(id) on delete restrict,
  run_id uuid not null,
  teacher_id uuid not null,
  claim_token uuid not null unique,
  claimed_at timestamptz not null default now(),
  settled_at timestamptz
);


-- Trusted provider usage import. No caller-supplied actual cost is accepted by
-- reconciliation; it must reference one of these rows.
create table if not exists public.main_agent_provider_usage (
  id uuid primary key default gen_random_uuid(),
  reservation_id uuid not null unique
    references public.main_agent_budget_reservations(id) on delete restrict,
  provider_request_id text not null unique,
  reported_cost_usd numeric(10,6) not null
    check (reported_cost_usd >= 0 and reported_cost_usd <= 1),
  input_tokens integer not null check (input_tokens >= 0 and input_tokens <= 1000000),
  output_tokens integer not null check (output_tokens >= 0 and output_tokens <= 1000000),
  imported_at timestamptz not null default now(),
  imported_by text not null default 'trusted_usage_import'
);

-- Immutable audit. No FK to run/reservation so records survive deletion.
create table if not exists public.main_agent_budget_audit (
  id uuid primary key default gen_random_uuid(),
  run_id uuid null,
  teacher_id uuid not null,
  reservation_id uuid null,
  event_type text not null
    check (event_type in (
      'reserved','dispatched','settled','released','ambiguous','expired',
      'overage','reconciled','freeze','conflict'
    )),
  amount_usd numeric(10,6) not null check (amount_usd >= 0),
  spent_after numeric(10,6) not null check (spent_after >= 0),
  reserved_after numeric(10,6) not null check (reserved_after >= 0),
  detail text not null default '',
  created_at timestamptz not null default now()
);

alter table public.main_agent_budget_reservations enable row level security;
alter table public.main_agent_provider_usage enable row level security;
alter table public.main_agent_budget_audit enable row level security;
alter table public.main_agent_run_budgets enable row level security;
alter table public.main_agent_dispatch_claims enable row level security;

-- Append-only audit guard. Table owner/superuser can still disable triggers;
-- this protects ordinary operational UPDATE/DELETE/TRUNCATE paths.
create or replace function public.main_agent_audit_append_only()
returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'TRUNCATE' then
    raise exception 'main_agent_budget_audit is append-only';
  end if;
  raise exception 'main_agent_budget_audit is append-only';
end; $$;
alter function public.main_agent_audit_append_only() owner to postgres;
revoke all on function public.main_agent_audit_append_only() from public, anon, authenticated, service_role;

create trigger main_agent_budget_audit_no_update_delete
before update or delete on public.main_agent_budget_audit
for each row execute function public.main_agent_audit_append_only();

create trigger main_agent_budget_audit_no_truncate
before truncate on public.main_agent_budget_audit
for each statement execute function public.main_agent_audit_append_only();

revoke all on public.main_agent_budget_audit from service_role;

revoke all on public.main_agent_budget_reservations,
  public.main_agent_provider_usage,
  public.main_agent_budget_audit,
  public.main_agent_run_budgets,
  public.main_agent_dispatch_claims from anon, authenticated;

grant select on public.main_agent_budget_reservations,
  public.main_agent_provider_usage,
  public.main_agent_budget_audit,
  public.main_agent_run_budgets to authenticated;

grant select, insert on public.main_agent_provider_usage to service_role;

create policy main_agent_run_budgets_read_own
  on public.main_agent_run_budgets for select to authenticated
  using (teacher_id = (select auth.uid()));

create policy main_agent_reservations_read_own
  on public.main_agent_budget_reservations for select to authenticated
  using (teacher_id = (select auth.uid()));

create policy main_agent_provider_usage_read_own
  on public.main_agent_provider_usage for select to authenticated
  using (
    exists (
      select 1 from public.main_agent_budget_reservations r
      where r.id = reservation_id and r.teacher_id = (select auth.uid())
    )
  );

create policy main_agent_budget_audit_read_own
  on public.main_agent_budget_audit for select to authenticated
  using (teacher_id = (select auth.uid()));

-- Legacy compatibility trigger. It must count exactly one budget row and must
-- reject legacy usage when the budget is frozen or missing.
create or replace function public.main_agent_record_usage() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_rows integer := 0;
begin
  if new.reservation_id is null then
    update public.main_agent_budget
       set spent_usd = spent_usd + new.cost_usd,
           updated_at = now()
     where id = true and frozen = false;

    get diagnostics v_rows = row_count;
    if v_rows <> 1 then
      raise exception 'legacy usage rejected: budget frozen or unavailable';
    end if;
  end if;
  return new;
end; $$;
alter function public.main_agent_record_usage() owner to postgres;
revoke all on function public.main_agent_record_usage() from public, anon, authenticated;

-- After the source is switched to settlement, browser usage writes are removed.
revoke insert, update, delete on public.main_agent_usage from authenticated;
grant select on public.main_agent_usage to authenticated;

-- All monetary accounting is normalized to exactly six decimal places.
-- Inputs with more than six fractional digits are rejected, never rounded
-- silently in one record and used at higher precision elsewhere.
create or replace function public.main_agent_money(p_value numeric)
returns numeric
language plpgsql immutable security definer set search_path = '' as $$
begin
  if p_value is null then
    raise exception 'monetary value is required';
  end if;
  if p_value <> round(p_value, 6) then
    raise exception 'monetary values support at most six decimal places';
  end if;
  return round(p_value, 6);
end; $$;
alter function public.main_agent_money(numeric) owner to postgres;
revoke all on function public.main_agent_money(numeric) from public, anon, authenticated, service_role;

create or replace function public.main_agent_reserve_budget(
  p_attempt_key text,
  p_run_id uuid,
  p_teacher_id uuid,
  p_model text,
  p_amount numeric,
  p_ttl_seconds integer default 300
) returns table (
  reservation_id uuid,
  amount_usd numeric,
  status text,
  expires_at timestamptz,
  overage_usd numeric,
  created boolean
)
language plpgsql security definer set search_path = '' as $$
declare
  v_spent numeric;
  v_reserved numeric;
  v_existing public.main_agent_budget_reservations%rowtype;
  v_new public.main_agent_budget_reservations%rowtype;
  v_owner uuid;
  v_amount numeric;
  v_run_settled numeric;
  v_run_reserved numeric;
  v_rows integer := 0;
begin
  if p_attempt_key is null or char_length(p_attempt_key) not between 8 and 180 then
    raise exception 'invalid attempt key';
  end if;
  if p_model is null or char_length(trim(p_model)) < 1 then
    raise exception 'invalid model';
  end if;
  if p_amount is null then raise exception 'invalid reservation amount'; end if;
  v_amount := public.main_agent_money(p_amount);
  if v_amount <= 0 or v_amount > 0.25 then
    raise exception 'invalid reservation amount';
  end if;
  if p_ttl_seconds is null or p_ttl_seconds < 30 or p_ttl_seconds > 900 then
    raise exception 'invalid reservation ttl';
  end if;

  select r.teacher_id into v_owner
    from public.main_agent_runs r
   where r.id = p_run_id and r.teacher_id = p_teacher_id and r.status = 'running';
  if v_owner is null then raise exception 'run not owned or not running'; end if;

  -- LOCK ORDER: budget first, reservation second.
  select spent_usd, reserved_usd into v_spent, v_reserved
    from public.main_agent_budget where id = true for update;
  if v_spent is null then raise exception 'budget unavailable'; end if;
  if exists (select 1 from public.main_agent_budget where id = true and frozen) then
    raise exception 'budget frozen';
  end if;

  select * into v_existing
    from public.main_agent_budget_reservations
   where attempt_key = p_attempt_key for update;

  if v_existing.id is not null then
    if v_existing.run_id is distinct from p_run_id
       or v_existing.teacher_id is distinct from p_teacher_id
       or v_existing.amount_usd <> v_amount
       or v_existing.model <> p_model then
      raise exception 'idempotency conflict';
    end if;
    if v_existing.status in ('released','expired') then
      raise exception 'reservation already closed';
    end if;
    return query select v_existing.id, v_existing.amount_usd, v_existing.status,
                          v_existing.expires_at, v_existing.overage_usd, false;
    return;
  end if;

  if v_spent + v_reserved + v_amount > 1.0 then
    raise exception 'global hard cap exceeded';
  end if;
  if v_spent + v_reserved + v_amount > 0.70 then
    raise exception 'internal target exhausted';
  end if;

  insert into public.main_agent_run_budgets(run_id, teacher_id)
  values (p_run_id, p_teacher_id)
  on conflict (run_id) do nothing;

  select settled_usd, reserved_usd into v_run_settled, v_run_reserved
    from public.main_agent_run_budgets
   where run_id = p_run_id for update;

  if v_run_settled is null then
    raise exception 'run budget unavailable';
  end if;
  if v_run_settled + v_run_reserved + v_amount > 0.25 then
    raise exception 'run budget exceeded';
  end if;

  insert into public.main_agent_budget_reservations
    (attempt_key, run_id, teacher_id, model, amount_usd, expires_at)
  values
    (p_attempt_key, p_run_id, p_teacher_id, p_model, v_amount,
     now() + make_interval(secs => p_ttl_seconds))
  returning * into v_new;

  update public.main_agent_budget
     set reserved_usd = reserved_usd + v_amount, updated_at = now()
   where id = true;

  update public.main_agent_run_budgets
     set reserved_usd = reserved_usd + v_amount, updated_at = now()
   where run_id = p_run_id;
  get diagnostics v_rows = row_count;
  if v_rows <> 1 then
    raise exception 'run budget reservation update failed';
  end if;

  insert into public.main_agent_budget_audit
    (run_id, teacher_id, reservation_id, event_type, amount_usd, spent_after, reserved_after)
  values
    (p_run_id, p_teacher_id, v_new.id, 'reserved', v_amount,
     v_spent, v_reserved + v_amount);

  return query select v_new.id, v_new.amount_usd, v_new.status,
                        v_new.expires_at, v_new.overage_usd, true;
end; $$;

-- A reservation is not authorization to call the provider. Only this atomic
-- claim may transition reserved -> dispatched, and only one caller can win.
create or replace function public.main_agent_claim_dispatch(
  p_reservation_id uuid,
  p_teacher_id uuid,
  p_run_id uuid
) returns table (claimed boolean, claim_token uuid)
language plpgsql security definer set search_path = '' as $$
declare
  v_spent numeric;
  v_reserved numeric;
  v_res public.main_agent_budget_reservations%rowtype;
  v_token uuid;
  v_rows integer := 0;
begin
  -- LOCK ORDER: budget first, reservation second.
  select spent_usd, reserved_usd into v_spent, v_reserved
    from public.main_agent_budget where id = true for update;
  if v_spent is null then raise exception 'budget unavailable'; end if;
  if exists (select 1 from public.main_agent_budget where id = true and frozen) then
    return query select false, null::uuid;
    return;
  end if;

  if not exists (
    select 1 from public.main_agent_runs
     where id = p_run_id and teacher_id = p_teacher_id and status = 'running'
  ) then
    return query select false, null::uuid;
    return;
  end if;

  select * into v_res
    from public.main_agent_budget_reservations
   where id = p_reservation_id
     and teacher_id = p_teacher_id
     and run_id = p_run_id
   for update;

  if v_res.id is null
     or v_res.status <> 'reserved'
     or v_res.dispatched_at is not null
     or v_res.expires_at <= now() then
    return query select false, null::uuid;
    return;
  end if;

  v_token := gen_random_uuid();

  insert into public.main_agent_dispatch_claims
    (reservation_id, run_id, teacher_id, claim_token)
  values
    (p_reservation_id, p_run_id, p_teacher_id, v_token);

  update public.main_agent_budget_reservations
     set status = 'dispatched',
         dispatched_at = now()
   where id = p_reservation_id
     and status = 'reserved'
     and dispatched_at is null;

  get diagnostics v_rows = row_count;
  if v_rows <> 1 then
    raise exception 'dispatch claim lost a race';
  end if;

  insert into public.main_agent_budget_audit
    (run_id, teacher_id, reservation_id, event_type, amount_usd, spent_after, reserved_after)
  values
    (v_res.run_id, p_teacher_id, p_reservation_id, 'dispatched',
     v_res.amount_usd, v_spent, v_reserved);

  return query select true, v_token;
end; $$;
alter function public.main_agent_claim_dispatch(uuid,uuid,uuid) owner to postgres;

-- Settlement returns a result instead of raising after a conflict. This makes
-- conflict freeze/audit durable in the same transaction.
create or replace function public.main_agent_settle_budget(
  p_reservation_id uuid,
  p_teacher_id uuid,
  p_claim_token uuid,
  p_outcome text,
  p_actual_cost numeric,
  p_input_tokens integer,
  p_output_tokens integer
) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_res public.main_agent_budget_reservations%rowtype;
  v_claim public.main_agent_dispatch_claims%rowtype;
  v_usage public.main_agent_usage%rowtype;
  v_spent numeric;
  v_reserved numeric;
  v_charge numeric;
  v_overage numeric;
  v_actual numeric;
  v_rows integer := 0;
  v_run_rows integer := 0;
begin
  if p_outcome not in ('succeeded','ambiguous') then
    raise exception 'invalid outcome';
  end if;
  if p_claim_token is null then raise exception 'dispatch claim token required'; end if;
  if p_actual_cost is null then raise exception 'invalid actual cost'; end if;
  v_actual := public.main_agent_money(p_actual_cost);
  if v_actual < 0 or v_actual > 1 then
    raise exception 'invalid actual cost';
  end if;
  if p_input_tokens is null or p_input_tokens < 0 or p_input_tokens > 1000000
     or p_output_tokens is null or p_output_tokens < 0 or p_output_tokens > 1000000 then
    raise exception 'invalid token usage';
  end if;

  -- LOCK ORDER: budget first, reservation second, claim third.
  select spent_usd, reserved_usd into v_spent, v_reserved
    from public.main_agent_budget where id = true for update;
  if v_spent is null then raise exception 'budget unavailable'; end if;

  select * into v_res
    from public.main_agent_budget_reservations
   where id = p_reservation_id and teacher_id = p_teacher_id
   for update;

  if v_res.id is null then
    raise exception 'reservation not found';
  end if;

  select * into v_claim
    from public.main_agent_dispatch_claims
   where reservation_id = p_reservation_id
     and claim_token = p_claim_token
     and teacher_id = p_teacher_id
     and run_id = v_res.run_id
   for update;

  if v_claim.reservation_id is null then
    raise exception 'dispatch claim required';
  end if;

  select * into v_usage
    from public.main_agent_usage
   where reservation_id = p_reservation_id;

  -- Exact replay of a completed successful settlement.
  if v_res.status = 'settled' and v_usage.id is not null
     and p_outcome = 'succeeded'
     and v_usage.cost_usd = v_actual
     and v_usage.input_tokens = p_input_tokens
     and v_usage.output_tokens = p_output_tokens then
    return 'duplicate';
  end if;

  -- Exact replay of an ambiguous settlement keeps the reservation and returns
  -- without freezing or duplicating audit records.
  if v_res.status = 'ambiguous'
     and v_res.outcome = 'ambiguous'
     and coalesce(v_res.actual_cost_usd, 0) = v_actual
     and p_outcome = 'ambiguous' then
    return 'duplicate';
  end if;

  -- Only a dispatched reservation with a valid claim token may settle.
  if v_res.status <> 'dispatched' or v_usage.id is not null then
    update public.main_agent_budget
       set frozen = true,
           freeze_reason = 'settlement conflict',
           updated_at = now()
     where id = true;

    insert into public.main_agent_budget_audit
      (run_id, teacher_id, reservation_id, event_type, amount_usd, spent_after, reserved_after, detail)
    values
      (v_res.run_id, p_teacher_id, p_reservation_id, 'conflict',
       v_res.amount_usd, v_spent, v_reserved,
       'reservation=' || v_res.status || '; usage=' || case when v_usage.id is null then 'none' else 'present' end);
    return 'conflict_frozen';
  end if;

  if p_outcome = 'ambiguous' then
    update public.main_agent_budget_reservations
       set status='ambiguous', actual_cost_usd=v_actual,
           outcome='ambiguous', settled_at=now()
     where id=p_reservation_id;
    insert into public.main_agent_budget_audit
      (run_id,teacher_id,reservation_id,event_type,amount_usd,spent_after,reserved_after,detail)
    values
      (v_res.run_id,p_teacher_id,p_reservation_id,'ambiguous',
       v_res.amount_usd,v_spent,v_reserved,'reservation retained');
    return 'ambiguous';
  end if;

  v_charge := v_actual;
  v_overage := greatest(v_charge - v_res.amount_usd, 0);

  update public.main_agent_budget
     set reserved_usd=reserved_usd-v_res.amount_usd,
         spent_usd=spent_usd+v_charge,
         frozen=frozen or (v_overage > 0) or (spent_usd+v_charge > 1.0),
         freeze_reason=case
           when v_overage > 0 then 'reservation overage'
           when spent_usd+v_charge > 1.0 then 'global hard cap exceeded'
           else freeze_reason end,
         updated_at=now()
   where id=true;

  if v_res.run_id is not null then
    update public.main_agent_run_budgets
       set settled_usd = settled_usd + v_charge,
           reserved_usd = reserved_usd - v_res.amount_usd,
           updated_at = now()
     where run_id = v_res.run_id;
    get diagnostics v_run_rows = row_count;
    if v_run_rows <> 1 then
      raise exception 'run budget settlement update failed';
    end if;
  end if;

  update public.main_agent_dispatch_claims
     set settled_at = now()
   where reservation_id = p_reservation_id
     and claim_token = p_claim_token;

  insert into public.main_agent_usage
    (run_id,teacher_id,model,input_tokens,output_tokens,cost_usd,reservation_id)
  values
    (v_res.run_id,p_teacher_id,v_res.model,p_input_tokens,p_output_tokens,v_charge,p_reservation_id);
  get diagnostics v_rows = row_count;
  if v_rows <> 1 then raise exception 'usage insert failed'; end if;

  update public.main_agent_budget_reservations
     set status='settled', actual_cost_usd=v_charge, overage_usd=v_overage,
         outcome='succeeded', settled_at=now()
   where id=p_reservation_id;

  insert into public.main_agent_budget_audit
    (run_id,teacher_id,reservation_id,event_type,amount_usd,spent_after,reserved_after,detail)
  values
    (v_res.run_id,p_teacher_id,p_reservation_id,'settled',v_charge,
     v_spent+v_charge,v_reserved-v_res.amount_usd,
     case when v_overage > 0 then 'actual exceeded reservation' else '' end);

  if v_overage > 0 then
    insert into public.main_agent_budget_audit
      (run_id,teacher_id,reservation_id,event_type,amount_usd,spent_after,reserved_after,detail)
    values
      (v_res.run_id,p_teacher_id,p_reservation_id,'overage',v_overage,
       v_spent+v_charge,v_reserved-v_res.amount_usd,
       'budget frozen; trusted review required');
  end if;

  return 'settled';
end; $$;

-- Pre-dispatch definite failure. This is the only failure path that releases a
-- reservation, and it can never touch a dispatched reservation.
create or replace function public.main_agent_release_budget(
  p_reservation_id uuid,
  p_teacher_id uuid,
  p_run_id uuid
) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_res public.main_agent_budget_reservations%rowtype;
  v_spent numeric;
  v_reserved numeric;
  v_run_rows integer := 0;
begin
  select spent_usd, reserved_usd into v_spent, v_reserved
    from public.main_agent_budget where id = true for update;
  if v_spent is null then raise exception 'budget unavailable'; end if;

  select * into v_res
    from public.main_agent_budget_reservations
   where id = p_reservation_id
     and teacher_id = p_teacher_id
     and run_id = p_run_id
   for update;

  if v_res.id is null then raise exception 'reservation not found'; end if;
  if v_res.status = 'released' and v_res.outcome = 'failed' then
    return 'duplicate';
  end if;
  if v_res.status <> 'reserved' or v_res.dispatched_at is not null then
    raise exception 'pre-dispatch release requires a reserved reservation';
  end if;

  update public.main_agent_budget
     set reserved_usd = reserved_usd - v_res.amount_usd, updated_at = now()
   where id = true;
  if v_res.run_id is not null then
    update public.main_agent_run_budgets
       set reserved_usd = reserved_usd - v_res.amount_usd, updated_at = now()
     where run_id = v_res.run_id;
    get diagnostics v_run_rows = row_count;
    if v_run_rows <> 1 then
      raise exception 'run budget release update failed';
    end if;
  end if;
  update public.main_agent_budget_reservations
     set status='released', actual_cost_usd=0, outcome='failed', settled_at=now()
   where id=p_reservation_id;

  insert into public.main_agent_budget_audit
    (run_id,teacher_id,reservation_id,event_type,amount_usd,spent_after,reserved_after)
  values
    (v_res.run_id,p_teacher_id,p_reservation_id,'released',
     v_res.amount_usd,v_spent,v_reserved-v_res.amount_usd);
  return 'released';
end; $$;
alter function public.main_agent_release_budget(uuid,uuid,uuid) owner to postgres;

create or replace function public.main_agent_expire_reservations(
  p_limit integer default 100
) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_count integer := 0;
  v_res public.main_agent_budget_reservations%rowtype;
  v_spent numeric;
  v_reserved numeric;
begin
  if p_limit is null or p_limit < 1 or p_limit > 1000 then
    raise exception 'invalid expiry limit';
  end if;

  -- LOCK ORDER: budget first, then deterministic reservation batch.
  select spent_usd,reserved_usd into v_spent,v_reserved
    from public.main_agent_budget where id=true for update;
  if v_spent is null then raise exception 'budget unavailable'; end if;

  for v_res in
    select * from public.main_agent_budget_reservations
     where status='reserved' and expires_at <= now()
     order by expires_at, id
     for update skip locked
     limit p_limit
  loop
    update public.main_agent_budget_reservations
       set status='expired', outcome='expired', expired_at=now(), settled_at=null
     where id=v_res.id;

    insert into public.main_agent_budget_audit
      (run_id,teacher_id,reservation_id,event_type,amount_usd,spent_after,reserved_after,detail)
    values
      (v_res.run_id,v_res.teacher_id,v_res.id,'expired',v_res.amount_usd,
       v_spent,v_reserved,'reservation retained; no automatic refund');

    v_count := v_count + 1;
  end loop;
  return v_count;
end; $$;

create or replace function public.main_agent_reconcile_from_provider_usage(
  p_reservation_id uuid,
  p_provider_usage_id uuid
) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_res public.main_agent_budget_reservations%rowtype;
  v_provider public.main_agent_provider_usage%rowtype;
  v_usage public.main_agent_usage%rowtype;
  v_spent numeric;
  v_reserved numeric;
  v_overage numeric;
  v_reported numeric;
  v_rows integer := 0;
  v_run_rows integer := 0;
begin
  -- LOCK ORDER: budget first, reservation second, provider record read-only.
  select spent_usd,reserved_usd into v_spent,v_reserved
    from public.main_agent_budget where id=true for update;
  if v_spent is null then raise exception 'budget unavailable'; end if;

  select * into v_res
    from public.main_agent_budget_reservations
   where id=p_reservation_id for update;
  if v_res.id is null then raise exception 'reservation not found'; end if;

  select * into v_provider
    from public.main_agent_provider_usage
   where id=p_provider_usage_id and reservation_id=p_reservation_id;
  if v_provider.id is null then raise exception 'trusted provider usage not found'; end if;
  v_reported := public.main_agent_money(v_provider.reported_cost_usd);
  if v_reported < 0 or v_reported > 1 then raise exception 'invalid provider cost'; end if;

  select * into v_usage
    from public.main_agent_usage
   where reservation_id=p_reservation_id;

  -- Exact duplicate reconciliation is a no-op and does not duplicate audit/usage.
  if v_res.status = 'settled' and v_usage.id is not null
     and v_usage.cost_usd = v_reported
     and v_usage.input_tokens = v_provider.input_tokens
     and v_usage.output_tokens = v_provider.output_tokens then
    return 'duplicate';
  end if;

  if v_res.status not in ('ambiguous','expired','reserved','dispatched') or v_usage.id is not null then
    update public.main_agent_budget
       set frozen=true, freeze_reason='reconciliation conflict', updated_at=now()
     where id=true;
    insert into public.main_agent_budget_audit
      (run_id,teacher_id,reservation_id,event_type,amount_usd,spent_after,reserved_after,detail)
    values
      (v_res.run_id,v_res.teacher_id,v_res.id,'conflict',v_res.amount_usd,
       v_spent,v_reserved,'reconciliation conflict; reservation=' || v_res.status);
    return 'conflict_frozen';
  end if;

  v_overage := greatest(v_reported - v_res.amount_usd, 0);

  update public.main_agent_budget
     set reserved_usd=reserved_usd-v_res.amount_usd,
         spent_usd=spent_usd+v_reported,
         frozen=frozen or (v_overage > 0) or (spent_usd+v_reported > 1.0),
         freeze_reason=case
           when v_overage > 0 then 'reconciliation overage'
           when spent_usd+v_reported > 1.0 then 'global hard cap exceeded'
           else freeze_reason end,
         updated_at=now()
   where id=true;

  if v_res.run_id is not null then
    update public.main_agent_run_budgets
       set settled_usd = settled_usd + v_reported,
           reserved_usd = reserved_usd - v_res.amount_usd,
           updated_at = now()
     where run_id = v_res.run_id;
    get diagnostics v_run_rows = row_count;
    if v_run_rows <> 1 then
      raise exception 'run budget reconciliation update failed';
    end if;
  end if;

  update public.main_agent_dispatch_claims
     set settled_at = now()
   where reservation_id = p_reservation_id;

  insert into public.main_agent_usage
    (run_id,teacher_id,model,input_tokens,output_tokens,cost_usd,reservation_id)
  values
    (v_res.run_id,v_res.teacher_id,v_res.model,
     v_provider.input_tokens,v_provider.output_tokens,
     v_reported,p_reservation_id);
  get diagnostics v_rows = row_count;
  if v_rows <> 1 then raise exception 'reconciliation usage insert failed'; end if;

  update public.main_agent_budget_reservations
     set status='settled', actual_cost_usd=v_reported,
         overage_usd=v_overage, outcome='reconciled', settled_at=now()
   where id=p_reservation_id;

  insert into public.main_agent_budget_audit
    (run_id,teacher_id,reservation_id,event_type,amount_usd,spent_after,reserved_after,detail)
  values
    (v_res.run_id,v_res.teacher_id,v_res.id,'reconciled',
     v_reported,v_spent+v_reported,
     v_reserved-v_res.amount_usd,'provider usage ' || v_provider.provider_request_id);

  if v_overage > 0 then
    insert into public.main_agent_budget_audit
      (run_id,teacher_id,reservation_id,event_type,amount_usd,spent_after,reserved_after,detail)
    values
      (v_res.run_id,v_res.teacher_id,v_res.id,'overage',v_overage,
       v_spent+v_reported,v_reserved-v_res.amount_usd,
       'reconciliation overage; budget frozen');
  end if;

  return 'settled';
end; $$;

alter function public.main_agent_reserve_budget(text,uuid,uuid,text,numeric,integer) owner to postgres;
alter function public.main_agent_claim_dispatch(uuid,uuid,uuid) owner to postgres;
alter function public.main_agent_settle_budget(uuid,uuid,uuid,text,numeric,integer,integer) owner to postgres;
alter function public.main_agent_release_budget(uuid,uuid,uuid) owner to postgres;
alter function public.main_agent_expire_reservations(integer) owner to postgres;
alter function public.main_agent_reconcile_from_provider_usage(uuid,uuid) owner to postgres;

revoke all on function public.main_agent_reserve_budget(text,uuid,uuid,text,numeric,integer) from public, anon, authenticated;
revoke all on function public.main_agent_claim_dispatch(uuid,uuid,uuid) from public, anon, authenticated;
revoke all on function public.main_agent_settle_budget(uuid,uuid,uuid,text,numeric,integer,integer) from public, anon, authenticated;
revoke all on function public.main_agent_release_budget(uuid,uuid,uuid) from public, anon, authenticated;
revoke all on function public.main_agent_expire_reservations(integer) from public, anon, authenticated;
revoke all on function public.main_agent_reconcile_from_provider_usage(uuid,uuid) from public, anon, authenticated;

grant execute on function public.main_agent_reserve_budget(text,uuid,uuid,text,numeric,integer) to service_role;
grant execute on function public.main_agent_claim_dispatch(uuid,uuid,uuid) to service_role;
grant execute on function public.main_agent_settle_budget(uuid,uuid,uuid,text,numeric,integer,integer) to service_role;
grant execute on function public.main_agent_release_budget(uuid,uuid,uuid) to service_role;
grant execute on function public.main_agent_expire_reservations(integer) to service_role;
grant execute on function public.main_agent_reconcile_from_provider_usage(uuid,uuid) to service_role;

commit;


