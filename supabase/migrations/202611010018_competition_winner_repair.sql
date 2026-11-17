-- =============================================================================
-- NABTA — migration 018: competition winner predicate repair
-- =============================================================================
--
-- Purpose
--   1. Fix the is_winner predicate in public.build_from_materialized().
--      Migration 016 tested *exact ratio equality* with the boundary row, which
--      omitted the ratio_gt half of an "at or above the cut line" test. With
--      winner_count >= participant_count (or winner_count >= 2 with distinct
--      ratios) the result was that only the boundary-ranked student was flagged.
--      The corrected predicate is: ratio >= boundary ratio
--      (public.ratio_gt(...) OR public.ratio_eq(...)).
--   2. Provide a controlled repair path for already-built revisions. A normal
--      rebuild cannot correct them: the fingerprint is unchanged, so
--      rebuild_competition_results() returns 'unchanged' and creates no revision
--      (and active awards block it beforehand). repair_competition_results()
--      creates a new audited revision using the corrected predicate.
--
-- Scope / safety
--   * Does NOT modify migrations 001-017. Additive CREATE OR REPLACE + grants only.
--   * No table, column, index, policy, trigger, function signature or data change.
--   * Safe to apply once; every statement is idempotent
--     (CREATE OR REPLACE / REVOKE / GRANT).
--   * Applying this migration does not repair anything by itself: the owning
--     teacher must call repair_competition_results() with a reason, after voiding
--     active awards, and the repair only creates a NEW revision.
--
-- Security boundary
--   * public.build_from_materialized is an internal helper. EXECUTE is revoked
--     from public, anon and authenticated; only SECURITY DEFINER callers owned by
--     postgres (close/rebuild/repair) may use it.
--   * public.repair_competition_results is teacher-only. EXECUTE is granted to
--     authenticated, but the function re-checks auth.uid(), classroom ownership,
--     closed status, active-awards state and the repair reason itself. Students
--     and anon cannot execute it.
--   * The repair never bypasses the fingerprint check: if the source submissions
--     no longer hash to the active revision's frozen fingerprint it refuses and
--     points at the existing rebuild path.
--   * Existing rows are preserved: the previous revision is copied to
--     public.competition_results_history and marked superseded; nothing in
--     public.competition_results is UPDATEd or DELETEd, so the 016 immutability
--     triggers remain fully in force. No award/settlement function is called and
--     profiles.xp / xp_transactions are never written.
--
-- =============================================================================

-- ---------------------------------------------------------------------------
-- (A) Corrected build helper.
--
-- Verbatim copy of 202611010016_competitions_leaderboard.sql L208-L272 with a
-- single change: the is_winner predicate now accepts ratios AT OR ABOVE the
-- boundary ratio instead of only ratios exactly equal to it. Signature,
-- volatility (default), SECURITY DEFINER, search_path, the revision guards, the
-- best/ranked/boundary CTEs, the INSERT ... SELECT and the counts UPDATE are
-- untouched.
-- ---------------------------------------------------------------------------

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
                  where public.ratio_gt(r.score, r.total, bd.b_score, bd.b_total)
                     or public.ratio_eq(r.score, r.total, bd.b_score, bd.b_total)),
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
-- (B) Controlled repair of an already-built revision.
--
-- Creates a NEW revision with corrected winner flags. It never rewrites the
-- existing snapshot: the previous revision is archived to
-- competition_results_history, superseded, and left readable/immutable.
--
-- Guard order matters and is deliberate:
--   1 identity, 2 ownership, 3 state, 4 reason, 5 active awards,
--   6 revision lock, 7 fingerprint equality, 8 dry-run comparison,
--   9 new revision.
-- The active-awards guard runs before materialisation (V10 ordering) and the
-- fingerprint equality check cannot be skipped: this function is NOT a forced
-- rebuild, it only re-derives the winner flags from an unchanged source.
-- ---------------------------------------------------------------------------

create or replace function public.repair_competition_results(
  p_competition_id uuid, p_reason text
) returns text
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_c public.competitions;
  v_owner uuid;
  v_cutoff timestamptz;
  v_active_fp text;
  v_new_fp text;
  v_prev integer;
  v_new integer;
  v_count integer;
  v_b_score integer;
  v_b_total integer;
  v_stored uuid[];
  v_corrected uuid[];
begin
  -- 1. identity: a session is required; SECURITY DEFINER must not run anonymously.
  if v_uid is null then raise exception 'not authenticated'; end if;

  -- 2. ownership: only the teacher who owns the classroom may repair its data.
  select cl.teacher_id into v_owner
    from public.classrooms cl
    join public.competitions c on c.classroom_id = cl.id
   where c.id = p_competition_id
   for share of cl;
  if v_owner is distinct from v_uid then raise exception 'not authorized for this classroom'; end if;

  -- 3. state: results only exist for a closed competition with a completed revision.
  select c.* into v_c from public.competitions c where c.id = p_competition_id for update;
  if not found then raise exception 'competition not found'; end if;
  if v_c.status <> 'closed' then raise exception 'only a closed competition can be repaired'; end if;
  if v_c.active_revision < 1 then raise exception 'no completed revision exists'; end if;

  -- 4. audit reason: every new revision must carry a meaningful reason.
  if p_reason is null or char_length(trim(p_reason)) < 10 then
    raise exception 'a repair reason of at least 10 characters is required';
  end if;

  -- 5. awards must be voided first: a new revision must never silently orphan
  --    awards that point at the previous revision (same rule as rebuild).
  if exists (select 1 from public.competition_awards
              where competition_id = p_competition_id and voided_at is null) then
    raise exception 'void all active awards before repairing results';
  end if;

  -- 6. lock the active revision and read its frozen cutoff + fingerprint.
  select r.closed_at_cutoff, r.source_fingerprint into v_cutoff, v_active_fp
    from public.competition_result_revisions r
   where r.competition_id = p_competition_id
     and r.revision = v_c.active_revision
     and r.is_complete
   for update;
  if v_cutoff is null then raise exception 'active revision is not complete'; end if;

  -- 7. fingerprint equality: this path only re-derives winner flags from the
  --    SAME source set. If submissions changed, the caller must use the normal
  --    rebuild path instead; this repair must never bypass fingerprint checks.
  v_new_fp := public.materialize_competition_source(p_competition_id, v_cutoff);
  if v_new_fp <> v_active_fp then
    raise exception 'source data changed; use rebuild instead';
  end if;

  -- 8. dry run: compute the corrected winner set in memory (no writes yet).
  --    boundary ratio = ratio of the row ranked least(winner_count, participants);
  --    corrected winners = rows at or above that boundary ratio.
  select count(*) into v_count
    from public.competition_results
   where competition_id = p_competition_id and revision = v_c.active_revision;

  select r.best_score, r.best_total into v_b_score, v_b_total
    from public.competition_results r
   where r.competition_id = p_competition_id
     and r.revision = v_c.active_revision
     and r.ord = least(v_c.winner_count, v_count);

  select coalesce(array_agg(r.student_id order by r.student_id), '{}'::uuid[]) into v_corrected
    from public.competition_results r
   where r.competition_id = p_competition_id
     and r.revision = v_c.active_revision
     and v_b_score is not null
     and (public.ratio_gt(r.best_score, r.best_total, v_b_score, v_b_total)
          or public.ratio_eq(r.best_score, r.best_total, v_b_score, v_b_total));

  select coalesce(array_agg(r.student_id order by r.student_id), '{}'::uuid[]) into v_stored
    from public.competition_results r
   where r.competition_id = p_competition_id
     and r.revision = v_c.active_revision
     and r.is_winner;

  if v_corrected = v_stored then
    return 'unchanged';
  end if;

  -- 9. create the new audited revision. The previous snapshot is archived, never
  --    mutated; competition_results is only INSERTed into (by the build helper).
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

  return 'repaired';
end $$;

-- ---------------------------------------------------------------------------
-- (C) Privileges.
--
-- build_from_materialized: internal helper, no client EXECUTE at all.
-- repair_competition_results: execute for authenticated only; ownership, closed
-- state, voided-awards and reason are enforced inside the function body.
-- ---------------------------------------------------------------------------

revoke all on function public.build_from_materialized(uuid, integer, uuid) from public, anon, authenticated;

revoke all on function public.repair_competition_results(uuid, text) from public, anon;
grant execute on function public.repair_competition_results(uuid, text) to authenticated;
