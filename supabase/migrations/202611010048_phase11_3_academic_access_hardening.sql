-- Phase 11.3 academic access hardening: suspended or ended school staff must
-- not retain academic-record access through classroom-teacher policies.
begin;

drop policy if exists "Teachers read study progress for their classes" on public.lesson_study_progress;
create policy "Teachers read study progress for their classes"
  on public.lesson_study_progress for select to authenticated
  using (exists (
    select 1
    from public.lesson_assignments la
    join public.classrooms c on c.id = la.classroom_id
    where la.id = assignment_id
      and c.teacher_id = (select auth.uid())
      and (c.school_id is null or public.has_active_school_role(c.school_id, array['owner', 'admin', 'teacher']))
  ));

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
