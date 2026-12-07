-- One submission per student per activity (challenge, practice, follow-up check).
--
-- submit_challenge() numbered retakes (attempt_no = max + 1) and only the quest page hid the
-- form after a submission. The student sees the correct answers right after submitting, so a
-- direct RPC call could resubmit with the key in hand, and the mastery map counts every attempt.
--
-- This guard refuses a second submission row for the same student and activity. It sits on the
-- table, so every path is covered (the live submit_challenge and the owner-only staged copies)
-- without rewriting their bodies. Two submissions racing past the check both number themselves
-- attempt 1, and the existing unique (student_id, assessment_id, attempt_no) refuses the second.
--
-- Existing rows are not touched: attempts already stored (retakes before this migration) stay
-- as they are. Plan practice and mastery checks use plan_attempts, not submissions, and are
-- unaffected.
create or replace function public.one_submission_per_activity_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.submissions s
     where s.student_id = new.student_id and s.assessment_id = new.assessment_id
  ) then
    raise exception 'You have already submitted this activity'
      using errcode = 'P0001', hint = 'already_submitted';
  end if;
  return new;
end $$;

revoke all on function public.one_submission_per_activity_guard() from public, anon, authenticated;

drop trigger if exists one_submission_per_activity_trg on public.submissions;
create trigger one_submission_per_activity_trg
  before insert on public.submissions
  for each row execute function public.one_submission_per_activity_guard();
