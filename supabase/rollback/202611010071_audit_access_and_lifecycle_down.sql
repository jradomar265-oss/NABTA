-- Rollback for 202611010071: restores the 048, 033, 019 and 021 definitions.
begin;

drop trigger if exists lesson_assignments_within_plan_reopen on public.lesson_assignments;

grant execute on function public.evaluate_intervention(uuid) to authenticated;

create or replace function public.lesson_contexts_no_delete()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  raise exception 'lesson context history cannot be deleted';
end $$;

alter table public.student_wallets drop constraint if exists student_wallets_student_id_fkey;
alter table public.student_wallets
  add constraint student_wallets_student_id_fkey
  foreign key (student_id) references public.profiles(id) on delete restrict;
drop trigger if exists student_wallets_no_delete on public.student_wallets;
create trigger student_wallets_no_delete before delete on public.student_wallets
for each row execute function public.reject_wallet_mutation();
drop function if exists public.reject_wallet_delete();

drop trigger if exists submissions_need_open_assignment on public.submissions;
drop function if exists public.submission_needs_open_assignment();

drop policy if exists "Teachers read submissions for their classes" on public.submissions;
create policy "Teachers read submissions for their classes"
  on public.submissions for select to authenticated
  using (exists (
    select 1
    from public.assessments a
    join public.lesson_assignments la on la.lesson_id = a.lesson_id
    join public.classrooms c on c.id = la.classroom_id
    where a.id = assessment_id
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
    where s.id = submission_id
      and c.teacher_id = (select auth.uid())
      and (c.school_id is null or public.has_active_school_role(c.school_id, array['owner', 'admin', 'teacher']))
  ));

commit;
