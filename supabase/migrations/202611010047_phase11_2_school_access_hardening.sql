-- Phase 11.2 hardening: suspended/ended school staff must not retain classroom
-- or lesson access through legacy teacher-owned permissive policies.

begin;

create or replace function public.has_active_school_role(
  p_school_id uuid,
  p_roles text[]
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    p_school_id is not null
    and p_roles is not null
    and public.current_school_role(p_school_id) = any (p_roles),
    false
  );
$$;
alter function public.has_active_school_role(uuid, text[]) owner to postgres;
revoke all on function public.has_active_school_role(uuid, text[])
  from public, anon, service_role;
grant execute on function public.has_active_school_role(uuid, text[])
  to authenticated;

create or replace function public.teaches_classroom(classroom uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.classrooms c
     where c.id = classroom
       and c.teacher_id = (select auth.uid())
       and (
         c.school_id is null
         or public.has_active_school_role(c.school_id, array['owner', 'admin', 'teacher'])
       )
  );
$$;

drop policy if exists "Teachers and members can read classrooms" on public.classrooms;
create policy "Teachers and members can read classrooms"
  on public.classrooms for select to authenticated
  using (
    (
      teacher_id = (select auth.uid())
      and (school_id is null or public.has_active_school_role(school_id, array['owner', 'admin', 'teacher']))
    )
    or public.is_classroom_member(id)
  );

drop policy if exists "Teachers can create classrooms" on public.classrooms;
create policy "Teachers can create classrooms"
  on public.classrooms for insert to authenticated
  with check (
    teacher_id = (select auth.uid())
    and public.is_teacher()
    and (school_id is null or public.has_active_school_role(school_id, array['owner', 'admin', 'teacher']))
  );

drop policy if exists "Teachers can update their classrooms" on public.classrooms;
create policy "Teachers can update their classrooms"
  on public.classrooms for update to authenticated
  using (
    teacher_id = (select auth.uid())
    and (school_id is null or public.has_active_school_role(school_id, array['owner', 'admin', 'teacher']))
  )
  with check (
    teacher_id = (select auth.uid())
    and (school_id is null or public.has_active_school_role(school_id, array['owner', 'admin', 'teacher']))
  );

drop policy if exists "Teachers can delete their classrooms" on public.classrooms;
create policy "Teachers can delete their classrooms"
  on public.classrooms for delete to authenticated
  using (
    teacher_id = (select auth.uid())
    and (school_id is null or public.has_active_school_role(school_id, array['owner', 'admin', 'teacher']))
  );

drop policy if exists "Teachers can manage their lessons" on public.lessons;
create policy "Teachers can manage their lessons"
  on public.lessons for all to authenticated
  using (
    teacher_id = (select auth.uid())
    and (school_id is null or public.has_active_school_role(school_id, array['owner', 'admin', 'teacher']))
  )
  with check (
    teacher_id = (select auth.uid())
    and public.is_teacher()
    and (school_id is null or public.has_active_school_role(school_id, array['owner', 'admin', 'teacher']))
  );

commit;
