-- Phase 5 migration 021 verification — schema/security surface only.
-- Read-only. Run after migration 021 is applied.
\set ON_ERROR_STOP on
\pset pager off

do $$
declare
  v_missing text[] := array[]::text[];
begin
  if not exists (select 1 from information_schema.columns where table_schema='public' and table_name='assessments' and column_name='intervention_id') then
    v_missing := v_missing || 'assessments.intervention_id';
  end if;
  if not exists (select 1 from information_schema.columns where table_schema='public' and table_name='interventions' and column_name='plan') then
    v_missing := v_missing || 'interventions.plan';
  end if;
  if not exists (select 1 from information_schema.columns where table_schema='public' and table_name='interventions' and column_name='reviewed_at') then
    v_missing := v_missing || 'interventions.reviewed_at';
  end if;
  if to_regclass('public.intervention_evaluations') is null then
    v_missing := v_missing || 'intervention_evaluations';
  end if;
  if to_regprocedure('public.student_can_access_activity(uuid)') is null then
    v_missing := v_missing || 'student_can_access_activity';
  end if;
  if to_regprocedure('public.practice_completed(uuid)') is null then
    v_missing := v_missing || 'practice_completed';
  end if;
  if to_regprocedure('public.assign_intervention(uuid)') is null then
    v_missing := v_missing || 'assign_intervention';
  end if;
  if to_regprocedure('public.evaluate_intervention(uuid)') is null then
    v_missing := v_missing || 'evaluate_intervention';
  end if;
  if not exists (select 1 from pg_trigger where tgname='intervention_submission_guard_trg' and not tgisinternal) then
    v_missing := v_missing || 'intervention_submission_guard_trg';
  end if;
  if not exists (select 1 from pg_trigger where tgname='intervention_review_guard_trg' and not tgisinternal) then
    v_missing := v_missing || 'intervention_review_guard_trg';
  end if;
  if not exists (select 1 from pg_trigger where tgname='intervention_assessment_publish_guard_trg' and not tgisinternal) then
    v_missing := v_missing || 'intervention_assessment_publish_guard_trg';
  end if;
  if exists (select 1 from public.assessments where kind in ('practice','follow_up') and intervention_id is null) then
    v_missing := v_missing || 'unowned intervention assessments';
  end if;
  if exists (select 1 from public.assessments where kind='challenge' and intervention_id is not null) then
    v_missing := v_missing || 'challenge ownership';
  end if;
  if array_length(v_missing,1) > 0 then
    raise exception 'Phase 5 schema verification failed: %', array_to_string(v_missing, ', ');
  end if;
  raise notice 'PHASE5_SCHEMA|PASS|migration 021 surface present';
end $$;

select 'PHASE5_SCHEMA|PASS' as result;
