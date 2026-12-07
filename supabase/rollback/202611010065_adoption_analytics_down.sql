-- Undo 065. Restores the earlier default privileges and the open read on the AI budget row.
begin;

drop function if exists public.school_adoption(uuid, integer);
drop function if exists public.school_class_trend(uuid, integer);

update public.school_plan_catalog
   set features = array_remove(features, 'adoption_analytics');

alter default privileges grant execute on functions to public;
alter default privileges in schema public grant execute on functions to anon;

drop policy if exists main_agent_budget_read on public.main_agent_budget;
create policy main_agent_budget_read
  on public.main_agent_budget for select to authenticated using (true);

commit;
