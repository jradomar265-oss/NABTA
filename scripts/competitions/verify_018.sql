-- =============================================================================
-- NABTA competitions — verification harness for migration 018
--   supabase/migrations/202611010018_competition_winner_repair.sql
--
-- Covers:
--   * the corrected winner predicate (ratio AT OR ABOVE the boundary ratio),
--   * the winner matrix: winner_count 1/2/3, fewer participants than winners,
--     tie exactly at the cut line, all participants tied, zero participants,
--   * winner_count_actual / participant_count consistency,
--   * award_competition_xp winner/participation assignment + idempotency,
--   * repair_competition_results: guards (active awards / ownership / role /
--     reason), repaired revision, history archive, revision-1 immutability,
--     repeated repair = 'unchanged', awards after repair target the new revision.
--
-- Runs inside ONE transaction and ROLLBACKs: no fixture data persists.
-- Requires migration 018 to be applied (it fails fast with a clear message if
-- public.repair_competition_results(uuid,text) is missing).
--
-- Run as the database owner (postgres), e.g.:
--   docker exec -i supabase_db_Ai_Teacher_Agent \
--     psql -U postgres -d postgres -t < scripts/competitions/verify_018.sql
--
-- Every assertion emits:  NOTICE: CHECK18|<name>|<ok>|<detail>
-- and is stored in the temp table tr for the ===FAILURES===/===SUMMARY=== tail.
-- =============================================================================
\set ON_ERROR_STOP on
\pset pager off

begin;

-- ---------------------------------------------------------------------------
-- Harness plumbing
-- ---------------------------------------------------------------------------
create temp table tr (id serial, name text, ok boolean, detail text);
grant all on tr to public;
grant all on sequence tr_id_seq to public;

create function pg_temp.chk(p_name text, p_ok boolean, p_detail text default '') returns void
language plpgsql as $$
begin
  insert into tr(name, ok, detail) values (p_name, coalesce(p_ok, false), p_detail);
  raise notice 'CHECK18|%|%|%', p_name, coalesce(p_ok, false), coalesce(p_detail, '');
end $$;

-- Fail fast when migration 018 has not been applied to this database.
do $$ begin
  if to_regprocedure('public.repair_competition_results(uuid, text)') is null then
    raise exception 'migration 018 is not applied: public.repair_competition_results(uuid,text) is missing';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Fixtures (inserted as the database owner, all rolled back at the end)
--
-- One classroom, one teacher, 4 students, 8 lessons/assessments/competitions:
--   C1  winner_count=1, 2 participants, distinct scores
--   C2  winner_count=2, 3 participants, distinct scores
--   C3  winner_count=3, 4 participants, distinct scores
--   C4  winner_count=3, 2 participants (the live defect shape)
--   C5  winner_count=1, boundary tie (10, 10, 5)
--   C6  winner_count=2, all participants tied (8, 8, 8)
--   C7  winner_count=3, zero participants
--   C8  winner_count=2, simulated PRE-018 snapshot (repair fixture)
--
-- Windows are identical: opens_at = now()-2h, closes_at = now()+3s. Submissions
-- are at now()-10min, inside [opens_at, closes_at]; the transaction clock is
-- advanced with pg_sleep so every close_competition() is a scheduled close and
-- awards unlock immediately afterwards.
-- ---------------------------------------------------------------------------
insert into auth.users (id, email) values
 ('a18a0000-0000-4000-8000-00000000000a', 'teacher-a18@test.local'),
 ('b18b0000-0000-4000-8000-00000000000b', 'teacher-b18@test.local'),
 ('51800000-0000-4000-8000-000000000001', 'student-1-18@test.local'),
 ('51800000-0000-4000-8000-000000000002', 'student-2-18@test.local'),
 ('51800000-0000-4000-8000-000000000003', 'student-3-18@test.local'),
 ('51800000-0000-4000-8000-000000000004', 'student-4-18@test.local')
on conflict (id) do nothing;

update public.profiles set display_name = 'Teacher A18', role = 'teacher'
 where id = 'a18a0000-0000-4000-8000-00000000000a';
update public.profiles set display_name = 'Teacher B18', role = 'teacher'
 where id = 'b18b0000-0000-4000-8000-00000000000b';
update public.profiles set display_name = 'Student 1-18'
 where id = '51800000-0000-4000-8000-000000000001';
update public.profiles set display_name = 'Student 2-18'
 where id = '51800000-0000-4000-8000-000000000002';
update public.profiles set display_name = 'Student 3-18'
 where id = '51800000-0000-4000-8000-000000000003';
update public.profiles set display_name = 'Student 4-18'
 where id = '51800000-0000-4000-8000-000000000004';

insert into public.classrooms (id, teacher_id, name) values
 ('a18c0000-0000-4000-8000-000000000001', 'a18a0000-0000-4000-8000-00000000000a', 'Class A18');

insert into public.classroom_memberships (classroom_id, student_id, joined_at) values
 ('a18c0000-0000-4000-8000-000000000001', '51800000-0000-4000-8000-000000000001', now() - interval '1 day'),
 ('a18c0000-0000-4000-8000-000000000001', '51800000-0000-4000-8000-000000000002', now() - interval '1 day'),
 ('a18c0000-0000-4000-8000-000000000001', '51800000-0000-4000-8000-000000000003', now() - interval '1 day'),
 ('a18c0000-0000-4000-8000-000000000001', '51800000-0000-4000-8000-000000000004', now() - interval '1 day');

insert into public.lessons (id, teacher_id, title, content) values
 ('11810000-0000-4000-8000-000000000001', 'a18a0000-0000-4000-8000-00000000000a', 'Lesson 1-18', 'c'),
 ('11810000-0000-4000-8000-000000000002', 'a18a0000-0000-4000-8000-00000000000a', 'Lesson 2-18', 'c'),
 ('11810000-0000-4000-8000-000000000003', 'a18a0000-0000-4000-8000-00000000000a', 'Lesson 3-18', 'c'),
 ('11810000-0000-4000-8000-000000000004', 'a18a0000-0000-4000-8000-00000000000a', 'Lesson 4-18', 'c'),
 ('11810000-0000-4000-8000-000000000005', 'a18a0000-0000-4000-8000-00000000000a', 'Lesson 5-18', 'c'),
 ('11810000-0000-4000-8000-000000000006', 'a18a0000-0000-4000-8000-00000000000a', 'Lesson 6-18', 'c'),
 ('11810000-0000-4000-8000-000000000007', 'a18a0000-0000-4000-8000-00000000000a', 'Lesson 7-18', 'c'),
 ('11810000-0000-4000-8000-000000000008', 'a18a0000-0000-4000-8000-00000000000a', 'Lesson 8-18', 'c');

insert into public.assessments (id, lesson_id, teacher_id, title, status, kind) values
 ('22810000-0000-4000-8000-000000000001', '11810000-0000-4000-8000-000000000001', 'a18a0000-0000-4000-8000-00000000000a', 'Challenge 1-18', 'published', 'challenge'),
 ('22810000-0000-4000-8000-000000000002', '11810000-0000-4000-8000-000000000002', 'a18a0000-0000-4000-8000-00000000000a', 'Challenge 2-18', 'published', 'challenge'),
 ('22810000-0000-4000-8000-000000000003', '11810000-0000-4000-8000-000000000003', 'a18a0000-0000-4000-8000-00000000000a', 'Challenge 3-18', 'published', 'challenge'),
 ('22810000-0000-4000-8000-000000000004', '11810000-0000-4000-8000-000000000004', 'a18a0000-0000-4000-8000-00000000000a', 'Challenge 4-18', 'published', 'challenge'),
 ('22810000-0000-4000-8000-000000000005', '11810000-0000-4000-8000-000000000005', 'a18a0000-0000-4000-8000-00000000000a', 'Challenge 5-18', 'published', 'challenge'),
 ('22810000-0000-4000-8000-000000000006', '11810000-0000-4000-8000-000000000006', 'a18a0000-0000-4000-8000-00000000000a', 'Challenge 6-18', 'published', 'challenge'),
 ('22810000-0000-4000-8000-000000000007', '11810000-0000-4000-8000-000000000007', 'a18a0000-0000-4000-8000-00000000000a', 'Challenge 7-18', 'published', 'challenge'),
 ('22810000-0000-4000-8000-000000000008', '11810000-0000-4000-8000-000000000008', 'a18a0000-0000-4000-8000-00000000000a', 'Challenge 8-18', 'published', 'challenge');

insert into public.lesson_assignments (lesson_id, classroom_id) values
 ('11810000-0000-4000-8000-000000000001', 'a18c0000-0000-4000-8000-000000000001'),
 ('11810000-0000-4000-8000-000000000002', 'a18c0000-0000-4000-8000-000000000001'),
 ('11810000-0000-4000-8000-000000000003', 'a18c0000-0000-4000-8000-000000000001'),
 ('11810000-0000-4000-8000-000000000004', 'a18c0000-0000-4000-8000-000000000001'),
 ('11810000-0000-4000-8000-000000000005', 'a18c0000-0000-4000-8000-000000000001'),
 ('11810000-0000-4000-8000-000000000006', 'a18c0000-0000-4000-8000-000000000001'),
 ('11810000-0000-4000-8000-000000000007', 'a18c0000-0000-4000-8000-000000000001'),
 ('11810000-0000-4000-8000-000000000008', 'a18c0000-0000-4000-8000-000000000001');

-- Competitions are inserted as draft (trigger-compatible) and published through
-- the public RPC below; closes_at is now()+3s so the later pg_sleep makes every
-- close_competition() a scheduled close (cutoff = closes_at, awards unlocked).
insert into public.competitions
  (id, classroom_id, assessment_id, created_by, title, opens_at, closes_at,
   xp_reward, participation_xp, marks_reward, winner_count) values
 ('c18c0000-0000-4000-8000-000000000001', 'a18c0000-0000-4000-8000-000000000001', '22810000-0000-4000-8000-000000000001', 'a18a0000-0000-4000-8000-00000000000a', 'C1 wc=1 distinct', now() - interval '2 hours', now() + interval '3 seconds', 25, 5, 10, 1),
 ('c18c0000-0000-4000-8000-000000000002', 'a18c0000-0000-4000-8000-000000000001', '22810000-0000-4000-8000-000000000002', 'a18a0000-0000-4000-8000-00000000000a', 'C2 wc=2 distinct', now() - interval '2 hours', now() + interval '3 seconds', 25, 5, 10, 2),
 ('c18c0000-0000-4000-8000-000000000003', 'a18c0000-0000-4000-8000-000000000001', '22810000-0000-4000-8000-000000000003', 'a18a0000-0000-4000-8000-00000000000a', 'C3 wc=3 distinct', now() - interval '2 hours', now() + interval '3 seconds', 25, 5, 10, 3),
 ('c18c0000-0000-4000-8000-000000000004', 'a18c0000-0000-4000-8000-000000000001', '22810000-0000-4000-8000-000000000004', 'a18a0000-0000-4000-8000-00000000000a', 'C4 wc=3 two participants', now() - interval '2 hours', now() + interval '3 seconds', 25, 5, 10, 3),
 ('c18c0000-0000-4000-8000-000000000005', 'a18c0000-0000-4000-8000-000000000001', '22810000-0000-4000-8000-000000000005', 'a18a0000-0000-4000-8000-00000000000a', 'C5 boundary tie', now() - interval '2 hours', now() + interval '3 seconds', 25, 5, 10, 1),
 ('c18c0000-0000-4000-8000-000000000006', 'a18c0000-0000-4000-8000-000000000001', '22810000-0000-4000-8000-000000000006', 'a18a0000-0000-4000-8000-00000000000a', 'C6 all tied', now() - interval '2 hours', now() + interval '3 seconds', 25, 5, 10, 2),
 ('c18c0000-0000-4000-8000-000000000007', 'a18c0000-0000-4000-8000-000000000001', '22810000-0000-4000-8000-000000000007', 'a18a0000-0000-4000-8000-00000000000a', 'C7 zero participants', now() - interval '2 hours', now() + interval '3 seconds', 25, 5, 10, 3),
 ('c18c0000-0000-4000-8000-000000000008', 'a18c0000-0000-4000-8000-000000000001', '22810000-0000-4000-8000-000000000008', 'a18a0000-0000-4000-8000-00000000000a', 'C8 repair fixture', now() - interval '2 hours', now() + interval '3 seconds', 25, 5, 10, 2);

-- Controlled scores, all attempt 1, identical submitted_at per competition
-- (ties are therefore resolved by the student_id tie-break: 0001 < 0002 < ...).
insert into public.submissions (student_id, assessment_id, attempt_no, score, total, submitted_at) values
 -- C1: s1 10/10, s2 6/10
 ('51800000-0000-4000-8000-000000000001', '22810000-0000-4000-8000-000000000001', 1, 10, 10, now() - interval '10 minutes'),
 ('51800000-0000-4000-8000-000000000002', '22810000-0000-4000-8000-000000000001', 1,  6, 10, now() - interval '10 minutes'),
 -- C2: s1 10/10, s2 8/10, s3 6/10
 ('51800000-0000-4000-8000-000000000001', '22810000-0000-4000-8000-000000000002', 1, 10, 10, now() - interval '10 minutes'),
 ('51800000-0000-4000-8000-000000000002', '22810000-0000-4000-8000-000000000002', 1,  8, 10, now() - interval '10 minutes'),
 ('51800000-0000-4000-8000-000000000003', '22810000-0000-4000-8000-000000000002', 1,  6, 10, now() - interval '10 minutes'),
 -- C3: s1 10/10, s2 8/10, s3 6/10, s4 4/10
 ('51800000-0000-4000-8000-000000000001', '22810000-0000-4000-8000-000000000003', 1, 10, 10, now() - interval '10 minutes'),
 ('51800000-0000-4000-8000-000000000002', '22810000-0000-4000-8000-000000000003', 1,  8, 10, now() - interval '10 minutes'),
 ('51800000-0000-4000-8000-000000000003', '22810000-0000-4000-8000-000000000003', 1,  6, 10, now() - interval '10 minutes'),
 ('51800000-0000-4000-8000-000000000004', '22810000-0000-4000-8000-000000000003', 1,  4, 10, now() - interval '10 minutes'),
 -- C4: s1 9/10, s2 6/10 (winner_count 3 > participants 2)
 ('51800000-0000-4000-8000-000000000001', '22810000-0000-4000-8000-000000000004', 1,  9, 10, now() - interval '10 minutes'),
 ('51800000-0000-4000-8000-000000000002', '22810000-0000-4000-8000-000000000004', 1,  6, 10, now() - interval '10 minutes'),
 -- C5: s1 10/10, s2 10/10, s3 5/10 (tie exactly at the cut line, wc=1)
 ('51800000-0000-4000-8000-000000000001', '22810000-0000-4000-8000-000000000005', 1, 10, 10, now() - interval '10 minutes'),
 ('51800000-0000-4000-8000-000000000002', '22810000-0000-4000-8000-000000000005', 1, 10, 10, now() - interval '10 minutes'),
 ('51800000-0000-4000-8000-000000000003', '22810000-0000-4000-8000-000000000005', 1,  5, 10, now() - interval '10 minutes'),
 -- C6: s1, s2, s3 all 8/10 (all tied)
 ('51800000-0000-4000-8000-000000000001', '22810000-0000-4000-8000-000000000006', 1,  8, 10, now() - interval '10 minutes'),
 ('51800000-0000-4000-8000-000000000002', '22810000-0000-4000-8000-000000000006', 1,  8, 10, now() - interval '10 minutes'),
 ('51800000-0000-4000-8000-000000000003', '22810000-0000-4000-8000-000000000006', 1,  8, 10, now() - interval '10 minutes'),
 -- C7: no submissions (zero participants)
 -- C8: s1 10/10, s2 4/10 (repair fixture)
 ('51800000-0000-4000-8000-000000000001', '22810000-0000-4000-8000-000000000008', 1, 10, 10, now() - interval '10 minutes'),
 ('51800000-0000-4000-8000-000000000002', '22810000-0000-4000-8000-000000000008', 1,  4, 10, now() - interval '10 minutes');

-- ---------------------------------------------------------------------------
-- Publish all competitions, advance the clock past closes_at, then close C1..C7
-- through the public RPC. Every close is a scheduled close: cutoff = closes_at,
-- and award_competition_xp() unlocks immediately afterwards.
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"a18a0000-0000-4000-8000-00000000000a","role":"authenticated"}';
do $$ declare cid uuid; begin
  for cid in select id from public.competitions where classroom_id = 'a18c0000-0000-4000-8000-000000000001'
  loop
    perform public.publish_competition(cid);
  end loop;
  perform pg_sleep(4);  -- closes_at = transaction start + 3s
  for cid in select id from public.competitions
              where classroom_id = 'a18c0000-0000-4000-8000-000000000001'
                and id <> 'c18c0000-0000-4000-8000-000000000008'
  loop
    perform public.close_competition(cid, null);
  end loop;
end $$;
reset role;

-- ---------------------------------------------------------------------------
-- C8 repair fixture: a simulated PRE-018 revision 1.
--
-- The real close/build path can no longer produce the defective flags, so the
-- harness reproduces exactly what 016's buggy predicate wrote: with
-- winner_count=2 and 2 participants the boundary is ord 2 (0.4), so the old
-- equality-only predicate flagged only ord 2 and left ord 1 a non-winner.
-- This is fixture data inside the rolled-back transaction; it models the state
-- that migration 018 must be able to repair without rewriting revision 1.
-- ---------------------------------------------------------------------------
do $$ declare v_cutoff timestamptz; v_fp text; begin
  select closes_at into v_cutoff from public.competitions
   where id = 'c18c0000-0000-4000-8000-000000000008';

  update public.competitions
     set status = 'closed', closed_at = clock_timestamp()
   where id = 'c18c0000-0000-4000-8000-000000000008';

  v_fp := public.materialize_competition_source('c18c0000-0000-4000-8000-000000000008', v_cutoff);

  insert into public.competition_result_revisions
    (competition_id, revision, closed_at_cutoff, source_fingerprint,
     participant_count, winner_count_actual, is_complete, built_by, built_at, reason)
  values
    ('c18c0000-0000-4000-8000-000000000008', 1, v_cutoff, v_fp,
     2, 1, false, 'a18a0000-0000-4000-8000-00000000000a', now(),
     'simulated pre-018 snapshot (harness fixture)');

  insert into public.competition_results
    (competition_id, revision, student_id, best_score, best_total, best_at, ord,
     is_winner, snapshot_by)
  select 'c18c0000-0000-4000-8000-000000000008', 1, s.student_id,
         s.score, s.total, s.submitted_at,
         case s.student_id
           when '51800000-0000-4000-8000-000000000001' then 1
           else 2
         end,
         case s.student_id
           when '51800000-0000-4000-8000-000000000002' then true
           else false
         end,
         'a18a0000-0000-4000-8000-00000000000a'
    from public.submissions s
   where s.assessment_id = '22810000-0000-4000-8000-000000000008';

  update public.competition_result_revisions
     set is_complete = true, completed_at = now()
   where competition_id = 'c18c0000-0000-4000-8000-000000000008' and revision = 1;

  update public.competitions
     set active_revision = 1
   where id = 'c18c0000-0000-4000-8000-000000000008';
end $$;

-- Snapshot of revision 1 before the repair: the repair must not touch it.
create temp table rev1_before as
select count(*)::int as n,
       md5(coalesce(string_agg(
         student_id::text || '|' || best_score || '|' || best_total || '|' ||
         ord || '|' || is_winner, ',' order by student_id), '')) as sig
  from public.competition_results
 where competition_id = 'c18c0000-0000-4000-8000-000000000008'
   and revision = 1;

-- ---------------------------------------------------------------------------
-- 1-7: winner matrix (read as the database owner; RLS bypassed for assertions)
-- ---------------------------------------------------------------------------
do $$
declare n int; w int; a int; ws uuid; w2 int; begin
  select count(*), count(*) filter (where is_winner) into n, w
    from public.competition_results
   where competition_id = 'c18c0000-0000-4000-8000-000000000001' and revision = 1;
  select student_id into ws from public.competition_results
   where competition_id = 'c18c0000-0000-4000-8000-000000000001' and revision = 1
     and is_winner;
  select winner_count_actual into a from public.competition_result_revisions
   where competition_id = 'c18c0000-0000-4000-8000-000000000001' and revision = 1;
  select ord into w2 from public.competition_results
   where competition_id = 'c18c0000-0000-4000-8000-000000000001' and revision = 1
     and student_id = '51800000-0000-4000-8000-000000000001';
  perform pg_temp.chk(
    '1 winner_count=1 distinct scores: exactly rank 1 is winner',
    n = 2 and w = 1 and ws = '51800000-0000-4000-8000-000000000001'
    and a = 1 and w2 = 1,
    format('participants=%s winners=%s actual=%s winner=%s ord1=%s', n, w, a, ws, w2));
end $$;

do $$
declare n int; w int; a int; good int; begin
  select count(*), count(*) filter (where is_winner) into n, w
    from public.competition_results
   where competition_id = 'c18c0000-0000-4000-8000-000000000002' and revision = 1;
  select count(*) into good
    from public.competition_results
   where competition_id = 'c18c0000-0000-4000-8000-000000000002' and revision = 1
     and is_winner
     and student_id in ('51800000-0000-4000-8000-000000000001',
                        '51800000-0000-4000-8000-000000000002');
  select winner_count_actual into a from public.competition_result_revisions
   where competition_id = 'c18c0000-0000-4000-8000-000000000002' and revision = 1;
  perform pg_temp.chk(
    '2 winner_count=2 distinct scores: top 2 are winners',
    n = 3 and w = 2 and good = 2 and a = 2
    and not exists (select 1 from public.competition_results
                     where competition_id = 'c18c0000-0000-4000-8000-000000000002'
                       and revision = 1 and is_winner
                       and student_id = '51800000-0000-4000-8000-000000000003')
    and (select ord from public.competition_results
          where competition_id = 'c18c0000-0000-4000-8000-000000000002'
            and revision = 1 and student_id = '51800000-0000-4000-8000-000000000003') = 3,
    format('participants=%s winners=%s winners_in_top2=%s actual=%s', n, w, good, a));
end $$;

do $$
declare n int; w int; a int; good int; begin
  select count(*), count(*) filter (where is_winner) into n, w
    from public.competition_results
   where competition_id = 'c18c0000-0000-4000-8000-000000000003' and revision = 1;
  select count(*) into good
    from public.competition_results
   where competition_id = 'c18c0000-0000-4000-8000-000000000003' and revision = 1
     and is_winner
     and student_id in ('51800000-0000-4000-8000-000000000001',
                        '51800000-0000-4000-8000-000000000002',
                        '51800000-0000-4000-8000-000000000003');
  select winner_count_actual into a from public.competition_result_revisions
   where competition_id = 'c18c0000-0000-4000-8000-000000000003' and revision = 1;
  perform pg_temp.chk(
    '3 winner_count=3 distinct scores: top 3 are winners',
    n = 4 and w = 3 and good = 3 and a = 3
    and not exists (select 1 from public.competition_results
                     where competition_id = 'c18c0000-0000-4000-8000-000000000003'
                       and revision = 1 and is_winner
                       and student_id = '51800000-0000-4000-8000-000000000004')
    and (select ord from public.competition_results
          where competition_id = 'c18c0000-0000-4000-8000-000000000003'
            and revision = 1 and student_id = '51800000-0000-4000-8000-000000000004') = 4,
    format('participants=%s winners=%s winners_in_top3=%s actual=%s', n, w, good, a));
end $$;

do $$
declare n int; w int; a int; pc int; begin
  select count(*), count(*) filter (where is_winner) into n, w
    from public.competition_results
   where competition_id = 'c18c0000-0000-4000-8000-000000000004' and revision = 1;
  select winner_count_actual, participant_count into a, pc
    from public.competition_result_revisions
   where competition_id = 'c18c0000-0000-4000-8000-000000000004' and revision = 1;
  perform pg_temp.chk(
    '4 winner_count=3 with only 2 participants: both winners, actual=2',
    n = 2 and w = 2 and a = 2 and pc = 2
    and (select count(*) from public.competition_results
          where competition_id = 'c18c0000-0000-4000-8000-000000000004'
            and revision = 1 and is_winner
            and student_id in ('51800000-0000-4000-8000-000000000001',
                               '51800000-0000-4000-8000-000000000002')) = 2,
    format('participants=%s winners=%s actual=%s participant_count=%s', n, w, a, pc));
end $$;

do $$
declare n int; w int; a int; begin
  select count(*), count(*) filter (where is_winner) into n, w
    from public.competition_results
   where competition_id = 'c18c0000-0000-4000-8000-000000000005' and revision = 1;
  select winner_count_actual into a from public.competition_result_revisions
   where competition_id = 'c18c0000-0000-4000-8000-000000000005' and revision = 1;
  perform pg_temp.chk(
    '5 tie exactly at the cut line: all tied at boundary are winners',
    n = 3 and w = 2 and a = 2
    and (select count(*) from public.competition_results
          where competition_id = 'c18c0000-0000-4000-8000-000000000005'
            and revision = 1 and is_winner
            and student_id in ('51800000-0000-4000-8000-000000000001',
                               '51800000-0000-4000-8000-000000000002')) = 2
    and not exists (select 1 from public.competition_results
                     where competition_id = 'c18c0000-0000-4000-8000-000000000005'
                       and revision = 1 and is_winner
                       and student_id = '51800000-0000-4000-8000-000000000003'),
    format('participants=%s winners=%s actual=%s', n, w, a));
end $$;

do $$
declare n int; w int; a int; begin
  select count(*), count(*) filter (where is_winner) into n, w
    from public.competition_results
   where competition_id = 'c18c0000-0000-4000-8000-000000000006' and revision = 1;
  select winner_count_actual into a from public.competition_result_revisions
   where competition_id = 'c18c0000-0000-4000-8000-000000000006' and revision = 1;
  perform pg_temp.chk(
    '6 all participants tied: all are winners',
    n = 3 and w = 3 and a = 3,
    format('participants=%s winners=%s actual=%s', n, w, a));
end $$;

do $$
declare n int; w int; a int; pc int; complete boolean; begin
  select count(*), count(*) filter (where is_winner) into n, w
    from public.competition_results
   where competition_id = 'c18c0000-0000-4000-8000-000000000007';
  select winner_count_actual, participant_count, is_complete into a, pc, complete
    from public.competition_result_revisions
   where competition_id = 'c18c0000-0000-4000-8000-000000000007' and revision = 1;
  perform pg_temp.chk(
    '7 zero participants: empty snapshot, no winners, actual=0',
    n = 0 and w = 0 and a = 0 and pc = 0 and complete
    and (select active_revision from public.competitions
          where id = 'c18c0000-0000-4000-8000-000000000007') = 1,
    format('rows=%s winner_rows=%s actual=%s participant_count=%s complete=%s', n, w, a, pc, complete));
end $$;

-- ---------------------------------------------------------------------------
-- 10-11: award_competition_xp on C2 (wc=2, 3 participants, distinct scores)
-- ---------------------------------------------------------------------------
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"a18a0000-0000-4000-8000-00000000000a","role":"authenticated"}';
do $$ declare p int; wr int; bad_amount int; bad_flag int; begin
  perform public.award_competition_xp('c18c0000-0000-4000-8000-000000000002');
  select count(*) into p from public.competition_awards
   where competition_id = 'c18c0000-0000-4000-8000-000000000002'
     and kind = 'xp_participation' and voided_at is null;
  select count(*) into wr from public.competition_awards
   where competition_id = 'c18c0000-0000-4000-8000-000000000002'
     and kind = 'xp_winner' and voided_at is null;
  select count(*) into bad_amount from public.competition_awards a
   where a.competition_id = 'c18c0000-0000-4000-8000-000000000002'
     and a.voided_at is null
     and a.amount <> case a.kind when 'xp_winner' then 25.00 else 5.00 end;
  select count(*) into bad_flag from public.competition_awards a
   where a.competition_id = 'c18c0000-0000-4000-8000-000000000002'
     and a.voided_at is null
     and a.is_winner is distinct from (select r.is_winner from public.competition_results r
                                        where r.competition_id = a.competition_id
                                          and r.revision = a.results_revision
                                          and r.student_id = a.student_id);
  perform pg_temp.chk(
    '10 award XP: winner XP only to is_winner rows, participation to all, configured amounts',
    p = 3 and wr = 2 and bad_amount = 0 and bad_flag = 0
    and (select count(*) from public.competition_awards
          where competition_id = 'c18c0000-0000-4000-8000-000000000002'
            and kind = 'xp_winner' and voided_at is null
            and student_id in ('51800000-0000-4000-8000-000000000001',
                               '51800000-0000-4000-8000-000000000002')) = 2,
    format('participation=%s winner_xp=%s bad_amount=%s bad_flag=%s', p, wr, bad_amount, bad_flag));
end $$;

do $$ declare active int; total int; begin
  perform public.award_competition_xp('c18c0000-0000-4000-8000-000000000002');
  select count(*) filter (where voided_at is null), count(*) into active, total
    from public.competition_awards
   where competition_id = 'c18c0000-0000-4000-8000-000000000002';
  perform pg_temp.chk(
    '11 repeated award_competition_xp inserts nothing new',
    active = 5 and total = 5,
    format('active=%s total=%s', active, total));
end $$;
reset role;

-- ---------------------------------------------------------------------------
-- 13-17: repair guards on the C8 simulated pre-018 fixture
-- (awards are intentionally still active until after CHECK 17)
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"a18a0000-0000-4000-8000-00000000000a","role":"authenticated"}';
do $$ declare begin
  perform public.award_competition_xp('c18c0000-0000-4000-8000-000000000008');
  perform pg_temp.chk(
    '13a repair test setup: stale-snapshot awards are active',
    (select count(*) from public.competition_awards
      where competition_id = 'c18c0000-0000-4000-8000-000000000008'
        and voided_at is null) = 3,
    'awards from the stale snapshot are active');
  begin
    perform public.repair_competition_results('c18c0000-0000-4000-8000-000000000008',
                                              'repair attempt before voiding awards');
    perform pg_temp.chk('13b repair blocked while active awards exist', false, 'call succeeded');
  exception when others then
    perform pg_temp.chk('13b repair blocked while active awards exist',
                        position('void all active awards' in sqlerrm) > 0, sqlerrm);
  end;
end $$;
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"b18b0000-0000-4000-8000-00000000000b","role":"authenticated"}';
do $$ begin
  begin
    perform public.repair_competition_results('c18c0000-0000-4000-8000-000000000008',
                                              'not my competition to repair');
    perform pg_temp.chk('14 repair rejected for non-owner teacher', false, 'call succeeded');
  exception when others then
    perform pg_temp.chk('14 repair rejected for non-owner teacher',
                        position('not authorized' in sqlerrm) > 0, sqlerrm);
  end;
end $$;
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"51800000-0000-4000-8000-000000000001","role":"authenticated"}';
do $$ begin
  begin
    perform public.repair_competition_results('c18c0000-0000-4000-8000-000000000008',
                                              'student attempt to repair results');
    perform pg_temp.chk('15 repair rejected for student', false, 'call succeeded');
  exception when others then
    perform pg_temp.chk('15 repair rejected for student',
                        position('not authorized' in sqlerrm) > 0, sqlerrm);
  end;
end $$;
reset role;

set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
do $$ begin
  begin
    perform public.repair_competition_results('c18c0000-0000-4000-8000-000000000008',
                                              'anon attempt to repair results');
    perform pg_temp.chk('16 repair rejected for anon', false, 'call succeeded');
  exception when others then
    perform pg_temp.chk('16 repair rejected for anon', true, sqlerrm);
  end;
end $$;
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"a18a0000-0000-4000-8000-00000000000a","role":"authenticated"}';
do $$
declare m_blank text; m_short text; ok_blank boolean := false; ok_short boolean := false; begin
  begin
    perform public.repair_competition_results('c18c0000-0000-4000-8000-000000000008', null::text);
  exception when others then
    m_blank := sqlerrm;
    ok_blank := position('10 characters' in sqlerrm) > 0;
  end;
  begin
    perform public.repair_competition_results('c18c0000-0000-4000-8000-000000000008', 'too short');
  exception when others then
    m_short := sqlerrm;
    ok_short := position('10 characters' in sqlerrm) > 0;
  end;
  perform pg_temp.chk(
    '17 repair rejected for blank or short reason',
    ok_blank and ok_short,
    coalesce(m_blank, 'blank reason was accepted') || ' | ' || coalesce(m_short, 'short reason was accepted'));
end $$;

-- Void every active award on C8 (required before a repair).
do $$ declare r record; n int := 0; begin
  for r in select id from public.competition_awards
            where competition_id = 'c18c0000-0000-4000-8000-000000000008'
              and voided_at is null
  loop
    perform public.void_competition_award(r.id, 'voided before repair (harness)');
    n := n + 1;
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 12: repair creates revision 2 with corrected flags + history archive,
--     after all awards have been voided
-- ---------------------------------------------------------------------------
do $$ declare r text; active_awards int; c_rev int; sz int; w int; hist int; begin
  select count(*) into active_awards from public.competition_awards
   where competition_id = 'c18c0000-0000-4000-8000-000000000008' and voided_at is null;
  r := public.repair_competition_results(
         'c18c0000-0000-4000-8000-000000000008',
         'repair winner flags written by the migration 016 predicate defect');
  select active_revision into c_rev from public.competitions
   where id = 'c18c0000-0000-4000-8000-000000000008';
  select count(*) into sz from public.competition_results
   where competition_id = 'c18c0000-0000-4000-8000-000000000008' and revision = 2;
  select count(*) filter (where is_winner) into w from public.competition_results
   where competition_id = 'c18c0000-0000-4000-8000-000000000008' and revision = 2;
  select count(*) into hist from public.competition_results_history
   where competition_id = 'c18c0000-0000-4000-8000-000000000008' and revision = 1;
  perform pg_temp.chk(
    '12 repair after voiding awards: revision 2 with corrected flags + history',
    active_awards = 0 and r = 'repaired' and c_rev = 2 and sz = 2 and w = 2
    and (select winner_count_actual from public.competition_result_revisions
          where competition_id = 'c18c0000-0000-4000-8000-000000000008' and revision = 2) = 2
    and (select participant_count from public.competition_result_revisions
          where competition_id = 'c18c0000-0000-4000-8000-000000000008' and revision = 2) = 2
    and (select is_complete from public.competition_result_revisions
          where competition_id = 'c18c0000-0000-4000-8000-000000000008' and revision = 2)
    and (select closed_at_cutoff from public.competition_result_revisions
          where competition_id = 'c18c0000-0000-4000-8000-000000000008' and revision = 2)
        = (select closed_at_cutoff from public.competition_result_revisions
            where competition_id = 'c18c0000-0000-4000-8000-000000000008' and revision = 1)
    and (select source_fingerprint from public.competition_result_revisions
          where competition_id = 'c18c0000-0000-4000-8000-000000000008' and revision = 2)
        = (select source_fingerprint from public.competition_result_revisions
            where competition_id = 'c18c0000-0000-4000-8000-000000000008' and revision = 1)
    and (select superseded_by_revision from public.competition_result_revisions
          where competition_id = 'c18c0000-0000-4000-8000-000000000008' and revision = 1) = 2
    and hist = 2
    and (select is_winner from public.competition_results_history
          where competition_id = 'c18c0000-0000-4000-8000-000000000008' and revision = 1
            and student_id = '51800000-0000-4000-8000-000000000001') = false
    and (select is_winner from public.competition_results_history
          where competition_id = 'c18c0000-0000-4000-8000-000000000008' and revision = 1
            and student_id = '51800000-0000-4000-8000-000000000002') = true,
    format('result=%s active_revision=%s rows=%s winners=%s history_rows=%s', r, c_rev, sz, w, hist));
end $$;
reset role;

-- ---------------------------------------------------------------------------
-- 18: revision 1 is untouched and still immutable after the repair
-- ---------------------------------------------------------------------------
do $$
declare n_after int; sig_after text; unchanged boolean; immutable boolean := false; begin
  select count(*)::int,
         md5(coalesce(string_agg(
           student_id::text || '|' || best_score || '|' || best_total || '|' ||
           ord || '|' || is_winner, ',' order by student_id), ''))
    into n_after, sig_after
    from public.competition_results
   where competition_id = 'c18c0000-0000-4000-8000-000000000008' and revision = 1;
  unchanged := (n_after = (select n from rev1_before)
                and sig_after = (select sig from rev1_before));
  begin
    update public.competition_results
       set is_winner = true
     where competition_id = 'c18c0000-0000-4000-8000-000000000008'
       and revision = 1
       and student_id = '51800000-0000-4000-8000-000000000001';
    immutable := false;
  exception when others then
    immutable := position('immutable' in sqlerrm) > 0;
  end;
  perform pg_temp.chk(
    '18 revision 1 rows unchanged and immutable after repair',
    unchanged and immutable
    and (select is_complete from public.competition_result_revisions
          where competition_id = 'c18c0000-0000-4000-8000-000000000008' and revision = 1)
    and (select count(*) from public.competition_results
          where competition_id = 'c18c0000-0000-4000-8000-000000000008' and revision = 1) = 2,
    format('rows_before=%s rows_after=%s sig_match=%s update_rejected=%s',
           (select n from rev1_before), n_after, unchanged, immutable));
end $$;

-- ---------------------------------------------------------------------------
-- 19: repeated repair is a no-op ('unchanged', no extra revision)
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"a18a0000-0000-4000-8000-00000000000a","role":"authenticated"}';
do $$ declare r text; revs int; active int; begin
  r := public.repair_competition_results(
         'c18c0000-0000-4000-8000-000000000008',
         'second repair must be a no-op');
  select count(*) into revs from public.competition_result_revisions
   where competition_id = 'c18c0000-0000-4000-8000-000000000008';
  select active_revision into active from public.competitions
   where id = 'c18c0000-0000-4000-8000-000000000008';
  perform pg_temp.chk(
    '19 repeated repair returns unchanged and creates no additional revision',
    r = 'unchanged' and revs = 2 and active = 2,
    format('result=%s revisions=%s active_revision=%s', r, revs, active));
end $$;

-- ---------------------------------------------------------------------------
-- 20: awards after the repair target the new active revision and correct winners
-- ---------------------------------------------------------------------------
do $$
declare n int; w int; p int; bad_amount int; bad_rev int; bad_winner int; begin
  perform public.award_competition_xp('c18c0000-0000-4000-8000-000000000008');
  select count(*) filter (where voided_at is null) into n
    from public.competition_awards
   where competition_id = 'c18c0000-0000-4000-8000-000000000008';
  select count(*) into w from public.competition_awards
   where competition_id = 'c18c0000-0000-4000-8000-000000000008'
     and voided_at is null and kind = 'xp_winner';
  select count(*) into p from public.competition_awards
   where competition_id = 'c18c0000-0000-4000-8000-000000000008'
     and voided_at is null and kind = 'xp_participation';
  select count(*) into bad_amount from public.competition_awards a
   where a.competition_id = 'c18c0000-0000-4000-8000-000000000008'
     and a.voided_at is null
     and a.amount <> case a.kind when 'xp_winner' then 25.00 else 5.00 end;
  select count(*) into bad_rev from public.competition_awards a
   where a.competition_id = 'c18c0000-0000-4000-8000-000000000008'
     and a.voided_at is null
     and a.results_revision <> (select active_revision from public.competitions
                                 where id = 'c18c0000-0000-4000-8000-000000000008');
  select count(*) into bad_winner from public.competition_awards a
   where a.competition_id = 'c18c0000-0000-4000-8000-000000000008'
     and a.voided_at is null and a.kind = 'xp_winner'
     and not exists (select 1 from public.competition_results r
                      where r.competition_id = a.competition_id
                        and r.revision = a.results_revision
                        and r.student_id = a.student_id
                        and r.is_winner);
  perform pg_temp.chk(
    '20 awards after repair target new revision and corrected winner set',
    n = 4 and w = 2 and p = 2 and bad_amount = 0 and bad_rev = 0 and bad_winner = 0
    and (select count(*) from public.competition_awards
          where competition_id = 'c18c0000-0000-4000-8000-000000000008'
            and voided_at is null and kind = 'xp_winner'
            and student_id in ('51800000-0000-4000-8000-000000000001',
                               '51800000-0000-4000-8000-000000000002')) = 2,
    format('active_awards=%s winner_xp=%s participation=%s bad_amount=%s bad_revision=%s bad_winner=%s',
           n, w, p, bad_amount, bad_rev, bad_winner));
end $$;
reset role;

-- ---------------------------------------------------------------------------
-- 8-9: whole-fixture consistency (rank semantics + counts), now that the
-- repaired competition has the corrected revision active
-- ---------------------------------------------------------------------------
do $$ declare bad int; begin
  with fixture_ids(cid) as (
    select unnest(array[
      'c18c0000-0000-4000-8000-000000000001'::uuid,
      'c18c0000-0000-4000-8000-000000000002'::uuid,
      'c18c0000-0000-4000-8000-000000000003'::uuid,
      'c18c0000-0000-4000-8000-000000000004'::uuid,
      'c18c0000-0000-4000-8000-000000000005'::uuid,
      'c18c0000-0000-4000-8000-000000000006'::uuid,
      'c18c0000-0000-4000-8000-000000000007'::uuid,
      'c18c0000-0000-4000-8000-000000000008'::uuid])
  ),
  active as (
    select f.cid, c.active_revision as rev, c.winner_count
      from fixture_ids f join public.competitions c on c.id = f.cid
  ),
  ns as (
    select a.cid, a.rev, a.winner_count, count(r.student_id)::int as n
      from active a
      left join public.competition_results r
        on r.competition_id = a.cid and r.revision = a.rev
     group by a.cid, a.rev, a.winner_count
  ),
  bd as (
    select ns.cid, r.best_score as b_s, r.best_total as b_t
      from ns
      join public.competition_results r
        on r.competition_id = ns.cid and r.revision = ns.rev
       and r.ord = least(ns.winner_count, ns.n)
  )
  select count(*)::int into bad
    from ns
    join public.competition_results r
      on r.competition_id = ns.cid and r.revision = ns.rev
    left join bd on bd.cid = ns.cid
   where r.is_winner is distinct from (
           bd.b_s is not null
           and (public.ratio_gt(r.best_score, r.best_total, bd.b_s, bd.b_t)
                or public.ratio_eq(r.best_score, r.best_total, bd.b_s, bd.b_t)));
  perform pg_temp.chk(
    '8 is_winner matches rank semantics in every fixture',
    bad = 0, 'mismatches=' || bad);
end $$;

do $$ declare bad int; begin
  with fixture_ids(cid) as (
    select unnest(array[
      'c18c0000-0000-4000-8000-000000000001'::uuid,
      'c18c0000-0000-4000-8000-000000000002'::uuid,
      'c18c0000-0000-4000-8000-000000000003'::uuid,
      'c18c0000-0000-4000-8000-000000000004'::uuid,
      'c18c0000-0000-4000-8000-000000000005'::uuid,
      'c18c0000-0000-4000-8000-000000000006'::uuid,
      'c18c0000-0000-4000-8000-000000000007'::uuid,
      'c18c0000-0000-4000-8000-000000000008'::uuid])
  ),
  active as (
    select f.cid, c.active_revision as rev, c.winner_count
      from fixture_ids f join public.competitions c on c.id = f.cid
  ),
  ns as (
    select a.cid, a.rev, a.winner_count, count(r.student_id)::int as n
      from active a
      left join public.competition_results r
        on r.competition_id = a.cid and r.revision = a.rev
     group by a.cid, a.rev, a.winner_count
  ),
  bd as (
    select ns.cid, r.best_score as b_s, r.best_total as b_t
      from ns
      join public.competition_results r
        on r.competition_id = ns.cid and r.revision = ns.rev
       and r.ord = least(ns.winner_count, ns.n)
  )
  select count(*)::int into bad
    from ns
    join public.competition_result_revisions rr
      on rr.competition_id = ns.cid and rr.revision = ns.rev
    left join bd on bd.cid = ns.cid
   where rr.participant_count <> ns.n
      or rr.winner_count_actual <> (select count(*) from public.competition_results r
                                     where r.competition_id = ns.cid and r.revision = ns.rev
                                       and r.is_winner)
      or rr.winner_count_actual <> (select count(*) from public.competition_results r
                                     where r.competition_id = ns.cid and r.revision = ns.rev
                                       and bd.b_s is not null
                                       and (public.ratio_gt(r.best_score, r.best_total, bd.b_s, bd.b_t)
                                            or public.ratio_eq(r.best_score, r.best_total, bd.b_s, bd.b_t)));
  perform pg_temp.chk(
    '9 winner_count_actual equals qualifying winner count in every fixture',
    bad = 0, 'mismatches=' || bad);
end $$;

-- ---------------------------------------------------------------------------
-- Security regression: 018 objects keep the intended privilege boundary
-- ---------------------------------------------------------------------------
do $$ declare bad int; begin
  select count(*)::int into bad from (
    select 1 where not (select prosecdef from pg_proc p
                         join pg_namespace n on n.oid = p.pronamespace
                        where n.nspname = 'public' and p.proname = 'repair_competition_results')
    union all
    select 1 where not has_function_privilege(
      'authenticated', 'public.repair_competition_results(uuid,text)', 'EXECUTE')
    union all
    select 1 where has_function_privilege(
      'anon', 'public.repair_competition_results(uuid,text)', 'EXECUTE')
    union all
    select 1 where has_function_privilege(
      'authenticated', 'public.build_from_materialized(uuid,integer,uuid)', 'EXECUTE')
    union all
    select 1 where coalesce(
      (select array_to_string(p.proconfig, ',') from pg_proc p
        join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.proname = 'repair_competition_results'), '-')
      <> 'search_path=public, pg_temp'
  ) x;
  perform pg_temp.chk(
    'SEC repair is teacher-only, build helper internal, fixed search_path',
    bad = 0, 'violations=' || bad);
end $$;

-- ---------------------------------------------------------------------------
-- Results
-- ---------------------------------------------------------------------------
\echo
\echo ===FAILURES===
select name, ok, detail from tr where ok is not true order by id;
\echo ===SUMMARY===
select count(*) as total, count(*) filter (where ok) as passed,
       count(*) filter (where ok is not true) as failed
  from tr;
\echo ===DETAIL===
select id, name, ok, coalesce(detail, '') as detail from tr order by id;

rollback;
