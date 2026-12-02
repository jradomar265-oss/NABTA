-- =============================================================================
-- NABTA Phase 5 — Intervention Intelligence (Design A)
--
-- One intervention owns its own practice and follow-up assessments. The lesson
-- challenge remains lesson-owned. This migration adds ownership, review/plan
-- fields, access helpers, ordering enforcement, and persisted evaluation.
--
-- Additive with respect to existing challenge/grading/XP behavior. It does not
-- delete or rewrite lesson contexts, submissions, or unrelated records.
-- =============================================================================

-- 1. Assessment ownership + intervention review/plan state -------------------
alter table public.assessments
  add column if not exists intervention_id uuid
  references public.interventions (id) on delete restrict;

-- Existing practice/follow-up rows must be uniquely attributable. The local
-- target has none, but fail closed for any environment with ambiguous data.
do $$
begin
  if exists (
    select 1
    from public.assessments a
    where a.kind in ('practice', 'follow_up')
      and (
        select count(distinct i.id)
        from public.interventions i
        where i.practice_assessment_id = a.id or i.follow_up_assessment_id = a.id
      ) <> 1
  ) then
    raise exception 'Cannot migrate: practice/follow-up assessment is orphaned or multiply owned';
  end if;
end $$;

update public.assessments a
set intervention_id = i.id
from public.interventions i
where a.kind in ('practice', 'follow_up')
  and a.intervention_id is null
  and (i.practice_assessment_id = a.id or i.follow_up_assessment_id = a.id);

do $$
begin
  if exists (
    select 1 from public.assessments
    where kind in ('practice', 'follow_up') and intervention_id is null
  ) then
    raise exception 'Cannot migrate: practice/follow-up assessment lacks an intervention owner';
  end if;
end $$;

alter table public.interventions
  add column if not exists plan jsonb not null default '{}'::jsonb,
  add column if not exists reviewed_at timestamptz,
  add column if not exists reviewed_by uuid references public.profiles (id) on delete set null,
  add column if not exists reviewed_revision text,
  add column if not exists completed_at timestamptz,
  add column if not exists evaluated_at timestamptz;

alter table public.interventions
  drop constraint if exists interventions_status_check;
alter table public.interventions
  add constraint interventions_status_check
  check (status in ('draft', 'approved', 'assigned', 'completed', 'evaluated'));

-- Replace lesson/kind uniqueness with intervention-owned variants.
alter table public.assessments
  drop constraint if exists assessments_lesson_kind_key;

create unique index if not exists assessments_one_challenge_per_lesson
  on public.assessments (lesson_id)
  where kind = 'challenge';

create unique index if not exists assessments_one_kind_per_intervention
  on public.assessments (intervention_id, kind)
  where kind in ('practice', 'follow_up') and intervention_id is not null;

alter table public.assessments
  add constraint assessments_challenge_owner_check
  check (kind <> 'challenge' or intervention_id is null) not valid;
alter table public.assessments
  add constraint assessments_intervention_owner_check
  check (kind = 'challenge' or intervention_id is not null) not valid;
alter table public.assessments validate constraint assessments_challenge_owner_check;
alter table public.assessments validate constraint assessments_intervention_owner_check;

create index if not exists assessments_intervention_idx
  on public.assessments (intervention_id, kind);

-- 2. Access helpers -----------------------------------------------------------
create or replace function public.student_can_access_activity(p_assessment uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_student uuid := auth.uid();
  v_lesson uuid;
  v_kind text;
  v_a_status text;
  v_i_id uuid;
  v_i_status text;
  v_scope text;
  v_target uuid;
  v_classroom uuid;
  v_practice uuid;
  v_follow_up uuid;
begin
  if v_student is null then return false; end if;

  select a.lesson_id, a.kind, a.status, i.id, i.status, i.scope, i.student_id,
         i.classroom_id, i.practice_assessment_id, i.follow_up_assessment_id
    into v_lesson, v_kind, v_a_status, v_i_id, v_i_status, v_scope, v_target,
         v_classroom, v_practice, v_follow_up
    from public.assessments a
    join public.interventions i on i.id = a.intervention_id
   where a.id = p_assessment;

  if v_i_id is null or v_a_status <> 'published' or v_i_status <> 'assigned' then
    return false;
  end if;
  if v_kind not in ('practice', 'follow_up') then return false; end if;
  if v_scope = 'student' and v_target is distinct from v_student then return false; end if;

  if not exists (
    select 1
      from public.lesson_assignments la
      join public.classroom_memberships m on m.classroom_id = la.classroom_id
     where la.lesson_id = v_lesson
       and la.classroom_id = v_classroom
       and m.student_id = v_student
  ) then
    return false;
  end if;

  if v_kind = 'practice' then
    return v_practice = p_assessment;
  end if;
  if v_kind = 'follow_up' then
    return v_follow_up = p_assessment and public.practice_completed(v_i_id);
  end if;
  return false;
end $$;

create or replace function public.practice_completed(p_intervention uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_student uuid := auth.uid();
  v_practice uuid;
  v_question_count integer;
begin
  if v_student is null then return false; end if;
  select i.practice_assessment_id into v_practice
    from public.interventions i
   where i.id = p_intervention and i.status = 'assigned';
  if v_practice is null then return false; end if;
  select count(*) into v_question_count
    from public.questions q where q.assessment_id = v_practice;
  if v_question_count = 0 then return false; end if;

  return exists (
    select 1
      from public.submissions s
     where s.assessment_id = v_practice
       and s.student_id = v_student
       and s.total = v_question_count
       and s.total > 0
       and not exists (
         select 1
           from public.questions q
          where q.assessment_id = v_practice
            and not exists (
              select 1 from public.student_answers sa
               where sa.submission_id = s.id and sa.question_id = q.id
            )
       )
  );
end $$;

revoke all on function public.student_can_access_activity(uuid) from public, anon;
revoke all on function public.practice_completed(uuid) from public, anon;
grant execute on function public.student_can_access_activity(uuid) to authenticated;
grant execute on function public.practice_completed(uuid) to authenticated;

-- 3. RLS: challenge stays lesson-wide; intervention activities are scoped. ----
drop policy if exists "Students read published assessments for assigned lessons" on public.assessments;
create policy "Students read published challenge assessments for assigned lessons"
  on public.assessments for select to authenticated
  using (
    kind = 'challenge'
    and status = 'published'
    and exists (
      select 1 from public.lesson_assignments la
       where la.lesson_id = lesson_id and public.is_classroom_member(la.classroom_id)
    )
  );
create policy "Students read assigned intervention assessments"
  on public.assessments for select to authenticated
  using (
    kind in ('practice', 'follow_up')
    and public.student_can_access_activity(id)
  );

drop policy if exists "Students read questions of published assessments" on public.questions;
create policy "Students read questions of published challenges"
  on public.questions for select to authenticated
  using (exists (
    select 1 from public.assessments a
     where a.id = assessment_id and a.kind = 'challenge' and a.status = 'published'
       and exists (
         select 1 from public.lesson_assignments la
          where la.lesson_id = a.lesson_id and public.is_classroom_member(la.classroom_id)
       )
  ));
create policy "Students read questions of assigned intervention activities"
  on public.questions for select to authenticated
  using (public.student_can_access_activity(assessment_id));

-- 4. Server-side ordering gate on submissions (submit_challenge path) ---------
create or replace function public.intervention_submission_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_kind text;
begin
  select a.kind into v_kind from public.assessments a where a.id = new.assessment_id;
  if v_kind in ('practice', 'follow_up') then
    if new.student_id is distinct from auth.uid() then
      raise exception 'That activity is not available';
    end if;
    if not public.student_can_access_activity(new.assessment_id) then
      raise exception 'That activity is not available';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists intervention_submission_guard_trg on public.submissions;
create trigger intervention_submission_guard_trg
  before insert on public.submissions
  for each row execute function public.intervention_submission_guard();

-- 5. Review/approval/publish/assignment transition guards ---------------------
create or replace function public.intervention_review_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status in ('approved', 'assigned') then
    if new.reviewed_at is null
       or new.reviewed_by is null
       or new.reviewed_by is distinct from auth.uid()
       or new.reviewed_revision is null
       or length(trim(new.reviewed_revision)) = 0 then
      raise exception 'Intervention must be reviewed by the owning teacher before approval';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists intervention_review_guard_trg on public.interventions;
create trigger intervention_review_guard_trg
  before update on public.interventions
  for each row execute function public.intervention_review_guard();

create or replace function public.intervention_assessment_publish_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
  v_reviewed timestamptz;
begin
  if new.kind in ('practice', 'follow_up') and new.status = 'published' then
    select i.status, i.reviewed_at into v_status, v_reviewed
      from public.interventions i
     where i.id = new.intervention_id;
    if v_status is distinct from 'assigned' or v_reviewed is null then
      raise exception 'Intervention must be reviewed and assigned before publishing activities';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists intervention_assessment_publish_guard_trg on public.assessments;
create trigger intervention_assessment_publish_guard_trg
  before update of status on public.assessments
  for each row execute function public.intervention_assessment_publish_guard();

create or replace function public.assign_intervention(p_intervention uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_i record;
  v_practice uuid;
  v_follow_up uuid;
begin
  select i.id, i.teacher_id, i.classroom_id, i.status, i.reviewed_at, i.reviewed_by,
         i.reviewed_revision, i.practice_assessment_id, i.follow_up_assessment_id,
         a.intervention_id as practice_owner, f.intervention_id as followup_owner
    into v_i
    from public.interventions i
    left join public.assessments a on a.id = i.practice_assessment_id
    left join public.assessments f on f.id = i.follow_up_assessment_id
   where i.id = p_intervention and i.teacher_id = auth.uid();
  if v_i.id is null then raise exception 'intervention not found'; end if;
  if v_i.status <> 'approved' then raise exception 'intervention is not approved'; end if;
  if v_i.reviewed_at is null or v_i.reviewed_by is distinct from auth.uid() or v_i.reviewed_revision is null then
    raise exception 'intervention is not reviewed';
  end if;
  if v_i.practice_assessment_id is null or v_i.follow_up_assessment_id is null
     or v_i.practice_owner is distinct from v_i.id or v_i.followup_owner is distinct from v_i.id then
    raise exception 'intervention assessment ownership is inconsistent';
  end if;

  update public.interventions
     set status = 'assigned', assigned_at = now()
   where id = v_i.id;
  update public.assessments
     set status = 'published', published_at = now(), updated_at = now()
   where id in (v_i.practice_assessment_id, v_i.follow_up_assessment_id);
end $$;

revoke all on function public.assign_intervention(uuid) from public, anon;
grant execute on function public.assign_intervention(uuid) to authenticated;

-- 6. Persisted evaluation -----------------------------------------------------
create table if not exists public.intervention_evaluations (
  id uuid primary key default gen_random_uuid(),
  intervention_id uuid not null references public.interventions (id) on delete cascade,
  teacher_id uuid not null references public.profiles (id) on delete cascade,
  classroom_id uuid not null references public.classrooms (id) on delete cascade,
  scope text not null check (scope in ('class', 'student')),
  student_id uuid references public.profiles (id) on delete cascade,
  baseline_assessment_id uuid references public.assessments (id) on delete set null,
  followup_assessment_id uuid references public.assessments (id) on delete set null,
  baseline_attempts integer not null default 0,
  followup_attempts integer not null default 0,
  baseline_average numeric,
  followup_average numeric,
  delta numeric,
  comparable boolean not null default false,
  limitations text[] not null default '{}',
  evidence jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((scope = 'class' and student_id is null) or (scope = 'student' and student_id is not null))
);
create index if not exists intervention_evaluations_intervention_idx
  on public.intervention_evaluations (intervention_id, created_at desc);
create unique index if not exists intervention_evaluations_class_key
  on public.intervention_evaluations (intervention_id)
  where student_id is null;
create unique index if not exists intervention_evaluations_student_key
  on public.intervention_evaluations (intervention_id, student_id)
  where student_id is not null;

alter table public.intervention_evaluations enable row level security;
revoke all on table public.intervention_evaluations from anon, authenticated;
grant select, insert, update on table public.intervention_evaluations to authenticated;
create policy "Teachers manage evaluations for their own interventions"
  on public.intervention_evaluations for all to authenticated
  using (teacher_id = auth.uid())
  with check (teacher_id = auth.uid());

create or replace function public.evaluate_intervention(p_intervention uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_i record;
  v_student uuid;
  v_scope text;
  v_before_count integer := 0;
  v_after_count integer := 0;
  v_before_avg numeric;
  v_after_avg numeric;
  v_eval_id uuid;
  v_comparable boolean := false;
  v_limitations text[] := '{}';
begin
  select i.*, a.id as challenge_id
    into v_i
    from public.interventions i
    left join public.assessments a on a.lesson_id = i.lesson_id and a.kind = 'challenge'
   where i.id = p_intervention and i.teacher_id = auth.uid();
  if v_i.id is null then raise exception 'intervention not found'; end if;
  if v_i.status not in ('assigned', 'completed', 'evaluated') then raise exception 'intervention is not assigned'; end if;
  if v_i.follow_up_assessment_id is null then raise exception 'follow-up assessment missing'; end if;

  v_scope := v_i.scope;
  v_student := case when v_i.scope = 'student' then v_i.student_id else null end;

  select count(*), avg(s.score::numeric / nullif(s.total,0) * 100)
    into v_before_count, v_before_avg
    from (
      select distinct on (s.student_id) s.student_id, s.score, s.total
        from public.submissions s
       where s.assessment_id = v_i.challenge_id
         and (v_student is null or s.student_id = v_student)
       order by s.student_id, s.submitted_at desc
    ) s;

  select count(*), avg(s.score::numeric / nullif(s.total,0) * 100)
    into v_after_count, v_after_avg
    from (
      select distinct on (s.student_id) s.student_id, s.score, s.total
        from public.submissions s
       where s.assessment_id = v_i.follow_up_assessment_id
         and (v_student is null or s.student_id = v_student)
       order by s.student_id, s.submitted_at desc
    ) s;

  v_comparable := v_before_count > 0 and v_after_count > 0;
  if not v_comparable then
    v_limitations := array['No comparable baseline and follow-up submissions yet'];
  else
    v_limitations := array['Before/after is descriptive, not causal; question sets and difficulty may differ'];
  end if;

  delete from public.intervention_evaluations
   where intervention_id = p_intervention
     and student_id is not distinct from v_student;

  insert into public.intervention_evaluations
    (intervention_id, teacher_id, classroom_id, scope, student_id,
     baseline_assessment_id, followup_assessment_id, baseline_attempts,
     followup_attempts, baseline_average, followup_average, delta,
     comparable, limitations, evidence)
  values
    (p_intervention, v_i.teacher_id, v_i.classroom_id, v_scope, v_student,
     v_i.challenge_id, v_i.follow_up_assessment_id, v_before_count,
     v_after_count, v_before_avg, v_after_avg, v_after_avg - v_before_avg,
     v_comparable, v_limitations,
     jsonb_build_object('baseline_assessment_id', v_i.challenge_id,
                        'followup_assessment_id', v_i.follow_up_assessment_id,
                        'baseline_attempts', v_before_count,
                        'followup_attempts', v_after_count))
  returning id into v_eval_id;

  update public.interventions
     set status = 'evaluated', evaluated_at = now()
   where id = p_intervention;

  return v_eval_id;
end $$;

revoke all on function public.evaluate_intervention(uuid) from public, anon;
grant execute on function public.evaluate_intervention(uuid) to authenticated;

-- 7. Basic comments ----------------------------------------------------------
comment on column public.assessments.intervention_id is
  'Intervention-owned practice/follow-up assessment; challenge assessments keep this null.';
comment on table public.intervention_evaluations is
  'Persisted descriptive before/after evidence for one intervention and scope.';
