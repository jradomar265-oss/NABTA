# Migration 016 — Winner Inconsistency Investigation

**Type:** read-only forensic audit · **Date:** 2026-11-15 · **Branch:** `ui/brainly-v2`
**Subject:** `supabase/migrations/202611010016_competitions_leaderboard.sql`
**Observed:** Amina ord 1 (9/10, 90 %) `is_winner = false`; Omar ord 2 (6/10, 60 %) `is_winner = true`; `winner_count = 3`; winner XP awarded to Omar.

---

## 1. Executive summary

**ROOT CAUSE ESTABLISHED — deterministic logic defect, not a race, not partial data, not tampering.**

In `build_from_materialized()` (migration 016, **L251–L263**) the winner predicate is:

```sql
boundary as (
  select r.score as b_score, r.total as b_total
    from ranked r
   where r.ord = least(v_c.winner_count, (select count(*) from ranked))
)
...
is_winner = exists (select 1 from boundary bd
                     where public.ratio_eq(r.score, r.total, bd.b_score, bd.b_total))
```

The boundary selects the student ranked `min(winner_count, participant_count)` and `is_winner` tests
**exact ratio equality with that boundary only**. The `ratio_gt` half of an “at-or-above the cut line” test
is missing, and `ord <= winner_count` is never used.

Therefore a student is flagged winner **iff their exact ratio equals the ratio of the student ranked
`min(winner_count, N)`** — which, when `winner_count ≥ 2`, excludes better-ranked students:

| Case | Intended | Actual |
|---|---|---|
| `winner_count = 3`, N = 2, distinct scores | both win | **only the last-place student wins** |
| `winner_count = 3`, N = 3, distinct scores | ranks 1–3 win | **only rank 3 wins** (ranks 1–2 excluded) |
| `winner_count = 1`, N ≥ 1 | rank 1 wins | rank 1 wins → **correct, which is why 60/60 passed** |

The local database matches this formula exactly: boundary = `least(3,2) = 2` → ratio 0.6 → only Omar.
`winner_count_actual` is derived as `count(is_winner)` (L265–271) → stored as **1** instead of 2.
`award_competition_xp()` then **trusts** the stored flag, so the XP award inherited the error.

---

## 2. Agent teams — assignments, execution, findings

Agent Teams **was used**. Team member limit (8) was reached after two spawns, so the third investigation
was delegated by message to the existing inactive `agent-backend` teammate (documented, not hidden).
No agent wrote files; the Lead alone wrote this report. All DB access was SELECT-only.

| Task | Agent | Scope | Key finding | Confidence |
|---|---|---|---|---|
| task-3 | `forensic-winner` | Winner selection / materialisation / persistence / rebuild | Missing `ratio_gt` in `is_winner`; ord is a strict total order, winner is ratio-equality to boundary ⇒ winner set is not a rank prefix in either direction. Live `pg_proc` bodies byte-match the repo file. | **PROVEN** |
| task-4 | `forensic-awards` | `award_competition_xp`, guards, idempotency, voids | Function contains **no** ranking logic; trusts `r.is_winner` (L899, L906). Insert guard forces award `is_winner` to equal the snapshot flag (L485–487) and exact amounts (L491–497), so awards can never disagree with the snapshot — they only inherit it. | **PROVEN** |
| task-5 | `agent-backend` | Lifecycle reconstruction from reports + live rows | Snapshot built once, 09:52:53.697Z, from the exact expected submissions (fingerprint reproduced). No rebuild, no history, no supersession. A rebuild today would return `'unchanged'`. | **PROVEN** |
| Lead | `lead` | Independent SQL verification | Re-read L154–164, L208–272, L857–917; replayed the predicate over live rows; confirmed the harness only ever used `winner_count = 1`. | **PROVEN** |

---

## 3. Competition lifecycle reconstruction

All timestamps UTC, from live rows (test fixtures only; no personal data beyond fixture display names).

| Time | Event |
|---|---|
| 07:33:00 | `opens_at` of “Ecosystem sprint A” (classroom “Grade 8 Science — Ecosystems”, `winner_count = 3`, `xp_reward 25`, `participation_xp 5`, `marks_reward 10`) |
| 07:42:14.599 | Omar submission (6/10, attempt 1) — seeded directly, inside window |
| 07:52:14.599 | Amina submission (9/10, attempt 1) — seeded directly, inside window |
| 09:38:00 | `closes_at` |
| 09:52:53.697 | `close_competition` in one transaction: status → closed (scheduled close, `closed_at` 09:52:53.700, `early_closed_at` NULL), cutoff = `closes_at` = 09:38, revision 1 inserted → built → completed, `active_revision = 1` |
| 09:52:53 | Snapshot rows: Amina ord 1, 9/10, pct 0.9, `is_winner = false`; Omar ord 2, 6/10, pct 0.6, `is_winner = true`; `winner_count_actual = 1`; `source_fingerprint = 82eaad92…13a8` |
| 09:56:20.865 | `award_competition_xp` → 3 XP awards (winner 25 → Omar; participation 5 → Amina and Omar), all carrying `is_winner` from the snapshot |
| 09:56:25.889 | `approve_competition_marks` → marks 10 → Amina (snapshot flag false) |
| now | 1 revision, 0 history rows, no supersession, 4 active awards (0 voided), no rebuild reason |

**Snapshot provenance (PROVEN):** recomputing the MD5 over exactly the two expected submissions
(`student|score|total|epoch|attempt`) reproduces the stored fingerprint `82eaad9234aea4ee66fe5ab6cc8913a8`.
The snapshot therefore contains the correct participants with correct scores, ranks and percentages.
**The `§17.5` alternative hypotheses (“built before Amina's attempt”, “partially rewritten”) are refuted.**

---

## 4. SQL data-flow analysis (file + line references)

| Stage | Location | Behaviour |
|---|---|---|
| Eligibility / materialisation | `materialize_competition_source` L170–206 | window `[opens_at, cutoff]`, cutoff = `closes_at` (scheduled) or `closed_at` (early); membership `joined_at` bound; `total > 0`, `0 ≤ score ≤ total`; fingerprint over submissions only (L197–203) |
| Best attempt per student | `build_from_materialized` L229–241 | `ratio_gt` → earlier `submitted_at` → lower `attempt_no`; `submissions` is unique per `(student, assessment, attempt_no)`, so exactly one best row per student |
| Rank `ord` | L242–250 | `1 + count(strictly better)`, where “better” = `ratio_gt` → earlier `submitted_at` → lower `student_id`. Deterministic total order, computed as a count (no unstable sort) |
| Boundary | L251–255 | score/total of the row at `ord = least(winner_count, count(ranked))` |
| `is_winner` | L259–262 | `exists (… ratio_eq(boundary))` — **equality only; `ratio_gt` missing** |
| Counts | L265–271 | `participant_count`, `winner_count_actual = count(is_winner)` |
| Result immutability | triggers L442–457, L563–569 | results are insert-only for the incomplete revision; UPDATE/DELETE rejected; rows in a completed revision frozen |
| Award XP | L357 (`award_competition_xp` definition starts L857) L881–916 | guards: closed + `active_revision ≥ 1`, `clock_timestamp() ≥ closes_at`, XP configured; loop over active-revision results ordered by `ord`; participation copies `r.is_winner` (L899); winner branch `if r.is_winner and xp_reward > 0` (L906) → **no independent winner calculation** |
| Award guard | `competition_awards_insert_guard` L463–505 | revision complete, competition closed, award targets active revision, student in snapshot, `new.is_winner = snapshot is_winner` (L485–487), exact amounts (L491–497) |
| Idempotency | partial unique index L144–146 + `on conflict … where voided_at is null do nothing` L900/L911 | one active award per `(competition, student, kind)`; voids retained as history |
| Rebuild | `rebuild_competition_results` L779–855 | ownership → closed → revision → reason → active-awards guard L816–819 → materialise → **fingerprint short-circuit `'unchanged'` L821–824** → archive history → new revision → fresh build → complete → supersede → advance `active_revision` |

Answers to the required questions:

- **Is `is_winner` computed as `rank <= winner_count`?** **No — PROVEN.** It is ratio-equality with the boundary row; the two coincide only at `winner_count = 1` or when ranks 1..k all tie with the boundary.
- **Can rank and winner use different datasets/orderings?** **PROVEN:** same `ranked` CTE, but `ord` is a strict total order while `is_winner` is an equality bucket — the winner set is neither a prefix nor a suffix of `ord` (better students dropped, students tied at the boundary beyond k added).
- **Does `award_competition_xp` trust `is_winner` or recalculate?** **Trusts — PROVEN** (no `ratio_*`, no `winner_count`, no `ord`/`best_pct` logic in the function body).
- **Can the snapshot be partially updated?** **No — PROVEN:** single `INSERT … SELECT` writer, immutable rows, completed-revision freeze.
- **Can a rebuild preserve stale flags?** **PROVEN, two ways:** (a) identical fingerprint → `'unchanged'`, no new revision, so the wrong flag is frozen; (b) a rebuild that does run recomputes with the same buggy predicate (L842).
- **Can existing awards block a rebuild?** **PROVEN:** active-awards guard L816–819 runs before any write; the DB currently holds 4 active awards, so a rebuild is blocked until all are voided.
- **Does `winner_count = 3` mean top 3 qualify?** **No — PROVEN.** Only the exact ratio at `min(3,N)` qualifies.
- **Tie-breaking/eligibility rules?** Ties are handled in `ord`, and boundary ties *are* included (that is the one case the predicate gets right); exact rational comparison is used, not rounded `best_pct`.
- **Is the UI faithfully displaying contradictory DB values?** **Yes — PROVEN** (Phase D page reads `ord`/`is_winner` from `competition_results`; no recomputation).

---

## 5. Exact root cause

**Function:** `public.build_from_materialized(uuid, integer, text)` — `202611010016_competitions_leaderboard.sql`, **L208–272**, defective expression at **L260–261**.

```sql
-- actual (defective): winners = students whose ratio EQUALS the boundary ratio
exists (select 1 from boundary bd
         where public.ratio_eq(r.score, r.total, bd.b_score, bd.b_total))

-- intended (missing half): winners = students AT OR ABOVE the boundary ratio
exists (select 1 from boundary bd
         where public.ratio_gt(r.score, r.total, bd.b_score, bd.b_total)
            or public.ratio_eq(r.score, r.total, bd.b_score, bd.b_total))
```

Evidence class: **PROVEN** (source + live `pg_proc` + replay of the exact expressions over live rows reproducing
the stored flags; synthetic `VALUES` replays: `wc=3, N=2` → only last place; `100/90/80/70, wc=3` → only 80 %;
`100/80/80, wc=2` → the two 80 % rows, excluding 100 %).

Secondary effect: `winner_count_actual` (L265–271) inherits the error (stored 1 instead of 2).

**Why the 60/60 suite passed (PROVEN):** `scripts/competitions/verify_016.sql` only ever creates competitions
with `p_winner_count = 1` (L152, L256). At `winner_count = 1` the boundary is rank 1, where equality and
top-1 coincide; the tie-inclusive assertion “B6” (L333) also passes because both rows share the same ratio.
No assertion covered `winner_count > 1`, and none covered `winner_count ≥ participant_count` — the exact
configuration produced by the UI default (3) in a 2-student class.

---

## 6. Why the current state occurred

1. Teacher created the competition through the Phase C UI; `winner_count` stayed at the form default **3** with 2 students in the class.
2. `close_competition` built revision 1 atomically; the buggy predicate flagged only the boundary-ranked student (Omar, ord 2).
3. `award_competition_xp` iterated the active revision and trusted `r.is_winner`, so winner XP went to Omar; participation XP went to both (correct).
4. The teacher approved 10 marks for Amina (the true top scorer) — consistent with a human compensating for a visibly wrong result.
5. Nothing else ran: no rebuild (fingerprint would have been identical anyway), no void, no history.

No code path other than `build_from_materialized` can produce this combination, and the stored rows are exactly
its output.

---

## 7. Can XP awards and the result snapshot disagree?

- **Award vs snapshot:** **No — structurally impossible.** `competition_awards_insert_guard` raises when
  `new.is_winner is distinct from snapshot.is_winner` (L485–487); `award_competition_xp` copies the flag
  (L899) or requires it true (L906). Verified on live rows.
- **Award vs ranking:** **Yes, whenever the snapshot flag is wrong** — i.e. any `winner_count ≥ 2` with
  distinct ratios, and always when `winner_count ≥ participant_count`. That is the present case.
- **Idempotency:** safe; a second award call inserts nothing new (`inserted = false`), and a voided award can be
  replaced by exactly one new active row.
- **Separate observation (out of scope, not part of this root cause):** `xp_transactions` has **0** rows
  referencing the competition, and `profiles.xp` is unchanged — competition XP exists only as award records.
  Whether that is intended (separate ledger) or a missing integration step is **not established** here.

---

## 8. Security and data-integrity implications

- **No privilege or RLS bypass** was involved: only `SECURITY DEFINER` functions owned by the DB wrote the rows;
  RLS still isolates students to their own result/award rows.
- **Integrity:** wrong winner flags are written into an immutable artefact. Because results and revisions are
  append-only/frozen, the defect is *frozen*, not transient; a code fix alone cannot correct existing rows.
- **Fairness/product risk:** students see a non-winner badge for the top rank and winner rewards on a lower rank;
  teachers see the same in the teacher UI; award XP/winner XP is misallocated. Severity **P1** for a
  leaderboard-adjacent feature.
- **Data preservation:** wrong data is not dangerous to keep; it is bounded to one local test competition.
  Do **not** hand-edit `competition_results` — the immutability triggers reject UPDATE and the correct remedy is a
  new revision.

---

## 9. Recommended minimal corrective approach (not implemented)

1. **New migration 018** (do not edit 016) that `CREATE OR REPLACE`s `build_from_materialized` with the missing
   `public.ratio_gt(...) or` term in the `is_winner` `exists` clause. No table/column/policy change.
2. **Provide a controlled repair path for already-built revisions**, because:
   - the active-awards guard blocks rebuilds while awards exist (L816–819), and
   - the fingerprint short-circuit returns `'unchanged'` even after the code fix (L821–824), leaving revision 1
     permanently wrong.
   Minimal options, in order of preference:
   - a) a narrow `SECURITY DEFINER` repair function (e.g. `rebuild_competition_results_forced(p_competition_id,
     p_reason)`) that skips only the fingerprint short-circuit and still requires ownership, closed status,
     voided awards, and produces a new audited revision; EXECUTE granted to `authenticated`;
   - b) for the current one-record local fixture only: void the 4 awards in a controlled scripted step, then run a
     repair that creates revision 2 — again without touching rows directly.
3. **Re-award after the new revision exists**: `award_competition_xp` (winner XP to the correct winner(s)) and
   re-approve Amina's marks. Award rows are keyed to `results_revision`, so revision-2 awards are distinct.
4. After the fix, assert `winner_count_actual = least(winner_count, participants) + boundary ties`.

**Risks / preconditions before any repair:**

- Take a local `pg_dump` (or Supabase backup) first; rehearse on a disposable database (the earlier 016 rehearsal
  pattern) before touching the live local DB.
- Voiding awards is irreversible in the sense that the *active* award disappears; history is retained.
- A forced-rebuild function must **not** be callable to rewrite arbitrary revisions: it must keep the ownership,
  closed, voided-awards and reason guards, and must be excluded from client exposure.
- Re-award may look like “new” XP to anyone summing award rows; document the revision transition.
- Do not change `winner_count` semantics silently: the product must confirm that `winner_count ≥ participants`
  means “everyone wins” (inference, see §11).
- Any production instance with `winner_count > 1` competitions may already hold wrong flags; a data audit
  (`is_winner` vs `ord`) is required.

---

## 10. Tests required to prove the fix

Add to a new verification harness (read-only assertions on fixtures, rolled back):

1. `winner_count = 1`, N = 2 → exactly ord 1 is winner (regression of today's passing case).
2. `winner_count = 2`, N = 3, distinct ratios → ord 1 **and** ord 2 are winners; ord 3 is not (currently fails).
3. `winner_count = 3`, N = 2 (the live case) → **both** students are winners; `winner_count_actual = 2`.
4. `winner_count = 3`, N = 4, distinct → ord 1–3 winners, ord 4 not.
5. Boundary tie: `wc = 2`, N = 4 with ranks 2 and 3 tied → all three (1,2,3) are winners (inclusive ties).
6. All-equal ratios with `wc = 1` → every tied student is a winner (preserve current B6 behaviour).
7. Zero participants → 0 winners, no snapshot rows (empty source path).
8. `award_competition_xp` then awards winner XP to **every** `is_winner` row and participation to all; amounts equal config; second call is idempotent.
9. `approve_competition_marks` copies the corrected flag and enforces caps.
10. Repair path: forced rebuild creates revision 2, revision 1 superseded + archived in history, active revision 2, fresh flags correct, history rows intact.
11. Immutability regression: UPDATE/DELETE on results still rejected; inserts into completed revision still rejected.
12. Full 60-assertion 016 harness still passes plus the new cases.

---

## 11. Unanswered questions and limitations

| Question | Status |
|---|---|
| Authoritative product spec for `winner_count ≥ participants` | **UNKNOWN** — “all participants win” is a defensible inference from `least(winner_count, participants)`, R7–R9 and B6, but no accepted document states it |
| Was `winner_count = 3` a deliberate teacher choice or the form default? | **STRONGLY SUPPORTED** default (`?? 3`, competition column default 3) — not provable from DB |
| Exact UI click sequence (e.g. “award clicked twice”) | **UNKNOWN** — documentary only; DB shows 4 active awards, which is consistent |
| Byte identity of the repo migration file vs the deployed function | **PROVEN for the analysed expressions** (`pg_proc` bodies byte-match the file for the competition functions) |
| Can the 60/60 harness be re-run against this state | **NOT RUN** — the harness rolls back; re-running now would be a fresh execution, not a reproduction |
| Is competition XP expected in `xp_transactions` / `profiles.xp`? | **UNKNOWN** — 0 rows observed; may be intended “separate ledger” |
| Any other environments with `winner_count > 1` data | **UNKNOWN** — only local fixtures examined |
| Why did Phase D show the contradiction (UI bug?) | **PROVEN not a UI bug** — UI displays stored values; snapshot predates Phase D by hours |

**Limitations of this audit:** local-only; one competition instance; no write access (by design), so the proposed
fix is unexecuted; the harness's historical 60/60 result is taken from the acceptance report rather than re-run.

---

## 12. Safety confirmation

- **Agent Teams:** used (3 independent investigations + Lead verification). Third agent was an existing inactive
  teammate because the 8-member limit was reached; stated explicitly rather than pretending a fresh spawn.
- **No mutations:** no INSERT/UPDATE/DELETE/TRUNCATE/DROP/ALTER, no RPC calls, no rebuild/award/void, no fixture,
  migration, application-source, or environment-file change. The only file written is this report.
- **Current competition data is safe to preserve**; it should be repaired by a new revision, never by direct edits.
- **No commit, push, deploy, or remote access.** Existing uncommitted work untouched.
