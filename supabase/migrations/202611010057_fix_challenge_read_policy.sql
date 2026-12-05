-- Cross-school read leak in the student challenge policy (found by the school isolation test).
--
-- 202611010021 recreated "Students read published challenge assessments for assigned lessons"
-- with the same unqualified column that 202611010013 had already fixed:
--     where la.lesson_id = lesson_id      -- both sides resolve to la.lesson_id
-- Postgres stored it as `la.lesson_id = la.lesson_id`, which is always true, so any
-- student enrolled in any class with any assignment could read the row of every
-- published challenge in every school (title, lesson, teacher). Questions were not
-- exposed: their policy already qualifies `a.lesson_id`. Answer keys have no student policy.
--
-- The stored name was truncated to 63 characters, so both spellings are dropped.

drop policy if exists "Students read published challenge assessments for assigned lessons" on public.assessments;
drop policy if exists "Students read published challenge assessments for assigned less" on public.assessments;

create policy "Students read published challenges for assigned lessons"
  on public.assessments for select to authenticated
  using (
    kind = 'challenge'
    and status = 'published'
    and exists (
      select 1
        from public.lesson_assignments la
       where la.lesson_id = public.assessments.lesson_id
         and public.is_classroom_member(la.classroom_id)
    )
  );
