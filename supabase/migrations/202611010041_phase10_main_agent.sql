-- Phase 10: persistent Main Agent state, trace, tool calls, approvals and usage.

create table public.main_agent_runs (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles(id) on delete restrict,
  goal text not null check (char_length(trim(goal)) between 3 and 4000),
  classroom_id uuid references public.classrooms(id) on delete restrict,
  lesson_id uuid references public.lessons(id) on delete restrict,
  status text not null default 'running'
    check (status in ('running','awaiting_input','awaiting_approval','completed','blocked','failed')),
  provider text not null,
  model text not null,
  max_turns integer not null default 6 check (max_turns between 1 and 12),
  max_tool_calls integer not null default 10 check (max_tool_calls between 1 and 20),
  max_cost_usd numeric(10,6) not null default 0.25 check (max_cost_usd > 0 and max_cost_usd <= 1),
  input_tokens integer not null default 0 check (input_tokens >= 0),
  output_tokens integer not null default 0 check (output_tokens >= 0),
  cost_usd numeric(10,6) not null default 0 check (cost_usd >= 0),
  started_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  finished_at timestamptz,
  error_code text
);
create index main_agent_runs_teacher_idx on public.main_agent_runs(teacher_id, started_at desc);

create table public.main_agent_plan_revisions (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.main_agent_runs(id) on delete cascade,
  revision integer not null check (revision >= 1),
  plan jsonb not null,
  plan_hash text not null,
  created_at timestamptz not null default now(),
  unique (run_id, revision)
);

create table public.main_agent_tool_calls (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.main_agent_runs(id) on delete cascade,
  tool_id text not null,
  tool_version text not null,
  input jsonb not null,
  output jsonb,
  status text not null check (status in ('succeeded','denied','failed')),
  error_code text,
  idempotency_key text not null unique,
  created_at timestamptz not null default now()
);
create index main_agent_tool_calls_run_idx on public.main_agent_tool_calls(run_id, created_at);

create table public.main_agent_approvals (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.main_agent_runs(id) on delete cascade,
  plan_revision integer not null,
  step_id text not null,
  tool_id text not null,
  plan_hash text not null,
  input_hash text not null,
  status text not null default 'pending'
    check (status in ('pending','approved','rejected','expired','consumed')),
  approved_by uuid references public.profiles(id) on delete restrict,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);
create index main_agent_approvals_run_idx on public.main_agent_approvals(run_id, created_at);

create table public.main_agent_events (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.main_agent_runs(id) on delete cascade,
  seq integer not null check (seq >= 1),
  type text not null,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (run_id, seq)
);

create table public.main_agent_usage (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.main_agent_runs(id) on delete cascade,
  teacher_id uuid not null references public.profiles(id) on delete restrict,
  model text not null,
  input_tokens integer not null check (input_tokens >= 0),
  output_tokens integer not null check (output_tokens >= 0),
  cost_usd numeric(10,6) not null check (cost_usd >= 0),
  created_at timestamptz not null default now()
);
create index main_agent_usage_teacher_idx on public.main_agent_usage(teacher_id, created_at desc);

alter table public.main_agent_runs enable row level security;
alter table public.main_agent_plan_revisions enable row level security;
alter table public.main_agent_tool_calls enable row level security;
alter table public.main_agent_approvals enable row level security;
alter table public.main_agent_events enable row level security;
alter table public.main_agent_usage enable row level security;

revoke all on public.main_agent_runs, public.main_agent_plan_revisions, public.main_agent_tool_calls,
  public.main_agent_approvals, public.main_agent_events, public.main_agent_usage from anon;
grant select, insert, update on public.main_agent_runs to authenticated;
grant select, insert on public.main_agent_plan_revisions, public.main_agent_tool_calls,
  public.main_agent_events, public.main_agent_usage to authenticated;
grant select, insert, update on public.main_agent_approvals to authenticated;

create policy main_agent_runs_owner on public.main_agent_runs for all to authenticated
  using (teacher_id = (select auth.uid()))
  with check (teacher_id = (select auth.uid()) and public.is_teacher());
create policy main_agent_revisions_owner on public.main_agent_plan_revisions for all to authenticated
  using (exists (select 1 from public.main_agent_runs r where r.id = run_id and r.teacher_id = (select auth.uid())))
  with check (exists (select 1 from public.main_agent_runs r where r.id = run_id and r.teacher_id = (select auth.uid())));
create policy main_agent_calls_owner on public.main_agent_tool_calls for all to authenticated
  using (exists (select 1 from public.main_agent_runs r where r.id = run_id and r.teacher_id = (select auth.uid())))
  with check (exists (select 1 from public.main_agent_runs r where r.id = run_id and r.teacher_id = (select auth.uid())));
create policy main_agent_approvals_owner on public.main_agent_approvals for all to authenticated
  using (exists (select 1 from public.main_agent_runs r where r.id = run_id and r.teacher_id = (select auth.uid())))
  with check (exists (select 1 from public.main_agent_runs r where r.id = run_id and r.teacher_id = (select auth.uid())));
create policy main_agent_events_owner on public.main_agent_events for all to authenticated
  using (exists (select 1 from public.main_agent_runs r where r.id = run_id and r.teacher_id = (select auth.uid())))
  with check (exists (select 1 from public.main_agent_runs r where r.id = run_id and r.teacher_id = (select auth.uid())));
create policy main_agent_usage_owner on public.main_agent_usage for all to authenticated
  using (teacher_id = (select auth.uid()))
  with check (teacher_id = (select auth.uid()));
