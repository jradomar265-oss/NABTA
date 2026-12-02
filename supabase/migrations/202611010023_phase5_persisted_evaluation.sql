-- Phase 5 P5-5 — persist the application-computed FollowUpEvaluationV1.
-- The comparison logic lives in src/lib/learning/comparability.ts and
-- src/lib/learning/compare.ts; this RPC only validates ownership/snapshots and
-- writes the immutable evaluation payload atomically.

create or replace function public.save_intervention_evaluation(
  p_intervention uuid,
  p_evaluation jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_i record;
  v_student uuid;
  v_baseline uuid;
  v_followup uuid;
  v_evidence jsonb;
  v_id uuid;
  v_limitations text[];
begin
  select i.id, i.teacher_id, i.classroom_id, i.lesson_id, i.scope, i.student_id,
         i.status, i.practice_assessment_id, i.follow_up_assessment_id
    into v_i
    from public.interventions i
   where i.id = p_intervention;

  if v_i.id is null or v_i.teacher_id is distinct from auth.uid() then
    raise exception 'intervention not found';
  end if;
  if v_i.status not in ('assigned', 'completed', 'evaluated') then
    raise exception 'intervention is not assigned';
  end if;
  if p_evaluation is null or jsonb_typeof(p_evaluation) <> 'object' then
    raise exception 'evaluation payload is invalid';
  end if;
  if coalesce((p_evaluation ->> 'causalClaim')::boolean, true) <> false then
    raise exception 'evaluations must not make causal claims';
  end if;

  v_baseline := nullif(p_evaluation ->> 'baselineAssessmentId', '')::uuid;
  v_followup := nullif(p_evaluation ->> 'followupAssessmentId', '')::uuid;
  if v_baseline is null or v_followup is null then
    raise exception 'baseline and follow-up snapshot references are required';
  end if;
  if not exists (
    select 1 from public.assessments a
     where a.id = v_baseline and a.lesson_id = v_i.lesson_id and a.kind = 'challenge'
  ) then
    raise exception 'baseline assessment does not belong to the intervention lesson';
  end if;
  if v_followup is distinct from v_i.follow_up_assessment_id then
    raise exception 'follow-up assessment does not belong to this intervention';
  end if;
  if v_i.scope = 'student' then
    v_student := v_i.student_id;
  else
    v_student := null;
  end if;

  v_limitations := array(
    select jsonb_array_elements_text(coalesce(p_evaluation -> 'limitations', '[]'::jsonb))
  );
  v_evidence := p_evaluation || jsonb_build_object(
    'version', 'FollowUpEvaluationV1',
    'interventionId', p_intervention,
    'scope', v_i.scope,
    'studentId', v_student,
    'causalClaim', false
  );

  delete from public.intervention_evaluations
   where intervention_id = p_intervention
     and student_id is not distinct from v_student;

  insert into public.intervention_evaluations
    (intervention_id, teacher_id, classroom_id, scope, student_id,
     baseline_assessment_id, followup_assessment_id, baseline_attempts,
     followup_attempts, baseline_average, followup_average, delta,
     comparable, limitations, evidence)
  values
    (p_intervention, v_i.teacher_id, v_i.classroom_id, v_i.scope, v_student,
     v_baseline, v_followup,
     coalesce((p_evaluation ->> 'baselineAttempts')::integer, 0),
     coalesce((p_evaluation ->> 'followupAttempts')::integer, 0),
     nullif(p_evaluation ->> 'baselineAverage', '')::numeric,
     nullif(p_evaluation ->> 'followupAverage', '')::numeric,
     nullif(p_evaluation ->> 'delta', '')::numeric,
     coalesce((p_evaluation ->> 'comparable')::boolean, false),
     v_limitations, v_evidence)
  returning id into v_id;

  update public.interventions
     set status = 'evaluated', evaluated_at = now()
   where id = p_intervention;

  return v_id;
end $$;

revoke all on function public.save_intervention_evaluation(uuid, jsonb) from public, anon;
grant execute on function public.save_intervention_evaluation(uuid, jsonb) to authenticated;
comment on function public.save_intervention_evaluation(uuid, jsonb) is
  'Owner-only persistence of a deterministic FollowUpEvaluationV1 with no causal claim.';
