-- Rollback for migration 050. Suspended school teachers regain these writes.
begin;

drop trigger if exists competitions_guard_inactive_teacher on public.competitions;
drop trigger if exists competition_awards_guard_inactive_teacher on public.competition_awards;
drop trigger if exists xp_transactions_guard_inactive_teacher on public.xp_transactions;
drop trigger if exists classroom_shop_settings_guard_inactive_teacher on public.classroom_shop_settings;
drop trigger if exists interventions_guard_inactive_teacher on public.interventions;
drop function if exists public.guard_inactive_school_teacher_write();

delete from supabase_migrations.schema_migrations
where version = '202611010050';

commit;
