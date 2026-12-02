-- =============================================================================
-- Phase 5 remediation — teacher-editable intervention questions
--
-- Editing intervention-owned questions is a single SECURITY DEFINER operation.
-- It verifies ownership, status and absence of submissions, validates every
-- editable field, updates questions + answer keys, and invalidates the review
-- and approval markers atomically. Direct client question/answer-key updates are
-- guarded by triggers for the same invalidation rule.
-- =============================================================================

create or replace function public.intervention_question_edit_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_assessment uuid;
  v_intervention uuid;
  v_status text;
begin
  if tg_op = 'DELETE' then
    v_assessment := old.assessment_id;
  else
    v_assessment := new.assessment_id;
  end if;

  select a.intervention_id into v_intervention
    from public.assessments a where a.id = v_assessment;
  if v_intervention is null then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;

  select i.status into v_status from public.interventions i where i.id = v_intervention;
  if v_status not in ('draft', 'approved') then
    raise exception 'Intervention questions cannot be edited after assembly';
  end if;
  if exists (
    select 1 from public.submissions s
      join public.assessments a on a.id = s.assessment_id
     where a.intervention_id = v_intervention
  ) then
    raise exception 'Intervention questions cannot be edited after student submissions exist';
  end if;

  update public.interventions
     set status = 'draft', approved_at = null,
         reviewed_at = null, reviewed_by = null, reviewed_revision = null
   where id = v_intervention;

  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;

drop trigger if exists intervention_question_edit_guard_trg on public.questions;
create trigger intervention_question_edit_guard_trg
  before insert or update or delete on public.questions
  for each row execute function public.intervention_question_edit_guard();

create or replace function public.intervention_answer_key_edit_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_assessment uuid;
  v_intervention uuid;
  v_status text;
begin
  select q.assessment_id into v_assessment
    from public.questions q where q.id = new.question_id;
  select a.intervention_id into v_intervention
    from public.assessments a where a.id = v_assessment;
  if v_intervention is null then return new; end if;

  select i.status into v_status from public.interventions i where i.id = v_intervention;
  if v_status not in ('draft', 'approved') then
    raise exception 'Intervention answer keys cannot be edited after assembly';
  end if;
  if exists (
    select 1 from public.submissions s
      join public.assessments a on a.id = s.assessment_id
     where a.intervention_id = v_intervention
  ) then
    raise exception 'Intervention answer keys cannot be edited after student submissions exist';
  end if;

  update public.interventions
     set status = 'draft', approved_at = null,
         reviewed_at = null, reviewed_by = null, reviewed_revision = null
   where id = v_intervention;
  return new;
end $$;

drop trigger if exists intervention_answer_key_edit_guard_trg on public.answer_keys;
create trigger intervention_answer_key_edit_guard_trg
  before update on public.answer_keys
  for each row execute function public.intervention_answer_key_edit_guard();

create or replace function public.save_intervention_questions(
  p_intervention uuid,
  p_questions jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_i record;
  v_total integer;
  v_item jsonb;
  v_id uuid;
  v_prompt text;
  v_options text[];
  v_correct integer;
  v_position integer;
  v_explanation text;
  v_assessment uuid;
begin
  select i.id, i.teacher_id, i.status, i.practice_assessment_id, i.follow_up_assessment_id
    into v_i
    from public.interventions i
   where i.id = p_intervention;

  if v_i.id is null or v_i.teacher_id is distinct from auth.uid() then
    raise exception 'intervention not found';
  end if;
  if v_i.status not in ('draft', 'approved') then
    raise exception 'Intervention questions cannot be edited after assembly';
  end if;
  if v_i.practice_assessment_id is null or v_i.follow_up_assessment_id is null then
    raise exception 'intervention assessments are missing';
  end if;
  if exists (
    select 1 from public.submissions s
     where s.assessment_id in (v_i.practice_assessment_id, v_i.follow_up_assessment_id)
  ) then
    raise exception 'Intervention questions cannot be edited after student submissions exist';
  end if;
  if p_questions is null or jsonb_typeof(p_questions) <> 'array' then
    raise exception 'questions must be an array';
  end if;

  select count(*) into v_total
    from public.questions q
    join public.assessments a on a.id = q.assessment_id
   where a.intervention_id = p_intervention;
  if v_total = 0 or jsonb_array_length(p_questions) <> v_total then
    raise exception 'all intervention questions must be supplied exactly once';
  end if;

  for v_item in select value from jsonb_array_elements(p_questions) loop
    begin
      v_id := (v_item ->> 'id')::uuid;
      v_prompt := trim(v_item ->> 'prompt');
      v_correct := (v_item ->> 'correctIndex')::integer;
      v_position := (v_item ->> 'position')::integer;
      v_explanation := coalesce(v_item ->> 'explanation', '');
    exception when others then
      raise exception 'invalid question payload';
    end;

    if v_id is null or v_prompt is null or length(v_prompt) < 5 or length(v_prompt) > 600 then
      raise exception 'question prompt is invalid';
    end if;
    if jsonb_typeof(v_item -> 'options') <> 'array' then
      raise exception 'question options are invalid';
    end if;
    v_options := array(select trim(value) from jsonb_array_elements_text(v_item -> 'options'));
    if array_length(v_options, 1) < 2 or array_length(v_options, 1) > 6
       or exists (select 1 from unnest(v_options) option where option = '') then
      raise exception 'question options are invalid';
    end if;
    if v_correct is null or v_correct < 0 or v_correct >= array_length(v_options, 1) then
      raise exception 'correct answer is invalid';
    end if;
    if v_position is null or v_position < 0 or v_position > 999 then
      raise exception 'question position is invalid';
    end if;
    if length(v_explanation) > 600 then
      raise exception 'question explanation is too long';
    end if;

    select q.assessment_id into v_assessment
      from public.questions q
      join public.assessments a on a.id = q.assessment_id
     where q.id = v_id and a.intervention_id = p_intervention;
    if v_assessment is null then
      raise exception 'question does not belong to this intervention';
    end if;

    update public.questions
       set prompt = v_prompt, options = v_options, position = v_position
     where id = v_id;
    update public.answer_keys
       set correct_index = v_correct, explanation = trim(v_explanation)
     where question_id = v_id;
    if not found then
      raise exception 'answer key is missing for question';
    end if;
  end loop;

  update public.interventions
     set status = 'draft', approved_at = null,
         reviewed_at = null, reviewed_by = null, reviewed_revision = null
   where id = p_intervention;
end $$;

revoke all on function public.save_intervention_questions(uuid, jsonb) from public, anon;
grant execute on function public.save_intervention_questions(uuid, jsonb) to authenticated;

comment on function public.save_intervention_questions(uuid, jsonb) is
  'Owner-only, review-invalidating edit of intervention questions and answer keys.';
