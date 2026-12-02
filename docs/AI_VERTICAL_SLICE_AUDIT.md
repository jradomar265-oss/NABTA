# NABTA — AI Teacher Agent Vertical Slice Audit

**Audit date:** 2026-11-24
**Audit scope:** Grade 6 Mathematics — Fractions demonstration
**Implementation status:** Audit/preparation only. No features implemented or changed.
**Phase 7:** COMPLETE & CLOSED
**Phase 8:** NOT STARTED — NOT AUTHORIZED
**Phase 9:** NOT STARTED

This audit distinguishes repository evidence from assumptions. A UI surface or a test
fixture existing does not prove that a live AI workflow works.

## 1. Executive summary

NABTA contains most of the **product surfaces** required for an AI-assisted teaching
workflow: lesson entry, AI-assisted lesson context, objective drafts, challenge generation,
teacher approval/publish, student submission, learning analysis, intervention drafts and
follow-up practice.

It does **not** currently contain a complete, verified, genuinely model-driven vertical
slice:

- There is no file upload; lesson material is pasted text.
- The configured provider state is internally inconsistent:
  - `AI_PROVIDER=openai`;
  - `AI_API_KEY` is present;
  - `OPENAI_MODEL` is present;
  - **`AI_MODEL` is absent** (required by the general analyser/generator/analyst/companion
    resolver);
  - **`OPENAI_API_KEY` is absent** (required by the lesson-context OpenAI adapter).
- Consequence:
  - objective analysis, challenge generation, learning analysis and Study Buddy resolve to
    mock;
  - lesson-context generation attempts a live OpenAI path and fails closed with a missing
    API-key error, rather than falling back to mock.
- The orchestration planner is explicitly `mode:"mock"`, `networkUsed:false`, and executes
  one existing capability at a time; it is not a model-driven multi-step agent.
- Teacher approval is implemented server-side, but the complete live workflow has not been
  verified end to end.

**Bottom line:** a convincing mock demonstration may be possible for fractions, but a
genuine AI Teacher Agent demonstration is not currently ready.

## 2. Verified current architecture

### AI provider abstraction

Files:

- `src/lib/ai/index.ts`
- `src/lib/ai/chat.ts`
- `src/lib/ai/analysis-live.ts`
- `src/lib/ai/analysis-mock.ts`
- `src/lib/ai/challenge-http.ts`
- `src/lib/ai/challenge-mock.ts`
- `src/lib/ai/lesson-context-openai.ts`
- `src/lib/ai/lesson-context-live.ts`
- `src/lib/ai/lesson-context-mock.ts`
- `src/lib/ai/companion-live.ts`
- `src/lib/ai/companion-mock.ts`
- `src/lib/ai/gemini.ts`

Verified behavior:

- `readConfig()` supports `gemini` and `openai-compatible`.
- For `openai-compatible`, it requires all of `AI_BASE_URL`, `AI_API_KEY`, and `AI_MODEL`;
  missing any value returns `{live:false}` and mock mode.
- The lesson-context adapter is separate: `resolveOpenAIConfig()` requires
  `OPENAI_API_KEY` and `OPENAI_MODEL`.
- Current `.env.local` key names:
  - `AI_PROVIDER`
  - `AI_API_KEY`
  - `AI_BASE_URL`
  - `OPENAI_MODEL`
  - no `AI_MODEL`
  - no `OPENAI_API_KEY`
  - no `OPENAI_BASE_URL`
- Therefore the app is in a **mixed/contradictory configured state**, not a single live
  provider state.

### Orchestration

Files:

- `src/lib/ai/orchestrator.ts`
- `src/lib/ai/orchestrator-mock.ts`
- `src/lib/server/orchestration/execute.ts`
- `src/lib/server/orchestration/executor-core.ts`
- `src/app/actions/orchestration.ts`

Verified:

- The plan type is `mode:"mock"` and `networkUsed:false`.
- The planner creates dependency-ordered, approval-aware steps.
- The executor authenticates the teacher, recomputes the plan, checks ownership and
  approval state, and executes exactly one existing capability.
- It is **not** a model-driven multi-step agent and does not persist/resume a live reasoning
  state.

### Teacher control

Files:

- `src/lib/auth/action-role.ts`
- `src/app/actions/lesson-context.ts`
- `src/app/actions/lesson-objectives.ts`
- `src/app/actions/assessments.ts`
- `src/app/actions/analysis.ts`
- `src/app/actions/interventions.ts`
- `src/lib/server/ai-actions/*`

Verified:

- Server actions call `requireActionRole("teacher")`.
- Teacher-owned lesson/classroom filters are applied.
- Draft/approved/published status checks exist.
- Approval and publish are separate actions.
- Generated content is not automatically approved or published.

Not verified end to end after the current provider/config changes.

## 3. Twelve-stage workflow assessment

| # | Stage | Status | Existing implementation and evidence | Gap / risk |
|---|---|---|---|---|
| 1 | Teacher selects/uploads lesson | **PARTIALLY_IMPLEMENTED** | `createLesson` in `src/app/actions/learning.ts`; teacher form in `teacher/page.tsx`; text content required. No upload route, storage table or extraction. | No file upload/extraction; pasted text only. |
| 2 | NABTA extracts/understands material | **MOCK_ONLY** | `lesson-context-mock.ts` deterministic extraction; `lesson_contexts`, `LessonContextPanel`. Live adapter exists but current config lacks `OPENAI_API_KEY`. | No live extraction verified; no file extraction. |
| 3 | AI identifies objectives | **MOCK_ONLY** | `resolveLessonAnalyzer` → `mockLessonAnalyzer` due missing `AI_MODEL`; `lesson-objectives.ts`; `lesson_objectives` table; teacher approval flags. | Mock is fraction/template-limited; live path untested. |
| 4 | AI generates grounded assessment | **MOCK_ONLY** | `resolveChallengeGenerator` → `mockChallengeGenerator`; `challenge-mock.ts` supports fractions only; `assessments-core.ts`; validation/grounding parsers. | Not general subject; live generator not exercised. |
| 5 | Teacher reviews/approves assessment | **IMPLEMENTED_BUT_UNVERIFIED** | `assessments.ts` approve/publish; status transitions; `check_assessment_regeneration.cjs`; UI. | Full browser/DB approval flow not verified for current config. |
| 6 | Student completes assessment | **IMPLEMENTED_BUT_UNVERIFIED** | Quest route; `challenges.ts` calls `submit_challenge`; submission/XP DB path; Phase 7 browser student flow used competitions, not this exact assessment. | Need end-to-end teacher-generated challenge → student submission evidence. |
| 7 | Learning evidence collected | **IMPLEMENTED_BUT_UNVERIFIED** | `src/lib/learning/analysis.ts` `buildAnalysisFacts`; submissions/answers; `analysis.ts` action. | No complete live DB evidence run for this workflow. |
| 8 | AI analyzes misconceptions | **MOCK_ONLY** | `analysis-mock.ts`; `resolveLearningAnalyst` mock; `analysis-core.ts` stores observations/limitations. | Deterministic interpretation, not live model analysis. |
| 9 | AI proposes interventions | **MOCK_ONLY** | `interventions-core.ts` uses `resolveChallengeGenerator` (mock); deterministic `buildInterventionPlan`; draft intervention. | Not model-generated; fraction-limited practice generation. |
| 10 | Teacher approves intervention | **IMPLEMENTED_BUT_UNVERIFIED** | `interventions.ts` review/approve/assign; status checks. | Full approval/assignment UI not end-to-end verified. |
| 11 | Student receives support | **IMPLEMENTED_BUT_UNVERIFIED** | Intervention practice/follow-up assessments; student quest/submission path; assignment gating. | Need evidence that approved intervention is visible only to assigned students. |
| 12 | Follow-up evidence evaluates improvement | **PARTIALLY_IMPLEMENTED** | Follow-up assessment creation; `evaluateInterventionComparable`; `interventions.ts` evaluation; comparability code. | Known retake double-counting; no end-to-end follow-up evidence; evaluation is descriptive. |

## 4. AI provider and orchestration assessment

### Provider reliability

- Timeout/retry/bounded response code exists in `chat.ts` and
  `lesson-context-openai.ts`.
- Structured-output validation exists for objectives, challenges, analysis, companion and
  lesson context.
- Usage extraction exists for lesson context; no verified live usage from this repository.
- The current environment has a **configuration error**, so results are not consistently
  mock or live.
- No live API call is authorized or made in this audit.

### Orchestration

- Not model-driven.
- One step per request.
- Plan is deterministic and validated.
- Approval gates are represented.
- No durable multi-step execution state or resume path.
- No autonomous academic decisions; teacher actions remain manual.

## 5. Educational quality assessment

Strengths:

- Strong grounding validators for generated challenges.
- Answer keys remain server-side.
- Analysis facts are computed locally, not invented by the model.
- Teacher approval is a first-class status transition.
- Follow-up/comparability logic exists.

Weaknesses:

- Mock objectives/challenges are fraction-specific and visibly wrong for other subjects.
- No live model quality evidence.
- No file material understanding.
- Learning analysis is class-level and deterministic in current mode.
- Intervention proposals are not genuinely personalized by a model.
- Follow-up evaluation is descriptive, not a validated measure of improvement.
- Retakes can distort class percentages (documented known limitation).

## 6. Security and teacher-approval assessment

Verified code-level protections:

- Teacher role checks on AI actions.
- Teacher ownership filters on lessons/classrooms.
- Draft/approved/published gates.
- Approval actions are separate from generation.
- No client-supplied teacher identity in core AI actions.
- Student data is sanitized for analysis prompts according to tests.

Not verified:

- Live end-to-end authorization after current config changes.
- Cross-classroom isolation for this exact workflow.
- Student visibility of unapproved interventions in a real browser/database run.
- Prompt-injection resistance with real model output.

**Teacher approval is implemented but not verified end to end.** It must not be described
as proven until the workflow test passes.

## 7. Current mock versus genuine AI functionality

| Surface | Current behavior |
|---|---|
| Lesson context | Live adapter selected by config, fails closed due missing `OPENAI_API_KEY` |
| Objectives | Mock (missing `AI_MODEL`) |
| Challenge generation | Mock; fractions only |
| Learning analysis | Mock; deterministic |
| Study Buddy | Mock; keyword/template based |
| Interventions | Mock/deterministic generation |
| Orchestration | Mock planner; one-step executor |

No surface has verified live model behavior in this audit.

## 8. Recommended MVP demonstration

**One narrow workflow: Grade 6 Fractions.**

1. Teacher pastes a fractions lesson (file upload deferred).
2. Teacher generates a draft lesson context.
3. AI proposes 3–5 objectives.
4. Teacher edits/approves at least two objectives.
5. AI generates 4–6 grounded questions covering approved objectives.
6. Teacher reviews/edits/approves/publishes.
7. Student answers; submission is server-graded.
8. Teacher generates evidence analysis.
9. AI proposes a targeted practice/follow-up intervention.
10. Teacher reviews/approves/assigns.
11. Student completes practice and follow-up.
12. Teacher sees descriptive before/after evidence.

Use a **single controlled live model call budget** only after explicit authorization. If live
AI cannot be authorized, run the same workflow in clearly labelled mock mode and describe it
as a product-flow demonstration, not a genuine AI demonstration.

## 9. Test matrix

### Deterministic tests (mock/local, no paid API)

- valid fractions lesson;
- empty lesson, too-short lesson, malformed content;
- unsupported file type (currently no upload path — assert feature absent);
- hallucinated concept/objective not grounded in lesson;
- incorrect answer key rejected by validation;
- ambiguous/missing student answer;
- no student evidence / insufficient evidence;
- provider structured-output invalid;
- timeout/retry with local fake transport;
- duplicate request/idempotency;
- unauthorized teacher;
- cross-classroom isolation;
- student access to unapproved intervention;
- teacher approval enforcement;
- follow-up gating and evidence integrity.

### Live-model tests (separate authorization, no default execution)

- one lesson-context generation;
- one objective generation;
- one grounded challenge generation;
- one analysis of real (sanitized) evidence;
- timeout/retry and structured-output failure behavior;
- prompt-injection/grounding checks;
- cost/latency/usage capture.

No live tests were run.

## 10. Dependency-aware implementation work packages

### WP-AI-0 — Provider configuration correctness (no spend)
- **Objective:** Make mock/live selection deterministic; no contradictory env.
- **Files:** `.env.local` only under owner control; `src/lib/ai/index.ts`;
  `lesson-context-openai.ts`; config tests.
- **Dependencies:** owner approval to touch environment.
- **Acceptance:** one documented valid config; missing config fails closed or mock with
  explicit badge; no mixed state.
- **Tests:** config resolver unit tests for mock, live, missing values.
- **Risk:** accidental live calls; mitigate by mock-first.
- **Rollback:** restore previous env.

### WP-AI-1 — End-to-end mock fractions slice verification
- **Objective:** Prove stages 1–12 work with mock providers in one disposable class.
- **Files:** teacher/student actions, pages, test fixtures; no product redesign.
- **Dependencies:** existing DB; test accounts.
- **Acceptance:** teacher creates lesson → objectives → challenge → student submission →
  analysis → intervention → follow-up, with status gates.
- **Tests:** deterministic e2e plus Phase 5/7 regression.
- **Risk:** hidden status/RLS gaps.
- **Rollback:** fixtures only; no production data.

### WP-AI-2 — Live AI single-surface validation
- **Objective:** Validate one live surface (lesson context + objectives) with cost cap.
- **Files:** provider adapter/config, no grading logic.
- **Dependencies:** explicit owner authorization; $6 credit; cost cap.
- **Acceptance:** real output validated, teacher approval required, latency/usage recorded,
  fallback to mock.
- **Tests:** one controlled live run; no repeated retries.
- **Risk:** cost/quality/timeout.
- **Rollback:** switch provider to mock; no DB changes.

### WP-AI-3 — Lesson-material upload (deferred)
- **Objective:** TXT-first upload/extraction with private storage.
- **Dependencies:** storage/RLS approval.
- **Acceptance:** private file, extraction, teacher review, no cross-class access.
- **Risk:** security/format scope.
- **Status:** defer beyond MVP.

### WP-AI-4 — Approval/security regression
- **Objective:** Prove teacher-only approval and student visibility boundaries.
- **Files:** actions, RLS tests, fixtures.
- **Dependencies:** WP-AI-1.
- **Acceptance:** unauthorized teacher denied; unapproved intervention invisible; cross-class
  isolation.
- **Risk:** policy gaps.
- **Rollback:** test-only.

## 11. Cost and billing constraints

- Available OpenAI credit: **$6.00**.
- Expiry: **2027-12-01**.
- Billing: **cancelled**; automatic recharge must remain disabled.
- No paid API calls were made in this audit.
- No subscription/service purchase.
- A future live test requires:
  - explicit owner authorization;
  - defined surface and prompt;
  - token/cost cap;
  - one run, no uncontrolled retries;
  - a mock fallback.
- A precise cost estimate is not possible from the repository because pricing env fields are
  empty and actual token usage is unverified. Estimate before any call.

## 12. Risks and unresolved questions

1. Is the owner willing to authorize one live AI test from the $6 credit?
2. Which model/config is authoritative: `AI_MODEL` or `OPENAI_MODEL`?
3. Should lesson-context live failure fall back to mock or fail closed? Current behavior is
   fail closed for that adapter.
4. Is pasted text acceptable for the competition demo, with uploads deferred?
5. Should the demo claim “AI Teacher Agent” if orchestration remains one-step/mock?
6. What evidence is sufficient to claim educational improvement?
7. Can RLS/teacher-approval gates be proven before the demo?
8. Is the stale `KNOWN_LIMITATIONS.md` to be updated after current config changes?

## 13. Implementation authorization requirements

Before any implementation:

- Explicit approval to change environment/provider configuration.
- Explicit approval for any live API call and a cost cap.
- Agreement that the first slice is mock-first and fractions-only.
- Agreement that file uploads are deferred.
- Agreement that teacher approval remains mandatory.
- Confirmation that Phase 8 remains untouched.

**No implementation is authorized by this document.**
