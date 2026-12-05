-- Phase 11 hardening: several SECURITY DEFINER write functions (competitions,
-- awards, settlement, shop toggle, interventions) authorize on
-- classrooms.teacher_id only. Rather than rewriting each one, guard the tables
-- they write. The guard fires only when the caller IS the classroom teacher of a
-- school classroom and no longer holds an active staff role in that school.
-- Students, service jobs, other callers and standalone classrooms are unaffected.
begin;

create or replace function public.guard_inactive_school_teacher_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_classroom uuid;
begin
  if (select auth.uid()) is null then
    return new;
  end if;

  if tg_table_name = 'competition_awards' then
    select c.classroom_id into v_classroom
      from public.competitions c where c.id = new.competition_id;
  elsif tg_table_name = 'xp_transactions' then
    if new.competition_award_id is null then
      return new;
    end if;
    select c.classroom_id into v_classroom
      from public.competition_awards a
      join public.competitions c on c.id = a.competition_id
     where a.id = new.competition_award_id;
  else
    v_classroom := new.classroom_id;
  end if;

  if exists (
    select 1 from public.classrooms c
     where c.id = v_classroom
       and c.school_id is not null
       and c.teacher_id = (select auth.uid())
       and not public.has_active_school_role(c.school_id, array['owner', 'admin', 'teacher'])
  ) then
    raise exception 'active school membership required';
  end if;

  return new;
end;
$$;
alter function public.guard_inactive_school_teacher_write() owner to postgres;
revoke all on function public.guard_inactive_school_teacher_write()
  from public, anon, authenticated, service_role;

create trigger competitions_guard_inactive_teacher
before insert or update on public.competitions
for each row execute function public.guard_inactive_school_teacher_write();

create trigger competition_awards_guard_inactive_teacher
before insert or update on public.competition_awards
for each row execute function public.guard_inactive_school_teacher_write();

create trigger xp_transactions_guard_inactive_teacher
before insert on public.xp_transactions
for each row execute function public.guard_inactive_school_teacher_write();

create trigger classroom_shop_settings_guard_inactive_teacher
before insert or update on public.classroom_shop_settings
for each row execute function public.guard_inactive_school_teacher_write();

create trigger interventions_guard_inactive_teacher
before insert or update on public.interventions
for each row execute function public.guard_inactive_school_teacher_write();

commit;
