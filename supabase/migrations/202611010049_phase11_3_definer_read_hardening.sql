-- Phase 11.3 hardening: SECURITY DEFINER reads bypass RLS, so the policies
-- replaced by 047/048 do not protect them. These functions checked only
-- classrooms.teacher_id, which let a suspended or ended school teacher keep
-- reading student names and XP. They now use teaches_classroom(), which also
-- requires an active school role for school-scoped classrooms (047).
-- Standalone classrooms are unaffected. Signatures and grants are unchanged.
begin;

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

  if not public.teaches_classroom(p_classroom_id) then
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

-- Only the teacher branch of "allowed" differs from migration 016.
create or replace function public.class_top10(p_classroom_id uuid)
returns table (rank bigint, display_name text, class_xp bigint)
language sql stable security definer set search_path = public, pg_temp
as $$
  with me as (select auth.uid() as uid),
  allowed as (
    select 1 from public.classroom_memberships m, me
     where m.classroom_id = p_classroom_id and m.student_id = me.uid
    union all
    select 1 where public.teaches_classroom(p_classroom_id)
  ),
  eligible as (
    select t.student_id, t.amount
      from public.xp_transactions t
      join public.assessments a on a.id = t.source_id and t.source_type = 'assessment'
      join public.lesson_assignments la
        on la.lesson_id = a.lesson_id and la.classroom_id = p_classroom_id
      join public.classroom_memberships m
        on m.classroom_id = p_classroom_id and m.student_id = t.student_id
     where t.created_at >= m.joined_at
       and t.created_at >= la.assigned_at
       and (select count(*) from public.lesson_assignments la2
             where la2.lesson_id = a.lesson_id) = 1
  ),
  per_student as (select student_id, sum(amount)::bigint xp from eligible group by student_id),
  members as (select student_id from public.classroom_memberships where classroom_id = p_classroom_id)
  select row_number() over (order by coalesce(ps.xp,0) desc, p.display_name asc, p.id asc)::bigint,
         p.display_name,
         coalesce(ps.xp,0)::bigint
    from members mm
    join public.profiles p on p.id = mm.student_id
    left join per_student ps on ps.student_id = mm.student_id
   where exists (select 1 from allowed)
   order by 3 desc, 2 asc, mm.student_id asc
   limit 10;
$$;

-- Only the v_is_teacher check differs from migration 029.
create or replace function public.competition_award_settlement_state(
  p_competition_id uuid
) returns table (award_id uuid, settled boolean, reversed boolean)
language plpgsql stable security definer set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_is_teacher boolean := false;
  v_is_member boolean := false;
begin
  if v_uid is null then return; end if;

  select exists (
    select 1 from public.competitions c
     where c.id = p_competition_id and public.teaches_classroom(c.classroom_id)
  ) into v_is_teacher;

  select exists (
    select 1 from public.classroom_memberships m
     join public.competitions c on c.classroom_id = m.classroom_id
     where c.id = p_competition_id and m.student_id = v_uid
  ) into v_is_member;

  if not (v_is_teacher or v_is_member) then return; end if;

  return query
  select a.id,
         exists (
           select 1 from public.xp_transactions t
            where t.competition_award_id = a.id and t.entry_type = 'credit'
         ),
         exists (
           select 1 from public.xp_transactions t
            where t.competition_award_id = a.id and t.entry_type = 'debit'
         )
    from public.competition_awards a
   where a.competition_id = p_competition_id
     and (v_is_teacher or a.student_id = v_uid);
end $$;

commit;
