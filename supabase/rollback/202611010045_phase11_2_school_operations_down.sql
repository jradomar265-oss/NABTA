-- Phase 11.2 rollback. Removes only migration 045 additions.
-- Back up classroom/assignment metadata and archive fields before using outside
-- an isolated database. School foundation objects from migration 044 remain.
begin;

drop policy if exists school_managers_insert_classrooms on public.classrooms;
drop policy if exists school_managers_update_classrooms on public.classrooms;
drop policy if exists assignment_teachers_update on public.lesson_assignments;

drop trigger if exists classrooms_validate_school_teacher on public.classrooms;
drop trigger if exists classrooms_protect_school_scope on public.classrooms;
drop trigger if exists classrooms_reject_school_delete on public.classrooms;
drop trigger if exists lesson_assignments_validate_school_scope on public.lesson_assignments;

drop function if exists public.list_school_teachers(uuid) cascade;
drop function if exists public.validate_school_assignment() cascade;
drop function if exists public.reject_school_classroom_delete() cascade;
drop function if exists public.protect_school_classroom_scope() cascade;
drop function if exists public.validate_school_classroom_teacher() cascade;

revoke update (instructions, available_from, due_at, archived_at, archived_by)
  on public.lesson_assignments from authenticated;

alter table public.lesson_assignments
  drop column if exists instructions,
  drop column if exists available_from,
  drop column if exists due_at,
  drop column if exists archived_at,
  drop column if exists archived_by;

alter table public.classrooms
  drop column if exists description,
  drop column if exists archived_at,
  drop column if exists archived_by;

delete from supabase_migrations.schema_migrations
where version = '202611010045';

commit;
