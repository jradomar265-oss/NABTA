-- Phase 8 schema-only follow-up: avoid requiring USAGE on the auth schema for the
-- controlled economy owner. Actor identity is read from the Supabase JWT claims GUC.
create or replace function public.economy_actor_id()
returns uuid
language sql
stable
set search_path = ''
as $$
  select (
    nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'
  )::uuid;
$$;

revoke all on function public.economy_actor_id() from public, anon, authenticated, service_role;
grant execute on function public.economy_actor_id() to nabta_economy_controls;

-- Re-create the three functions that previously called auth.uid() directly.
create or replace function public.validate_event_credit()
returns trigger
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
    if not exists (
      select 1 from public.economy_admin_users a
      where a.user_id = public.economy_actor_id()
    ) then
      raise exception 'admin adjustment is not authorized';
    end if;
  end if;
  return new;
end; $$;
alter function public.validate_event_credit() owner to nabta_economy_controls;
revoke all on function public.validate_event_credit() from public, anon, authenticated, service_role;

create or replace function public.set_classroom_shop_enabled(
  p_classroom_id uuid, p_enabled boolean
) returns void
language plpgsql security definer set search_path='' as $$
declare v_teacher uuid := public.economy_actor_id();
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

create or replace function public.purchase_shop_item(p_item_id uuid, p_idempotency_key text)
returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  v_student uuid := public.economy_actor_id();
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
