-- NABTA Phase 7 — canonical competition XP settlement.
--
-- Competition awards remain the entitlement/audit source. xp_transactions is the
-- canonical ledger. profiles.xp is a materialized balance.
--
-- This migration does not backfill any historical award and does not alter any
-- existing XP balance.

-- ---------------------------------------------------------------------------
-- 1. Ledger columns
-- ---------------------------------------------------------------------------
alter table public.xp_transactions
  add column entry_type text not null default 'credit',
  add column reversal_of uuid null,
  add column competition_award_id uuid null;

-- Existing assessment rows are credits with no competition association.
-- The default is retained because submit_challenge() writes assessment XP without
-- specifying entry_type.

alter table public.xp_transactions
  drop constraint xp_transactions_source_type_check;

alter table public.xp_transactions
  add constraint xp_transactions_source_type_check
  check (source_type in (
    'assessment',
    'competition_award',
    'competition_award_reversal'
  ));

alter table public.xp_transactions
  add constraint xp_transactions_entry_type_check
  check (entry_type in ('credit', 'debit'));

alter table public.xp_transactions
  add constraint xp_transactions_competition_shape_check
  check (
    (
      source_type = 'assessment'
      and entry_type = 'credit'
      and reversal_of is null
      and competition_award_id is null
    )
    or
    (
      source_type = 'competition_award'
      and entry_type = 'credit'
      and reversal_of is null
      and competition_award_id is not null
    )
    or
    (
      source_type = 'competition_award_reversal'
      and entry_type = 'debit'
      and reversal_of is not null
      and competition_award_id is not null
    )
  );

alter table public.xp_transactions
  add constraint xp_transactions_competition_source_id_check
  check (
    competition_award_id is null
    or source_id = competition_award_id
  );

-- ---------------------------------------------------------------------------
-- 2. Award eligibility
-- ---------------------------------------------------------------------------
alter table public.competition_awards
  add column settlement_eligible boolean not null default false;

-- Existing awards (including the five historical active awards) remain false.
-- Only newly-created XP awards are eligible. Marks awards are never eligible.

alter table public.competition_awards
  add constraint competition_awards_id_student_key
  unique (id, student_id);

-- ---------------------------------------------------------------------------
-- 3. Award association foreign keys
-- ---------------------------------------------------------------------------
-- Composite FK also proves that the ledger row's student matches the award.
alter table public.xp_transactions
  add constraint xp_transactions_competition_award_fkey
  foreign key (competition_award_id, student_id)
  references public.competition_awards(id, student_id)
  on delete restrict;

alter table public.xp_transactions
  add constraint xp_transactions_reversal_of_fkey
  foreign key (reversal_of)
  references public.xp_transactions(id)
  on delete restrict;

-- Reversal must point to a transaction for the same award and student.
alter table public.xp_transactions
  add constraint xp_transactions_id_award_student_key
  unique (id, competition_award_id, student_id);

alter table public.xp_transactions
  add constraint xp_transactions_reversal_link_fkey
  foreign key (reversal_of, competition_award_id, student_id)
  references public.xp_transactions(id, competition_award_id, student_id)
  on delete restrict;

-- ---------------------------------------------------------------------------
-- 4. Indexes
-- ---------------------------------------------------------------------------
create unique index xp_transactions_award_entry_key
  on public.xp_transactions (competition_award_id, entry_type)
  where competition_award_id is not null;

create unique index xp_transactions_reversal_of_key
  on public.xp_transactions (reversal_of)
  where reversal_of is not null;

create index xp_transactions_competition_award_idx
  on public.xp_transactions (competition_award_id)
  where competition_award_id is not null;

-- ---------------------------------------------------------------------------
-- 5. New awards are settlement eligible; historical awards are not.
-- ---------------------------------------------------------------------------
create or replace function public.award_competition_xp(
  p_competition_id uuid
) returns table (awarded_student_id uuid, award_kind text, inserted boolean)
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_c public.competitions;
  v_owner uuid;
  r record;
  v_ins boolean;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;

  select cl.teacher_id into v_owner
    from public.classrooms cl
    join public.competitions c on c.classroom_id = cl.id
   where c.id = p_competition_id
   for share of cl;
  if v_owner is distinct from v_uid then raise exception 'not authorized for this classroom'; end if;

  select c.* into v_c from public.competitions c where c.id = p_competition_id for update;
  if not found then raise exception 'competition not found'; end if;

  if v_c.status <> 'closed' or v_c.active_revision < 1 then
    raise exception 'competition must be closed with a completed revision';
  end if;
  if clock_timestamp() < v_c.closes_at then
    raise exception 'rewards unlock at the scheduled closing time (%)', v_c.closes_at;
  end if;
  if v_c.xp_reward <= 0 and v_c.participation_xp <= 0 then
    raise exception 'no XP reward configured';
  end if;

  for r in select * from public.competition_results
            where competition_id = p_competition_id and revision = v_c.active_revision
            order by ord
  loop
    if v_c.participation_xp > 0 then
      insert into public.competition_awards
        (competition_id, results_revision, student_id, kind, amount, is_winner, awarded_by, settlement_eligible)
      values (p_competition_id, v_c.active_revision, r.student_id, 'xp_participation',
              v_c.participation_xp, r.is_winner, v_uid, true)
      on conflict (competition_id, student_id, kind) where voided_at is null do nothing;
      v_ins := found;
      awarded_student_id := r.student_id; award_kind := 'xp_participation'; inserted := v_ins;
      return next;
    end if;

    if r.is_winner and v_c.xp_reward > 0 then
      insert into public.competition_awards
        (competition_id, results_revision, student_id, kind, amount, is_winner, awarded_by, settlement_eligible)
      values (p_competition_id, v_c.active_revision, r.student_id, 'xp_winner',
              v_c.xp_reward, true, v_uid, true)
      on conflict (competition_id, student_id, kind) where voided_at is null do nothing;
      v_ins := found;
      awarded_student_id := r.student_id; award_kind := 'xp_winner'; inserted := v_ins;
      return next;
    end if;
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 6. Settlement RPC
-- ---------------------------------------------------------------------------
create or replace function public.settle_competition_awards(
  p_competition_id uuid
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_c public.competitions;
  v_owner uuid;
  v_revision public.competition_result_revisions;
  v_award public.competition_awards;
  v_credit public.xp_transactions;
  v_profile public.profiles;
  v_students uuid[] := array[]::uuid[];
  v_student uuid;
  v_credit_count integer;
  v_debit_count integer;
  v_settled integer := 0;
  v_skipped integer := 0;
  v_net integer;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;

  -- Lock classroom and prove ownership before any competition state is read.
  select cl.teacher_id into v_owner
    from public.classrooms cl
    join public.competitions c on c.classroom_id = cl.id
   where c.id = p_competition_id
   for share of cl;
  if not found then raise exception 'competition not found'; end if;
  if v_owner is distinct from v_uid then raise exception 'not authorized for this classroom'; end if;

  select c.* into v_c
    from public.competitions c
   where c.id = p_competition_id
   for update;
  if not found then raise exception 'competition not found'; end if;
  if v_c.status <> 'closed' then raise exception 'competition must be closed'; end if;
  if v_c.active_revision < 1 then raise exception 'no completed revision exists'; end if;
  if clock_timestamp() < v_c.closes_at then
    raise exception 'rewards unlock at the scheduled closing time (%)', v_c.closes_at;
  end if;

  select r.* into v_revision
    from public.competition_result_revisions r
   where r.competition_id = p_competition_id
     and r.revision = v_c.active_revision
     and r.is_complete
   for share;
  if not found then raise exception 'active revision is not complete'; end if;

  -- Lock every eligible award deterministically before touching profiles.
  for v_award in
    select a.*
      from public.competition_awards a
     where a.competition_id = p_competition_id
       and a.results_revision = v_c.active_revision
       and a.voided_at is null
       and a.settlement_eligible
       and a.kind in ('xp_winner', 'xp_participation')
     order by a.student_id, a.id
     for update
  loop
    if not (v_award.student_id = any(v_students)) then
      v_students := array_append(v_students, v_award.student_id);
    end if;
  end loop;

  -- Sort students and lock their profiles in deterministic order.
  select array_agg(x order by x) into v_students
    from unnest(v_students) x;

  if v_students is not null then
    foreach v_student in array v_students loop
      select p.* into v_profile
        from public.profiles p
       where p.id = v_student
       for update;
      if not found then raise exception 'student profile not found'; end if;

      select coalesce(sum(case when entry_type = 'credit' then amount else -amount end), 0)::integer
        into v_net
        from public.xp_transactions
       where student_id = v_student;

      if v_net <> v_profile.xp then
        raise exception 'profile/ledger drift for student %', v_student;
      end if;
    end loop;
  end if;

  -- Preflight every award before any ledger insert or profile update.
  for v_award in
    select a.*
      from public.competition_awards a
     where a.competition_id = p_competition_id
       and a.results_revision = v_c.active_revision
       and a.voided_at is null
       and a.settlement_eligible
       and a.kind in ('xp_winner', 'xp_participation')
     order by a.student_id, a.id
     for update
  loop
    if v_award.amount is null
       or v_award.amount <= 0
       or v_award.amount > 500
       or v_award.amount <> trunc(v_award.amount) then
      raise exception 'invalid competition award amount for award %', v_award.id;
    end if;

    -- Any row with an award source ID but no association is corrupt.
    if exists (
      select 1 from public.xp_transactions t
       where t.source_id = v_award.id
         and t.source_type in ('competition_award', 'competition_award_reversal')
         and t.competition_award_id is null
    ) then
      raise exception 'unassociated competition ledger row for award %', v_award.id;
    end if;

    select
      count(*) filter (where entry_type = 'credit'),
      count(*) filter (where entry_type = 'debit')
      into v_credit_count, v_debit_count
      from public.xp_transactions
     where competition_award_id = v_award.id;

    if v_credit_count > 1 or v_debit_count > 1 then
      raise exception 'multiple competition ledger rows for award %', v_award.id;
    end if;

    if v_credit_count = 1 then
      select t.* into strict v_credit
        from public.xp_transactions t
       where t.competition_award_id = v_award.id
         and t.entry_type = 'credit'
       for update;
      if v_credit.student_id <> v_award.student_id
         or v_credit.source_id <> v_award.id
         or v_credit.source_type <> 'competition_award'
         or v_credit.reversal_of is not null
         or v_credit.amount <> v_award.amount then
        raise exception 'settlement credit does not match award %', v_award.id;
      end if;
      if v_debit_count > 0 then
        raise exception 'award % is already reversed', v_award.id;
      end if;
    elsif v_debit_count > 0 then
      raise exception 'orphan reversal for award %', v_award.id;
    end if;
  end loop;

  -- Apply settlement. Existing valid credits are idempotent retries.
  for v_award in
    select a.*
      from public.competition_awards a
     where a.competition_id = p_competition_id
       and a.results_revision = v_c.active_revision
       and a.voided_at is null
       and a.settlement_eligible
       and a.kind in ('xp_winner', 'xp_participation')
     order by a.student_id, a.id
  loop
    select count(*) into v_credit_count
      from public.xp_transactions
     where competition_award_id = v_award.id
       and entry_type = 'credit';

    if v_credit_count = 1 then
      v_skipped := v_skipped + 1;
      continue;
    end if;

    insert into public.xp_transactions (
      student_id, amount, reason, source_type, source_id,
      entry_type, reversal_of, competition_award_id
    ) values (
      v_award.student_id, v_award.amount::integer, 'Competition reward',
      'competition_award', v_award.id, 'credit', null, v_award.id
    )
    on conflict (student_id, source_type, source_id) do nothing;

    if found then
      v_settled := v_settled + 1;
      update public.profiles
         set xp = xp + v_award.amount::integer,
             level = public.level_for_xp(xp + v_award.amount::integer)
       where id = v_award.student_id;
    else
      -- A conflict appeared after preflight: only an exact valid credit is safe.
      select t.* into v_credit
        from public.xp_transactions t
       where t.student_id = v_award.student_id
         and t.source_type = 'competition_award'
         and t.source_id = v_award.id
         and t.entry_type = 'credit'
         and t.reversal_of is null
         and t.competition_award_id = v_award.id
       for update;
      if not found
         or v_credit.amount <> v_award.amount
         or exists (
           select 1 from public.xp_transactions d
            where d.reversal_of = v_credit.id
         ) then
        raise exception 'conflicting settlement credit for award %', v_award.id;
      end if;
      v_skipped := v_skipped + 1;
    end if;
  end loop;

  return jsonb_build_object(
    'settled', v_settled,
    'skipped', v_skipped
  );
end $$;

-- ---------------------------------------------------------------------------
-- 7. Void/reversal RPC
-- ---------------------------------------------------------------------------
create or replace function public.void_competition_award(
  p_award_id uuid,
  p_reason text
) returns void
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_a public.competition_awards;
  v_c public.competitions;
  v_owner uuid;
  v_credit public.xp_transactions;
  v_profile public.profiles;
  v_credit_count integer;
  v_debit_count integer;
  v_net integer;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;

  -- Classroom lock before competition, matching close/award/rebuild/settlement.
  select cl.teacher_id into v_owner
    from public.classrooms cl
    join public.competitions c on c.classroom_id = cl.id
    join public.competition_awards a on a.competition_id = c.id
   where a.id = p_award_id
   for share of cl;
  if not found then raise exception 'award not found'; end if;
  if v_owner is distinct from v_uid then raise exception 'not authorized for this classroom'; end if;

  select c.* into v_c
    from public.competitions c
   where c.id = (select competition_id from public.competition_awards where id = p_award_id)
   for update;
  if not found then raise exception 'award not found'; end if;

  select a.* into v_a
    from public.competition_awards a
   where a.id = p_award_id
   for update;
  if not found then raise exception 'award not found'; end if;
  if v_a.voided_at is not null then raise exception 'award is already voided'; end if;
  if p_reason is null or char_length(trim(p_reason)) < 5 then
    raise exception 'a reason is required to void an award';
  end if;

  -- Detect any ledger row associated with this award through either identity path.
  if exists (
    select 1 from public.xp_transactions t
     where t.source_id = v_a.id
       and t.source_type in ('competition_award', 'competition_award_reversal')
       and t.competition_award_id is null
  ) then
    raise exception 'unassociated competition ledger row for award %', v_a.id;
  end if;

  select
    count(*) filter (where entry_type = 'credit'),
    count(*) filter (where entry_type = 'debit')
    into v_credit_count, v_debit_count
    from public.xp_transactions
   where competition_award_id = v_a.id;

  if v_credit_count > 1 or v_debit_count > 1 then
    raise exception 'multiple competition ledger rows for award %', v_a.id;
  end if;

  if v_credit_count = 0 then
    if v_debit_count > 0 then
      raise exception 'orphan reversal for award %', v_a.id;
    end if;
    update public.competition_awards
       set voided_at = now(), voided_by = v_uid, void_reason = trim(p_reason)
     where id = p_award_id;
    return;
  end if;

  select t.* into strict v_credit
    from public.xp_transactions t
   where t.competition_award_id = v_a.id
     and t.source_type = 'competition_award'
     and t.source_id = v_a.id
     and t.student_id = v_a.student_id
     and t.entry_type = 'credit'
     and t.reversal_of is null
   for update;

  if v_credit.amount <> v_a.amount then
    raise exception 'settlement amount does not match award';
  end if;

  if exists (
    select 1 from public.xp_transactions t
     where t.reversal_of = v_credit.id
        or (t.source_type = 'competition_award_reversal' and t.source_id = v_a.id)
  ) then
    raise exception 'award is already reversed';
  end if;

  select p.* into v_profile
    from public.profiles p
   where p.id = v_a.student_id
   for update;
  if not found then raise exception 'student profile not found'; end if;

  select coalesce(sum(case when entry_type = 'credit' then amount else -amount end), 0)::integer
    into v_net
    from public.xp_transactions
   where student_id = v_a.student_id;

  if v_net <> v_profile.xp then
    raise exception 'profile/ledger drift prevents reversal';
  end if;
  if v_profile.xp < v_credit.amount then
    raise exception 'reversal would make profile XP negative';
  end if;

  insert into public.xp_transactions (
    student_id, amount, reason, source_type, source_id,
    entry_type, reversal_of, competition_award_id
  ) values (
    v_a.student_id, v_credit.amount, 'Competition reward reversed',
    'competition_award_reversal', v_a.id, 'debit', v_credit.id, v_a.id
  )
  on conflict (student_id, source_type, source_id) do nothing;

  if not found then
    raise exception 'award is already reversed';
  end if;

  update public.profiles
     set xp = xp - v_credit.amount,
         level = public.level_for_xp(xp - v_credit.amount)
   where id = v_a.student_id;

  update public.competition_awards
     set voided_at = now(), voided_by = v_uid, void_reason = trim(p_reason)
   where id = p_award_id;
end $$;

-- Read-only settlement status for the owning teacher or an affected student.
create or replace function public.competition_award_settlement_state(
  p_competition_id uuid
) returns table (award_id uuid, settled boolean, reversed boolean)
language plpgsql stable security definer set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_is_teacher boolean := false;
  v_is_member boolean := false;
begin
  if v_uid is null then return; end if;

  select exists (
    select 1 from public.classrooms cl
     join public.competitions c on c.classroom_id = cl.id
     where c.id = p_competition_id and cl.teacher_id = v_uid
  ) into v_is_teacher;

  select exists (
    select 1 from public.classroom_memberships m
     join public.competitions c on c.classroom_id = m.classroom_id
     where c.id = p_competition_id and m.student_id = v_uid
  ) into v_is_member;

  if not (v_is_teacher or v_is_member) then return; end if;

  return query
  select a.id,
         exists (
           select 1 from public.xp_transactions t
            where t.competition_award_id = a.id and t.entry_type = 'credit'
         ),
         exists (
           select 1 from public.xp_transactions t
            where t.competition_award_id = a.id and t.entry_type = 'debit'
         )
    from public.competition_awards a
   where a.competition_id = p_competition_id
     and (v_is_teacher or a.student_id = v_uid);
end $$;

revoke all on function public.competition_award_settlement_state(uuid) from public, anon;
grant execute on function public.competition_award_settlement_state(uuid) to authenticated, service_role;
revoke all on function public.settle_competition_awards(uuid) from public, anon;
grant execute on function public.settle_competition_awards(uuid) to authenticated, service_role;
