-- Phase 6 Step 4 — student-safe Phase 5 improvement projection.
-- Teacher-only intervention_evaluations remain protected; this function exposes
-- only the authenticated student's own comparable objective verdicts.

create or replace function public.student_improvement_signals()
returns table (
  objective_id uuid,
  comparable boolean,
  verdict text,
  delta_points numeric,
  evaluated_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select distinct on (signals.objective_id)
    signals.objective_id,
    true as comparable,
    signals.verdict,
    signals.delta_points,
    signals.evaluated_at
  from (
    select
      (objective ->> 'objectiveId')::uuid as objective_id,
      objective ->> 'verdict' as verdict,
      nullif(objective ->> 'deltaPoints', '')::numeric as delta_points,
      evaluation.created_at as evaluated_at
    from public.intervention_evaluations evaluation
    join public.interventions intervention on intervention.id = evaluation.intervention_id
    cross join lateral jsonb_array_elements(
      coalesce(evaluation.evidence -> 'objectives', '[]'::jsonb)
    ) objective
    where intervention.student_id = auth.uid()
      and evaluation.scope = 'student'
      and evaluation.comparable = true
      and objective ->> 'objectiveId' is not null
      and objective ->> 'verdict' in ('improved', 'lower', 'unchanged')
  ) signals
  order by signals.objective_id, signals.evaluated_at desc
$$;

revoke all on function public.student_improvement_signals() from public, anon;
grant execute on function public.student_improvement_signals() to authenticated;

comment on function public.student_improvement_signals() is
  'Student-safe projection of comparable Phase 5 objective verdicts for the authenticated student only.';
