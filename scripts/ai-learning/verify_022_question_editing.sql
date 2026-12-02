-- Phase 5 migration 022 verification — question editing and invalidation surface.
\set ON_ERROR_STOP on
\pset pager off
do $$
declare
  v_missing text[] := array[]::text[];
begin
  if to_regprocedure('public.save_intervention_questions(uuid,jsonb)') is null then
    v_missing := v_missing || 'save_intervention_questions';
  end if;
  if not exists (select 1 from pg_trigger where tgname='intervention_question_edit_guard_trg' and not tgisinternal) then
    v_missing := v_missing || 'intervention_question_edit_guard_trg';
  end if;
  if not exists (select 1 from pg_trigger where tgname='intervention_answer_key_edit_guard_trg' and not tgisinternal) then
    v_missing := v_missing || 'intervention_answer_key_edit_guard_trg';
  end if;
  if array_length(v_missing,1) > 0 then
    raise exception 'Phase 5 question-editing verification failed: %', array_to_string(v_missing, ', ');
  end if;
  raise notice 'PHASE5_EDITING|PASS|migration 022 surface present';
end $$;
select 'PHASE5_EDITING|PASS' as result;
