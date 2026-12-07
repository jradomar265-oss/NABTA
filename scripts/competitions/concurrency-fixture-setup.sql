-- Disposable Phase 7 concurrency fixture. All IDs are fixture-scoped.
\set ON_ERROR_STOP on
begin;

insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at) values
 ('00000000-0000-0000-0000-000000000000','f7100000-0000-4000-8000-000000000001','authenticated','authenticated','phase7-conc-1@test.local',now(),now()),
 ('00000000-0000-0000-0000-000000000000','f7100000-0000-4000-8000-000000000002','authenticated','authenticated','phase7-conc-2@test.local',now(),now())
on conflict (id) do nothing;

insert into public.profiles (id, role, display_name) values
 ('f7100000-0000-4000-8000-000000000001','student','Conc Student 1'),
 ('f7100000-0000-4000-8000-000000000002','student','Conc Student 2')
on conflict (id) do update set display_name=excluded.display_name;

insert into public.classrooms (id, teacher_id, name) values
 ('f7000000-0000-4000-8000-000000000001','7e000000-0000-4000-8000-000000000001','Concurrency Fixture Class')
on conflict (id) do update set name=excluded.name;

insert into public.classroom_memberships (classroom_id, student_id, joined_at) values
 ('f7000000-0000-4000-8000-000000000001','f7100000-0000-4000-8000-000000000001',now()-interval '20 days'),
 ('f7000000-0000-4000-8000-000000000001','f7100000-0000-4000-8000-000000000002',now()-interval '20 days')
on conflict (classroom_id, student_id) do update set joined_at=excluded.joined_at;

insert into public.lessons (id, teacher_id, title, content) values
 ('f7200000-0000-4000-8000-000000000001','7e000000-0000-4000-8000-000000000001','Concurrency Lesson 1','Fixture lesson one for concurrency verification.'),
 ('f7200000-0000-4000-8000-000000000002','7e000000-0000-4000-8000-000000000001','Concurrency Lesson 2','Fixture lesson two for concurrency verification.'),
 ('f7200000-0000-4000-8000-000000000003','7e000000-0000-4000-8000-000000000001','Concurrency Lesson 3','Fixture lesson three: a challenge nobody has submitted yet (one submission per activity, migration 068).')
on conflict (id) do update set content=excluded.content;

insert into public.lesson_assignments (lesson_id, classroom_id) values
 ('f7200000-0000-4000-8000-000000000001','f7000000-0000-4000-8000-000000000001'),
 ('f7200000-0000-4000-8000-000000000002','f7000000-0000-4000-8000-000000000001'),
 ('f7200000-0000-4000-8000-000000000003','f7000000-0000-4000-8000-000000000001')
on conflict (lesson_id, classroom_id) do nothing;

insert into public.assessments (id, lesson_id, teacher_id, title, status, kind) values
 ('f7300000-0000-4000-8000-000000000001','f7200000-0000-4000-8000-000000000001','7e000000-0000-4000-8000-000000000001','Concurrency Challenge 1','published','challenge'),
 ('f7300000-0000-4000-8000-000000000002','f7200000-0000-4000-8000-000000000002','7e000000-0000-4000-8000-000000000001','Concurrency Challenge 2','published','challenge'),
 ('f7300000-0000-4000-8000-000000000003','f7200000-0000-4000-8000-000000000003','7e000000-0000-4000-8000-000000000001','Concurrency Challenge 3','published','challenge')
on conflict (id) do update set status='published';

insert into public.questions (id, assessment_id, position, kind, prompt, options) values
 ('f7400000-0000-4000-8000-000000000001','f7300000-0000-4000-8000-000000000001',0,'multiple_choice','Fixture question 1',array['A','B']),
 ('f7400000-0000-4000-8000-000000000002','f7300000-0000-4000-8000-000000000002',0,'multiple_choice','Fixture question 2',array['A','B']),
 ('f7400000-0000-4000-8000-000000000003','f7300000-0000-4000-8000-000000000003',0,'multiple_choice','Fixture question 3',array['A','B'])
on conflict (id) do update set prompt=excluded.prompt;

insert into public.answer_keys (question_id, correct_index, explanation) values
 ('f7400000-0000-4000-8000-000000000001',0,'Fixture answer 1'),
 ('f7400000-0000-4000-8000-000000000002',0,'Fixture answer 2'),
 ('f7400000-0000-4000-8000-000000000003',0,'Fixture answer 3')
on conflict (question_id) do update set correct_index=excluded.correct_index;

insert into public.submissions (student_id, assessment_id, attempt_no, score, total, submitted_at) values
 ('f7100000-0000-4000-8000-000000000001','f7300000-0000-4000-8000-000000000001',1,1,1,now()-interval '3 days'),
 ('f7100000-0000-4000-8000-000000000002','f7300000-0000-4000-8000-000000000001',1,1,1,now()-interval '3 days'),
 ('f7100000-0000-4000-8000-000000000001','f7300000-0000-4000-8000-000000000002',1,1,1,now()-interval '3 days'),
 ('f7100000-0000-4000-8000-000000000002','f7300000-0000-4000-8000-000000000002',1,1,1,now()-interval '3 days')
on conflict (student_id, assessment_id, attempt_no) do nothing;

-- Create two settled-eligible competitions through the real RPCs as the teacher.
set local role authenticated;
set local request.jwt.claims = '{"sub":"7e000000-0000-4000-8000-000000000001","role":"authenticated"}';

select public.create_competition_draft(
  'f7000000-0000-4000-8000-000000000001','f7300000-0000-4000-8000-000000000001',
  'Concurrency Competition 1', now()-interval '10 days', now()+interval '2 seconds', 25, 5, 0, 2);
select public.publish_competition((select id from public.competitions where title='Concurrency Competition 1'));
select public.create_competition_draft(
  'f7000000-0000-4000-8000-000000000001','f7300000-0000-4000-8000-000000000002',
  'Concurrency Competition 2', now()-interval '10 days', now()+interval '2 seconds', 25, 5, 0, 2);
select public.publish_competition((select id from public.competitions where title='Concurrency Competition 2'));
select pg_sleep(3);
select public.close_competition((select id from public.competitions where title='Concurrency Competition 1'), null);
select public.close_competition((select id from public.competitions where title='Concurrency Competition 2'), null);
select public.award_competition_xp((select id from public.competitions where title='Concurrency Competition 1'));
select public.award_competition_xp((select id from public.competitions where title='Concurrency Competition 2'));
reset role;

commit;
