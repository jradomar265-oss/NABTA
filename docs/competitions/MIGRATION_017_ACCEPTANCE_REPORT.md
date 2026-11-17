# Migration 017 — Acceptance Report (`class_students`)

**Scope:** local-only database migration and verification. No application code touched.

---

## 1. Executive Verdict

**PASS**

Migration `supabase/migrations/202611010017_class_students.sql` applied to the local database and
passed **20/20 verification assertions (0 failures, 0 SQL errors)**. Migration 016 objects, RLS
policies, and existing data are unchanged.

---

## 2. Initial Schema Findings

| Object | Verified facts |
|---|---|
| PostgreSQL | **17.11** (local Supabase `supabase/postgres:17.11.0.018`) |
| Migrations applied before this task | **16** (latest `202611010016`) |
| `class_students` before task | **absent** — no name collision |
| `profiles` | `id uuid`, `role app_role` (enum: `student`, `teacher`), `display_name text`, plus xp/level/avatar_key/onboarding_completed |
| `classroom_memberships` | `classroom_id uuid`, `student_id uuid`, `joined_at`; **PK(classroom_id, student_id)** → no duplicate rows possible |
| `classrooms` | `id uuid`, `teacher_id uuid` (ownership column), `name`, `join_code`, … |
| `auth.uid()` | derives caller from `request.jwt.claims` → `sub` (verified working in harness) |
| Existing convention | definer functions set a fixed `search_path`; `protoacl` shows Supabase default privileges give **PUBLIC/anon/authenticated EXECUTE on new functions** → explicit REVOKE required and applied |
| Existing capability | no existing function returned student names; `profiles` RLS is own-row only (`Users can read their own profile`) |
| RLS baseline | profiles 2 policies · classroom_memberships 3 · classrooms 4 |

---

## 3. Exact RPC Signature and Return Schema

```
public.class_students(p_classroom_id uuid)
  RETURNS TABLE(student_id uuid, display_name text)
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path = public, pg_temp
```

Verified in the live local catalog:

| Property | Value |
|---|---|
| Arguments | `p_classroom_id uuid` |
| Output columns | **exactly 2**: `student_id uuid`, `display_name text` |
| `prosecdef` | `true` |
| `provolatile` | `s` (stable) |
| `proconfig` | `search_path=public, pg_temp` |
| ACL | `postgres=X`, `authenticated=X`, `service_role=X` (PUBLIC and `anon` removed) |

---

## 4. Authorization Design

1. `v_caller := auth.uid()`; null → `raise exception 'not authenticated'`.
2. Ownership gate **before any row is produced**:
   `exists (select 1 from public.classrooms c where c.id = p_classroom_id and c.teacher_id = v_caller)`
   else `raise exception 'not authorized for this classroom'`.
3. Result restricted to `classroom_memberships m where m.classroom_id = p_classroom_id`
   **joined** to `profiles p where p.role = 'student'` → teachers/other roles excluded.
4. No caller-supplied teacher id or student id is accepted as proof of authorization.
5. Deterministic order: `display_name asc, student_id asc`.
6. Output limited to `(student_id, display_name)`; no email, XP, avatar, role, or other columns.
7. No policy, grant, table, or row of the existing schema is modified.

---

## 5. Grants and Revokes

```sql
revoke all on function public.class_students(uuid) from public;
revoke all on function public.class_students(uuid) from anon;
grant execute on function public.class_students(uuid) to authenticated;
```

Catalog confirmation: `authenticated` = true, `anon` = false, no PUBLIC entry.
(Observation: `service_role` retains EXECUTE through Supabase default privileges; it is server-side only and is never used by the application — see §10.)

---

## 6. Verification Results (executed — `scripts/competitions/verify_017.sql`)

Harness: isolated fixtures created inside one transaction; **ROLLBACK at the end** (no data persisted).

| Test | Assertion | Result |
|---|---|---|
| S1 | owner teacher receives exactly **2** students | **PASS** (`n=2`) |
| S1b | names correct and sorted (`Amy Student,Zed Student`) | **PASS** |
| S2 | teacher B calling classroom A → rejected | **PASS** (`not authorized for this classroom`) |
| S3 | student calling the RPC → rejected | **PASS** (`not authorized for this classroom`) |
| S4 | anon → denied | **PASS** (no EXECUTE privilege) |
| S5 | non-member student excluded | **PASS** (0 rows) |
| S6 | teacher profile excluded by role filter | **PASS** (0 rows) |
| S7 | exactly 2 output columns | **PASS** (`cols=2`) |
| S8 | RLS policies unchanged (signature compare) | **PASS** |
| S9a | nine migration-016 functions still present | **PASS** (`n=9`) |
| S9b | all nine still `SECURITY DEFINER` | **PASS** |
| S9c | `class_students` is `SECURITY DEFINER` | **PASS** |
| S9d | fixed `search_path = public, pg_temp` | **PASS** |
| S9e | `authenticated` can execute | **PASS** |
| S9f | `anon` cannot execute | **PASS** |
| S10a | competitions unchanged (delta 0) | **PASS** |
| S10b | awards unchanged | **PASS** |
| S10c | assessments unchanged | **PASS** |
| S10d | xp_transactions unchanged | **PASS** |
| S10e | submissions unchanged | **PASS** |

**Total: 20 assertions · 20 PASS · 0 FAIL · 0 SQL errors.**

---

## 7. RLS Preservation

| Table | Policies before | Policies after |
|---|---|---|
| `profiles` | 2 | **2** |
| `classroom_memberships` | 3 | **3** |
| `classrooms` | 4 | **4** |

No policy was created, altered, dropped, or weakened. No direct `SELECT` grant on `profiles` exists for teachers (or anyone other than the existing own-row policy path).

---

## 8. Migration 016 Regression

| Object | Expected | Actual |
|---|---|---|
| Competition tables | 5 | **5** |
| Competition functions (incl. 2 helpers) | 13 | **13** |
| Competition triggers | 10 | **10** |
| Competition policies | 8 | **8** |
| Callable RPCs | 9 | **9** |
| Rows in competition tables | 0 | **0** |

No 016 object was redefined or replaced by 017.

---

## 9. Files Created or Modified

| File | Status |
|---|---|
| `supabase/migrations/202611010017_class_students.sql` | **created** (the migration) |
| `scripts/competitions/verify_017.sql` | **created** (20-assertion harness, rolls back) |
| `docs/competitions/MIGRATION_017_ACCEPTANCE_REPORT.md` | **created** (this report) |
| migrations 001–016 | **untouched** |
| application source / UI / actions / env / package files | **untouched** |

---

## 10. Remaining Limitations

1. **`service_role` retains EXECUTE** via Supabase default privileges (it bypasses RLS by design and is never used client-side). Not exploitable from the browser; flagged for completeness.
2. **No pagination** — returns all student members of one classroom; appropriate for class sizes, could need paging at very large scale.
3. **Duplicate display names possible** — ordering falls back to `student_id`; UI must key rows by `student_id`.
4. **No membership history** — only current members are listed (consistent with migration 016 eligibility).
5. Function is **teacher-only**; students cannot use it to discover classmates (by design — they use `class_top10`).

---

## 11. Local-Only Confirmation

**Only the local database was modified** (migration 017 applied as row `202611010017` in
`supabase_migrations.schema_migrations`). No remote Supabase project was contacted; no `supabase link`,
no `db reset`, no truncation, no commits/pushes/deploys; no secrets or environment values were read or
printed; no application source code was changed.
