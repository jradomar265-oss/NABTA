-- =============================================================================
-- NABTA Competitions + Class Leaderboard — migration 016
-- Implements the accepted V10 SQL design (incl. final micro-correction).
--
-- Ownership model:
--   * authenticated/anon get NO write privilege on any table created here.
--   * All writes go through SECURITY DEFINER functions owned by postgres.
--   * Every function validates auth.uid() and classroom ownership itself.
--
-- Creation order matters: tables -> indexes/constraints -> helpers ->
--   materialisation/builders -> trigger functions -> triggers ->
--   callable functions -> RLS -> policies -> grants.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------------

create table public.competitions (
  id uuid primary key default gen_random_uuid(),
  classroom_id uuid not null references public.classrooms(id) on delete restrict,
  assessment_id uuid not null references public.assessments(id) on delete restrict,
  created_by uuid not null references public.profiles(id) on delete restrict,
  title text not null check (char_length(trim(title)) between 3 and 160),
  opens_at timestamptz not null,
  closes_at timestamptz not null,
  xp_reward integer not null default 0 check (xp_reward between 0 and 500),
  participation_xp integer not null default 0 check (participation_xp between 0 and 500),
  marks_reward numeric(5,2) not null default 0 check (marks_reward between 0 and 100),
  winner_count integer not null default 3 check (winner_count between 1 and 50),
  status text not null default 'draft' check (status in ('draft','published','closed')),
  closed_at timestamptz,
  early_closed_at timestamptz,
  early_close_reason text check (char_length(early_close_reason) <= 300),
  active_revision integer not null default 0 check (active_revision >= 0),
  created_at timestamptz not null default now(),
  check (closes_at > opens_at),
  check (status <> 'closed' or closed_at is not null),
  check (
    (early_closed_at is null and early_close_reason is null)
    or (early_closed_at is not null and char_length(trim(early_close_reason)) >= 10)
  )
);

create table public.competition_result_revisions (
  competition_id uuid not null references public.competitions(id) on delete restrict,
  revision integer not null check (revision >= 1),
  closed_at_cutoff timestamptz not null,
  source_fingerprint text not null check (char_length(source_fingerprint) = 32),
  participant_count integer not null default 0 check (participant_count >= 0),
  winner_count_actual integer not null default 0 check (winner_count_actual >= 0),
  is_complete boolean not null default false,
  built_by uuid not null references public.profiles(id) on delete restrict,
  built_at timestamptz not null default now(),
  completed_at timestamptz,
  superseded_by_revision integer,
  reason text check (char_length(reason) <= 300),
  primary key (competition_id, revision),
  foreign key (competition_id, superseded_by_revision)
    references public.competition_result_revisions (competition_id, revision)
    deferrable initially deferred,
  check (superseded_by_revision is null or superseded_by_revision > revision),
  check ((is_complete and completed_at is not null) or (not is_complete and completed_at is null))
);

create table public.competition_results (
  competition_id uuid not null,
  revision integer not null,
  student_id uuid not null references public.profiles(id) on delete restrict,
  best_score integer not null check (best_score >= 0),
  best_total integer not null check (best_total > 0),
  check (best_score <= best_total),
  best_pct numeric(9,6) generated always as
    (round(best_score::numeric / best_total::numeric, 6)) stored,
  best_at timestamptz not null,
  ord integer not null check (ord >= 1),
  is_winner boolean not null,
  snapshot_at timestamptz not null default now(),
  snapshot_by uuid not null references public.profiles(id) on delete restrict,
  primary key (competition_id, revision, student_id),
  unique (competition_id, revision, ord),
  foreign key (competition_id, revision)
    references public.competition_result_revisions (competition_id, revision)
    on delete restrict
);

create table public.competition_results_history (
  history_id uuid primary key default gen_random_uuid(),
  competition_id uuid not null references public.competitions(id) on delete restrict,
  revision integer not null,
  student_id uuid not null references public.profiles(id) on delete restrict,
  best_score integer not null check (best_score >= 0),
  best_total integer not null check (best_total > 0),
  check (best_score <= best_total),
  best_pct numeric(9,6) generated always as
    (round(best_score::numeric / best_total::numeric, 6)) stored,
  best_at timestamptz not null,
  ord integer not null,
  is_winner boolean not null,
  archived_at timestamptz not null default now(),
  archived_by uuid not null references public.profiles(id) on delete restrict,
  reason text not null check (char_length(trim(reason)) >= 5)
);

create table public.competition_awards (
  id uuid primary key default gen_random_uuid(),
  competition_id uuid not null,
  results_revision integer not null,
  student_id uuid not null references public.profiles(id) on delete restrict,
  kind text not null check (kind in ('xp_winner','xp_participation','marks')),
  amount numeric(6,2) not null check (amount > 0),
  is_winner boolean not null,
  awarded_by uuid not null references public.profiles(id) on delete restrict,
  awarded_at timestamptz not null default now(),
  marks_approved_by uuid references public.profiles(id) on delete restrict,
  marks_approved_at timestamptz,
  voided_at timestamptz,
  voided_by uuid references public.profiles(id) on delete restrict,
  void_reason text check (char_length(void_reason) <= 200),
  foreign key (competition_id, results_revision)
    references public.competition_result_revisions (competition_id, revision)
    on delete restrict,
  check (kind <> 'xp_winner' or is_winner = true),
  check (kind <> 'marks' or (marks_approved_by is not null and marks_approved_at is not null)),
  check (kind = 'marks' or (marks_approved_by is null and marks_approved_at is null)),
  check (voided_at is null or voided_by is not null)
);

-- ---------------------------------------------------------------------------
-- 2. Indexes and constraints
-- ---------------------------------------------------------------------------

create unique index competitions_class_assessment_key
  on public.competitions (classroom_id, assessment_id);
create index competitions_classroom_status_idx
  on public.competitions (classroom_id, status);

create index competition_results_winner_idx
  on public.competition_results (competition_id, revision, is_winner);

create index competition_results_history_comp_idx
  on public.competition_results_history (competition_id, revision);

create unique index competition_awards_active_key
  on public.competition_awards (competition_id, student_id, kind)
  where voided_at is null;
create index competition_awards_student_idx
  on public.competition_awards (student_id, kind) where voided_at is null;

-- ---------------------------------------------------------------------------
-- 3. Exact rational comparison helpers (integer cross-multiplication)
-- ---------------------------------------------------------------------------

create or replace function public.ratio_gt(
  a_score integer, a_total integer, b_score integer, b_total integer
) returns boolean
language sql immutable set search_path = public, pg_temp
as $$ select a_score::numeric * b_total::numeric > b_score::numeric * a_total::numeric $$;

create or replace function public.ratio_eq(
  a_score integer, a_total integer, b_score integer, b_total integer
) returns boolean
language sql immutable set search_path = public, pg_temp
as $$ select a_score::numeric * b_total::numeric = b_score::numeric * a_total::numeric $$;

-- ---------------------------------------------------------------------------
-- 4. Materialisation and result building
-- ---------------------------------------------------------------------------

create or replace function public.materialize_competition_source(
  p_competition_id uuid, p_cutoff timestamptz
) returns text
language plpgsql security definer set search_path = public, pg_temp
as $$
declare v_c public.competitions; v_fp text;
begin
  select c.* into v_c from public.competitions c where c.id = p_competition_id;
  if not found then raise exception 'competition not found'; end if;
  if p_cutoff is null then raise exception 'cutoff required'; end if;

  drop table if exists pg_temp.nabta_comp_src;

  create temp table nabta_comp_src on commit drop as
  select s.id as submission_id, s.student_id, s.assessment_id,
         s.attempt_no, s.score, s.total, s.submitted_at
    from public.submissions s
    join public.classroom_memberships m
      on m.classroom_id = v_c.classroom_id and m.student_id = s.student_id
   where s.assessment_id = v_c.assessment_id
     and s.submitted_at >= v_c.opens_at
     and s.submitted_at <= p_cutoff
     and s.submitted_at >= m.joined_at
     and s.total > 0
     and s.score >= 0
     and s.score <= s.total;

  select md5(string_agg(
           format('%s|%s|%s|%s|%s',
                  student_id, score, total,
                  extract(epoch from submitted_at)::bigint, attempt_no),
           ',' order by student_id, attempt_no))
    into v_fp
    from nabta_comp_src;

  return coalesce(v_fp, md5(''));
end $$;

create or replace function public.build_from_materialized(
  p_competition_id uuid, p_revision integer, p_by uuid
) returns void
language plpgsql security definer set search_path = public, pg_temp
as $$
declare v_c public.competitions; v_complete boolean;
begin
  select c.* into v_c from public.competitions c where c.id = p_competition_id;
  if not found then raise exception 'competition not found'; end if;

  select r.is_complete into v_complete
    from public.competition_result_revisions r
   where r.competition_id = p_competition_id and r.revision = p_revision
   for update;
  if v_complete is null then raise exception 'revision not found'; end if;
  if v_complete then raise exception 'revision already complete'; end if;

  if to_regclass('pg_temp.nabta_comp_src') is null then
    raise exception 'source not materialized';
  end if;

  with best as (
    select e.* from nabta_comp_src e
     where not exists (
       select 1 from nabta_comp_src x
        where x.student_id = e.student_id
          and (
            public.ratio_gt(x.score, x.total, e.score, e.total)
            or (public.ratio_eq(x.score, x.total, e.score, e.total) and x.submitted_at < e.submitted_at)
            or (public.ratio_eq(x.score, x.total, e.score, e.total)
                and x.submitted_at = e.submitted_at and x.attempt_no < e.attempt_no)
          )
     )
  ),
  ranked as (
    select b.*,
           1 + (select count(*) from best o
                 where public.ratio_gt(o.score, o.total, b.score, b.total)
                    or (public.ratio_eq(o.score, o.total, b.score, b.total) and o.submitted_at < b.submitted_at)
                    or (public.ratio_eq(o.score, o.total, b.score, b.total)
                        and o.submitted_at = b.submitted_at and o.student_id < b.student_id)) as ord
      from best b
  ),
  boundary as (
    select r.score as b_score, r.total as b_total
      from ranked r
     where r.ord = least(v_c.winner_count, (select count(*) from ranked))
  )
  insert into public.competition_results
    (competition_id, revision, student_id, best_score, best_total, best_at, ord,
     is_winner, snapshot_at, snapshot_by)
  select v_c.id, p_revision, r.student_id, r.score, r.total, r.submitted_at, r.ord,
         exists (select 1 from boundary bd
                  where public.ratio_eq(r.score, r.total, bd.b_score, bd.b_total)),
         now(), p_by
    from ranked r;

  update public.competition_result_revisions
     set participant_count = (select count(*) from public.competition_results
                               where competition_id = p_competition_id and revision = p_revision),
         winner_count_actual = (select count(*) from public.competition_results
                                 where competition_id = p_competition_id and revision = p_revision
                                   and is_winner)
   where competition_id = p_competition_id and revision = p_revision;
end $$;

-- ---------------------------------------------------------------------------
-- 5. Trigger functions
-- ---------------------------------------------------------------------------

create or replace function public.competitions_guard()
returns trigger language plpgsql set search_path = public, pg_temp as $$
declare v_ok boolean;
begin
  if tg_op = 'INSERT' then
    if new.status <> 'draft' then raise exception 'competitions start as draft'; end if;
    if new.closed_at is not null or new.early_closed_at is not null
       or new.early_close_reason is not null then raise exception 'closure fields system-managed'; end if;
    if new.active_revision <> 0 then raise exception 'active_revision system-managed'; end if;
    return new;
  end if;

  if new.id is distinct from old.id then raise exception 'id is immutable'; end if;
  if new.created_at is distinct from old.created_at then raise exception 'created_at is immutable'; end if;
  if new.created_by is distinct from old.created_by then raise exception 'created_by is immutable'; end if;
  if new.classroom_id is distinct from old.classroom_id then raise exception 'classroom_id is immutable'; end if;
  if new.assessment_id is distinct from old.assessment_id then raise exception 'assessment_id is immutable'; end if;

  if not (
       (old.status = 'draft' and new.status in ('draft','published'))
    or (old.status = 'published' and new.status in ('published','closed'))
    or (old.status = 'closed' and new.status = 'closed')
  ) then raise exception 'invalid transition % -> %', old.status, new.status; end if;

  if old.status <> 'draft' then
    if (new.title, new.opens_at, new.closes_at, new.xp_reward,
        new.participation_xp, new.marks_reward, new.winner_count)
       is distinct from
       (old.title, old.opens_at, old.closes_at, old.xp_reward,
        old.participation_xp, old.marks_reward, old.winner_count) then
      raise exception 'published configuration is immutable';
    end if;
  end if;

  if new.status = 'closed' and old.status = 'published' then
    if new.closed_at is null then raise exception 'closed_at required'; end if;
    if new.closed_at > clock_timestamp() then raise exception 'closed_at cannot be in the future'; end if;

    if new.closed_at >= old.closes_at then
      if new.early_closed_at is not null or new.early_close_reason is not null then
        raise exception 'scheduled closure must not carry early-closure metadata';
      end if;
    else
      if new.early_closed_at is null or new.early_close_reason is null then
        raise exception 'early closure requires timestamp and reason';
      end if;
      if char_length(trim(new.early_close_reason)) < 10 then
        raise exception 'early closure reason too short';
      end if;
      if new.early_closed_at <> new.closed_at then
        raise exception 'early_closed_at must equal closed_at';
      end if;
    end if;
  else
    if new.closed_at is distinct from old.closed_at
       or new.early_closed_at is distinct from old.early_closed_at
       or new.early_close_reason is distinct from old.early_close_reason then
      raise exception 'closure fields are read-only outside closure';
    end if;
  end if;

  if new.active_revision <> old.active_revision then
    if new.status <> 'closed' then raise exception 'active_revision changes only when closed'; end if;
    if new.active_revision <> old.active_revision + 1 then raise exception 'active_revision must advance by one'; end if;
    select (r.is_complete and r.competition_id = old.id) into v_ok
      from public.competition_result_revisions r
     where r.competition_id = old.id and r.revision = new.active_revision;
    if v_ok is null or v_ok is not true then
      raise exception 'active_revision must reference a completed revision of this competition';
    end if;
  end if;

  return new;
end $$;

create or replace function public.competitions_closure_deferred_check()
returns trigger language plpgsql set search_path = public, pg_temp as $$
declare v_active integer; v_complete boolean;
begin
  if new.status <> 'closed' then return new; end if;

  select c.active_revision into v_active
    from public.competitions c where c.id = new.id;
  if v_active is null or v_active < 1 then
    raise exception 'a competition cannot be committed as closed without an active revision';
  end if;

  select r.is_complete into v_complete
    from public.competition_result_revisions r
   where r.competition_id = new.id and r.revision = v_active;
  if v_complete is null or v_complete is not true then
    raise exception 'the active revision must be complete before closure is committed';
  end if;

  return new;
end $$;

create or replace function public.competition_result_revisions_cutoff_guard()
returns trigger language plpgsql set search_path = public, pg_temp as $$
declare v_c public.competitions;
begin
  select c.* into v_c from public.competitions c where c.id = new.competition_id;
  if not found then raise exception 'competition not found'; end if;
  if v_c.closed_at is null then raise exception 'competition is not closed'; end if;

  if v_c.closed_at >= v_c.closes_at then
    if new.closed_at_cutoff <> v_c.closes_at then
      raise exception 'scheduled closure cutoff must equal closes_at';
    end if;
  else
    if new.closed_at_cutoff <> v_c.closed_at then
      raise exception 'early closure cutoff must equal closed_at';
    end if;
  end if;
  return new;
end $$;

create or replace function public.competition_result_revisions_guard()
returns trigger language plpgsql set search_path = public, pg_temp as $$
declare v_target_complete boolean;
begin
  if new.competition_id is distinct from old.competition_id then raise exception 'competition_id is immutable'; end if;
  if new.revision is distinct from old.revision then raise exception 'revision is immutable'; end if;
  if new.closed_at_cutoff is distinct from old.closed_at_cutoff then raise exception 'cutoff is immutable'; end if;
  if new.source_fingerprint is distinct from old.source_fingerprint then raise exception 'fingerprint is immutable'; end if;
  if new.built_by is distinct from old.built_by then raise exception 'built_by is immutable'; end if;
  if new.built_at is distinct from old.built_at then raise exception 'built_at is immutable'; end if;
  if new.reason is distinct from old.reason then raise exception 'reason is immutable'; end if;

  if old.is_complete then
    if new.is_complete is not true then raise exception 'completed revision cannot be reopened'; end if;
    if new.completed_at is distinct from old.completed_at then raise exception 'completed_at is frozen'; end if;
    if new.participant_count is distinct from old.participant_count
       or new.winner_count_actual is distinct from old.winner_count_actual then
      raise exception 'completed revision counts are frozen';
    end if;
  else
    if new.is_complete then
      if new.completed_at is null then raise exception 'completed_at required at completion'; end if;
    else
      if new.completed_at is not null then raise exception 'completed_at only at completion'; end if;
    end if;
  end if;

  if new.superseded_by_revision is distinct from old.superseded_by_revision then
    if not old.is_complete then raise exception 'only a completed revision can be superseded'; end if;
    if old.superseded_by_revision is not null then raise exception 'already superseded'; end if;
    if new.superseded_by_revision is null then raise exception 'cannot clear superseded_by_revision'; end if;
    if new.superseded_by_revision <= old.revision then raise exception 'target must be greater'; end if;
    select r.is_complete into v_target_complete
      from public.competition_result_revisions r
     where r.competition_id = old.competition_id
       and r.revision = new.superseded_by_revision;
    if v_target_complete is null then raise exception 'target revision missing in this competition'; end if;
    if not v_target_complete then raise exception 'target revision is not complete'; end if;
  end if;

  return new;
end $$;

create or replace function public.competition_result_revisions_no_delete()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin raise exception 'revision records cannot be deleted'; end $$;

create or replace function public.competition_results_immutable()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin raise exception 'result snapshots are immutable'; end $$;

create or replace function public.competition_results_insert_guard()
returns trigger language plpgsql set search_path = public, pg_temp as $$
declare v_complete boolean;
begin
  select r.is_complete into v_complete
    from public.competition_result_revisions r
   where r.competition_id = new.competition_id and r.revision = new.revision;
  if v_complete is null then raise exception 'revision record missing'; end if;
  if v_complete then raise exception 'cannot add rows to a completed revision'; end if;
  if new.best_score > new.best_total then raise exception 'score exceeds total'; end if;
  return new;
end $$;

create or replace function public.competition_results_history_immutable()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin raise exception 'result history is append-only'; end $$;

create or replace function public.competition_awards_insert_guard()
returns trigger language plpgsql set search_path = public, pg_temp as $$
declare v_complete boolean; v_snap_winner boolean; v_c public.competitions;
begin
  select r.is_complete into v_complete
    from public.competition_result_revisions r
   where r.competition_id = new.competition_id and r.revision = new.results_revision;
  if v_complete is null then raise exception 'revision does not exist'; end if;
  if v_complete is not true then raise exception 'revision is not complete'; end if;

  select c.* into v_c from public.competitions c where c.id = new.competition_id;
  if v_c.status <> 'closed' then raise exception 'competition is not closed'; end if;
  if new.results_revision <> v_c.active_revision then
    raise exception 'awards must target the active revision';
  end if;

  select r.is_winner into v_snap_winner
    from public.competition_results r
   where r.competition_id = new.competition_id
     and r.revision = new.results_revision
     and r.student_id = new.student_id;
  if v_snap_winner is null then raise exception 'student is not in that revision snapshot'; end if;
  if new.is_winner is distinct from v_snap_winner then
    raise exception 'is_winner must match the snapshot';
  end if;

  if new.kind = 'xp_winner' then
    if v_snap_winner is not true then raise exception 'xp_winner requires a winner'; end if;
    if v_c.xp_reward <= 0 or new.amount <> v_c.xp_reward then
      raise exception 'winner XP amount mismatch';
    end if;
  elsif new.kind = 'xp_participation' then
    if v_c.participation_xp <= 0 or new.amount <> v_c.participation_xp then
      raise exception 'participation XP amount mismatch';
    end if;
  elsif new.kind = 'marks' then
    if new.amount > v_c.marks_reward then raise exception 'marks exceed marks_reward'; end if;
  else
    raise exception 'unknown award kind';
  end if;

  return new;
end $$;

create or replace function public.competition_awards_guard()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if tg_op = 'DELETE' then raise exception 'awards cannot be deleted; void them'; end if;

  if new.competition_id is distinct from old.competition_id
     or new.results_revision is distinct from old.results_revision
     or new.student_id is distinct from old.student_id
     or new.kind is distinct from old.kind
     or new.amount is distinct from old.amount
     or new.is_winner is distinct from old.is_winner
     or new.awarded_by is distinct from old.awarded_by
     or new.awarded_at is distinct from old.awarded_at then
    raise exception 'award fields are immutable';
  end if;

  if new.marks_approved_by is distinct from old.marks_approved_by
     or new.marks_approved_at is distinct from old.marks_approved_at then
    raise exception 'marks approval metadata is immutable';
  end if;

  if old.voided_at is not null then raise exception 'already voided'; end if;
  if new.voided_at is null then raise exception 'only voiding is permitted'; end if;
  if new.voided_by is null then raise exception 'voided_by required'; end if;
  if new.void_reason is null or char_length(trim(new.void_reason)) < 5 then
    raise exception 'voiding requires a meaningful reason';
  end if;

  return new;
end $$;

-- ---------------------------------------------------------------------------
-- 6. Triggers
-- ---------------------------------------------------------------------------

create trigger competitions_guard_trg
  before insert or update on public.competitions
  for each row execute function public.competitions_guard();

create constraint trigger competitions_closure_deferred_trg
  after insert or update on public.competitions
  deferrable initially deferred
  for each row execute function public.competitions_closure_deferred_check();

create trigger competition_result_revisions_cutoff_guard_trg
  before insert on public.competition_result_revisions
  for each row execute function public.competition_result_revisions_cutoff_guard();

create trigger competition_result_revisions_guard_trg
  before update on public.competition_result_revisions
  for each row execute function public.competition_result_revisions_guard();

create trigger competition_result_revisions_no_delete_trg
  before delete on public.competition_result_revisions
  for each row execute function public.competition_result_revisions_no_delete();

create trigger competition_results_immutable_trg
  before update or delete on public.competition_results
  for each row execute function public.competition_results_immutable();

create trigger competition_results_insert_guard_trg
  before insert on public.competition_results
  for each row execute function public.competition_results_insert_guard();

create trigger competition_results_history_immutable_trg
  before update or delete on public.competition_results_history
  for each row execute function public.competition_results_history_immutable();

create trigger competition_awards_insert_guard_trg
  before insert on public.competition_awards
  for each row execute function public.competition_awards_insert_guard();

create trigger competition_awards_guard_trg
  before update or delete on public.competition_awards
  for each row execute function public.competition_awards_guard();

-- ---------------------------------------------------------------------------
-- 7. Callable functions
-- ---------------------------------------------------------------------------

create or replace function public.create_competition_draft(
  p_classroom_id uuid, p_assessment_id uuid, p_title text,
  p_opens_at timestamptz, p_closes_at timestamptz,
  p_xp_reward integer default 0, p_participation_xp integer default 0,
  p_marks_reward numeric default 0, p_winner_count integer default 3
) returns uuid
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_classroom public.classrooms;
  v_a public.assessments;
  v_la public.lesson_assignments;
  v_id uuid;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;

  select r.* into v_classroom from public.classrooms r where r.id = p_classroom_id for share;
  if not found then raise exception 'classroom not found'; end if;
  if v_classroom.teacher_id <> v_uid then raise exception 'not authorized for this classroom'; end if;

  select a.* into v_a from public.assessments a where a.id = p_assessment_id for share;
  if not found then raise exception 'assessment not found'; end if;
  if v_a.status <> 'published' then raise exception 'assessment must be published'; end if;
  if v_a.kind <> 'challenge' then raise exception 'only a challenge can host a competition'; end if;
  if v_a.teacher_id <> v_classroom.teacher_id then raise exception 'assessment belongs to a different teacher'; end if;

  select l.* into v_la from public.lesson_assignments l
   where l.lesson_id = v_a.lesson_id and l.classroom_id = p_classroom_id
   for share;
  if not found then raise exception 'assessment lesson is not assigned to this classroom'; end if;

  if p_title is null or char_length(trim(p_title)) < 3 then raise exception 'title too short'; end if;
  if p_opens_at is null or p_closes_at is null then raise exception 'dates required'; end if;
  if p_closes_at <= p_opens_at then raise exception 'closes_at must follow opens_at'; end if;
  if p_closes_at <= now() then raise exception 'closes_at must be in the future'; end if;
  if p_xp_reward is null or p_xp_reward < 0 or p_xp_reward > 500 then raise exception 'xp_reward out of range'; end if;
  if p_participation_xp is null or p_participation_xp < 0 or p_participation_xp > 500 then raise exception 'participation_xp out of range'; end if;
  if p_marks_reward is null or p_marks_reward < 0 or p_marks_reward > 100 then raise exception 'marks_reward out of range'; end if;
  if p_winner_count is null or p_winner_count < 1 or p_winner_count > 50 then raise exception 'winner_count out of range'; end if;

  insert into public.competitions
    (classroom_id, assessment_id, created_by, title, opens_at, closes_at,
     xp_reward, participation_xp, marks_reward, winner_count, status)
  values (p_classroom_id, p_assessment_id, v_uid, trim(p_title), p_opens_at, p_closes_at,
          p_xp_reward, p_participation_xp, p_marks_reward, p_winner_count, 'draft')
  returning id into v_id;

  return v_id;
end $$;

create or replace function public.update_competition_draft(
  p_competition_id uuid, p_title text, p_opens_at timestamptz, p_closes_at timestamptz,
  p_xp_reward integer, p_participation_xp integer, p_marks_reward numeric, p_winner_count integer
) returns void
language plpgsql security definer set search_path = public, pg_temp
as $$
declare v_uid uuid := auth.uid(); v_c public.competitions; v_owner uuid;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;

  select cl.teacher_id into v_owner
    from public.classrooms cl
    join public.competitions c on c.classroom_id = cl.id
   where c.id = p_competition_id
   for share of cl;
  if v_owner is distinct from v_uid then raise exception 'not authorized for this classroom'; end if;

  select c.* into v_c from public.competitions c where c.id = p_competition_id for update;
  if not found then raise exception 'competition not found'; end if;
  if v_c.status <> 'draft' then raise exception 'only a draft can be edited'; end if;

  if p_title is null or char_length(trim(p_title)) < 3 then raise exception 'title too short'; end if;
  if p_opens_at is null or p_closes_at is null then raise exception 'dates required'; end if;
  if p_closes_at <= p_opens_at then raise exception 'closes_at must follow opens_at'; end if;
  if p_closes_at <= now() then raise exception 'closes_at must be in the future'; end if;
  if p_xp_reward is null or p_xp_reward < 0 or p_xp_reward > 500 then raise exception 'xp_reward out of range'; end if;
  if p_participation_xp is null or p_participation_xp < 0 or p_participation_xp > 500 then raise exception 'participation_xp out of range'; end if;
  if p_marks_reward is null or p_marks_reward < 0 or p_marks_reward > 100 then raise exception 'marks_reward out of range'; end if;
  if p_winner_count is null or p_winner_count < 1 or p_winner_count > 50 then raise exception 'winner_count out of range'; end if;

  update public.competitions
     set title = trim(p_title), opens_at = p_opens_at, closes_at = p_closes_at,
         xp_reward = p_xp_reward, participation_xp = p_participation_xp,
         marks_reward = p_marks_reward, winner_count = p_winner_count
   where id = p_competition_id;
end $$;

create or replace function public.publish_competition(p_competition_id uuid)
returns void
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_c public.competitions;
  v_classroom public.classrooms;
  v_a public.assessments;
  v_la public.lesson_assignments;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;

  select c.* into v_c from public.competitions c where c.id = p_competition_id for update;
  if not found then raise exception 'competition not found'; end if;
  if v_c.status <> 'draft' then raise exception 'only a draft can be published'; end if;

  select r.* into v_classroom from public.classrooms r where r.id = v_c.classroom_id for share;
  if not found then raise exception 'classroom not found'; end if;
  if v_classroom.teacher_id <> v_uid then raise exception 'not authorized for this classroom'; end if;

  select a.* into v_a from public.assessments a where a.id = v_c.assessment_id for share;
  if not found then raise exception 'assessment not found'; end if;
  if v_a.status <> 'published' then raise exception 'assessment must be published'; end if;
  if v_a.kind <> 'challenge' then raise exception 'assessment must be a challenge'; end if;
  if v_a.teacher_id <> v_classroom.teacher_id then raise exception 'assessment belongs to a different teacher'; end if;

  select l.* into v_la from public.lesson_assignments l
   where l.lesson_id = v_a.lesson_id and l.classroom_id = v_c.classroom_id
   for share;
  if not found then raise exception 'assessment lesson is not assigned to this classroom'; end if;

  if v_c.closes_at <= now() then raise exception 'closes_at must be in the future at publication'; end if;
  if v_c.opens_at >= v_c.closes_at then raise exception 'opens_at must precede closes_at'; end if;
  if v_c.closed_at is not null or v_c.early_closed_at is not null then
    raise exception 'closure fields must be empty before publication';
  end if;
  if v_c.active_revision <> 0 then raise exception 'active_revision must be 0 in a draft'; end if;

  update public.competitions set status = 'published' where id = p_competition_id;
end $$;

create or replace function public.close_competition(
  p_competition_id uuid, p_reason text default null
) returns void
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_c public.competitions;
  v_owner uuid;
  v_early boolean;
  v_closed timestamptz;
  v_cutoff timestamptz;
  v_fp text;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;

  select cl.teacher_id into v_owner
    from public.classrooms cl
    join public.competitions c on c.classroom_id = cl.id
   where c.id = p_competition_id
   for share of cl;
  if v_owner is distinct from v_uid then raise exception 'not authorized for this classroom'; end if;

  select c.* into v_c from public.competitions c where c.id = p_competition_id for update;
  if not found then raise exception 'competition not found'; end if;
  if v_c.status <> 'published' then raise exception 'only a published competition can be closed'; end if;
  if v_c.active_revision > 0 then raise exception 'competition already closed'; end if;

  v_closed := clock_timestamp();
  v_early  := v_closed < v_c.closes_at;

  if v_early then
    if p_reason is null or char_length(trim(p_reason)) < 10 then
      raise exception 'early closure requires an audit reason of at least 10 characters';
    end if;
    v_cutoff := v_closed;
  else
    v_cutoff := v_c.closes_at;
  end if;

  update public.competitions
     set status = 'closed',
         closed_at = v_closed,
         early_closed_at = case when v_early then v_closed else null end,
         early_close_reason = case when v_early then trim(p_reason) else null end
   where id = p_competition_id;

  v_fp := public.materialize_competition_source(p_competition_id, v_cutoff);

  insert into public.competition_result_revisions
    (competition_id, revision, closed_at_cutoff, source_fingerprint, built_by, built_at, is_complete)
  values (p_competition_id, 1, v_cutoff, v_fp, v_uid, now(), false);

  perform public.build_from_materialized(p_competition_id, 1, v_uid);

  update public.competition_result_revisions
     set is_complete = true, completed_at = now()
   where competition_id = p_competition_id and revision = 1;

  update public.competitions set active_revision = 1 where id = p_competition_id;
end $$;

create or replace function public.rebuild_competition_results(
  p_competition_id uuid, p_reason text
) returns text
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_c public.competitions;
  v_owner uuid;
  v_prev integer; v_new integer;
  v_cutoff timestamptz; v_active_fp text; v_new_fp text;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;

  select cl.teacher_id into v_owner
    from public.classrooms cl
    join public.competitions c on c.classroom_id = cl.id
   where c.id = p_competition_id
   for share of cl;
  if v_owner is distinct from v_uid then raise exception 'not authorized for this classroom'; end if;

  select c.* into v_c from public.competitions c where c.id = p_competition_id for update;
  if not found then raise exception 'competition not found'; end if;
  if v_c.status <> 'closed' then raise exception 'only a closed competition can be rebuilt'; end if;
  if v_c.active_revision < 1 then raise exception 'no completed revision exists'; end if;
  if p_reason is null or char_length(trim(p_reason)) < 5 then
    raise exception 'an audit reason of at least 5 characters is required';
  end if;

  select r.closed_at_cutoff, r.source_fingerprint into v_cutoff, v_active_fp
    from public.competition_result_revisions r
   where r.competition_id = p_competition_id and r.revision = v_c.active_revision
     and r.is_complete
   for update;
  if v_cutoff is null then raise exception 'active revision is not complete'; end if;

  -- V10: active awards must be voided before any rebuild attempt
  if exists (select 1 from public.competition_awards
              where competition_id = p_competition_id and voided_at is null) then
    raise exception 'void all active awards before rebuilding results';
  end if;

  v_new_fp := public.materialize_competition_source(p_competition_id, v_cutoff);
  if v_new_fp = v_active_fp then
    return 'unchanged';
  end if;

  v_prev := v_c.active_revision;
  v_new  := v_prev + 1;

  insert into public.competition_results_history
    (competition_id, revision, student_id, best_score, best_total, best_at, ord,
     is_winner, archived_by, reason)
  select competition_id, revision, student_id, best_score, best_total, best_at, ord,
         is_winner, v_uid, p_reason
    from public.competition_results
   where competition_id = p_competition_id and revision = v_prev;

  insert into public.competition_result_revisions
    (competition_id, revision, closed_at_cutoff, source_fingerprint, built_by, built_at,
     is_complete, reason)
  values (p_competition_id, v_new, v_cutoff, v_new_fp, v_uid, now(), false, p_reason);

  perform public.build_from_materialized(p_competition_id, v_new, v_uid);

  update public.competition_result_revisions
     set is_complete = true, completed_at = now()
   where competition_id = p_competition_id and revision = v_new;

  update public.competition_result_revisions
     set superseded_by_revision = v_new
   where competition_id = p_competition_id and revision = v_prev;

  update public.competitions set active_revision = v_new where id = p_competition_id;

  return 'rebuilt';
end $$;

create or replace function public.award_competition_xp(
  p_competition_id uuid
) returns table (awarded_student_id uuid, award_kind text, inserted boolean)
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_c public.competitions;
  v_owner uuid;
  r record;
  v_ins boolean;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;

  select cl.teacher_id into v_owner
    from public.classrooms cl
    join public.competitions c on c.classroom_id = cl.id
   where c.id = p_competition_id
   for share of cl;
  if v_owner is distinct from v_uid then raise exception 'not authorized for this classroom'; end if;

  select c.* into v_c from public.competitions c where c.id = p_competition_id for update;
  if not found then raise exception 'competition not found'; end if;

  if v_c.status <> 'closed' or v_c.active_revision < 1 then
    raise exception 'competition must be closed with a completed revision';
  end if;
  if clock_timestamp() < v_c.closes_at then
    raise exception 'rewards unlock at the scheduled closing time (%)', v_c.closes_at;
  end if;
  if v_c.xp_reward <= 0 and v_c.participation_xp <= 0 then
    raise exception 'no XP reward configured';
  end if;

  for r in select * from public.competition_results
            where competition_id = p_competition_id and revision = v_c.active_revision
            order by ord
  loop
    if v_c.participation_xp > 0 then
      insert into public.competition_awards
        (competition_id, results_revision, student_id, kind, amount, is_winner, awarded_by)
      values (p_competition_id, v_c.active_revision, r.student_id, 'xp_participation',
              v_c.participation_xp, r.is_winner, v_uid)
      on conflict (competition_id, student_id, kind) where voided_at is null do nothing;
      v_ins := found;
      awarded_student_id := r.student_id; award_kind := 'xp_participation'; inserted := v_ins;
      return next;
    end if;

    if r.is_winner and v_c.xp_reward > 0 then
      insert into public.competition_awards
        (competition_id, results_revision, student_id, kind, amount, is_winner, awarded_by)
      values (p_competition_id, v_c.active_revision, r.student_id, 'xp_winner',
              v_c.xp_reward, true, v_uid)
      on conflict (competition_id, student_id, kind) where voided_at is null do nothing;
      v_ins := found;
      awarded_student_id := r.student_id; award_kind := 'xp_winner'; inserted := v_ins;
      return next;
    end if;
  end loop;
end $$;

create or replace function public.approve_competition_marks(
  p_competition_id uuid, p_student_id uuid, p_amount numeric
) returns void
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_c public.competitions;
  v_owner uuid;
  v_winner boolean;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;

  select cl.teacher_id into v_owner
    from public.classrooms cl
    join public.competitions c on c.classroom_id = cl.id
   where c.id = p_competition_id
   for share of cl;
  if v_owner is distinct from v_uid then raise exception 'not authorized for this classroom'; end if;

  select c.* into v_c from public.competitions c where c.id = p_competition_id for update;
  if not found then raise exception 'competition not found'; end if;

  if v_c.status <> 'closed' or v_c.active_revision < 1 then
    raise exception 'competition must be closed with a completed revision';
  end if;
  if clock_timestamp() < v_c.closes_at then raise exception 'marks unlock at the scheduled closing time'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'marks must be greater than zero'; end if;
  if p_amount > v_c.marks_reward then raise exception 'marks exceed the configured maximum'; end if;

  select r.is_winner into v_winner
    from public.competition_results r
   where r.competition_id = p_competition_id
     and r.revision = v_c.active_revision
     and r.student_id = p_student_id;
  if v_winner is null then raise exception 'student is not in the active result snapshot'; end if;

  insert into public.competition_awards
    (competition_id, results_revision, student_id, kind, amount, is_winner,
     awarded_by, marks_approved_by, marks_approved_at)
  values (p_competition_id, v_c.active_revision, p_student_id, 'marks', p_amount, v_winner,
          v_uid, v_uid, now())
  on conflict (competition_id, student_id, kind) where voided_at is null do nothing;
  if not found then raise exception 'marks already approved; void the award first'; end if;
end $$;

create or replace function public.void_competition_award(
  p_award_id uuid, p_reason text
) returns void
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_a public.competition_awards;
  v_c public.competitions;
  v_owner uuid;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;

  select c.* into v_c
    from public.competitions c
    join public.competition_awards a on a.competition_id = c.id
   where a.id = p_award_id
   for update of c;
  if not found then raise exception 'award not found'; end if;

  select a.* into v_a from public.competition_awards a where a.id = p_award_id for update;
  if v_a.voided_at is not null then raise exception 'award is already voided'; end if;

  select rr.teacher_id into v_owner from public.classrooms rr where rr.id = v_c.classroom_id;
  if v_owner is distinct from v_uid then raise exception 'not authorized for this classroom'; end if;
  if p_reason is null or char_length(trim(p_reason)) < 5 then
    raise exception 'a reason is required to void an award';
  end if;

  update public.competition_awards
     set voided_at = now(), voided_by = v_uid, void_reason = trim(p_reason)
   where id = p_award_id;
end $$;

create or replace function public.class_top10(p_classroom_id uuid)
returns table (rank bigint, display_name text, class_xp bigint)
language sql stable security definer set search_path = public, pg_temp
as $$
  with me as (select auth.uid() as uid),
  allowed as (
    select 1 from public.classroom_memberships m, me
     where m.classroom_id = p_classroom_id and m.student_id = me.uid
    union all
    select 1 from public.classrooms c, me
     where c.id = p_classroom_id and c.teacher_id = me.uid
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

-- ---------------------------------------------------------------------------
-- 8. RLS
-- ---------------------------------------------------------------------------

alter table public.competitions                  enable row level security;
alter table public.competition_result_revisions  enable row level security;
alter table public.competition_results           enable row level security;
alter table public.competition_results_history   enable row level security;
alter table public.competition_awards            enable row level security;

-- ---------------------------------------------------------------------------
-- 9. Policies
-- ---------------------------------------------------------------------------

create policy "students read live competitions in own classes" on public.competitions
for select to authenticated using (
  status in ('published','closed') and exists (
    select 1 from public.classroom_memberships m
     where m.classroom_id = competitions.classroom_id and m.student_id = auth.uid()));

create policy "teachers read own class competitions" on public.competitions
for select to authenticated using (
  exists (select 1 from public.classrooms c
           where c.id = competitions.classroom_id and c.teacher_id = auth.uid()));

create policy "teachers read own revision records" on public.competition_result_revisions
for select to authenticated using (
  exists (select 1 from public.competitions c
          join public.classrooms r on r.id = c.classroom_id
          where c.id = competition_result_revisions.competition_id and r.teacher_id = auth.uid()));

create policy "students read own active result row" on public.competition_results
for select to authenticated using (
  student_id = auth.uid() and exists (
    select 1 from public.competitions c
    join public.classroom_memberships m on m.classroom_id = c.classroom_id and m.student_id = auth.uid()
    where c.id = competition_results.competition_id
      and competition_results.revision = c.active_revision));

create policy "teachers read class result snapshot" on public.competition_results
for select to authenticated using (
  exists (select 1 from public.competitions c
          join public.classrooms r on r.id = c.classroom_id
          where c.id = competition_results.competition_id and r.teacher_id = auth.uid()));

create policy "teachers read result history of own class" on public.competition_results_history
for select to authenticated using (
  exists (select 1 from public.competitions c
          join public.classrooms r on r.id = c.classroom_id
          where c.id = competition_results_history.competition_id and r.teacher_id = auth.uid()));

create policy "students read own awards" on public.competition_awards
for select to authenticated using (student_id = auth.uid());

create policy "teachers read awards of own competitions" on public.competition_awards
for select to authenticated using (
  exists (select 1 from public.competitions c
          join public.classrooms r on r.id = c.classroom_id
          where c.id = competition_awards.competition_id and r.teacher_id = auth.uid()));

-- ---------------------------------------------------------------------------
-- 10. Grants / revokes
-- ---------------------------------------------------------------------------

revoke all on table public.competitions                 from public, anon, authenticated;
revoke all on table public.competition_result_revisions from public, anon, authenticated;
revoke all on table public.competition_results          from public, anon, authenticated;
revoke all on table public.competition_results_history  from public, anon, authenticated;
revoke all on table public.competition_awards           from public, anon, authenticated;

grant select on table public.competitions                 to authenticated;
grant select on table public.competition_result_revisions to authenticated;
grant select on table public.competition_results          to authenticated;
grant select on table public.competition_results_history  to authenticated;
grant select on table public.competition_awards           to authenticated;

-- internal functions: no grants
revoke all on function public.materialize_competition_source(uuid, timestamptz) from public, anon, authenticated;
revoke all on function public.build_from_materialized(uuid, integer, uuid)      from public, anon, authenticated;
revoke all on function public.ratio_gt(integer, integer, integer, integer)     from public, anon, authenticated;
revoke all on function public.ratio_eq(integer, integer, integer, integer)     from public, anon, authenticated;

-- trigger functions: no grants
revoke all on function public.competitions_guard()                        from public, anon, authenticated;
revoke all on function public.competitions_closure_deferred_check()       from public, anon, authenticated;
revoke all on function public.competition_result_revisions_cutoff_guard() from public, anon, authenticated;
revoke all on function public.competition_result_revisions_guard()        from public, anon, authenticated;
revoke all on function public.competition_result_revisions_no_delete()    from public, anon, authenticated;
revoke all on function public.competition_results_immutable()             from public, anon, authenticated;
revoke all on function public.competition_results_insert_guard()          from public, anon, authenticated;
revoke all on function public.competition_results_history_immutable()     from public, anon, authenticated;
revoke all on function public.competition_awards_insert_guard()           from public, anon, authenticated;
revoke all on function public.competition_awards_guard()                  from public, anon, authenticated;

-- callable functions
revoke all on function public.create_competition_draft(uuid, uuid, text, timestamptz, timestamptz, integer, integer, numeric, integer) from public, anon;
revoke all on function public.update_competition_draft(uuid, text, timestamptz, timestamptz, integer, integer, numeric, integer) from public, anon;
revoke all on function public.publish_competition(uuid)              from public, anon;
revoke all on function public.close_competition(uuid, text)          from public, anon;
revoke all on function public.rebuild_competition_results(uuid, text) from public, anon;
revoke all on function public.award_competition_xp(uuid)             from public, anon;
revoke all on function public.approve_competition_marks(uuid, uuid, numeric) from public, anon;
revoke all on function public.void_competition_award(uuid, text)     from public, anon;
revoke all on function public.class_top10(uuid)                      from public, anon;

grant execute on function public.create_competition_draft(uuid, uuid, text, timestamptz, timestamptz, integer, integer, numeric, integer) to authenticated;
grant execute on function public.update_competition_draft(uuid, text, timestamptz, timestamptz, integer, integer, numeric, integer) to authenticated;
grant execute on function public.publish_competition(uuid)               to authenticated;
grant execute on function public.close_competition(uuid, text)           to authenticated;
grant execute on function public.rebuild_competition_results(uuid, text) to authenticated;
grant execute on function public.award_competition_xp(uuid)              to authenticated;
grant execute on function public.approve_competition_marks(uuid, uuid, numeric) to authenticated;
grant execute on function public.void_competition_award(uuid, text)      to authenticated;
grant execute on function public.class_top10(uuid)                       to authenticated;
