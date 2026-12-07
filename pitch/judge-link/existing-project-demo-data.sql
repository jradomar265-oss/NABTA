-- NABTA judge accounts and demo data for the EXISTING NABTA project (migrations 001 to 064 already applied).
-- Every person, class and answer here is invented. Nothing that already exists is changed.
--
-- In line 22, put the password the judges will use: 12 or more characters, no ' character.
-- Do not use a password you use anywhere else, because you will share it.
--
-- It adds: one school (school@nabta.test) with the Scale plan until 7 May 2027, granted without payment;
-- six teachers (judge1..6@nabta.test) in that school; for each teacher five students, of whom
-- student1..6@nabta.test can sign in; three school classes per teacher with lessons, answers and individual plans.

begin;

do $$ begin
  if to_regprocedure('public.resolve_plan_step(uuid)') is null or to_regprocedure('public.enroll_school_student(uuid,uuid,uuid)') is null then
    raise exception 'STOP: this project does not have migrations 001 to 064 yet.';
  end if;
  if exists (select 1 from auth.users where email like '%@nabta.test') then
    raise exception 'STOP: the judge accounts already exist in this project. This file runs only once.';
  end if;
end $$;

create temp table judge_password on commit drop as select 'CHOOSE-A-PASSWORD'::text as value;
do $$ begin
  if (select value like 'CHOOSE%' or length(value) < 12 from judge_password) then
    raise exception 'STOP: put your own password in line 22, with 12 or more characters.';
  end if;
end $$;
-- A person. Without a password the account exists only as a student in a class, and nobody can sign in to it.
create function pg_temp.person(p_email text, p_name text, p_role text, p_login boolean) returns uuid language plpgsql as $$
declare v uuid := gen_random_uuid();
begin
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, confirmation_token, recovery_token,
    email_change_token_new, email_change, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000', v, 'authenticated', 'authenticated', p_email,
    extensions.crypt(case when p_login then (select value from judge_password) else gen_random_uuid()::text end, extensions.gen_salt('bf', 10)),
    now(), '', '', '', '', '{"provider":"email","providers":["email"]}', jsonb_build_object('display_name', p_name), now(), now());
  insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (v::text, v, jsonb_build_object('sub', v, 'email', p_email, 'email_verified', true, 'phone_verified', false), 'email', now(), now(), now());
  update public.profiles set role = p_role::public.app_role, onboarding_completed = true where id = v;
  return v;
end $$;

-- The next statements run as this person, so every rule of the app applies to them.
create function pg_temp.act_as(p_user uuid) returns void language sql as $$
  select set_config('request.jwt.claim.sub', coalesce(p_user::text, ''), true),
         set_config('request.jwt.claim.role', case when p_user is null then '' else 'authenticated' end, true),
         set_config('request.jwt.claims', jsonb_build_object('sub', p_user, 'role', 'authenticated')::text, true);
$$;

create function pg_temp.add_questions(p_assessment uuid, p_objective uuid, p_questions jsonb) returns void language plpgsql as $$
declare q jsonb; v uuid; i integer := 0;
begin
  for q in select * from jsonb_array_elements(p_questions) loop
    insert into public.questions (assessment_id, position, kind, prompt, options, objective_id, difficulty)
    values (p_assessment, i, case when jsonb_array_length(q->'options') = 2 then 'true_false' else 'multiple_choice' end, q->>'ask',
      array(select jsonb_array_elements_text(q->'options')), p_objective, 'medium') returning id into v;
    insert into public.answer_keys (question_id, correct_index, explanation) values (v, (q->>'right')::integer, q->>'why');
    i := i + 1;
  end loop;
end $$;

-- A published lesson with one approved objective and its first check.
create function pg_temp.add_lesson(p_teacher uuid, p_room uuid, p_title text, p_content text, p_objective text, p_questions jsonb,
  out lesson uuid, out objective uuid, out assignment uuid, out challenge uuid) language plpgsql as $$
begin
  insert into public.lessons (teacher_id, title, learning_objective, content) values (p_teacher, p_title, p_objective, p_content) returning id into lesson;
  insert into public.lesson_objectives (lesson_id, teacher_id, position, statement, source, approved)
  values (lesson, p_teacher, 0, p_objective, 'teacher', true) returning id into objective;
  insert into public.lesson_assignments (lesson_id, classroom_id, due_at) values (lesson, p_room, now() + interval '30 days') returning id into assignment;
  insert into public.assessments (lesson_id, teacher_id, title, kind, status, approved_at, published_at)
  values (lesson, p_teacher, p_title, 'challenge', 'published', now(), now()) returning id into challenge;
  perform pg_temp.add_questions(challenge, objective, p_questions);
end $$;

-- Answers through the app's own function. p_right is one digit per question: 1 correct, 0 the question's usual mistake.
create function pg_temp.answer(p_student uuid, p_assessment uuid, p_right text, p_assignment uuid default null) returns void language plpgsql as $$
declare v jsonb; usual jsonb := '{"Which fraction is greater, 1/3 or 1/5?": 0, "Which gas does a plant take in to make food?": 1}';
begin
  perform pg_temp.act_as(p_student);
  if p_assignment is not null then
    insert into public.lesson_study_progress (student_id, assignment_id) values (p_student, p_assignment) on conflict do nothing;
    perform public.mark_lesson_studied(p_assignment);
  end if;
  select jsonb_object_agg(q.id, case when substr(p_right, q.position + 1, 1) = '1' then k.correct_index
    else coalesce((usual->>q.prompt)::integer, (k.correct_index + 1) % cardinality(q.options)) end)
  into v from public.questions q join public.answer_keys k on k.question_id = q.id where q.assessment_id = p_assessment;
  perform public.submit_challenge(p_assessment, v);
end $$;

-- An approved practice bank for one objective: 6 practice questions (2 easy, 2 medium, 2 hard) and 6 for two mastery checks.
create function pg_temp.add_bank(p_teacher uuid, p_objective uuid, p_explanation text, p_example jsonb, p_questions jsonb) returns uuid language plpgsql as $$
declare v uuid; q jsonb; i integer := 0;
begin
  perform pg_temp.act_as(p_teacher);
  insert into public.objective_banks (objective_id, lesson_id, teacher_id, explanation, worked_example)
  select p_objective, o.lesson_id, p_teacher, p_explanation, p_example from public.lesson_objectives o where o.id = p_objective returning id into v;
  for q in select * from jsonb_array_elements(p_questions) loop
    insert into public.bank_questions (bank_id, position, purpose, difficulty, kind, prompt, options, correct_index, explanation, hint)
    values (v, i, q->>'p', q->>'d', case when jsonb_array_length(q->'options') = 2 then 'true_false' else 'multiple_choice' end, q->>'ask',
      array(select jsonb_array_elements_text(q->'options')), (q->>'right')::integer, q->>'why', q->>'hint');
    i := i + 1;
  end loop;
  update public.objective_banks set status = 'approved' where id = v;
  return v;
end $$;

create function pg_temp.pick(p_question uuid, p_right boolean) returns integer language sql as $$
  select case when p_right then correct_index else (correct_index + 1) % cardinality(options) end from public.bank_questions where id = p_question;
$$;

-- A student works on their own plan step through the app's functions: practice until the check opens, then the check.
-- p_rounds 0 = only the practice answers in p_practice (1 right, 0 wrong).
create function pg_temp.work_step(p_student uuid, p_room uuid, p_objective uuid, p_right boolean, p_rounds integer, p_practice text default '')
returns void language plpgsql as $$
declare v_step uuid; q jsonb; a jsonb; v_answers jsonb; r integer; i integer;
begin
  perform pg_temp.act_as(p_student);
  select s.id into v_step from public.student_plan_steps s join public.student_plans p on p.id = s.plan_id
   where p.student_id = p_student and p.classroom_id = p_room and s.objective_id = p_objective;
  for i in 1..length(p_practice) loop
    q := public.next_practice_question(v_step);
    perform public.answer_practice(v_step, (q->>'question_id')::uuid, pg_temp.pick((q->>'question_id')::uuid, substr(p_practice, i, 1) = '1'));
  end loop;
  for r in 1..p_rounds loop
    for i in 1..12 loop
      q := public.next_practice_question(v_step);
      a := public.answer_practice(v_step, (q->>'question_id')::uuid, pg_temp.pick((q->>'question_id')::uuid, p_right));
      exit when (a->'check'->>'open')::boolean;
    end loop;
    select jsonb_object_agg(x->>'question_id', pg_temp.pick((x->>'question_id')::uuid, p_right)) into v_answers
      from jsonb_array_elements(public.mastery_check_questions(v_step)) x;
    perform public.submit_mastery_check(v_step, v_answers);
  end loop;
end $$;

-- The next statements run as the server, for the two steps the app runs with its service key.
create function pg_temp.act_as_service() returns void language sql as $$
  select set_config('request.jwt.claim.sub', '', true),
         set_config('request.jwt.claim.role', 'service_role', true),
         set_config('request.jwt.claims', '{"role":"service_role"}', true);
$$;

-- A school class led by p_teacher, created by the school account, with every student enrolled through the school.
create function pg_temp.school_class(p_school uuid, p_owner uuid, p_teacher uuid, p_students uuid[], p_name text, p_grade integer, p_subject text)
returns uuid language plpgsql as $$
declare v uuid; st uuid;
begin
  perform pg_temp.act_as(p_owner);
  insert into public.classrooms (school_id, teacher_id, name, grade_level, subject, curriculum)
  values (p_school, p_teacher, p_name, p_grade, p_subject, 'National') returning id into v;
  foreach st in array p_students loop perform public.enroll_school_student(p_school, v, st); end loop;
  perform pg_temp.act_as(null);
  return v;
end $$;
do $$
declare
  t uuid; s uuid[]; room uuid; school uuid; owner uuid; op uuid; req uuid; st uuid; l record; practice uuid; v_practice uuid; v_follow uuid; n integer; i integer; compare uuid; equal uuid;
  names constant text[] := array['Mariam', 'Yousef', 'Salma', 'Adam', 'Noor'];
begin
  -- The school, made the way the app makes one. A setup account that cannot sign in acts once as the operator
  -- (request the school, give it the Scale plan until the end of the championship, activate it), then loses that role.
  perform pg_temp.act_as(null);
  owner := pg_temp.person('school@nabta.test', 'NABTA Demo School', 'school', true);
  op := pg_temp.person('setup-operator@nabta.test', 'Demo setup', 'school', false);
  insert into public.school_provisioning_operators (user_id, is_active, added_by) values (op, true, op);
  perform pg_temp.act_as(op);
  req := public.request_school_provisioning('NABTA Demo School', owner);
  perform pg_temp.act_as_service();
  school := public.create_school_with_owner(req);
  perform pg_temp.act_as(op);
  perform public.set_school_plan(school, 'scale', 'annual', timestamptz '2027-05-07 00:00:00+00');
  perform pg_temp.act_as_service();
  perform public.activate_school_for_release(school);
  perform pg_temp.act_as(null);
  update public.school_provisioning_operators set is_active = false where user_id = op;

  for n in 1..6 loop
    perform pg_temp.act_as(null);
    t := pg_temp.person('judge' || n || '@nabta.test', 'Judge ' || n, 'teacher', true);
    perform pg_temp.act_as(owner);
    perform public.create_school_membership(school, t, 'teacher');
    perform pg_temp.act_as(null);
    s := '{}';
    for i in 1..5 loop
      s := s || pg_temp.person(case i when 1 then 'student' || n || '@nabta.test' else 'student' || n || '-' || i || '@nabta.test' end, names[i], 'student', i = 1);
    end loop;
    perform pg_temp.act_as(owner);
    foreach st in array s loop perform public.create_school_membership(school, st, 'student'); end loop;
    perform pg_temp.act_as(null);

    -- Class 1: one clear gap and one objective the class knows. The agent should prepare practice for the gap.
    room := pg_temp.school_class(school, owner, t, s, 'Grade 6 Maths', 6, 'Maths');
    select * into l from pg_temp.add_lesson(t, room, 'Comparing fractions',
      'To compare fractions with different denominators, rewrite them with a common denominator. Then the fraction with the greater numerator is greater. For example, 2/3 = 8/12 and 3/4 = 9/12, so 3/4 is greater. When two fractions have the same numerator, the one with the smaller denominator is greater, because its parts are larger.',
      'Compare fractions with different denominators.',
      '[{"ask":"Which fraction is greater, 1/3 or 1/5?","options":["1/5","1/3","They are equal"],"right":1,"why":"The numerators are the same, and thirds are larger than fifths."},
        {"ask":"Which fraction is the greatest?","options":["2/3","3/5","7/8"],"right":2,"why":"7/8 is only 1/8 away from 1."},
        {"ask":"3/4 is greater than 2/3.","options":["True","False"],"right":0,"why":"3/4 = 9/12 and 2/3 = 8/12."}]');
    for i in 1..5 loop perform pg_temp.answer(s[i], l.challenge, (array['011', '000', '001', '000', '010'])[i], l.assignment); end loop;
    compare := l.objective;
    perform pg_temp.act_as(null);
    select * into l from pg_temp.add_lesson(t, room, 'Equivalent fractions',
      'Equivalent fractions name the same amount. Multiply or divide the numerator and the denominator by the same number to make one. For example, 1/2 = 2/4 = 5/10.',
      'Write a fraction that is equal to a given fraction.',
      '[{"ask":"Which fraction is equal to 1/2?","options":["2/4","2/3","1/4"],"right":0,"why":"Multiply both numbers by 2."},
        {"ask":"Which fraction is equal to 6/9?","options":["3/9","2/3","6/3"],"right":1,"why":"Divide both numbers by 3."},
        {"ask":"3/5 and 6/10 are equal.","options":["True","False"],"right":0,"why":"Multiply both numbers by 2."}]');
    for i in 1..5 loop perform pg_temp.answer(s[i], l.challenge, (array['111', '111', '101', '111', '110'])[i], l.assignment); end loop;
    equal := l.objective;

    -- Individual plans in class 1: the teacher approved a practice bank for each objective, and NABTA built
    -- each student's plan from their own answers. Adam mastered his objective; Yousef missed both checks,
    -- so he waits for the teacher; Mariam has started practising; Salma and Noor have not started yet.
    perform pg_temp.add_bank(t, compare,
      'Think of two pizzas of the same size. One is cut into 4 slices and the other into 6. A slice of the first is bigger, because the same pizza is shared into fewer parts. To compare 3/4 and 5/6, cut both pizzas into 12 slices: 3/4 is 9 slices and 5/6 is 10 slices, so 5/6 is greater.',
      '{"problem":"Which is greater, 2/5 or 3/8?","steps":["Find a common denominator: 40 works for 5 and 8.","2/5 = 16/40 and 3/8 = 15/40.","16/40 is more than 15/40."],"answer":"2/5 is greater."}',
      '[{"p":"practice","d":"easy","ask":"Which fraction is greater, 1/4 or 1/6?","options":["1/4","1/6","They are equal"],"right":0,"why":"The numerators are the same, and quarters are larger than sixths.","hint":"Same numerator: fewer, larger parts win."},
        {"p":"practice","d":"easy","ask":"Which fraction is greater, 3/7 or 5/7?","options":["3/7","5/7","They are equal"],"right":1,"why":"The denominators are the same, so compare the numerators.","hint":"Same denominator: compare the top numbers."},
        {"p":"practice","d":"medium","ask":"Which fraction is greater, 2/3 or 3/5?","options":["2/3","3/5","They are equal"],"right":0,"why":"2/3 = 10/15 and 3/5 = 9/15.","hint":"Rewrite both with 15 as the denominator."},
        {"p":"practice","d":"medium","ask":"1/2 is greater than 4/10.","options":["True","False"],"right":0,"why":"1/2 = 5/10, and 5/10 is more than 4/10.","hint":"Write 1/2 with 10 as the denominator."},
        {"p":"practice","d":"hard","ask":"Which fraction is the smallest?","options":["3/4","5/8","7/12"],"right":2,"why":"In 24ths they are 18/24, 15/24 and 14/24.","hint":"Use 24 as the common denominator."},
        {"p":"practice","d":"hard","ask":"Which fraction is between 1/2 and 3/4?","options":["2/5","5/8","7/8"],"right":1,"why":"1/2 = 4/8 and 3/4 = 6/8, and 5/8 is between them.","hint":"Write 1/2 and 3/4 in eighths first."},
        {"p":"check","d":"medium","ask":"Which fraction is greater, 3/4 or 4/6?","options":["3/4","4/6","They are equal"],"right":0,"why":"3/4 = 9/12 and 4/6 = 8/12.","hint":"Use 12 as the denominator."},
        {"p":"check","d":"hard","ask":"Which fraction is the greatest?","options":["5/6","7/9","11/18"],"right":0,"why":"In 18ths they are 15/18, 14/18 and 11/18.","hint":"Use 18 as the denominator."},
        {"p":"check","d":"medium","ask":"2/5 is greater than 1/3.","options":["True","False"],"right":0,"why":"2/5 = 6/15 and 1/3 = 5/15.","hint":"Use 15 as the denominator."},
        {"p":"check","d":"hard","ask":"Which list goes from smallest to greatest?","options":["5/8, 2/3, 3/4","2/3, 5/8, 3/4","3/4, 2/3, 5/8"],"right":0,"why":"In 24ths they are 15/24, 16/24 and 18/24.","hint":"Use 24 as the denominator."},
        {"p":"check","d":"medium","ask":"Which fraction is greater, 3/10 or 1/4?","options":["3/10","1/4","They are equal"],"right":0,"why":"3/10 = 6/20 and 1/4 = 5/20.","hint":"Use 20 as the denominator."},
        {"p":"check","d":"hard","ask":"Sara ate 3/8 of a cake and Omar ate 1/3 of the same cake. Who ate more?","options":["Sara","Omar","They ate the same"],"right":0,"why":"3/8 = 9/24 and 1/3 = 8/24.","hint":"Use 24 as the denominator."}]');
    perform pg_temp.add_bank(t, equal,
      'A fraction stays the same amount when every part is cut into the same number of smaller parts. Cut each half of a chocolate bar into 3 pieces and you get 3/6 instead of 1/2: more pieces, but each is smaller, so the amount is the same. That is why you multiply or divide the numerator and the denominator by the same number.',
      '{"problem":"Write a fraction equal to 4/6 with 3 as the denominator.","steps":["6 divided by 2 is 3, so divide the denominator by 2.","Divide the numerator by the same number: 4 divided by 2 is 2.","So 4/6 = 2/3."],"answer":"2/3"}',
      '[{"p":"practice","d":"easy","ask":"Which fraction is equal to 1/3?","options":["2/6","2/3","1/6"],"right":0,"why":"Multiply both numbers by 2.","hint":"Do the same to the top and the bottom."},
        {"p":"practice","d":"easy","ask":"2/4 and 1/2 are equal.","options":["True","False"],"right":0,"why":"Divide both numbers of 2/4 by 2.","hint":"Divide the top and the bottom by 2."},
        {"p":"practice","d":"medium","ask":"Which fraction is equal to 3/4?","options":["6/8","4/5","3/8"],"right":0,"why":"Multiply both numbers by 2.","hint":"Multiply the top and the bottom by the same number."},
        {"p":"practice","d":"medium","ask":"Which number is missing? 2/5 = ?/15","options":["6","3","10"],"right":0,"why":"5 times 3 is 15, so 2 times 3 is 6.","hint":"What do you multiply 5 by to get 15?"},
        {"p":"practice","d":"hard","ask":"Which fraction is NOT equal to 2/3?","options":["4/6","10/15","5/6"],"right":2,"why":"5/6 is not 2/3 with both numbers multiplied by the same number.","hint":"Check each one by dividing back."},
        {"p":"practice","d":"hard","ask":"What is 12/18 written with the smallest numbers?","options":["6/9","2/3","4/6"],"right":1,"why":"Divide both numbers by 6.","hint":"Find the biggest number that divides both 12 and 18."},
        {"p":"check","d":"medium","ask":"Which fraction is equal to 2/5?","options":["4/10","4/5","2/10"],"right":0,"why":"Multiply both numbers by 2.","hint":"Do the same to the top and the bottom."},
        {"p":"check","d":"hard","ask":"Which number is missing? 9/12 = 3/?","options":["4","6","9"],"right":0,"why":"Divide both numbers by 3.","hint":"What do you divide 9 by to get 3?"},
        {"p":"check","d":"medium","ask":"5/10 and 1/2 are equal.","options":["True","False"],"right":0,"why":"Divide both numbers of 5/10 by 5.","hint":"Divide the top and the bottom by 5."},
        {"p":"check","d":"hard","ask":"Which fraction is equal to 15/20?","options":["3/5","3/4","5/4"],"right":1,"why":"Divide both numbers by 5.","hint":"Find a number that divides 15 and 20."},
        {"p":"check","d":"medium","ask":"Which fraction is equal to 1/4?","options":["3/12","3/4","1/8"],"right":0,"why":"Multiply both numbers by 3.","hint":"Multiply the top and the bottom by the same number."},
        {"p":"check","d":"hard","ask":"Which pair is NOT equal?","options":["1/3 and 3/9","2/7 and 4/14","3/5 and 5/3"],"right":2,"why":"5/3 is more than 1, and 3/5 is less than 1.","hint":"Check whether each pair is multiplied by the same number."}]');
    perform pg_temp.act_as(t);
    perform public.build_class_plans(room);
    perform pg_temp.work_step(s[4], room, compare, true, 1);
    perform pg_temp.work_step(s[2], room, compare, false, 2);
    perform pg_temp.work_step(s[1], room, compare, true, 0, '101');

    -- Class 2: practice is finished, so the agent should compare the first check with the follow-up.
    perform pg_temp.act_as(null);
    room := pg_temp.school_class(school, owner, t, s, 'Grade 8 Science', 8, 'Science');
    select * into l from pg_temp.add_lesson(t, room, 'How plants make food',
      'Photosynthesis lets a plant turn sunlight, water and carbon dioxide into sugar and oxygen. It happens mostly in the leaves, inside chloroplasts. Chlorophyll is the green pigment that captures the light. Roots take in the water, and carbon dioxide enters through tiny holes in the leaves.',
      'Explain what a plant needs to make its own food.',
      '[{"ask":"Which gas does a plant take in to make food?","options":["Carbon dioxide","Oxygen","Nitrogen"],"right":0,"why":"The plant uses carbon dioxide and releases oxygen."},
        {"ask":"Where does photosynthesis mostly happen?","options":["In the roots","In the leaves","In the seeds"],"right":1,"why":"Leaves hold most of the chloroplasts."},
        {"ask":"A plant can make food without any light.","options":["True","False"],"right":1,"why":"Light gives the energy for photosynthesis."}]');
    for i in 1..5 loop perform pg_temp.answer(s[i], l.challenge, (array['010', '001', '010', '011', '000'])[i], l.assignment); end loop;

    perform pg_temp.act_as(t);
    insert into public.interventions (teacher_id, classroom_id, lesson_id, objective_id, title, rationale, status, scope, reviewed_revision, plan)
    values (t, room, l.lesson, l.objective, 'Practice: Explain what a plant needs to make its own food.', '33% of 15 answers on this objective were correct, from 5 students (first check).', 'draft', 'class', 'v1:3:3',
      jsonb_build_object('version', 'v1', 'rationale', '33% of 15 answers on this objective were correct, from 5 students (first check).',
        'target', jsonb_build_object('classroomId', room, 'lessonId', l.lesson, 'objectiveId', l.objective, 'objectiveStatement', 'Explain what a plant needs to make its own food.', 'scope', 'class', 'studentId', null),
        'evidence', jsonb_build_object('analysisId', null, 'classStudentsWithAnswers', 5, 'objectiveAttempts', 15, 'objectiveStudentsAttempted', 5, 'insufficientEvidence', false, 'limitations', '[]'::jsonb),
        'practice', '{"questionCount":3,"difficultyMix":{"medium":3}}'::jsonb, 'followUp', '{"questionCount":3,"difficultyMix":{"medium":3}}'::jsonb))
    returning id into practice;
    insert into public.assessments (lesson_id, teacher_id, intervention_id, title, kind, status) values (l.lesson, t, practice, 'How plants make food: practice', 'practice', 'draft') returning id into v_practice;
    insert into public.assessments (lesson_id, teacher_id, intervention_id, title, kind, status) values (l.lesson, t, practice, 'How plants make food: follow-up', 'follow_up', 'draft') returning id into v_follow;
    perform pg_temp.add_questions(v_practice, l.objective,
      '[{"ask":"What do the roots take in for photosynthesis?","options":["Water","Sugar","Light"],"right":0,"why":"Roots take in water from the soil."},
        {"ask":"What does the plant release during photosynthesis?","options":["Carbon dioxide","Soil","Oxygen"],"right":2,"why":"Oxygen is released as sugar is made."},
        {"ask":"Carbon dioxide enters the plant through the leaves.","options":["True","False"],"right":0,"why":"It enters through tiny holes in the leaves."}]');
    perform pg_temp.add_questions(v_follow, l.objective,
      '[{"ask":"Which of these does a plant need to make sugar?","options":["Oxygen","Carbon dioxide","Salt"],"right":1,"why":"Carbon dioxide and water become sugar."},
        {"ask":"What gives the plant the energy to make food?","options":["Soil","Wind","Sunlight"],"right":2,"why":"Chlorophyll captures sunlight."},
        {"ask":"A plant needs water to make its food.","options":["True","False"],"right":0,"why":"Water is one of the things it needs."}]');
    update public.interventions set practice_assessment_id = v_practice, follow_up_assessment_id = v_follow where id = practice;
    update public.interventions set status = 'approved', approved_at = now(), reviewed_at = now(), reviewed_by = t, reviewed_revision = 'v1:3:3' where id = practice;
    perform public.assign_intervention(practice);
    for i in 1..5 loop
      perform pg_temp.answer(s[i], v_practice, (array['110', '101', '111', '111', '011'])[i]);
      perform pg_temp.answer(s[i], v_follow, (array['111', '101', '110', '111', '011'])[i]);
    end loop;

    -- Class 3: one student answered. The agent should say that it needs more answers.
    perform pg_temp.act_as(null);
    room := pg_temp.school_class(school, owner, t, s, 'Grade 7 Science', 7, 'Science');
    select * into l from pg_temp.add_lesson(t, room, 'Life in the soil',
      'Healthy soil is full of living things. Worms open air spaces, and bacteria and fungi break down dead leaves into nutrients that roots can take in.',
      'Describe how living things keep soil healthy.',
      '[{"ask":"What do worms do for soil?","options":["Open air spaces","Block the water","Remove nutrients"],"right":0,"why":"Air and water move through their tunnels."},
        {"ask":"Fungi break down dead leaves.","options":["True","False"],"right":0,"why":"This returns nutrients to the soil."}]');
    perform pg_temp.answer(s[2], l.challenge, '00', l.assignment);
  end loop;
  perform pg_temp.act_as(null);
end $$;

commit;

-- What was added. Nothing here is secret.
select (select count(*) from auth.users where email like '%@nabta.test') as accounts,
       (select count(*) from public.classrooms c join public.schools s on s.id = c.school_id where s.name = 'NABTA Demo School') as school_classes,
       (select count(*) from public.student_plans p join public.classrooms c on c.id = p.classroom_id join public.schools s on s.id = c.school_id where s.name = 'NABTA Demo School') as student_plans,
       (select plan || ' until ' || valid_until::date from public.school_plans p join public.schools s on s.id = p.school_id where s.name = 'NABTA Demo School') as school_plan;