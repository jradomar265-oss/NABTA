-- Rollback for migration 051. Removes read-only functions and restores the
-- original assignment read policy; no data is lost.
begin;

alter policy "Teachers and members can read assignments"
  on public.lesson_assignments
  using (public.teaches_classroom(classroom_id) or public.is_classroom_member(classroom_id));

drop function if exists public.school_assignments(uuid);
drop function if exists public.school_student_record(uuid, uuid);
drop function if exists public.school_class_analytics(uuid);

delete from supabase_migrations.schema_migrations
where version = '202611010051';

commit;
