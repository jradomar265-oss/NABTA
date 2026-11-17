-- =============================================================================
-- Migration 017 — Secure classroom student directory (teacher-only)
--
-- Purpose
--   Teachers can read `competition_results` / `competition_awards` for their own
--   classrooms (migration 016 RLS), but `profiles` RLS is own-row-only, so a
--   teacher cannot resolve a student_id to a display name. This single RPC closes
--   that gap without granting any direct access to `profiles`.
--
-- Security boundary
--   * SECURITY DEFINER, fixed search_path (same convention as migration 016).
--   * Caller identity comes from auth.uid() only. No caller-supplied teacher id
--     is accepted as proof of ownership.
--   * The classroom ownership check (classrooms.teacher_id = auth.uid()) is
--     enforced before any row is produced; unauthorized callers get a safe error.
--   * Results are constrained to members of the requested classroom and to
--     profiles with role = 'student' (teachers/other roles excluded).
--   * Only (student_id, display_name) are exposed. No email, XP, avatar, role,
--     or any other profile column.
--   * No existing policy, grant, function, table or row is modified. Additive.
-- =============================================================================

create or replace function public.class_students(p_classroom_id uuid)
returns table (student_id uuid, display_name text)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_caller uuid := auth.uid();
begin
  if v_caller is null then
    raise exception 'not authenticated';
  end if;

  -- Ownership gate: only the teacher who owns this classroom may list its students.
  if not exists (
    select 1
      from public.classrooms c
     where c.id = p_classroom_id
       and c.teacher_id = v_caller
  ) then
    raise exception 'not authorized for this classroom';
  end if;

  return query
    select m.student_id, p.display_name
      from public.classroom_memberships m
      join public.profiles p on p.id = m.student_id
     where m.classroom_id = p_classroom_id
       and p.role = 'student'
     order by p.display_name asc, m.student_id asc;
end;
$$;

-- Privileges: no anonymous or PUBLIC execution; authenticated only.
revoke all on function public.class_students(uuid) from public;
revoke all on function public.class_students(uuid) from anon;
grant execute on function public.class_students(uuid) to authenticated;

comment on function public.class_students(uuid) is
  'Teacher-only directory: returns (student_id, display_name) for student members of a classroom the caller owns. SECURITY DEFINER; no access to other profile fields, no policy changes.';
