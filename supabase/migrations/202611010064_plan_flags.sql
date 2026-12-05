-- Individual plans, phase D: flags for the teacher.
-- A step a student could not master in two checks waits for the teacher. The teacher sees when it was
-- flagged, goes through it with the student, then marks it mastered.
begin;

alter table public.student_plan_steps
  add column flagged_at timestamptz,
  add column resolved_at timestamptz,
  add column resolved_by uuid references public.profiles(id) on delete set null;

-- Steps flagged before this migration: the time of their last check answer.
update public.student_plan_steps s
   set flagged_at = coalesce((select max(a.created_at) from public.plan_attempts a where a.step_id = s.id), now())
 where s.status = 'needs_teacher' and s.flagged_at is null;

create index student_plan_steps_flagged_idx on public.student_plan_steps (flagged_at) where status = 'needs_teacher';

-- The flag time is set by the database, never by a client.
create or replace function public.plan_step_flag_time()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'needs_teacher' and old.status is distinct from 'needs_teacher' then
    new.flagged_at := now();
    new.resolved_at := null;
    new.resolved_by := null;
  end if;
  return new;
end;
$$;
revoke all on function public.plan_step_flag_time() from public, anon, authenticated, service_role;

create trigger student_plan_steps_flag_time
  before update of status on public.student_plan_steps
  for each row execute function public.plan_step_flag_time();

-- The teacher went through the objective with the student and is satisfied: the step is mastered,
-- and the next waiting objective starts, keeping at most 3 in hand.
create or replace function public.resolve_plan_step(p_step uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_step public.student_plan_steps;
  v_classroom uuid;
  v_in_hand integer;
  v_started uuid;
begin
  select s.* into v_step from public.student_plan_steps s where s.id = p_step for update;
  if found then
    select p.classroom_id into v_classroom from public.student_plans p where p.id = v_step.plan_id and p.status = 'active';
  end if;
  -- One message for "no such step" and "not your class", so the reply says nothing about other classes.
  if v_classroom is null or not public.teaches_classroom(v_classroom) then
    raise exception 'this step was not found';
  end if;
  if v_step.status <> 'needs_teacher' then
    raise exception 'this step is not waiting for you';
  end if;

  update public.student_plan_steps
     set status = 'mastered', mastered_at = now(), resolved_at = now(), resolved_by = (select auth.uid())
   where id = v_step.id;

  select count(*) into v_in_hand from public.student_plan_steps
   where plan_id = v_step.plan_id and status in ('active', 'needs_teacher');
  if v_in_hand < 3 then
    update public.student_plan_steps set status = 'active'
     where id = (select id from public.student_plan_steps
                  where plan_id = v_step.plan_id and status = 'queued' order by position limit 1)
    returning id into v_started;
  end if;
  update public.student_plans set updated_at = now() where id = v_step.plan_id;

  return jsonb_build_object('status', 'mastered', 'next_step_started', v_started is not null);
end;
$$;

alter function public.resolve_plan_step(uuid) owner to postgres;
revoke all on function public.resolve_plan_step(uuid) from public, anon, service_role;
grant execute on function public.resolve_plan_step(uuid) to authenticated;

commit;
