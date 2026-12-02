# Agent 1 — Product & Student Experience Audit

**Repository:** `C:\Users\gamex\Documents\ChatGPT\Ai Teacher Agent`
**Commit audited:** `c508013` (`fix(a11y): final contrast pass on teacher panels and student stem counter`), 2026-11-13
**Audit date:** 2026-11-14
**Mode:** READ-ONLY. No source, migration, RLS, auth, AI or database file was modified. The only file written is this report.

---

## 1. Scope note

This audit covers the student half of NABTA: first-run onboarding, the student shell/navigation, lesson
discovery and the progression/stem model, the quest page (material, companion "ask", challenge submission),
grading feedback, XP/level and achievement display, the student evidence panel, and loading/error/empty
states on student routes.

The method was a query-to-render trace: every Supabase query on a student route was followed into the
component tree, then into the server action or SQL RPC that produces the data, then into the RLS policy and
column grant that authorises it, then cross-checked against the checks and documents that claim it is tested.
Every finding cites `file:line`.

**What I could not do, and why** (these are evidence limits, not silent assumptions):

- No authenticated student session and no database access exist in this read-only session, so no finding
  below is a live-browser reproduction unless a document in the repo records one. Static defects are proven
  from code; behavioural consequences are marked as such.
- No paid AI call was made and no live provider was exercised (also forbidden by the brief).
- Migration *application state* was not probed; the repo migration files are treated as the intended schema
  (see also "BLOCKED / not verified" at the end).

**Checks run in this audit** (no writes, no AI, no DB):

| Check | Result |
|---|---|
| `npm run typecheck` | PASS (exit 0) |
| `npm run lint` | PASS (exit 0) |
| `node --experimental-strip-types scripts/world/check_progression.mjs` | PASS 17 / FAIL 0 (exit 0) |
| `node --experimental-strip-types scripts/student-world/check_systems.mjs` | PASSED (exit 0) |

Both node scripts print a `MODULE_TYPELESS_PACKAGE_JSON` warning on stderr; exit codes are 0.

### Files inspected

Student routes and shells
- `src/app/student/layout.tsx`
- `src/app/student/page.tsx`
- `src/app/student/quest/[assignmentId]/page.tsx`
- `src/app/student/loading.tsx`
- `src/app/student/error.tsx`
- `src/app/not-found.tsx`
- `src/components/shells/student-shell.tsx`

Learning-path / stem feature
- `src/features/learning-path/components/lesson-stem.tsx`
- `src/features/learning-path/components/stem-track.tsx`
- `src/features/learning-path/components/learning-path.tsx` (dead code — see STUD-18)
- `src/features/learning-path/components/lesson-text.tsx`
- `src/features/learning-path/components/companion-jump.tsx`
- `src/features/learning-path/components/scroll-to-hash.tsx`
- `src/features/learning-path/lib/geometry.ts`
- `src/features/student-world/types.ts`
- `src/features/student-world/components/StudentWorld.tsx`, `Hud.tsx`, `systems/*` (dead code — STUD-18)

Progression / world logic
- `src/lib/world/progression.ts`
- `src/lib/world/loader.ts`
- `src/lib/learning/xp.ts`

Actions and auth used by student surfaces
- `src/app/actions/learning.ts`
- `src/app/actions/challenges.ts`
- `src/app/actions/companion.ts`
- `src/app/actions/auth.ts` (read for flow context)
- `src/lib/auth/require-role.ts`
- `src/lib/auth/action-role.ts`
- `src/lib/supabase/server.ts`
- `src/app/login/page.tsx`, `src/app/login/sign-in-form.tsx`

Shared UI used by student surfaces
- `src/components/ui/index.tsx` (ProgressBar, XPMeter, Avatar)
- `src/components/ui/icon.tsx`
- `src/app/globals.css` (stem direction/offset variables only)

Database schema / RLS / RPC
- `supabase/migrations/202611010001_profiles.sql`
- `supabase/migrations/202611010002_stage3_learning_core.sql`
- `supabase/migrations/202611010003_lesson_study_progress.sql`
- `supabase/migrations/202611010005_stage5_challenges.sql`
- `supabase/migrations/202611010006_stage6_study_quests.sql`
- `supabase/migrations/202611010008_stage8_companion.sql`
- `supabase/migrations/202611010009_stage8_interventions.sql`
- `supabase/migrations/202611010011_fix_student_lessons_policy.sql`
- `supabase/migrations/202611010013_fix_correlated_policies.sql`
- `supabase/migrations/202611010014_answer_keys_least_privilege.sql`
- `supabase/migrations/202611010015_world_foundation.sql`
- `supabase/seed_demo.sql` (student state used for reproductions)

Checks / docs cross-read
- `scripts/world/check_progression.mjs`
- `scripts/student-world/check_systems.mjs`
- `scripts/smoke/run.mjs`
- `docs/KNOWN_LIMITATIONS.md`, `docs/TEST_REPORT.md`, `docs/SMOKE_TEST_REPORT.md`, `docs/E2E_VERIFICATION.md`
- `docs/ui-redesign/S3-HANDOFF.md`, `docs/ui-redesign/S4-HANDOFF.md`
- `DEVELOPMENT_LOG.md`

---

## 2. Findings table

**P0 = 0 · P1 = 1 · P2 = 8 · P3 = 13**

| ID | Severity | Class | One-line |
|---|---|---|---|
| STUD-01 | **P1** | CONFIRMED DEFECT | Onboarding "Stone" marker is rejected by server validation (`stone` offered, `leaf` allowed), so profile save fails and the typed name is lost. |
| STUD-02 | P2 | CONFIRMED DEFECT | "Learner marker" is saved to `profiles.avatar_key` but never rendered by any surface; the onboarding copy promises a visible marker. |
| STUD-03 | P2 | CONFIRMED DEFECT | Shell "Ask" deep link can point at a **locked** assignment (first-not-studied ≠ current), and the server redirect drops `#ask`. |
| STUD-04 | P2 | CONFIRMED DEFECT | Lesson completion is calculated two different ways: Home/stem count challenge submissions only, the quest guard counts **any** published assessment; practice/follow-up can silently unlock the next lesson. |
| STUD-05 | P2 | CONFIRMED DEFECT | The Home "Level / XP" progress bar actually renders lesson-completion %, not XP into the level (seeded account shows a full bar at 18 XP / Level 1); the bar also has an empty accessible name. |
| STUD-06 | P2 | CONFIRMED DEFECT | "What your answers show" aggregates **every** attempt, so retaking an activity double-counts correct/total (same defect class already documented for teacher analytics). |
| STUD-07 | P2 | POTENTIAL RISK | Supabase query `error`s are never checked; a DB/RLS/schema failure is rendered as a legitimate empty state ("Nothing is assigned yet", onboarding again, "not published"). |
| STUD-08 | P2 | CONFIRMED DEFECT | Locked-node copy says "Finish the earlier lesson **in this class**" but progression is a single global lane across all classrooms. |
| STUD-09 | P2 | POTENTIAL RISK | No per-student throttle/quota on companion questions (or submissions); once a live provider is enabled each "Ask" is an unbounded paid call. |
| STUD-10 | P3 | CONFIRMED DEFECT | Copy "Studying it still moves your path forward" is false — studying never completes a lesson nor unlocks the next one; stale code comments say the opposite. |
| STUD-11 | P3 | CONFIRMED DEFECT | Achievement descriptions and the XP ledger reason describe challenges, but the RPC awards them for practice/follow-up submissions too. |
| STUD-12 | P3 | CONFIRMED DEFECT | The shell marks "Ask" as the current page location on every quest page (`aria-current="location"`), and its Ask link leaves the lesson being reviewed. |
| STUD-13 | P3 | CONFIRMED DEFECT | Dead/misleading affordances: non-interactive greeting chevron, quick actions pointing at sections that don't exist pre-onboarding, "Material: N to read" with no read state, "Profile" listed under "Not available yet". |
| STUD-14 | P3 | MISSING FEATURE | No way to change display name or marker after onboarding; no `/student/profile` destination, although the onboarding copy and nav imply one. |
| STUD-15 | P3 | MISSING FEATURE | No feedback moment when XP/level/badge is earned; the quest page's post-submit banner mentions neither, and there is no XP ledger or locked-badge catalogue. |
| STUD-16 | P3 | IMPROVEMENT | The quest route falls back to the Home skeleton (no `quest/.../loading.tsx`), and submit/ask/onboarding forms have no pending state. |
| STUD-17 | P3 | IMPROVEMENT | Home runs 12 sequential Supabase queries per render and the layout repeats 3 of them (plus a second client and second `getUser()`). |
| STUD-18 | P3 | IMPROVEMENT | A second, contradicting progression implementation and a dead 2D world remain in-tree; `check:world` tests the unused renderer; docs still say the 2D world is the student UI. |
| STUD-19 | P3 | CONFIRMED DEFECT | The quest progress sidebar says "Challenge not submitted" for lessons that have no challenge at all. |
| STUD-20 | P3 | CONFIRMED DEFECT | `?submitted=1` / `?error=` banners persist in the URL and re-show stale state on reload; there is no student-level 404 (a bad quest link sends the student to the marketing landing page). |
| STUD-21 | P3 | MISSING FEATURE | No retake affordance even though the schema stores multiple attempts; the submit form is permanently hidden after first submission (documented as a limitation). |
| STUD-22 | P3 | UNVERIFIED ASSUMPTION | Onboarding is not enforced — a deep link to a quest bypasses the profile card — and no requirement states whether that is intended. |

---

## 3. Findings in detail

### STUD-01 — P1 — Onboarding "Stone" marker fails validation and loses the form input
**Description.** The onboarding card offers three markers: `sprout`, `sun`, `stone`
(`src/app/student/page.tsx:212-224`, value list at `:213-215`). The server action validates
`avatarKey` as `z.enum(["sprout", "sun", "leaf"])` (`src/app/actions/learning.ts:87`). Choosing
**Stone** can therefore never validate; `leaf` is accepted but no UI ever submits it. The action
redirects to `/student?error=Choose a name and one of the available character markers.`
(`src/app/actions/learning.ts:88-89, 92`).

Because the redirect re-renders the onboarding card from the stored profile, the typed display name is
discarded (`defaultValue={profile.display_name}`, `src/app/student/page.tsx:207`) and the marker resets to
Sprout (`defaultChecked={avatar.value === "sprout"}`, `:218`).

**Evidence.** `src/app/student/page.tsx:212-224`; `src/app/actions/learning.ts:84-95`;
`profiles.avatar_key` is nullable text with no CHECK (`supabase/migrations/202611010002_stage3_learning_core.sql:3-9`),
so the mismatch is purely application-level.

**Reproduction.** Sign in as a student with `onboarding_completed = false`; on `/student` enter a name,
select **Stone**, submit. Expected: profile saved, home shown. Actual: error alert, form still shown with the
old name and Sprout selected.

**Role / impact.** New student (first-run). One of three first-run personalisation options is a dead end;
the error message ("Choose a name and one of the available character markers") does not explain what was
wrong, and the name they just typed is lost. Any student who prefers the third marker cannot onboard with it.

**Recommended fix.** Decide the canonical marker set. If the UI is authoritative, change the enum to
`["sprout","sun","stone"]`; if `leaf` is canonical, relabel the third option. Add a shared constant consumed
by both the form and the validator so they cannot drift. Preserve submitted values on validation failure
(return field state instead of redirecting) or, better, use a client `useActionState` form like
`src/app/login/sign-in-form.tsx`.

**Test to verify.** Unit/action test: every marker value rendered by the form passes the action's zod schema
(a one-line property test over the rendered option list). Browser: choose Stone → submit → `/student` shows
the stem, not the card; select Stone again after a forced error and confirm selections survive.

---

### STUD-02 — P2 — The chosen "learner marker" is stored but never shown anywhere
**Description.** `avatar_key` is written on onboarding (`src/app/actions/learning.ts:91`) and selected on the
home page (`src/app/student/page.tsx:32`), but no component renders it. `Avatar` is initial-and-tone based
(`src/components/ui/index.tsx:239-264`) and both student surfaces pass only `name`
(`src/app/student/page.tsx:158`, `src/components/shells/student-shell.tsx:148,172`). Teacher surfaces also
read only `display_name` (`src/app/teacher/classrooms/[classroomId]/page.tsx:115-118`,
`src/app/actions/analysis.ts:142-148`). The grep for `avatar_key` in `src/` returns five line hits across two
files, all on the write/select side.

The onboarding copy says "Choose a learner marker and the name your teacher will see"
(`src/app/student/page.tsx:204`), which implies both are visible; only the name is.

**Evidence.** `grep -n avatar_key src` → `learning.ts:87,88,91`, `student/page.tsx:32,218`;
`src/components/ui/index.tsx:239-264`; teacher selects at the paths above.

**Reproduction.** Onboard with **Sun**, then inspect the home header, desktop rail, mobile top bar, and the
teacher classroom/analytics surfaces. No marker appears anywhere.

**Role / impact.** Student (and teacher view). The only personalisation choice in onboarding has zero visible
effect, so the promise in the copy is false. Combined with STUD-01 the marker feature is effectively
non-functional for two of three options.

**Recommended fix.** Either render `avatar_key` (e.g. a small icon next to the student's name in the shell,
home greeting, and teacher roster, with a migration-free icon map) or remove the picker and the card copy
until the art exists. Do not keep storing a value the product never uses.

**Test to verify.** Component test/snapshot: for each valid marker, the shell avatar renders the mapped
glyph. E2E: onboard with Sun → the shell avatar changes; teacher classroom roster renders the same marker.

---

### STUD-03 — P2 — Shell "Ask" can deep-link to a locked lesson, and the redirect loses `#ask`
**Description.** The student layout computes the Ask destination as the **first assignment not present in
`lesson_study_progress`**, falling back to the first assignment
(`src/app/student/layout.tsx:19-28`). That is *not* the current lesson. After a student uses "Mark this
lesson studied" on lesson 1 (or after any submission, which also inserts a study row —
`supabase/migrations/202611010006_stage6_study_quests.sql:262-267`), the first not-studied assignment is
lesson 2. Lesson 2 is still **locked** because completion is what unlocks (`src/lib/world/progression.ts:30-52`).
The shell item therefore builds `/student/quest/2#ask` (`src/components/shells/student-shell.tsx:95`).

Server-side, the quest guard sees lesson 2 as `locked` and does
`redirect('/student/quest/<currentId>')` (`src/app/student/quest/[assignmentId]/page.tsx:98`). A URL fragment
is never sent to the server and `redirect()` returns none, so the student lands on the current lesson page at
the top — not on the companion. `ScrollToHash` exists precisely to handle `#ask`
(`src/features/learning-path/components/scroll-to-hash.tsx:13-17`), but it only runs when the hash survives.

**Evidence.** `src/app/student/layout.tsx:18-28`; `src/components/shells/student-shell.tsx:92-97,119,183-193`;
`src/app/student/quest/[assignmentId]/page.tsx:54-99`; `src/lib/world/progression.ts:57-68`;
`src/features/learning-path/components/scroll-to-hash.tsx:14-17`. The Home page's own Ask button is correct
because it uses the resolved `activeQuest` (`src/app/student/page.tsx:183`), which highlights the difference.

**Reproduction.** Two assignments exist. Open the current (lesson 1) quest, click **Mark this lesson studied**,
return to `/student`, then tap **Ask** in the desktop rail (or the mobile bottom bar). Expected: companion
opens on the current lesson. Actual: navigation returns to lesson 1 at the top; the floating `Ask NABTA` pill
is the only way to reach `#ask`.

**Role / impact.** Student. A primary shell destination silently degrades in a very common state (after the
first study click, and in every multi-lesson class). The fallback pill hides the bug from reviewers who do not
watch the URL.

**Recommended fix.** Derive the Ask target from the same progression input the Home page uses (current =
first not-completed lesson, preferring `studied` → `available` → `waiting`, with completed lessons only as a
final fallback). Either include completion data in the layout query or pass the resolved current assignment
down from the page. Additionally preserve the hash: have the quest page redirect with
`?from=ask` (or set the hash client-side after redirect) so `ScrollToHash` can still reach `#ask`.

**Test to verify.** Integration test (authenticated) with ≥2 assignments: mark lesson 1 studied, load
`/student`, resolve the Ask link, assert it equals `/student/quest/<current>#ask`; follow it and assert
`window.location.hash === "#ask"` and `#ask` is at the top of the viewport. Add a pure unit test for the
"current assignment for the shell" helper.

---

### STUD-04 — P2 — Two different completion definitions; the guard can unlock what the stem shows locked
**Description.** The student-visible status of a lesson comes from `buildWorldQuests`, fed by the Home page,
which counts **only** published `kind = 'challenge'` assessments (`src/app/student/page.tsx:49-51`) and marks
`completed` when a submission exists for such an assessment (`:98-104`). The loader additionally treats
"has assessment" as "challenge has questions > 0" (`src/lib/world/loader.ts:45-52`, via
`src/app/student/page.tsx:87-96`).

The quest route uses different logic: it loads **all** published assessments regardless of kind
(`src/app/student/quest/[assignmentId]/page.tsx:70-79`) and marks a lesson completed when the student has a
submission for **any** of them. `decideLessonAccess` then treats the first lesson not meeting *that*
definition as current and allows it (`src/lib/world/progression.ts:30-68`).

The submission path also does not restrict kind: `submitChallenge` accepts any published assessment of the
lesson (`src/app/actions/challenges.ts:38-63`) and calls `submit_challenge`, whose only status gate is
`published` (`supabase/migrations/202611010006_stage6_study_quests.sql:167-184`) — despite the RPC's own
comment claiming it "rejects anything that is not a published challenge" (`:131-136`). XP is awarded for any
submission through the same formula (`:242-256`), while the UI previews XP only on the challenge
(`src/app/student/quest/[assignmentId]/page.tsx:316`).

Consequence: a student who has a class-wide practice/follow-up published on their current lesson (a teacher
assigns an intervention — `src/app/actions/interventions.ts:105,211-236`) can submit the **practice** first.
The guard then considers the lesson complete, so a direct URL to the next lesson is allowed — while the Home
stem still shows that next lesson as `locked` with "Finish the earlier lesson…".

**Evidence.** Home: `src/app/student/page.tsx:49-51,87-96,98-104`; guard: `src/app/student/quest/[assignmentId]/page.tsx:58-99`;
pure rules: `src/lib/world/progression.ts:30-52`; RPC: `supabase/migrations/202611010006_stage6_study_quests.sql:131-136,167-184,242-256`;
submit action: `src/app/actions/challenges.ts:21-71`. The intended contract ("A lesson without a published
assessment does not count as complete and does not unlock the next one") is stated in
`docs/ui-redesign/S4-HANDOFF.md:205-212` but does not define *which* assessment kinds complete a lesson.

**Reproduction.** Teacher approves/assigns an intervention on lesson 1 for the class, so practice and
follow-up become `published`. As a student who has not submitted the challenge, open lesson 1, submit the
practice (second form on the page), return to `/student` (challenge still "not submitted", next node still
locked), then navigate directly to `/student/quest/<lesson2>` — the guard allows it.

**Role / impact.** Student. This breaks the central mastery gate ("completed = graded challenge") in a hidden
way, and it makes Home and the quest route disagree about who is where. It also lets XP be earned for
activities the UI frames as "not graded as mastery" (`src/app/student/quest/[assignmentId]/page.tsx:28`)
without any preview. No data corruption occurs, but the student's visible path and the enforced path differ.

**Recommended fix.** Pick one definition and apply it everywhere. Recommended: *lesson completion = a graded
submission for the lesson's published `challenge` assessment*; practice/follow-up evidence is additive but
never unlocks. Implement it once (e.g. in `src/lib/world/progression.ts` as a pure `isLessonComplete`
helper) and feed both the loader and the guard the same challenge-only completion set. Fix the RPC/action
comments, and decide explicitly whether practice awards XP (if yes, preview it; if no, reject non-challenge
kinds in the action/RPC).

**Test to verify.** Pure test: given rows where a practice is submitted but the challenge is not, `current`
must remain the challenge-less lesson and `decideLessonAccess(next)` must be denied. Integration: submit a
practice on the current lesson and assert `/student/quest/<next>` redirects back. Also assert the Home count
and the guard agree for a lesson with challenge+practice+follow-up submissions.

---

### STUD-05 — P2 — The Home "Level / XP" bar is actually lesson-completion %
**Description.** In the supporting section the page renders `Level {level}`, then `{xp} XP`, then
`<ProgressBar label="" tone="brand" value={pct} />` with `pct = completedCount / quests.length`
(`src/app/student/page.tsx:150,317-322`). The bar therefore has nothing to do with XP or level, but it sits
directly beneath the XP total and is the only bar in that block. The shell's `XPMeter` correctly derives
"to next" from `xp % 100` (`src/components/ui/index.tsx:206-235`), so two adjacent readouts contradict each
other.

The seeded demo account makes this concrete: one assignment, one challenge submission, `xp = 18`, `level = 1`
(`supabase/seed_demo.sql:142-190`), so `pct = 100` and the student sees a **full bar under Level 1 / 18 XP**.
`ProgressBar` with `label=""` and no `valueLabel` sets `aria-label=""` (`src/components/ui/index.tsx:183-201`),
so the progressbar has no accessible name.

**Evidence.** `src/app/student/page.tsx:141-143,150,317-322`; `src/components/ui/index.tsx:170-204,206-235`;
`supabase/seed_demo.sql:142-190`.

**Reproduction.** Apply `supabase/seed_demo.sql`, sign in as a demo student, open `/student`, compare the
block "Level 1 / 18 XP / full bar" with the shell's "Level 1 · 82 to next". The bar and the meter disagree.

**Role / impact.** Student. The level system is one of the gamification promises; a full bar at Level 1 either
implies the level is maxed or that 18 XP is full progress. It is a visible inconsistency on the primary screen.

**Recommended fix.** Label the bar for what it measures ("Path progress · 1 of 1 lessons") and move it away
from the XP block, or render real XP-into-level progress using the existing `XPMeter` math. Give the bar a
non-empty accessible label in either case.

**Test to verify.** Render test: with `xp=18, level=1, completed=1, assigned=1`, assert the XP block contains
no 100 % progressbar (or that the bar's label says "Path progress"), and assert `aria-label` is non-empty.
Visual regression at 390/1440.

---

### STUD-06 — P2 — "What your answers show" counts every attempt, not the latest
**Description.** The evidence panel queries **all** of the student's submissions
(`src/app/student/page.tsx:55-57`), then all `student_answers` for all of those submission ids (`:63-65`), and
builds per-objective `correct/total` by iterating every answer row (`:73-85`). It never restricts to the latest
attempt per assessment, although the quest page does exactly that for its own result display
(`src/app/student/quest/[assignmentId]/page.tsx:148-151`).

`docs/KNOWN_LIMITATIONS.md:95` already documents this exact defect ("Retakes are double-counted") for teacher
analytics: "The fact sheet counts every answer row, including earlier attempts… 6 attempts from a 4-question
challenge". The student-facing panel has the same logic and no disclosure.

**Evidence.** `src/app/student/page.tsx:55-81`; quest page latest-attempt logic
`src/app/student/quest/[assignmentId]/page.tsx:148-151`; documented precedent
`docs/KNOWN_LIMITATIONS.md:95`.

**Reproduction.** As a student, submit one assessment twice (second submission via a replayed server-action
POST or SQL insert, since the UI hides retakes — STUD-21). Reload `/student`: the objective now shows e.g.
`2/8` for a 4-question challenge where the latest attempt was `1/4`, and up to four objectives may reshuffle
because totals grow.

**Role / impact.** Student. The panel is presented as "What your answers show" — a claim about current
understanding. Doubling history misstates the student's own evidence. It also makes the UI inconsistent with
the quest page's "latest submission" result.

**Recommended fix.** Compute evidence from the latest submission per assessment (reuse the quest page's
`latestByAssessment` approach): group submissions, keep max `attempt_no`/latest `submitted_at`, then fold
answers. If a deliberate "all attempts" aggregate is wanted, label it and show the attempt count.

**Test to verify.** Pure/unit test over fixtures with two attempts for the same assessment: objective counts
must equal the latest attempt, not the sum. Integration with a seeded second attempt asserts the visible
`correct/total`.

---

### STUD-07 — P2 — Query failures are rendered as genuine empty/positive states
**Description.** Every Supabase read on the student route destructures only `{ data }`
(`src/app/student/page.tsx:31-60,121-123`; `src/app/student/layout.tsx:14-24`;
`src/app/student/quest/[assignmentId]/page.tsx:47-52,58-84,104-173`). No `error` is checked and nothing
throws, so the route-level error boundary (`src/app/student/error.tsx:4-20`) is not reached for the most
likely failures (RLS mistake, missing table/column, transient 5xx). The page then renders states that assert
facts:

- profile read fails → `student` is null → `isOnboarded` false → the **onboarding card replaces the whole
  learning path** (`src/app/student/page.tsx:140,201`), inviting the student to redo onboarding (which can
  overwrite their display name).
- assignments read fails → "Nothing is assigned yet — your first lesson will appear here."
  (`:174-180`) regardless of real assignments.
- assessments read fails → every lesson looks `waiting` and the quest page says "Your teacher has not
  published an activity for this lesson yet." (`src/app/student/quest/[assignmentId]/page.tsx:297-301`).
- achievements read fails → "No badges yet" (`src/app/student/page.tsx:326-341`).

This is the exact failure mode the README-level docs warn about for the companion table
(`DEVELOPMENT_LOG.md` migration-state note: table missing → "fail closed with a visible message"); the
student reads do not do that.

**Evidence.** Query blocks listed above; boundary `src/app/student/error.tsx:4-20`; empty-state copy
`src/app/student/page.tsx:326-341,405-413`; quest copy `src/app/student/quest/[assignmentId]/page.tsx:297-301`.

**Reproduction.** Rename/disable one table or revoke a grant in a staging DB (not done here — read-only), or
simulate a transient failure; the page shows the empty/onboarding state with HTTP 200 and no error.

**Role / impact.** Student. Data-loss-shaped confusion: a student is told they have no lessons/badges and may
re-enter onboarding when the truth is a backend error. Teachers then see no evidence of the failure.

**Recommended fix.** Check `error` on each critical query and render a distinct error state that says the
data could not be loaded (do not claim emptiness). Distinguish "no rows" from "query failed" in the loader
input, e.g. return a `loadError` flag from a single `getStudentHomeData()` helper and short-circuit the page.

**Test to verify.** Fault-injection test (mock Supabase client returning `{ data: null, error }`): assert the
page renders an error region with `role="alert"` and does **not** render "Nothing is assigned yet" or the
onboarding card. Also assert the companion read failure path.

---

### STUD-08 — P2 — "Finish the earlier lesson in this class" contradicts the global single lane
**Description.** Locked nodes tell the student "Finish the earlier lesson in this class to unlock"
(`src/features/learning-path/components/lesson-stem.tsx:158-162`; identical hint in the dead
`src/features/learning-path/components/learning-path.tsx:36-42`). Progression is explicitly **global across all
classrooms** (`src/lib/world/progression.ts:8-13`) and the test suite asserts it
(`scripts/world/check_progression.mjs:73-87`, P-11/P-13). For a student in two classes, the blocking lesson can
be in the *other* class, so the instruction in the visible band is wrong and the student is sent to look at the
wrong classroom's nodes.

The same wording appears in the Home focus band only via status copy, but the stem/band message is the one the
student sees at the locked node. `docs/ui-redesign/S4-HANDOFF.md:210-212` calls it "Strict single-lane, global
across classrooms", confirming intent.

**Evidence.** `src/features/learning-path/components/lesson-stem.tsx:158-162`; `src/lib/world/progression.ts:8-13`;
`scripts/world/check_progression.mjs:73-87`; band copy `src/features/learning-path/components/lesson-stem.tsx:216-229`.

**Reproduction.** Student joined to class A and class B; class A lesson incomplete, class B has an earlier
lesson completed and a later one locked. The class B locked node says "Finish the earlier lesson in this
class", but finishing it does not unlock; only class A's lesson does.

**Role / impact.** Student (multi-class). A correct progress rule is explained with a false cause; the student
cannot discover what actually unlocks the node, which is the most frustrating state in the product.

**Recommended fix.** Replace the wording with a truthful, data-driven prerequisite: "Finish <title>" where the
title is the current lesson (the loader/guard already knows `currentId`), or "Finish the lesson before this on
your stem". Avoid naming the classroom unless the rule becomes per-classroom.

**Test to verify.** Storybook/component test: locked node receives the current lesson title and renders it.
Copy review against `progression.ts` rule comments.

---

### STUD-09 — P2 — No rate limit or quota on companion questions (or submissions)
**Description.** `askCompanion` validates the question and calls `companion.answer(...)` on every submit
(`src/app/actions/companion.ts:24-110`). There is no per-student/day cap, no cooldown, no minimum interval, and
no cap on stored turns; each call inserts one `companion_messages` row (`:94-104`). The form is a plain server
action with no client-side throttle (`src/app/student/quest/[assignmentId]/page.tsx:275-282`). Submissions are
similarly unlimited except for one XP ledger row per assessment
(`supabase/migrations/202611010006_stage6_study_quests.sql:236-256`).

Today the provider resolves to the deterministic mock (`src/lib/ai/index.ts:212-240`, badge shown at
`src/app/student/quest/[assignmentId]/page.tsx:267-269`), so cost is zero. Once `AI_PROVIDER` is set, this is
the only student-controlled paid-AI entry point in the app.

**Evidence.** `src/app/actions/companion.ts:24-110`; `src/app/student/quest/[assignmentId]/page.tsx:267-282`;
`src/lib/ai/index.ts:212-240`; mock/live badge `:267-269`. `docs/KNOWN_LIMITATIONS.md:11-31` confirms no live
provider has run.

**Reproduction.** Not executed (no live provider, no paid calls). Static: script 200 POSTs of the ask form;
nothing in the action or RLS would reject them.

**Role / impact.** Student (cost/abuse exposure), operator/budget. A curious or adversarial student can burn
the AI budget; a class of 30 can do it concurrently. Not a correctness defect today; a P1 operational risk the
day the provider is enabled.

**Recommended fix.** Add a server-side per-student quota (e.g. N questions/day, or one question per 30 s) in
the action or a DB counter, return a friendly "You have used your questions for today" state, and log usage
per `student_id`. Consider capping stored turns per assignment (e.g. keep last 50).

**Test to verify.** Unit test of the quota helper; integration: two asks inside the window, second rejected
with a student-readable message; a time-travel test releases the quota. Load test once live AI is approved.

---

### STUD-10 — P3 — "Studying… moves your path forward" is not true; stale comments say it is
**Description.** On a lesson with no published activity the quest page says "Studying it still moves your path
forward" (`src/app/student/quest/[assignmentId]/page.tsx:297-301`). It does not: study only sets status
`studied` and leaves the lesson `current`; only completion advances the lane
(`src/lib/world/progression.ts:30-52`). The next lesson therefore stays locked after studying.

Two code comments are stale in the same direction: `src/app/actions/learning.ts:100` says the study row "only
opens the next quest" and `src/lib/world/loader.ts:15` says "available — the first not-yet-studied assignment
in each classroom" — both describe the previous rule, not the shipped one. The pure test suite itself asserts
the opposite behaviour (`scripts/world/check_progression.mjs:62-71`, P-09/P-10).

**Evidence.** `src/app/student/quest/[assignmentId]/page.tsx:231-239,297-301`;
`src/lib/world/progression.ts:30-52`; `src/app/actions/learning.ts:97-111`; `src/lib/world/loader.ts:12-17`.

**Reproduction.** Assign one lesson with no published activity. Click "Mark this lesson studied". Return Home:
the node is still "Waiting for your teacher" and the next lesson (if any) is still locked, despite the message.

**Role / impact.** Student. Sets an expectation that studying unlocks progress; the student then cannot explain
why nothing changed.

**Recommended fix.** Rephrase to what is true: "Studying is acknowledged here. This lesson moves on when your
teacher publishes an activity." Correct the two stale comments so future work does not restore the old rule.

**Test to verify.** Copy assertion in a component test; a manual flow check with a waiting lesson (no published
activity) that the next node remains locked after studying.

---

### STUD-11 — P3 — Achievement text and XP ledger reason describe challenges, but the RPC awards them broadly
**Description.** The home page's achievement catalogue says `steady_learner` = "Completed three different
challenges" and `first_quest` = "Submitted your first challenge"
(`src/app/student/page.tsx:415-419`). The RPC inserts `first_quest` on **any** submission
(`supabase/migrations/202611010006_stage6_study_quests.sql:269-270`), and `steady_learner` counts distinct
**assessments** (challenge + practice + follow-up), not challenges (`:277-283`). It also writes the ledger
reason `'Challenge completed'` for every award, including practice/follow-up (`:244-246`).

**Evidence.** `src/app/student/page.tsx:415-419`; `supabase/migrations/202611010006_stage6_study_quests.sql:241-283`;
quest page hint that practice is "not graded as mastery" `src/app/student/quest/[assignmentId]/page.tsx:28`.

**Reproduction.** Publish a practice via an assigned intervention and submit it as the student's first
activity: the student earns "First Quest" ("Submitted your first challenge") and an XP transaction whose reason
is "Challenge completed", with no challenge submitted.

**Role / impact.** Student (copy trust), teacher/analytics (ledger reason). Badge descriptions should describe
the actual trigger, and ledger reasons should not mislabel the source.

**Recommended fix.** Either narrow the RPC to `kind = 'challenge'` for these achievements/XP or reword the
catalogue and the reason to "activity". Store `reason` from the assessment kind (e.g.
`kind || ' completed'`) so the ledger is accurate.

**Test to verify.** RPC test: submit a practice only → assert which achievements fire and what `reason` is
stored; assert the UI copy matches. Update either schema or copy, not both silently.

---

### STUD-12 — P3 — The shell claims "Ask" is the current location on every quest page
**Description.** `activeKey` is hard-coded to `"ask"` whenever the path starts with `/student/quest`
(`src/components/shells/student-shell.tsx:60,90`), so the rail and mobile bar mark **Ask** with
`aria-current="location"` (`:117,214`) even when the student is at the top reading the lesson, not in the
companion. The Ask link itself points at `askHref` (the shell layout's current assignment, STUD-03), so from a
completed lesson being reviewed, tapping Ask jumps to a *different* lesson.

**Evidence.** `src/components/shells/student-shell.tsx:57-60,90,92-97,113-130,209-228`;
`src/app/student/layout.tsx:26-28`.

**Reproduction.** Open a completed lesson for review, scroll to the top: Ask is highlighted with `aria-current`
although `#ask` is far below. Click it: the app navigates to the current assignment's quest, not this lesson's
companion.

**Role / impact.** Student (keyboard/screen-reader orientation; navigation surprise). Low severity but it makes
the shell's location model untrustworthy.

**Recommended fix.** Use the same intersection/scroll model for `#ask` as for `stem`/`profile` (the quest page
has an `#ask` id), and make the Ask item a same-page anchor (`href="#ask"`) while on a quest the student can
access; only cross-navigate when the current quest has no companion.

**Test to verify.** Browser test with keyboard focus: on a quest page at scroll 0, no nav item has
`aria-current="location"`; after scrolling into `#ask`, Ask does; clicking Ask from a completed lesson scrolls
within that page.

---

### STUD-13 — P3 — Dead affordances and misleading micro-copy
**Description.**
1. The greeting is followed by a chevron icon but no control (`src/app/student/page.tsx:157-161`) — it looks like
   a profile-menu affordance and does nothing.
2. The header's quick actions render even before onboarding, when `#stem`, `#material` and `#profile` do not
   exist (`src/app/student/page.tsx:182-193` vs the `!isOnboarded` branch `:201-227`; sections at `:305,314,381`),
   so the icon buttons are no-ops for a first-run student.
3. "Material · N to read" counts assignments, not unread material; no read state is stored
   (`src/app/student/page.tsx:282-288`; there is no read-tracking table anywhere).
4. The desktop/mobile "Not available yet" lists include **Profile** (`src/components/shells/student-shell.tsx:32-38`),
   while Profile is a live bottom-nav item and a live page section (`:96` and `src/app/student/page.tsx:314`).

**Evidence.** Lines above.

**Reproduction.** New student with no assignments: the header quick-action buttons target missing anchors. On
any screen, read "1 to read" for a lesson already studied. Read "Profile — not available yet" under the nav
that contains Profile.

**Role / impact.** Student; first-run polish and trust. These are small but all visible on the primary screen.

**Recommended fix.** Wrap the chevron in a real profile link (or remove it). Render quick actions only in the
onboarded branch. Change "to read" to "assigned" or add read tracking. Remove Profile from UPCOMING (or rename
the nav section to "Awards" and keep Profile upcoming — but not both).

**Test to verify.** Snapshot test for the pre-onboarding page: quick actions absent. Copy/lint check that
UPCOMING and nav keys do not overlap.

---

### STUD-14 — P3 — No profile editing after onboarding; the marker cannot be changed
**Description.** The onboarding card is the **only** profile surface and exists only while
`!onboarding_completed` (`src/app/student/page.tsx:201-227`). There is no `/student/profile` route
(`src/app` tree: only `student/page.tsx`, `student/quest/[assignmentId]/page.tsx`, `layout`, `loading`, `error`),
and the shell lists "Profile" as unavailable (`src/components/shells/student-shell.tsx:32-38`). A student who
types a typo, changes their preferred name, or wants a different marker cannot fix it — even though
`profiles` grants column-level update for `display_name`, `avatar_key`, `onboarding_completed`
(`supabase/migrations/202611010002_stage3_learning_core.sql:9`).

**Evidence.** As above; student route tree; grant at migration 002:9.

**Reproduction.** Complete onboarding, then try to find any control to edit the name or marker: none exists.

**Role / impact.** Student. Identity is persistent and teacher-visible (`display_name` is shown to teachers:
`src/app/teacher/classrooms/[classroomId]/page.tsx:115-118`), but uneditable. Mismatch with the nav's Profile
promise.

**Recommended fix.** Build a minimal `/student/profile` (name + marker + class list + sign out) reusing
`saveStudentOnboarding`, or make the onboarding card reachable again via the Profile nav with "edit" copy.
Until then, remove Profile from the shell's unavailable list and make the nav item inert.

**Test to verify.** Route test: `/student/profile` renders and saving changes `profiles.display_name`; nav item
always matches an existing destination.

---

### STUD-15 — P3 — No feedback moment for XP, level-up or badges
**Description.** After a submission the quest page shows only a generic banner ("Your answers were graded on
the server. XP is awarded once per activity." — `src/app/student/quest/[assignmentId]/page.tsx:188-192`) and
the per-activity `score / total · N XP` line (`:351-379`). It never shows total XP, a level-up, or a newly earned
achievement; those are only discoverable by returning Home (`src/app/student/page.tsx:317-341`) or reading the
shell meter (`src/components/shells/student-shell.tsx:154`). There is no XP ledger view or locked-badge
catalogue, so "how close am I to the next badge" is unanswerable.

**Evidence.** Quest result block `src/app/student/quest/[assignmentId]/page.tsx:351-379`; banner `:188-192`;
home XP/badges `src/app/student/page.tsx:317-341`; shell meter `src/components/shells/student-shell.tsx:154,171`.

**Reproduction.** Submit a challenge that crosses 100 XP / earns `perfect_score`: the quest page only shows
the per-activity score; level-up and badge are invisible until the student navigates Home.

**Role / impact.** Student. The reward loop is a core promise of the product ("Learn. Play. Grow."); XP and
badges that are never announced do not reinforce anything.

**Recommended fix.** In the post-submit success state, render a reward summary computed from the RPC result /
fresh profile: `+N XP`, "Level 2", "New badge: Perfect Score". Optionally a small `/student/profile` receipts
section. Keep the existing honest "awarded once" wording.

**Test to verify.** Component test with a mocked submission result that crosses a level boundary: reward summary
contains the new level and badge. E2E with seeded XP near a threshold.

---

### STUD-16 — P3 — Quest route reuses the Home skeleton; no pending state on student forms
**Description.** `src/app/student/loading.tsx` is the only loading file in the student tree and is a **Home**
skeleton (hero headline, focus card, stem rows) — no `quest/[assignmentId]/loading.tsx` exists, so loading a
quest streams the wrong layout. Every student mutation is a plain `<form action>` with no pending indicator:
submit answers (`src/app/student/quest/[assignmentId]/page.tsx:323-347`), ask the companion (`:275-282`), mark
studied (`:231-238`), onboarding (`src/app/student/page.tsx:205-226`), join class (`:369-374`). Compare the login
form, which correctly uses `useActionState` and shows "Signing in..."
(`src/app/login/sign-in-form.tsx:9,45-48`).

**Evidence.** `src/app/student/loading.tsx:4-22`; absence of a quest `loading.tsx`; form sites above; login
pattern `src/app/login/sign-in-form.tsx:9-48`.

**Reproduction.** Throttle the network, open a quest: the Home skeleton appears. Submit an answer on a slow
connection: the button stays enabled with no "Submitting…" feedback, inviting double submits (the RPC tolerates
them as attempt 2 with 0 XP, but the student sees no feedback).

**Role / impact.** Student. Perceived performance and trust; double-submit risk on the most important action.

**Recommended fix.** Add a quest-shaped `loading.tsx` (lesson skeleton + sidebar) under
`src/app/student/quest/[assignmentId]/`. Convert the three primary student buttons to client forms using
`useActionState`/`useFormStatus` with disabled + "Submitting…" states.

**Test to verify.** Route-level loading snapshot; interaction test asserting the button disables while pending.
E2E with throttled network: only one submission row is created per click.

---

### STUD-17 — P3 — Home does 12 sequential queries per render; layout repeats three of them
**Description.** `src/app/student/page.tsx` issues, in series: profile (`:31-33`), memberships (`:34-36`),
assignments+`lessons`+`classrooms` (`:37-42`), study rows (`:43-45`), objectives (`:46-48`), assessments
(`:49-51`), questions (`:52-54`), submissions (`:55-57`), achievements (`:58-60`), own answers (`:62-65`, only if
submission ids), own questions (`:67-69`, only if answer ids), and `world_locations` (`:121-123`) — 12 round
trips. The layout separately re-reads profile, assignments and study rows
(`src/app/student/layout.tsx:14-24`) and creates a **second** Supabase client and calls `getUser()` a second
time (`:12-13`; the page also calls it, `src/app/student/page.tsx:29-30`; `requireRole` does its own,
`src/lib/auth/require-role.ts:12-30`).

**Evidence.** Lines above. The layout duplication exists only to supply the shell's XP/level and Ask href.

**Reproduction.** Add query logging to `createSupabaseServerClient` or use Supabase logs; a single `/student`
render produces 15 authenticated GETs plus 2–3 GoTrue `getUser` calls.

**Role / impact.** Student (latency on the most-visited screen, especially mobile), operator (cost/load). Not a
correctness bug.

**Recommended fix.** Introduce one `loadStudentHome(userId)` data function that returns profile, memberships,
assignments, study, assessments/questions, submissions/answers, objectives, achievements and locations in a
small number of parallel queries (e.g. `Promise.all` of independent reads with embedded selects), and share it
between layout and page via a cached function (`React.cache`). At minimum drop the duplicated layout queries by
passing profile/xp/askHref from the page or moving shell data into a cached helper.

**Test to verify.** Instrumented query-count test (expect ≤ 8 for a full Home render and no duplicate
`getUser`); latency budget at 3G throttling.

---

### STUD-18 — P3 — Dead second progression implementation and dead 2D world; docs and one check describe them
**Description.** The student UI renders `KnowledgeStem` (`src/app/student/page.tsx:5,310`), but the tree still
contains:
- `LearningPath` / `PathProgress` (`src/features/learning-path/components/learning-path.tsx:68,170`) — an older
  path renderer with its own status mapping and copy ("Finish the earlier lesson in this class to unlock",
  `:36-42`), imported by nobody.
- `LessonFocus` inside `lesson-stem.tsx` (`:53,242`) — exported, imported by nobody.
- The entire canvas world: `StudentWorld` (`src/features/student-world/components/StudentWorld.tsx:16`),
  `WorldHud` (`src/features/student-world/components/Hud.tsx:10`), `camera.ts`, `path.ts`, `renderer.ts` —
  unreferenced by any route.

`scripts/student-world/check_systems.mjs` still validates the **unused** renderer's medallion mapping and
`check:world` certifies it (`:14-16,57-62`), which reads as coverage of the student UI but is coverage of dead
code. `docs/KNOWN_LIMITATIONS.md:194-199` still says "The 2D world renders from baked terrain…", and
`docs/SMOKE_TEST_REPORT.md` area B references world camera/pinch checks, while the shipped student screen is
the CSS/SVG stem.

**Evidence.** Files/line refs above; `scripts/student-world/check_systems.mjs:14-16`;
`docs/KNOWN_LIMITATIONS.md:194-199`.

**Reproduction.** Delete `src/features/student-world/**` and `learning-path.tsx` in a scratch branch; the app
still builds (only `types.ts` is needed for `WorldQuest`/`QuestStatus`). Run `npm run check:world` — it passes
against code no student can reach.

**Role / impact.** Engineering/QA (false assurance, maintenance cost, two contradicting answer keys for
progression). Indirectly product: docs/reviewer expectations do not match what ships.

**Recommended fix.** Remove the unused renderers (or move behind an explicit feature flag), keep types in a
small `src/lib/world/types.ts`, and retarget the checks at `progression.ts`/`loader.ts` + the stem component.
Update `docs/KNOWN_LIMITATIONS.md:194-199` and the smoke report's area B to describe the stem UI.

**Test to verify.** `grep` assertion in CI that `StudentWorld`/`LearningPath` are unreferenced or deleted;
`check:world` URL-level test against `/student` DOM. Doc review.

---

### STUD-19 — P3 — "Challenge not submitted" shown on lessons with no challenge
**Description.** The quest progress card always renders the challenge row. `challenge` is
`assessments.find(kind === "challenge")` and can be `undefined` for a waiting lesson
(`src/app/student/quest/[assignmentId]/page.tsx:178-179`), but the row is still rendered with "Challenge not
submitted" (`:216-221`). The sidebar therefore describes a thing that does not exist, on exactly the lesson
where the page elsewhere says "Your teacher has not published an activity" (`:297-301`).

**Evidence.** `src/app/student/quest/[assignmentId]/page.tsx:178-179,207-223,297-301`.

**Reproduction.** Open a current lesson with no published assessments: the page says no activity is published,
yet the progress card says "Challenge not submitted".

**Role / impact.** Student; small honesty/trust issue; suggests missing work where there is none.

**Recommended fix.** Hide the challenge row (and its check) when `!challenge`, or render "No challenge yet —
waiting for your teacher".

**Test to verify.** Component test for a waiting lesson: no "Challenge not submitted" text.

---

### STUD-20 — P3 — Sticky banner params and no student-level 404
**Description.** Errors and success are conveyed by query params: `?error=`, `?submitted=1`, `?askError=`
(`src/app/student/quest/[assignmentId]/page.tsx:18,187-192,273`) and `?error=`, `?notice=`
(`src/app/student/page.tsx:9,196-199`). They are not cleared after display, so reloading, bookmarking or sharing
the URL re-shows "Your answers were graded on the server" or an old error on a page whose data may have changed.
`notice` treats any unknown value as "Your learning profile is saved." (`src/app/student/page.tsx:197-199`).
Also, `notFound()` on a bad/unauthorized assignment (`src/app/student/quest/[assignmentId]/page.tsx:42,45,52`)
falls through to the global 404, whose only action is "Back to NABTA" → `/`
(`src/app/not-found.tsx:4-19`); there is no student-level `not-found.tsx`, so a student is sent out of the app.

**Evidence.** Query param sites above; global not-found `src/app/not-found.tsx:4-19`; the student tree has no
`not-found.tsx` (route list in §2 of this report).

**Reproduction.** Submit answers, then press browser Reload: the success banner reappears (data is now a
review state). Open `/student/quest/not-a-real-id`: global 404 with "Back to NABTA" landing link.

**Role / impact.** Student. Stale banners erode trust in status messages; a 404 dumps a signed-in student onto
the marketing page with no path back to their work.

**Recommended fix.** Use a one-shot mechanism (server action redirect with a flash cookie, or strip the param
client-side after render) and render a student-scoped `not-found.tsx` with "Back to your stem". Map unknown
`notice` values to nothing rather than a success claim.

**Test to verify.** E2E: reload after submit → no banner; unknown notice → no misleading alert;
`/student/quest/<random-uuid>` → student-shell 404 with a link to `/student`.

---

### STUD-21 — P3 — No retake/retry affordance, although the schema supports attempts
**Description.** The submit form renders only when `!submission` for that assessment
(`src/app/student/quest/[assignmentId]/page.tsx:320-349`); once any submission exists the page permanently shows
the review (`:351-379`). The database stores `attempt_no` and allows new attempts
(`supabase/migrations/202611010006_stage6_study_quests.sql:11-16,191-197`), and XP is deliberately once per
assessment, so retakes are safe. This is documented as a limitation, not tested as a feature
(`docs/TEST_REPORT.md:80`; `scripts/smoke/run.mjs:157-160` — "Retakes are not offered").

**Evidence.** As above.

**Reproduction.** Submit a challenge; look for any "try again" control: none exists. Replaying the POST creates
attempt 2 (0 XP) invisibly to the UI.

**Role / impact.** Student (no way to improve a score or demonstrate learning after feedback). Product decision,
but the absence is unexplained in the UI ("submitted" reads as final).

**Recommended fix.** Decide the product rule. If retakes are allowed, add a "Try again" action that posts a new
attempt and label the result "Best attempt" or "Latest attempt"; if not, say so ("One submission per activity —
your teacher can assign practice"). Either way, display attempts consistently with the evidence panel (STUD-06).

**Test to verify.** E2E: retake path shows attempt 2, XP stays unchanged, home evidence uses the chosen attempt
policy. If retakes stay closed, assert the UI explains why.

---

### STUD-22 — P3 — Onboarding is not enforced; a deep link bypasses it
**Description.** `onboarding_completed` is used only to choose between the onboarding card and the learning
content on `/student` (`src/app/student/page.tsx:140,201`). The quest route never checks it — it only calls
`requireRole("student")` (`src/app/student/quest/[assignmentId]/page.tsx:38`). A student who has joined a class
but not completed onboarding can therefore open any assigned quest directly and use the app with the default
`display_name` indefinitely; the profile card only appears if they visit Home.

**Evidence.** `src/app/student/layout.tsx:9-10` (role only); quest route `:37-45`; home gate
`src/app/student/page.tsx:140,201`; column added in
`supabase/migrations/202611010002_stage3_learning_core.sql:3-9`.

**Reproduction.** Fresh student: complete sign-in, join a class via `/student` (the card is shown, but the join
form is hidden behind onboarding — so use a direct quest URL from a teacher-provided assignment id, or set
`onboarding_completed=false` in a staging DB). The quest content renders with no profile setup.

**Role / impact.** Student (unverified identity/name in teacher views), product (onboarding completion framing).
Whether onboarding is mandatory is not stated anywhere; `docs/ui-redesign/S4-HANDOFF.md:284` says the
multi-step onboarding is deferred, which suggests the current single card is interim.

**Recommended fix.** State the requirement. If onboarding is mandatory, redirect any student route to a
dedicated `/student/welcome` when `onboarding_completed` is false (layout is the right place). If it is
optional, remove the "Enter my learning space" gating copy and let the card be dismissible.

**Test to verify.** E2E: un-onboarded student opening `/student/quest/<id>` is redirected to the welcome step
(or sees the quest with an "complete your profile" nudge, per the chosen rule).

---

## 4. Consistency: what the UI promises vs what the backend stores / updates

| UI promise (evidence) | Backend reality | Verdict |
|---|---|---|
| "What should we call you?" saved as the name your teacher sees (`student/page.tsx:204-208`, `learning.ts:91`) | `profiles.display_name` updated; teachers read `display_name` (`teacher/classrooms/[classroomId]/page.tsx:115-118`) | **True** |
| "Choose a learner marker" (`student/page.tsx:210-224`) | `profiles.avatar_key` written, but nothing ever renders it | **False — STUD-02**; broken for Stone — **STUD-01** |
| XP total on Home and shell (`student/page.tsx:319`, `student-shell.tsx:154,171`) | `profiles.xp` incremented by `submit_challenge`; one `xp_transactions` row per assessment (`006:236-256`) | **True** (formula mirror asserted by `check_systems.mjs:66-76`) |
| Level number and "N to next" (`index.tsx:219-231`) | `profiles.level = 1 + floor(xp/100)` in the same RPC (`006:250-253`) | **True** |
| Level/XP block's progress bar (`student/page.tsx:320`) | Bar value is lesson-completion %, not XP (`:150`) | **False — STUD-05** |
| Badge titles/descriptions (`student/page.tsx:415-419`) | Codes constrained (`006:51-57`), inserted by the RPC; but triggers do not match the descriptions | **Partly false — STUD-11** |
| "X of Y complete" (`student/page.tsx:279,308,321`) | Challenge submissions only (`:49-51,98-104`) — consistent with the stem, divergent from the quest guard | **Inconsistent — STUD-04** |
| "What your answers show" (`student/page.tsx:344-358`) | All attempts, all activities (`:55-81`) | **Misleading — STUD-06** |
| "Waiting for your teacher" (`lesson-stem.tsx:153-157`) | Derived from published challenge questions (`loader.ts:50`) | **True enough** (edge: practice-only lessons) |
| "Finish the earlier lesson in this class to unlock" (`lesson-stem.tsx:158-162`) | Progression is global across classrooms (`progression.ts:8-13`) | **False — STUD-08** |
| "Studying it still moves your path forward" (`quest/.../page.tsx:297-301`) | Study never completes/unlocks (`progression.ts:30-52`) | **False — STUD-10** |
| "Grading happens on the server" (`quest/.../page.tsx:27`) | Grading only in `submit_challenge` SECURITY DEFINER RPC (`006:137-293`) | **True** |
| "XP is awarded once per activity" (`quest/.../page.tsx:190`) | Unique `(student, source_type, source_id)` ledger + exists guard (`006:37-47,236-256`) | **True** |
| "It will not tell you the answer to a challenge question" (`quest/.../page.tsx:256`) | Companion receives lesson title/content + approved objectives only; no assessment/answer key (`actions/companion.ts:50-84`) | **Structurally true**; live model behaviour unverified |
| "Your teacher can see these questions" (`quest/.../page.tsx:256`) | Teacher select policy on `companion_messages` (`008:55-62`) | **True** |
| "Lesson studied" chip (`quest/.../page.tsx:210-215`) | `lesson_study_progress` row (`003:8-13`) | **True** |
| "Material · N to read" (`student/page.tsx:282-288`) | No read tracking exists anywhere | **False — STUD-13** |
| "Not available yet" destinations (`student-shell.tsx:135-144,180-186`) | No routes exist | **True** (except Profile, listed while active — STUD-13) |

---

## 5. Student journey stage table

Statuses: **Implemented** = code exists on a shipped route; **Tested** = evidence recorded in the repo (not this
audit). "Not verified" means no evidence exists that the current UI state was executed.

| # | Stage | Implemented? | Route / table / columns | Authorization | Tested? (evidence) |
|---|---|---|---|---|---|
| 1 | Entry + sign-in | Yes | `/login`; `auth.users`, `profiles.role` | `requireRole("student")` in layout (`student/layout.tsx:10`); `action-role.ts` in actions | **Partially** — manual sign-in PASS (`docs/TEST_REPORT.md:38`); anonymous redirects PASS (`docs/SMOKE_TEST_REPORT.md` H-01/H-03) |
| 2 | First-run onboarding (name + marker) | Yes (single card, not a route) | `/student` card; `profiles.display_name`, `avatar_key`, `onboarding_completed` | Column-level update grant + owner RLS (`002:9`, `001:18-27`); `requireActionRole("student")` | **Not verified live**; one marker option is statically broken (STUD-01). Multi-step onboarding explicitly deferred (`docs/ui-redesign/S4-HANDOFF.md:284`) |
| 3 | Join a class | Yes | `/student` form; `classroom_memberships`, `classrooms.join_code` | `join_classroom_by_code` SECURITY DEFINER, student-role check (`002:140-169`) | **Not verified live in current build**; no automated case |
| 4 | Lesson discovery + stem (completed / current / available / studied / waiting / locked) | Yes | `/student`; `lesson_assignments`, `lessons`, `lesson_study_progress`, `assessments`, `questions`, `submissions` | All reads RLS-scoped to the student's classrooms (`002:127-129`, `003:22-24`, `005:123-152`, `006:91-129`) | **Logic: PASS 17/17** (`check:progression.mjs`); **UI: visually inspected 390–1440** (`docs/ui-redesign/S4-HANDOFF.md:206-227` region; S5 section) |
| 5 | Locked-lesson URL guard | Yes | `/student/quest/[assignmentId]` → `redirect()`; `lib/world/progression.ts` | Same RLS reads; `decideLessonAccess` | **Logic only** — live `redirect()` branch explicitly deferred (`docs/ui-redesign/S4-HANDOFF.md:233-238`); completion-definition divergence untested (STUD-04) |
| 6 | Lesson material / structured reading | Yes | `/student` details block; quest `LessonText`; `lessons.content` (+ Markdown subset renderer) | `lessons` student SELECT policy (`011:25-32`) | **Partially** — lesson text read PASS on older UI (`docs/TEST_REPORT.md:41`); `LessonText` renderer and 4 viewports inspected (`docs/ui-redesign/S3-HANDOFF.md:26`) |
| 7 | Mark lesson studied | Yes | Quest form → `mark_lesson_studied(a)`, `lesson_study_progress` | RPC re-checks student role + membership (`003:36-65`); table select-only (`003:19-20`) | **Contract only** (`SMOKE_TEST_REPORT.md` S-series does not cover it); UI refresh not live-verified |
| 8 | AI companion (ask, history, refusal, teacher oversight) | Yes | Quest `#ask`; `companion_messages`; `lib/ai` companion | Insert policy + membership check (`008:40-52`, `013:61-75`); teacher read policy (`008:55-62`); `requireActionRole("student")` | **Mock-verified in browser** — "Companion submission and history, refusal bubbles… executed and passing" (`docs/ui-redesign/S3-HANDOFF.md:33`); **live provider never run** (`docs/KNOWN_LIMITATIONS.md:11-31`) |
| 9 | Challenge / practice / follow-up form + submit | Yes | Quest page per assessment → `submitChallenge` → `submit_challenge` | Action re-derives lesson, checks published + same lesson (`actions/challenges.ts:31-45`); RPC re-checks student role, membership, published, options (`006:159-217`) | **RPC executed once** on a practice: 2/2, 22 XP (`docs/TEST_REPORT.md:75-79`). **Current quest form never visually verified** — "no unsubmitted assessment exists for the test account" (`docs/ui-redesign/S3-HANDOFF.md:37-40`; `S4-HANDOFF.md:183`). **Assessment/XP E2E BLOCKED** (`S4-HANDOFF.md:169,182`) |
| 10 | Grading feedback (score, per-question verdict, correct answer, explanation) | Yes | Quest result block; `submissions.score/total`, `student_answers.is_correct/correct_index/explanation` | Students read only their own rows (`006:91-110`); keys copied at grading time so no `answer_keys` read is needed (`006:22-33`) | **Data verified** (`docs/TEST_REPORT.md:75-80` D2/D3/D4); **UI not verified post-redesign** |
| 11 | XP award + level display | Yes | `xp_transactions`, `profiles.xp/level`; Home + shell | RPC-only writes; select-only tables (`006:87-89`) | **Data verified once** (22 XP, no double award — `docs/TEST_REPORT.md:75-79`); **end-to-end through the redesigned UI blocked** (`S4-HANDOFF.md:169,182`). `docs/KNOWN_LIMITATIONS.md:130-142` ("never executed") is stale relative to `TEST_REPORT` |
| 12 | Achievements | Yes | Home list/count; `achievements` (`first_quest`, `perfect_score`, `steady_learner`) | RPC-only insert; student select-own RLS (`006:127-129`) | **Seeded row only** observed; award triggers not UI-verified; copy mismatch (STUD-11) |
| 13 | "What your answers show" evidence panel | Yes | Home panel; `submissions` + `student_answers` + `questions.objective_id` + `lesson_objectives` | Own-row RLS only (`006:105-110`); approved objectives policy (`013:20-30`) | **Never verified live**; aggregation defect statically proven (STUD-06) |
| 14 | Loading / error / empty states | Yes | `student/loading.tsx`, `student/error.tsx`, `EmptyStem`, 404 | n/a | **Loading observed via DOM**; **error/empty never triggered live** (`docs/ui-redesign/S4-HANDOFF.md:270-279`); query failures bypass the boundary (STUD-07); wrong skeleton on quest (STUD-16) |
| 15 | Shell / navigation (desktop rail, mobile top bar + bottom bar, Ask deep link) | Yes | `components/shells/student-shell.tsx`; layout supplies XP/level/Ask href | `requireRole` in layout | **Approved and viewport-verified** S1/S4/S5; **Ask deep link tested only in the single-assignment state** (`docs/ui-redesign/S3-HANDOFF.md:33`); wrong in multi-assignment state (STUD-03) |
| 16 | Leaderboards / Competitions / Shop / Profile / More | No (honest) | Listed as "Not available yet" (`student-shell.tsx:32-38,135-144,180-186`) | n/a | Correctly not claimed; Profile label conflicts with the live nav (STUD-13) and there is no profile editor (STUD-14) |

### What holds up well (verified in this audit)

- Role gating is layered: layout (`src/app/student/layout.tsx:10`), quest page
  (`src/app/student/quest/[assignmentId]/page.tsx:38`), and every mutating action through
  `requireActionRole` (`src/lib/auth/action-role.ts:12-23`).
- Grading and XP are server-authoritative: no client INSERT/UPDATE grants on `submissions`,
  `student_answers`, `xp_transactions`, `achievements` (`006:87-89`), and XP is uniquely constrained per
  assessment (`006:37-47,236-256`). The comment in the RPC claiming "only challenges" is stale (STUD-04),
  but the once-only guard is real.
- Answer keys are structurally hidden: students have no policy on `answer_keys` (`005:154-168`), and feedback
  is copied into `student_answers` at grading time.
- The companion's prompt context excludes assessments and answer keys (`src/app/actions/companion.ts:50-84`),
  and the teacher-oversight sentence in the UI matches the read policy (`008:55-62`).
- Progression rules are pure, isolated and covered by 17 assertions (`check:progression.mjs`), and the stem
  renders one actionable lesson with four distinct visual states (`lesson-stem.tsx:21-51,112-177`).
- Empty and "not available yet" states are honest about unbuilt destinations; mock AI is labelled
  (`quest/.../page.tsx:267-269`); the grading/XP copy is accurate.

---

## 6. Notes on testing evidence (why many rows are "not verified")

- `docs/TEST_REPORT.md:75-80` proves the **database** graded a practice (2/2, 22 XP, no duplicate ledger row,
  no user-facing retake), on 2026-11-03.
- `docs/ui-redesign/S3-HANDOFF.md:37-40` and `docs/ui-redesign/S4-HANDOFF.md:183` both state the **current quest
  question form has never rendered in verification** because the test account has no unsubmitted assessment.
- `docs/ui-redesign/S4-HANDOFF.md:169,182` records **Assessment / XP E2E as BLOCKED** (classroom-isolation gate
  failed), and `:233-238` records the live locked-lesson redirect as deferred.
- `docs/KNOWN_LIMITATIONS.md:130-142` still says stages 5–8 "never executed" and "no student has ever submitted
  an answer", which contradicts `TEST_REPORT` D2–D6. One of the two documents is stale; treat the specific
  recorded observations in `TEST_REPORT` as the narrower claim (it tested one practice submission via the RPC,
  not the redesigned UI).
- This audit adds logic-level reproduction for the static defects (STUD-01/03/04/05/06/08/10/11/19) and marks
  the rest accordingly. No live browser or DB session was available to me, and none was created.

---

## 7. BLOCKED / not verified

1. **No authenticated session or database access in this read-only session.** Findings that need a browser or
   DB to reproduce (STUD-01 user-facing error, STUD-03 redirect/hash loss, STUD-04 guard bypass, STUD-05 seeded
   bar, STUD-06 retake doubling) are proven from code paths and, where possible, from the seeded state, but are
   **not live-reproduced here**. To close: run the reproduction steps in a staging project with a seeded
   two-lesson class and a published practice, and record before/after screenshots + URLs.
2. **No live AI provider was called** (and no paid calls were allowed), so the companion's live behaviour,
   STUD-09's cost exposure and the "will not tell you the answer" guarantee beyond the prompt-context boundary
   remain unverified by execution. `npm run check:live` is the repo's documented path and needs credentials.
3. **Migration application state was not probed.** Findings assume the repo migrations are applied as written.
   `DEVELOPMENT_LOG.md`'s migration-state table says `0008`/`0009` were not applied as of 2026-11-01, while the
   2026-11-13 smoke report verified grants/policies via the SQL editor, so the live project may differ from any
   single document. This affects STUD-09/11 execution evidence, not their static analysis.
4. **No screenshots or viewport verification were produced by me** (read-only audit, no dev server started).
   Existing screenshots in `docs/ui-redesign/**` cover the approved states (single completed lesson, waiting
   lesson) but not the multi-assignment, pre-onboarding or retake states where most student findings live.
