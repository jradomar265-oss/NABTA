-- Phase 9: private lesson materials, metadata, extraction state and storage policies.

create table public.lesson_materials (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null unique references public.lessons(id) on delete cascade,
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  storage_path text not null unique,
  original_filename text not null check (char_length(trim(original_filename)) between 1 and 160),
  mime_type text not null check (mime_type in (
    'text/plain',
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  )),
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 5242880),
  checksum text not null check (checksum ~ '^[a-f0-9]{64}$'),
  extraction_status text not null default 'pending'
    check (extraction_status in ('pending','ready','failed')),
  extracted_text text check (extracted_text is null or char_length(extracted_text) <= 20000),
  extraction_error text check (extraction_error is null or char_length(extraction_error) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index lesson_materials_teacher_idx on public.lesson_materials(teacher_id);

alter table public.lesson_materials enable row level security;

create policy lesson_materials_select_owner
  on public.lesson_materials for select to authenticated
  using (
    teacher_id = auth.uid()
    and exists (select 1 from public.lessons l where l.id = lesson_id and l.teacher_id = auth.uid())
  );

create policy lesson_materials_insert_owner
  on public.lesson_materials for insert to authenticated
  with check (
    teacher_id = auth.uid()
    and exists (select 1 from public.lessons l where l.id = lesson_id and l.teacher_id = auth.uid())
  );

create policy lesson_materials_update_owner
  on public.lesson_materials for update to authenticated
  using (
    teacher_id = auth.uid()
    and exists (select 1 from public.lessons l where l.id = lesson_id and l.teacher_id = auth.uid())
  )
  with check (
    teacher_id = auth.uid()
    and exists (select 1 from public.lessons l where l.id = lesson_id and l.teacher_id = auth.uid())
  );

create policy lesson_materials_delete_owner
  on public.lesson_materials for delete to authenticated
  using (
    teacher_id = auth.uid()
    and exists (select 1 from public.lessons l where l.id = lesson_id and l.teacher_id = auth.uid())
  );

grant select, insert, update, delete on public.lesson_materials to authenticated;
revoke all on public.lesson_materials from anon;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'lesson-materials',
  'lesson-materials',
  false,
  5242880,
  array[
    'text/plain',
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ]
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create policy lesson_materials_storage_select
  on storage.objects for select to authenticated
  using (
    bucket_id = 'lesson-materials'
    and exists (
      select 1 from public.lessons l
      where l.id::text = split_part(name, '/', 1)
        and l.teacher_id = auth.uid()
    )
  );

create policy lesson_materials_storage_insert
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'lesson-materials'
    and exists (
      select 1 from public.lessons l
      where l.id::text = split_part(name, '/', 1)
        and l.teacher_id = auth.uid()
    )
  );

create policy lesson_materials_storage_update
  on storage.objects for update to authenticated
  using (
    bucket_id = 'lesson-materials'
    and exists (
      select 1 from public.lessons l
      where l.id::text = split_part(name, '/', 1)
        and l.teacher_id = auth.uid()
    )
  );

create policy lesson_materials_storage_delete
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'lesson-materials'
    and exists (
      select 1 from public.lessons l
      where l.id::text = split_part(name, '/', 1)
        and l.teacher_id = auth.uid()
    )
  );
