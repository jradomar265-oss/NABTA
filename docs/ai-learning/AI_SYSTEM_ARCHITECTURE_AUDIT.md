# NABTA — AI Agent & Learning System · Phase 0 Architecture Audit

**Type:** read-only audit + implementation blueprint (no features implemented)
**Date:** 2026-11-17 · **Branch:** `ui/brainly-v2` · **HEAD:** `a75ada0` (competitions checkpoint)
**Deliverable:** `docs/ai-learning/AI_SYSTEM_ARCHITECTURE_AUDIT.md`
**Method:** Agent Teams (5 investigators) + Lead verification; code reading, read-only SQL/RLS simulation, catalog inspection, offline `check:ai`.

Evidence labels: **PROVEN** = directly observed in code/catalog/DB; **SUPPORTED** = consistent evidence; **UNKNOWN** = not observable in this environment.

---

## 1. Executive summary

NABTA already has a *thin but real* AI pipeline: provider-agnostic adapters with a deterministic Mock AI mode, zod-validated structured outputs, a single repair retry, `agent_runs` audit metadata, teacher-approved objectives/assessments/interventions, and RLS that correctly hides answer keys, unpublished assessments and other students' evidence. It also has the right ground truth for learning intelligence: lessons, approved objectives, assessments, questions, answer keys, submissions, per-answer snapshots, XP and competition results.

What does **not** exist is the core of the target system:

1. **Layer A — private AI lesson context**: no table, no structured artefact, no review/approval surface. Lesson analysis generates summary/concepts/uncertainties and then **discards them**; only objective rows are persisted.
2. **Layer B — student study materials**: **zero** upload capability (0 storage buckets, 0 storage policies, no upload code, no file deps, text-only `lessons.content`).
3. **Evidence → intervention intelligence**: analysis is class-level and stored as unversioned JSONB; the comparability guard is dead code in the running app; intervention rationale is a JavaScript template string; follow-up evaluation is computed at render and never persisted; adaptive recommendations are stored but never consumed.
4. **Operating discipline**: no token/cost accounting, no per-user quotas, no max-output caps, no moderation/redaction, no prompt-version binding, no provider data policy — and student display names plus question correct-option indices are already sent to the external provider in the analysis prompt.

**Verdict: foundations PASS, target architecture NOT READY.** Phase 1 (Lesson Intelligence) is feasible **without** touching competitions, XP or RLS weakening, provided the privacy/security decisions in §12 are settled first. The recommended Phase 1 scope is: private `lesson_contexts` (versioned, teacher-visible only), deterministic generation with mock fallback, teacher review/approval, provenance binding to `agent_runs`, and a strict "no student read path" RLS posture. Student materials (Layer B) should be split to a following phase because storage/upload/file-processing is greenfield and 1 MB server-action limits + no PDF/OCR pipeline make it a distinct project.

**Also flagged before Phase 1:** the local environment runs in **Mock AI** mode (`AI_PROVIDER` unset), and `agent_runs` is empty — no live AI call has ever been recorded in this database. Live-provider behaviour is therefore **UNKNOWN** and must be exercised in a separate, explicitly approved step (never in this audit).

---

## 2. Existing architecture (verified)

| Layer | Current implementation | Evidence |
|---|---|---|
| Framework | Next.js 16.4.6 App Router (`next dev --webpack`), React 19, TypeScript strict, Tailwind v4 | `package.json`; `src/app/**` |
| Rendering/actions | Server Components + `"use server"` actions (33 exported functions, 31 mutations) | `src/app/actions/*` |
| Auth | Supabase SSR cookie sessions; `requireRole` for pages, `requireActionRole` for every mutation | `src/lib/auth/{require-role,action-role}.ts` |
| Data | Supabase Postgres + RLS; app runs on the publishable key only (no service role) | `src/lib/supabase/server.ts`; `scripts/smoke/run.mjs` (service role only in smoke) |
| Schema | 18 migrations; **25 public tables**, **49 policies**, **37 functions** (22 SECURITY DEFINER, 35/37 pinned search_path), 0 views, **0 storage buckets** | live catalog |
| AI | Provider adapters (Gemini native + OpenAI-compatible HTTP), Mock AI, zod contracts, one repair retry, `agent_runs` metadata | `src/lib/ai/*` |
| Learning logic | Pure arithmetic facts + thresholds, comparability/compare modules, XP/level helpers | `src/lib/learning/*` |
| Background jobs | none (no queue/worker/cron) | repo scan |
| Storage | service exists (`[storage] enabled`, `file_size_limit = "50MiB"`), **bucket definitions commented out** | `supabase/config.toml` |

Live data footprint (local): 3 lessons (77–90 chars content), 1 classroom (grade 8 / Science / curriculum NULL), 2 students, **0 lesson_objectives**, 2 published challenge assessments (one with 0 questions), 3 submissions, 2 `student_answers`, **0 agent_runs / 0 learning_analyses / 0 interventions**, 1 competition with 2 revisions.

### Authoritative table inventory (25)

Identity/classroom: `profiles`, `classrooms`, `classroom_memberships`.
Lesson/learning: `lessons`, `lesson_objectives`, `lesson_assignments`, `lesson_study_progress`, `assessments`, `questions`, `answer_keys`, `submissions`, `student_answers`, `xp_transactions`, `achievements`.
AI/analysis: `agent_runs`, `learning_analyses`, `interventions`, `companion_messages`.
World: `world_regions`, `world_locations`.
Competitions (Phase 7, committed in `a75ada0`): `competitions`, `competition_result_revisions`, `competition_results`, `competition_results_history`, `competition_awards`.

Key shapes (PROVEN via `information_schema`):
- `lessons(id, teacher_id, title, learning_objective, content, created_at, updated_at)` — **no grade/subject/curriculum, no attachments, no context JSON**.
- `classrooms(..., grade_level int, subject text, curriculum text)` — the only education-context store (nullable).
- `lesson_objectives(lesson_id, teacher_id, position, statement, skills text[], evidence, source ai|teacher, approved bool, agent_run_id)`.
- `agent_runs` — metadata only: `teacher_id, lesson_id, kind (4 values), provider, model, status, duration_ms, input_chars, objective_count, repaired, error_message`. **No prompt/response/source text.**
- `learning_analyses` — `evidence_snapshot jsonb, observations jsonb, insufficient_evidence` (class-level snapshot, teacher-only).
- `interventions` — `status draft|approved|assigned`, `scope class|student`, linked practice/follow-up assessments, `agent_run_id`.
- `companion_messages` — `question, answer, refused, provider, model, context_missing` (student-owned; teacher can read own classes by policy).
- `xp_transactions` — `amount 1..500`, `source_type` CHECK = `'assessment'` only, UNIQUE(student, source_type, source_id).

---

## 3. Existing feature inventory

### Lesson management (teacher) — PROVEN
- Create lesson: **title (≤160), optional learning objective note (≤500), content text (1–20 000)** only (`src/app/teacher/page.tsx:295-307`, `actions/learning.ts:44-61`).
- Create class: name (+ optional grade 1–12, subject, curriculum) (`actions/learning.ts:16-42`; migration `012`).
- Learning outcomes: AI analysis → unapproved `lesson_objectives` → teacher edit/delete/add/approve (single or bulk) (`actions/lesson-objectives.ts:37-259`).
- Assign lesson to class: `lesson_assignments` upsert; **no unassign/edit/delete action**; repeat assign hits a missing UPDATE policy (`learning.ts:63-72`).
- No lesson edit/delete/versioning surface.

### Student study experience — PROVEN
- Home: learning path (assignment order), XP/level, next quest, join class (`src/app/student/page.tsx`).
- Quest page: renders `lessons.content` as a Markdown subset via `LessonText`; “mark studied” (`lesson_study_progress`); challenge form; submitted-state review with per-question feedback from stored `student_answers`; companion panel; progression guard; empty states (`src/app/student/quest/[assignmentId]/page.tsx`).
- No uploaded materials, no PDF/image viewer, no downloads, no AI-generated private context exposure (none exists).
- Buddy page: standalone companion with honesty copy; teacher-visibility promise displayed. **The bottom “Ask a question…” composer and topic chips are decorative (no input/form/button)**; the only functional ask path is `quest#ask` (`src/app/student/buddy/page.tsx:91-113`).
- **Study action is acknowledgement only:** `mark_lesson_studied` writes `lesson_study_progress`, but progression (`decideLessonAccess`) counts only a *submission*, and the quest guard hardcodes `studied: false`. The quest copy “Studying it still moves your path forward” and a stale action comment are therefore inaccurate (`quest/[assignmentId]/page.tsx:86-96,328`; `actions/learning.ts:100`).
- **Completion signal inconsistency (code-proven):** Home counts a lesson complete from a **challenge** submission only, while the quest guard accepts a submission to **any published assessment** — a practice/follow-up submission could unlock the next lesson while Home still shows it incomplete (`student/page.tsx:49-51,98-104` vs `quest:70-79`). Local data has no practice/follow-up, so live effect is **UNKNOWN**.
- **No retake UI:** the challenge form disappears after any submission even though the DB supports `attempt_no` (`quest:359,390`; migration 006:11-16,191-196).
- **Join-class gating:** the join form renders only when the student has **no** assignments; a student with lessons cannot join another class from Home, and Profile has no join form (`student/page.tsx:252-259`).
- **Dead render surfaces:** `KnowledgeStem`, `LessonFocus`, `StemTrack`, `learning-path.tsx`, `StudentWorld`/`Hud` are imported/computed but not rendered on the live Home; the pixel-art stem is currently not shown (`student/page.tsx:5,144-150,287-291`).

### AI capabilities — PROVEN (see §4)
Lesson understanding (objectives), challenge generation, companion Q&A, learning analysis, comparability/compare maths; interventions are template-based; adaptive recommendation is display-only.

### Learning intelligence
- Facts are deterministic arithmetic over submissions/answers; interpretations come from the analyst adapter; analyses stored as JSONB snapshots.
- Objective evidence rules: ≥3 answers per objective for hypotheses, ≥2 students for class judgement, strength ≥4 attempts & ≥80 %, gap ≤60 % (`src/lib/learning/analysis.ts:36-45`) — surfaced honestly with “not mastery” disclaimers.
- XP: `submit_challenge` awards once per assessment; `xp_transactions` is an assessment-only ledger; `profiles.xp` mirrors it (live: Amina 22 = ledger 22).
- **Comparative guard**: `src/lib/learning/comparability.ts` is never imported by the app — the dashboard compares assessment *kinds* only (`analytics/page.tsx:315-321`).

### Teacher workflows — PROVEN
Class → lesson → objective approval → challenge generation → review/edit → approve → publish → assign; classroom evidence table; AI learning-analysis; intervention draft → approve → assign (publishes practice + follow-up). All mutations re-check teacher role from the session; RLS re-derives ownership. Gaps: no review of generated intervention questions, no AI proposal queue, no per-student interventions (schema supports, code never sets), lesson-scoped assessment uniqueness causes cross-class collisions, `assignLesson` repeat fails.

---

## 4. Existing AI capability inventory

| Capability | Status | Notes / evidence |
|---|---|---|
| Lesson understanding → objectives | **Implemented, both paths** (live unexercised) | zod `analysisSchema` (summary/concepts/objectives/uncertainties); live one repair retry then hard fail; **summary/concepts/uncertainties discarded** after persistence; no lesson context artefact |
| Challenge generation | **Implemented, both paths** | zod question schema incl. `objectiveId` grounding; requires approved objectives; **deletes existing questions** and rewrites (destructive regeneration risk) |
| Companion Q&A | **Implemented, both paths** | answer must cite verbatim lesson quotes; refusal tracked; prompt forbids final answers; **no structural answer-key check** |
| Learning analysis (interpretation) | **Implemented, both paths** | deterministic facts + LLM interpretation; stored in `learning_analyses` with limitations; no token accounting |
| Comparability / compare | **Module implemented, guard dead in app** | `comparability.ts` unused by app; UI compares kinds only |
| Intervention planning | **Template / mock only** | rationale is an inline JS template string; no AI plan; class-wide only |
| Adaptive recommendations | **Partial, display-only** | `difficultyRecommendation` stored in JSONB and rendered once; never consumed |
| Follow-up evaluation | **Computed at render, never persisted** | aggregate comparison only; no baseline/follow-up snapshot ids |
| Mock AI | **Implemented and exercised** | `AI_PROVIDER` unset → `live:false` mock; offline `check:ai` 6/6 suites PASSED |
| Live AI | **Configured credentials but disabled** | `.env.local` has AI_BASE_URL/AI_MODEL/AI_API_KEY, **no AI_PROVIDER** ⇒ mock |
| Usage/cost tracking | **Absent** | latency + input chars only; no tokens, cost, quotas, max output caps |
| Prompt versioning | **Absent** | duplicated prompt literals (`prompts.ts` vs `challenge-http.ts`) already drifted (difficulty rule mismatch) |
| Moderation / redaction | **Absent** | no PII pseudonymisation, no output moderation, no retention policy |

Contracts (as implemented): zod parsers gate every model output; failures return `{ok:false, reason}`, trigger one repair, then `AiAnalysisError` (“…twice. Nothing was saved.”). Companion additionally requires 1–3 verbatim lesson quotes for non-refusal answers.

---

## 5. Two-layer lesson architecture assessment

### Layer A — private AI lesson context

**Current state: ABSENT (PROVEN).** No table/column/JSON store for overview, key concepts, definitions, skills, expected level, misconceptions, assessable concepts, or outcome relationships. The closest artefacts are (a) free-text `lessons.learning_objective`, (b) approved `lesson_objectives` rows, (c) the discarded analysis summary/concepts/uncertainties, (d) class-level `learning_analyses` JSONB (teacher-only, class-scoped), (e) `classrooms.grade_level/subject/curriculum` (nullable; live curriculum NULL; **not sent to the lesson analyser at all**).

**Required (recommended design):**
- New table `lesson_contexts` — `lesson_id` FK (1 active version per lesson), `version`, `status draft|approved|superseded`, `source ai|teacher`, `agent_run_id`, `prompt_version`, `source_hash`, `context jsonb` **or** normalised child tables; `overview`, `key_concepts[]`, `definitions[]`, `skills[]`, `expected_level`, `misconceptions[]`, `assessable_concepts[]`, `objective_links[]`, `uncertainties[]`.
- Immutable versions + `superseded_by` (mirrors the competition revisions pattern, which is the one append-only pattern already proven in this repo).
- RLS: teacher owner ALL; **no student SELECT policy**; optional narrow read for the companion via `SECURITY DEFINER` RPC that returns only an allow-listed projection (never raw context).
- **Critical:** do **not** add these as columns on `lessons`. The student read policy `EXISTS(lesson_assignments … is_classroom_member)` returns the **entire row**, so any private column would be student-visible.

### Layer B — student study materials (teacher-provided files)

**Current state: ABSENT (PROVEN).** 0 buckets, 0 storage policies, no `storage.from/upload/createSignedUrl` code, no `route.ts` handlers, no PDF/image/office/OCR dependencies, no metadata table, no MIME/magic-byte/size validation, no malware scanning. Student material today is `lessons.content` text only (≤20 000 chars, Markdown subset).

**Evaluate (answers):**
- **PDF support:** none. Requires either native in-app embed (browser PDF viewer via signed URL) or server text extraction; no library exists.
- **Images:** none; static marketing PNGs only.
- **Documents (docx/pptx):** none; needs conversion (LibreOffice-class) or extraction service.
- **Storage permissions:** bucket must be **private**; policies keyed on a path convention (`lesson/{lessonId}/{uuid}.ext`) resolved server-side, never `using (true)`. `storage.objects` currently has default grants to `anon`/`authenticated`, so **RLS is the only gate** — a single permissive policy would expose files immediately.
- **File access controls:** teacher writes only for own lessons; students read only when the lesson is assigned to a class they belong to; signed URLs generated server-side with short TTL; no public URLs.
- **Upload validation:** MIME allow-list + magic-byte sniffing + per-type size caps + page limits + filename sanitisation are all **missing**.
- **File processing:** unknown/unbuilt. Synchronous 25 s (chat) / 45 s (Gemini) provider timeouts and Next's default **1 MB server-action body limit** make large-file handling via actions infeasible; needs direct-to-storage signed upload or a route handler plus an async job.
- **Storage cost/size:** do **not** set a limit yet (as instructed). Decision inputs to collect: typical teacher material types/sizes, whether files must be viewable in-app or downloadable only, and whether content must be extracted for AI.

**Recommendation:** split Layer B into its own phase. Phase 1 can ship Layer A + private context review without storage. Phase 2 (materials) needs bucket/policies/upload/validation/rendering decisions that are not yet made.

---

## 6. Database and RLS assessment

**Strengths (PROVEN):** RLS enabled on 25/25 tables; all 49 policies are `authenticated`-only (no anon policies); student access is row-scoped (`student_id = auth.uid()`) or classroom-scoped via `is_classroom_member`/`teaches_classroom`; `answer_keys` has exactly one teacher-owner policy and **no student policy** (live probe: 0 rows vs 2 keys); unpublished assessments and revisions/history are invisible to students; teacher isolation verified with a synthetic second teacher (0 rows everywhere); competition tables are SELECT-only for authenticated with writes through SECURITY DEFINER RPCs.

**Reusable patterns:** `class_students` (migration 017) is the model for a privileged, ownership-checked read RPC; competition revisions (016) are the model for append-only versioning with `superseded_by`; `agent_runs` provides run provenance; `learning_analyses.evidence_snapshot` is the model for a frozen evidence snapshot.

**Risks (PROVEN, non-blocking today but must be fixed before new sensitive tables):**
1. Legacy `anon` table grants on classrooms/memberships/lessons/lesson_assignments and world tables (RLS denies, ACLs broader than needed).
2. PUBLIC EXECUTE on migrations 0001–0006 functions (`submit_challenge`, `mark_lesson_studied`, `join_classroom_by_code`, helpers). Bodies re-check `auth.uid()`/role, so no escalation today; hygiene fix = `revoke … from public, anon`.
3. `lessons` "students can read assigned lessons" returns the **whole row** → any future private column leaks.
4. `lesson_assignments` lacks an UPDATE policy (repeat assign errors).
5. No teacher-read policy on `profiles` → analytics renders "Student" instead of names (product gap already documented).
6. `companion_messages` INSERT is student-writable with free-text `answer/provider` → teacher-visible transcript is **forgeable** (integrity risk).
7. No `storage` policies/buckets; default grants make future policy mistakes high-impact.

---

## 7. AI security assessment

| Area | Finding | Verdict |
|---|---|---|
| Secret exposure | AI keys only in `src/lib/ai/*`; no `NEXT_PUBLIC_AI*`; no client component imports `@/lib/ai`; runtime `window` guards in adapters; no `server-only` package guard | **PASS (static)**; bundle scan **UNKNOWN** |
| Answer-key isolation | Companion/analysis inputs never include `answer_keys` rows; companion prompt built from lesson + approved objectives only | **PASS (companion)** |
| Answer keys to provider | Learning-analysis prompt sends question prompts, option counts and **correct option index** to the provider | **RISK** — contradicting “keys never leave the server”; must be removed or contractually covered |
| Child PII to provider | Analysis prompt sends classroom name, lesson titles, **student display names + per-student accuracy** | **RISK** — needs pseudonymisation/aggregation + provider data policy |
| Final-answer prevention | Prompt-only (“give a hint, never the graded answer”); structural validation only checks lesson-quote grounding | **GAP** — no answer-key overlap check; live model could state an answer and still pass |
| Prompt injection | Lesson content, student question (≤600), last 3 turns inserted verbatim; no delimiters/spotlighting; no output allowlist | **RISK** — worst case today is misleading prose/refusal bypass (AI has no tools/DB), but uploaded files will raise severity |
| Companion transcript integrity | Student can insert arbitrary `answer/provider` rows for own assignment | **RISK** — teacher-facing “what the AI said” is forgeable |
| Refusal semantics | `refused` flag stored/rendered; `context_missing` computed but not enforced in live path | **PARTIAL** |
| Cost/abuse controls | No max output tokens, no per-user quotas, no budget caps, up to 2 provider calls per generation | **RISK** |
| Fail-over | If live is configured and the provider fails, the action errors; no degrade-to-mock fallback | **DECISION NEEDED** |
| Auditability | `agent_runs` stores metadata only — cannot reconstruct what the AI was shown; no prompt version/hash; intervention failures write no run row | **GAP** |
| Mock AI | Deterministic, offline-tested (`check:ai` 6/6), selected when `AI_PROVIDER` is absent | **PASS**; mock cannot process current Science fixtures (fraction-only mock analyzer/generator) |

---

## 8. Missing capabilities (Phase 1 scope inputs)

1. Private, versioned AI lesson context (Layer A) + review/approve UI + provenance.
2. Lesson-level education context (grade/subject/curriculum currently class-level only; analyser receives none).
3. Structured, deterministic context generation with mock parity and prompt-version binding.
4. Redacted/pseudonymised evidence view for any provider call; remove correct-option indices.
5. Answer-key leak detection for companion/analysis outputs.
6. Persisted follow-up evaluation with baseline/follow-up snapshot references and comparability enforcement (the guard module exists but is not wired).
7. Intervention review screen before student visibility; intervention plan contract (AI proposal, not template).
8. Agent-run payload/audit expansion (prompt version/hash, tokens, cost, correlation id) and failure-path auditing.
9. Quotas/rate limits/max-output caps and provider data-policy decisions.
10. Student study materials (Layer B): bucket, metadata, upload, validation, signed access, rendering, scanning — **separate phase**.
11. Teacher-visible student names (existing remediation C1) and cross-class evidence scoping (C2) — prerequisites for trustworthy intervention intelligence.
12. **Study/progression truthfulness:** make “studied” actually unlock or correct the copy/guard, and unify the completion signal between Home and the quest guard (`student/page.tsx:49-51,98-104` vs `quest:70-79`); otherwise any AI-generated practice/follow-up will create contradictory progression states.
13. **Retake/non-destructive assessment policy:** DB supports attempts but there is no retake UI and regeneration deletes graded questions (`assessments.ts:163`); needed before AI generation is expanded.
14. **Join-class gating:** students with lessons cannot join additional classes from Home (`student/page.tsx:252-259`); matters once multiple classrooms/adaptive grouping exist.
15. **Tighten whole-row grants:** `lesson_objectives` students can read approved rows’ `skills/evidence/source/agent_run_id/teacher_id` columns (page selects only `statement`); consider a column-limited view/RPC before richer AI evidence is stored there.
16. **Dead/unrendered surfaces:** `KnowledgeStem`/`StudentWorld`/`Hud`/`learning-path` are not rendered; decide to wire or delete before building student-facing AI context views.

---

## 9. Recommended architecture (contracts)

**Orchestration boundary (invariant):** the AI model never receives database access or tools. Server actions (user JWT + role + RLS) build an allow-listed, pseudonymised input; the adapter returns a string; zod validates; the server writes validated rows via RLS/SECURITY DEFINER RPCs. No service-role in the app. Mock mode must remain a first-class path.

| Contract | Shape (proposed) | Storage |
|---|---|---|
| `LessonContextV1` | `{lessonId, version, sourceHash, promptVersion, provider, model, overview, keyConcepts[], definitions[], skills[], expectedLevel, misconceptions[], assessableConcepts[], objectiveLinks[], uncertainties[]}` | new `lesson_contexts` (+`lesson_context_versions` if mutable review needed) |
| `GenerationRunV1` (extend `agent_runs`) | add `prompt_version, prompt_hash, attempt, input_tokens, output_tokens, cost_micros, correlation_id, policy_decision jsonb`, unique idempotency key | `agent_runs` |
| `EvidenceSnapshotV1` | `{classroomId, computedAt, factsVersion, sourceSubmissionIds[], objectives[], questions[], students[] (pseudonymised), thresholds}` | `learning_analyses.evidence_snapshot` (versioned reference) |
| `AnalysisResultV1` | `{factsHash, summary, observations, challengeItems, difficultyRecommendation, limitations, insufficientEvidence, citations[]}` | `learning_analyses.observations` |
| `InterventionPlanV1` | `{classroomId, lessonId, objectiveIds[], scope, strategy, rationale{evidenceRefs[],statements}, practiceSpec, followUpSpec, successCriteria{metric,minAttempts}, createdByRunId, approvalState}` | `interventions` + child plan JSONB/table |
| `FollowUpEvaluationV1` | `{interventionId, baselineSnapshotId, followUpSnapshotId, comparable, mismatches[], perObjective[{objectiveId,before,after,deltaPoints,verdict}], studentPairs[], limitations[], causalClaim:false, evaluatedAt, deterministic:true}` | new `intervention_evaluations` |
| `RecommendationV1` | `{objectiveId, direction, reason, evidenceRefs[], confidence, expiresAt, consumedByRunId}` | new `learning_recommendations` |

**Human approval checkpoints:** objectives (existing), lesson context (new), challenge questions (existing), intervention plan (extend existing draft→approved→assigned with a review screen), any recommendation that changes student-facing content.

**Error handling:** one repair retry (existing), then hard fail with user-safe message; write the `agent_runs` row on **all** paths (including intervention failures); no partial artefact persistence (single transactional RPC or compensating cleanup).

**Usage tracking:** tokens/cost per run (provider usage where available), quotas per teacher/student/day, max output tokens per call, model allow-list.

---

## 10. Phase 1 implementation blueprint — Lesson Intelligence

**Goal:** for each lesson, generate, store, review and approve a private, structured lesson context that later features (assessment generation, companion, interventions) can consume — with mock parity, provenance, and zero student exposure.

### 10.1 Database & security (sequential first)

| Step | What exists | What’s missing | Change | Objects/files | Dependencies | Security | Acceptance |
|---|---|---|---|---|---|---|---|
| D1 | `lessons` + `lesson_objectives` + `agent_runs` | private context store & versioning | New migration `2026….019_lesson_contexts.sql`: `lesson_contexts` (1:1 active) + `lesson_context_versions` (immutable, `superseded_by`), CHECK constraints, `UNIQUE(lesson_id, version)` | new migration; no edits to 001–018 | — | RLS: teacher owner ALL; **no student policy**; `revoke all … from public, anon`; optional `SECURITY DEFINER` projection RPC for future companion use | Applying migration on disposable DB: teacher CRUD own lesson; student SELECT = 0 rows even when assigned; anon = 0; migration applies after 018 cleanly |
| D2 | `agent_runs` metadata | prompt/version/cost/attempt fields | Extend `agent_runs` **additively** (nullable columns + index) in same migration | `agent_runs` | D1 | teacher-owner RLS unchanged; no client DML | INSERT with new columns succeeds; old rows nullable; existing policies still 26-row isolation |
| D3 | No private-context RPC convention | privileged read/write path | Optional RPC `upsert_lesson_context(...)` `SECURITY DEFINER`, pinned search_path, ownership re-check; internal helper revoked from clients | new function | D1, D2 | follow `class_students` pattern (017): caller null → raise; teacher ownership → raise; revoke from public/anon; grant authenticated | unauthorized teacher/student/anon calls rejected; owner succeeds; audit fields set |
| D4 | No verification harness for context RLS | tests | New `scripts/ai-learning/verify_019.sql` (BEGIN…ROLLBACK, CHECK notices) | new script | D1–D3 | read-only fixtures inside rollback | 100 % assertions pass on local + clean rehearsal DB |

### 10.2 Backend & AI processing (after D1–D2; parallel with 10.3 after contracts frozen)

| Step | Existing | Missing | Change | Files | Deps | Security | Acceptance |
|---|---|---|---|---|---|---|---|
| B1 | zod analysis contract (`schema.ts`) | context contract (LessonContextV1) | Add `contextSchema` + parser with strict bounds (overview ≤1200, concepts 1–12, definitions ≤12, skills ≤8, misconceptions ≤8, assessableConcepts ≤12, uncertainties ≤6), tolerate one repair | `src/lib/ai/schema.ts`, `types.ts` | — | no prompt changes yet | unit checks via existing `check:ai` pattern: valid/invalid fixtures; no partial acceptance |
| B2 | `resolveLessonAnalyzer` (mock + live) | context generator capability | Add `LessonContextGenerator` adapter (mock deterministic + HTTP/Gemini), separate prompt; **send lesson context** (title, objective, content, classroom grade/subject/curriculum resolved from assignments) | `src/lib/ai/context*.ts`, `index.ts`, `prompts.ts` | B1, D2 | lesson is teacher-owned; provider input contains no student data; prompt version constant recorded | mock determinism test; live path compiles; `check:ai` extended; no PII fields in prompt (assert by unit test) |
| B3 | `analyzeLesson` action writes objectives | context generation action + persistence | New `generateLessonContext` action: `requireActionRole("teacher")` → ownership → adapter → zod → insert version + `agent_runs` (success/failure) → revalidate | `src/app/actions/lesson-context.ts` (new) | B2, D1–D3 | action never trusts client lessonId beyond uuid + RLS/ownership; no service role; failure records run | success creates inactive context + run; failure records run and surfaces safe message |
| B4 | Analysis prompt sends correct-option indices + student names | redaction | Introduce `redactEvidence()`/pseudonymisation for **any** future provider call; for Phase 1 ensure context prompts contain zero student data | `src/lib/ai/analysis.ts` touch points (deferred fix), `docs` decision | B2 | prevents child PII leakage | unit test: prompt strings contain no display_name/accuracy/correctIndex |
| B5 | `check:ai` suite | context checks | Extend `scripts/ai/check_lesson_context.cjs` + tsconfig.check include | `scripts/ai/*` | B2 | offline | `npm run check:ai` still 0, new suite PASSED |

### 10.3 Teacher experience (parallel with 10.2 once actions exist)

| Step | Existing | Missing | Change | Files | Deps | Security | Acceptance |
|---|---|---|---|---|---|---|---|
| T1 | Teacher studio lesson cards | private context view/approve | Add “Lesson context” panel per lesson: status chip (none/draft/approved/superseded), generate button, structured read-only display, approve/regenerate, uncertainties list | `src/app/teacher/page.tsx`, new `src/features/teacher-studio/components/LessonContextPanel.tsx` | B3 | server component + actions only; no client fetch of private data | teacher can generate, review, approve; another teacher sees forbidden; students never see the panel |
| T2 | objective approval pattern | context edit surface | Optional minimal edit (overview/key concepts) before approval; edits mark `source='teacher'` and bump version | same | T1 | ownership re-check in action | edit persists as teacher-sourced version; audit row |
| T3 | Mock/Live badge pattern | context badge | Show provider/model + mock badge + generated-at + prompt version (no secrets) | panel | B2 | no keys shown | badge matches resolver setup |

### 10.4 Student experience

**Phase 1 = no student-facing change.** Acceptance is *negative*: students cannot read `lesson_contexts`/versions under any route or RLS path; existing lesson pages unchanged. (Layer B materials are explicitly deferred.)

### 10.5 Testing & acceptance (sequential after T1)

| Step | Test | Acceptance |
|---|---|---|
| Q1 | SQL harness `verify_019.sql` (BEGIN…ROLLBACK) | teacher own CRUD; student 0 rows; anon 0; non-owner teacher 0; version/supersede integrity; `agent_runs` failure row written |
| Q2 | Clean-DB rehearsal (`001→019` one pass) | all migrations apply with 0 errors; harness 100 %; existing `verify_016/017/018` still pass (competitions untouched) |
| Q3 | `npm run check:ai` + `typecheck` + `lint` + `build` | 0 failures; new suite deterministic |
| Q4 | Mock E2E: generate context for a Science lesson | mock output valid, approved, provenance recorded; deterministic across two runs |
| Q5 | Security probes (`BEGIN; SET LOCAL ROLE authenticated; claims; SELECT`) | no student/anon/non-owner visibility of private context; no PII in prompt (unit) |
| Q6 | Regression: competitions/pages unaffected | existing routes render; `a75ada0` tests unchanged |

**Phase 1 ordering:** D1 → D2 → D3 → D4 (DB/security gate) → B1 → B2 → B3 (+B4) → T1 → T2/T3 → Q1–Q6. B1/B2 can start in parallel with D3; T1 can start once B3 contract is frozen. Nothing sequential after Q1 except final checks.

---

## 11. Dependencies and parallel work plan

- **Hard sequential:** D1→D2→D3→D4 (schema before adapters write to it; RLS before any UI).
- **Can parallelize:** B1 (contract) with D3 (RPC), T1 (UI skeleton with mock fixtures) with B2 (adapter), scripts/verify harness authoring with B3.
- **External dependencies:** none for Phase 1 in mock mode; live provider requires explicit approval + secrets handling.
- **Blocking prerequisites from the remediation roadmap:** C1 (teacher can read student names) and C2 (classroom-scoped evidence) are required before *intervention/follow-up* intelligence; they are **not** needed for private lesson context.
- **Competitions (Phase 7) must not be touched** — committed in `a75ada0`; 019 must not alter competition tables/functions.

---

## 12. Risks and unresolved decisions

1. **Child PII to a third-party LLM** — analysis prompt sends student display names + per-student accuracy today; Phase 1 must not repeat this and should schedule the redaction fix.
2. **Answer keys to provider** — correct-option indices in analysis prompts; decide remove vs contractual cover.
3. **Storage policy** — bucket names, ownership path convention, MIME allow-list, per-type caps, signed-URL TTL, malware scanning, retention; also anon/authenticated storage default grants.
4. **Upload transport** — 1 MB server-action cap; direct-to-storage signed upload vs route handler; max size TBD from real teacher materials.
5. **Private context visibility** — teacher-only vs teacher+student display; erasure/retention; audit expectations.
6. **Provider data policy** — DPA/no-training terms; whether provider may retain content.
7. **Cost controls** — max output tokens, quotas, budget alarms, model allow-list.
8. **Mock semantics in production** — fail-closed vs degrade-to-mock; labelling.
9. **Prompt-injection standard** for untrusted lesson/uploaded content — delimiters/spotlighting, output allowlist, answer-key overlap detection.
10. **File-processing architecture** — synchronous vs async queue, OCR, page limits, timeout budget.
11. **`server-only` hardening** — add `import "server-only"` to `src/lib/ai/*` and extend the smoke guard to fail on client imports.
12. **RLS verification in CI** — promote the role/JWT probe pattern into a repeatable harness.
13. **Companion transcript forgery** — restrict inserts to server actions (RPC) before surfacing transcripts to teachers.

---

## 13. Testing and acceptance strategy

- **Unit/contract (offline):** extend `scripts/ai/check_*.cjs` for the new context schema/adapter; determinism equality across two mock runs; invalid-output rejection and repair-then-fail.
- **DB/RLS harness:** `BEGIN … ROLLBACK` SQL with `CHECK` notices (pattern proven by `verify_016/017/018`), run on local and a clean rehearsal DB.
- **Migration rehearsal:** fresh database, apply 001→019 in one pass; assert object parity and that competition verification suites still pass.
- **Security probes:** anon/student/non-owner teacher/owner teacher visibility matrix for every new object; storage probes once buckets exist.
- **Regression:** typecheck, ESLint, production build, `check:ai`, `check:world`; competitions routes untouched.
- **Live AI:** explicitly out of scope for Phase 1 acceptance unless separately approved; if approved, run labelled-live tests with cost caps and mock fallback.

---

## 14. Exact files and database objects likely to be affected by Phase 1

**New database objects (migration 019):** `lesson_contexts`, `lesson_context_versions` (or single table with version rows), extended `agent_runs` columns, optional `upsert_lesson_context` RPC, RLS policies (teacher-only), grants/revokes.
**Untouched:** migrations 001–018; all competition tables/functions; `answer_keys` policies; XP tables.

**Files likely created:** `src/lib/ai/context.ts`, `src/lib/ai/context-mock.ts`, `src/lib/ai/context-http.ts`, prompts additions, `src/app/actions/lesson-context.ts`, `src/features/teacher-studio/components/LessonContextPanel.tsx`, `scripts/ai/check_lesson_context.cjs`, `scripts/ai-learning/verify_019.sql`, migration `supabase/migrations/202611010019_lesson_contexts.sql`.
**Files likely modified:** `src/lib/ai/{index,schema,types,prompts}.ts`, `src/app/teacher/page.tsx`, `package.json` (only if a new check script is added), `docs/ai-learning/*` (reports).

**Explicitly not modified in Phase 1:** `src/app/student/**`, `src/lib/competitions/**`, competition migrations, `.env*`, `supabase/config.toml`.

---

## 15. Future phases and XP Shop audit (roadmap context)

**Roadmap caveat:** no committed master roadmap document exists in the repository (searched `docs/`; only `docs/product-readiness/REMEDIATION_ROADMAP.md` — remediation bands C/M/R, not the AI phase plan). The phase map below is therefore a **planning proposal** derived from the implemented system and the Phase 0 brief; it must be confirmed before Phase 2. **UNKNOWN: the authoritative 1–8 phase list.**

Proposed phase dependencies:

| Phase | Scope (proposed) | Depends on | Status |
|---|---|---|---|
| 1 | Lesson Intelligence: private AI context + teacher review | Phase 0 decisions; C1/C2 not required | **this blueprint** |
| 2 | Student study materials (Layer B): bucket, upload, validation, viewer; context-aware extraction | Phase 1 context schema; storage decisions | not started |
| 3 | Assessment Intelligence: context-grounded generation, non-destructive regeneration, objective coverage | Phase 1 context; remediation C4 | partial today |
| 4 | Evidence Intelligence: pseudonymised snapshots, per-objective mastery model, comparability wiring | C2; Phase 1 provenance | partial (facts exist) |
| 5 | Intervention Intelligence: AI plan contract, review screen, per-student scope, persisted follow-up evaluation | Phase 4; C1/C2; M1/M3 | template only |
| 6 | Adaptive learning: recommendations consumed by generation/assignment, spaced practice | Phases 4–5 | display-only |
| 7 | Competitions & Leaderboards | — | **complete in `a75ada0`; do not rebuild** |
| 8 | XP Shop / economy (audit first) | Phase 6; XP policy | placeholder |

**XP Shop audit (evidence):** `src/app/student/shop/page.tsx` is an honest placeholder (“no items and no way to spend XP”). `xp_transactions` is an **assessment-only ledger** (`source_type` CHECK = `'assessment'`), `amount 1..500`, unique per (student, source, id) — **no spend/debit, no inventory, no item catalogue, no purchase RPC**, no balance column beyond `profiles.xp`, `achievements` (2 fixtures) is display-only. Therefore Phase 8 is not “expose a shop”: it requires a ledger redesign to support debits (or a sanctioned spend RPC with audit), item/inventory schema, and reward-integrity rules that preserve every existing XP record. Recommend Phase 8 starts with a dedicated XP-economy design audit; no XP records or reward logic may be altered by other phases.

---

## 16. Git/environment preservation confirmation

- Audit was read-only: **no application source, migration, fixture, environment or dependency change**; the only file written is this report.
- Baseline preserved: branch `ui/brainly-v2`, HEAD `a75ada0`, **18 migrations**, 72 working-tree entries (17 modified + 55 untracked) unchanged; no staging, commit, push, reset, stash, checkout or clean.
- Database untouched: 25 tables / 37 functions / 49 policies / 0 storage buckets; no writes, no RPC mutations; RLS probes used `BEGIN … ROLLBACK`.
- No remote/staging/production access; no paid API calls (`check:live` **NOT RUN**); offline `check:ai` executed and **PASSED (6/6 suites, exit 0)**.
- Mock AI remains supported and is the currently active mode (`AI_PROVIDER` unset).

**Stop condition met:** audit and blueprint delivered; Phase 1 implementation **not started**; awaiting approval of Phase 1 scope (§10) and the decisions in §12.
