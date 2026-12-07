-- Scoped teardown for the Phase 7 concurrency fixture.
-- Only rows created by concurrency-fixture-setup.sql are removed.
\set ON_ERROR_STOP on
begin;

-- Competition rows are protected by audit/immutability triggers. Disable user
-- triggers only inside this transaction, and re-enable before commit.
alter table public.competition_awards disable trigger user;
alter table public.competition_results disable trigger user;
alter table public.competition_results_history disable trigger user;
alter table public.competition_result_revisions disable trigger user;
alter table public.competitions disable trigger user;

delete from public.xp_transactions
 where student_id in ('f7100000-0000-4000-8000-000000000001','f7100000-0000-4000-8000-000000000002');
delete from public.competition_awards
 where competition_id in (
   select id from public.competitions
    where classroom_id = 'f7000000-0000-4000-8000-000000000001'
 );
delete from public.competition_results
 where competition_id in (
   select id from public.competitions
    where classroom_id = 'f7000000-0000-4000-8000-000000000001'
 );
delete from public.competition_results_history
 where competition_id in (
   select id from public.competitions
    where classroom_id = 'f7000000-0000-4000-8000-000000000001'
 );
delete from public.competition_result_revisions
 where competition_id in (
   select id from public.competitions
    where classroom_id = 'f7000000-0000-4000-8000-000000000001'
 );
delete from public.competitions
 where classroom_id = 'f7000000-0000-4000-8000-000000000001';

commit;

alter table public.competition_awards enable trigger user;
alter table public.competition_results enable trigger user;
alter table public.competition_results_history enable trigger user;
alter table public.competition_result_revisions enable trigger user;
alter table public.competitions enable trigger user;

begin;


delete from public.student_answers
 where submission_id in (
   select id from public.submissions
    where student_id in ('f7100000-0000-4000-8000-000000000001','f7100000-0000-4000-8000-000000000002')
 );
delete from public.submissions
 where student_id in ('f7100000-0000-4000-8000-000000000001','f7100000-0000-4000-8000-000000000002');
delete from public.answer_keys where question_id in ('f7400000-0000-4000-8000-000000000001','f7400000-0000-4000-8000-000000000002','f7400000-0000-4000-8000-000000000003');
delete from public.questions where id in ('f7400000-0000-4000-8000-000000000001','f7400000-0000-4000-8000-000000000002','f7400000-0000-4000-8000-000000000003');
delete from public.assessments where id in ('f7300000-0000-4000-8000-000000000001','f7300000-0000-4000-8000-000000000002','f7300000-0000-4000-8000-000000000003');
delete from public.lesson_assignments where lesson_id in ('f7200000-0000-4000-8000-000000000001','f7200000-0000-4000-8000-000000000002','f7200000-0000-4000-8000-000000000003');
delete from public.lessons where id in ('f7200000-0000-4000-8000-000000000001','f7200000-0000-4000-8000-000000000002','f7200000-0000-4000-8000-000000000003');
delete from public.classroom_memberships where classroom_id='f7000000-0000-4000-8000-000000000001';
delete from public.classrooms where id='f7000000-0000-4000-8000-000000000001';
delete from public.profiles where id in ('f7100000-0000-4000-8000-000000000001','f7100000-0000-4000-8000-000000000002');
delete from auth.users where id in ('f7100000-0000-4000-8000-000000000001','f7100000-0000-4000-8000-000000000002');

commit;
