# Competitions Application Integration Report

**Branch:** `ui/brainly-v2` · **Local only** · No remote Supabase, no commit/push/deploy
**Database prerequisites:** migration 016 (PASS WITH LIMITATIONS) · migration 017 (PASS 20/20)

Status is maintained as phases complete.

| Phase | Status |
|---|---|
| B — Secure server integration | **PASS** (static + build). Runtime app-level tests **NOT RUN** (see §9) |
| C — Teacher competitions UI | **PASS** — implemented + live E2E against the local stack (§16) |
| D — Student competitions UI | **PASS** (static + live E2E on local stack) |
| E — Leaderboard & XP UI | NOT STARTED |
| F — Integration QA | PARTIAL (typecheck/lint/build only; migration 018 repair verified separately) |

---

## 1. Initial repository findings

| Area | Finding |
|---|---|
| Supabase access | `src/lib/supabase/server.ts` → `createSupabaseServerClient()` (user-scoped, cookie session, **no service role**) |
| Role gates | `requireRole()` for pages; `requireActionRole()` for every mutation |
| Action conventions | `"use server"`, zod validation, `revalidatePath`, `redirect(...?error=|notice=)` |
| DB contract | 9 callable RPCs from migration 016 + `class_students` from 017; all `SECURITY DEFINER`, `search_path=public, pg_temp`, granted to `authenticated` only |
| Generated types | none in repo (project uses narrow local types + casts) |
| Placeholders | `/student/competitions` (28 L), `/student/leaderboards` (57 L), `/student/shop` (20 L, untouched) |
| Teacher UI | `src/app/teacher/classrooms/[classroomId]/page.tsx` (analytics/lessons/practice) — no competitions section |
| Known blocker resolved | teacher student names needed `class_students` (migration 017) |
| Pre-existing uncommitted changes | `.gitignore`, `docs/SMOKE_TEST_REPORT.md`, `package.json`, `package-lock.json`, `src/app/student/layout.tsx`, `src/components/student-nav.tsx`, two `src/features/*` files, untracked docs — **preserved, not staged, not reverted** |

---

## 2. Database function contracts used (Phase B)

| RPC | Parameter names called from the app |
|---|---|
| `create_competition_draft` | `p_classroom_id, p_assessment_id, p_title, p_opens_at, p_closes_at, p_xp_reward, p_participation_xp, p_marks_reward, p_winner_count` |
| `update_competition_draft` | `p_competition_id, p_title, p_opens_at, p_closes_at, p_xp_reward, p_participation_xp, p_marks_reward, p_winner_count` |
| `publish_competition` | `p_competition_id` |
| `close_competition` | `p_competition_id, p_reason` |
| `rebuild_competition_results` | `p_competition_id, p_reason` |
| `award_competition_xp` | `p_competition_id` |
| `approve_competition_marks` | `p_competition_id, p_student_id, p_amount` |
| `class_top10` | `p_classroom_id` |
| `class_students` | `p_classroom_id` |

Verified against the live local catalog (`pg_get_function_identity_arguments`): **all names match exactly**.

---

## 3. Files created and modified (Phase B)

### Created
| File | Purpose |
|---|---|
| `src/lib/competitions/contract.ts` | Narrow typed contracts, RPC name map, `competitionErrorMessage()` DB-error → safe-message mapper |
| `src/lib/competitions/queries.ts` | Server read layer: teacher competitions view, student competitions view, student leaderboard view |
| `src/app/actions/competitions.ts` | Zod-validated server actions (create, update draft, publish, close, rebuild, award XP, approve marks) |

### Modified
| File | Change |
|---|---|
| `src/app/student/buddy/page.tsx` | **Bug fix only**: 8 invalid DOM attributes (`stroke-width`, `stroke-linecap`, `stroke-linejoin`) → camelCase React props (removes the React console warnings) |

No other file touched. Migrations 001–017 untouched.

---

## 4. Server-side architecture

```
server component
   └─ requireRole("student"|"teacher")            (page gate)
        └─ src/lib/competitions/queries.ts        (read layer, user-scoped client)
               └─ supabase.from(...) + RLS        (database is the authority)

<Form action={serverAction}>
   └─ src/app/actions/competitions.ts
        ├─ requireActionRole("teacher")           (identity + role, re-checked)
        ├─ zod validation                         (shape, uuid, ranges, dates)
        ├─ explicit classroom-ownership check     (defence in depth)
        ├─ supabase.rpc("<verified RPC>", { p_* }) (user-scoped client, no service role)
        └─ competitionErrorMessage()              (never echoes raw SQL)
```

Rules upheld in code:
- identity only from the session; **no client-supplied user/teacher id** is trusted;
- `studentId` from a form is used **only to address a row**; the database verifies snapshot membership;
- no competition status, XP amount, or ranking is accepted from the client;
- no direct table writes from the client or from actions (all mutations go through RPCs);
- `profiles.xp` is never written by application code.

---

## 5. Teacher features implemented (backend only, Phase B)

Available as server actions with validation + authorization: create draft, update draft, publish, close (optional reason), recalculate results (reason ≥ 5), award competition XP, approve marks. UI wiring is Phase C.

---

## 6. Student features implemented

Backend read layer only: available competitions (published/closed in the student's classrooms), own result row of the active revision, own non-voided awards. UI wiring is Phase D. RLS guarantees no other student's rows are returned.

---

## 7. Leaderboard implementation

`loadStudentLeaderboardView()` calls `class_top10` once per classroom the student belongs to and returns only `rank`, `display_name`, `class_xp` (+ the classroom name for display). No profile or `xp_transactions` query is used, no ranking is computed in the app.

---

## 8. XP integration

- Competition XP comes **only** from `award_competition_xp`; the app never updates `profiles.xp` or inserts into `xp_transactions`.
- Idempotency is the database's: second call inserts nothing new (`inserted=false`).
- Awards stay locked until the **scheduled** `closes_at`, even after an early close — the UI copy for this is already in the error map.
- Competition XP is read separately from `competition_awards`, so it can be displayed distinctly from assessment XP.

---

## 9. Authorization and security test results

| Test | Result | Notes |
|---|---|---|
| RPC parameter names match live DB | **PASS** | 13/13 parameter names verified against `pg_get_function_identity_arguments` |
| DB error → safe message coverage (callable functions only) | **PASS** | **43/43** distinct `raise exception` messages from the 9 callable RPCs + `class_students` are mapped; unmapped internal/trigger messages fall back to a generic message (never echoed raw) |
| `requireActionRole("teacher")` on every mutation | **PASS (static)** | code review of all 7 actions |
| Explicit classroom ownership check before each RPC | **PASS (static)** | `ownsClassroom()` used in every action |
| No service-role usage anywhere | **PASS (static)** | only `createSupabaseServerClient()` |
| No direct table writes / no `profiles.xp` writes | **PASS (static)** | all mutations are RPC calls |
| Runtime action authorization (anon/student/other-teacher) | **NOT RUN** | no configured app environment and no permitted credentials for a live HTTP test; equivalent authorization was verified **at the database level** in migrations 016 (60/60) and 017 (20/20) |
| Cross-classroom isolation (runtime) | **NOT RUN** | same reason; DB-level verified (016 S2/S5, 017 S2/S3) |
| Award idempotency (runtime) | **NOT RUN** | DB-level verified in migration 016 (re-award → `inserted=false`) |

---

## 10. Responsive QA

**NOT RUN** — no UI added in Phase B. Deferred to Phase F after Phases C–E.

---

## 11. Project check results

| Check | Result |
|---|---|
| `npx tsc --noEmit` | **PASS** (exit 0) |
| `npx eslint src/lib/competitions src/app/actions/competitions.ts src/app/student/buddy/page.tsx` | **PASS** (0 errors, 0 warnings) |
| `npm run build` | **PASS** (`Compiled successfully`) |
| `npm run check:ai` | **NOT RUN** in this phase (unchanged by Phase B; previously PASS) |
| `npm run check:world` | **NOT RUN** in this phase (unchanged; previously PASS) |
| `npm run check:smoke` | **NOT RUN** — needs a service-role key (prohibited) |
| `npm run check:live` | **NOT RUN** — would call a paid external provider (prohibited) |

---

## 12. Known limitations

1. Runtime (HTTP/RSC) authorization tests are not executed in this environment; they are covered at the database layer and must be re-run once a configured local app environment exists.
2. `class_students` is called once per classroom in the teacher view; fine at classroom scale, no pagination.
3. Leaderboard view issues one `class_top10` call per classroom membership (sequential); acceptable for typical student membership counts.
4. Teacher results show only students present in the active revision snapshot (by design of migration 016).
5. No UI for voiding awards or deleting drafts (not required; competition deletion/void is unsupported by the contract).
6. `package.json` / `package-lock.json` still carry the `supabase` CLI dependency from earlier local work — pre-existing, pending your decision, untouched here.

---

## 13. Features intentionally not implemented

- Competitions UI (Phase C/D/E — awaiting approval between phases).
- Leaderboard UI (Phase E).
- Shop (out of scope).
- Any change to migrations 001–017, RLS, auth, landing page, unrelated features.

---

## 14. Recommended next steps

1. Approve **Phase C** (teacher competitions UI at `/teacher/classrooms/[classroomId]/competitions`).
2. Then **Phase D** (student views), **Phase E** (leaderboard + XP display), **Phase F** (full QA incl. responsive + all checks).
3. Provide a configured local app environment (`.env.local` pointing at the local stack) if you want the runtime authorization matrix executed end-to-end.


---

## 15. Phase C — Teacher competitions UI

**Status: IMPLEMENTED · static checks PASS · live E2E NOT RUN (environment mismatch — see §15.3)**

### 15.1 Files created / modified

| File | Type | Purpose |
|---|---|---|
| `src/app/teacher/classrooms/[classroomId]/competitions/page.tsx` | **created** | Server component: list, create form, draft edit, publish, close-with-reason, results table with participant names (via `class_students`), approve marks, award XP, recalculate results |
| `src/app/teacher/classrooms/[classroomId]/page.tsx` | modified | added `next/link` import + a **Competitions** link into the sub-route (no other change) |

No other file touched; no migrations, DB, or auth changes; no new dependency.

### 15.2 What the page does

- Uses only Phase B: `loadTeacherCompetitionsView()` for reads and the seven `src/app/actions/competitions.ts` server actions for writes.
- `requireRole("teacher")` on the page; every action re-checks role + classroom ownership.
- Drafts: free editing of title/dates/rewards; Publish button.
- Published: close form (reason optional; the database demands ≥10 chars **only** for an early close).
- Closed: participants table (rank, name, score/percentage, marks), winner chip, per-student marks approval capped at the configured maximum, "Award competition XP" (disabled while rewards are locked or when there are no participants), and a reason-required "Recalculate results" (returns `unchanged` when source data is identical).
- Awards panel lists active awards and explains the void-before-recalculate rule.
- Empty states for: no eligible published challenge, no competitions, no eligible submissions.
- Design: white cards, lime primary buttons, forest/mint accents, `nb-*` primitives; responsive single-column at 390.

### 15.3 Live E2E — NOT RUN (genuine environment blocker)

Evidence gathered while attempting the UI walkthrough:

| Observation | Meaning |
|---|---|
| App login as `teacher@test.com` succeeds, header shows **"teacher"** as the display name | the app's Supabase session belongs to a user whose profile is **not** the one in the local database we migrated (seeded display name is "Ms. Layla") |
| `/teacher/classrooms/7e00…/competitions` renders the **"You do not have access to this classroom."** branch | `loadTeacherCompetitionsView` → `teacherOwnsClassroom()` found no classroom row in the app's database |
| Same query simulated **in the migrated local DB** (`set role authenticated` + `request.jwt.claims`) returns the classroom row and `class_students` returns Amina + Omar | the SQL/RLS/RPC layer is correct; the **app is pointed at a different database** |
| No form was rendered, therefore **no submit ever happened** | no data was written to whatever environment `.env.local` targets |

**Conclusion:** `.env.local` points to a different Supabase instance than the local stack where migrations 001–017 are applied. Repointing it is out of scope for this task ("do not modify environment files"), so the browser-level walkthrough is marked **NOT RUN** rather than claimed.

**To unblock (needs your decision):**
1. Point `.env.local` at the local stack (54321) and restart `npm run dev`; or
2. Authorise a throwaway dev-server run with local-stack env values injected into the process only (no file edits, no secrets printed); or
3. Confirm the app should be validated against that other instance (then migrations 016/017 must be applied there first — a separate, explicitly approved step).

### 15.4 Checks actually executed

| Check | Result |
|---|---|
| `npx tsc --noEmit` | **PASS** (exit 0) |
| `npx eslint src/app/teacher/classrooms` | **PASS** (0 errors, 0 warnings) |
| `npm run build` | **PASS** — `Compiled successfully` |
| Live 1440 walkthrough (create → publish → close → results → award → marks) | **NOT RUN** (see §15.3) |
| Live 390 walkthrough + overflow | **NOT RUN** (same) |

### 15.5 Phase C limitations

1. Live UI verification blocked by the environment mismatch above; the forbidden-state render is the only captured screenshot (`docs/ui-redesign/impl/teacher-competitions/competitions-1440-forbidden-envmismatch.png`).
2. Marks approval is per-student and one-shot (re-approval requires voiding, which this UI deliberately does not expose).
3. Award button is disabled until the **scheduled** `closes_at`, matching the database rule, so an early-closed competition shows results but no awards yet.
4. No pagination (classroom-scale data).

### 15.6 Next step

Awaiting approval for **Phase D** (student competitions UI) — or for the environment decision in §15.3, if live verification of Phase C is required first.


---

## 16. Phase C live verification — Option 2 (local stack only) — **PASS**

### 16.1 Method

The dev server was started on port **3001** with the local stack's URL + publishable key injected into the **process environment only** (`$env:` before `Start-Process`, child inherits it). `.env.local` and every other env file were left untouched; no secret was printed or written to disk.

Safe target verification (no credentials shown):
`API_URL host:port = 127.0.0.1:54321`, `DB_URL host:port = 127.0.0.1:54322/postgres` → local stack confirmed.

Proof the app talked to the migrated local DB: the signed-in teacher rendered as **“Ms. Layla”**, a profile that exists only in the local database seeded for this test.

### 16.2 Flow executed end-to-end (desktop 1440 + mobile 390)

| Step | Result |
|---|---|
| Sign in as teacher | **PASS** — lands on `/teacher`, identity “Ms. Layla” |
| Open `/teacher/classrooms/[id]/competitions` | **PASS** — heading, create form, `STUDENTS 2`, no forbidden branch |
| Create draft (published challenge, title, opens/closes, rewards) | **PASS** — draft card rendered, notice “Draft created” |
| Publish | **PASS** — status `published`, close form appears |
| Close (reason supplied) | **PASS** — status `closed`, notice “Competition closed and results built” |
| Results snapshot | **PASS** — 2 participants: **Amina 9/10 · 90%**, **Omar 6/10 · 60% (winner)**, `revision 1` |
| Award competition XP | **PASS** — 4 awards created: winner 25 XP (Omar), participation 5 XP ×2 (Amina, Omar) |
| Repeat award (idempotency) | **PASS** — second click added **0** rows (total stayed 4) |
| Approve marks | **PASS** — 10 marks recorded for Amina; row switches to “approved” |
| Recalculate results | exposed with mandatory reason (not executed live; DB-level verified in migration 016) |
| Mobile 390 | **PASS** — 0 horizontal overflow, cards stack, controls reachable |
| 1440 | **PASS** — two-column layout, table fits, no clipping |

Screenshots: `docs/ui-redesign/impl/teacher-competitions-live/` (create, draft, published, closed+results, awards, 390).

### 16.3 Local-database write verification (after the run)

| Row | Value | Meaning |
|---|---|---|
| `competitions` | 1 | created through the UI |
| `competition_result_revisions` | 1 · `competition_results` | 2 | snapshot built by the DB on close |
| `competition_awards` | 4 active (0 voided) | winner + participation + marks, all from the verified RPC |
| `xp_transactions` | **0** | competition XP stays out of the assessment ledger |
| `sum(profiles.xp)` | **0** | no direct XP writes from application code |
| `submissions` | 2 | fixtures unchanged |

### 16.4 Data/environment changes (all local, documented)

1. Seed fixtures: 3 `auth.users` + identities (teacher@test.com, student@test.com, student2@test.com), 1 classroom “Grade 8 Science — Ecosystems”, 1 lesson, 1 published challenge, 2 memberships, 2 submissions.
2. Competition “Ecosystem sprint A” + its 4 awards + 1 marks approval (created through the UI).
3. `auth.users` backfill: `confirmation_token`, `recovery_token`, `email_change*`, `reauthentication_token`, `phone_change*` set to `''` and `phone` set to NULL — required so GoTrue could read the hand-seeded users (it scanned NULL into a string). **No schema/migration change**; a local auth-data repair only.
4. Temporary dev server on 3001 **stopped**; the pre-existing 3000 server and `.env.local` untouched; no remote project contacted.

### 16.5 Remaining Phase C limitation

An **early close** could not be exercised live: the second competition creation was correctly rejected by the database (`unique(classroom_id, assessment_id)` — “This class already has a competition for that assessment”), and only one published challenge existed. Early-close semantics (reason ≥ 10 chars, cutoff = `closed_at`, awards locked until scheduled `closes_at`) remain verified at the **database level** in migration 016; the UI path is implemented and its error mapping covers the DB messages.

### 16.6 Verdict

**Phase C: PASS** (live, local stack). Static checks had already passed: `tsc` 0, ESLint 0, `next build` compiled.


---

## 17. Phase D — Student competitions UI (student competitions route)

**Status: PASS** — static checks + live E2E against the local stack.

### 17.1 Files

| File | Type |
|---|---|
| src/app/student/competitions/page.tsx | **rewritten** (placeholder → real page) |
| docs/ui-redesign/impl/student-competitions/*.png | screenshots (1440 ×3, 1024, 768, 390, teacher-rejected) |

No other file changed. **No migration, schema, RLS, RPC, fixture or seed change.**

### 17.2 UI behaviour

- Header: eyebrow + title + one-line explanation of how rounds work.
- Summary pills: “N open now / N total”.
- Cards sorted open → upcoming → awaiting → completed: status chip derived from DB status + stored window, classroom name, title, opens/closes timestamp with relative countdown, reward chips (winner XP, participation XP, marks cap, top-N), and a “Your …” block:
  - **Your submission** — own attempt score/time, or “Not submitted yet”.
  - **Your result** — rank + score + percentage + winner badge, read from competition_results (never recomputed client-side).
  - **Your rewards** — own non-voided competition_awards (XP and marks listed separately); competition XP labelled as separate from normal challenge XP.
- Phase-specific footers: what to do while open, why results are pending, rewards recap once completed.
- Empty state: “No competitions yet” + the student's class names; unconfigured state handled; signed-in identity line.
- Read-only: no student actions, no writes, no new RPCs.

### 17.3 Security

| Check | Result |
|---|---|
| requireRole("student") on the page (and in student/layout) | **PASS** |
| Only Phase B reads used: loadStudentCompetitionsView() | **PASS** |
| Own submissions read with the user-scoped client (student_id = auth.uid(); RLS own-row policy) | **PASS** |
| No client-supplied student id, no service role, no direct writes | **PASS** |
| Another student's result/award never rendered | **PASS** — role simulation: Amina reads 1 result row + her 2 awards; Omar's winner award invisible to her; live pages confirm |
| Teacher visiting the student competitions route | **PASS** — redirected to /teacher |

### 17.4 Tests and exact results

Live E2E (local stack via process-env only; no env-file edits):

| Case | Result |
|---|---|
| Amina (participant, closed round) | **PASS** — 1 card “Ecosystem sprint A”, chip COMPLETED, “Rank 1 · 9/10 · 90%”, rewards participation 5 XP + 10 marks; “Signed in as Amina” |
| Omar (winner per snapshot) | **PASS** — entry visible, “Winner · 6/10 · 60%”, no Amina data on his page |
| Lina (no classes) | **PASS** — empty state, “none yet”, overflow 0 |
| Teacher | **PASS** — redirected to /teacher |
| Console errors | **none** |
| 1440 / 1024 / 768 / 390 | **PASS** — overflowX = 0 at every width |

Static: tsc **PASS** · ESLint (changed file) **PASS** · npm run build **PASS** · check:ai **PASS** · check:world **PASS**.

### 17.5 Defect discovered in migration 016 (NOT fixed — out of scope)

The local snapshot contradicts itself for the seeded competition:

| Student | ord | best | is_winner |
|---|---|---|---|
| Amina | **1** | 9/10 (90 %) | **false** |
| Omar | **2** | 6/10 (60 %) | **true** |

With winner_count = 3, the ord-1 student must be a winner, and the winner XP was awarded to the ord-2 student. The UI faithfully renders database values (it must not recompute ranks/winner), so students see “Rank 1” without the winner badge while the lower-ranked student is labelled “Winner”. Nothing was changed in the database during Phase D. This looks like an inconsistency in the snapshot/materialisation logic in migration 016 (or a snapshot built before Amina's attempt and only partially rewritten). Reported as a **P1 finding**; recommended next step is a rebuild after voiding awards in a separate, approved DB task.

### 17.6 Limitations

1. Own submission status comes from an extra page-level read of submissions (RLS-safe); it is not part of the Phase B view contract.
2. Pre-close “did I submit?” is best-effort labelling; authoritative participation appears at close.
3. Competition XP is displayed from competition_awards and never merged into profiles.xp (by design).
4. Phase E (leaderboards) and Phase F (QA) intentionally not started.


---

## 18. Migration 018 — winner predicate repair & revision repair (local)

**Status: PASS** — full evidence in `docs/competitions/MIGRATION_018_ACCEPTANCE_REPORT.md`.

- **Defect:** migration 016 `build_from_materialized` computed `is_winner` as ratio **equality** with the cut-line row, omitting `ratio_gt`; with `winner_count >= 2` (and always when `winner_count >= participants`) the top-ranked students were excluded.
- **Fix:** migration `202611010018_competition_winner_repair.sql` replaces the function with the same body except `is_winner = ratio_gt OR ratio_eq against the boundary ratio`. Additive; migrations 001–017 untouched.
- **Repair path:** new teacher-only `repair_competition_results(uuid, text)` creates one audited new revision from the unchanged source (fingerprint must match; active awards must be voided first; reason ≥ 10 chars; old revision archived to history and superseded; no UPDATE/DELETE of results; internal builder not client-executable).
- **Applied locally:** 18 migrations, latest `202611010018`. Data unchanged by the migration itself.
- **Existing competition repaired:** revision 2 with both students as winners (`winner_count_actual = 2`); revision 1 archived/superseded and unchanged; 4 old awards voided with reasons; 5 active revision-2 awards (winner XP to both, participation to both, marks to the top scorer); `xp_transactions` and `profiles.xp` unchanged.
- **Tests:** `verify_018.sql` 22/22 on a clean rehearsal DB and on the live DB; `verify_016.sql` 60/60 on the clean DB (on the live DB the single `G1` absolute-XP-count assertion trips because of an earlier Phase-C assessment XP row — environment contamination, not a regression; clean run 60/60).
- **Independent security review:** 12/12 PASS, no P0/P1/P2; P3 notes recorded in the acceptance report.
- **Not run:** concurrent repair/award stress, PostgREST-level execution, staging/production.
