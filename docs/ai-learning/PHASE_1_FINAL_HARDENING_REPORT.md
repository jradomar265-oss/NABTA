# Phase 1 — Final Security & Reliability Hardening Report

**Date:** 2026-11-17 · **Branch:** `ui/brainly-v2` · **HEAD:** `a75ada0` (unchanged; nothing committed)
**Scope:** harden the existing Phase 1 OpenAI lesson-context integration only. No Phase 2, no new migration, no dependency changes, no real OpenAI requests, no spending.
**Environment:** local Supabase stack only; no remote/production access; no commit/push/deploy.

Status legend: **IMPLEMENTED + LOCALLY VERIFIED** · **IMPLEMENTED, NOT VERIFIED AGAINST REAL OPENAI** · **PROPOSED — NEEDS APPROVAL** · **KNOWN LIMITATION**.

---

## 1. Initial Git state

- Branch `ui/brainly-v2`, **HEAD `a75ada0`**, 0 staged, **0 commits ahead of `a75ada0`**.
- 88 working-tree entries (Phase 1 + OpenAI upgrade work uncommitted); migrations ledger **19**; no 020.
- Relevant pre-existing local user changes preserved: `package.json` (Next 16.4.6 + check scripts), `src/app/teacher/page.tsx`, `.env.example`, `docs/DEPLOYMENT.md`, untracked Phase 1 files.
- Local environment had **no `OPENAI_API_KEY` in the shell**; the local server had previously run in Mock mode (`.env.local` is user-managed and was not modified).

---

## 2. Issues found

| # | Issue | Evidence / severity |
|---|---|---|
| A | **Unverified model IDs and pricing** in documentation (not in code): the integration report contained a pricing table naming four unverified model IDs and per-million dollar figures; `docs/DEPLOYMENT.md` used two model IDs as examples. No code hardcoded a model ID or price. | 9 grep hits across docs; **documentation correctness issue** |
| B | **Custom/unsafe API base URL:** the adapter accepted any `http(s)` `OPENAI_BASE_URL` host, including plain HTTP, localhost/private hosts and arbitrary domains. The bearer API key would be sent there. | adapter `normalizeBaseUrl` accepted `http:`/any host; **secret-exfiltration risk** |
| C | **Unbounded HTTP response body:** `await response.text()` read the whole body with no size limit; `max_output_tokens` bounds the model output, not a malicious/misconfigured endpoint's HTTP body. | adapter body read; **memory/DoS + malformed-JSON hardening gap** |
| D | **Provenance forgery by a teacher** (independent security review): an owning teacher can insert a fake `agent_runs` row and a `lesson_contexts` row through PostgREST with forged `provider`/`model`/`prompt_version`/`schema_version`/`source_hash`/`context`, and can even approve it (atomically superseding the genuine version). | **PROVEN** in a rolled-back transaction: forged run + v8 context inserted and approved; DB grants `lesson_contexts INSERT/SELECT/UPDATE` and `agent_runs INSERT/SELECT/DELETE` to `authenticated`; insert guard checks ownership/version but **not** provenance. **Requires a migration → stopped, proposal below.** |
| D2 | `agent_runs` DELETE is granted to teachers and RLS permits deleting own audit rows (post-hoc UPDATE is already denied — no UPDATE policy). | Part of the same grant-integrity gap. |
| E | Documentation/contract drift: `OPENAI_BASE_URL` documented as "operator-trusted only" (not strict), response body not bounded, `.env.example` missing `OPENAI_MAX_RESPONSE_BYTES` and containing a duplicated `OPENAI_MODEL` in the legacy block. | docs/env files. |

---

## 3. Fixes implemented

### A. Model IDs and pricing — **fixed**
- **No model ID or price is asserted anywhere in `docs/`, `src/`, `scripts/` or `.env.example`** (grep for model-ID and per-million price patterns over those paths = **0 hits**).
- `OPENAI_MODEL` remains required and operator-supplied; there is still **no default/hardcoded model**. Documentation now says: choose the model from current official OpenAI docs for the account and verify it supports Responses API structured outputs; no model is endorsed as valid by this repository.
- Pricing is no longer stated anywhere: cost estimation requires operator-supplied `OPENAI_PRICE_INPUT_PER_M` / `OPENAI_PRICE_OUTPUT_PER_M`; the smoke script prints "not configured" if absent and never fabricates numbers.
- No API “list models” request was made (zero OpenAI API calls of any kind).

### B. Secure API base URL — **fixed**
- Canonical variable: **`OPENAI_BASE_URL`**, optional, default `https://api.openai.com/v1`.
- Runtime validator (`normalizeBaseUrl`) now enforces:
  - **HTTPS only** (plain `http` rejected; `ftp` rejected),
  - hostname **exactly `api.openai.com`** (case-insensitive; `localhost`, `127.0.0.1`, private `10.x`, look-alike `api.openai.com.evil.test`, arbitrary `evil.test` all rejected),
  - no credentials/userinfo, no query string, no fragment,
  - only default HTTPS port (`:443` normalises away; `:8443` rejected),
  - path normalised to `/v1` (accepts `/v1`, `/v1/`, bare host).
  - Errors (`openai:invalid-base-url` / `openai:insecure-base-url` / `openai:unsupported-base-url`) are actionable and **never echo credentials or the raw URL value**.
- **No runtime custom endpoint capability:** `resolveOpenAIConfig(env)` and the index resolver always validate with `allowTestEndpoint=false`, and the flag is never set from env or actions. Only `createOpenAILessonContextGenerator({ baseUrl, allowTestEndpoint: true })` — a programmatic, TEST-ONLY factory path used by offline/HTTP test harnesses — may target a local fake endpoint. The server action cannot reach it.
- The key is still sent only in the `Authorization: Bearer` request header; never logged, stored, redirected or returned.

### C. Bounded HTTP response body — **fixed**
- New option `maxResponseBytes` and env **`OPENAI_MAX_RESPONSE_BYTES`**: default **524288 bytes (512 KiB)**, clamped **16384–4194304**; exposed in resolved config.
- New `readBoundedBody(response, maxBytes, controller)`:
  - **`Content-Length` precheck:** if declared length exceeds the limit, cancel the body, abort the request and throw a **non-retryable** safe error (`openai:response-too-large`) without parsing;
  - **streaming hard cap:** reads `response.body.getReader()` with a `TextDecoder`, counting bytes; crossing the cap cancels the reader, aborts via the same `AbortController` and throws `openai:response-too-large` — **never returns partial text**;
  - **missing body:** bounded fallback read with byte-length check;
  - **interrupted stream:** safe error (`openai:response-interrupted`) under the existing bounded retry policy;
  - **timeout/cancellation preserved:** AbortError is rethrown so the existing timeout mapping still applies; timer cleared in `finally`; no unhandled rejections;
  - only a complete, under-limit string reaches JSON parsing/schema validation and the existing one-repair flow.
- Oversized/interrupted/malformed responses can never produce a context (the adapter throws; the server action never inserts).

### D. Provenance integrity — **not implemented; migration required → STOPPED, proposal below**
- No migration was created or applied; no database object was changed. This portion is **blocked pending explicit approval**.
- Existing protections were verified and must be preserved: approval metadata rejection, immutability of payload/version/provenance fields, atomic one-approved supersede, and student/anon/other-teacher isolation.

### E. Documentation and config consistency — **fixed**
- `docs/DEPLOYMENT.md`: canonical env table updated (strict `OPENAI_BASE_URL`, `OPENAI_MAX_RESPONSE_BYTES`, no model/pricing assertions, legacy `AI_*` behaviour documented accurately: older AI resolvers still fall back to mock; lesson-context fails closed).
- `.env.example`: removed duplicate `OPENAI_MODEL`; added `OPENAI_MAX_RESPONSE_BYTES`; comments state no model/price is asserted, strict base URL, and test-only override.
- `docs/ai-learning/PHASE_1_OPENAI_INTEGRATION_REPORT.md`: added a hardening note; removed pricing tables/model claims; base-URL/body-bound limitations marked fixed; points here for authoritative behaviour.

---

## 4. Files changed and why

| File | Change |
|---|---|
| `src/lib/ai/lesson-context-openai.ts` | Strict base-URL validator; `allowTestEndpoint` test-only gate; `maxResponseBytes`/`OPENAI_MAX_RESPONSE_BYTES`; bounded streaming body reader with Content-Length precheck, mid-stream abort, interrupted fallback, timeout preservation |
| `scripts/ai/check_lesson_context.cjs` | Extended offline harness 111 → **155 checks** (base URL matrix, factory gating, bounded bodies, timeout distinctness, mock zero-network, prior matrix retained) |
| `scripts/ai/check_lesson_context_http.cjs` | **New** real-HTTP harness (35 checks) against an ephemeral local fake endpoint: success shape, oversized with Content-Length, chunked oversized, interrupted socket, timeout, no-context-on-failure, secret hygiene |
| `docs/ai-learning/PHASE_1_OPENAI_INTEGRATION_REPORT.md` | Hardening note; removed unverified model/pricing claims; base-URL/body limitations updated to fixed |
| `docs/DEPLOYMENT.md` | Canonical env behaviour, strict base URL, response-size cap, no asserted model/pricing |
| `.env.example` | Corrected/expanded `OPENAI_*` documentation, removed duplicate var, added response-size cap |
| `docs/ai-learning/PHASE_1_FINAL_HARDENING_REPORT.md` | This report |

**Not changed:** migrations 001–019, database schema/policies/triggers, server actions, teacher UI, `lesson-context-live.ts`, `package.json` (the pre-existing user modification is preserved; the offline harness was already wired into `check:ai` in the previous phase), `.env.local`, dependencies.

---

## 5. Security decisions and limitations

1. **Base URL policy:** runtime is restricted to the official OpenAI endpoint; there is deliberately **no environment-level custom endpoint** to avoid sending the bearer key to untrusted hosts. Test-only programmatic override (`allowTestEndpoint`) is documented and unreachable from env/actions. *Trade-off:* staging/proxy deployments using an OpenAI-compatible gateway are not supported by this path without a code change and security review.
2. **Response-size policy:** fail-closed; oversized bodies are non-retryable; interrupted streams use the existing bounded retry. Default 512 KiB is far above a valid context response (single-digit KiB) while bounding memory.
3. **Model/pricing honesty:** no model ID or price is verified/asserted; the operator must verify both before enabling live mode. This avoids inventing model IDs or prices while keeping `OPENAI_MODEL` configurable.
4. **Provenance (D) residual risk — NEEDS APPROVAL:** teachers can still forge provider/model/prompt/schema/context provenance (and delete their own `agent_runs`) through direct PostgREST, because `authenticated` holds those grants. App code cannot fix this; a **grant-only migration plus a server-only trusted writer (or an HMAC scheme) is required**.

### Proposed migration 020 — **NOT APPLIED, awaiting approval**

**Is a migration genuinely required? Yes.** Minimal scope is grants only (no schema/policy/trigger changes needed for the grant portion).

```sql
-- PROPOSED, NOT APPLIED. Requires user approval before creation/applying.
revoke insert, update, delete on table public.agent_runs      from authenticated;
grant  select               on table public.agent_runs       to authenticated;   -- audit reads unchanged
revoke insert               on table public.lesson_contexts  from authenticated;
grant  select, update       on table public.lesson_contexts  to authenticated;   -- one-statement approval stays
-- anon/public already have no grants on either table
```

**Required companion architecture (separate approval):** generation/audit writes move to a **server-only trusted writer** (narrow helper module using a server-side `SUPABASE_SERVICE_ROLE_KEY`; never client/bundle) that:
- runs only after `requireActionRole("teacher")` + explicit lesson ownership checks;
- exposes only `recordAgentRun(...)` and `insertLessonContextDraft(...)` with server-derived provider/model/prompt/schema/version/previous-id/source-hash — no generic table passthrough;
- fails closed **before any paid provider call** if not configured;
- triggers still enforce ownership/version/draft/agent_run consistency; approval remains on the user client so `approved_by=auth.uid()`/auto-supersede/immutability guards still apply.

Code impact if approved: `src/app/actions/lesson-context.ts` (audit + context insert) and the other existing `agent_runs` writers (`lesson-objectives.ts`, `assessments.ts`, `interventions.ts`, `analysis.ts`). Env/deployment: new server-only service-role secret, bundle scan, rotation. Rollback restores the forgery (treat as security regression). Residual risk: service-role key is a full RLS bypass (mitigate: narrow helper, server-only import guard, no logging, bundle scan, rotation).

**Alternative (Option B):** SECURITY DEFINER RPC + HMAC-signed provenance with a secret in Vault; avoids a service key but adds DB-side secret storage, canonicalisation/replay handling and still requires a migration. **A plain SECURITY DEFINER RPC without a signature/trusted writer does NOT fix this** — the caller still supplies the forged provenance parameters.

No migration has been created, applied or edited.

---

## 6. Exact test commands and results (all executed)

| Command | Result |
|---|---|
| `npx tsc --noEmit` | **exit 0** |
| `npx eslint` (AI lib, action, teacher page, panel, both harnesses) | **exit 0** |
| `tsc -p scripts/ai/tsconfig.check.json` | **exit 0** |
| `node scripts/ai/check_lesson_context.cjs` | **PASSED: 155 checks**, exit 0 (deterministic, run twice) |
| `node scripts/ai/check_lesson_context_http.cjs` | **PASSED: 35 HTTP checks**, exit 0 (run twice) |
| `npm run check:ai` | **exit 0** — 7 suites, incl. the 155-check lesson-context harness |
| `npm run check:world` | **PASS** |
| `scripts/ai-learning/verify_019.sql` (local, ROLLBACK) | **68/68 PASS**, 0 SQL errors |
| `npm run build` | **PASS** (`Compiled successfully`) |
| `.next/static/**` secret scan | **0** hits for `OPENAI_API_KEY` / `SUPABASE_SERVICE_ROLE_KEY` / key patterns |
| Hardcoded key/model scan (`src/`+`scripts/`) | **0** |
| `node scripts/ai/live_lesson_context_smoke.cjs` (no confirmation) | **REFUSED** (non-zero, "live API spend is not confirmed") — no request made |
| DB integrity | 7 context versions, 1 approved, 9 lesson-context runs (2 failed, 0 context rows linked to failed runs), migrations **19**, 3 lessons / 1 competition / 1 XP row intact |

**Hardening-specific coverage (offline 155-check harness):** base URL matrix (http, localhost, loopback, private, look-alike/evil host, credentials, query, hash, non-default port → rejected; official + trailing slash accepted; no credential echo); factory local endpoint only with `allowTestEndpoint: true`; oversized `Content-Length` rejected pre-read; chunked oversized aborted mid-stream; body exactly at limit accepted; interrupted stream safe; malformed JSON repaired once then fails; timeout distinct from size error; `OPENAI_MAX_RESPONSE_BYTES` default/clamps; Mock zero-network with full OpenAI env present.

**Hardening-specific coverage (HTTP harness 35 checks, local fake endpoint only):** success request shape (`POST /v1/responses`, Bearer, `store:false`, strict `json_schema`, bounded tokens, no PII/answer-key fields, key absent from body); oversized with Content-Length; chunked oversized; interrupted socket; timeout; no context from failures; no key in output; server closed cleanly.

---

## 7. Database and RLS verification evidence

- **Forgery proof (independent security review, rolled back):** as the owning teacher, a forged `agent_runs` row (`provider='openai'`, `model='forged-model'`) and a v8 `lesson_contexts` row with forged `prompt_version`/`schema_version`/`source_hash`/`context` were inserted successfully and **approved** (superseding genuine v5 with its audit preserved). `ROLLBACK` restored exactly 7 contexts / 9 runs / 1 approved — **no residue**.
- **Post-hoc audit tamper:** `UPDATE agent_runs SET provider=…` → **0 rows** (no UPDATE policy; values unchanged). DELETE remains possible under RLS — part of D.
- **Existing protections (PASS):** client-set `approved_by`/`approved_at` rejected (system-managed); `context`/`version`/`teacher_id`/`lesson_id` immutable; one-approved + atomic auto-supersede (verified live in the rolled-back probe); student `SELECT` = 0 and INSERT/UPDATE rejected; anon permission denied; other teacher 0 rows / insert rejected.
- **Grants today:** `agent_runs` SELECT/INSERT/DELETE to `authenticated`; `lesson_contexts` SELECT/INSERT/UPDATE (no DELETE); RLS policies teacher-own only. This is exactly what the proposed migration 020 would narrow.
- **No database change was made by this hardening work:** ledger remains **19**, latest `202611010019`; migrations 001–019 untouched; no migration 020 file exists.

---

## 8. No real OpenAI requests / no paid calls

- **Zero real OpenAI requests were made.** No `OPENAI_API_KEY` was present in the shell or local server environment for lesson-context live mode; the smoke test refused to run without `CONFIRM_LIVE_SPEND=1` (verified: non-zero exit, no request).
- All HTTP integration tests used an **ephemeral local fake endpoint** bound to `127.0.0.1` only; offline tests used a patched `globalThis.fetch`.
- No API-listing requests were made; no paid service was contacted.

---

## 9. Unresolved issues / known limitations

1. **D — provenance forgery + audit deletion:** requires user approval of migration 020 + trusted-writer (or HMAC) architecture. This hardening work deliberately did not touch the database.
2. **Live OpenAI not verified:** no real request was made; real auth, model availability/quality, structured-output adherence, refusal behaviour, latency/tokens and real costs remain unverified. Model IDs and prices are intentionally not asserted.
3. **Usage/cost is log-only:** `agent_runs` has no token/cost columns; no quotas, budget alarms or per-teacher spend caps beyond per-request bounds (would need a migration; out of scope).
4. **No runtime custom endpoint:** intended security decision; OpenAI-compatible gateways/proxies need a future reviewed code path (test-only override exists for tests).
5. **Legacy AI resolvers still implicitly fall back to mock** when unset, while lesson-context fails closed — intentional per prior task; documented in `DEPLOYMENT.md`.
6. **Provider badge** reflects the stored provider of the latest generated version; when switching `AI_PROVIDER`, a newly generated version shows the new provider but older rows remain historical.
7. **Response body bound is per-attempt:** a bounded retry can perform up to `OPENAI_MAX_ATTEMPTS` requests (bounded, 1–5); for oversized bodies the error is non-retryable.
8. **No verified model/pricing:** operator must verify both against official documentation before any live spend.

---

## 10. Phase 1 readiness for a separately approved live smoke test

**Security/behaviour readiness for the OpenAI path: YES, with caveats.**

- The runtime can only call the official `https://api.openai.com/v1` endpoint over HTTPS with the key in the header; custom endpoint redirection from env/action is impossible.
- Requests are bounded (output tokens, timeout, attempts, response bytes); oversized/interrupted/malformed responses cannot produce or persist a context; configuration fails closed; Mock performs zero network requests.
- No student data, submissions, answer keys or correct-option indices are sent; approval/history/supersede semantics remain intact.
- **Caveat 1 (blocking for production, not for a smoke test):** provenance forgery (D) remains until migration 020 + trusted writer/HMAC is approved. A single smoke request itself does not persist to the database, so it can be evaluated independently — but do not present generated provenance as tamper-proof to operators until D is fixed.
- **Caveat 2:** the operator must add `OPENAI_API_KEY` + a **verified** `OPENAI_MODEL` locally (never in chat), decide whether to set operator-verified prices (otherwise no cost estimate is shown), and explicitly approve a single bounded request via `CONFIRM_LIVE_SPEND=1 node scripts/ai/live_lesson_context_smoke.cjs`. No cost figure can be legitimately stated without operator-verified pricing.

**Recommendation:** approve/deny D first; if a live smoke test is approved independently, it is safe from a network/size/secret perspective and makes zero DB writes.

---

## 11. Final Git state

- Branch `ui/brainly-v2`, **HEAD `a75ada0`**, **0 staged, 0 commits ahead, no push, no deployment**.
- Working tree: 89 entries (was 88; added this report + `check_lesson_context_http.cjs`, docs/env edits) — all Phase 1/hardening files uncommitted; unrelated user work preserved.
- Migrations: **19** on disk and applied; no 020; 001–019 untouched.
- DB: 7 contexts (1 approved), 9 lesson-context runs (2 failed, no linked contexts), 3 lessons, 1 competition, 1 XP row — unchanged by hardening probes (all rolled back).
- **No paid API calls, no secrets printed/stored, no `.env.local` modification.**
