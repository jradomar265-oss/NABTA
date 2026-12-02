-- One lesson may belong to at most one chapter. Preflight audit confirmed no duplicates.
-- Additive data-integrity migration only; lessons, assignments, progress, submissions and
-- XP history are untouched.

alter table public.chapter_lessons
  add constraint chapter_lessons_lesson_id_key unique (lesson_id);

-- Atomically move an existing owned lesson into an owned chapter. The delete and insert
-- share one function transaction, so a failed insert restores the original relationship.
create or replace function public.move_lesson_to_chapter(
  p_chapter_id uuid,
  p_lesson_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_teacher uuid := auth.uid();
  v_position integer;
begin
  if v_teacher is null then
    raise exception 'You need to be signed in.';
  end if;

  if not exists (
    select 1 from public.profiles p
    where p.id = v_teacher and p.role = 'teacher'
  ) then
    raise exception 'Only teachers can organize chapters.';
  end if;

  perform 1
  from public.chapters c
  where c.id = p_chapter_id and c.teacher_id = v_teacher
  for update;
  if not found then
    raise exception 'That chapter is not yours to edit.';
  end if;

  if not exists (
    select 1 from public.lessons l
    where l.id = p_lesson_id and l.teacher_id = v_teacher
  ) then
    raise exception 'That lesson is not yours to organize.';
  end if;

  -- Serialize moves for this lesson; the unique constraint remains the final guard.
  perform 1 from public.chapter_lessons cl where cl.lesson_id = p_lesson_id for update;

  select coalesce(max(cl.position) + 1, 0)
  into v_position
  from public.chapter_lessons cl
  where cl.chapter_id = p_chapter_id;

  delete from public.chapter_lessons where lesson_id = p_lesson_id;

  insert into public.chapter_lessons (chapter_id, lesson_id, position)
  values (p_chapter_id, p_lesson_id, v_position);
end;
$$;

revoke all on function public.move_lesson_to_chapter(uuid, uuid) from public, anon;
grant execute on function public.move_lesson_to_chapter(uuid, uuid) to authenticated;
