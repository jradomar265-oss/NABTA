-- NABTA competitions migration 016 — local verification harness (v2)
-- Single transaction, ROLLBACK at end: no fixture data persists.
\set ON_ERROR_STOP on
\pset pager off

begin;

create temp table tr (id serial, name text, ok boolean, detail text);
grant all on tr to public;
grant all on sequence tr_id_seq to public;

-- Existing data may already contain XP rows. Record the isolated starting count so
-- G1 proves this harness only adds its own two fixture rows and never mutates others.
create temp table baseline as
select count(*)::int as xp_start from public.xp_transactions;

create function pg_temp.chk(p_name text, p_ok boolean, p_detail text default '') returns void
language plpgsql as $$
begin
  insert into tr(name, ok, detail) values (p_name, coalesce(p_ok, false), p_detail);
  raise notice 'CHECK|%|%|%', p_name, coalesce(p_ok,false), coalesce(p_detail,'');
end $$;

-- ============================== FIXTURES ==============================
insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at) values
 ('00000000-0000-0000-0000-000000000000','11111111-1111-4111-8111-111111111111','authenticated','authenticated','teachA@test.local', now(), now()),
 ('00000000-0000-0000-0000-000000000000','22222222-2222-4222-8222-222222222222','authenticated','authenticated','teachB@test.local', now(), now()),
 ('00000000-0000-0000-0000-000000000000','33333333-3333-4333-8333-333333333333','authenticated','authenticated','studA@test.local', now(), now()),
 ('00000000-0000-0000-0000-000000000000','44444444-4444-4444-8444-444444444444','authenticated','authenticated','studC@test.local', now(), now()),
 ('00000000-0000-0000-0000-000000000000','55555555-5555-4555-8555-555555555555','authenticated','authenticated','studB@test.local', now(), now());

update public.profiles set display_name='Teacher A', role='teacher' where id='11111111-1111-4111-8111-111111111111';
update public.profiles set display_name='Teacher B', role='teacher' where id='22222222-2222-4222-8222-222222222222';
update public.profiles set display_name='Student A' where id='33333333-3333-4333-8333-333333333333';
update public.profiles set display_name='Student C' where id='44444444-4444-4444-8444-444444444444';
update public.profiles set display_name='Student B' where id='55555555-5555-4555-8555-555555555555';

-- classA1: leaderboard + early-close competition (lesson assigned ONLY here)
-- classA2: scheduled-close competition + awards (separate lesson)
-- classB : other teacher, not involved
insert into public.classrooms (id, teacher_id, name) values
 ('aaaaaaaa-0000-4000-8000-000000000001','11111111-1111-4111-8111-111111111111','Class A1'),
 ('aaaaaaaa-0000-4000-8000-000000000002','11111111-1111-4111-8111-111111111111','Class A2'),
 ('bbbbbbbb-0000-4000-8000-000000000002','22222222-2222-4222-8222-222222222222','Class B');

insert into public.classroom_memberships (classroom_id, student_id, joined_at) values
 ('aaaaaaaa-0000-4000-8000-000000000001','33333333-3333-4333-8333-333333333333', now()-interval '10 days'),
 ('aaaaaaaa-0000-4000-8000-000000000001','44444444-4444-4444-8444-444444444444', now()-interval '10 days'),
 ('aaaaaaaa-0000-4000-8000-000000000002','33333333-3333-4333-8333-333333333333', now()-interval '10 days'),
 ('aaaaaaaa-0000-4000-8000-000000000002','44444444-4444-4444-8444-444444444444', now()-interval '10 days'),
 ('bbbbbbbb-0000-4000-8000-000000000002','55555555-5555-4555-8555-555555555555', now()-interval '10 days');

insert into public.lessons (id, teacher_id, title, content) values
 ('11110000-0000-4000-8000-000000000001','11111111-1111-4111-8111-111111111111','Lesson A1','c'),
 ('11110000-0000-4000-8000-000000000002','11111111-1111-4111-8111-111111111111','Lesson A2','c');

-- Phase 5 requires practice/follow-up assessments to belong to an intervention.
-- This draft intervention exists only to make the L2 practice fixture valid.
insert into public.interventions (
  id, teacher_id, classroom_id, lesson_id, title, rationale, status
) values (
  '99990000-0000-4000-8000-000000000001',
  '11111111-1111-4111-8111-111111111111',
  'aaaaaaaa-0000-4000-8000-000000000001',
  '11110000-0000-4000-8000-000000000001',
  'Draft practice fixture',
  'Fixture only: supports the L2 non-published practice assessment check.',
  'draft'
);

insert into public.assessments (id, lesson_id, teacher_id, title, status, kind, intervention_id) values
 ('22220000-0000-4000-8000-000000000001','11110000-0000-4000-8000-000000000001','11111111-1111-4111-8111-111111111111','Challenge A1','published','challenge', null),
 ('22220000-0000-4000-8000-000000000002','11110000-0000-4000-8000-000000000002','11111111-1111-4111-8111-111111111111','Challenge A2','published','challenge', null),
 ('22220000-0000-4000-8000-000000000003','11110000-0000-4000-8000-000000000001','11111111-1111-4111-8111-111111111111','Draft A1','draft','practice','99990000-0000-4000-8000-000000000001');

insert into public.lesson_assignments (lesson_id, classroom_id) values
 ('11110000-0000-4000-8000-000000000001','aaaaaaaa-0000-4000-8000-000000000001'),
 ('11110000-0000-4000-8000-000000000002','aaaaaaaa-0000-4000-8000-000000000002');

-- A1 submissions (for leaderboard-scoped XP and early-close test)
insert into public.submissions (student_id, assessment_id, attempt_no, score, total, submitted_at) values
 ('33333333-3333-4333-8333-333333333333','22220000-0000-4000-8000-000000000001',1, 9, 10, now()-interval '2 hours'),
 ('44444444-4444-4444-8444-444444444444','22220000-0000-4000-8000-000000000001',1, 5, 10, now()-interval '2 hours');

-- A2 submissions (for awards)
insert into public.submissions (student_id, assessment_id, attempt_no, score, total, submitted_at) values
 ('33333333-3333-4333-8333-333333333333','22220000-0000-4000-8000-000000000002',1, 10, 10, now()-interval '2 hours'),
 ('44444444-4444-4444-8444-444444444444','22220000-0000-4000-8000-000000000002',1,  4, 10, now()-interval '2 hours');

insert into public.xp_transactions (student_id, amount, reason, source_type, source_id) values
 ('33333333-3333-4333-8333-333333333333', 40, 'challenge A1', 'assessment','22220000-0000-4000-8000-000000000001'),
 ('44444444-4444-4444-8444-444444444444', 20, 'challenge A1', 'assessment','22220000-0000-4000-8000-000000000001');

-- ============================ S: SECURITY ============================
savepoint s1;
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
do $$ declare n int; begin
  begin
    select count(*) into n from public.competitions;
    perform pg_temp.chk('S1 anon cannot read competitions', n=0, 'rows='||n);
  exception when insufficient_privilege then
    perform pg_temp.chk('S1 anon cannot read competitions', true, 'insufficient_privilege');
  end;
end $$;
reset role;
rollback to savepoint s1;

savepoint s2;
set local role authenticated;
set local request.jwt.claims = '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}';
do $$ begin
  begin
    insert into public.competitions (classroom_id, assessment_id, created_by, title, opens_at, closes_at)
    values ('aaaaaaaa-0000-4000-8000-000000000001','22220000-0000-4000-8000-000000000001','11111111-1111-4111-8111-111111111111','x', now(), now()+interval '1 day');
    perform pg_temp.chk('S2 direct INSERT competitions denied', false, 'succeeded');
  exception when insufficient_privilege then perform pg_temp.chk('S2 direct INSERT competitions denied', true, 'insufficient_privilege');
  end;
  begin
    update public.competitions set title='hack';
    perform pg_temp.chk('S3 direct UPDATE competitions denied', false, 'succeeded');
  exception when insufficient_privilege then perform pg_temp.chk('S3 direct UPDATE competitions denied', true, 'insufficient_privilege');
  end;
  begin
    delete from public.competition_awards;
    perform pg_temp.chk('S4 direct DELETE awards denied', false, 'succeeded');
  exception when insufficient_privilege then perform pg_temp.chk('S4 direct DELETE awards denied', true, 'insufficient_privilege');
  end;
  begin
    perform public.materialize_competition_source('aaaaaaaa-0000-4000-8000-000000000001'::uuid, now());
    perform pg_temp.chk('S5 internal function not executable', false, 'executed');
  exception when insufficient_privilege then perform pg_temp.chk('S5 internal function not executable', true, 'insufficient_privilege');
  end;
end $$;
reset role;
rollback to savepoint s2;

-- ======================= L: LIFECYCLE (teacher A) =======================
set local role authenticated;
set local request.jwt.claims = '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}';

-- L1 unauthorized (teacher B) create
savepoint l1;
set local request.jwt.claims = '{"sub":"22222222-2222-4222-8222-222222222222","role":"authenticated"}';
do $$ begin
  begin
    perform public.create_competition_draft('aaaaaaaa-0000-4000-8000-000000000001','22220000-0000-4000-8000-000000000001','X', now(), now()+interval '1 day', 10,5,10,1);
    perform pg_temp.chk('L1 teacherB create in classA rejected', false);
  exception when others then perform pg_temp.chk('L1 teacherB create in classA rejected', true, sqlerrm);
  end;
end $$;
rollback to savepoint l1;
set local request.jwt.claims = '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}';

-- L2 invalid assessment (draft/practice)
savepoint l2;
do $$ begin
  begin
    perform public.create_competition_draft('aaaaaaaa-0000-4000-8000-000000000001','22220000-0000-4000-8000-000000000003','X', now(), now()+interval '1 day', 10,5,10,1);
    perform pg_temp.chk('L2 non-published/practice assessment rejected', false);
  exception when others then perform pg_temp.chk('L2 non-published/practice assessment rejected', true, sqlerrm);
  end;
end $$;
rollback to savepoint l2;

-- L3 create draft (comp1, early close later)
insert into tr(name, ok, detail)
select 'L3 create draft', (c.status='draft'), c.status
from (select public.create_competition_draft(
        'aaaaaaaa-0000-4000-8000-000000000001','22220000-0000-4000-8000-000000000001',
        'A1 sprint', now()-interval '3 hours', now()+interval '1 hour', 25, 5, 10, 1) cid) x
join public.competitions c on c.id=x.cid;

-- L4 update draft
do $$ declare cid uuid; begin
  select id into cid from public.competitions where classroom_id='aaaaaaaa-0000-4000-8000-000000000001' limit 1;
  perform public.update_competition_draft(cid,'A1 sprint v2', now()-interval '3 hours', now()+interval '2 hours', 25,5,10,1);
  perform pg_temp.chk('L4 update draft ok', (select title from public.competitions where id=cid)='A1 sprint v2');
  perform public.publish_competition(cid);
  perform pg_temp.chk('L5 publish ok', (select status from public.competitions where id=cid)='published');
end $$;
reset role;

-- L6 published config immutable (direct SQL as postgres must be blocked by trigger)
savepoint l6;
reset role;
do $$ declare cid uuid; begin
  select id into cid from public.competitions where classroom_id='aaaaaaaa-0000-4000-8000-000000000001' limit 1;
  begin
    update public.competitions set xp_reward = 999 where id=cid;
    perform pg_temp.chk('L6 published config immutable', false, 'update allowed');
  exception when others then perform pg_temp.chk('L6 published config immutable', true, sqlerrm);
  end;
end $$;
rollback to savepoint l6;

-- L7 publish invalid transition (close a draft)
set local role authenticated;
set local request.jwt.claims = '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}';
savepoint l7;
do $$ declare cid uuid; begin
  select id into cid from public.competitions where classroom_id='aaaaaaaa-0000-4000-8000-000000000001' and status='closed' limit 1;
  begin
    perform public.publish_competition(cid);
    perform pg_temp.chk('L7 publish on closed competition rejected', false);
  exception when others then perform pg_temp.chk('L7 publish on closed competition rejected', true, sqlerrm);
  end;
end $$;
rollback to savepoint l7;

-- L8 early close without reason
do $$ declare cid uuid; begin
  select id into cid from public.competitions where classroom_id='aaaaaaaa-0000-4000-8000-000000000001' limit 1;
  begin
    perform public.close_competition(cid, null);
    perform pg_temp.chk('L8 early close without reason rejected', false);
  exception when others then perform pg_temp.chk('L8 early close without reason rejected', true, sqlerrm);
  end;
end $$;

-- L9 early close with reason
do $$ declare cid uuid; begin
  select id into cid from public.competitions where classroom_id='aaaaaaaa-0000-4000-8000-000000000001' limit 1;
  perform public.close_competition(cid, 'Closing early because the lesson was rescheduled by the school');
  perform pg_temp.chk('L9 early close ok', (select status='closed' and early_closed_at is not null from public.competitions where id=cid));
  perform pg_temp.chk('L10 early cutoff == closed_at',
    (select r.closed_at_cutoff = c.closed_at from public.competitions c
       join public.competition_result_revisions r on r.competition_id=c.id and r.revision=1 where c.id=cid));
  begin
    perform public.close_competition(cid, null);
    perform pg_temp.chk('L11 double close rejected', false);
  exception when others then perform pg_temp.chk('L11 double close rejected', true, sqlerrm);
  end;
end $$;

-- L12 awards blocked before scheduled closes_at (early closure)
do $$ declare cid uuid; begin
  select id into cid from public.competitions where classroom_id='aaaaaaaa-0000-4000-8000-000000000001' limit 1;
  begin
    perform public.award_competition_xp(cid);
    perform pg_temp.chk('L12 awards locked before scheduled close', false);
  exception when others then perform pg_temp.chk('L12 awards locked before scheduled close', true, sqlerrm);
  end;
end $$;
reset role;

-- ================= R: RESULTS / RANKING (comp1 snapshot) =================
insert into tr(name, ok, detail) values
 ('R1 ratio_eq 1/3 = 2/6', public.ratio_eq(1,3,2,6), ''),
 ('R2 ratio_gt 2/3 over 3/4 = false', public.ratio_gt(2,3,3,4)=false, ''),
 ('R3 ratio_gt 3/4 over 2/3 = true', public.ratio_gt(3,4,2,3), ''),
 ('R4 500/501 > 499/500 (no rounding)', public.ratio_gt(500,501,499,500), ''),
 ('R5 ratio_eq 499/500 != 500/501', public.ratio_eq(499,500,500,501)=false, '');

do $$ declare cid uuid; n int; w int; winner uuid; ordx int; begin
  select id into cid from public.competitions where classroom_id='aaaaaaaa-0000-4000-8000-000000000001' limit 1;
  select count(*) into n from public.competition_results where competition_id=cid and revision=1;
  perform pg_temp.chk('R6 snapshot participants = 2', n=2, 'n='||n);
  select count(*) into w from public.competition_results where competition_id=cid and revision=1 and is_winner;
  perform pg_temp.chk('R7 exactly one winner', w=1, 'w='||w);
  select student_id into winner from public.competition_results where competition_id=cid and revision=1 and is_winner;
  perform pg_temp.chk('R8 winner = Student A (0.9 > 0.5)', winner='33333333-3333-4333-8333-333333333333', winner::text);
  select ord into ordx from public.competition_results where competition_id=cid and revision=1 and student_id='33333333-3333-4333-8333-333333333333';
  perform pg_temp.chk('R9 winner ord = 1', ordx=1, 'ord='||ordx);
  perform pg_temp.chk('R10 generated best_pct correct', (select best_pct=0.900000 from public.competition_results where competition_id=cid and revision=1 and student_id='33333333-3333-4333-8333-333333333333'));
end $$;

-- ======================== C: SCHEDULED CLOSE + AWARDS (comp2) ========================
set local role authenticated;
set local request.jwt.claims = '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}';
savepoint c0;
do $$ declare cid uuid; begin
  cid := public.create_competition_draft(
    'aaaaaaaa-0000-4000-8000-000000000002','22220000-0000-4000-8000-000000000002',
    'A2 sprint', now()-interval '3 hours', now()+interval '2 seconds', 25, 5, 10, 1);
  perform public.publish_competition(cid);
  perform pg_sleep(3);
  perform public.close_competition(cid, null);
  perform pg_temp.chk('C1 scheduled close ok', (select status='closed' and early_closed_at is null from public.competitions where id=cid));
  perform pg_temp.chk('C2 scheduled cutoff == closes_at',
    (select r.closed_at_cutoff = c.closes_at from public.competitions c
       join public.competition_result_revisions r on r.competition_id=c.id and r.revision=1 where c.id=cid));
end $$;

-- awards
do $$ declare cid uuid; n int; begin
  select id into cid from public.competitions where classroom_id='aaaaaaaa-0000-4000-8000-000000000002' and status='closed' limit 1;
  perform public.award_competition_xp(cid);
  select count(*) into n from public.competition_awards where competition_id=cid and kind='xp_participation';
  perform pg_temp.chk('A1 participation rows = 2 (winner included)', n=2, 'n='||n);
  select count(*) into n from public.competition_awards where competition_id=cid and kind='xp_winner';
  perform pg_temp.chk('A2 winner rows = 1', n=1, 'n='||n);
  select count(*) into n from public.competition_awards where competition_id=cid and kind='xp_participation' and is_winner;
  perform pg_temp.chk('A3 winner also has participation award', n=1, 'n='||n);
  perform pg_temp.chk('A4 amounts match config', (select bool_and(amount = case kind when 'xp_winner' then 25 when 'xp_participation' then 5 else amount end) from public.competition_awards where competition_id=cid));
  perform public.award_competition_xp(cid);
  select count(*) into n from public.competition_awards where competition_id=cid and voided_at is null;
  perform pg_temp.chk('A5 re-award idempotent (3 active)', n=3, 'n='||n);
  begin
    perform public.approve_competition_marks(cid,'33333333-3333-4333-8333-333333333333', 99);
    perform pg_temp.chk('A6 marks over cap rejected', false);
  exception when others then perform pg_temp.chk('A6 marks over cap rejected', true, sqlerrm);
  end;
  perform public.approve_competition_marks(cid,'33333333-3333-4333-8333-333333333333', 8);
  perform pg_temp.chk('A7 marks approval ok', exists(select 1 from public.competition_awards where competition_id=cid and kind='marks' and amount=8));
  begin
    perform public.approve_competition_marks(cid,'33333333-3333-4333-8333-333333333333', 5);
    perform pg_temp.chk('A8 duplicate marks rejected', false);
  exception when others then perform pg_temp.chk('A8 duplicate marks rejected', true, sqlerrm);
  end;
  begin
    perform public.rebuild_competition_results(cid,'blocked by active awards');
    perform pg_temp.chk('A9 rebuild blocked by active awards', false);
  exception when others then perform pg_temp.chk('A9 rebuild blocked by active awards', true, sqlerrm);
  end;
  begin
    perform public.void_competition_award((select id from public.competition_awards where competition_id=cid limit 1), 'no');
    perform pg_temp.chk('A10 void short reason rejected', false);
  exception when others then perform pg_temp.chk('A10 void short reason rejected', true, sqlerrm);
  end;
end $$;
reset role;

-- void everything (as teacher A) then rebuild tests
set local role authenticated;
set local request.jwt.claims = '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}';
savepoint rb;
do $$ declare cid uuid; r text; aid uuid; begin
  select id into cid from public.competitions where classroom_id='aaaaaaaa-0000-4000-8000-000000000002' and status='closed' limit 1;
  loop
    select id into aid from public.competition_awards where competition_id=cid and voided_at is null limit 1;
    exit when aid is null;
    perform public.void_competition_award(aid, 'cleanup before rebuild');
  end loop;
  perform pg_temp.chk('V1 all awards voided', (select count(*)=0 from public.competition_awards where competition_id=cid and voided_at is null));
  r := public.rebuild_competition_results(cid,'no source change');
  perform pg_temp.chk('B1 rebuild unchanged when source identical', r='unchanged', r);
end $$;
reset role;
-- A source change after closing. Since migration 068 a student submits an activity once, so the
-- change is a corrected score on the stored submission rather than a second attempt.
update public.submissions set score = 10
 where student_id = '44444444-4444-4444-8444-444444444444'
   and assessment_id = '22220000-0000-4000-8000-000000000002' and attempt_no = 1;
set local role authenticated;
set local request.jwt.claims = '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}';
do $$ declare cid uuid; r text; rev int; begin
  select id into cid from public.competitions where classroom_id='aaaaaaaa-0000-4000-8000-000000000002' and status='closed' limit 1;
  r := public.rebuild_competition_results(cid,'late submission correction');
  perform pg_temp.chk('B2 meaningful rebuild creates revision', r='rebuilt', r);
  select active_revision into rev from public.competitions where id=cid;
  perform pg_temp.chk('B3 active revision advanced to 2', rev=2, 'rev='||rev);
  perform pg_temp.chk('B4 revision 1 superseded', (select superseded_by_revision=2 from public.competition_result_revisions where competition_id=cid and revision=1));
  perform pg_temp.chk('B5 history archived', exists(select 1 from public.competition_results_history where competition_id=cid and revision=1));
  perform pg_temp.chk('B6 inclusive tie -> 2 winners', (select count(*)=2 from public.competition_results where competition_id=cid and revision=2 and is_winner));
  r := public.rebuild_competition_results(cid,'repeat identical');
  perform pg_temp.chk('B7 repeat rebuild unchanged', r='unchanged', r);
end $$;
reset role;
rollback to savepoint rb;

-- ========================== LB: LEADERBOARD ==========================
set local role authenticated;
set local request.jwt.claims = '{"sub":"33333333-3333-4333-8333-333333333333","role":"authenticated"}';
savepoint lb;
do $$ declare n int; xp bigint; cols int; begin
  select count(*) into n from public.class_top10('aaaaaaaa-0000-4000-8000-000000000001');
  perform pg_temp.chk('L1 student sees 2 rows', n=2, 'n='||n);
  select class_xp into xp from public.class_top10('aaaaaaaa-0000-4000-8000-000000000001') where display_name='Student A';
  perform pg_temp.chk('L2 class XP = 40', xp=40, 'xp='||xp);
  select count(*) into n from public.class_top10('bbbbbbbb-0000-4000-8000-000000000002');
  perform pg_temp.chk('L3 non-member class -> 0 rows', n=0, 'n='||n);
  select count(*) into cols from information_schema.parameters
   where specific_schema='public' and specific_name like 'class_top10%' and parameter_mode='OUT';
  perform pg_temp.chk('L4 exactly 3 output columns', cols=3, 'cols='||cols);
  select count(*) into n from public.competition_results where student_id='44444444-4444-4444-8444-444444444444';
  perform pg_temp.chk('L5 student cannot read peer result', n=0, 'n='||n);
end $$;
reset role;
rollback to savepoint lb;

savepoint lb2;
set local role authenticated;
set local request.jwt.claims = '{"sub":"22222222-2222-4222-8222-222222222222","role":"authenticated"}';
do $$ declare n int; begin
  select count(*) into n from public.class_top10('aaaaaaaa-0000-4000-8000-000000000001');
  perform pg_temp.chk('L6 other teacher -> 0 rows', n=0, 'n='||n);
end $$;
reset role;
rollback to savepoint lb2;

-- ambiguous lesson assignment excludes XP
savepoint lb3;
reset role;
insert into public.lesson_assignments (lesson_id, classroom_id) values
 ('11110000-0000-4000-8000-000000000001','bbbbbbbb-0000-4000-8000-000000000002');
set local role authenticated;
set local request.jwt.claims = '{"sub":"33333333-3333-4333-8333-333333333333","role":"authenticated"}';
do $$ declare xp bigint; begin
  select class_xp into xp from public.class_top10('aaaaaaaa-0000-4000-8000-000000000001') where display_name='Student A';
  perform pg_temp.chk('L7 ambiguous assignment excluded', coalesce(xp,-1)=0, 'xp='||coalesce(xp,-1)::text);
end $$;
reset role;
rollback to savepoint lb3;

-- ==================== D: DEFERRED CLOSURE CHECK ====================
savepoint df;
reset role;
do $$ declare cid uuid; begin
  insert into public.competitions (classroom_id, assessment_id, created_by, title, opens_at, closes_at)
  values ('bbbbbbbb-0000-4000-8000-000000000002','22220000-0000-4000-8000-000000000001','11111111-1111-4111-8111-111111111111','deferred test', now()-interval '5 hours', now()-interval '3 hours')
  returning id into cid;
  update public.competitions set status='published' where id=cid;
  update public.competitions set status='closed', closed_at=clock_timestamp() where id=cid;
  begin
    set constraints all immediate;
    perform pg_temp.chk('D1 closed without completed revision rejected', false);
  exception when others then perform pg_temp.chk('D1 closed without completed revision rejected', true, sqlerrm);
  end;
end $$;
rollback to savepoint df;

-- ==================== X: DELETION RESTRICTIONS ====================
savepoint del;
reset role;
do $$ begin
  begin
    delete from public.classrooms where id='aaaaaaaa-0000-4000-8000-000000000001';
    perform pg_temp.chk('X1 classroom delete blocked', false);
  exception when foreign_key_violation then perform pg_temp.chk('X1 classroom delete blocked', true, 'foreign_key_violation');
  end;
  begin
    delete from public.profiles where id='33333333-3333-4333-8333-333333333333';
    perform pg_temp.chk('X2 profile delete blocked', false);
  exception when foreign_key_violation then perform pg_temp.chk('X2 profile delete blocked', true, 'foreign_key_violation');
  end;
end $$;
rollback to savepoint del;

-- ==================== G: REGRESSION ====================
reset role;
do $$ declare n int; begin
  select count(*) into n from public.xp_transactions;
  perform pg_temp.chk('G1 xp_transactions only fixture rows added',
    n = (select xp_start from baseline) + 2, 'n='||n||', start='||(select xp_start from baseline));
  perform pg_temp.chk('G2 submit_challenge still present',
    exists(select 1 from pg_proc p join pg_namespace ns on ns.oid=p.pronamespace where ns.nspname='public' and p.proname='submit_challenge'));
  perform pg_temp.chk('G3 competition tables have no DML grant for authenticated',
    (select count(*)=0 from information_schema.role_table_grants
      where table_schema='public' and grantee='authenticated'
        and table_name in ('competitions','competition_result_revisions','competition_results','competition_results_history','competition_awards')
        and privilege_type <> 'SELECT'));
end $$;

\echo
\echo ===FAILURES===
select name, ok, detail from tr where ok is not true order by id;
\echo ===SUMMARY===
select count(*) as total, count(*) filter (where ok) as passed, count(*) filter (where ok is not true) as failed from tr;
\echo ===DETAIL===
select id, name, ok, coalesce(detail,'') as detail from tr order by id;

rollback;
