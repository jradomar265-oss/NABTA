-- Undo 066. Schools over their plan go back to "no new additions" only, with no time limit.
begin;

drop trigger if exists lesson_assignments_within_plan on public.lesson_assignments;
drop trigger if exists lesson_assignments_within_plan_reopen on public.lesson_assignments; -- added by 071
drop trigger if exists learning_analyses_within_plan on public.learning_analyses;
drop trigger if exists interventions_within_plan on public.interventions;
drop trigger if exists main_agent_runs_within_plan on public.main_agent_runs;
drop trigger if exists classrooms_usage_changed on public.classrooms;
drop trigger if exists school_memberships_usage_changed on public.school_memberships;
drop trigger if exists school_class_teachers_usage_changed on public.school_class_teachers;
drop trigger if exists school_enrollments_usage_changed on public.school_enrollments;
drop trigger if exists school_plans_note_overage on public.school_plans;

drop function if exists public.my_school_restrictions();
drop function if exists public.school_plan_status(uuid, text);
drop function if exists public.enforce_school_within_plan();
drop function if exists public.school_restricted_from(uuid);
drop function if exists public.school_usage_changed();
drop function if exists public.school_refresh_overage(uuid);
drop function if exists public.school_plans_note_overage();
drop function if exists public.school_usage_against(uuid, text);
drop function if exists public.billing_overage_grace_days();

alter table public.school_plans drop column if exists over_limit_since;

commit;
