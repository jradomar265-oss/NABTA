-- Phase 7 follow-up: enforce that a competition reversal references exactly one
-- matching original credit. This closes the direct-SQL amount-mismatch gap found
-- by the final integrity review.
--
-- Additive only. No historical XP or award is changed.

create or replace function public.xp_transactions_reversal_guard()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_credit public.xp_transactions;
begin
  if new.source_type <> 'competition_award_reversal' then
    return new;
  end if;

  if new.reversal_of is null then
    raise exception 'competition reversal requires an original credit';
  end if;

  select t.* into v_credit
    from public.xp_transactions t
   where t.id = new.reversal_of
   for share;

  if not found then
    raise exception 'competition reversal original credit not found';
  end if;

  if v_credit.source_type <> 'competition_award'
     or v_credit.entry_type <> 'credit'
     or v_credit.reversal_of is not null then
    raise exception 'competition reversal must reference an original credit';
  end if;

  if new.student_id <> v_credit.student_id
     or new.competition_award_id is distinct from v_credit.competition_award_id
     or new.source_id <> v_credit.source_id
     or new.amount <> v_credit.amount then
    raise exception 'competition reversal does not match its original credit';
  end if;

  if exists (
    select 1
      from public.xp_transactions t
     where t.reversal_of = v_credit.id
       and t.id <> new.id
  ) then
    raise exception 'original credit is already reversed';
  end if;

  return new;
end $$;

drop trigger if exists xp_transactions_reversal_guard_trg on public.xp_transactions;
create trigger xp_transactions_reversal_guard_trg
before insert on public.xp_transactions
for each row execute function public.xp_transactions_reversal_guard();
