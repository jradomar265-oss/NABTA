-- Phase 6 Step 3 — recommendations, lifecycle, RLS and adversarial checks.
-- Transactional rollback only; no persistent test data.
\set ON_ERROR_STOP on
\pset pager off

begin;

create temp table phase6_results (id serial primary key, name text, ok boolean, detail text);
grant all on phase6_results to public;
grant all on sequence phase6_results_id_seq to public;
create temp table p6_ids (key text primary key, id uuid);
grant all on p6_ids to public;
create function pg_temp.chk(p_name text, p_ok boolean, p_detail text default '') returns void language plpgsql as $$
begin
  insert into phase6_results(name, ok, detail) values (p_name, coalesce(p_ok, false), coalesce(p_detail, ''));
  raise notice 'P6|%|%|%', p_name, coalesce(p_ok, false), coalesce(p_detail, '');
end $$;
create function pg_temp.expect_error(p_name text, p_sql text) returns void language plpgsql as $$
begin
  begin
    execute p_sql;
    perform pg_temp.chk(p_name, false, 'no error raised');
  exception when others then
    perform pg_temp.chk(p_name, true, left(sqlerrm, 160));
  end;
end $$;
grant execute on function pg_temp.chk(text, boolean, text) to public;
grant execute on function pg_temp.expect_error(text, text) to public;

create temp table p6_signing (secret text not null);
insert into p6_signing values (encode(extensions.gen_random_bytes(32), 'hex'));
grant select on p6_signing to public;
select vault.create_secret(
  (select secret from p6_signing),
  'phase6_recommendation_signing_secret',
  'local test-only secret'
);
create function pg_temp.phase6_token(
  p_student uuid,
  p_exp timestamptz default now() + interval '2 minutes',
  p_jti uuid default gen_random_uuid()
) returns text language sql as $$
  with payload as (
    select jsonb_build_object(
      'studentId', p_student::text,
      'operation', 'refresh',
      'exp', extract(epoch from p_exp),
      'jti', p_jti::text
    )::text as p
  )
  select p || '|' || encode(extensions.hmac(p::bytea, (select secret from p6_signing)::bytea, 'sha256'), 'hex') from payload
$$;
grant execute on function pg_temp.phase6_token(uuid, timestamptz, uuid) to public;

create function pg_temp.refresh_with_token(p_recommendations jsonb) returns integer language sql as $$
  select public.refresh_learning_recommendations(
    p_recommendations,
    pg_temp.phase6_token('7e000000-0000-4000-8000-000000000003')
  )
$$;
grant execute on function pg_temp.refresh_with_token(jsonb) to public;

-- Fixtures: teacher 0001, class 7e...010, target student 0003, other student 0002.
insert into public.lessons(id,teacher_id,title,content)
values ('b8100000-0000-4000-8000-000000000001','7e000000-0000-4000-8000-000000000001','Phase6 recommendations fixture','Equivalent fractions can be compared after finding a common denominator.');
insert into public.lesson_objectives(id,lesson_id,teacher_id,position,statement,approved)
values ('b8100000-0000-4000-8000-000000000011','b8100000-0000-4000-8000-000000000001','7e000000-0000-4000-8000-000000000001',0,'Compare fractions with unlike denominators.',true),
       ('b8100000-0000-4000-8000-000000000012','b8100000-0000-4000-8000-000000000001','7e000000-0000-4000-8000-000000000001',1,'Explain equivalent fractions.',true),
       ('b8100000-0000-4000-8000-000000000013','b8100000-0000-4000-8000-000000000001','7e000000-0000-4000-8000-000000000001',2,'Compare fractions in context.',true),
       ('b8100000-0000-4000-8000-000000000014','b8100000-0000-4000-8000-000000000001','7e000000-0000-4000-8000-000000000001',3,'Use number lines.',true),
       ('b8100000-0000-4000-8000-000000000015','b8100000-0000-4000-8000-000000000001','7e000000-0000-4000-8000-000000000001',4,'Explain fraction size.',true);
insert into public.lesson_assignments(lesson_id,classroom_id,assigned_at)
values ('b8100000-0000-4000-8000-000000000001','7e000000-0000-4000-8000-000000000010',now()-interval '2 days');
insert into public.assessments(id,lesson_id,teacher_id,title,kind,status)
values ('b8100000-0000-4000-8000-000000000021','b8100000-0000-4000-8000-000000000001','7e000000-0000-4000-8000-000000000001','Phase6 baseline challenge','challenge','published');

-- A second classroom owned by student 0002: teacher 0001 must not read its recs.
insert into public.classrooms(id,teacher_id,name,join_code,grade_level,subject)
values ('b8100000-0000-4000-8000-000000000031','7e000000-0000-4000-8000-000000000002','Other classroom','P6FAKE',8,'Science');
insert into public.classroom_memberships(classroom_id,student_id)
values ('b8100000-0000-4000-8000-000000000031','7e000000-0000-4000-8000-000000000003');
insert into public.lesson_assignments(lesson_id,classroom_id,assigned_at)
values ('b8100000-0000-4000-8000-000000000001','b8100000-0000-4000-8000-000000000031',now()-interval '1 day');

select set_config('request.jwt.claims','{"sub":"7e000000-0000-4000-8000-000000000003","role":"authenticated"}',true);
set local role authenticated;
-- A valid recommendation for target student 0003 in the normal class.
select pg_temp.chk('refresh creates recommendation', pg_temp.refresh_with_token(jsonb_build_array(jsonb_build_object(
  'classroomId','7e000000-0000-4000-8000-000000000010',
  'lessonId','b8100000-0000-4000-8000-000000000001',
  'objectiveId','b8100000-0000-4000-8000-000000000011',
  'assessmentId','b8100000-0000-4000-8000-000000000021',
  'source','objective_gap',
  'rationale','A short practice on comparing fractions could help.',
  'evidence',jsonb_build_object('answers',6,'correct',2,'accuracy',0.33,'occasions',2,'evidenceState','usable'),
  'evidenceState','usable','comparable',true
))) = 1, '');
select pg_temp.chk('one active recommendation per objective', (select count(*) = 1 from public.learning_recommendations where student_id='7e000000-0000-4000-8000-000000000003' and objective_id='b8100000-0000-4000-8000-000000000011'), '');
insert into p6_ids(key,id)
select 'rec1', id from public.learning_recommendations
 where student_id='7e000000-0000-4000-8000-000000000003'
   and objective_id='b8100000-0000-4000-8000-000000000011';
select pg_temp.chk('refresh is idempotent', pg_temp.refresh_with_token(jsonb_build_array(jsonb_build_object(
  'classroomId','7e000000-0000-4000-8000-000000000010',
  'lessonId','b8100000-0000-4000-8000-000000000001',
  'objectiveId','b8100000-0000-4000-8000-000000000011',
  'assessmentId','b8100000-0000-4000-8000-000000000021',
  'source','objective_gap',
  'rationale','A short practice on comparing fractions could help.',
  'evidence',jsonb_build_object('answers',6,'correct',2,'accuracy',0.33,'occasions',2,'evidenceState','usable'),
  'evidenceState','usable','comparable',true
))) = 1, '');
select pg_temp.chk('no duplicate recommendation after refresh', (select count(*) = 1 from public.learning_recommendations where student_id='7e000000-0000-4000-8000-000000000003' and objective_id='b8100000-0000-4000-8000-000000000011'), '');

-- Cross-class student cannot read the target's recommendations.
reset role;
select set_config('request.jwt.claims','{"sub":"7e000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
set local role authenticated;
select pg_temp.chk('other student cannot read target recommendation', (select count(*) = 0 from public.learning_recommendations where student_id='7e000000-0000-4000-8000-000000000003'), '');
select pg_temp.chk('other student cannot read target events', (select count(*) = 0 from public.learning_recommendation_events where student_id='7e000000-0000-4000-8000-000000000003'), '');
select pg_temp.expect_error('student cannot insert events directly', 'insert into public.learning_recommendation_events (recommendation_id,student_id,event_type) values ((select id from p6_ids where key=''rec1''),''7e000000-0000-4000-8000-000000000002'',''shown'')');
select pg_temp.expect_error('student cannot insert recommendations directly', 'insert into public.learning_recommendations (student_id,classroom_id,lesson_id,objective_id,source,status,rationale,evidence,evidence_state) values (''7e000000-0000-4000-8000-000000000002'',''7e000000-0000-4000-8000-000000000010'',''b8100000-0000-4000-8000-000000000001'',''b8100000-0000-4000-8000-000000000012'',''objective_gap'',''active'',''forged recommendation'',''{}''::jsonb,''usable'')');
select pg_temp.expect_error('student cannot update recommendation directly', 'update public.learning_recommendations set rationale = ''forged'' where objective_id=''b8100000-0000-4000-8000-000000000011''');
reset role;

-- Target student sees own recommendation and lifecycle is enforced.
select set_config('request.jwt.claims','{"sub":"7e000000-0000-4000-8000-000000000003","role":"authenticated"}',true);
set local role authenticated;
select pg_temp.chk('target student reads own recommendation', (select count(*) = 1 from public.learning_recommendations where objective_id='b8100000-0000-4000-8000-000000000011'), '');
select pg_temp.expect_error('started before shown is rejected', 'select public.record_learning_recommendation_event((select id from p6_ids where key=''rec1''),''started'',''{}''::jsonb)');
select public.record_learning_recommendation_event((select id from p6_ids where key='rec1'),'shown','{}'::jsonb);
select public.record_learning_recommendation_event((select id from p6_ids where key='rec1'),'shown','{}'::jsonb);
select pg_temp.chk('repeated shown event is idempotent', (select count(*) = 1 from public.learning_recommendation_events where recommendation_id=(select id from p6_ids where key='rec1') and event_type='shown'), '');
select public.record_learning_recommendation_event((select id from p6_ids where key='rec1'),'started','{}'::jsonb);
select pg_temp.chk('shown to started transition', (select status='started' from public.learning_recommendations where id=(select id from p6_ids where key='rec1')), '');
reset role;

-- Forged completion: submission belongs to another student.
insert into public.submissions(student_id,assessment_id,score,total)
values ('7e000000-0000-4000-8000-000000000002','b8100000-0000-4000-8000-000000000021',1,3);
select set_config('request.jwt.claims','{"sub":"7e000000-0000-4000-8000-000000000003","role":"authenticated"}',true);
set local role authenticated;
select pg_temp.expect_error('completion with another student submission is rejected', 'select public.record_learning_recommendation_completion((select id from p6_ids where key=''rec1''),(select id from public.submissions where student_id=''7e000000-0000-4000-8000-000000000002'' and assessment_id=''b8100000-0000-4000-8000-000000000021'' limit 1))');
reset role;
insert into public.submissions(student_id,assessment_id,score,total)
values ('7e000000-0000-4000-8000-000000000003','b8100000-0000-4000-8000-000000000021',3,3);
select set_config('request.jwt.claims','{"sub":"7e000000-0000-4000-8000-000000000003","role":"authenticated"}',true);
set local role authenticated;
select public.record_learning_recommendation_completion(
  (select id from p6_ids where key='rec1'),
  (select id from public.submissions
    where student_id='7e000000-0000-4000-8000-000000000003'
      and assessment_id='b8100000-0000-4000-8000-000000000021'
    order by submitted_at desc limit 1)
);
select pg_temp.chk('completion requires genuine submission', (select status='completed' from public.learning_recommendations where id=(select id from p6_ids where key='rec1')), '');
select pg_temp.chk('completion event recorded', (select count(*) = 1 from public.learning_recommendation_events where recommendation_id=(select id from p6_ids where key='rec1') and event_type='completed'), '');
select pg_temp.chk('answer keys remain inaccessible', (select count(*) = 0 from public.answer_keys), '');
select pg_temp.chk('teacher evaluations remain inaccessible', (select count(*) = 0 from public.intervention_evaluations), '');

-- Dismissal cooldown.
select pg_temp.refresh_with_token(jsonb_build_array(jsonb_build_object(
  'classroomId','7e000000-0000-4000-8000-000000000010',
  'lessonId','b8100000-0000-4000-8000-000000000001',
  'objectiveId','b8100000-0000-4000-8000-000000000012',
  'assessmentId','b8100000-0000-4000-8000-000000000021',
  'source','objective_gap',
  'rationale','A short practice on equivalent fractions could help.',
  'evidence',jsonb_build_object('answers',6,'correct',2,'accuracy',0.33,'occasions',2,'evidenceState','usable'),
  'evidenceState','usable','comparable',true
)));
select public.record_learning_recommendation_event((select id from public.learning_recommendations where objective_id='b8100000-0000-4000-8000-000000000012' and student_id='7e000000-0000-4000-8000-000000000003'),'dismissed','{}'::jsonb);
select pg_temp.refresh_with_token(jsonb_build_array(jsonb_build_object(
  'classroomId','7e000000-0000-4000-8000-000000000010',
  'lessonId','b8100000-0000-4000-8000-000000000001',
  'objectiveId','b8100000-0000-4000-8000-000000000012',
  'assessmentId','b8100000-0000-4000-8000-000000000021',
  'source','objective_gap',
  'rationale','A short practice on equivalent fractions could help.',
  'evidence',jsonb_build_object('answers',6,'correct',2,'accuracy',0.33,'occasions',2,'evidenceState','usable'),
  'evidenceState','usable','comparable',true
)));
select pg_temp.chk('dismissal cooldown prevents immediate re-recommendation', (select count(*) = 0 from public.learning_recommendations where objective_id='b8100000-0000-4000-8000-000000000012' and status in ('active','shown','started')), '');
reset role;

-- Cross-class teacher read check, using the fake classroom's rec.
select set_config('request.jwt.claims','{"sub":"7e000000-0000-4000-8000-000000000003","role":"authenticated"}',true);
set local role authenticated;
select pg_temp.refresh_with_token(jsonb_build_array(jsonb_build_object(
  'classroomId','b8100000-0000-4000-8000-000000000031',
  'lessonId','b8100000-0000-4000-8000-000000000001',
  'objectiveId','b8100000-0000-4000-8000-000000000013',
  'assessmentId','b8100000-0000-4000-8000-000000000021',
  'source','objective_gap',
  'rationale','A short practice on fractions in context could help.',
  'evidence',jsonb_build_object('answers',6,'correct',2,'accuracy',0.33,'occasions',2,'evidenceState','usable'),
  'evidenceState','usable','comparable',true
)));
reset role;
select set_config('request.jwt.claims','{"sub":"7e000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
set local role authenticated;
select pg_temp.chk('teacher auth context', (select auth.uid()) = '7e000000-0000-4000-8000-000000000001', '');
select pg_temp.chk('teacher reads own-class recommendation', (select count(*) = 2 from public.learning_recommendations where student_id='7e000000-0000-4000-8000-000000000003' and classroom_id='7e000000-0000-4000-8000-000000000010'), coalesce((select string_agg(coalesce(classroom_id::text,'?') || ':' || status, ',') from public.learning_recommendations where student_id='7e000000-0000-4000-8000-000000000003'), 'none'));
select pg_temp.chk('teacher reads own-class follow-through events', (select count(*) = 4 from public.learning_recommendation_events where recommendation_id in (select id from public.learning_recommendations where classroom_id='7e000000-0000-4000-8000-000000000010')), '');
select pg_temp.chk('teacher cannot read unrelated classroom events', (select count(*) = 0 from public.learning_recommendation_events where recommendation_id in (select id from public.learning_recommendations where classroom_id='b8100000-0000-4000-8000-000000000031')), '');
select pg_temp.chk('teacher cannot read unrelated classroom recommendation', (select count(*) = 0 from public.learning_recommendations where classroom_id='b8100000-0000-4000-8000-000000000031'), '');
select pg_temp.expect_error('teacher cannot rewrite recommendation', 'update public.learning_recommendations set rationale=''rewritten'' where id=(select id from p6_ids where key=''rec1'')');
reset role;

-- Maximum three active recommendations, enforced by table trigger.
insert into public.learning_recommendations
  (student_id,classroom_id,lesson_id,objective_id,source,status,rationale,evidence,evidence_state)
values
  ('7e000000-0000-4000-8000-000000000004','7e000000-0000-4000-8000-000000000010','b8100000-0000-4000-8000-000000000001','b8100000-0000-4000-8000-000000000013','objective_gap','active','Max fixture recommendation one.','{}'::jsonb,'usable'),
  ('7e000000-0000-4000-8000-000000000004','7e000000-0000-4000-8000-000000000010','b8100000-0000-4000-8000-000000000001','b8100000-0000-4000-8000-000000000014','objective_gap','active','Max fixture recommendation two.','{}'::jsonb,'usable'),
  ('7e000000-0000-4000-8000-000000000004','7e000000-0000-4000-8000-000000000010','b8100000-0000-4000-8000-000000000001','b8100000-0000-4000-8000-000000000015','objective_gap','active','Max fixture recommendation three.','{}'::jsonb,'usable');
select pg_temp.expect_error('fourth active recommendation is rejected', 'insert into public.learning_recommendations (student_id,classroom_id,lesson_id,objective_id,source,status,rationale,evidence,evidence_state) values (''7e000000-0000-4000-8000-000000000004'',''7e000000-0000-4000-8000-000000000010'',''b8100000-0000-4000-8000-000000000001'',''b8100000-0000-4000-8000-000000000011'',''objective_gap'',''active'',''Max fixture recommendation four.'',''{}''::jsonb,''usable'')');

-- Server-only authorization boundary.
create temp table p6_auth (token text);
grant all on p6_auth to public;

select set_config('request.jwt.claims','{"sub":"7e000000-0000-4000-8000-000000000003","role":"authenticated"}',true);
set local role authenticated;
select pg_temp.expect_error('student cannot refresh without server token',
  'select public.refresh_learning_recommendations(''[]''::jsonb, null)');
select pg_temp.expect_error('student cannot use a token minted for another student',
  'select public.refresh_learning_recommendations(''[]''::jsonb, pg_temp.phase6_token(''7e000000-0000-4000-8000-000000000002''))');
select pg_temp.expect_error('forged token is rejected',
  'select public.refresh_learning_recommendations(''[]''::jsonb, pg_temp.phase6_token(''7e000000-0000-4000-8000-000000000003'') || ''x'')');
select pg_temp.expect_error('expired token is rejected',
  'select public.refresh_learning_recommendations(''[]''::jsonb, pg_temp.phase6_token(''7e000000-0000-4000-8000-000000000003'', now() - interval ''1 minute''))');
reset role;

select set_config('request.jwt.claims','{"sub":"7e000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
set local role authenticated;
select pg_temp.expect_error('teacher cannot refresh without server token',
  'select public.refresh_learning_recommendations(''[]''::jsonb, null)');
reset role;

select set_config('request.jwt.claims','{"role":"anon"}',true);
set local role anon;
select pg_temp.expect_error('anonymous cannot execute refresh',
  'select public.refresh_learning_recommendations(''[]''::jsonb, null)');
reset role;

-- A trusted token works once for its bound student; the same token cannot be replayed.
insert into p6_auth(token) values (pg_temp.phase6_token('7e000000-0000-4000-8000-000000000003'));
select set_config('request.jwt.claims','{"sub":"7e000000-0000-4000-8000-000000000003","role":"authenticated"}',true);
set local role authenticated;
select public.refresh_learning_recommendations(
  jsonb_build_array(jsonb_build_object(
    'classroomId','7e000000-0000-4000-8000-000000000010',
    'lessonId','b8100000-0000-4000-8000-000000000001',
    'objectiveId','b8100000-0000-4000-8000-000000000014',
    'assessmentId','b8100000-0000-4000-8000-000000000021',
    'source','objective_gap',
    'rationale','A short practice on number lines could help.',
    'evidence',jsonb_build_object('answers',6,'correct',2,'accuracy',0.33,'occasions',2,'evidenceState','usable'),
    'evidenceState','usable','comparable',true
  )),
  (select token from p6_auth)
);
select pg_temp.expect_error('reused token is rejected',
  'select public.refresh_learning_recommendations(''[]''::jsonb, (select token from p6_auth))');
select pg_temp.chk('trusted server token creates recommendation',
  (select count(*) = 1 from public.learning_recommendations where student_id='7e000000-0000-4000-8000-000000000003' and objective_id='b8100000-0000-4000-8000-000000000014' and status in ('active','shown','started')), '');
reset role;

select 'PHASE6|' || count(*) filter (where ok) || ' passed|' || count(*) filter (where not ok) || ' failed' as summary from phase6_results;
select name, detail from phase6_results where not ok order by id;
rollback;
