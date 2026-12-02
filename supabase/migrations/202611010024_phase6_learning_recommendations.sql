-- Phase 6 Step 3 — persisted learning recommendations and lifecycle events.
-- The pure recommendation policy lives in src/lib/learning/improvement.ts;
-- this migration stores and protects its output. No Phase 5 behavior is changed.

create table public.learning_recommendations (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles (id) on delete cascade,
  classroom_id uuid not null references public.classrooms (id) on delete cascade,
  lesson_id uuid not null references public.lessons (id) on delete cascade,
  objective_id uuid not null references public.lesson_objectives (id) on delete cascade,
  assessment_id uuid references public.assessments (id) on delete set null,
  source text not null
    check (source in ('objective_gap', 'phase5_followup', 'teacher')),
  status text not null default 'active'
    check (status in ('active', 'shown', 'started', 'completed', 'dismissed', 'superseded')),
  rationale text not null
    check (char_length(btrim(rationale)) between 10 and 400),
  evidence jsonb not null default '{}'::jsonb
    check (jsonb_typeof(evidence) = 'object'),
  evidence_state text not null
    check (evidence_state in ('none', 'insufficient', 'usable')),
  comparable boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  shown_at timestamptz,
  started_at timestamptz,
  completed_at timestamptz,
  dismissed_at timestamptz
);

create index learning_recommendations_student_status_idx
  on public.learning_recommendations (student_id, status, updated_at desc);
create index learning_recommendations_classroom_idx
  on public.learning_recommendations (classroom_id, updated_at desc);
create index learning_recommendations_objective_idx
  on public.learning_recommendations (objective_id);
create unique index learning_recommendations_one_active_objective_idx
  on public.learning_recommendations (student_id, objective_id)
  where status in ('active', 'shown', 'started');

create table public.learning_recommendation_events (
  id uuid primary key default gen_random_uuid(),
  recommendation_id uuid not null
    references public.learning_recommendations (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete cascade,
  event_type text not null
    check (event_type in ('shown', 'started', 'completed', 'dismissed')),
  assessment_id uuid references public.assessments (id) on delete set null,
  submission_id uuid references public.submissions (id) on delete set null,
  metadata jsonb not null default '{}'::jsonb
    check (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz not null default now(),
  constraint learning_recommendation_events_completion_submission_check
    check (event_type <> 'completed' or submission_id is not null)
);

create index learning_recommendation_events_recommendation_idx
  on public.learning_recommendation_events (recommendation_id, created_at);
create index learning_recommendation_events_student_idx
  on public.learning_recommendation_events (student_id, created_at desc);
create unique index learning_recommendation_events_once_idx
  on public.learning_recommendation_events (recommendation_id, event_type);

create or replace function public.set_learning_recommendation_updated_at()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger learning_recommendations_set_updated_at
  before update on public.learning_recommendations
  for each row execute procedure public.set_learning_recommendation_updated_at();

create or replace function public.learning_recommendation_limits_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_active_count integer;
begin
  if new.status not in ('active', 'shown', 'started') then
    return new;
  end if;

  -- Serialize active-slot decisions per student, so two concurrent refreshes
  -- cannot both pass the three-slot check.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(new.student_id::text, 0)
  );

  if exists (
    select 1
      from public.learning_recommendations r
     where r.student_id = new.student_id
       and r.objective_id = new.objective_id
       and r.id <> new.id
       and r.status in ('active', 'shown', 'started')
  ) then
    raise exception 'An active recommendation already exists for this objective.';
  end if;

  select count(*)
    into v_active_count
    from public.learning_recommendations r
   where r.student_id = new.student_id
     and r.id <> new.id
     and r.status in ('active', 'shown', 'started');
  if v_active_count >= 3 then
    raise exception 'A student may have at most three active recommendations.';
  end if;

  if exists (
    select 1
      from public.learning_recommendations r
     where r.student_id = new.student_id
       and r.objective_id = new.objective_id
       and r.id <> new.id
       and r.status = 'dismissed'
       and r.dismissed_at is not null
       and r.dismissed_at > now() - interval '14 days'
  ) then
    raise exception 'This objective was dismissed recently; the 14-day cooldown is still active.';
  end if;

  return new;
end;
$$;

create trigger learning_recommendations_limits_guard
  before insert or update of status, student_id, objective_id
  on public.learning_recommendations
  for each row execute procedure public.learning_recommendation_limits_guard();

create or replace function public.learning_recommendation_event_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid;
begin
  select r.student_id into v_owner
    from public.learning_recommendations r
   where r.id = new.recommendation_id;
  if v_owner is null then
    raise exception 'Recommendation not found.';
  end if;
  if v_owner <> new.student_id then
    raise exception 'Recommendation event ownership does not match.';
  end if;
  if new.event_type = 'completed' and new.submission_id is null then
    raise exception 'Completion requires a submission.';
  end if;
  return new;
end;
$$;

create trigger learning_recommendation_events_guard
  before insert on public.learning_recommendation_events
  for each row execute procedure public.learning_recommendation_event_guard();

alter table public.learning_recommendations enable row level security;
alter table public.learning_recommendation_events enable row level security;

revoke all on table public.learning_recommendations, public.learning_recommendation_events
  from anon, authenticated;
grant select on table public.learning_recommendations to authenticated;
grant select on table public.learning_recommendation_events to authenticated;

create policy "Students read their own recommendations"
  on public.learning_recommendations for select
  to authenticated
  using ((select auth.uid()) = student_id);

create policy "Teachers read recommendations for their classrooms"
  on public.learning_recommendations for select
  to authenticated
  using (exists (
    select 1
      from public.classroom_memberships cm
      join public.classrooms c on c.id = cm.classroom_id
     where cm.student_id = learning_recommendations.student_id
       and c.id = learning_recommendations.classroom_id
       and c.teacher_id = (select auth.uid())
  ));

create policy "Students read their own recommendation events"
  on public.learning_recommendation_events for select
  to authenticated
  using ((select auth.uid()) = student_id);

create policy "Teachers read recommendation events for their classrooms"
  on public.learning_recommendation_events for select
  to authenticated
  using (exists (
    select 1
      from public.learning_recommendations lr
      join public.classroom_memberships cm on cm.student_id = lr.student_id
      join public.classrooms c on c.id = cm.classroom_id
     where lr.id = learning_recommendation_events.recommendation_id
       and c.id = lr.classroom_id
       and c.teacher_id = (select auth.uid())
  ));

create or replace function public.refresh_learning_recommendations(p_recommendations jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_item jsonb;
  v_count integer := 0;
  v_assessment uuid;
  v_classroom uuid;
  v_lesson uuid;
  v_objective uuid;
  v_source text;
  v_rationale text;
  v_evidence jsonb;
  v_evidence_state text;
  v_comparable boolean;
  v_existing uuid;
  v_recent_dismissal boolean;
begin
  if v_uid is null then
    raise exception 'Authentication required.';
  end if;
  if p_recommendations is null or jsonb_typeof(p_recommendations) <> 'array' then
    raise exception 'Recommendations must be a JSON array.';
  end if;
  if jsonb_array_length(p_recommendations) > 3 then
    raise exception 'At most three recommendations may be persisted.';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_uid::text, 0));

  -- Supersede active recommendations that are no longer supported by the
  -- current evidence/availability. Completed and dismissed history is retained.
  update public.learning_recommendations r
     set status = 'superseded', updated_at = now()
   where r.student_id = v_uid
     and r.status in ('active', 'shown', 'started')
     and not exists (
       select 1
         from jsonb_array_elements(p_recommendations) candidate
        where (candidate ->> 'objectiveId')::uuid = r.objective_id
     );

  for v_item in select * from jsonb_array_elements(p_recommendations)
  loop
    if jsonb_typeof(v_item) <> 'object' then
      raise exception 'Each recommendation must be an object.';
    end if;
    begin
      v_assessment := nullif(v_item ->> 'assessmentId', '')::uuid;
      v_classroom := nullif(v_item ->> 'classroomId', '')::uuid;
      v_lesson := nullif(v_item ->> 'lessonId', '')::uuid;
      v_objective := nullif(v_item ->> 'objectiveId', '')::uuid;
    exception when others then
      raise exception 'Recommendation contains an invalid identifier.';
    end;
    v_source := coalesce(v_item ->> 'source', 'objective_gap');
    v_rationale := btrim(coalesce(v_item ->> 'rationale', ''));
    v_evidence := coalesce(v_item -> 'evidence', '{}'::jsonb);
    v_evidence_state := coalesce(v_item ->> 'evidenceState', 'insufficient');
    v_comparable := coalesce((v_item ->> 'comparable')::boolean, false);

    if v_assessment is null or v_classroom is null or v_lesson is null or v_objective is null then
      raise exception 'Recommendation is missing a required reference.';
    end if;
    if v_source not in ('objective_gap', 'phase5_followup', 'teacher') then
      raise exception 'Recommendation source is invalid.';
    end if;
    if char_length(v_rationale) < 10 or char_length(v_rationale) > 400 then
      raise exception 'Recommendation rationale is invalid.';
    end if;
    if v_evidence_state not in ('none', 'insufficient', 'usable') then
      raise exception 'Recommendation evidence state is invalid.';
    end if;
    if jsonb_typeof(v_evidence) <> 'object' then
      raise exception 'Recommendation evidence must be an object.';
    end if;
    if exists (
      select 1 from jsonb_object_keys(v_evidence) key
       where key not in ('answers', 'correct', 'accuracy', 'occasions', 'evidenceState')
    ) then
      raise exception 'Recommendation evidence contains unsupported fields.';
    end if;
    if not public.is_classroom_member(v_classroom) then
      raise exception 'Student is not a member of this classroom.';
    end if;
    if not exists (
      select 1 from public.lesson_assignments la
       where la.lesson_id = v_lesson and la.classroom_id = v_classroom
    ) then
      raise exception 'Lesson is not assigned to this classroom.';
    end if;
    if not exists (
      select 1 from public.lesson_objectives lo
       where lo.id = v_objective and lo.lesson_id = v_lesson
    ) then
      raise exception 'Objective does not belong to this lesson.';
    end if;
    if not exists (
      select 1 from public.assessments a
       where a.id = v_assessment
         and a.lesson_id = v_lesson
         and a.status = 'published'
         and a.kind in ('practice', 'challenge')
    ) then
      raise exception 'Recommended activity must be a published practice or challenge.';
    end if;

    select r.id into v_existing
      from public.learning_recommendations r
     where r.student_id = v_uid
       and r.objective_id = v_objective
       and r.status in ('active', 'shown', 'started')
     limit 1;

    select exists (
      select 1 from public.learning_recommendations r
       where r.student_id = v_uid
         and r.objective_id = v_objective
         and r.status = 'dismissed'
         and r.dismissed_at is not null
         and r.dismissed_at > now() - interval '14 days'
    ) into v_recent_dismissal;
    if v_recent_dismissal and v_existing is null then
      continue;
    end if;

    if v_existing is not null then
      update public.learning_recommendations
         set assessment_id = v_assessment,
             rationale = v_rationale,
             evidence = v_evidence,
             evidence_state = v_evidence_state,
             comparable = v_comparable,
             updated_at = now()
       where id = v_existing;
    else
      insert into public.learning_recommendations
        (student_id, classroom_id, lesson_id, objective_id, assessment_id,
         source, status, rationale, evidence, evidence_state, comparable)
      values
        (v_uid, v_classroom, v_lesson, v_objective, v_assessment,
         v_source, 'active', v_rationale, v_evidence, v_evidence_state, v_comparable);
    end if;
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

create or replace function public.record_learning_recommendation_event(
  p_recommendation_id uuid,
  p_event text,
  p_metadata jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_rec record;
  v_event_id uuid;
begin
  if v_uid is null then raise exception 'Authentication required.'; end if;
  if p_event not in ('shown', 'started', 'dismissed') then
    raise exception 'Unsupported recommendation event.';
  end if;
  select * into v_rec
    from public.learning_recommendations
   where id = p_recommendation_id and student_id = v_uid
   for update;
  if v_rec.id is null then raise exception 'Recommendation not found.'; end if;
  if p_metadata is null or jsonb_typeof(p_metadata) <> 'object' then
    raise exception 'Event metadata must be an object.';
  end if;

  if p_event = 'shown' then
    if v_rec.status not in ('active', 'shown') then raise exception 'Invalid recommendation transition.'; end if;
    if v_rec.status = 'active' then
      update public.learning_recommendations
         set status = 'shown', shown_at = coalesce(shown_at, now()), updated_at = now()
       where id = p_recommendation_id;
    end if;
  elsif p_event = 'started' then
    if v_rec.status = 'shown' then
      update public.learning_recommendations
         set status = 'started', started_at = coalesce(started_at, now()), updated_at = now()
       where id = p_recommendation_id;
    elsif v_rec.status <> 'started' then
      raise exception 'Invalid recommendation transition.';
    end if;
  else
    if v_rec.status in ('completed', 'dismissed', 'superseded') then raise exception 'Invalid recommendation transition.'; end if;
    update public.learning_recommendations
       set status = 'dismissed', dismissed_at = coalesce(dismissed_at, now()), updated_at = now()
     where id = p_recommendation_id;
  end if;

  insert into public.learning_recommendation_events
    (recommendation_id, student_id, event_type, metadata)
  values (p_recommendation_id, v_uid, p_event, p_metadata)
  on conflict (recommendation_id, event_type) do nothing
  returning id into v_event_id;

  if v_event_id is null then
    select id into v_event_id from public.learning_recommendation_events
     where recommendation_id = p_recommendation_id and event_type = p_event;
  end if;
  return v_event_id;
end;
$$;

create or replace function public.record_learning_recommendation_completion(
  p_recommendation_id uuid,
  p_submission_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_rec record;
  v_submission record;
  v_event_id uuid;
begin
  if v_uid is null then raise exception 'Authentication required.'; end if;
  select * into v_rec
    from public.learning_recommendations
   where id = p_recommendation_id and student_id = v_uid
   for update;
  if v_rec.id is null then raise exception 'Recommendation not found.'; end if;
  if v_rec.assessment_id is null then raise exception 'Recommendation has no linked activity.'; end if;
  if v_rec.status not in ('shown', 'started') then raise exception 'Invalid recommendation transition.'; end if;

  select * into v_submission
    from public.submissions
   where id = p_submission_id
     and student_id = v_uid
     and assessment_id = v_rec.assessment_id;
  if v_submission.id is null then
    raise exception 'Completion requires the student''s genuine submission for the linked activity.';
  end if;

  update public.learning_recommendations
     set status = 'completed', completed_at = now(), updated_at = now()
   where id = p_recommendation_id;

  insert into public.learning_recommendation_events
    (recommendation_id, student_id, event_type, assessment_id, submission_id,
     metadata)
  values
    (p_recommendation_id, v_uid, 'completed', v_rec.assessment_id, p_submission_id,
     jsonb_build_object('score', v_submission.score, 'total', v_submission.total))
  on conflict (recommendation_id, event_type) do nothing
  returning id into v_event_id;

  if v_event_id is null then
    select id into v_event_id from public.learning_recommendation_events
     where recommendation_id = p_recommendation_id and event_type = 'completed';
  end if;
  return v_event_id;
end;
$$;

revoke all on function public.refresh_learning_recommendations(jsonb) from public, anon;
revoke all on function public.record_learning_recommendation_event(uuid, text, jsonb) from public, anon;
revoke all on function public.record_learning_recommendation_completion(uuid, uuid) from public, anon;
grant execute on function public.refresh_learning_recommendations(jsonb) to authenticated;
grant execute on function public.record_learning_recommendation_event(uuid, text, jsonb) to authenticated;
grant execute on function public.record_learning_recommendation_completion(uuid, uuid) to authenticated;

comment on table public.learning_recommendations is
  'Phase 6 persisted learning recommendations. Evidence is aggregate-only; teacher raw evaluations and answer keys are never stored here.';
comment on table public.learning_recommendation_events is
  'Phase 6 recommendation lifecycle history. Generated by server-side RPCs, not direct client writes.';
