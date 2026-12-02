-- Phase 11.2: school-scoped teacher/class operations and assignment metadata.

begin;

alter table public.classrooms
  add column if not exists description text,
  add column if not exists archived_at timestamptz,
  add column if not exists archived_by uuid references public.profiles(id) on delete set null;

alter table public.classrooms
  add constraint classrooms_description_length check (description is null or char_length(description) <= 1000);

alter table public.lesson_assignments
  add column if not exists instructions text,
  add column if not exists available_from timestamptz,
  add column if not exists due_at timestamptz,
  add column if not exists archived_at timestamptz,
  add column if not exists archived_by uuid references public.profiles(id) on delete set null;

alter table public.lesson_assignments
  add constraint lesson_assignments_instructions_length check (instructions is null or char_length(instructions) <= 2000);

create index if not exists classrooms_school_archived_idx on public.classrooms(school_id, archived_at);
create index if not exists lesson_assignments_classroom_archived_idx on public.lesson_assignments(classroom_id, archived_at);

create or replace function public.validate_school_classroom_teacher()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.school_id is null then
    return new;
  end if;

  if not exists (
    select 1
      from public.schools s
      join public.school_memberships m on m.school_id = s.id
     where s.id = new.school_id
       and s.status = 'active'
       and m.user_id = new.teacher_id
       and m.status = 'active'
       and m.school_role in ('owner', 'admin', 'teacher')
  ) then
    raise exception 'assigned teacher must be an active member of the school';
  end if;

  return new;
end;
$$;
alter function public.validate_school_classroom_teacher() owner to postgres;
revoke all on function public.validate_school_classroom_teacher() from public, anon, authenticated, service_role;

create trigger classrooms_validate_school_teacher
before insert or update of teacher_id, school_id on public.classrooms
for each row execute function public.validate_school_classroom_teacher();

create or replace function public.protect_school_classroom_scope()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.school_id is not null and new.school_id is distinct from old.school_id then
    raise exception 'school-scoped classrooms cannot change school';
  end if;
  return new;
end;
$$;
alter function public.protect_school_classroom_scope() owner to postgres;
revoke all on function public.protect_school_classroom_scope() from public, anon, authenticated, service_role;

create trigger classrooms_protect_school_scope
before update of school_id on public.classrooms
for each row execute function public.protect_school_classroom_scope();

create or replace function public.reject_school_classroom_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.school_id is not null then
    raise exception 'archive school-scoped classrooms instead of deleting';
  end if;
  return old;
end;
$$;
alter function public.reject_school_classroom_delete() owner to postgres;
revoke all on function public.reject_school_classroom_delete() from public, anon, authenticated, service_role;

create trigger classrooms_reject_school_delete
before delete on public.classrooms
for each row execute function public.reject_school_classroom_delete();

create policy school_managers_update_classrooms
  on public.classrooms for update to authenticated
  using (school_id is not null and public.has_active_school_role(school_id, array['owner', 'admin']))
  with check (school_id is not null and public.has_active_school_role(school_id, array['owner', 'admin']));

create policy school_managers_insert_classrooms
  on public.classrooms for insert to authenticated
  with check (
    school_id is not null
    and public.has_active_school_role(school_id, array['owner', 'admin'])
    and exists (
      select 1
        from public.school_memberships m
        join public.schools s on s.id = m.school_id
       where m.school_id = classrooms.school_id
         and m.user_id = classrooms.teacher_id
         and m.status = 'active'
         and s.status = 'active'
         and m.school_role in ('owner', 'admin', 'teacher')
    )
  );

create or replace function public.validate_school_assignment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  classroom_school uuid;
  lesson_school uuid;
begin
  select school_id into classroom_school from public.classrooms where id = new.classroom_id;
  select school_id into lesson_school from public.lessons where id = new.lesson_id;

  if classroom_school is null and lesson_school is null then
    return new;
  end if;

  if classroom_school is null or lesson_school is not null and classroom_school is distinct from lesson_school then
    raise exception 'assignment school scope does not match the classroom';
  end if;

  return new;
end;
$$;
alter function public.validate_school_assignment() owner to postgres;
revoke all on function public.validate_school_assignment() from public, anon, authenticated, service_role;

create trigger lesson_assignments_validate_school_scope
before insert or update of classroom_id, lesson_id on public.lesson_assignments
for each row execute function public.validate_school_assignment();

grant update (instructions, available_from, due_at, archived_at, archived_by)
  on public.lesson_assignments to authenticated;

create policy assignment_teachers_update
  on public.lesson_assignments for update to authenticated
  using (public.teaches_classroom(classroom_id))
  with check (public.teaches_classroom(classroom_id));

create or replace function public.list_school_teachers(p_school_id uuid)
returns table (
  membership_id uuid,
  user_id uuid,
  display_name text,
  school_role text,
  status text,
  classroom_count bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.has_active_school_role(p_school_id, array['owner', 'admin']) then
    raise exception 'active school Owner or Admin required';
  end if;

  return query
    select m.id, p.id, p.display_name, m.school_role, m.status,
      (select count(*) from public.classrooms c where c.school_id = p_school_id and c.teacher_id = p.id)
    from public.school_memberships m
    join public.profiles p on p.id = m.user_id
    where m.school_id = p_school_id
      and m.status in ('active', 'suspended')
      and m.school_role in ('owner', 'admin', 'teacher')
    order by p.display_name;
end;
$$;
alter function public.list_school_teachers(uuid) owner to postgres;
revoke all on function public.list_school_teachers(uuid) from public, anon;
grant execute on function public.list_school_teachers(uuid) to authenticated;

commit;

