-- Rollback for migration 047: restores teaches_classroom() and the classroom and
-- lesson policies from migration 002.
--
-- MUST run before the 044 rollback. After 047 these base policies depend on
-- school_id, and the 044 rollback drops that column with CASCADE, which would
-- delete them and lock every teacher out of classrooms and lessons.
--
-- has_active_school_role() deliberately keeps its 047 body: the 044 version
-- returned NULL for unaffiliated accounts and exposed the teacher directory.
-- The 044 rollback removes the function altogether.
begin;

create or replace function public.teaches_classroom(classroom uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.classrooms
    where id = classroom and teacher_id = auth.uid()
  );
$$;

drop policy if exists "Teachers and members can read classrooms" on public.classrooms;
create policy "Teachers and members can read classrooms"
  on public.classrooms for select to authenticated
  using (teacher_id = auth.uid() or public.is_classroom_member(id));

drop policy if exists "Teachers can create classrooms" on public.classrooms;
create policy "Teachers can create classrooms"
  on public.classrooms for insert to authenticated
  with check (teacher_id = auth.uid() and public.is_teacher());

drop policy if exists "Teachers can update their classrooms" on public.classrooms;
create policy "Teachers can update their classrooms"
  on public.classrooms for update to authenticated
  using (teacher_id = auth.uid()) with check (teacher_id = auth.uid());

drop policy if exists "Teachers can delete their classrooms" on public.classrooms;
create policy "Teachers can delete their classrooms"
  on public.classrooms for delete to authenticated
  using (teacher_id = auth.uid());

drop policy if exists "Teachers can manage their lessons" on public.lessons;
create policy "Teachers can manage their lessons"
  on public.lessons for all to authenticated
  using (teacher_id = auth.uid()) with check (teacher_id = auth.uid() and public.is_teacher());

delete from supabase_migrations.schema_migrations
where version = '202611010047';

commit;
