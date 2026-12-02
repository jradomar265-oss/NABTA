# Phase 1 Upgrade — Production-Ready OpenAI Integration · Report

> **Post-hardening note (2026-11-17):** this report describes the first OpenAI integration. The
> base-URL restrictions, bounded HTTP response body, model/pricing documentation cleanup and the
> provenance-integrity proposal are documented in
> [`PHASE_1_FINAL_HARDENING_REPORT.md`](./PHASE_1_FINAL_HARDENING_REPORT.md). This report is kept as
> the integration record; where it differs, the hardening report is authoritative.

**Date:** 2026-11-17 · **Branch:** `ui/brainly-v2` · **HEAD:** `a75ada0` (unchanged; nothing committed)
**Scope:** Phase 1 upgrade only — explicit `AI_PROVIDER=mock|openai` for private lesson-context generation. No Phase 2, no assessments/interventions, no migration.
**Environment:** local Supabase stack only · no remote/production access · **no paid API calls made** · no commit/push/deploy.

Evidence labels: **IMPLEMENTED** · **TESTED WITH MOCK** · **TESTED WITH LOCAL FAKE ENDPOINT** (real HTTP, fake provider, no spend) · **NOT YET TESTED (REAL OPENAI)** · **KNOWN LIMITATION**.

---

## 1. Architecture changes

**Before:** `resolveLessonContextGenerator()` always returned the deterministic Mock; `createLiveLessonContextGenerator()` threw at construction ("live disabled in Phase 1"); the server action hardcoded `provider/model = "mock"` in its audit row.

**After:**

```
generateLessonContext (server action, teacher session + lesson ownership)
        │
        ├── resolveLessonContextGenerator(env)          ← explicit provider selection
        │      ├── AI_PROVIDER=mock   → mockLessonContextGenerator (0 network calls)
        │      ├── AI_PROVIDER=openai → resolveOpenAIConfig(env) → OpenAI adapter
        │      └── unset/unknown/missing key/model → AiAnalysisError (fail closed)
 │
        ├── LessonContextSource (lesson text, objective hint, approved objectives,
        │   single-classroom grade/subject/curriculum)   ← no student data, never answers
        │
        ├── generator.generate(source)
        │      ├── Mock: deterministic derivation, no fetch
        │      └── OpenAI: POST /v1/responses, json_schema strict, store:false,
        │                 bounded max_output_tokens/timeout/attempts,
        │                 refusal/incomplete handling, one repair retry
        │
        ├── parseLessonContext() validation (Zod is authoritative; schema never weakened)
        ├── agent_runs insert (kind=lesson_context_generation, provider/model/prompt/schema)
        ├── lesson_contexts insert (new immutable draft version, DB-derived version)
        └── teacher review → single-statement atomic approval (migration 019 semantics unchanged)
```

**Files changed (this upgrade):**

| File | Change |
|---|---|
| `src/lib/ai/lesson-context-openai.ts` | **new** — OpenAI Responses adapter (`createOpenAILessonContextGenerator`, `resolveOpenAIConfig`), prompt/schema building, retries/timeouts/refusal/incomplete, usage/cost metadata |
| `src/lib/ai/lesson-context-live.ts` | Phase-1 throwing stub replaced by a thin factory delegating to the OpenAI adapter |
| `src/lib/ai/lesson-context.ts` | additive only: `OPENAI_LESSON_CONTEXT_PROMPT_VERSION`, `LessonContextUsage`, optional `attempts?/requestId?/usage?` on `LessonContextRun` (Mock output unchanged) |
| `src/lib/ai/index.ts` | additive exports + explicit `resolveLessonContextGenerator` (mock/openai/fail-closed, no fallback) |
| `src/app/actions/lesson-context.ts` | provider-aware audit rows (real provider/model/prompt/schema), config-failure auditing, server-side usage log (no secrets), safe error surfacing |
| `src/features/teacher-studio/components/LessonContextPanel.tsx` | provider badge (Mock / OpenAI / Not configured), live-output warning, provider hint when no version exists |
| `src/app/teacher/page.tsx` | server-only provider hint passed to the panel (no secrets) |
| `scripts/ai/check_lesson_context.cjs` | **new** — offline harness (mock + resolver + OpenAI mocked-fetch matrix) |
| `scripts/ai/live_lesson_context_smoke.cjs` | **new** — bounded live smoke test, guarded by `CONFIRM_LIVE_SPEND=1`; **not executed** |
| `package.json` | `check:ai` now also runs the lesson-context harness |
| `.env.example`, `docs/DEPLOYMENT.md` | documented `OPENAI_*` contract, fail-closed semantics, `OPENAI_BASE_URL` operator-trusted-only |
| `docs/ai-learning/PHASE_1_IMPLEMENTATION_REPORT.md` | stale "Mock-only" statements marked superseded; points here |

**Database:** **no migration was required and none was created.** Migration ledger remains **19** (`202611010019`); migrations 001–019 untouched. `agent_runs` already had `prompt_version`/`schema_version`; usage is emitted as a server log because no token/cost columns exist and a new migration was explicitly out of scope.

---

## 2. Provider selection behaviour

| `AI_PROVIDER` | Behaviour | Audit / UI |
|---|---|---|
| `mock` | deterministic Mock; **0 fetch calls**; even if OpenAI env is present | `provider=mock`, prompt `lesson-context.v1`, badge **Mock** |
| `openai` + `OPENAI_API_KEY` + `OPENAI_MODEL` | live OpenAI call; validated; draft version | `provider=openai`, real model, prompt `lesson-context.openai.v1`, badge **OpenAI**, live-unverified warning |
| `openai` but key missing | **fails closed before network**: `OPENAI_API_KEY is not set…` | failed `agent_runs` row, no context row |
| `openai` but model missing | fails closed: `OPENAI_MODEL is not set…` | failed run, no context row |
| unset / empty | fails closed: `AI_PROVIDER is not set. Set … "mock" or "openai"` | failed run (`provider=unconfigured`), no context row |
| unknown value | fails closed naming the value | failed run, no context row |

No implicit switching, no silent Mock fallback on OpenAI failure, and no path where Mock output is labelled as OpenAI output (provider comes from the generator's own run metadata).

**Operator configuration (server-side only):**

| Variable | Required | Default / bounds |
|---|---|---|
| `AI_PROVIDER` | yes for lesson contexts | `mock` or `openai` (explicit; no default) |
| `OPENAI_API_KEY` | with `openai` | server-only; never logged/stored/printed |
| `OPENAI_MODEL` | with `openai` | **no hardcoded default**; must be a model the account can use |
| `OPENAI_BASE_URL` | no | `https://api.openai.com/v1` | **Hardened:** HTTPS only, hostname exactly `api.openai.com`, no credentials/query/hash, default port; anything else rejected. Runtime custom endpoints are not supported (tests use a programmatic test-only override). |
| `OPENAI_MAX_OUTPUT_TOKENS` | no | 2500; clamped 256–16 000 |
| `OPENAI_TIMEOUT_MS` | no | 45 000; clamped 1 000–120 000 |
| `OPENAI_MAX_ATTEMPTS` | no | 2; clamped 1–5 |
| `OPENAI_PRICE_INPUT_PER_M` / `OPENAI_PRICE_OUTPUT_PER_M` | no | both or neither; only then is estimated cost computed |

**Model choice:** no model ID is hardcoded by the implementation and **no model ID is asserted as verified by this report**. The operator must choose `OPENAI_MODEL` from current official OpenAI documentation for their account, and must confirm that the chosen model supports structured outputs via the Responses API before enabling live mode. Model IDs seen in any older draft, screenshot or example are illustrative/unverified and must not be treated as valid API identifiers.

---

## 3. OpenAI API implementation

- **Official API, no new dependency:** the project already has no OpenAI SDK and Phase rules prohibit unapproved dependencies, so the adapter calls the official **Responses API** with `fetch` (server-only): `POST {OPENAI_BASE_URL}/responses`.
- **Structured output:** `text.format = { type: "json_schema", name: "lesson_context", strict: true, schema }`; `store: false` (no provider-side retention); `max_output_tokens` bounded.
- **Schema:** derived from the existing `lessonContextSchema` via `z.toJSONSchema(…, {target:"draft-2020-12", io:"output"})`, then recursively reduced to strict-compatible structural keywords (drops `$schema`, length/count/pattern/format/description/default constraints; forces `additionalProperties:false`). **Zod remains authoritative** — every response is re-validated by `parseLessonContext`; the schema was not weakened.
- **Prompt:** system rules require using only supplied material, no invented facts, no curriculum claims unless supplied, explicit `uncertainties`, source tagging (`lesson|objective|context`), JSON only. The user message contains only: title, grade/subject/curriculum ("not supplied" when absent), teacher objective hint, approved objective statements + skills, and lesson content.
- **Response handling:** `status:"incomplete"` → safe error (reason mapped: max tokens / content filter / other); refusal content → safe error; missing/empty output → malformed error; provider error statuses mapped to user-safe messages using a sanitized provider code only (never the raw body, never the key).
- **Bounded repair:** invalid JSON/schema gets **exactly one** repair request carrying the concrete validation reason; if still invalid → `AiAnalysisError("The AI response did not match the required structure, twice. Nothing was saved.")` — nothing is persisted.
- **Run metadata:** `provider:"openai"`, real model, `inputChars`, `durationMs`, `promptVersion:"lesson-context.openai.v1"`, `schemaVersion:"1"`, `attempts` (actual HTTP requests), `requestId`, usage tokens, optional cost.

---

## 4. Privacy protections

- **No student data:** the action never queries profiles/submissions/student_answers/answer_keys/questions for generation, and the prompt builder emits explicit allow-listed fields only. `lessonContextSourceSchema` strips unknown keys (live adapter now parses it too — parity with Mock); contaminated-input tests (student ids/emails/`answerKey`/`correctIndex`) prove nothing reaches the request body.
- **No answer keys:** answer keys exist only in the teacher UI path; the lesson-context generator never reads them. Assessment questions/options/correct indices are never sent.
- **No model DB access:** the AI layer receives data from the action; no DB handle, no tools, no service role. Only `fetch` to the configured provider endpoint.
- **Identity/authorization preserved:** session-derived identity (`requireActionRole("teacher")`), explicit lesson ownership filters, RLS backstop; private context remains teacher-only (3 policies, no student/anon policy), and students cannot read or trigger context generation.
- **No client exposure:** no `NEXT_PUBLIC_` AI vars; keys never returned, redirected, logged or stored; error mapping excludes raw provider bodies; client bundle scan = 0 hits for `OPENAI_API_KEY`/`OPENAI_BASE_URL`/key patterns.
- **Approval integrity unchanged:** teacher approval is a single `status:'approved'` update; the migration-019 guard atomically supersedes the prior approved version, keeps its audit, rejects client approval metadata/manual supersede; generation failures never create a context row.

---

## 5. Reliability and operational safeguards

| Safeguard | Implementation |
|---|---|
| Timeout | `AbortController`, default 45 s (`OPENAI_TIMEOUT_MS`, 1–120 s) |
| Output bound | `max_output_tokens` default 2500 (256–16 000) |
| Retries | bounded (`OPENAI_MAX_ATTEMPTS` 1–5) only for 429/5xx/network/timeout, 250 ms×attempt backoff; auth/400/404/refusal/schema-invalid are not retried beyond the single repair |
| Rate limit | clear "rate limit" error after bounded attempts; no infinite loop |
| Auth/model/env failures | fail closed before network, actionable messages naming the missing variable |
| Refusal | explicit `AiAnalysisError("The model refused…")`, nothing persisted |
| Malformed/incomplete | validation + one repair, then hard fail; `status:"incomplete"` handled |
| Duplicate persistence | version derived from DB; unique `(lesson_id, version)` race retried once; adapter retries never duplicate rows (persistence happens once, after success) |
| Failure audit | every attempt writes an `agent_runs` row (kind, provider, model, status, duration, prompt/schema version, safe error); no context row is created |
| Usage metadata | tokens from provider `usage`; `attempts`/`requestId`; structured server log only |
| Cost logging | estimated USD only when both price envs and both token counts exist; otherwise absent (never fabricated) |
| Per-request limits | timeout, output tokens, attempts configurable; no per-user quota/budget enforcement yet (documented limitation) |

---

## 6. Cost controls

- No paid calls were made during implementation or verification.
- Server-side usage log line (`[lesson-context] generation usage`) contains provider/model/attempts/requestId/tokens/estimatedCostUsd — no prompt, lesson content or key.
- **No persistent token/cost ledger** (would need a migration; out of scope): cost visibility is log-only, no quotas/budget alarms.
- **Bounded live smoke test prepared, not run:** `scripts/ai/live_lesson_context_smoke.cjs`. It refuses to run without `CONFIRM_LIVE_SPEND=1`, prints an estimate first, hard-caps at exactly **one** real request, and persists nothing.

**Cost of the first paid smoke test:** this report asserts **no prices**. Any estimate must be computed from per-million prices that the operator supplies (and verifies against the official OpenAI pricing page) via `OPENAI_PRICE_INPUT_PER_M` / `OPENAI_PRICE_OUTPUT_PER_M`; the smoke script prints "not configured" when they are absent and never fabricates a number. Token bounds are configurable (`OPENAI_MAX_OUTPUT_TOKENS`, default 2500) and the smoke test makes exactly one request.

**To authorise (user action, not chat):** add `OPENAI_API_KEY` + `OPENAI_MODEL` to the local server environment (never paste keys in chat), then approve running:

```powershell
$env:CONFIRM_LIVE_SPEND="1"; $env:OPENAI_API_KEY="<local key>"; $env:OPENAI_MODEL="<model>"; node scripts/ai/live_lesson_context_smoke.cjs
```

Optional: `OPENAI_PRICE_INPUT_PER_M`, `OPENAI_PRICE_OUTPUT_PER_M` (**operator-supplied and verified; no prices are asserted by this report**). This single request makes no DB writes.

---

## 7. Test results — exact evidence

### 7.1 Implemented (code + build)

| Check | Result |
|---|---|
| `npx tsc --noEmit` | **exit 0** |
| `npx eslint` (AI lib, action, teacher page, panel, new scripts) | **exit 0** |
| `npm run build` | **PASS** (`Compiled successfully`) |
| `npm run check:ai` | **PASS**, 7 suites incl. **111 lesson-context checks** |
| `npm run check:world` | **PASS** |
| `scripts/ai-learning/verify_019.sql` (local, ROLLBACK) | **68/68 PASS**, 0 SQL errors |
| Migrations 001–019 modified | **none**; ledger still **19** |
| Client bundle secret scan (`.next/static/**`) | **0** hits for `OPENAI_API_KEY` / `OPENAI_BASE_URL` / key patterns |
| Hardcoded key-like strings in `src/`+`scripts/` | **0** |

### 7.2 Tested with Mock (offline)

- Two identical Mock runs deep-equal; Mock makes **0 fetch** calls.
- Resolver: `AI_PROVIDER=mock` → Mock even with OpenAI env present; unset/unknown → clear error; `openai` missing key/model → clear error (all offline).
- Existing mock regression suite + Phase-1 SQL harness still pass.

### 7.3 Tested with local fake OpenAI endpoint (real HTTP, no spend)

A temporary local HTTP server implemented the Responses API shape (`text.format` json_schema, `store:false`, `max_output_tokens:2500`, Bearer auth, usage). The app ran with `AI_PROVIDER=openai`, a fake key, fake model and `OPENAI_BASE_URL` pointing at it:

| Test | Result |
|---|---|
| Generate newer version (OpenAI path) | **PASS** — page notice `context-generated`, badge **OpenAI**, live-unverified warning shown |
| Persistence | **PASS** — v5 `provider=openai`, `model=gpt-test-local`, `prompt_version=lesson-context.openai.v1`; linked `agent_run_id` |
| Approve the live-provenance version | **PASS** — v5 approved, previous v4 auto-superseded with audit preserved |
| Fake endpoint request inspection | `POST /v1/responses`, Bearer present, `store:false`, `max:2500`, `format:json_schema`, `strict:true` |
| Upstream **500** failure | **PASS (safe)** — UI error notice, **no** context row, failed `agent_runs` (`provider=openai`, `model=gpt-test-local`, prompt `lesson-context.openai.v1`, error "OpenAI is temporarily unavailable. Try again shortly.") |
| `AI_PROVIDER=openai` with **no key** (`:3002`) | **PASS (fail closed)** — UI error "OPENAI_API_KEY is not set…", no new version, failed audit row, no key in page |
| OpenAI failure → Mock fallback? | **none** (failure stayed failure) |
| Key visible in page/HTML/screenshot | **no** |
| Screenshots | `phase1upgrade-openai-fake-generated-1440.png`, `phase1upgrade-openai-fake-approved-1440.png`, `phase1upgrade-openai-failure-1440.png`, `phase1upgrade-config-error-1440.png`, `phase1upgrade-mock-generated-1440.png` |

### 7.4 Mock mode re-tested in the same build

`AI_PROVIDER=mock` → generate produced v6 mock draft, badge **Mock**, no OpenAI involvement.

### 7.5 NOT YET TESTED — real OpenAI

**No real OpenAI request was made** (no `OPENAI_API_KEY` configured locally). Therefore the following are **unverified**: real API authentication, real model availability/quality, real structured-output adherence and repair frequency, real refusal behaviour, real latency/rate limits, real token/cost figures, and live-source-grounded content quality. The bounded smoke script is ready and requires explicit user approval (see §6).

### 7.6 Failure tests (offline mocked fetch, 111-check harness)

400/401/403/404 → single attempt, safe error, key never echoed; 429→success with 2 attempts; 5xx twice → bounded failure; timeout/AbortError → bounded failure; `status:incomplete` (max tokens/content filter) → safe error; refusal → safe error; malformed twice → error after exactly 2 attempts, no context; malformed→valid → success with exactly one repair; usage absent → no fabricated tokens/cost; pricing unset → tokens only.

### 7.7 Security tests

- Student SELECT on `lesson_contexts` = **0**; other teacher = **0**; anon = permission denied; students/other teachers cannot trigger generation.
- Session identity + lesson ownership enforced in the action; form fields only `lessonId`/`contextId`/`returnTo`.
- Client cannot set `approved_by`/`approved_at`/`superseded_at` (guard); approval remains atomic; history immutable; DELETE denied.
- Prompt privacy: no student data/answer keys/correct indices; source schema strips unknown keys (live adapter now parses it).
- Failed generation writes an audit row but **no** `lesson_contexts` row; DB confirms 7 contexts vs 9 runs (2 failed runs unmatched).

### 7.8 Regression

Phase-1 teacher workflow (generate → review → approve → newer version → auto-supersede) re-verified on the upgraded build with Mock and with the fake OpenAI endpoint; Phase-1 SQL harness 68/68; `check:ai` (all suites) and `check:world` pass; competition/XP/student code untouched.

---

## 8. Known limitations / residual risks

1. **Real OpenAI not exercised** — no key in the local environment; the bounded smoke test waits for explicit approval. No cost figure is asserted: provide verified operator prices to get an estimate.
2. **No persistent usage/cost ledger** — log-only because a migration was out of scope; no per-teacher quotas, budget alarms or spend caps beyond per-request bounds.
3. **Provenance fields remain writable by the owning teacher via direct PostgREST insert** (pre-existing table grants; ownership RLS only). **Hardening proposal (approval required):** see [`PHASE_1_FINAL_HARDENING_REPORT.md`](./PHASE_1_FINAL_HARDENING_REPORT.md) §5 for the migration-020 + trusted-writer proposal.
4. **`OPENAI_BASE_URL` permits plain http/arbitrary hosts** — **fixed in the final hardening pass**: base URL is now HTTPS-only, host-restricted to `api.openai.com`, with credentials/query/hash/odd ports rejected and a test-only factory override.
5. **Response body size is unbounded** — **fixed in the final hardening pass**: bounded streaming reader with `Content-Length` precheck and hard byte cap.
6. **Panel badge shows the stored provider of the latest generated version**, which can differ from the currently active env provider after switching; a "configured provider" hint is shown only when no version exists.
7. **Uncertainty quality depends on the model**; live prompt-injection hardening (delimiters/spotlighting) was not added in this upgrade (teacher-authored lesson text is the only untrusted-ish input; student data is absent by construction).
8. **Legacy AI resolvers still fall back to mock** when unset, while lesson-context now fails closed — intentional per this task, but inconsistent operator UX.

---

## 9. Git / environment status

- Branch `ui/brainly-v2`, **HEAD `a75ada0`**, **0 staged, 0 commits, no push, no deployment**.
- Working tree: 88 entries (prior 83 + upgrade files) — new: `lesson-context-openai.ts`, `check_lesson_context.cjs`, `live_lesson_context_smoke.cjs`, upgrade screenshots, this report; modified: `lesson-context-live.ts`, `lesson-context.ts`, `index.ts`, action, panel, `teacher/page.tsx`, `package.json` (only `check:ai` line added by Lead; the remaining diff is the pre-existing user change), `.env.example`, `docs/DEPLOYMENT.md`, Phase-1 report.
- Migrations: **19** total (001–019); **no 020**; no schema change.
- DB: 7 context versions (v1/v2/v3 mock history, v4 superseded mock, **v5 approved openai-fake**, v6/v7 mock drafts), 9 `lesson_context_generation` runs (6 mock succeeded, 1 openai-fake succeeded, 2 openai failed). Competition/XP/student data untouched.
- Mock mode remains fully supported; the local server was left running in a labelled mode; no remote database was contacted.
- **No paid API calls, no secrets printed/stored**, `.env.local` was not modified by this work (only `.env.example` documentation).

---

## 10. Verified vs not verified (summary)

| Status | Items |
|---|---|
| **Implemented** | explicit provider config; OpenAI Responses adapter; strict schema; repair retry; refusal/incomplete/error handling; bounded timeout/tokens/retries; usage log; provider-aware audit rows; teacher badge/warning; fail-closed config; no-migration compatibility |
| **Tested with Mock** | determinism, resolver modes, privacy allow-list, approval/versioning flow, Phase-1 harness |
| **Tested with local fake OpenAI endpoint** | full generate→persist→review→approve→supersede chain over real HTTP; request shape (store:false, strict json_schema, max tokens, Bearer); 500 failure; missing-key fail-closed; no fallback |
| **Tested offline with mocked fetch** | 400/401/403/404, 429 retry, 5xx, timeout, refusal, incomplete, malformed/repair, usage/cost honesty, secret hygiene (111 checks) |
| **Not yet tested (real OpenAI)** | real auth/model/quality/refusal/latency/tokens/cost — awaiting user's local key + approval for the single bounded smoke request |
| **Known limitations** | log-only usage/cost; no quotas; teacher-writable provenance; base-URL trust; unbounded response body; badge reflects stored provider; legacy resolver inconsistency |
