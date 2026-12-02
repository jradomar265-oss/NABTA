-- Phase 10: global hard cap for real OpenAI testing.
create table public.main_agent_budget (
  id boolean primary key default true check (id),
  spent_usd numeric(10,6) not null default 0 check (spent_usd >= 0)
);
insert into public.main_agent_budget(id, spent_usd) values (true, 0) on conflict (id) do nothing;
alter table public.main_agent_budget enable row level security;
revoke all on public.main_agent_budget from anon, authenticated;
grant select on public.main_agent_budget to authenticated;
create policy main_agent_budget_read on public.main_agent_budget for select to authenticated using (true);

create or replace function public.main_agent_record_usage() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  update public.main_agent_budget set spent_usd = spent_usd + new.cost_usd where id = true;
  return new;
end; $$;
alter function public.main_agent_record_usage() owner to postgres;
revoke all on function public.main_agent_record_usage() from public, anon, authenticated;

create trigger main_agent_usage_budget_trigger
after insert on public.main_agent_usage
for each row execute function public.main_agent_record_usage();
