# Phase E — Student Leaderboards & XP UI · Report

**Date:** 2026-11-17 · **Branch:** `ui/brainly-v2` · **Environment:** local Supabase stack only
**Route:** `/student/leaderboards` · **Status: PASS WITH KNOWN LIMITATIONS (backend contract gaps documented, none blocking)**

---

## 1. Agent Teams — assignments and responsibilities

| Role | Teammate | Scope | Result |
|---|---|---|---|
| Lead Coordinator | `lead` | Audit, task split, integration, QA fixes review, build, live verification, report | Done |
| Backend Investigator | `agent-backend` | Read-only: `loadStudentLeaderboardView()`, `class_top10` contract, grants, RLS/authorization, live RPC results, gaps | Contract report + 8 gaps (D1–D8) |
| Student UX Engineer | `agent-student` | Wrote the three route files; applied two correction rounds | Page + loading + error |
| QA Engineer | `qa` | Independent read-only review: privacy, auth, data fidelity, states/a11y, contrast, regressions | 23 PASS / 5 FAIL / 3 NOT VERIFIED → all 5 failures corrected |

Team limit was already full, so existing inactive teammates were reused (disclosed, not disguised).
Write scopes were disjoint: UX owned `src/app/student/leaderboards/*`; everyone else read-only.

---

## 2. Files inspected and modified

**Modified / created (Phase E only):**
| File | Status |
|---|---|
| `src/app/student/leaderboards/page.tsx` | rewritten (placeholder → real leaderboard, 328 lines) |
| `src/app/student/leaderboards/loading.tsx` | new (aria-busy skeleton) |
| `src/app/student/leaderboards/error.tsx` | new (`"use client"`, calm error boundary, Next 16 `retry`) |

**Inspected, not modified:** `src/lib/competitions/queries.ts` (`loadStudentLeaderboardView` 263–294),
`src/lib/competitions/contract.ts` (`ClassTop10Row`, `RPC.classTop10`), `src/lib/auth/require-role.ts`,
`src/app/student/layout.tsx`, `src/components/ui`, `src/app/globals.css` tokens,
migration `202611010016_competitions_leaderboard.sql` (`class_top10`, L999–1035).

**Not touched:** query layer, contract, migrations (still 18), styles, nav, env files, package files, competitions pages.

---

## 3. UI implementation summary

- Header: eyebrow “Class leaderboards”, single `h1` “Leaderboards”, one-line explanation that class XP is
  earned from graded work and is **not** a measure of academic mastery.
- **Own standing card:** display name (initial avatar), total XP and level, read from the signed-in
  student's own profile row (user-scoped client, RLS-self only), plus copy explaining that class totals
  can differ from the profile total.
- **Per class:** `h2` with the class name, “Top 10 by class XP” meta, `<ol>` of flex rows
  (rank badge · display name · class XP). 1st = lime/forest emphasis, 2nd = mint, 3rd = line/white, each
  with a visible “1st/2nd/3rd” label. The signed-in student's row gets lime-soft background, ring and a
  “You” chip.
- **States:** unconfigured → calm setup card; no classrooms → “No class yet” + 44px “Go to Home” link;
  per-class empty → neutral “No ranking is available for this class right now.”; loading skeleton;
  error boundary with “Try again”.
- **Honest limitation copy:** when the student is not in the returned top 10 →
  “You are not in this class's top 10 yet. Only the top 10 are listed.” (no invented rank/XP).
  When any matching name is present →
  “Highlighted rows match your display name — if a classmate shares your name, both are highlighted.”
  Duplicate class names → “Two of your classes share the same name, so their rows are shown in a single list.”
- Sections sorted deterministically (name, then class id) because the loader has no `ORDER BY`.
- No tables (flex rows), no fixed widths, names wrap (`min-w-0` + `break-words`), decorative elements
  `aria-hidden`, rank announced via `sr-only`.

---

## 4. Query / RPC integration (no duplication)

- Page calls **`requireRole("student")`** then **`loadStudentLeaderboardView()`** — the existing Phase B
  query layer; no direct `class_top10` call and no duplicated SQL.
- `loadStudentLeaderboardView()` (queries.ts:263–294) returns
  `{status:"unconfigured"} | {status:"ok"; rows: (ClassTop10Row & {classroomName})[]; classrooms: {id,name}[]}`;
  it issues **one `class_top10` RPC per classroom membership** and flattens the results; the page groups
  rows back per class and renders them verbatim.
- `class_top10(uuid)` (migration 016 L999–1035): `stable security definer`, `search_path = public, pg_temp`,
  member-or-owning-teacher gate (0 rows otherwise), assessment-XP-only eligibility with
  `joined_at`/`assigned_at` bounds and the single-classroom rule, non-submitters included at 0, deterministic
  ordering, `LIMIT 10`. Returns only `(rank bigint, display_name text, class_xp bigint)`.
- Live ACL: `authenticated` + `service_role` execute; **anon denied**. The production build exercised the
  real HTTP path (supabase-js → PostgREST → RPC) — not just psql role simulation.

---

## 5. Security review

| Item | Verdict | Evidence |
|---|---|---|
| Only sanctioned fields rendered | **PASS** | rank / display_name / class_xp + own profile xp/level; no ids, emails, xp_transactions, submissions, other classrooms |
| Own-row read scoped by session | **PASS** | profiles select `.eq("id", user.id)` (RLS self-only) |
| No client-supplied student id / XP trusted | **PASS** | no form input on the page; ranks/XP come from the RPC response |
| Unrelated classroom denied | **PASS** | `class_top10` returns 0 rows for non-members; random classroom id → 0 rows (backend, psql) |
| Teacher cannot use the student route | **PASS (live)** | teacher visit → redirected to `/teacher` |
| Anonymous visitor redirected | **PASS (live)** | `/student/leaderboards` → 307 → `/login` |
| No DB writes / no XP mutation | **PASS** | page is read-only; no client mutations |
| RLS/RPC protections preserved | **PASS** | no migration, grant, policy or function change in Phase E |
| No caching across users | **PASS** | `export const dynamic = "force-dynamic"` |

---

## 6. Functional test results (real local data, production build served with local env)

Fixtures: classroom “Grade 8 Science — Ecosystems”; Amina (22 XP), Omar (0 XP), Lina (no class); teacher Ms. Layla.

| # | Test | Result |
|---|---|---|
| 1 | Student with classroom + leaderboard data | **PASS** — Amina: one class section, 2 rows, rank 1 Amina 22 XP (`You` on her row), rank 2 Omar 0 XP |
| 2 | Student in multiple eligible classrooms | **NOT RUN — fixtures have a single classroom.** The page groups per class and the loader loops memberships, but no multi-class fixture exists; changing fixtures was prohibited |
| 3 | Student with no eligible classrooms | **PASS** — Lina: “No class yet”, 0 rows, no crash |
| 4 | Student cannot access unrelated classroom rankings | **PASS (backend)** — RPC returns 0 rows for non-members/random ids; the page never accepts a classroom id from the client |
| 5 | Teacher cannot access student route | **PASS (live)** — `→ /teacher` |
| 6 | Unauthenticated visitor | **PASS (live)** — `→ /login` (307) |
| 7 | Current student's displayed XP/rank match authorized response | **PASS** — Amina row `22` / rank 1 and Omar row `0` / rank 2 match `class_top10` output; Omar's view highlights Omar's row, Amina's highlights Amina's; own-card total XP matches `profiles.xp` (22 / 0) |

---

## 7. Responsive verification (production build, screenshots)

| Width | Overflow X | Rows | You badge | Caveat | Headings |
|---|---|---|---|---|---|
| 390 | **0** | 2 | 1 (Amina) | present | `H1 Leaderboards` + `H2 Grade 8 Science — Ecosystems` |
| 768 | **0** | 2 | 1 | present | same |
| 1024 | **0** | 2 | 1 | present | same |
| 1440 | **0** | 2 | 1 | present | same |

Screenshots (exact paths):
- `docs/ui-redesign/impl/student-leaderboards/amina-final-1440.png`
- `docs/ui-redesign/impl/student-leaderboards/amina-final-1024.png`
- `docs/ui-redesign/impl/student-leaderboards/amina-final-768.png`
- `docs/ui-redesign/impl/student-leaderboards/amina-final-390.png`
- `docs/ui-redesign/impl/student-leaderboards/omar-final-1440.png`
- `docs/ui-redesign/impl/student-leaderboards/lina-empty-final-1440.png`

Long names wrap (flex, no fixed width); rows are non-interactive so no touch-target risk; only interactive
controls are the “Go to Home” link (44px `nb-btn`) and the error boundary button (`min-h-11`).

---

## 8. QA review and corrections applied

QA verdict after the first implementation round: **23 PASS / 5 FAIL / 3 NOT VERIFIED**. All five failures were
fixed in `page.tsx` and re-verified:

| QA finding | Fix | Re-verified |
|---|---|---|
| Contrast: `ink-muted` below AA on the gradient and 10px XP labels | page-level copy/notes/meta and every 10px XP label moved to `ink-soft` (remaining `ink-muted` instances are inside white `nb-card` surfaces) | **PASS** |
| False “You” when a namesake is in the top 10 but the viewer is not | one persistent caveat whenever a name match exists (“Highlighted rows match your display name…”) | **PASS** (caveat present live) |
| Misleading empty copy (“no XP awarded yet” on RPC error) | neutral local string “No ranking is available for this class right now.”; query constant no longer used | **PASS** |
| Non-deterministic class order | sections sorted by name then class id | **PASS** |
| Same-name classes merge | page-level note when duplicate class names exist; React keys include row index | **PASS (interim)** |

QA's “NOT VERIFIED” items were closed by the Lead: teacher redirect **verified live**, authenticated
visual/responsive pass **done** (screenshots above), `globals.css` attribution was outside Phase E scope
(no leaderboard selectors added).

---

## 9. Engineering checks (executed)

| Check | Result |
|---|---|
| `npx tsc --noEmit` | **PASS** (exit 0) |
| `npx eslint src/app/student/leaderboards` | **PASS** (exit 0, 0 warnings) |
| `npm run build` | **PASS** — `Compiled successfully` (run twice: default and with local env inlined for the verification server) |
| `npm run check:ai` | **PASS** |
| `npm run check:world` | **PASS** |
| `git diff --check` | **clean** |

---

## 10. Known limitations (backend contract gaps — none introduced by Phase E)

1. **Own rank outside the top 10 is unknown** (`class_top10` is `LIMIT 10`, no “my rank” surface). UI states this explicitly instead of inventing a rank.
2. **Highlight is display-name based** — `class_top10` returns no student id. Duplicate names are legal, so a namesake could be highlighted; the UI now discloses this on every matching list. An exact fix needs an opaque `is_self`/row-id field (backend change).
3. **Same-name classrooms merge** — loader rows carry only `classroomName`, not classroom id; UI discloses the merge. A robust fix needs `classroom_id` per row (query-layer change).
4. **Per-class RPC errors are swallowed** by `loadStudentLeaderboardView` (`data ?? []`, no error variant), so the page cannot distinguish “error” from “empty”; copy is neutral. Fix needs a status in the query layer.
5. **Section order** was non-deterministic (no `ORDER BY` in the memberships query); fixed page-side by sorting. Query-layer `ORDER BY` would be cleaner.
6. **Class XP = assessment XP only** (competition awards are not in `xp_transactions`), so competition XP does not appear in class rankings. Matches the product wording “graded work”, but is a product decision to confirm.
7. **`class_xp` ≠ `profiles.xp`** in general (eligibility excludes pre-join/pre-assignment XP and multi-class-assigned lessons); the page shows both and explains the difference.
8. **Non-submitters are ranked at 0** (LEFT JOIN), so a low rank does not imply failure.
9. **Multi-classroom student state not demonstrable** with current fixtures (single classroom); test #2 marked NOT RUN rather than faked.
10. `git status` shows `?? src/app/student/leaderboards/` (new directory) alongside the pre-existing 86+ work entries — nothing staged or committed.

---

## 11. Discovered defects requiring separate approval (not implemented)

| # | Defect | Impact | Suggested fix |
|---|---|---|---|
| D2 | No `is_self`/row identity in `class_top10` | Name collision can visually attribute another student's row | Add opaque `is_self boolean` (or `student_id` gated to self) to the RPC return |
| D3 | Loader rows lack `classroom_id` | Same-name classes merge | Return `classroom_id` per row and group by id |
| D4 | No error status in `LeaderboardView` | Empty vs failure indistinguishable | Add `{status:"error"}` or per-class status |
| D5 | No `ORDER BY` in memberships query | Section order nondeterministic | Add explicit ordering in the loader |

These are Phase B/DB contract changes and are explicitly **not** part of Phase E.

---

## 12. Environment boundaries

- Local Supabase stack only (`127.0.0.1:54321/54322`); no remote/staging/production access, no `supabase link`.
- Verification used a **production build with the local env injected into the process only**, served on `localhost:3001`; `.env.local` was never edited (the default `npm run dev` on `:3000` — remote env — was restored afterwards).
- `.next` was regenerated (generated artifact; it now inlines the local publishable key). Nothing else in the working tree changed besides the three route files.
- **No migrations** (still 18), **no database writes**, **no fixture changes**, **no new dependencies**, **no commits/pushes/deploys**.
- Existing 86+ uncommitted work entries preserved untouched.

---

## 13. Definition of done

The leaderboard is implemented at `/student/leaderboards`, wired exclusively to the existing authorized query
layer and `class_top10`, verified with real local data at 390/768/1024/1440 in a production build, reviewed
independently for privacy/authorization, and documented with evidence above. **Stopped after Phase E — Phase F
not started.**
