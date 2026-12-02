-- Phase 5 lifecycle regression — transactional, isolated, rolls back.
-- Covers review guard, question edit invalidation, assignment, student access,
-- practice/follow-up ordering, submission/grading, evaluation and answer-key RLS.
\set ON_ERROR_STOP on
\pset pager off

begin;

create temp table phase5_results (id serial primary key, name text, ok boolean, detail text);
grant all on phase5_results to public;
grant all on sequence phase5_results_id_seq to public;

create function pg_temp.chk(p_name text, p_ok boolean, p_detail text default '') returns void
language plpgsql as $$
begin
  insert into phase5_results(name, ok, detail) values (p_name, coalesce(p_ok,false), coalesce(p_detail,''));
  raise notice 'PHASE5|%|%|%', p_name, coalesce(p_ok,false), coalesce(p_detail,'');
end $$;

create function pg_temp.expect_error(p_name text, p_sql text) returns void
language plpgsql as $$
begin
  begin
    execute p_sql;
    perform pg_temp.chk(p_name, false, 'no error raised');
  exception when others then
    perform pg_temp.chk(p_name, true, left(sqlerrm, 180));
  end;
end $$;

grant execute on function pg_temp.chk(text, boolean, text) to public;
grant execute on function pg_temp.expect_error(text, text) to public;

insert into public.lessons(id,teacher_id,title,content)
values ('b2000000-0000-4000-8000-000000000001','7e000000-0000-4000-8000-000000000001','Phase5 lifecycle fixture','Equivalent fractions can be compared by finding a common denominator.');
insert into public.lesson_assignments(lesson_id,classroom_id)
values ('b2000000-0000-4000-8000-000000000001','7e000000-0000-4000-8000-000000000010');
insert into public.interventions(id,teacher_id,classroom_id,lesson_id,title,rationale,status,scope,plan)
values ('b2100000-0000-4000-8000-000000000001','7e000000-0000-4000-8000-000000000001','7e000000-0000-4000-8000-000000000010','b2000000-0000-4000-8000-000000000001','Lifecycle fixture','fixture','draft','class','{}');
insert into public.assessments(id,lesson_id,teacher_id,intervention_id,title,kind,status)
values ('b2200000-0000-4000-8000-000000000001','b2000000-0000-4000-8000-000000000001','7e000000-0000-4000-8000-000000000001','b2100000-0000-4000-8000-000000000001','Practice fixture','practice','draft'),
       ('b2300000-0000-4000-8000-000000000001','b2000000-0000-4000-8000-000000000001','7e000000-0000-4000-8000-000000000001','b2100000-0000-4000-8000-000000000001','Follow-up fixture','follow_up','draft');
update public.interventions set practice_assessment_id='b2200000-0000-4000-8000-000000000001', follow_up_assessment_id='b2300000-0000-4000-8000-000000000001' where id='b2100000-0000-4000-8000-000000000001';
insert into public.questions(id,assessment_id,position,kind,prompt,options,objective_id,difficulty)
values ('b2400000-0000-4000-8000-000000000001','b2200000-0000-4000-8000-000000000001',0,'multiple_choice','Which fraction is greater: 2/3 or 3/5?',array['2/3','3/5','Equal'],null,'easy'),
       ('b2500000-0000-4000-8000-000000000001','b2300000-0000-4000-8000-000000000001',0,'multiple_choice','Which fraction is greater: 3/4 or 5/8?',array['3/4','5/8','Equal'],null,'easy');
insert into public.answer_keys(question_id,correct_index,explanation)
values ('b2400000-0000-4000-8000-000000000001',0,'2/3 = 10/15 and 3/5 = 9/15'),('b2500000-0000-4000-8000-000000000001',0,'3/4 = 6/8 and 6/8 > 5/8');

select set_config('request.jwt.claims','{"sub":"7e000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
select pg_temp.chk('draft created',(select status='draft' from public.interventions where id='b2100000-0000-4000-8000-000000000001'),'');
select pg_temp.expect_error('unreviewed approval rejected','update public.interventions set status=''approved'', approved_at=now() where id=''b2100000-0000-4000-8000-000000000001''');
update public.interventions set reviewed_at=now(), reviewed_by='7e000000-0000-4000-8000-000000000001', reviewed_revision='v1:1:1', status='approved', approved_at=now() where id='b2100000-0000-4000-8000-000000000001';
select pg_temp.chk('reviewed approval accepted',(select status='approved' from public.interventions where id='b2100000-0000-4000-8000-000000000001'),'');

select public.save_intervention_questions('b2100000-0000-4000-8000-000000000001', jsonb_build_array(
  jsonb_build_object('id','b2400000-0000-4000-8000-000000000001','prompt','Edited: which fraction is greater, 2/3 or 3/5?','options',jsonb_build_array('2/3','3/5','Equal'),'correctIndex',0,'position',1,'explanation','common denominator 15'),
  jsonb_build_object('id','b2500000-0000-4000-8000-000000000001','prompt','Edited: which fraction is greater, 3/4 or 5/8?','options',jsonb_build_array('3/4','5/8'),'correctIndex',0,'position',0,'explanation','common denominator 8')
));
select pg_temp.chk('question edit invalidates review',(select status='draft' and reviewed_at is null and approved_at is null from public.interventions where id='b2100000-0000-4000-8000-000000000001'),'');
select pg_temp.chk('question prompt edited',(select prompt like 'Edited:%' from public.questions where id='b2400000-0000-4000-8000-000000000001'),'');
select pg_temp.chk('answer key edited',(select correct_index=0 from public.answer_keys where question_id='b2400000-0000-4000-8000-000000000001'),'');

update public.interventions set reviewed_at=now(), reviewed_by='7e000000-0000-4000-8000-000000000001', reviewed_revision='v1:2:2', status='approved', approved_at=now() where id='b2100000-0000-4000-8000-000000000001';
select public.assign_intervention('b2100000-0000-4000-8000-000000000001');
select pg_temp.chk('assignment publishes activities',(select count(*)=2 from public.assessments where intervention_id='b2100000-0000-4000-8000-000000000001' and status='published'),'');

create temp table phase5_answers as
select 'b2200000-0000-4000-8000-000000000001'::uuid as assessment_id, (select jsonb_object_agg(q.id,k.correct_index) from public.questions q join public.answer_keys k on k.question_id=q.id where q.assessment_id='b2200000-0000-4000-8000-000000000001') as answers
union all
select 'b2300000-0000-4000-8000-000000000001'::uuid, (select jsonb_object_agg(q.id,k.correct_index) from public.questions q join public.answer_keys k on k.question_id=q.id where q.assessment_id='b2300000-0000-4000-8000-000000000001');
grant select on phase5_answers to authenticated;

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"7e000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
select pg_temp.chk('practice visible before completion',public.student_can_access_activity('b2200000-0000-4000-8000-000000000001'),'');
select pg_temp.chk('follow-up hidden before completion',not public.student_can_access_activity('b2300000-0000-4000-8000-000000000001'),'');
select pg_temp.expect_error('follow-up submission blocked before practice','select public.submit_challenge(''b2300000-0000-4000-8000-000000000001'',(select answers from phase5_answers where assessment_id=''b2300000-0000-4000-8000-000000000001''))');
select public.submit_challenge('b2200000-0000-4000-8000-000000000001',(select answers from phase5_answers where assessment_id='b2200000-0000-4000-8000-000000000001'));
select pg_temp.chk('practice submission unlocks follow-up',public.student_can_access_activity('b2300000-0000-4000-8000-000000000001'),'');
select public.submit_challenge('b2300000-0000-4000-8000-000000000001',(select answers from phase5_answers where assessment_id='b2300000-0000-4000-8000-000000000001'));
select pg_temp.chk('student cannot read answer keys',(select count(*)=0 from public.answer_keys),'');
reset role;

select set_config('request.jwt.claims','{"sub":"7e000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
select pg_temp.expect_error('edit after submissions blocked','select public.save_intervention_questions(''b2100000-0000-4000-8000-000000000001'', ''[]''::jsonb)');
select public.evaluate_intervention('b2100000-0000-4000-8000-000000000001');
select pg_temp.chk('evaluation persisted',(select count(*)=1 from public.intervention_evaluations where intervention_id='b2100000-0000-4000-8000-000000000001'),'');
select pg_temp.chk('intervention evaluated',(select status='evaluated' from public.interventions where id='b2100000-0000-4000-8000-000000000001'),'');
select 'PHASE5_LIFECYCLE|' || count(*) filter (where ok) || ' passed|' || count(*) filter (where not ok) || ' failed' as summary from phase5_results;
select name, detail from phase5_results where not ok order by id;

rollback;
