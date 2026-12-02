-- Academic chapter organization. Additive only: existing lessons, assignments,
-- progress, submissions, and XP history are untouched. XP rules are intentionally
-- not changed in this migration.

create table public.chapters (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles (id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 120),
  description text not null default '' check (char_length(description) <= 1000),
  xp_target integer not null default 100 check (xp_target between 50 and 500),
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index chapters_teacher_position_idx
  on public.chapters (teacher_id, position, created_at);

create table public.chapter_lessons (
  chapter_id uuid not null references public.chapters (id) on delete cascade,
  lesson_id uuid not null references public.lessons (id) on delete cascade,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  primary key (chapter_id, lesson_id)
);

create index chapter_lessons_chapter_position_idx
  on public.chapter_lessons (chapter_id, position, created_at);
create index chapter_lessons_lesson_idx
  on public.chapter_lessons (lesson_id);

create or replace function public.is_chapter_visible(p_chapter_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.chapter_lessons cl
    join public.lesson_assignments la on la.lesson_id = cl.lesson_id
    join public.classroom_memberships m on m.classroom_id = la.classroom_id
    where cl.chapter_id = p_chapter_id
      and m.student_id = auth.uid()
  );
$$;

revoke all on function public.is_chapter_visible(uuid) from public, anon;
grant execute on function public.is_chapter_visible(uuid) to authenticated;

alter table public.chapters enable row level security;
alter table public.chapter_lessons enable row level security;

grant select, insert, update, delete on public.chapters to authenticated;
grant select, insert, update, delete on public.chapter_lessons to authenticated;

create policy "Teachers manage their own chapters"
on public.chapters for all to authenticated
using (teacher_id = (select auth.uid()))
with check (teacher_id = (select auth.uid()));

create policy "Teachers manage their own chapter lessons"
on public.chapter_lessons for all to authenticated
using (
  exists (
    select 1 from public.chapters c
    where c.id = chapter_id and c.teacher_id = (select auth.uid())
  )
  and exists (
    select 1 from public.lessons l
    where l.id = lesson_id and l.teacher_id = (select auth.uid())
  )
)
with check (
  exists (
    select 1 from public.chapters c
    where c.id = chapter_id and c.teacher_id = (select auth.uid())
  )
  and exists (
    select 1 from public.lessons l
    where l.id = lesson_id and l.teacher_id = (select auth.uid())
  )
);

create policy "Students read chapters for assigned lessons"
on public.chapters for select to authenticated
using (public.is_chapter_visible(id));

create policy "Students read assigned chapter lessons"
on public.chapter_lessons for select to authenticated
using (
  exists (
    select 1
    from public.lesson_assignments la
    join public.classroom_memberships m on m.classroom_id = la.classroom_id
    where la.lesson_id = chapter_lessons.lesson_id
      and m.student_id = (select auth.uid())
  )
);
