# Phase F — Final Competitions QA & Acceptance Report

**Date:** 2026-11-17 · **Branch:** `ui/brainly-v2` · **HEAD:** `7b0b9c2` (unchanged) · **Environment:** local Supabase stack only

---

## 1. Executive verdict

**PASS WITH LIMITATIONS**

The complete Competitions system (Phases A–E) is implemented, connected, and independently verified:
authorization is enforced at route/action/RPC/RLS layers, live database invariants hold, the repaired
winner logic behaves correctly, competition XP stays out of the assessment ledger, and all regression
checks pass. Remaining items are the already-documented Phase E contract limitations (D1–D5) plus two
fixture-bound tests that cannot be run without adding data (multi-classroom student, second teacher).
**No blocking defect was found. No production/source/migration/DB change was made in Phase F.**

| Area | Verdict |
|---|---|
| Authentication & authorization | **PASS** |
| Competition lifecycle (current state) | **PASS** (live mutation re-run intentionally not performed) |
| XP & marks integrity | **PASS** |
| Student & teacher UI | **PASS** (with documented limitations) |
| Database & security invariants | **PASS** |
| Regression checks | **PASS** |
| Unverified / not runnable cases | 4 (documented in §11) |

---

## 2. Agent Teams participation

Agent Teams was enabled. The roster was already at capacity, so **inactive teammates were reused** (disclosed, not disguised as fresh spawns). Write scopes: read-only for all three agents; the Lead alone wrote this report.

| Role | Teammate | What it verified | Outcome |
|---|---|---|---|
| Lead Coordinator | `lead` | Pre-flight audit, task split, anonymous HTTP matrix, own DB invariant queries, regression checks (tsc/eslint/check:ai/check:world/build/diff), environment restoration, report | — |
| Backend / Security Investigator | `agent-backend` | Auth code paths, 7 actions, RPC ACLs, cross-tenant RLS simulation, XP/marks integrity, live invariants | **No blocking defects**; 5 non-blocking notes |
| Student / Teacher UX QA | `agent-teacher` | Live teacher studio/competitions, student competitions + leaderboards for 3 students, anon/teacher redirects, empty states, screenshots at 1440/390, console errors | **PASS**; 0 console errors |
| Independent QA Engineer | `agent-qa` | Independent re-query of all DB claims, code review, anonymous HTTP, regression risk, D1–D5 persistence | **PASS**, 0 blockers, 3 P3 hardening notes |

---

## 3. Files inspected and changed

**Changed in Phase F: none (source, migrations, DB, env, package files).**

Created evidence/report only:
| Path | Type |
|---|---|
| `docs/competitions/PHASE_F_FINAL_QA_REPORT.md` | this report (Lead) |
| `docs/ui-redesign/impl/phase-f/` | UX QA evidence: 18 screenshots + `live-observations.json` |

**Inspected (read-only):** `src/lib/auth/require-role.ts`, `action-role.ts`, `src/app/student/layout.tsx`,
`src/app/teacher/layout.tsx` + teacher pages, all 7 actions in `src/app/actions/competitions.ts`,
`src/lib/competitions/{queries,contract}.ts`, `src/app/student/competitions/page.tsx`,
`src/app/student/leaderboards/{page,loading,error}.tsx`,
`src/app/teacher/classrooms/[classroomId]/competitions/page.tsx`,
migrations `202611010016…`, `…017…`, `…018…`, plus the five existing competition reports.

---

## 4. Authentication and authorization results

### Live HTTP (local production build on `:3001`)

| Request | Result |
|---|---|
| `GET /student/competitions` (anon) | **307 → /login** — body free of `Ecosystem sprint`, `Amina/Omar`, `@` emails |
| `GET /student/leaderboards` (anon) | **307 → /login** |
| `GET /student` (anon) | **307 → /login** |
| `GET /teacher` (anon) | **307 → /login** |
| `GET /teacher/classrooms/<id>/competitions` (anon) | **307 → /login** |
| `GET /teacher/analytics` (anon) | **307 → /login** |
| `GET /` and `/login` | 200 |
| Teacher → `/student/competitions` | **redirected to `/teacher`** (live, UX agent) |
| Teacher → `/student/leaderboards` | **redirected to `/teacher`** (live, UX agent) |
| Console errors during the whole UX run | **none** (`errors: []`) |

### Code-level (all `PROVEN` by both investigators)

- `requireRole` re-reads the session user + DB role on every page; `requireActionRole` re-checks on every mutation; identity comes only from `auth.getUser()`.
- All **7** competition actions call `requireActionRole("teacher")` **and** an explicit `ownsClassroom(...)` check before the RPC (actions/competitions.ts 103-104, 155-156, 186-187, 212-213, 238-239, 261-262, 294-295).
- Student pages pass **no client ids**; results are explicitly filtered to `student_id = auth.uid()` and the active revision; awards filtered to non-voided.
- No client-supplied identity, XP, ranking, winner flag or competition status is trusted — those are computed/enforced by the database; draft reward values are validated configuration inputs (zod + DB ranges, immutable after publish).
- **RPC ACLs (live catalog):** all 11 client-callable functions `authenticated=true / anon=false`, `SECURITY DEFINER`, pinned `search_path`; internal helpers (`materialize_competition_source`, `build_from_materialized`, `ratio_*`) **not executable by authenticated**; live anon call → `permission denied`.
- **Cross-tenant (RLS simulation, rolled back):** non-member student → 0 competitions/results/awards; non-owner authenticated identity → 0 rows; `class_students` → “not authorized for this classroom”; owning teacher sees only their class. Students cannot read revisions/history tables at all.

**Not runnable live:** cross-**teacher** UI/action test — only one teacher fixture exists; creating fixtures was out of scope. DB-level non-owner behaviour and the 018 harness rejection evidence are recorded instead.

---

## 5. Competition lifecycle results

Phase F is a verification phase and did not perform mutating lifecycle operations. Current authoritative state and prior evidence:

| Lifecycle step | Evidence |
|---|---|
| Draft creation/edit/publish/close | Phase C live E2E (integration report §16.2): create → publish → close, with results built |
| Repair of already-closed revision | Migration 018 live repair (§8 of `MIGRATION_018_ACCEPTANCE_REPORT.md`): revision 2 created, revision 1 archived, awards re-issued |
| Results visibility | Live: teacher Competitions page shows **CLOSED**, **revision 2**, **“Results · 2 participants”**, Amina 9/10 · 90 %, Omar 6/10 · 60 %, both winner; students each see their own card |
| Marks approval | Live: Amina marks **10 approved** on revision 2 (`results_revision = 2`); the revision-1 marks award is voided |
| XP award eligibility | Live: **“Rewards unlocked”** (scheduled close time passed); 5 active revision-2 awards |
| Repeated award idempotency | Evidence: 018 report §8 (two calls → still 5 active); integration report §16.2 (second click → 0 rows); partial unique index verified live |
| Recalculation safeguards | UI control present with required reason; the RPC refuses while active awards exist and returns `unchanged` when the fingerprint is identical (migration 016/018 code; verified in their harnesses) |

No new competition was created and no fixture was modified during Phase F.

---

## 6. XP and marks integrity results

| Invariant | Result |
|---|---|
| Competition XP separate from assessment XP | **PASS** — `xp_transactions` has 1 row / 22 XP, **0 rows reference the competition**; competition awards exist only in `competition_awards` |
| `profiles.xp` not modified by competition awards | **PASS** — Amina 22, Omar/Lina/Ms. Layla 0; `profiles.xp == sum(xp_transactions)` for every profile (0 mismatches) |
| Voided awards not treated as active | **PASS** — 5 active (all `results_revision = 2`), 4 voided (all revision 1, reasons retained) |
| Winner flags/rankings match corrected 018 semantics | **PASS** — active revision 2: Amina ord 1 9/10 `true`, Omar ord 2 6/10 `true`; `winner_count_actual = 2`; revision 1 preserved with the old flags and `superseded_by = 2` |
| Repeated award operations idempotent | **PASS** — partial unique index `competition_awards_active_key` + `ON CONFLICT … DO NOTHING`; live duplicate-active count **0** |
| Marks and XP awards independent | **PASS** — marks row is revision-scoped with `is_winner` copied from the snapshot and amount capped at `marks_reward`; XP award amounts 25/5 match config |
| No duplicate active awards | **PASS** — 0 groups by `(competition, student, kind)` |

---

## 7. Student and teacher UI results (live, real local data)

| View | Observation | Verdict |
|---|---|---|
| Teacher → classroom Competitions | “Ecosystem sprint A”, **CLOSED**, **revision 2**, Results · 2 participants, Amina 9/10 · 90 %, Omar 6/10 · 60 %, both winner, marks 10 approved, “Rewards unlocked”, Award XP + Recalculate controls present | **PASS** |
| Student competitions — Amina | one card, **COMPLETED**, **Rank 1 · 9/10 · 90 %**, rewards (winner +25 XP, participation +5 XP, 10 marks), “You” marker | **PASS** |
| Student competitions — Omar | one card, **COMPLETED**, **Winner · 6/10 · 60 %**, rewards (winner +25 XP, participation +5 XP) | **PASS** |
| Student leaderboards — Amina | one class section, rank 1 Amina 22 XP, rank 2 Omar 0 XP, own row highlighted, display-name caveat shown | **PASS** |
| Student leaderboards — Omar | same list, Omar's row highlighted as “You” | **PASS** |
| Lina — competitions | “No competitions yet” empty state | **PASS** |
| Lina — leaderboards | “No class yet” empty state | **PASS** |
| Privacy | no other student's private rows/emails/ids rendered on student pages | **PASS** |
| Responsive | UX agent screenshots at **1440 and 390** for every view; Phase E additionally verified **768 and 1024** with `overflowX = 0` at all four widths | **PASS** (768/1024 carried from Phase E evidence) |

Screenshots (exact paths, `docs/ui-redesign/impl/phase-f/`):
`teacher-studio-1440.png`, `teacher-studio-390.png`, `teacher-competitions-1440.png`, `teacher-competitions-390.png`,
`amina-competitions-1440.png`, `amina-competitions-390.png`, `amina-leaderboards-1440.png`, `amina-leaderboards-390.png`,
`omar-competitions-1440.png`, `omar-competitions-390.png`, `omar-leaderboards-1440.png`, `omar-leaderboards-390.png`,
`lina-competitions-1440.png`, `lina-competitions-390.png`, `lina-leaderboards-1440.png`, `lina-leaderboards-390.png`,
`auth-anon-teacher-1440.png`, `auth-teacher-student-competitions-1440.png`, plus `live-observations.json`.
Phase E screenshots: `docs/ui-redesign/impl/student-leaderboards/*final*.png`.

---

## 8. Database and security invariants (independently queried twice)

| Check | Value | Verdict |
|---|---|---|
| Migrations applied | **18** (latest `202611010018`) | PASS |
| Competitions | 1 — “Ecosystem sprint A”, `closed`, `active_revision = 2`, `winner_count = 3` | PASS |
| Revisions | 2 — rev 1 complete / superseded by 2; rev 2 complete, `participant_count 2`, `winner_count_actual 2` | PASS |
| Result rows | 4 — rev 1 (Amina 9/10 false, Omar 6/10 true), rev 2 (both true) | PASS |
| History rows | 2 (rev 1 archived with reason “fix missing ratio_gt in winner predicate”) | PASS |
| Awards | 5 active (all revision 2: winner 25 ×2, participation 5 ×2, marks 10), 4 voided (revision 1) | PASS |
| Duplicate active awards | **0** | PASS |
| Active awards on revision 1 | **0** | PASS |
| XP ledger | 1 row / 22 XP; 0 competition references; `profiles.xp == ledger` per profile | PASS |
| Unapproved marks | none — only the revision-2 approved marks award is active, capped by `marks_reward` | PASS |
| Unauthorized data exposure | none found in code/RLS/live checks | PASS |
| Fixture changes during Phase F | none (all rows ≤ 2026-11-15; no row from 2026-11-17) | PASS |

---

## 9. Regression check results

| Check | Result |
|---|---|
| `npx tsc --noEmit` | **PASS** (exit 0) — Lead and independent QA |
| `npx eslint src/app/student/leaderboards src/app/actions/competitions.ts src/lib/competitions` | **PASS** (exit 0) |
| `npm run build` (production, local env inlined for the verification server) | **PASS** — `Compiled successfully`; `/student/competitions`, `/student/leaderboards`, `/_not-found` routes emitted |
| `npm run check:ai` | **PASS** |
| `npm run check:world` | **PASS** |
| `git diff --check` | **clean** |
| `check:live` / `check:smoke` | **NOT RUN** — require a paid external API / service-role key (not authorised) |

---

## 10. Test evidence

- Lead anonymous HTTP matrix: all six protected routes 307 → `/login`; redirect bodies contain no competition data, names, or emails.
- Backend investigator: catalog ACLs, live invariants, cross-tenant RLS simulations (rolled back) — no blocking defects; 5 non-blocking notes.
- Independent QA: independently re-queried every DB invariant — matched the investigator exactly; `HEAD 7b0b9c2`, zero commits on 2026-11-17, no staged changes, no source mtime after the Phase E report; 3 P3 hardening notes.
- UX QA: live logins for teacher/Amina/Omar/Lina, 18 screenshots, 0 console errors, `live-observations.json` with per-route text assertions.

---

## 11. Known limitations and unverified cases

**Documented, intentionally not changed (D1–D5):**
1. **D1** — own rank outside the top 10 is unknown (`class_top10` is `LIMIT 10`); UI states this and never invents a rank.
2. **D2** — leaderboard highlight is display-name based (no `is_self`/student id in the RPC); caveat disclosed.
3. **D3** — leaderboard rows carry `classroomName`, not `classroom_id`; same-name classes merge and are disclosed.
4. **D4** — per-class RPC errors are swallowed by the loader; empty copy is neutral.
5. **D5** — memberships query has no `ORDER BY`; the page sorts deterministically.

**Other documented behaviour:** competition XP is separate from class assessment XP and `profiles.xp`; non-submitters may rank with zero XP; `class_xp` can differ from `profiles.xp`; the competitions page shows a participant's competition snapshot rank (authoritative) — not a class top-10 rank.

**Unverified / not runnable in Phase F:**
1. **Multi-classroom student** leaderboard — no such fixture exists; creating one is a fixture change (prohibited).
2. **Cross-teacher** live UI/action test — only one teacher fixture exists; DB-level non-owner behaviour verified instead.
3. **Mutating lifecycle re-run** (create/publish/close/award/repair) — Phase F is read-only by instruction; Phase C/018 live evidence is cited, not re-executed.
4. **check:live / check:smoke** — paid API / service-role key.

**P3 hardening notes (non-blocking, not implemented):** (a) `updateCompetitionDraft` invalid-parse path uses raw `formData.get("classroomId")` in the redirect; (b) app-level ownership check is classroom-scoped while the DB enforces competition↔classroom; (c) the student awards read relies on RLS without an explicit `student_id` filter.

---

## 12. Environment and Git confirmation

- **No prohibited operations:** no migrations (still 18 files / 18 DB rows), no schema/RLS/RPC changes, no fixture or destructive DB writes, no `.env` edits, no remote/staging/production access, no new dependencies, no paid services, no commit/stage/push/deploy.
- Branch `ui/brainly-v2`, **HEAD `7b0b9c2`** unchanged; **0 staged entries**; porcelain shows **89 entries** (70 untracked, 19 modified) — all pre-existing uncommitted phase work plus the new Phase F evidence directory; **no source file changed in Phase F**.
- Verification ran against the local stack only (`127.0.0.1:54321/54322`); the local production build on `:3001` was rebuilt with the local env injected into the process, and the default `:3000` dev server (`.env.local`) was restored afterwards.
- Stopped after Phase F: **AI Agent & Learning System plan not started**, no commit/push, awaiting approval for any Git checkpoint operation.
