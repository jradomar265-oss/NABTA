# QA & Reliability audit — NABTA

**Auditor:** Agent 4 (QA & Reliability)
**Date:** 2026-11-14 (Asia/Dubai)
**Repo:** `C:\Users\gamex\Documents\ChatGPT\Ai Teacher Agent` · branch `ui/brainly-v2` · Next.js 16.4.3 / React 19.3 / TypeScript 5
**Mode:** READ-ONLY source audit. One file written: this one. No source modified.
**Relationship to the main audit:** this is the QA/reliability specialist appendix to [`docs/product-readiness/PRODUCT_READINESS_AUDIT.md`](../PRODUCT_READINESS_AUDIT.md) (Lead, 2026-11-14). The canonical 13-stage pipeline numbering and the programme's overall totals live there; this file supplies the executed-check log, the route and server-action inventories, the error/empty-state matrix and the test-coverage map. Findings already reported by other specialists are cross-referenced and **must not be double-counted** (see the overlap note in §6).

## Status vocabulary used in this report

| Status | Meaning |
|---|---|
| **VERIFIED** | I executed the command / request myself and record its output here. |
| **ASSUMED** | Established by reading source, schema or bundled Next.js docs only. No runtime observation. |
| **NOT RUN** | Deliberately not executed (would mutate data, cost money, need credentials, or collide with the running dev server). |

**Important environment fact:** a dev server is already listening on `http://localhost:3000` (PID 23556, `node_modules/next/dist/server/lib/start-server.js`). `docs/DEPLOYMENT.md:118` explicitly says *"Stop the dev server before `npm run build`. They share `.next` and will corrupt."* Therefore **`npm run build` was NOT RUN** in this audit.

---

# 1. Route inventory

## 1.1 Page routes (7 total)

Every route is under `src/app/**`. There are **no route handlers** (`route.ts`), no `template.tsx`, and no `global-error.tsx`.

| # | Path | File | Purpose | Auth required | Role | Dynamic |
|---|---|---|---|---|---|---|
| 1 | `/` | `src/app/page.tsx` | Marketing landing (hero, pillars, audiences, how-it-works, CTA, footer) | No | public | static |
| 2 | `/login` | `src/app/login/page.tsx` | Sign-in page + provision notice when Supabase env is absent | No | public | static |
| 3 | `/student` | `src/app/student/page.tsx` | Student home: onboarding gate, focus band, "Your stem" progression, achievements, answer evidence, class join, lesson-material accordion | **Yes** | `student` | forced dynamic by `src/app/student/layout.tsx:7` |
| 4 | `/student/quest/[assignmentId]` | `src/app/student/quest/[assignmentId]/page.tsx` | Quest detail: approved objectives, lesson text, companion, published activities (challenge / practice / follow-up), submitted results | **Yes** | `student` **+ sequential-access guard** (`:57-99`) | forced dynamic (layout) |
| 5 | `/teacher` | `src/app/teacher/page.tsx` | Teacher Studio: KPIs, classes, lesson library, objective review, challenge generation/review/publish, create class/lesson | **Yes** | `teacher` | forced dynamic by `src/app/teacher/layout.tsx:6` |
| 6 | `/teacher/analytics` | `src/app/teacher/analytics/page.tsx` | Cross-class analytics: filters, KPIs, activity chart, objectives, student insights, intervention effectiveness | **Yes** | `teacher` | `export const dynamic = "force-dynamic"` (`:33`) |
| 7 | `/teacher/classrooms/[classroomId]` | `src/app/teacher/classrooms/[classroomId]/page.tsx` | Classroom detail: snapshot, assigned lessons, objective evidence, generate analysis, interpretation, targeted practice (create/approve/assign) | **Yes** | `teacher` **+ ownership** (`eq("teacher_id", user.id)` `:43`, `notFound()` `:45`) | forced dynamic (layout) |
| — | unmatched URL / `notFound()` | `src/app/not-found.tsx` | Global 404 UI ("We could not find that page") | No | public | — |

**Auth evidence (VERIFIED, anonymous `curl.exe` against the running dev server, no redirects followed):**

| URL | HTTP | Redirect target |
|---|---|---|
| `/` | 200 | — |
| `/login` | 200 | — |
| `/student` | 307 | `http://localhost:3000/login` |
| `/teacher` | 307 | `http://localhost:3000/login` |
| `/teacher/analytics` | 307 | `http://localhost:3000/login` |
| `/teacher/classrooms/a0000000-0000-4000-8000-000000000001` | 307 | `http://localhost:3000/login` |
| `/student/quest/a0000000-0000-4000-8000-000000000001` | 307 | `http://localhost:3000/login` |
| `/definitely-not-a-route` | 404 | — |
| `/student/leaderboards` | 404 | — (declared "not available yet" in the shell; no link renders) |

Role enforcement is layered: `src/lib/auth/require-role.ts:11-41` (layouts + pages) and `src/lib/auth/action-role.ts:12-23` (every server action). `requireRole` cross-redirects a wrong-role user to their own home (`require-role.ts:36-38`), which is why `/teacher` as a student yields `/student`, not a 403. **ASSUMED** for signed-in users (no credentials available to this audit).

## 1.2 Special files (layout / loading / error / not-found)

| File | Type | Behaviour |
|---|---|---|
| `src/app/layout.tsx` | root layout | `<html lang="en">`, Geist fonts, `min-h-full flex flex-col` body; single global metadata (`:15-18`). No error boundary above it. |
| `src/app/not-found.tsx` | global 404 | Centered 404 card, "Back to NABTA". VERIFIED: unmatched URL returns HTTP 404. |
| `src/app/student/layout.tsx` | layout | `requireRole("student")` `:10`; **3 sequential DB queries** (profile `:12-16`, assignments `:19-21`, study progress `:22-24`) then `StudentShell`. |
| `src/app/student/loading.tsx` | loading | Skeleton for the student workspace; wraps `page.js` **and nested segments** (`/student/quest/[id]`). |
| `src/app/student/error.tsx` | error | Client boundary; "This page could not load… Your progress is safe", reset button, digest shown. Catches errors from `page` and nested `quest` page. |
| `src/app/student/quest/[assignmentId]/` | — | **No local `loading.tsx`, no local `error.tsx`, no local `not-found.tsx`.** Inherits the two student boundaries above. |
| `src/app/teacher/layout.tsx` | layout | `requireRole("teacher")` `:8`, `WorkspaceShell`. |
| `src/app/teacher/loading.tsx` | loading | Studio-shaped skeleton. |
| `src/app/teacher/error.tsx` | error | "The studio could not load"; catches `/teacher` and `/teacher/classrooms/[id]`. |
| `src/app/teacher/analytics/loading.tsx` | loading | Analytics skeleton. |
| `src/app/teacher/analytics/error.tsx` | error | Analytics-specific boundary. |
| `src/app/teacher/classrooms/[classroomId]/loading.tsx` | loading | Purpose-built skeleton (73 lines) for the full-width classroom stack. |
| `src/app/teacher/classrooms/[classroomId]/` | — | **No local `error.tsx`** — inherits `teacher/error.tsx` (acceptable). |
| `src/app/actions/*.ts` | server actions | Not routes. See §2. |
| `src/app/globals.css` | styles | Tailwind v4 `@theme` tokens + `t-*` typography utilities. |

**Gap:** there is **no `global-error.tsx`** and **no root `error.tsx`**. Note also the documented Next 16 semantics (`node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/error.md:96`): `error.js` *does not* wrap `layout.js` of the same segment, and *"To handle errors in the root layout, use `global-error.js`."* Consequence: an exception thrown by `src/app/student/layout.tsx` or `src/app/teacher/layout.tsx` (both query Supabase) is caught by **no** boundary and falls back to the bare framework error page. ASSUMED (docs + code).

---

# 2. Server actions inventory

All 8 files begin with `"use server"`. **26 exported actions**; every one re-checks role via `requireActionRole` and validates input with zod before touching data.

| # | Action (file:line) | Who | Reads/validates | **Mutates** | Failure UX |
|---|---|---|---|---|---|
| 1 | `signIn` `actions/auth.ts:16` | public | zod email/password; `auth.getUser`; `profiles.role` | Supabase auth session (cookie); `signOut()` on unusable profile | inline form error (`sign-in-form.tsx:33-37`) |
| 2 | `signOut` `actions/auth.ts:63` | any | — | auth session | redirect `/login` |
| 3 | `createClassroom` `actions/learning.ts:16` | teacher | name 1-80, grade 1-12 optional, subject ≤60, curriculum ≤80 | `classrooms` INSERT (`:32-38`) | redirect `/teacher?error=` |
| 4 | `createLesson` `actions/learning.ts:44` | teacher | title ≤160, content 1-20 000, note ≤500 | `lessons` INSERT (`:52-57`) | redirect `?error=` |
| 5 | `assignLesson` `actions/learning.ts:63` | teacher | two uuids | `lesson_assignments` UPSERT on `(lesson_id,classroom_id)` (`:67`) | redirect `?error=` |
| 6 | `joinClassroom` `actions/learning.ts:74` | student | 6-char code | RPC `join_classroom_by_code` (`:78`) → membership | redirect `/student?error=` |
| 7 | `saveStudentOnboarding` `actions/learning.ts:84` | student | name 1-80, avatar enum | `profiles` UPDATE display_name/avatar_key/onboarding_completed (`:91`) | redirect `?error=` |
| 8 | `markLessonStudied` `actions/learning.ts:104` | student | uuid | RPC `mark_lesson_studied` (`:108`) → `lesson_study_progress` | throws redirect `?error=` |
| 9 | `markLessonStudiedFromForm` `actions/learning.ts:114` | student | uuid from form | delegates to #8 | redirect `?error=` |
| 10 | `submitChallenge` `actions/challenges.ts:21` | student | 2 uuids; re-derives assignment; re-checks published; validates every choice index | RPC `submit_challenge` (`:60`) → `submissions`, `student_answers`, `xp_transactions`, `achievements`, `lesson_study_progress`, `profiles.xp/level` | redirect `?error=` (raw RPC message, see QA-16) |
| 11 | `askCompanion` `actions/companion.ts:24` | student | uuid, question 3-600 | AI call, then `companion_messages` INSERT (`:94-104`) | redirect `?askError=`; distinguishes "answered but not saved" |
| 12 | `analyzeLesson` `actions/lesson-objectives.ts:37` | teacher | uuid + `returnTo` allow-listed to `/teacher` | `agent_runs` INSERT (success `:96` and failure `:77`); `lesson_objectives` DELETE ai-source (`:118`) + INSERT drafts (`:125`) | redirect `?error=`/`?notice=` |
| 13 | `updateObjective` `actions/lesson-objectives.ts:145` | teacher | uuid, statement 5-500, skills ≤6 | `lesson_objectives` UPDATE (approval flag included) (`:168-177`) | redirect `?error=` |
| 14 | `deleteObjective` `actions/lesson-objectives.ts:185` | teacher | uuid | `lesson_objectives` DELETE (`:192-195`) | redirect `?error=` |
| 15 | `addObjective` `actions/lesson-objectives.ts:204` | teacher | uuid, statement | `lesson_objectives` INSERT draft (`:226`) | redirect `?error=` |
| 16 | `approveLessonObjectives` `actions/lesson-objectives.ts:243` | teacher | uuid | `lesson_objectives` UPDATE approved=true (`:249-253`) | redirect `?error=` |
| 17 | `generateChallenges` `actions/assessments.ts:47` | teacher | uuid; ≥1 approved objective | `agent_runs` INSERT (success/failure), `assessments` UPSERT draft, `questions` DELETE+INSERT, `answer_keys` INSERT (`:106-189`) | redirect `?error=` |
| 18 | `updateQuestion` `actions/assessments.ts:204` | teacher | prompt 10-600, 2-6 distinct options, T/F pair, explanation 10-600 | `questions` UPDATE, `answer_keys` UPSERT, assessment reset to draft (`:239-253`) | redirect `?error=` |
| 19 | `deleteQuestion` `actions/assessments.ts:259` | teacher | uuid | `questions` DELETE, assessment reset to draft (`:272-275`) | redirect `?error=` |
| 20 | `approveAssessment` `actions/assessments.ts:282` | teacher | uuid; ≥1 question; owner check | `assessments` UPDATE status=approved (`:301-304`) | redirect `?error=` |
| 21 | `publishAssessment` `actions/assessments.ts:311` | teacher | uuid; requires status=approved; owner check | `assessments` UPDATE status=published (`:325-328`) | redirect `?error=` |
| 22 | `unpublishAssessment` `actions/assessments.ts:336` | teacher | uuid | `assessments` UPDATE status=approved, published_at=null (`:342-345`) | redirect `?error=` |
| 23 | `createIntervention` `actions/interventions.ts:23` | teacher | 3 uuids; classroom/lesson/objective ownership; objective approved | `agent_runs`, two `assessments` UPSERTs (practice, follow_up), `questions`+`answer_keys`, `interventions` INSERT draft (`:88-172`) | redirect classroom `?error=`; per-step messages |
| 24 | `approveIntervention` `actions/interventions.ts:179` | teacher | uuids; status must be `draft` | `interventions` UPDATE status=approved (`:197-200`) | redirect `?error=` |
| 25 | `assignIntervention` `actions/interventions.ts:213` | teacher | uuids; status must be `approved` | publishes both assessments (`:234-237`) then `interventions` status=assigned (`:240-243`) | redirect `?error=` |
| 26 | `generateLearningAnalysis` `actions/analysis.ts:21` | teacher | uuid; class ownership; ≥1 assigned lesson; ≥1 approved objective | `agent_runs` INSERT, `learning_analyses` INSERT (`:174-207`) | redirect `?error=`/`?notice=`; **only action that separates query error from missing row** (`:40-57`) |

**All 26 actions** gate on `requireActionRole` (`src/lib/auth/action-role.ts:12-23`) — VERIFIED by reading every file. Owner-scoping is done in-query for classroom/lesson/objective/assessment/intervention creation, but **not** in `updateQuestion`, `deleteQuestion`, `unpublishAssessment` (they rely on RLS). See §9 "Observations for other auditors".

---

# 3. Executed check results (VERIFIED)

Environment: PowerShell 7 on Windows; cwd = repo root; dev server running on :3000 (checks below are offline scripts and do not touch it).

| # | Command | Exit | Result | Exact evidence |
|---|---|---|---|---|
| 1 | `npx tsc --noEmit` | **0** | **PASS** | No output at all — 0 type errors. |
| 2 | `npm run lint` | **0** | **PASS** | `eslint` ran with no output — 0 errors, 0 warnings. |
| 3 | `npm run check:world` | **0** | **PASS** | `PASSED: 6 nodes on path, 208 objects, sampler/camera/medallion checks ok (fit zoom 1.64); XP + level mirror matches the SQL expectations` |
| 4 | `npm run check:progression` | **0** | **PASS** | `PROGRESSION  PASS 17  FAIL 0` (P-01…P-17, all PASS) |
| 5 | `npm run check:analytics` | **0** | **PASS** | `ANALYTICS  PASS 28  FAIL 0` — groups: CHALLENGE COMPLETION 8 (C-01…C-08), SUPPORT 6 (S-01…S-06), OBJECTIVES/STUDENTS 6 (O-01…O-04, ST-01/02), ACTIVITY 2 (A-01/02), INTERVENTIONS 6 (I-01…I-06) |
| 6 | `npm run check:ai` | **0** | **PASS** | 6 sub-suites, all `PASSED:` — lesson analyzer (4 mock objectives + validation/failure/provider resolution); challenge generator (5 mock questions + grounding/rejection); learning analyst (facts arithmetic, thresholds, overclaim rejection); companion+comparison (grounding/refusal/determinism, 40-point rise, no causal claim); comparability (5 drift refusals + limitation wording); education context (age bands, no hardcoded Grade 6). Preceded by `tsc -p scripts/ai/tsconfig.check.json` (compiled cleanly). |
| 7 | `node scripts/design/check_ui.mjs` | **0** | **PASS** | `UI  PASS 4  FAIL 0` — H-01 inline hex (9 files, 167 occurrences), R-01 radius (7 legacy values), T-01 type sizes (226 occurrences / 31 files, frozen baseline respected), I-01 icon sizes (50 sized icons, all in {16,20,24,28}). |

**Totals: 7 / 7 check commands PASS, 0 failures.** Named assertions executed: 17 (progression) + 28 (analytics) + 4 (UI) + 6 (AI suites) + 1 world aggregate line = **56**. Note `check:world` prints a single aggregate PASSED line rather than per-assertion IDs.

Non-failing noise (P3, QA-21): checks 3–5 emit a Node `MODULE_TYPELESS_PACKAGE_JSON` warning to stderr because the scripts load `.ts` modules directly and `package.json` has no `"type": "module"`. Exit codes are 0; the warning is cosmetic.

## 3.1 NOT RUN (deliberately)

| Check | Why not run |
|---|---|
| `npm run build` | Dev server is live on :3000 and shares `.next`; `docs/DEPLOYMENT.md:118` says stop it first. (The Lead ran `npm run build` PASS after stopping the dev server — main audit §9; recorded here as a cross-reference, **not** as my own observation.) |
| `npm run check:smoke` | Task constraint (inspect prerequisites only). Also has write and DB side effects: it writes `docs/SMOKE_TEST_REPORT.md` (`scripts/smoke/run.mjs:457`) and would report 9 DB/AUTH checks NOT VERIFIED without credentials. |
| `npm run check:live` | Task constraint (no paid AI calls). Would make 2 real provider calls. |
| Authenticated browser flows | No student/teacher credentials; running them would mutate the demo database. |
| SQL invariant suites (`supabase/tests/*.sql`) | Need SQL-editor/service-role access. |

## 3.2 BLOCKED — `check:smoke` prerequisites (exact missing variable **names**, no values)

`scripts/smoke/run.mjs` reads **only `process.env`** (no dotenv; verified: the file imports only `node:fs` and `node:path`, `:16-17`, and there is no `.env` read anywhere). `.env.local` is therefore **not** loaded by this script.

| Requirement | Meaning | State in this environment |
|---|---|---|
| `SMOKE_BASE_URL` | Running app URL; **default `http://localhost:3001`** (`run.mjs:215`) | **UNSET** → the script would target :3001, where nothing is listening (verified: only :3000 and :8080 are listening). H-01…H-04 would be reported NOT VERIFIED "server unreachable". |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL for AUTH checks (`run.mjs:237`) | **UNSET in the shell** (present in `.env.local`, but not loaded). |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Publishable key for AUTH checks (`run.mjs:238`) | **UNSET in the shell** (present in `.env.local`, but not loaded). |
| `SMOKE_STUDENT_EMAIL` | Real student session for AUTH-01…03 (`run.mjs:239`) | **UNSET** |
| `SMOKE_STUDENT_PASSWORD` | Real student session (`run.mjs:240`) | **UNSET** |
| `SUPABASE_SERVICE_ROLE_KEY` | DB-01/02/04/05/06 invariants (`run.mjs:236`) | **UNSET** |
| `SMOKE_SKIP_EXTERNAL` (optional) | `1` skips the three externally-recorded PASS rows DB-07/08/09 (`run.mjs:355`) | UNSET |

Result if forced: static layer S-01…S-14 would run (source-text only), 4 HTTP checks would FAIL/NOT VERIFY at :3001, and **9 checks (AUTH-01…03, DB-01…06) would be NOT VERIFIED** — exactly the state recorded in `docs/SMOKE_TEST_REPORT.md` (21 PASS / 0 FAIL / 9 NOT VERIFIED, generated 2026-11-13T08:15Z).

## 3.3 BLOCKED — `check:live` prerequisites (exact missing variable **names**, no values)

`scripts/ai/check_live_provider.cjs` loads `.env.local` itself (`:20-38`, unlike check:smoke).

| Requirement | State |
|---|---|
| `AI_PROVIDER` | **NOT SET in `.env.local`** → `readConfig` returns mock (`src/lib/ai/index.ts:52-74`); the script prints "Nothing to test" and **exits 1 before any network call** (`check_live_provider.cjs:63-68`). |
| `AI_MODEL` | SET in `.env.local` (present) |
| `GEMINI_API_KEY` or alias `AI_API_KEY` | `GEMINI_API_KEY` **not set**; `AI_API_KEY` **is set** (alias accepted, `index.ts:58`) |
| `AI_BASE_URL` | SET in `.env.local` (optional override) |
| `.check-build/ai/index.js` | produced by the `tsc -p scripts/ai/tsconfig.check.json` step inside the npm script; present after `check:ai` |

**Net:** exactly one variable — `AI_PROVIDER` — stands between this repo and a live-provider check, but the check itself is prohibited here because it makes two real paid calls (analysis + challenge generation).

---

# 4. Error / loading / empty-state matrix

Legend: **E** = `error.tsx` at that segment, **L** = `loading.tsx`, **NF** = `notFound()` handling.

| Route | E | L | NF | What a **failed Supabase query** renders |
|---|---|---|---|---|
| `/` | ✗ | ✗ | global | Static; no DB. A render error shows Next's bare default 500 (no `global-error.tsx`). |
| `/login` | ✗ | ✗ | global | Auth action catches failures inline; page itself has no boundary. If `.env` values are absent, the form is disabled with a visible notice (`sign-in-form.tsx:38-42`). |
| `/student` | ✓ | ✓ | n/a | **Misleading "empty" screen.** All 12 table queries (plus `auth.getUser`) discard `error` (`:29-69`): assignments failure → *"Nothing is assigned yet — your first lesson will appear here"* (`:175-176`) + "Your stem is waiting" (`:409-411`); profile failure → Level 1 / 0 XP (`:141-142`); study-progress failure → studied state lost; assessment failure → lessons read "Waiting for your teacher". |
| `/student/quest/[id]` | ✓ (inherited) | ✓ (inherited) | ✓ | **Three misleading modes.** (a) assignment lookup fails → `notFound()` (`:52`) i.e. a 404 page for a transient DB error; (b) progression queries fail (`:58-84`) → empty sequence → `decideLessonAccess` returns `{allowed:true}` (`progression.ts:67-68`), so the **locked-lesson guard silently disappears**; (c) assessments/questions fail → *"Your teacher has not published an activity for this lesson yet"* (`:297-301`); (d) `student_answers` fails → **every graded answer renders "Not yet" / "Your answer: —"** (`:351-378`, see QA-02). |
| `/teacher` | ✓ | ✓ | n/a | **Misleading "empty studio".** All 7 table queries (plus `auth.getUser`) discard `error` (`:38-65`): *"Create your first class to generate a student join code"* (`:177`), *"Save a lesson, then let NABTA propose learning objectives"* (`:235`), KPI counters 0 (`:140-160`). A teacher with data would be told they have none. |
| `/teacher/analytics` | ✓ | ✓ | n/a | **Misleading "authoritative zeros".** 11 table queries (plus `auth.getUser`) discard `error` (`:43-158`); the page then states *"Every figure below is counted from recorded answers… no value is sampled or estimated"* (`:345-348`, `dashboard.tsx:529-532`). Accuracy nulls render as "—"/"No challenges yet", not as an error. |
| `/teacher/classrooms/[id]` | ✓ (inherited) | ✓ | ✓ | Classroom lookup: only **presence** is checked, not `error` (`:39-45`) → a query failure becomes a **404**. The other 9 table queries discard `error` (`:47-158`) → zero snapshot, empty objectives, no interventions; the "Generate analysis" button still shows "0 answers on record" (`:271`). |
| unmatched | n/a | n/a | ✓ | HTTP 404 + global card (VERIFIED). |

**Empty-state contradictions (visible without any DB failure):**

- `/student` with **zero assignments**: header says *"Nothing is assigned yet"* (`:175-176`) but the hero section says **"Every assigned lesson is complete"** (`:297-302`) — the `activeQuest ? … : …` branch treats "no quests" and "all done" identically. QA-06.
- `/student` **before onboarding**: the entire path/focus/material UI is replaced by the profile card (`:201-228`) — intended, but the page gives no hint that a lesson may already be waiting.
- `/teacher/analytics` with a filter for an unknown classroom: falls back to "all" silently (`:50-54`) — acceptable, but the URL keeps the ignored value.

**Loading coverage:** 4 skeletons exist (student, teacher, analytics, classroom). `/login` and `/` have none (static). `student/loading.tsx` also covers the quest page, so quest navigation shows the **home-shaped** skeleton rather than a lesson-shaped one — cosmetic mismatch (they differ: 56px hero block vs the quest's two-column layout).

---

# 5. Test-coverage map against the 13 pipeline stages

**Stage source.** The programme's canonical 13-stage educational pipeline is defined in [`docs/product-readiness/PRODUCT_READINESS_AUDIT.md`](../PRODUCT_READINESS_AUDIT.md) §5. This QA report does **not** re-litigate stage health (that is the Lead's `Status` column); it answers a narrower question for the same 13 stages: **what is automated in this repo, what is contract-only source text, what rests on the 2026-11-03 manual run, and what has no coverage at all.** (`README.md`/`DEVELOPMENT_LOG.md` only describe build Stages 1–9; the canonical pipeline list is the audit's.)

Coverage types: **Unit (pure)** = executed by a check script against pure functions; **Mock AI** = executed against the deterministic mock provider; **Contract** = source-text assertion (not behaviour), and unrun where `check:smoke` is blocked; **Executed E2E** = a real signed-in/database run with recorded evidence; **None** = no automated coverage.

| # | Pipeline stage (canonical) | Automated coverage executed in this audit | Type | Manual / other evidence | Automated verdict |
|---|---|---|---|---|---|
| 1 | Teacher provides lesson material | none | — | `E2E_VERIFICATION` steps 1–2 **never executed** | **None** |
| 2 | System understands lesson | `check:ai` lesson-analyzer suite (4 mock objectives, schema rejection, failure path, provider resolution) | Mock AI unit | E2E step 2 never executed; no live provider (`AI_PROVIDER` unset) | **Partial (mock unit only)** |
| 3 | AI generates objectives + questions | `check:ai` lesson-analyzer + challenge-generator suites (5 mock questions, hand-checked answer keys, grounding, rejection) | Mock AI unit | `TEST_REPORT` C **NOT RUN**; E2E step 3 never executed | **Partial (mock unit only)** |
| 4 | Teacher reviews and approves | `check:smoke` S-01/S-14 source-text contracts — **NOT RUN** | Contract (unrun) | `TEST_REPORT` C2/C3/C5 **NOT VERIFIED**; agent-teacher T-06/T-10/T-13 | **Contract only** |
| 5 | Student accesses learning | `check:progression` P-01…P-17 (rules used by loader **and** quest guard); `check:world` (path/camera/medallion + XP mirror — orphan modules, QA-09); anonymous 307 redirects re-verified today | Pure unit + HTTP | Lead authenticated render PASS at 390/768/1024/1440 (audit §3) | **Partial (logic + render)** |
| 6 | Student completes assessment | no execution test; `check:smoke` S-01/S-14 unrun | Contract (unrun) | `TEST_REPORT` D real submission 2026-11-03 (D2–D6 PASS) | **Manual only** |
| 7 | System records evidence | none; `check:smoke` S-03 static schema contract unrun | Contract (unrun) | `TEST_REPORT` D3/D8/H2 manual (2026-11-03) | **Manual only** |
| 8 | System analyses understanding | `check:analytics` 28 assertions + `check:ai` analyst suite | Pure unit + Mock AI | `TEST_REPORT` F1–F5 PASS, F6/F7 NV | **Partial (unit only)** — see T-02/T-07 |
| 9 | Teacher reviews proposed interventions | `check:analytics` I-01…I-06 + `check:ai` comparability suite (drift refusals) | Pure unit + Mock AI | `TEST_REPORT` G5–G7 **NOT VERIFIED** | **Partial (unit only)** — T-07: the guard is dead in the live path |
| 10 | Teacher approves intervention | none | — | `TEST_REPORT` G2 PASS (2026-11-03) | **None** |
| 11 | Student completes intervention practice | none | — | `TEST_REPORT` G3/G4 PASS (2026-11-03); render path uncovered | **None** |
| 12 | Student completes follow-up evaluation | none | — | `TEST_REPORT` G3/G4 PASS (2026-11-03); no post-assign E2E | **None** |
| 13 | System records new evidence | `check:analytics` sideEvidence/pairing + `check:ai` comparability | Pure unit | `TEST_REPORT` G5–G7 NV; E2E step 7 never executed | **Partial (unit only)** |

**Stages with *no* automated coverage at all: 1, 10, 11 and 12.** Stage 4 is contract-only and that contract suite was not runnable here. Stages 6 and 7 have **manual-only execution evidence** from 2026-11-03. Stages 2, 3, 8, 9 and 13 are covered at the pure/mock unit level only; stage 5 at the pure-logic level plus the Lead's authenticated render. **No stage has an automated end-to-end test.** The only executed end-to-end evidence in the repo is the manual `TEST_REPORT.md` run of 2026-11-03 (sections A, D, E, F partial, G partial, H partial, J) plus the SQL checkpoint scripts under `supabase/tests/` (manual). The Lead's audit §9 reaches the same conclusion independently: "everything requiring an authenticated session or the database … is manual/uncovered".

**Structural gap:** there is no test runner and no CI. `package.json` has no `vitest`/`jest`/`playwright`/`puppeteer` dependency, there is no `.github/` directory, and every "test" is a hand-rolled `node` script with `console.log` assertions and process exit codes. `check:ui` is a **style-policy** guard (hex/radius/type-size/icon-size), not a UI/behaviour test.

---

# 6. Findings

Severity rubric: **P0** = demo-blocking, data loss or exposure; **P1** = breaks a common demo path or produces materially wrong conclusions; **P2** = visible defect/misleading state in a less common path, or a serious coverage/diagnostic gap; **P3** = polish, documentation drift, hygiene.

> **Overlap note (avoid double-counting).** Three QA findings duplicate findings already reported by other specialists and are retained here only for coverage traceability: **QA-03 ≡ T-01 / BE-04** (student names), **QA-04 ≡ BE-12** (Stone onboarding), **QA-05 ≡ T-03 / T-04** (practice targets `lessons[0]`; per-lesson vs per-class scoping). Every other QA-xx item is QA-specific. My counts below are **this report's** counts, not a replacement for the programme totals in the main audit.

| ID | Sev | Finding | Primary evidence |
|---|---|---|---|
| QA-01 | **P1** | Every page silently discards Supabase `error`; a failed query renders a plausible empty/zero screen instead of an error | `student/page.tsx:29-69`, `teacher/page.tsx:38-65`, `analytics/page.tsx:43-158`, `classrooms/[id]/page.tsx:47-158` |
| QA-02 | **P1** | Graded-result panel cannot distinguish "answers failed to load" from "all answers wrong" — shows "Not yet" for every question | `quest/[assignmentId]/page.tsx:154-165`, `:351-378` |
| QA-03 | **P1** | Teacher surfaces can never read student display names (profiles RLS is owner-only) → every student shows as "Student" | `migrations/202611010001_profiles.sql:18-21`; `teacher/analytics/page.tsx:69-74`; `lib/teacher/analytics.ts:244`; `analytics.ts:140-149` |
| QA-04 | P2 | Onboarding "Stone" marker is rejected by the server enum (client sends `stone`, zod allows `leaf`) — reproducible error on first-run profile | `student/page.tsx:213-218` vs `actions/learning.ts:87` |
| QA-05 | P2 | "Create practice" always targets `lessons[0]`, not the objective's lesson → practice/follow-up attached to the wrong lesson in multi-lesson classes | `classrooms/[id]/page.tsx:357-372` (`:361`) |
| QA-06 | P2 | A student with **zero** assigned lessons is told "Every assigned lesson is complete" (contradicts the header on the same page) | `student/page.tsx:175-180` vs `:297-302` |
| QA-07 | P2 | Unpublishing a challenge that students already submitted silently regresses progression (completed lesson becomes locked/available again) and hides their result | `assessments.ts:336-345`; `student/page.tsx:49-51,98-104`; `quest/page.tsx:70-84,178-179` |
| QA-08 | P2 | `/login` ignores `?setup=required` and `?profile=missing`; `signIn` treats a profile **query failure** as "account not ready" and signs the user out | `login/page.tsx:5-31`; `auth.ts:49-58`; `require-role.ts:32-34` |
| QA-09 | P2 | The canvas student world is dead code: no route imports `StudentWorld`; README/TEST_REPORT describe a world the student home does not render, and `check:world` guards modules nothing mounts | grep: only definition in `features/student-world/components/StudentWorld.tsx:16`; `student/page.tsx:5,310` uses `KnowledgeStem`; `README.md:85-92`; `TEST_REPORT.md:39,46` |
| QA-10 | P2 | No `global-error.tsx`; DB-querying layouts are outside every error boundary → an exception there shows the bare framework 500 | file listing; Next doc `error.md:96,163`; `student/layout.tsx:12-28`, `teacher/layout.tsx:8` |
| QA-11 | P2 | `check:smoke` cannot run in the documented setup: it ignores `.env.local`, defaults to :3001, and lacks credentials → 9 checks NOT VERIFIED even with the app running | `scripts/smoke/run.mjs:16-17,215,236-240`; live probe :3000 only |
| QA-12 | P2 | No automated execution coverage for the grade→XP and intervention chains; the only real evidence is a manual run dated 2026-11-03 | `TEST_REPORT.md:65-99,129-139`; `package.json:5-17` |
| QA-13 | P3 | `notFound()` inside `[assignmentId]`/`[classroomId]` renders the global 404 outside the role shell, and streams **HTTP 200** after the loading boundary has flushed | `quest/page.tsx:42-52`; `classrooms/[id]/page.tsx:34-45`; Next `loading.md:101-120` |
| QA-14 | P3 | Stale copy/doc drift: "Assessments are a later stage" while challenges ship; README lists a checks subset; loader comment claims per-classroom availability though progression is global single-lane | `teacher/page.tsx:135`; `README.md:32-42`; `lib/world/loader.ts:15` vs `lib/world/progression.ts:8-13` |
| QA-15 | P3 | Same lesson renders parsed Markdown on the quest page but raw Markdown (hashes/asterisks visible) in the student-home "Lesson material" accordion | `quest/page.tsx:230` + `lesson-text.tsx:98-130` vs `student/page.tsx:391-393` |
| QA-16 | P3 | A failed submit surfaces the raw Postgres/RPC message to the student (constraint names, internal wording) | `actions/challenges.ts:65-66` |
| QA-17 | P3 | Timestamps are formatted in the **server's** locale/timezone; fact-sheet `submittedAt` is synthetic (`""` or `now()`), currently unused but a trap for any future time-bounded analysis | `quest/page.tsx:356`; `classrooms/[id]/page.tsx:142`; `analytics.ts:134`; `classrooms/[id]/page.tsx:109`; `lib/learning/analysis.ts:173-205` |
| QA-18 | P3 | Sequential query waterfalls: ~11 Supabase round-trips on the classroom page and ~16 on the student home (layout + page) before first paint | `classrooms/[id]/page.tsx:39-158`; `student/page.tsx:29-69`; `student/layout.tsx:12-28` |
| QA-19 | P3 | ≈1,100 LOC of orphaned/duplicated UI (`StudentWorld`+`Hud`+renderer+camera+path+types, `TeacherShell`, `LearningPath`); `teacher-shell.tsx` contains real mojibake; `check:ui` keeps baselines for dead files | grep of imports; `components/shells/teacher-shell.tsx:11,19-20`; `features/learning-path/components/learning-path.tsx` |
| QA-20 | P3 | Only per-app metadata (no per-route titles/descriptions); `/` and `/login` have no error boundary; `overflow-x-clip` on the student shell can silently hide horizontal overflow instead of allowing scroll | `layout.tsx:15-18`; `components/shells/student-shell.tsx:100` |
| QA-21 | P3 | Check scripts print `MODULE_TYPELESS_PACKAGE_JSON` warnings; the committed smoke report contains three PASS rows recorded by hand outside the runner | run output of checks 3–5; `scripts/smoke/run.mjs:352-370`; `SMOKE_TEST_REPORT.md:40-43` |

**P0: 0. P1: 3 (one already reported as T-01/BE-04; two QA-specific — QA-01, QA-02). P2: 9 (two already reported as BE-12 and T-03/T-04). P3: 9. Total: 21.**

---

# 7. Finding details

## QA-01 (P1) — Page-level Supabase errors are silently discarded

**Description.** Every page destructures only `{ data }` from `await supabase.from(...)` and never inspects `{ error }`. The only exception in the whole app is `actions/analysis.ts:30-57`, which was fixed after the "invalid uuid" incident (`TEST_REPORT` defect #1). Pages were not fixed.

**Evidence (VERIFIED by reading).**
- `src/app/student/page.tsx:29-69` — 12 table queries + `auth.getUser`, zero error checks; fallbacks are `{ data: [] }` / `{ data: null }`.
- `src/app/teacher/page.tsx:38-65` — 7 table queries + `auth.getUser`, zero error checks.
- `src/app/teacher/analytics/page.tsx:43-158` — 11 table queries + `auth.getUser`, zero error checks.
- `src/app/teacher/classrooms/[classroomId]/page.tsx:39-158` — 10 table queries; the classroom lookup checks presence only, the other 9 discard `error` entirely.
- `src/app/student/layout.tsx:12-28` — 3 queries, zero error checks.
- `auth.ts:49-58` is the only action that conflates a **query error** with a missing row (see QA-08).

**Reproduction (ASSUMED; requires a failure injection).** With the app signed in, break connectivity to Supabase (or revoke a grant temporarily) and load `/student`, `/teacher`, `/teacher/analytics`, `/teacher/classrooms/<id>`. Each renders its "no data" copy and zero counters with HTTP 200.

**Impact.** A dead backend, expired token or RLS regression is presented to the teacher/student as a *content state*: "no classes", "nothing assigned", "0 answers". In a demo judges cannot tell the difference; in support, the report is actively misleading. This is the same class of failure that produced defect #1 in `TEST_REPORT`.

**Fix.** Destructure and check `error` (or wrap `createSupabaseServerClient` in a `query()` helper) and throw a typed error; let the existing `error.tsx` boundaries render a retry UI. Minimum viable: add `if (error) throw new Error(...)` after each block — the boundaries already exist on both authenticated segments.

**Test.** A unit test that stubs the Supabase client to return `{ data: null, error: { message } }` for each page's queries and asserts the page throws rather than rendering empty copy. Nothing in the current suite does this.

## QA-02 (P1) — Result panel mislabels a read failure as "all answers wrong"

**Description.** `answersBySubmission` is built from `student_answers` (`quest/page.tsx:154-165`). If that query returns null/error, the map is empty. The render path then uses optional chaining: `answer?.is_correct` → falsy → badge **"Not yet"** (`:366-368`); `answer ? … : "—"` → **"Your answer: —"** (`:370`); the correct answer is shown for every question (`:371-373`).

**Evidence.** VERIFIED by reading. The query at `:154-159` destructures only `{ data }`; there is no "answers unavailable" branch.

**Reproduction (ASSUMED).** Sign in as a student with a graded submission, temporarily deny `select` on `student_answers` (or fail the request), reload `/student/quest/<id>`. The score header still shows the stored `score/total` (`:353-355`) while every per-question row says "Not yet" — internally contradictory output.

**Impact.** The single most trust-sensitive screen in the product ("your result") can tell a student they got everything wrong when their answers merely failed to load. Contradicts the project's own honesty rules and could be mistaken for a grading bug.

**Fix.** Treat a missing answer row for a submitted question as an error state: if `submission && !answer` for any question, render "Your result could not be loaded" instead of "Not yet". A single guard at the top of the submitted branch is enough.

**Test.** Component/data test with a submission and zero answer rows asserting no "Not yet" badges.

## QA-03 (P1) — Teachers cannot read student display names

**Description.** `public.profiles` has exactly one SELECT policy, `using ((select auth.uid()) = id)` (`migrations/202611010001_profiles.sql:18-21`). No later migration adds a teacher-facing policy (grep over all migrations + `ALL_MIGRATIONS.sql` + `apply_all.sql`). Teacher pages still join profiles: `classroom_memberships.select("student_id, profiles(display_name)")` (`classrooms/[id]/page.tsx:115`, `actions/analysis.ts:140-143`) and `profiles.select("id, display_name")` (`analytics/page.tsx:69-74`). RLS filters the embedded rows, and every fallback is the literal string `"Student"` (`classrooms/[id]/page.tsx:118`, `analysis.ts:148`, `lib/teacher/analytics.ts:244`). Note teachers *can* read `classroom_memberships` (`0002:106-108`), so rows exist and only the name is unreadable.

**Reproduction (ASSUMED — needs a teacher session; policy text is unambiguous).** As a teacher with a class of two students, open `/teacher/analytics`: "Student insights" lists two rows both named "Student"; open the generated analysis, whose fact sheet lists several identical "Student: n/m correct" lines.

**Impact.** The analytics surface designed to differentiate students cannot name them. In a demo with more than one student the panel looks broken; the learning-analysis prompt also loses the only identifier a teacher would recognise. (`display_name` is also the value the teacher sees nowhere else — there is no roster page.)

**Fix.** One of: (a) a `SECURITY DEFINER` function `public.class_names_in_my_classes()` returning `(student_id, display_name)` with a `teaches_classroom`-style membership check; or (b) a narrow `profiles` SELECT policy `exists (select 1 from classroom_memberships m join classrooms c on … where m.student_id = profiles.id and c.teacher_id = auth.uid())`. Prefer (a) to avoid opening profile enumeration. Add a smoke check that a teacher sees exactly their students' names and no others.

**Test.** `check:smoke` DB/AUTH layer currently has no name-visibility assertion; add one alongside AUTH-02.

**Cross-reference.** Already reported as **T-01** (agent-teacher) and **BE-04** (agent-backend) and carried as a blocking P1 in the main audit. Retained here because it invalidates a surface this QA map covers.

## QA-04 (P2) — "Stone" onboarding marker always fails

**Evidence (VERIFIED by reading).** UI radio values: `student/page.tsx:213-218` → `sprout`, `sun`, `stone`. Server zod enum: `actions/learning.ts:87` → `z.enum(["sprout", "sun", "leaf"])`. Submitting `stone` fails validation and redirects to `/student?error=Choose a name and one of the available character markers.` There is no DB constraint on `avatar_key` (`0002:6` adds a plain `text` column), so only the action blocks it.

**Reproduction.** New student → pick "Stone" → submit. Error banner appears, profile not saved, onboarding card remains.

**Impact.** A visible, dead control on the first-run path; a presenter who picks the third option loses the demo's flow. Default (`sprout`) works, which is why this has not surfaced.

**Fix.** Change the zod enum to `z.enum(["sprout","sun","stone"])` (and confirm the intended icon/DB vocabulary). **Test.** Add an action unit test or a smoke source-check that each rendered avatar value is in the action's enum.

**Cross-reference.** Already reported as **BE-12** and as a P2 in the main audit.

## QA-05 (P2) — Interventions attach to the first assigned lesson, not the objective's lesson

**Evidence.** `classrooms/[classroomId]/page.tsx:357-372` iterates `facts.objectives` but hard-codes `const lessonForObjective = lessons[0];` (`:361`) and posts `lessonId` = that first lesson (`:366`). The objective id may belong to any assigned lesson (`:57-65` builds objectives from all lesson ids). Downstream, `createIntervention` writes both assessments with that (wrong) `lesson_id` (`interventions.ts:110-120`) while setting each question's `objective_id` to the true objective (`:137`).

**Reproduction (ASSUMED; needs a class with ≥2 assigned lessons).** Assign two lessons, approve objectives on the second only, record answers, generate an intervention for an objective of lesson 2. The practice/follow-up then appear on lesson 1's quest (both assessments carry `lesson_id = lesson1`), and `intervention.lesson_id` is lesson 1.

**Impact.** Cross-lesson data linkage is wrong; students see practice for a lesson they have not opened; the before/after baseline picks the wrong challenge (`pairIntervention` keys on lesson); analytics attributes evidence to the wrong lesson. Invisible in a one-lesson demo, which is why it survived.

**Related:** regenerating practice for a second objective of the same lesson upserts the *same* `(lesson_id, kind)` assessments, so two intervention rows share one practice/follow-up pair and the first intervention's questions are replaced. Consider deleting/superseding prior interventions for the lesson.

**Fix.** Resolve the objective's lesson (`objective → lesson_objectives.lesson_id`) and pass that; add `objectiveId`-driven lookup instead of `lessons[0]`.

**Test.** Pure test of the mapping (objective id → lesson id) plus a check:analytics-style fixture with two lessons.

**Cross-reference.** Already reported as **T-03** (and **T-04** covers the per-lesson/per-class scoping collision this worsens).

## QA-06 (P2) — Contradictory empty state on a fresh student home

**Evidence.** `activeQuest` is `undefined` when `quests.length === 0` (`student/page.tsx:145-148`), so the ternary at `:231`/`:297` renders the "Every assigned lesson is complete" panel, while the header paragraph at `:175-176` correctly says "Nothing is assigned yet". The stem section simultaneously shows "Your stem is waiting" (`:409-411`).

**Reproduction (VERIFIED by reading; trivially reproducible with a new student account).** Load `/student` with a student in no class / with no assignment.

**Impact.** First impression of the product for a brand-new student is an incorrect completion claim — a visible contradiction on one screen.

**Fix.** Branch on `quests.length === 0` first (the `EmptyStem` component already exists) and only use the "all complete" panel when `quests.length > 0 && !activeQuest`.

**Test.** Render-level test with `quests=[]` asserting the "complete" copy is absent; or add the empty-state to a scripted browser test once one exists.

## QA-07 (P2) — Unpublish regresses progression and hides prior results

**Evidence.** Completion is derived only from assessments with `status = "published"`: student home (`student/page.tsx:49-51` → `challengeCountByLesson`, `:98-104` → `completedLessonIds`), quest page progression (`quest/page.tsx:70-84` → `publishedRows`), quest rendering (`:120-128`). `unpublishAssessment` sets `status='approved', published_at=null` (`assessments.ts:342-345`) while submissions/answers persist. Consequence: a lesson that was mastered returns to `available`/`locked`; the next lesson gates shut; the student's graded result disappears from the UI (the assessment is no longer in `assessments`), and "Challenge not submitted" is shown (`:216-221`).

**Reproduction (ASSUMED; reversible in DB).** As teacher, publish a challenge → student submits → teacher clicks Unpublish → reload student home/quest.

**Impact.** A single mis-click by a teacher freezes a student's path and hides evidence. Recoverable by republishing, but silent.

**Fix.** Derive completion from `submissions` joined to assessments regardless of current publish status (or keep a completed flag); treat published status as visibility for *new* work only.

**Test.** `check:progression` has no "unpublished after submission" case; add P-18 and P-19.

**Cross-reference.** Related to but distinct from **T-13** (which is the draft→approved status bypass in the same action); this finding is the student-visible progression/visibility regression after a legitimate unpublish.

## QA-08 (P2) — Login page ignores its own setup/profile query params

**Evidence.** `requireRole` redirects to `/login?setup=required` when Supabase is unconfigured (`require-role.ts:14-16`) and to `/login?profile=missing` on a profiles error/missing row (`:32-34`). `src/app/login/page.tsx:5` declares `export default function LoginPage()` with **no `searchParams`**; the only conditional notice is the `configured` prop (`sign-in-form.tsx:8,38-42`), which is computed from env, not the query string. Separately, `auth.ts:49-58` treats an error *or* a missing row identically and calls `signOut()`.

**Reproduction (ASSUMED).** Unset the Supabase env and open `/teacher` → redirected to `/login?setup=required`; the URL says setup is required but the page shows a normal (disabled) form. For `profile=missing`, the page is indistinguishable from a fresh login.

**Impact.** Failure diagnosis is invisible; a transient profiles-query failure signs the user out and tells them their account is not ready. The README's claim that protected pages "redirect to setup guidance" (`README.md:30`) is only half-true.

**Fix.** Read `searchParams` in `LoginPage` and render the two messages; in `signIn`, branch on the profile query's `error` (log it, message "try again") vs no row ("account is not ready").

**Test.** Action test for the error-vs-missing branch; page test for the setup banner.

## QA-09 (P2) — The student world is dead code; documentation still promises it

**Evidence (VERIFIED by grep).** `StudentWorld` is only defined (`features/student-world/components/StudentWorld.tsx:16`); no file imports it. `Hud.tsx`, `systems/renderer.ts`, `systems/camera.ts`, `systems/path.ts` are reachable only from `StudentWorld` and the check script. The live `/student` page imports `KnowledgeStem` (`student/page.tsx:5,310`). `LearningPath` and `TeacherShell` are likewise unimported. Meanwhile `README.md:85-92` ("The student home renders a real, data-driven pixel-art region instead of a mock map…"), `KNOWN_LIMITATIONS.md:194-204` and `TEST_REPORT.md:39,46` all discuss the canvas world as a live surface, and `check:world` exercises the orphan modules.

**Impact.** Reviewers/judges reading the README expect a canvas world on `/student` and will not find it; conversely `check:world` creates false confidence that the world surface works, because nothing mounts it. Also inflates the maintenance/QA surface (≈1,100 LOC across the world bundle and the two superseded components) and `check:ui` baselines.

**Fix.** Decide the product intent: if KnowledgeStem is the shipped home, move the world feature out of `src/` (or behind an explicit flag), delete or archive the duplicate shells, and correct `README.md`/`TEST_REPORT` references; if the world is meant to ship, re-mount `StudentWorld` and treat its browser verification as a release gate.

**Test.** A route-level assertion that `/student` renders a canvas, or (if removed) a build-level check that no orphan module remains.

## QA-10 (P2) — No global error boundary; layout errors escape

**Evidence.** File listing: no `src/app/global-error.tsx`, no `src/app/error.tsx`. Next 16 docs (`node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/error.md:96`): "`error.js` … does **not** wrap the `layout.js` … above it in the same segment. To handle errors in the root layout, use `global-error.js`." Both role layouts perform Supabase queries (`student/layout.tsx:12-28`, `teacher/layout.tsx:8`); a throw there (client construction, cookie API failure) is uncaught.

**Impact.** A blank/unstyled framework 500 with no NABTA chrome and no reset affordance. Recovery requires a manual reload; the app looks crashed. Low probability (supabase-js usually returns errors rather than throwing) but high blast radius.

**Fix.** Add `src/app/global-error.tsx` (client, own `<html>/<body>`, NABTA styling + retry) and/or move layout data fetching into the pages so the existing segment boundaries cover it.

**Test.** A throw-boundary smoke: temporarily throw in a layout query, assert the global UI renders (manual, or Playwright once available).

## QA-11 (P2) — `check:smoke` cannot run in the documented environment

See §3.2 for the full prerequisite table. Root causes: (a) no dotenv — env must be exported in the shell even though `.env.local` exists; (b) default base URL :3001 while the app runs on :3000; (c) no student credentials or service-role key; (d) it writes `docs/SMOKE_TEST_REPORT.md`, so a read-only auditor cannot run it.

**Impact.** The only suite that exercises route guards and RLS is effectively non-runnable without undocumented shell setup, so its 9 DB/AUTH assertions stay NOT VERIFIED and the committed report's numbers look better than the actual automated coverage.

**Fix.** Load `.env.local` explicitly (as `check_live_provider.cjs:20-38` does) or document the exact export commands; default `SMOKE_BASE_URL` to :3000 or read PORT from `.env.local`; support a `--no-write` mode.

**Test.** `npm run check:smoke` from a clean shell against a running app should reach the HTTP layer without extra exports.

## QA-12 (P2) — No automated execution coverage of grading/XP/interventions

The pipeline's most consequential stages (submit → grade → XP → achievements; intervention → practice → follow-up → comparison) have **no automated execution test**. What exists is (a) pure-function suites for the analytics/comparison maths, (b) mock-AI suites, and (c) static source-text assertions in `check:smoke` S-01/S-02/S-03/S-14. The only evidence a real submission ever executed is the manual `TEST_REPORT` run of 2026-11-03 (D2–D6 PASS), whose status cannot be re-proven without a database. **Fix/test:** a seeded test account + one scripted submission per assessment kind, or a SQL test fixture that calls `submit_challenge()` twice and asserts one `xp_transactions` row; wire it into an npm script.

## QA-13 (P3) — `notFound()` loses the shell and may return HTTP 200

Next 16 docs (`loading.md:101-120`): streaming responses start at 200; `notFound()` before streaming preserves 404. Both dynamic routes have a `loading.tsx` in an ancestor segment, so a `notFound()` thrown from the page after its data fetch typically arrives **after** the fallback has flushed → HTTP 200 with a 404 UI (with `noindex`). Also, the nearest `not-found.tsx` is the root one, so the student/teacher shell is not rendered (docs `not-found.md: "Because it renders inside your root layout"`). **Impact:** monitoring/QA scripts that assert 404 will misjudge; users lose navigation when a deep link is stale. **Fix:** segment-level `not-found.tsx` files that keep the shell (and, if a real 404 status matters, move the id validation before any Suspense fallback or accept 200+noindex). **Test:** HTTP status assertion in a signed-in smoke run.

## QA-14 (P3) — Stale copy and documentation drift

- `teacher/page.tsx:135`: "Assessments are a later stage." — challenges, grading and XP are implemented.
- `README.md:32-42` lists only 5 checks; `package.json` has 8 scripts (build/typecheck/check:*).
- `lib/world/loader.ts:15` says "available — the first not-yet-studied assignment **in each classroom**", but `resolveProgression` is a single global lane (`progression.ts:8-13`).
- `KNOWN_LIMITATIONS.md:130-142` is dated 2026-11-01 and says stages 5–8 were never executed; `TEST_REPORT.md` (2026-11-03) partially supersedes it.
- `docs/SMOKE_TEST_REPORT.md:6` names `http://localhost:3000` while the runner defaults to :3001.

**Fix:** a docs pass gated to the same release as the demo; keep a single "current status" doc and link the others.

## QA-15 (P3) — Lesson Markdown rendered inconsistently

`LessonText` (`lesson-text.tsx:98-130`) renders headings/bold/lists for the quest page (`quest/page.tsx:230`), while the student home material accordion prints the raw content with `whitespace-pre-wrap` (`student/page.tsx:391-393`). A lesson containing `## Topic` shows "## Topic" in one place and a styled heading in the other. **Fix:** reuse `LessonText` in the accordion. **Test:** snapshot the accordion with markdown content.

## QA-16 (P3) — Raw RPC error text shown to students

`actions/challenges.ts:65-66` puts `error.message` into the redirect query string. A duplicate-submit or constraint failure can therefore display internal SQL wording. **Fix:** map known RPC errors to friendly copy and log the raw message server-side. **Test:** assert no "duplicate key"/"violates" wording can reach the query param.

## QA-17 (P3) — Server-time/locale assumptions and synthetic timestamps

- `quest/page.tsx:356` `new Date(submission.submitted_at).toLocaleString()` and `classrooms/[id]/page.tsx:142` `toLocaleString(undefined, …)` format in the **server's** locale/timezone; a deployed server in UTC will show a Dubai teacher/student times shifted by 4h.
- `classrooms/[id]/page.tsx:109` sets `submittedAt: ""` and `actions/analysis.ts:134` sets `new Date().toISOString()` for every answer. `buildAnalysisFacts` never reads `submittedAt` (`lib/learning/analysis.ts:173-205`), so this is dead today — but `TEST_REPORT` F2's "scope must be time-bounded" reconciliation cannot be reproduced from the stored `evidence_snapshot`, and a future time-bounded analysis would silently misbehave.
**Fix:** format with an explicit `timeZone: "Asia/Dubai"` (or the classroom's zone), and either populate `submittedAt` from the row or delete the field. **Test:** unit test formatting with a fixed TZ env.

## QA-18 (P3) — Query waterfalls

`classrooms/[id]/page.tsx:39-158` awaits ~10 sequential table queries (classroom → assignments → objectives → assessments → questions → submissions → answers → members → facts → analyses → interventions → completion) plus the layout's role check, and `student/page.tsx:29-69` awaits 12 sequential queries on top of the layout's 3. Each is a separate PostgREST round-trip; on a 100 ms link that is >1 s of serial latency before first byte, multiplied by `force-dynamic` on every navigation. **Fix:** batch the independent ones with `Promise.all` (objective/assessment/question/member rows are independent) and/or embed relations. **Test:** add a timing guard or at least count round-trips in dev logs.

## QA-19 (P3) — Orphaned/duplicated modules and a mojibake file

`StudentWorld.tsx` (524 lines), `Hud.tsx` (69), `renderer.ts` (148), `camera.ts` (52), `path.ts` (47), `types.ts` (58) form an unmounted world (QA-09). `components/shells/teacher-shell.tsx` (112 lines) is superseded by `workspace-shell.tsx` and is **not imported**; it contains real double-encoded text (`:11 "Teacher shell â€” Phase 1."`, `:19-20 glyphs "â–¦"/"â–¤"` — confirmed by the 22 non-ASCII bytes and a UTF-8 read). `features/learning-path/components/learning-path.tsx` (163 lines) is also unimported. `check:ui` still maintains hex/type-size baselines for these files (`scripts/design/check_ui.mjs:22-75`). **Fix:** delete or archive orphans, then lower the check:ui baselines in the same change (the guard explicitly allows baselines to fall). **Test:** a `knip`-style unused-export check or a simple import-graph script.

## QA-20 (P3) — Metadata, root boundaries, overflow handling

All routes share one `<title>`/description (`layout.tsx:15-18`) — every tab reads "NABTA | Learn. Play. Grow.", which also makes browser-based QA/screenshot tooling harder. `/` and `/login` have no error boundary (QA-10). `student-shell.tsx:100` uses `overflow-x-clip`, so any horizontally overflowing content (long unbroken strings in lesson text, wide tables, future charts) is clipped rather than scrollable — a silent failure mode for a demo on a narrow projector. **Fix:** per-route `metadata` exports; root error UI; prefer `overflow-x-auto` on content containers over clipping on the shell.

## QA-21 (P3) — Check-suite hygiene

Checks 3–5 print `MODULE_TYPELESS_PACKAGE_JSON` warnings (Node repares the `.ts` files as ESM) — noisy but exit 0. `docs/SMOKE_TEST_REPORT.md:40-43` records DB-07/DB-08/DB-09 as PASS from a manual SQL-editor session, and the runner reproduces those as hard-coded rows unless `SMOKE_SKIP_EXTERNAL=1` (`run.mjs:352-370`) — legitimate, but the report does not separate "observed now" from "recorded earlier" per row, which weakens its audit value. **Fix:** add `"type": "module"` to the scripts' package boundary (or rename to `.mts`), and tag externally-recorded rows in the report.

---

# 8. Responsive / reliability observations (file:line)

There is **no P0/P1 responsive defect** in the live routes, and no live route uses a fixed viewport height. Verified/assumed specifics:

| # | Observation | Evidence | Risk |
|---|---|---|---|
| R1 | Quest page's two-column grid uses fixed 680px/21rem tracks; `minmax(0,680px)` can shrink, so there is **no overflow**, but at 1024–1279 px the lesson column collapses to ≈344 px (viewport 1024 − 256 rail − 64 padding − 336 aside − 24 gap). Historical screenshot `docs/ui-redesign/stage-c/quest-1024.png` confirms the narrow-but-fitting result. | `quest/page.tsx:196`; `student-shell.tsx:198-200` | Low (readability only). Re-check on the final demo viewport (1920×1080 and 1366×768). |
| R2 | Only the orphaned world uses a viewport-locked height (`h-[100dvh]`) and full-bleed canvas; no live route does. | `StudentWorld.tsx:370-374` | None while orphaned; becomes relevant if re-mounted (QA-09). |
| R3 | Mobile navigation reserves `pb-28` under the fixed bar and honours `env(safe-area-inset-bottom)`; landing/student surfaces use `min-h-screen`, not fixed heights. | `student-shell.tsx:198,205-206`; `workspace-shell.tsx:174,185-186`; `layout.tsx:26` | Low. |
| R4 | `overflow-x-clip` on the student shell turns horizontal overflow into silent clipping. | `student-shell.tsx:100` | Low/medium for long unbroken content. |
| R5 | Fixed medallion sizes (`size-13/15/22`) are intentional and responsive-safe; `--stem-offset` scales 15/34/64 px by breakpoint. `--dir` in the stem transform is never defined, so the wave is not mirrored for RTL (RTL is deferred). | `lesson-stem.tsx:126,213`; `globals.css:262-269` | Low (RTL out of scope). |
| R6 | Analytics chart is an SVG `viewBox` 760×240 at `w-full` — scales correctly; intervention grid is fixed `grid-cols-3` (three short columns) — tight but valid at 320 px. | `dashboard.tsx:191-207,473-477` | Low. |
| R7 | Login page is a `min-h-screen` two-column grid below `lg`; it scrolls on short screens rather than clipping. | `login/page.tsx:7` | Low. |

---

# 9. Out-of-scope observations for other auditors (not counted above)

1. **Owner-check reliance in three teacher actions.** `updateQuestion` (`assessments.ts:232-243`), `deleteQuestion` (`:265-272`) and `unpublishAssessment` (`:336-345`) fetch by id only and rely on RLS rather than `.eq("teacher_id", …)`. If the `questions`/`assessments` policies are correct this is safe; there is no executed test proving it (AUTH section of `TEST_REPORT` was **not run**). Worth a static policy review + one signed-in cross-teacher probe.
2. **Cross-teacher data in analytics.** `teacher/analytics/page.tsx:128-157` filters submissions by `student_id ∈ my students` but not by assessment ownership; whether foreign-assessment rows can appear depends entirely on `submissions`/`student_answers` RLS. Not proven either way here.
3. **Student analytics fixity.** `answers` in `buildAnalysisFacts` counts every answer row, including retakes — confirmed in code (`lib/learning/analysis.ts:173-205`) and already documented (`KNOWN_LIMITATIONS.md` §5a). Nothing in the QA suites would catch a change to this behaviour.
4. **`profiles` grants.** `authenticated` holds `update (display_name, avatar_key, onboarding_completed)` only (`0002:9`) — role escalation appears blocked at the grant layer; no executed test.

---

# 10. What I could not verify (and why)

| Item | Reason |
|---|---|
| Any signed-in route rendering, empty states, result panel | No credentials; actions would mutate the demo DB. |
| RLS behaviour (names, cross-class reads, answer keys) | Needs authenticated sessions / SQL editor (QA-03 is a policy-text conclusion, not a runtime observation). |
| HTTP status of `notFound()` inside `[id]` routes | Requires a signed-in session (anonymous requests redirect first). |
| `npm run build` | Dev server live on :3000; `docs/DEPLOYMENT.md:118` warns they share `.next`. |
| `check:smoke`, `check:live` | Task constraints; prerequisites documented in §3.2/§3.3. |
| Visual regression at 390/768/1024/1440 | No browser tooling available in this session (`node_modules` has no Playwright/Puppeteer). Only historical screenshots under `docs/ui-redesign/**` were available and were used as indicative evidence only. |
| Performance under load | No load tooling; QA-18 is a static round-trip count. |

---

# 11. Suggested immediate actions for the demo

1. Fix QA-01/QA-02 (a failing backend must never look like "no data"). At minimum add `if (error) throw` in the four page loaders and a "result unavailable" guard in the submitted branch — the error boundaries already exist.
2. Fix QA-04 (one-line zod change) and QA-06 (one branch) — reproducible in seconds, visible on the demo's first screens.
3. Fix QA-03 (teacher name visibility) before any multi-student demo; otherwise the analytics panel shows duplicate "Student" rows.
4. Run `check:smoke` once with `SMOKE_BASE_URL=http://localhost:3000`, exported env and two accounts, so the 9 NOT VERIFIED items become evidence — then run one real submission to re-establish the grade/XP path that `TEST_REPORT` last proved on 2026-11-03.
5. Delete or clearly label the orphaned world/shell code and update `README.md` so a reviewer's expectation matches `/student`.

---

# 12. Appendix — command log (VERIFIED)

```
npx tsc --noEmit                         -> exit 0, no output
npm run lint                             -> exit 0, no output
npm run check:world                      -> exit 0, PASSED: 6 nodes on path, 208 objects, sampler/camera/medallion checks ok (fit zoom 1.64); XP + level mirror matches the SQL expectations
npm run check:progression                -> exit 0, PROGRESSION  PASS 17  FAIL 0
npm run check:analytics                  -> exit 0, ANALYTICS  PASS 28  FAIL 0
npm run check:ai                         -> exit 0, 6/6 sub-suites PASSED
node scripts/design/check_ui.mjs         -> exit 0, UI  PASS 4  FAIL 0
curl.exe routes (anonymous)              -> 200 / 200 / 307 / 307 / 307 / 307 / 307 / 404 / 404
```

Environment key inventory (names only, never values):
- `.env.local`: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `AI_BASE_URL`, `AI_MODEL`, `AI_API_KEY` — **set**; `AI_PROVIDER`, `GEMINI_API_KEY` — **absent**.
- Shell: `SMOKE_BASE_URL`, `SMOKE_STUDENT_EMAIL`, `SMOKE_STUDENT_PASSWORD`, `SMOKE_SKIP_EXTERNAL`, `SUPABASE_SERVICE_ROLE_KEY`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `AI_PROVIDER`, `GEMINI_API_KEY`, `AI_API_KEY`, `AI_MODEL`, `AI_BASE_URL` — **all unset**.
