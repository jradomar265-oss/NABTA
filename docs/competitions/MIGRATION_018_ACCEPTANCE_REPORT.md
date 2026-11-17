# Migration 018 — Winner Selection Repair · Acceptance Report

**Date:** 2026-11-15 · **Branch:** `ui/brainly-v2` · **Database:** local Supabase stack only
**Predecessor:** `docs/competitions/MIGRATION_016_WINNER_INCONSISTENCY_INVESTIGATION.md` (root cause PROVEN)

---

## 1. Executive verdict

**PASS — migration applied locally, existing competition repaired, history preserved.**

| Item | Result |
|---|---|
| Migration 018 created and applied locally | **YES** (`202611010018_competition_winner_repair`) |
| Winner predicate corrected | **YES** — `ratio_gt OR ratio_eq` against the boundary ratio |
| Controlled repair path implemented | **YES** — `repair_competition_results(uuid, text)` |
| Existing competition repaired | **YES** — revision 2, both students winners |
| Revision 1 preserved and immutable | **YES** — archived to history, superseded, rows untouched |
| XP awards match the corrected snapshot | **YES** — 5 active awards on revision 2, 4 voided revision-1 awards |
| Regression matrix | **PASS** — `verify_018` 22/22 (clean + live); `verify_016` 60/60 on clean DB |
| Independent security review | **PASS** — 12/12 items, 0 P0/P1/P2 |
| Migrations 001–017 modified | **NO** |
| Remote / staging / production touched | **NO** |

---

## 2. Agent Teams — assignments and reviews

| Task | Agent | Role | Outcome |
|---|---|---|---|
| task-6 | `agent-backend` | Agent 1 — migration implementation | Wrote `202611010018_competition_winner_repair.sql` (252 lines): predicate fix + `repair_competition_results` + grants. Single-file write scope respected. |
| task-7 | `agent-qa` | Agent 2 — independent SQL/security review | **12/12 PASS**, 0 P0/P1/P2; six P3 observations (see §9). Read-only: no edits, no DDL/DML, no RPCs. |
| task-8 | `forensic-winner` | Agent 3 — regression harness | Wrote `scripts/competitions/verify_018.sql`: 22 `CHECK18` assertions covering the winner matrix, awards, repair guards and immutability. Ran it twice (rolled back). |
| — | `lead` | Coordination, rehearsal, application, live repair, independent verification | Rehearsed on two disposable DBs, applied 018, repaired the live competition, re-ran both suites, wrote this report. |

Disclosure: the team was already at its member limit, so these three roles used existing **inactive**
teammates (documented rather than presented as fresh spawns). File scopes were disjoint:
`supabase/migrations/202611010018...`, `scripts/competitions/verify_018.sql`, and this report (Lead only).

---

## 3. Root cause (from the investigation, unchanged)

Migration 016 `build_from_materialized` L251–263 computed
`is_winner = (ratio == boundary_ratio)` where `boundary` is the row at
`ord = least(winner_count, participants)`. The `ratio_gt` half of “at or above the cut line” was missing,
so with `winner_count ≥ 2` (and always when `winner_count ≥ participants`) the top-ranked students were
excluded and only the boundary-ranked student(s) were flagged.

Live proof before repair: Amina ord 1 (9/10) `is_winner = false`; Omar ord 2 (6/10) `is_winner = true`;
`winner_count = 3`; winner XP 25 issued to Omar; `winner_count_actual = 1`.

---

## 4. Objects created / replaced by migration 018

| Object | Action |
|---|---|
| `public.build_from_materialized(uuid, integer, uuid)` | **CREATE OR REPLACE** — only the `is_winner` predicate changed (2 lines → 3 lines, adding `ratio_gt`). Signature, `SECURITY DEFINER`, `search_path = public, pg_temp`, `best`/`ranked`/`boundary` CTEs, INSERT, counts UPDATE unchanged (verified by normalised diff: all other 64 lines byte-identical). |
| `public.repair_competition_results(uuid, text) returns text` | **NEW** — creates one audited new revision using the corrected builder. |
| Privileges | `revoke all` on `build_from_materialized` from public/anon/authenticated (internal only); `revoke all` on `repair_competition_results` from public/anon; `grant execute … to authenticated` (teacher ownership enforced inside). |

No table, column, index, policy, trigger or data change. Additive and idempotent.

### Repair guards (in order)

1. `auth.uid()` required → `not authenticated`.
2. Teacher ownership via `classrooms.teacher_id` (`for share`) → `not authorized for this classroom`.
3. Competition `for update`; must be `closed`; `active_revision ≥ 1`.
4. Reason ≥ 10 characters.
5. **Any non-voided award → refuse** (`void all active awards before repairing results`) — before materialisation, preserving 016 V10 ordering.
6. Lock active revision, read frozen cutoff + fingerprint.
7. `materialize_competition_source(...)` must equal the frozen fingerprint → otherwise `source data changed; use rebuild instead`. **Never a fingerprint bypass.**
8. Dry-run: compute corrected winner set in memory and compare with stored `is_winner` array → identical ⇒ `'unchanged'` (no writes at all).
9. Otherwise: archive the old snapshot to `competition_results_history` (reason, `archived_by`), insert revision `prev+1` with the same cutoff/fingerprint, build with the corrected predicate, mark complete, set `superseded_by_revision`, advance `competitions.active_revision`, return `'repaired'`.

Never UPDATE/DELETE on `competition_results`; immutability, award, revision and closure triggers stay in force; no writes to `profiles.xp` or `xp_transactions`.

---

## 5. Security and grant analysis (independent review summary)

| # | Review item | Verdict |
|---|---|---|
| 1 | Corrected predicate exact, no float maths | **PASS** |
| 2 | `build_from_materialized` signature/security/search_path unchanged | **PASS** |
| 3 | Repair guard order as specified | **PASS** |
| 4 | No immutability-trigger bypass, no UPDATE/DELETE on results | **PASS** |
| 5 | History archive + supersede + active_revision consistent, atomic | **PASS** |
| 6 | Student/anon cannot execute successfully (anon lacks EXECUTE; non-owner rejected before any write) | **PASS** |
| 7 | Internal helper non-executable by clients (live ACL: postgres + service_role only) | **PASS** |
| 8 | No privilege escalation, no dynamic SQL, `search_path` non-hijackable | **PASS** |
| 9 | Lock order identical to 016 rebuild (classroom `FOR SHARE` → competition → revision) | **PASS** |
| 10 | Idempotent `'unchanged'` before any write | **PASS** |
| 11 | `winner_count_actual` recomputed consistently | **PASS** |
| 12 | Grants/revokes correct | **PASS** |

---

## 6. Rehearsal (disposable local databases, both dropped afterwards)

Two temporary databases were created inside the same local cluster (never a remote target):

1. **Reproduction + repair rehearsal** — migrations 001–017 applied in one pass, fixtures seeded, a competition with `winner_count = 3` and 2 participants created/published/closed through the RPCs.
   - Pre-018 snapshot reproduced the defect exactly: Student A (rank 1, 9/10) `false`, Student B (rank 2, 6/10) `true`, winner XP to B.
   - Migration 018 applied → guard tests all rejected: **active awards**, **short reason**, **student**, **anon** (no EXECUTE), **other teacher**.
   - After voiding the 3 awards: repair returned `repaired`; revision 2 had **both** winners and `winner_count_actual = 2`; revision 1 unchanged and archived to history with `superseded_by_revision = 2`; repeated repair returned `unchanged` with no extra revision; re-award (called twice) produced exactly 4 active revision-2 awards (winner XP for both students, participation for both).
2. **Clean rehearsal** — fresh DB, migrations 001–018 applied 18/18 with **zero failures**:
   - `verify_016.sql`: **60/60** assertions (54 CHECK notices, 0 failures, `tr` summary 32/32), 0 SQL errors.
   - `verify_018.sql`: **22/22**, 0 SQL errors.

---

## 7. Local migration application

```
Target: local stack (127.0.0.1:54322)
Applying migration 202611010018_competition_winner_repair.sql...
Local database is up to date.
```

- Pre-apply target verification: `current_database() = postgres`, PostgreSQL 17.11, 17 migrations, latest `202611010017`, repair function absent.
- Post-apply: **18 migrations**, latest `202611010018`; both functions `SECURITY DEFINER` with `search_path = public, pg_temp`; repair executable by `authenticated`, not `anon`; build helper not executable by clients; deployed body contains the corrected predicate.
- Data unchanged by the migration itself: 1 competition / 1 revision / 2 results / 4 awards / 0 history.

---

## 8. Existing competition repair (live local DB)

| Step | Result |
|---|---|
| Repair attempted **before** voiding awards | **REJECTED** — `void all active awards before repairing results` |
| Void 4 active awards (audited reason) | **DONE** — `VOIDED 4` |
| Repair call | **`repaired`** |
| Revision 2 | complete, `participant_count = 2`, **`winner_count_actual = 2`**, reason recorded |
| Winner flags revision 2 | Amina (ord 1, 9/10) `true`; Omar (ord 2, 6/10) `true` |
| Revision 1 | **unchanged** (`Amina false / Omar true`), archived to `competition_results_history` (2 rows, reason), `superseded_by_revision = 2` |
| `active_revision` | **2** |
| Re-award XP (called twice) | **5 active revision-2 awards**: winner XP 25 → Amina **and** Omar; participation 5 → both; marks 10 → Amina (approved against revision 2) |
| Idempotency | second award call inserted nothing new (still 5 active) |
| Voided awards retained | 4 (revision-1 awards, audit trail intact) |
| Marks association | marks award carries `results_revision = 2`, `is_winner = true` |
| `xp_transactions` | **1 row (unchanged)** — competition XP still not written to the assessment ledger |
| `profiles.xp` | **22 (unchanged)** |
| Student RLS view | Amina sees only her revision-2 row (`ord 1`, winner); Omar only his (`ord 2`, winner); old wrong flags are not student-visible |

### Before / after counts

| Table | Before | After |
|---|---|---|
| migrations | 17 | **18** |
| competitions | 1 | 1 |
| competition_result_revisions | 1 | **2** |
| competition_results | 2 | **4** (rev 1 + rev 2) |
| competition_results_history | 0 | **2** |
| competition_awards (active) | 4 | **5** (revision 2) |
| competition_awards (voided) | 0 | **4** |
| xp_transactions | 1 | 1 |
| sum(profiles.xp) | 22 | 22 |

---

## 9. Regression matrix results

`scripts/competitions/verify_018.sql` (22 assertions) — **22/22 PASS on both the clean rehearsal DB and the live local DB** (BEGIN…ROLLBACK, no residual fixtures):

| Case | Result |
|---|---|
| `winner_count=1`, distinct scores → only rank 1 wins | PASS |
| `winner_count=2`, distinct → top 2 win | PASS |
| `winner_count=3`, distinct → top 3 win | PASS |
| `winner_count=3`, 2 participants → both win, `actual=2` | PASS |
| Tie exactly at cut line → all tied at boundary win | PASS |
| All participants tied → all win | PASS |
| Zero participants → empty snapshot, no winners, `actual=0` | PASS |
| `is_winner` consistent with rank semantics (global mismatch = 0) | PASS |
| `winner_count_actual` equals qualifying count | PASS |
| Winner XP only to winners, participation to all, configured amounts | PASS |
| Repeated award call inserts nothing new | PASS |
| Repair after voiding creates revision 2 with corrected flags + history | PASS |
| Repair blocked while active awards exist | PASS |
| Repair by non-owner teacher rejected | PASS |
| Repair by student rejected | PASS |
| Repair by anon rejected | PASS |
| Repair with blank/short reason rejected | PASS |
| Revision 1 unchanged and immutable after repair | PASS |
| Repeated repair returns `unchanged`, no extra revision | PASS |
| Post-repair awards target the new revision with corrected winner set | PASS |
| SEC: repair teacher-only, build helper internal, fixed `search_path` | PASS |

`scripts/competitions/verify_016.sql`:

| Environment | Result |
|---|---|
| Clean rehearsal DB (001–018) | **60/60**, 0 failures, 0 SQL errors |
| Live local DB | 31/32 in the harness's own `tr` counter; **single failure `G1 xp_transactions unaffected` (n=3, expected 2)** |

**On the live-DB `G1` failure:** the harness hard-codes a total of 2 `xp_transactions` rows, which it creates itself.
The live DB additionally contains one real row from the Phase-C assessment submission (Amina, 22 XP) made
during earlier UI testing, so the absolute count is 3. This is **test-environment contamination, not a
migration-018 regression** — the clean-database run is 60/60, no assertion touching winner logic, awards or
competition tables fails, and `xp_transactions` was not modified by 018 or by the repair
(1 row / 22 XP before and after). Deleting that row to satisfy the harness was deliberately **not** done
(fixtures must be preserved; no record deletion allowed).

---

## 10. Tests not run / limitations

1. **Concurrent repair/award stress** — not run. The repair uses the same lock order as `rebuild` (classroom `FOR SHARE` → competition `FOR UPDATE` → revision `FOR UPDATE`) and is inside one transaction, so a concurrent repair/award would serialize, but this was not stress-tested.
2. **PostgREST / HTTP-level execution** — not run (psql role simulation only).
3. **Staging / production** — out of scope and not touched.
4. **Repair reason upper bound** — the function enforces ≥ 10 characters but not ≤ 300; a longer reason hits the `competition_result_revisions.reason` check constraint with a raw error (safe rollback, poor message). Left as a documented P3.
5. **`service_role` / ops path** — repair requires `auth.uid()` (teacher JWT); a backend/service-role repair is not possible by design.
6. **Consolidated SQL bundles** (`supabase/ALL_MIGRATIONS.sql`, `apply_all.sql`, `PENDING_MIGRATIONS.sql`) are stale and stop at migration 0011 — pre-existing issue, applies to 016/017 as well; environments must be built from `supabase/migrations/`.
7. **Reviewer P3 note not reproducible:** the claim that `award_competition_xp` skips the winner branch when `participation_xp > 0` is **incorrect** — PL/pgSQL `RETURN NEXT` appends a row and continues execution, so both participation and winner rows are inserted (observed live: one call on revision 2 produced 3 rows for 2 students; revision-2 re-award produced winner XP for both students). Recorded so the backlog note is not acted on.

### Rollback limits

- The migration itself is reversible only by dropping the two functions / restoring the previous `build_from_materialized` body — which would **reintroduce the defect**.
- The repair output is intentionally permanent: revision 2, the history archive, the `superseded_by_revision` marker and the 4 voided awards are audit records. They are **not** reversible by design (voided awards cannot be un-voided; revisions cannot be deleted or superseded backwards). The correct forward path is another revision, never an edit.

---

## 11. Environment boundaries

- Local PostgreSQL 17.11 inside the approved local Supabase stack only (`127.0.0.1:54322`, database `postgres`); verified before applying.
- No remote/staging/production connection, no `supabase link`, no environment-file edits, no secrets printed.
- Two disposable databases were created **in the same local cluster** for rehearsal and both were **dropped** afterwards (`nabta_rehearsal%` count = 0).
- No resets, truncations or deletions on the live database; the only live mutations are the authorized lifecycle operations described in §8.
- No commit, stage, push or deploy; all pre-existing uncommitted work preserved.

---

## 12. Files created / modified

| File | Status |
|---|---|
| `supabase/migrations/202611010018_competition_winner_repair.sql` | **created** (252 lines) |
| `scripts/competitions/verify_018.sql` | **created** (796-line harness, 22 assertions) |
| `docs/competitions/MIGRATION_018_ACCEPTANCE_REPORT.md` | **created** (this report) |
| `docs/competitions/COMPETITIONS_APPLICATION_INTEGRATION_REPORT.md` | **updated** (Phase E→ migration 018 section) |
| migrations 001–017, application source, env files | **untouched** |
