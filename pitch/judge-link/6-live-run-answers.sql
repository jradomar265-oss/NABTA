-- NABTA judge database, optional file 6. Only for the live run in pitch/LIVE_RUN_PLAN_AR.md, step 4.
--
-- Run it once, after judge6 approved the practice that NABTA Axis prepared for Grade 6 Maths.
-- The five invented students of judge6 then answer that practice and its follow-up check, through the app's
-- own function, so the agent has something to compare. The answers are invented: they exercise the comparison,
-- and they are not a learning result. Never show the numbers they produce as an outcome.

begin;

create or replace function pg_temp.live_act_as(p_user uuid) returns void language sql as $$
  select set_config('request.jwt.claim.sub', coalesce(p_user::text, ''), true),
         set_config('request.jwt.claims', jsonb_build_object('sub', p_user, 'role', 'authenticated')::text, true);
$$;

-- One digit per question, by position: 1 the right answer, 0 a wrong one. A mixed set, with no student perfect on both.
create or replace function pg_temp.live_answer(p_student uuid, p_assessment uuid, p_right text) returns void language plpgsql as $$
declare v jsonb;
begin
  perform pg_temp.live_act_as(p_student);
  select jsonb_object_agg(q.id, case when substr(p_right, q.position + 1, 1) = '1' then k.correct_index
    else (k.correct_index + 1) % cardinality(q.options) end)
  into v from public.questions q join public.answer_keys k on k.question_id = q.id where q.assessment_id = p_assessment;
  perform public.submit_challenge(p_assessment, v);
end $$;

do $$
declare t uuid; room uuid; iv record; s uuid[]; i integer;
  practice constant text[] := array['1010101', '0110110', '1101011', '1001001', '0111011'];
  follow constant text[] := array['1101101', '0110111', '1011010', '1100101', '0111101'];
begin
  select id into t from auth.users where email = 'judge6@nabta.test';
  select id into room from public.classrooms where teacher_id = t and name = 'Grade 6 Maths';
  select * into iv from public.interventions
   where classroom_id = room and scope = 'class' and status = 'assigned'
     and practice_assessment_id is not null and follow_up_assessment_id is not null
   order by created_at desc limit 1;
  if iv.id is null then
    raise exception 'STOP: sign in as judge6, run NABTA Axis on Grade 6 Maths, and approve the practice first.';
  end if;
  if exists (select 1 from public.submissions where assessment_id in (iv.practice_assessment_id, iv.follow_up_assessment_id)) then
    raise exception 'STOP: this practice already has answers. This file runs only once for each practice.';
  end if;
  select array_agg(m.student_id order by u.email) into s
    from public.classroom_memberships m join auth.users u on u.id = m.student_id where m.classroom_id = room;
  for i in 1..array_length(s, 1) loop
    perform pg_temp.live_answer(s[i], iv.practice_assessment_id, practice[1 + (i - 1) % 5]);
    perform pg_temp.live_answer(s[i], iv.follow_up_assessment_id, follow[1 + (i - 1) % 5]);
  end loop;
  perform pg_temp.live_act_as(null);
  raise notice 'File 6 is done: % students answered the practice and the follow-up check.', array_length(s, 1);
end $$;

commit;
