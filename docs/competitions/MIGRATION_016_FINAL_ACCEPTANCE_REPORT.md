# Migration 016 — Final Acceptance Report

**Scope:** local verification of `supabase/migrations/202611010016_competitions_leaderboard.sql`
**Date:** 2026-11-15
**Author:** automated local verification (no remote systems touched)

---

## 1. Executive Verdict

**PASS WITH LIMITATIONS**

Migration 016 applied locally and passed every executed test; a clean one-pass rehearsal
(separate disposable database) and a full functional/security harness both succeeded.
Six defects were found and fixed during verification (counted consistently as six).
Limitations listed in §5 remain; none of them is a migration defect.

---

## 2. Environment

| Item | Value |
|---|---|
| PostgreSQL | 17.11 (`supabase/postgres:17.11.0.018`) |
| Supabase local stack | running (API 54321, DB 54322, Docker) |
| Clean rehearsal | **separate disposable database** `nabta_rehearsal_20261115` inside the same cluster, with a minimal `auth` bootstrap (`auth.users`, `auth.uid()`, `auth.jwt()`, `auth.role()`) — **not** a second Supabase stack |
| Current local DB | preserved untouched; **no `db reset`, no drop/truncate** |
| Remote systems | none connected, none modified |

---

## 3. Migration Audit

| Item | Result |
|---|---|
| Migration version | `202611010016_competitions_leaderboard` (applied locally, listed in `supabase_migrations.schema_migrations`) |
| Schema objects | 5 tables (`competitions`, `competition_result_revisions`, `competition_results`, `competition_results_history`, `competition_awards`) |
| Functions | 13 in `public` (9 callable, 2 materialize/build, 2 exact-rational helpers) + 10 trigger functions |
| Triggers | 10 (9 row triggers + 1 deferred constraint trigger) |
| Policies | 8 (read-only access; no write policies) |
| Grants | `authenticated`: **SELECT only** on the 5 tables (`5` SELECT grants, **0** DML grants); `anon`: none; internal functions: no EXECUTE |
| Migrations 001–015 | untouched (git shows no modifications) |
| One-pass rehearsal | **PASS** — 001→016 applied sequentially with `ON_ERROR_STOP=1`, no manual `CREATE OR REPLACE` repairs |

### Six defect fixes present in the final migration

| # | Defect | Fix |
|---|---|---|
| 1 | `competitions_guard` compared `closed_at` (from `clock_timestamp()`) to `now()` → false “closed_at cannot be in the future” | compare with `clock_timestamp()` |
| 2 | plpgsql alias `r` collided with declared `r record` in 5 ownership blocks | alias renamed to `cl`, `for share of cl` |
| 3 | after rename, `select r.teacher_id` referenced the old alias | `select cl.teacher_id` |
| 4 | `award_competition_xp` OUT params `student_id`/`kind` collided with `ON CONFLICT (…, student_id, kind)` | OUT params renamed `awarded_student_id`, `award_kind` |
| 5 | reward gates used transaction time `now()` instead of wall clock | `clock_timestamp()` in `award_competition_xp` and `approve_competition_marks` |
| 6 | rebuild computed the fingerprint before the active-awards guard | active-awards guard moved before materialisation (V10 order) |

---

## 4. Verification Results

| Test Group | Result | Details |
|---|---|---|
| Original 60 assertions (local DB) | **PASS** | 60/60, 0 failures, 0 SQL errors |
| Original 60 assertions (clean rehearsal DB) | **PASS** | 54 `CHECK` notices + 6 direct assertions = 60/60, 0 failures, 0 SQL errors |
| Concurrent closure (C1) | **PASS** | session A closed; session B blocked then rejected with `only a published competition can be closed`; exactly **1** revision for that competition; no duplicate closure |
| Concurrent rebuild (C2) | **PASS** | A → `rebuilt`, B blocked then `unchanged`; revisions = 2, `active_revision` = 2, history rows = 2; no duplicate materialisation |
| Award vs rebuild (C3) | **PASS** | A awarded (1 winner + 2 participation), B blocked then rejected `void all active awards before rebuilding results`; no duplicate awards |
| Void vs award (C4) | **PASS** | void succeeded with audit; concurrent re-award was idempotent; final state: 3 active, 1 voided, no two active rows of the same kind |
| `submit_challenge` E2E | **PASS** | attempt 1: 1/2 correct → `xp_awarded=6`, 1 `xp_transactions` row (6 XP), `profiles.xp=6`; attempt 2: 2/2 → `xp_awarded=0`, XP rows still **1** (no duplicate XP); unpublished assessment rejected; real non-member rejected (`That challenge is not assigned to you`); duplicate `(student, assessment, attempt)` → `unique_violation`; competition tables unaffected (comps/awards/results/revisions counts unchanged) |
| Clean migration rehearsal | **PASS** | 001→016 one pass, then harness 60/60; schema parity with local DB: 5 tables / 13 functions / 10 triggers / 8 policies / 5 SELECT grants / 0 DML grants |
| Security regression | **PASS** | anon read denied; direct DML denied; internal fn not executable; peer results unreadable; unrelated teacher sees 0 leaderboard rows; `class_top10` returns exactly 3 columns; no DML grants on new tables; existing RLS objects unchanged; `submit_challenge` unchanged |
| Repository checks | **PASS** | `git diff --check` clean; `npm run check:world` PASS; `npm run check:ai` PASS (5 suites); TypeScript/lint/build not re-run (no application source changed) |
| Deletion/rollback | **PASS (dry-run)** | classroom & profile deletion blocked by `RESTRICT`; full rollback block executed inside a transaction then rolled back — dependency order valid, 0 errors |
| `check:smoke` | NOT RUN | requires a service-role key; not permitted in this task |
| `check:live` | NOT RUN | would call a paid external provider; prohibited |
| RLS with `FORCE ROW LEVEL SECURITY` | NOT RUN | project does not use FORCE (`relforcerowsecurity = f`) |
| PostgREST/HTTP-level RLS | NOT RUN | tests ran over direct psql; HTTP layer not exercised |
| service_role paths | NOT RUN | out of scope |

---

## 5. Remaining Limitations

1. **Local-only evidence.** All results are from local PostgreSQL 17.11; no staging/production run exists.
2. **Rehearsal environment is a separate database, not a separate Supabase stack.** `auth` was minimally bootstrapped; schema parity was verified, but GoTrue/PostgREST services were not part of the rehearsal.
3. **HTTP/PostgREST RLS behaviour not exercised.** Policies were verified through `SET ROLE` + `request.jwt.claims`, which matches `auth.uid()` semantics but not the HTTP request path.
4. **Local database was repaired incrementally** (`CREATE OR REPLACE`) because `db reset` was prohibited; the one-pass rehearsal proves the migration file is self-consistent.
5. **Concurrency testing used two psql sessions** with `pg_sleep`; it exercises row locks and the deferred trigger, but is not a stress test.
6. **`RESTRICT` deletion policy** makes classroom/profile deletion impossible once competition history exists — an archival lifecycle decision is still outstanding.
7. **Ambiguous classroom XP** (lesson assigned to more than one classroom) is excluded from leaderboards by design.
8. **In-flight submission race** is resolved by committed-visibility + audited rebuild, not by locking.
9. **`package.json` / `package-lock.json`** now contain a `supabase` CLI dependency (see §7) — decision required.

---

## 6. Production Readiness

| Stage | Status |
|---|---|
| Locally verified | **YES** — migration + 60 assertions + concurrency + E2E + rehearsal |
| Suitable for application integration | **YES** — API surface (`create/publish/close/rebuild/award/approve/void/class_top10`) is stable and verified locally |
| Ready for staging | **NOT YET** — requires: fresh Supabase stack rehearsal, PostgREST-level RLS tests, `check:smoke` with service role, sign-off on `RESTRICT`/archival policy |
| Ready for production | **NO** — not claimed; production readiness requires staging evidence and explicit approval |

---

## 7. Changed Files

| File | Status | Why |
|---|---|---|
| `supabase/migrations/202611010016_competitions_leaderboard.sql` | **new** | the migration under test (includes the six fixes) |
| `scripts/competitions/verify_016.sql` | **new** | verification harness (60 assertions, rolls back all fixtures) |
| `docs/competitions/MIGRATION_016_FINAL_ACCEPTANCE_REPORT.md` | **new** | this report |
| `package.json` | **modified (not by this task's intent)** | `supabase` CLI entry present (`^3.1.0`); side effect of running `npx supabase` for local stack operations |
| `package-lock.json` | **modified (same cause)** | lockfile entries for the `supabase` CLI dependency tree |
| `src/**`, other `docs/**`, `supabase/config.toml` | pre-existing, untouched | unrelated user changes preserved |

**Dependency note (not reverted, not hidden):** the `supabase` entry is a real package dependency, not a cache artefact. Two acceptable options — keep it as a devDependency (needed for future local migration work) or revert `package.json` + `package-lock.json` together. It was deliberately not reverted without approval because the local Supabase workflow depends on that CLI.

---

## 8. Database State

- Current local DB: **unchanged** except migration 016 objects (5 tables / 13 functions / 10 triggers / 8 policies), migration history = 16 entries, **0 rows** in all competition tables.
- Disposable rehearsal database: **dropped** after use (`DROP DATABASE`, verified absent).
- No fixture rows left in the local DB; harness runs inside one rolled-back transaction.

---

## 9. Confirmation

No remote Supabase project was connected or modified; no `supabase link`; no `db reset`; no
application source, UI, server actions, auth, or environment files were changed; no secrets were
printed; nothing was committed, pushed, deployed, or purchased.
