-- GATE-1 remediation: coordinate classroom ownership changes with the shop toggle.
-- No broad UPDATE grant on classrooms is introduced.

create or replace function public.lock_classroom_ownership_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(
    hashtextextended('classroom-shop:' || new.id::text, 0)
  );
  return new;
end;
$$;

revoke all on function public.lock_classroom_ownership_change()
  from public, anon, authenticated, service_role;

create trigger classrooms_lock_shop_ownership
before update of teacher_id on public.classrooms
for each row execute function public.lock_classroom_ownership_change();

create or replace function public.set_classroom_shop_enabled(
  p_classroom_id uuid, p_enabled boolean
) returns void
language plpgsql security definer set search_path='' as $$
declare v_teacher uuid := public.economy_actor_id();
begin
  if v_teacher is null then raise exception 'not authenticated'; end if;

  perform pg_advisory_xact_lock(
    hashtextextended('classroom-shop:' || p_classroom_id::text, 0)
  );

  perform 1 from public.classrooms c
  where c.id=p_classroom_id and c.teacher_id=v_teacher;
  if not found then raise exception 'classroom not owned'; end if;

  insert into public.classroom_shop_settings(classroom_id,shop_enabled,updated_by)
  values(p_classroom_id,p_enabled,v_teacher)
  on conflict(classroom_id) do update
  set shop_enabled=excluded.shop_enabled, updated_by=excluded.updated_by, updated_at=now();
end; $$;

alter function public.set_classroom_shop_enabled(uuid,boolean) owner to nabta_economy_controls;
revoke all on function public.set_classroom_shop_enabled(uuid,boolean) from public, anon, service_role;
grant execute on function public.set_classroom_shop_enabled(uuid,boolean) to authenticated;
