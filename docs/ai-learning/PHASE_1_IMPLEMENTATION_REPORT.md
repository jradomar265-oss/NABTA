# Phase 1 — Private Lesson Intelligence · Implementation Report

> **Post-upgrade note (2026-11-17):** lesson-context generation now supports an explicit
> live OpenAI provider (`AI_PROVIDER=mock|openai`) in addition to the deterministic Mock.
> Statements below that describe the original Mock-only boundary are retained as the
> Phase-1 baseline history; the current behaviour is documented in
> [`PHASE_1_OPENAI_INTEGRATION_REPORT.md`](./PHASE_1_OPENAI_INTEGRATION_REPORT.md).

**Date:** 2026-11-17 · **Branch:** `ui/brainly-v2` · **HEAD:** `a75ada0` (unchanged; nothing committed)
**Scope:** Phase 1 only (private, versioned AI lesson context + deterministic Mock generation + teacher review/approval)
**Environment:** local Supabase stack only · Mock AI only · no live provider calls · no API spend

Evidence labels: **PROVEN** = executed/observed; **CODE-REVIEWED** = inspected but not executed live; **DEFERRED** = intentionally out of Phase 1.

---

## 1. Verdict

**PASS WITH DOCUMENTED LIMITATIONS.**

Migration 019 applied locally; 68/68 SQL assertions pass on the local DB and on a clean 001→019 rehearsal;
Mock generation is deterministic and privacy-safe; teacher generation/review/approval/version-history works
end-to-end in the running production build; RLS denies students, anonymous users and other teachers; no
student PII, answer keys or correct-option indices reach the generator. One blocking defect found by
independent QA during the phase (non-atomic approval + client-managed approval fields) was fixed and re-verified.

---

## 2. Files created / modified

### Created
| File | Purpose |
|---|---|
| `supabase/migrations/202611010019_lesson_contexts.sql` | Private context table, guards, RLS, grants, `agent_runs` additive audit columns |
| `scripts/ai-learning/verify_019.sql` | 68-assertion BEGIN…ROLLBACK SQL harness |
| `src/lib/ai/lesson-context.ts` | Frozen contracts, zod schemas/parser, source hash, constants |
| `src/lib/ai/lesson-context-mock.ts` | Deterministic Mock context generator |
| `src/lib/ai/lesson-context-live.ts` | Phase-1 live boundary (throws, no transport) |
| `src/app/actions/lesson-context.ts` | `generateLessonContext` + `approveLessonContext` server actions |
| `src/features/teacher-studio/components/LessonContextPanel.tsx` | Teacher review/approval panel |
| `docs/ai-learning/PHASE_1_IMPLEMENTATION_REPORT.md` | This report |
| `docs/ui-redesign/impl/phase-1-lesson-context/*.png` | Responsive evidence screenshots |

### Modified
| File | Change |
|---|---|
| `src/lib/ai/index.ts` | **Additive only** (+49 lines at Phase 1): exports + `resolveLessonContextGenerator` (Phase-1 baseline was Mock-only; superseded by the explicit `mock`/`openai` resolver — see the upgrade report); existing resolvers untouched |
| `src/app/teacher/page.tsx` | +52 lines / 0 deletions: teacher-scoped `lesson_contexts` read, per-lesson panel, notices |

**Untouched:** migrations 001–018, `src/app/student/**`, competitions code/objects, existing AI resolvers, env files, dependencies.

---

## 3. Database objects (migration 019, applied locally — ledger 19)

- **Table `public.lesson_contexts`** (18 columns): `id`, `lesson_id` (FK lessons CASCADE), `teacher_id` (FK profiles CASCADE), `version`, `generation_status` (`succeeded|failed`), `status` (`draft|approved|superseded`), `prompt_version`, `schema_version`, `provider`, `model`, `source_hash`, `context` (jsonb object), `agent_run_id` (FK, SET NULL), `previous_context_id` (self FK, SET NULL), `approved_by` (FK, SET NULL), `approved_at`, `superseded_at`, `created_at`.
- **Constraints:** 5 FKs; `UNIQUE (lesson_id, version)`; checks for version ≥ 1, status/generation enums, `jsonb_typeof(context)='object'`, lifecycle-consistency (approved ⇒ actor+time, superseded ⇒ time, draft ⇒ all null).
- **Indexes:** partial `UNIQUE (lesson_id) WHERE status='approved'` (one approved per lesson) + `(lesson_id, version desc)` + `teacher_id` + `status` + `approved_by`.
- **Triggers (3, functions pinned `search_path`, not client-executable):**
  - insert guard: teacher must own the lesson; version must be `max+1`; draft-only insert; system-managed approval fields null; previous version same lesson & lower; `agent_run` belongs to same teacher.
  - update guard: provenance/payload immutable; `draft→approved` is a **single-statement atomic approval** that validates `generation_status='succeeded'`, rejects client-set approval metadata, supersedes the lesson's currently approved row *inside the same trigger transaction* (preserving its `approved_by`/`approved_at`) and stamps the new row's approver; client manual supersede is rejected; superseded rows are terminal.
  - delete guard: history is append-only (DELETE rejected for everyone except owner DDL).
- **`agent_runs` additive:** nullable `prompt_version`, `schema_version`; kind check extended with `lesson_context_generation` (existing kinds preserved; no backfill).
- **RLS + grants:** RLS enabled; exactly 3 policies (`SELECT/INSERT/UPDATE`, role `authenticated`, qual requires `teacher_id = auth.uid()` AND the parent lesson is owned by `auth.uid()`); **no student policy, no anon policy**; `revoke all … from public, anon, authenticated` then `grant select, insert, update … to authenticated` (no DELETE granted); trigger functions revoked from clients.

---

## 4. AI architecture (Mock-first)

- **Contracts (zod, strict):** input source schema (title, grade/subject/curriculum, objective hint, lesson content, approved objectives — unknown keys stripped) and output `LessonContextV1` (overview, concepts, facts+source tags, skills, objectives, expectedLevel, misconceptions, assessableConcepts, outcomeMappings, uncertainties) with explicit bounds; `parseLessonContext` accepts object/JSON/fenced/wrapped output and rejects junk, partial or out-of-bounds content.
- **Determinism:** identical input ⇒ deep-equal output and identical `run` metadata (`provider/model = mock`, `durationMs = 0`, prompt `lesson-context.v1`, schema `1`); `lessonContextSourceHash` is deterministic FNV-1a over allow-listed canonical JSON.
- **Honesty over invention:** facts only when explicitly supported by lesson text/objectives; missing grade/subject/curriculum/objectives/content each surface in `uncertainties`; no invented curriculum facts; `expectedLevel` = `Grade N` or "not specified".
- **Privacy:** no student names/IDs/emails; no answer keys, questions, options or correct indices anywhere in the input/output; contaminated fields are stripped by the input schema.
- **Provider boundary (Phase-1 baseline, superseded):** the original Phase-1 resolver returned the Mock **even when `AI_PROVIDER` was set**, and `createLiveLessonContextGenerator()` threw at construction. **This changed in the OpenAI upgrade:** the resolver now supports explicit `AI_PROVIDER=mock|openai`, the live factory delegates to the OpenAI Responses adapter, and there is no implicit fallback — see [`PHASE_1_OPENAI_INTEGRATION_REPORT.md`](./PHASE_1_OPENAI_INTEGRATION_REPORT.md).
- **Provenance:** every generation attempt writes an `agent_runs` row (kind `lesson_context_generation`, prompt/schema versions, status, duration, input size, error text on failure); the context row stores `agent_run_id`, `source_hash`, provider/model.

---

## 5. Teacher workflow

1. Lesson card → disclosure **“Private lesson context”** (summary shows `not generated` or `draft/approved/superseded · vN`).
2. Panel header **“Private AI Lesson Context — Teacher Only”** + **MOCK** badge + statement that students never see it (never described as study material).
3. **Generate private lesson context** (empty state) / **Generate newer version** → new immutable draft version; page notice.
4. Structured review: overview, core concepts, facts & definitions with source tags, skills, learning objectives, expected knowledge level, common misconceptions, assessable concepts, concept→outcome mappings, and a visually distinct **“Uncertainties and missing source”** box.
5. **Approve version N** (only valid latest draft) → approved + “In use for planning”; previous approved version becomes **superseded** automatically and remains visible in version history with its approval audit intact.
6. Loading (route skeleton), empty, success (`?notice=context-generated-mock|context-approved`) and error (`?error=`) states; no client-side fetch; all controls ≥44 px.

---

## 6. Security verification (PROVEN)

| Test | Result |
|---|---|
| Student `SELECT` on `lesson_contexts` | **0 rows** (all versions; even for assigned lessons) |
| Student `INSERT` / `UPDATE` | rejected (RLS + ownership guard; 0 rows for update) |
| Anonymous `SELECT` / `INSERT` | **permission denied** (no grants) |
| Other teacher `SELECT` | **0 rows**; insert rejected (lesson ownership); update 0 rows |
| Teacher owner | full own-lesson read/generate/approve |
| Client-set `approved_by` / `approved_at` / `superseded_at` | **rejected** (`system-managed`) |
| Client manual supersede | **rejected** (`superseded automatically on approval`) |
| Failed generation approval | **rejected** |
| Payload immutability (`context`, version, prompt/schema, teacher, lesson) | **rejected** |
| DELETE / history tampering | **denied** (append-only) |
| One approved per lesson | enforced by partial unique index + trigger (atomic replace) |
| Supersede audit preservation | old row keeps `approved_by`/`approved_at` + `superseded_at`; status `superseded` |
| Student code paths referencing private context | none (grep: 0 references in student routes) |
| Answer keys / correct indices to generator | none (input schema has no such fields; tested with contaminated input) |
| Cross-classroom metadata substitution | avoided: classroom grade/subject/curriculum used only when the lesson has exactly **one** visible assignment; otherwise null + `uncertainties` |

---

## 7. Blocking defect found during Phase 1, and its fix

Independent QA (and the Lead's live E2E) caught that the first version of `approveLessonContext` could never succeed:

1. it sent `approved_by`/`approved_at`, which the 019 guard rejects as system-managed → `ERROR: approved_by and approved_at are system-managed`;
2. it superseded the old approved row in a **separate** HTTP statement before approving — non-atomic; a failure could leave the lesson with no approved context.

**Fix (re-verified):** approval is now a **single client update** of `{ status: 'approved' }`; the update guard validates the transition and atomically supersedes the previously approved row inside the same trigger transaction, then stamps `approved_by`/`approved_at` (client cannot supply them); manual supersede is rejected. The action accordingly sends only the status and maps errors. A fresh-DB rehearsal and the local DB both run the updated migration/harness; the deployed guard was matched to the file (normalised `pg_get_functiondef` equality proven by QA).

Live proof after the fix: approve v3 → v4 generated → approve v4 → **v3 automatically superseded** (audit preserved), **v4 approved**, exactly one approved; notices rendered; UI history shows “3 earlier versions kept for audit”.

---

## 8. Mock generation test results (PROVEN)

- `npm run check:ai` → exit 0, 6/6 suites PASSED (existing behaviour unaffected).
- Independent QA harness: **38/38** checks PASS — determinism (two identical runs deep-equal; different title changes output), parser rejection matrix, missing-source uncertainties for grade/subject/curriculum/objectives/content, no invented facts when nothing is supported, PII/answer-key contamination stripped with byte-identical output, resolver always Mock for `{}`/`gemini`/`openai-compatible`, live factory throws with **0 fetch calls**, hash determinism/PII-insensitivity.
- AI agent's own check: 69/69 assertions PASS.

---

## 9. SQL verification & migration rehearsal (PROVEN)

| Check | Result |
|---|---|
| `scripts/ai-learning/verify_019.sql` on local DB | **68/68 PASS**, 0 failures, 0 SQL errors, rolled back (no residue) |
| Clean 001→019 rehearsal (disposable local DB, updated files) | **19/19 migrations one pass, 0 errors**; `verify_016` 32/32, `verify_017` 20/20, `verify_018` 22/22, `verify_019` **68/68**; object parity 26 tables / 40 functions / 52 policies / 19 triggers / 72 indexes; DB dropped |
| Local data after migration | 3 lessons intact, competitions (1) and XP (1 row/22) untouched; contexts only from Phase-1 test runs |
| Migration 001–018 modified | **no** (0 modified; 19 migration files total) |

Local DB context rows created by E2E (evidence data, not fixtures): lesson “Producers and consumers” → v1 draft, v2 draft (pre-fix runs), v3 superseded, v4 approved; 4 `agent_runs` rows. History is append-only by design; rows are harmless local evidence.

---

## 10. Responsive evidence (production build, local env, teacher authenticated)

| Width | Panel renders | Horizontal overflow |
|---|---|---|
| 390 | yes (stacked) | **0** |
| 768 | yes | **0** |
| 1024 | yes | **0** |
| 1440 | yes | **0** |

Screenshots (exact paths):
- `docs/ui-redesign/impl/phase-1-lesson-context/phase1-teacher-context-panel-1440.png`
- `…/phase1-teacher-context-panel-1024.png`
- `…/phase1-teacher-context-panel-768.png`
- `…/phase1-teacher-context-panel-390.png`
- Supporting: `teacher-context-empty-1440.png`, `teacher-context-generated-1440.png`, `teacher-context-approved-1440.png`, `teacher-context-history-1440.png`, `teacher-context-v2-1440.png`, `teacher-context-390.png`.
- Student page after generation (`student-quest-1440.png`) contains **no** marker of the private context.

---

## 11. Engineering checks

| Check | Result |
|---|---|
| `npx tsc --noEmit` | **PASS** (exit 0) |
| `npx eslint` (AI lib, action, teacher page, panel) | **PASS** (exit 0) |
| `npm run build` (production, local env inlined) | **PASS** — `Compiled successfully` (run after the approval fix) |
| `npm run check:ai` | **PASS** (6/6 suites) |
| `npm run check:world` | **PASS** |
| `git diff --check` | **clean** |
| Competition regression | `verify_016` 32/32 clean DB (local has one pre-existing environment-baseline failure `G1` due to an extra real XP row — not caused by 019), `verify_017` 20/20, `verify_018` 22/22 |
| `check:live` | **NOT RUN** — paid provider, prohibited |
| `check:smoke` | **NOT RUN** — requires service-role credentials |

---

## 12. Known limitations / deferred work

1. **Mock-only (Phase-1 baseline, superseded).** At Phase 1 completion live generation was intentionally unavailable. The **OpenAI upgrade** now supports `AI_PROVIDER=openai` with `OPENAI_API_KEY`/`OPENAI_MODEL`, bounded tokens/timeouts/retries, usage logging and explicit fail-closed configuration. Remaining upgrade items (persistent token/cost ledger, quotas/budget alarms, provider data policy, live-verified quality) are documented in [`PHASE_1_OPENAI_INTEGRATION_REPORT.md`](./PHASE_1_OPENAI_INTEGRATION_REPORT.md).
2. **Local DB ↔ migration file apply history.** Migration 019 was applied locally, then its update-guard function was refined for atomic approval and `CREATE OR REPLACE`d on the local DB (the migration is uncommitted and 001–018 cannot be rewritten). QA proved the deployed function is semantically identical to the function created from the file in a fresh rehearsal DB; fresh environments get the final version from the migration.
3. **Grade/subject/curriculum are class-level.** They are used only when the lesson is assigned to exactly one classroom; multi- or zero-class lessons pass nulls and report uncertainty rather than borrowing metadata. Lesson-level fields are not introduced in Phase 1.
4. **Mock cannot understand arbitrary subjects** (deterministic template/keyword derivation, e.g. fraction-oriented heuristics inherited from the existing analyzer). Content quality with real curricula will require the future live provider; uncertainties are explicit when source data is thin.
5. **Approve control is offered only for the newest valid draft** (by design, matching one-approved-per-lesson semantics). Older drafts remain read-only history.
6. **No `server-only` package guard** on `src/lib/ai` yet (import-graph + runtime `window` guards only) — recommended hardening before live providers.
7. **PostgREST/HTTP-level RLS** was not exercised with real tokens (SQL role/JWT simulation only), consistent with earlier phases.
8. **No student-facing change** in Phase 1, and Layer B (files/storage/OCR) is deferred per approval.
9. Local test data: 4 context versions + 4 runs for one lesson remain (append-only history; no delete by design).

---

## 13. Git status / environment after completion

- Branch `ui/brainly-v2`, **HEAD `a75ada0`** — **no commits, no staging, no push**.
- New/modified entries from Phase 1 (uncommitted): migration 019, `scripts/ai-learning/verify_019.sql`, `src/lib/ai/lesson-context*.ts`, additive `src/lib/ai/index.ts`, `src/app/actions/lesson-context.ts`, `src/features/teacher-studio/components/LessonContextPanel.tsx`, modified `src/app/teacher/page.tsx`, `docs/ai-learning/*`, `docs/ui-redesign/impl/phase-1-lesson-context/*`.
- Migration ledger: **19** (`202611010019`); local stack only; DB not reset; no destructive operations; competitions and XP untouched.
- Mock AI remains the active mode; no API credits consumed.

---

## 14. Verified vs assumptions

**Verified (executed):** migration apply, 68/68 SQL assertions (local + fresh rehearsal), clean 001→019 run, RLS/denial matrix, mock determinism/privacy checks, generate→approve→newer-version→auto-supersede end-to-end in the running production build, responsive rendering at four widths, tsc/eslint/build/check:ai/check:world/diff-check.

**Code-reviewed only / not executed:** HTTP-token PostgREST RLS, live-provider behaviour, multi-classroom lesson context resolution with real data (no such fixture), very large lesson content limits, and long-term retention/erasure policy.

**Not started:** Phase 2+ (materials/storage, evidence intelligence, intervention plans, adaptive recommendations), any live AI activation, and any commit/deployment.
