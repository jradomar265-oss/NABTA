-- GATE-1 remediation: private staged D2/D4 definitions only.
-- The live public submit_challenge is not renamed, replaced, revoked or granted.
-- These functions are owner-only and are not referenced by application code.
create or replace function public.submit_challenge_core(p_assessment uuid, p_answers jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_student uuid := auth.uid();
  v_lesson uuid;
  v_status text;
  v_question record;
  v_choice integer;
  v_total integer := 0;
  v_score integer := 0;
  v_submission uuid;
  v_attempt integer;
  v_award integer := 0;
  v_awarded integer := 0;
  v_existing integer := 0;
  v_answers jsonb := '{}'::jsonb;
  v_distinct integer := 0;
begin
  if v_student is null then
    raise exception 'You need to be signed in to submit a challenge';
  end if;

  if not exists (select 1 from public.profiles where id = v_student and role = 'student') then
    raise exception 'Only student accounts can submit challenges';
  end if;

  select a.lesson_id, a.status into v_lesson, v_status
  from public.assessments a where a.id = p_assessment;

  if v_lesson is null then
    raise exception 'That challenge could not be found';
  end if;
  if v_status <> 'published' then
    raise exception 'That challenge is not published yet';
  end if;

  if not exists (
    select 1
    from public.lesson_assignments la
    join public.classroom_memberships m on m.classroom_id = la.classroom_id
    where la.lesson_id = v_lesson and m.student_id = v_student
  ) then
    raise exception 'That challenge is not assigned to you';
  end if;

  select count(*) into v_total from public.questions q where q.assessment_id = p_assessment;
  if v_total = 0 then
    raise exception 'That challenge has no questions yet';
  end if;

  select coalesce(max(s.attempt_no), 0) + 1 into v_attempt
  from public.submissions s
  where s.student_id = v_student and s.assessment_id = p_assessment;

  insert into public.submissions (student_id, assessment_id, attempt_no)
  values (v_student, p_assessment, v_attempt)
  returning id into v_submission;

  for v_question in
    select q.id, q.options, k.correct_index, k.explanation
    from public.questions q
    join public.answer_keys k on k.question_id = q.id
    where q.assessment_id = p_assessment
    order by q.position, q.created_at
  loop
    v_choice := null;
    begin
      v_choice := (p_answers ->> (v_question.id::text))::integer;
    exception when others then
      v_choice := null;
    end;

    if v_choice is null
       or v_choice < 0
       or v_choice >= coalesce(array_length(v_question.options, 1), 0) then
      raise exception 'Every question needs a valid answer before submitting';
    end if;

    if v_choice = v_question.correct_index then
      v_score := v_score + 1;
    end if;

    insert into public.student_answers (submission_id, question_id, choice_index, is_correct, correct_index, explanation)
    values (v_submission, v_question.id, v_choice, v_choice = v_question.correct_index, v_question.correct_index, coalesce(v_question.explanation, ''));

    v_answers := v_answers || jsonb_build_object(
      v_question.id::text,
      jsonb_build_object(
        'correctIndex', v_question.correct_index,
        'isCorrect', v_choice = v_question.correct_index,
        'explanation', coalesce(v_question.explanation, '')
      )
    );
  end loop;

  -- XP is awarded once per assessment, even across retakes.
  select count(*) into v_existing
  from public.xp_transactions t
  where t.student_id = v_student and t.source_type = 'assessment' and t.source_id = p_assessment;

  if v_existing = 0 then
    v_award := public.xp_for_questions(v_score, v_total);
    if v_award > 0 then
      insert into public.xp_transactions (student_id, amount, reason, source_type, source_id, assessment_submission_id)
      values (v_student, v_award, 'Challenge completed', 'assessment', p_assessment, v_submission)
      on conflict (student_id, source_type, source_id) do nothing;

      if found then
        v_awarded := v_award;
        update public.profiles
        set xp = xp + v_award,
            level = public.level_for_xp(xp + v_award)
        where id = v_student;
      end if;
    end if;
  end if;

  update public.submissions
  set score = v_score, total = v_total, xp_awarded = v_awarded
  where id = v_submission;

  -- Studying is implied by submitting, so the world advances either way.
  insert into public.lesson_study_progress (student_id, assignment_id)
  select v_student, la.id
  from public.lesson_assignments la
  where la.lesson_id = v_lesson
  on conflict (student_id, assignment_id) do nothing;

  insert into public.achievements (student_id, code) values (v_student, 'first_quest')
  on conflict (student_id, code) do nothing;

  if v_score = v_total then
    insert into public.achievements (student_id, code) values (v_student, 'perfect_score')
    on conflict (student_id, code) do nothing;
  end if;

  select count(distinct s.assessment_id) into v_distinct
  from public.submissions s where s.student_id = v_student;

  if v_distinct >= 3 then
    insert into public.achievements (student_id, code) values (v_student, 'steady_learner')
    on conflict (student_id, code) do nothing;
  end if;

  return jsonb_build_object(
    'submissionId', v_submission,
    'score', v_score,
    'total', v_total,
    'xpAwarded', v_awarded,
    'answers', v_answers
  );
end;
$$;


create or replace function public.submit_challenge_phase8_staged(
  p_assessment uuid,
  p_answers jsonb
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_result jsonb;
  v_submission uuid;
  v_xp uuid;
  v_submitted timestamptz;
  v_awarded timestamptz;
  v_xp_awarded integer;
begin
  v_result := public.submit_challenge_core(p_assessment, p_answers);
  if v_result is null then
    raise exception 'staged submission returned no result';
  end if;

  v_submission := (v_result ->> 'submissionId')::uuid;
  v_xp_awarded := coalesce((v_result ->> 'xpAwarded')::integer, 0);
  if v_xp_awarded = 0 then
    return v_result;
  end if;

  select submitted_at into v_submitted
  from public.submissions
  where id = v_submission and student_id = auth.uid();

  select id, created_at into v_xp, v_awarded
  from public.xp_transactions
  where student_id = auth.uid()
    and source_type = 'assessment'
    and source_id = p_assessment
    and assessment_submission_id = v_submission
    and entry_type = 'credit';

  if v_xp is null then
    raise exception 'staged submission has no exact linked XP row';
  end if;

  insert into public.assessment_award_events(
    student_id, assessment_id, submission_id, xp_transaction_id,
    completed_at, awarded_at, eligibility_status
  ) values (
    auth.uid(), p_assessment, v_submission, v_xp,
    v_submitted, v_awarded, 'eligible'
  );

  return v_result;
end;
$$;

revoke all on function public.submit_challenge_phase8_staged(uuid,jsonb)
  from public, anon, authenticated, service_role;
revoke all on function public.submit_challenge_core(uuid,jsonb)
  from public, anon, authenticated, service_role;