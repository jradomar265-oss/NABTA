-- Audit round, December 2026. Five database defects found by a full review of the final
-- state of migrations 001-070. Each block is independent.
begin;

-- ---------------------------------------------------------------------------
-- 1. A lead teacher could read the submissions and answers of students outside the class.
--    048's policies joined only assessment -> lesson -> any class the teacher leads, so a
--    lesson shared with another class (a co-teacher's own class, a personal class, another
--    school) exposed that class's results. The student must be a member of the class that
--    makes the teacher a reader, as in 054's co-teacher policies.
-- ---------------------------------------------------------------------------
drop policy if exists "Teachers read submissions for their classes" on public.submissions;
create policy "Teachers read submissions for their classes"
  on public.submissions for select to authenticated
  using (exists (
    select 1
    from public.assessments a
    join public.lesson_assignments la on la.lesson_id = a.lesson_id
    join public.classrooms c on c.id = la.classroom_id
    join public.classroom_memberships m on m.classroom_id = la.classroom_id and m.student_id = submissions.student_id
    where a.id = submissions.assessment_id
      and c.teacher_id = (select auth.uid())
      and (c.school_id is null or public.has_active_school_role(c.school_id, array['owner', 'admin', 'teacher']))
  ));

drop policy if exists "Teachers read answers for their classes" on public.student_answers;
create policy "Teachers read answers for their classes"
  on public.student_answers for select to authenticated
  using (exists (
    select 1
    from public.submissions s
    join public.assessments a on a.id = s.assessment_id
    join public.lesson_assignments la on la.lesson_id = a.lesson_id
    join public.classrooms c on c.id = la.classroom_id
    join public.classroom_memberships m on m.classroom_id = la.classroom_id and m.student_id = s.student_id
    where s.id = student_answers.submission_id
      and c.teacher_id = (select auth.uid())
      and (c.school_id is null or public.has_active_school_role(c.school_id, array['owner', 'admin', 'teacher']))
  ));

-- ---------------------------------------------------------------------------
-- 2. A submission was accepted before its assignment opened and after it was archived:
--    submit_challenge (006, 038) checks only that the lesson is assigned to one of the
--    student's classes. Every submission now needs an open assignment. One guard on the
--    table covers both functions without copying their bodies.
-- ---------------------------------------------------------------------------
create or replace function public.submission_needs_open_assignment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1
    from public.assessments a
    join public.lesson_assignments la on la.lesson_id = a.lesson_id
    join public.classroom_memberships m on m.classroom_id = la.classroom_id and m.student_id = new.student_id
    where a.id = new.assessment_id
      and la.archived_at is null
      and (la.available_from is null or la.available_from <= now())
  ) then
    raise exception 'That activity is not open for you yet';
  end if;
  return new;
end;
$$;

drop trigger if exists submissions_need_open_assignment on public.submissions;
create trigger submissions_need_open_assignment
before insert on public.submissions
for each row execute function public.submission_needs_open_assignment();

-- ---------------------------------------------------------------------------
-- 3. No account could be deleted: every profile gets a wallet, the wallet's foreign key is
--    RESTRICT and a trigger refuses every wallet delete. So a school's rollback of a teacher
--    account it just created always failed and left an orphan account. An empty wallet with
--    no history now goes with its profile; a wallet with any history still blocks the delete
--    (wallet_transactions keeps its own RESTRICT key), so the ledger stays whole.
-- ---------------------------------------------------------------------------
create or replace function public.reject_wallet_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.wallet_xp = 0
     and not exists (select 1 from public.profiles p where p.id = old.student_id)
     and not exists (select 1 from public.wallet_transactions t where t.student_id = old.student_id) then
    return old;
  end if;
  raise exception 'wallet_transactions is append-only';
end;
$$;

drop trigger if exists student_wallets_no_delete on public.student_wallets;
create trigger student_wallets_no_delete
before delete on public.student_wallets
for each row execute function public.reject_wallet_delete();

alter table public.student_wallets drop constraint if exists student_wallets_student_id_fkey;
alter table public.student_wallets
  add constraint student_wallets_student_id_fkey
  foreign key (student_id) references public.profiles(id) on delete cascade;

-- ---------------------------------------------------------------------------
-- 4. A lesson with a context could never be deleted (nor its teacher): the history guard
--    also fired on the cascade from the lesson itself. History stays undeletable on its own.
-- ---------------------------------------------------------------------------
create or replace function public.lesson_contexts_no_delete()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if not exists (select 1 from public.lessons l where l.id = old.lesson_id) then
    return old; -- the lesson itself is being deleted
  end if;
  raise exception 'lesson context history cannot be deleted';
end $$;

-- ---------------------------------------------------------------------------
-- 5. evaluate_intervention (021) mixed other classes' students into the baseline and replaced
--    the evaluation the app saves through save_intervention_evaluation. The app never calls
--    it, so it is no longer callable.
-- ---------------------------------------------------------------------------
revoke execute on function public.evaluate_intervention(uuid) from authenticated;

-- ---------------------------------------------------------------------------
-- 6. Over the plan past the grace period, new assignments are refused (066), but an archived
--    one could be reopened. Reopening is new teaching work too.
-- ---------------------------------------------------------------------------
drop trigger if exists lesson_assignments_within_plan_reopen on public.lesson_assignments;
create trigger lesson_assignments_within_plan_reopen
before update of archived_at on public.lesson_assignments
for each row
when (old.archived_at is not null and new.archived_at is null)
execute function public.enforce_school_within_plan();

commit;
