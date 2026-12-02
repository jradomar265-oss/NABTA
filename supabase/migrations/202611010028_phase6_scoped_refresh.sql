-- Phase 6 Step 4 — allow a refresh to be scoped to one authorized classroom.
-- A scoped refresh must not supersede active recommendations in other classrooms.

drop function public.refresh_learning_recommendations(jsonb, text);

create or replace function public.refresh_learning_recommendations(
  p_recommendations jsonb,
  p_authorization text,
  p_classroom_id uuid default null
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_item jsonb;
  v_count integer := 0;
  v_assessment uuid;
  v_classroom uuid;
  v_lesson uuid;
  v_objective uuid;
  v_source text;
  v_rationale text;
  v_evidence jsonb;
  v_evidence_state text;
  v_comparable boolean;
  v_existing uuid;
  v_recent_dismissal boolean;
begin
  if v_uid is null then
    raise exception 'Authentication required.';
  end if;
  if not public.learning_recommendation_authorization_valid(p_authorization, v_uid, 'refresh') then
    raise exception 'Recommendation refresh requires trusted server authorization.';
  end if;
  if p_classroom_id is not null and not public.is_classroom_member(p_classroom_id) then
    raise exception 'Classroom is not available to this student.';
  end if;
  if p_recommendations is null or jsonb_typeof(p_recommendations) <> 'array' then
    raise exception 'Recommendations must be a JSON array.';
  end if;
  if jsonb_array_length(p_recommendations) > 3 then
    raise exception 'At most three recommendations may be persisted.';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_uid::text, 0));

  update public.learning_recommendations r
     set status = 'superseded', updated_at = now()
   where r.student_id = v_uid
     and r.status in ('active', 'shown', 'started')
     and (p_classroom_id is null or r.classroom_id = p_classroom_id)
     and not exists (
       select 1
         from jsonb_array_elements(p_recommendations) candidate
        where (candidate ->> 'objectiveId')::uuid = r.objective_id
     );

  for v_item in select * from jsonb_array_elements(p_recommendations)
  loop
    if jsonb_typeof(v_item) <> 'object' then
      raise exception 'Each recommendation must be an object.';
    end if;
    begin
      v_assessment := nullif(v_item ->> 'assessmentId', '')::uuid;
      v_classroom := nullif(v_item ->> 'classroomId', '')::uuid;
      v_lesson := nullif(v_item ->> 'lessonId', '')::uuid;
      v_objective := nullif(v_item ->> 'objectiveId', '')::uuid;
    exception when others then
      raise exception 'Recommendation contains an invalid identifier.';
    end;
    v_source := coalesce(v_item ->> 'source', 'objective_gap');
    v_rationale := btrim(coalesce(v_item ->> 'rationale', ''));
    v_evidence := coalesce(v_item -> 'evidence', '{}'::jsonb);
    v_evidence_state := coalesce(v_item ->> 'evidenceState', 'insufficient');
    v_comparable := coalesce((v_item ->> 'comparable')::boolean, false);

    if v_assessment is null or v_classroom is null or v_lesson is null or v_objective is null then
      raise exception 'Recommendation is missing a required reference.';
    end if;
    if p_classroom_id is not null and v_classroom is distinct from p_classroom_id then
      raise exception 'Recommendation classroom is outside the requested scope.';
    end if;
    if v_source not in ('objective_gap', 'phase5_followup', 'teacher') then
      raise exception 'Recommendation source is invalid.';
    end if;
    if char_length(v_rationale) < 10 or char_length(v_rationale) > 400 then
      raise exception 'Recommendation rationale is invalid.';
    end if;
    if v_evidence_state not in ('none', 'insufficient', 'usable') then
      raise exception 'Recommendation evidence state is invalid.';
    end if;
    if jsonb_typeof(v_evidence) <> 'object' then
      raise exception 'Recommendation evidence must be an object.';
    end if;
    if exists (
      select 1 from jsonb_object_keys(v_evidence) key
       where key not in ('answers', 'correct', 'accuracy', 'occasions', 'evidenceState')
    ) then
      raise exception 'Recommendation evidence contains unsupported fields.';
    end if;
    if not public.is_classroom_member(v_classroom) then
      raise exception 'Student is not a member of this classroom.';
    end if;
    if not exists (
      select 1 from public.lesson_assignments la
       where la.lesson_id = v_lesson and la.classroom_id = v_classroom
    ) then
      raise exception 'Lesson is not assigned to this classroom.';
    end if;
    if not exists (
      select 1 from public.lesson_objectives lo
       where lo.id = v_objective and lo.lesson_id = v_lesson
    ) then
      raise exception 'Objective does not belong to this lesson.';
    end if;
    if not exists (
      select 1 from public.assessments a
       where a.id = v_assessment
         and a.lesson_id = v_lesson
         and a.status = 'published'
         and a.kind in ('practice', 'challenge')
    ) then
      raise exception 'Recommended activity must be a published practice or challenge.';
    end if;

    select r.id into v_existing
      from public.learning_recommendations r
     where r.student_id = v_uid
       and r.objective_id = v_objective
       and r.status in ('active', 'shown', 'started')
     limit 1;

    select exists (
      select 1 from public.learning_recommendations r
       where r.student_id = v_uid
         and r.objective_id = v_objective
         and r.status = 'dismissed'
         and r.dismissed_at is not null
         and r.dismissed_at > now() - interval '14 days'
    ) into v_recent_dismissal;
    if v_recent_dismissal and v_existing is null then
      continue;
    end if;

    if v_existing is not null then
      update public.learning_recommendations
         set assessment_id = v_assessment,
             rationale = v_rationale,
             evidence = v_evidence,
             evidence_state = v_evidence_state,
             comparable = v_comparable,
             updated_at = now()
       where id = v_existing;
    else
      insert into public.learning_recommendations
        (student_id, classroom_id, lesson_id, objective_id, assessment_id,
         source, status, rationale, evidence, evidence_state, comparable)
      values
        (v_uid, v_classroom, v_lesson, v_objective, v_assessment,
         v_source, 'active', v_rationale, v_evidence, v_evidence_state, v_comparable);
    end if;
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

revoke all on function public.refresh_learning_recommendations(jsonb, text, uuid) from public, anon, service_role;
grant execute on function public.refresh_learning_recommendations(jsonb, text, uuid) to authenticated;
