-- "Approve before publish" for lesson challenges, enforced by the database.
--
-- Until now only the server actions (src/app/actions/assessments.ts) checked the order
-- draft -> approved -> published. The row policy lets a teacher update their own assessments,
-- so a direct PostgREST call could publish a draft nobody approved, or approve a set and then
-- change its questions without a new approval. Practice and follow-up checks already have
-- their own guards (migrations 021 and 022); this covers kind = 'challenge'.
--
-- Rules, for signed-in callers (auth.uid() is set, as on every app and PostgREST request):
--   * a new challenge starts as a draft, with no approval or publication time;
--   * an activity's kind does not change;
--   * draft -> approved needs at least one question, and every question needs an answer key;
--   * published is reached only from approved; unpublishing returns it to approved;
--   * approved_at and published_at are set here, from the transition, never by the caller;
--   * adding, changing or removing a question or an answer key of an approved or published
--     challenge returns it to draft, as the app already does, so the approval is never stale.
-- Seeds and maintenance run without a signed-in user and are not affected. Existing rows are
-- not changed by this migration.

create or replace function public.challenge_status_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_questions integer;
  v_unkeyed integer;
begin
  if auth.uid() is null then
    return new;
  end if;

  if tg_op = 'UPDATE' and new.kind is distinct from old.kind then
    raise exception 'An activity''s kind cannot change';
  end if;
  if new.kind <> 'challenge' then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.status <> 'draft' then
      raise exception 'A new challenge starts as a draft';
    end if;
    new.approved_at := null;
    new.published_at := null;
    return new;
  end if;

  if new.status = 'draft' then
    new.approved_at := null;
    new.published_at := null;

  elsif new.status = 'approved' then
    if old.status = 'draft' then
      select count(*), count(*) filter (where k.question_id is null)
        into v_questions, v_unkeyed
        from public.questions q
        left join public.answer_keys k on k.question_id = q.id
       where q.assessment_id = new.id;
      if v_questions = 0 or v_unkeyed > 0 then
        raise exception 'A challenge needs questions with answer keys before it is approved';
      end if;
      new.approved_at := now();
    else
      -- Still approved, or unpublished back to approved: the approval time stays.
      new.approved_at := old.approved_at;
    end if;
    new.published_at := null;

  elsif new.status = 'published' then
    if old.status = 'approved' then
      new.published_at := now();
    elsif old.status = 'published' then
      new.published_at := old.published_at;
    else
      raise exception 'A challenge must be approved by its teacher before it is published';
    end if;
    new.approved_at := old.approved_at;
  end if;

  return new;
end $$;

revoke all on function public.challenge_status_guard() from public, anon, authenticated;

drop trigger if exists challenge_status_guard_trg on public.assessments;
create trigger challenge_status_guard_trg
  before insert or update on public.assessments
  for each row execute function public.challenge_status_guard();


-- A change to the questions or answer keys of an approved or published challenge sends it
-- back to draft. A deletion that cascades from the challenge itself finds no row to update.
create or replace function public.challenge_content_change_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_assessment uuid;
begin
  if auth.uid() is null then
    return coalesce(new, old);
  end if;

  if tg_table_name = 'questions' then
    v_assessment := coalesce(new.assessment_id, old.assessment_id);
  else
    select q.assessment_id into v_assessment
      from public.questions q where q.id = coalesce(new.question_id, old.question_id);
  end if;

  if v_assessment is not null then
    update public.assessments
       set status = 'draft', updated_at = now()
     where id = v_assessment and kind = 'challenge' and status in ('approved', 'published');
  end if;

  return coalesce(new, old);
end $$;

revoke all on function public.challenge_content_change_guard() from public, anon, authenticated;

drop trigger if exists challenge_question_change_trg on public.questions;
create trigger challenge_question_change_trg
  after insert or update or delete on public.questions
  for each row execute function public.challenge_content_change_guard();

drop trigger if exists challenge_answer_key_change_trg on public.answer_keys;
create trigger challenge_answer_key_change_trg
  after insert or update or delete on public.answer_keys
  for each row execute function public.challenge_content_change_guard();
