-- Phase 5 per-student lifecycle regression — transactional rollback only.
-- Target is the actual student2@test.com auth user (...0003 / Omar).
-- Non-target is student@test.com (...0002 / Amina) in the same classroom.
-- This guards the earlier fixture mistake where the target ID belonged to the
-- non-target email account.
\set ON_ERROR_STOP on
\pset pager off

begin;

create temp table ps_results (id serial primary key, name text, ok boolean, detail text);
grant all on ps_results to public;
grant all on sequence ps_results_id_seq to public;
create function pg_temp.chk(p_name text, p_ok boolean, p_detail text default '') returns void language plpgsql as $$
begin
  insert into ps_results(name, ok, detail) values (p_name, coalesce(p_ok,false), coalesce(p_detail,''));
  raise notice 'PS|%|%|%', p_name, coalesce(p_ok,false), coalesce(p_detail,'');
end $$;
create function pg_temp.expect_error(p_name text, p_sql text) returns void language plpgsql as $$
begin
  begin execute p_sql; perform pg_temp.chk(p_name,false,'no error raised');
  exception when others then perform pg_temp.chk(p_name,true,left(sqlerrm,160)); end;
end $$;
grant execute on function pg_temp.chk(text,boolean,text) to public;
grant execute on function pg_temp.expect_error(text,text) to public;

insert into public.lessons(id,teacher_id,title,content) values ('b4000000-0000-4000-8000-000000000001','7e000000-0000-4000-8000-000000000001','Per-student fixture','Fractions need common denominators for comparison.');
insert into public.lesson_assignments(lesson_id,classroom_id) values ('b4000000-0000-4000-8000-000000000001','7e000000-0000-4000-8000-000000000010');
insert into public.interventions(id,teacher_id,classroom_id,lesson_id,title,rationale,status,scope,student_id,plan)
values ('b4000000-0000-4000-8000-000000000002','7e000000-0000-4000-8000-000000000001','7e000000-0000-4000-8000-000000000010','b4000000-0000-4000-8000-000000000001','Student fixture','fixture','draft','student','7e000000-0000-4000-8000-000000000003','{}');
insert into public.assessments(id,lesson_id,teacher_id,intervention_id,title,kind,status)
values ('b4000000-0000-4000-8000-000000000003','b4000000-0000-4000-8000-000000000001','7e000000-0000-4000-8000-000000000001','b4000000-0000-4000-8000-000000000002','Practice','practice','published'),
       ('b4000000-0000-4000-8000-000000000004','b4000000-0000-4000-8000-000000000001','7e000000-0000-4000-8000-000000000001','b4000000-0000-4000-8000-000000000002','Follow-up','follow_up','published');
update public.interventions set practice_assessment_id='b4000000-0000-4000-8000-000000000003', follow_up_assessment_id='b4000000-0000-4000-8000-000000000004' where id='b4000000-0000-4000-8000-000000000002';
insert into public.questions(id,assessment_id,position,kind,prompt,options,difficulty)
values ('b4000000-0000-4000-8000-000000000005','b4000000-0000-4000-8000-000000000003',0,'multiple_choice','Which is greater: 2/3 or 3/5?',array['2/3','3/5'],'medium'),
       ('b4000000-0000-4000-8000-000000000006','b4000000-0000-4000-8000-000000000004',0,'multiple_choice','Which is greater: 3/4 or 5/8?',array['3/4','5/8'],'medium');
insert into public.answer_keys(question_id,correct_index,explanation) values ('b4000000-0000-4000-8000-000000000005',0,'common denominator'),('b4000000-0000-4000-8000-000000000006',0,'common denominator');
select set_config('request.jwt.claims','{"sub":"7e000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
update public.interventions set status='assigned', approved_at=now(), reviewed_at=now(), reviewed_by='7e000000-0000-4000-8000-000000000001', reviewed_revision='v1:1:1' where id='b4000000-0000-4000-8000-000000000002';
create temp table ps_answers as select jsonb_object_agg(q.id,k.correct_index) as a from public.questions q join public.answer_keys k on k.question_id=q.id where q.assessment_id='b4000000-0000-4000-8000-000000000003';
grant select on ps_answers to authenticated;
select pg_temp.chk('scope/student consistent',(select scope='student' and student_id='7e000000-0000-4000-8000-000000000003' from public.interventions where id='b4000000-0000-4000-8000-000000000002'),'');

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"7e000000-0000-4000-8000-000000000003","role":"authenticated"}',true);
select pg_temp.chk('target practice visible',public.student_can_access_activity('b4000000-0000-4000-8000-000000000003'),'');
select pg_temp.chk('target follow-up hidden before practice',not public.student_can_access_activity('b4000000-0000-4000-8000-000000000004'),'');
reset role;

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"7e000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
select pg_temp.chk('same-class non-target denied practice',not public.student_can_access_activity('b4000000-0000-4000-8000-000000000003'),'');
select pg_temp.chk('same-class non-target denied follow-up',not public.student_can_access_activity('b4000000-0000-4000-8000-000000000004'),'');
select pg_temp.expect_error('unauthorized follow-up submission blocked','select public.submit_challenge(''b4000000-0000-4000-8000-000000000004'',(select a from ps_answers))');
reset role;

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"7e000000-0000-4000-8000-000000000004","role":"authenticated"}',true);
select pg_temp.chk('outside-class student denied practice',not public.student_can_access_activity('b4000000-0000-4000-8000-000000000003'),'');
reset role;

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"7e000000-0000-4000-8000-000000000003","role":"authenticated"}',true);
select public.submit_challenge('b4000000-0000-4000-8000-000000000003',(select a from ps_answers));
select pg_temp.chk('target follow-up unlocks after practice',public.student_can_access_activity('b4000000-0000-4000-8000-000000000004'),'');
reset role;

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"7e000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
select pg_temp.chk('non-target remains denied after target practice',
  not public.student_can_access_activity('b4000000-0000-4000-8000-000000000003')
  and not public.student_can_access_activity('b4000000-0000-4000-8000-000000000004'), '');
reset role;

select 'PHASE5_PERSONALIZED|' || count(*) filter (where ok) || ' passed|' || count(*) filter (where not ok) || ' failed' as summary from ps_results;
select name, detail from ps_results where not ok order by id;
rollback;
