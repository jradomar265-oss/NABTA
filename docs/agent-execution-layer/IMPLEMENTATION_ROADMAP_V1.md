# NABTA — Agent Execution Layer — Implementation Roadmap V1.0

Status: **Proposed, awaiting approval. No implementation started.**

## 1. Current architecture findings — verified

- Phase 5 is complete and frozen.
- Phase 6 is closed.
- Phase 7 remains frozen.
- The existing AI capability layer includes lesson context, challenge generation, learning analysis, companion support, and intervention planning.
- `src/lib/ai/orchestrator.ts` defines an allow-listed, dependency-aware plan contract with approval kinds.
- `src/lib/ai/orchestrator-mock.ts` is a deterministic fixed planner. It makes no provider calls.
- `src/lib/server/orchestration/execute.ts` is a real server-only executor. It authenticates the teacher, verifies ownership, recomputes the fixed plan, executes exactly one existing capability, and verifies the artifact.
- `src/lib/server/orchestration/executor-core.ts` holds pure readiness/approval decisions.
- `src/app/actions/orchestration.ts` is the teacher action for one step.
- `src/features/teacher-studio/components/OrchestrationPanel.tsx` is a one-step-at-a-time UI.
- Existing capabilities already enforce RLS, teacher ownership and approval flows.
- `agent_runs` stores metadata only: provider/model/status/duration/input chars/objective count/repaired/error.

**Not present:** model-chosen tools, observation loop, run-level planning, agent trace, budget enforcement, or a live model-driven plan.

## 2. Current capabilities and missing capabilities

### Present

- Structured outputs and schema validation.
- Repair retry.
- Provider abstraction for Gemini and OpenAI-compatible endpoints.
- Capability execution with persisted artifact verification.
- Teacher approval checkpoints.
- RLS/ownership protections.
- B1 provenance for lesson context.
- Deterministic Mock mode and tests.

### Missing

- Live model plan/next-tool selection.
- Tool result feedback into the model.
- Run-level state machine.
- Persisted ordered trace.
- Dynamic adaptation after failures.
- Turn/token/cost/time budget enforcement.
- Teacher-visible agent timeline.
- Evaluation of live agent behavior.

## 3. Proposed architecture

One supervisor agent with allow-listed tools.

```text
Teacher goal
  → supervisor model
  → choose permitted tool
  → server validates identity, ownership, args
  → existing capability adapter executes
  → real result returned to model
  → model chooses next action
  → stop for approval / completion / failure
  → persisted trace
```

The model never receives a Supabase client, SQL, answer keys, secrets or arbitrary tool access.

## 4. Runtime choice

**Recommended MVP:** custom bounded loop over the existing provider abstraction.

Why:
- Existing provider abstraction already supports multiple providers.
- Existing capability functions and ownership checks can be adapted without rewriting.
- Existing approval and RLS model remains authoritative.
- Avoids new dependency and SDK session/authority conflicts.
- Smaller security surface.

**OpenAI Agents SDK:** evaluate in an isolated spike only. It offers typed tools, loop runner, tracing, sessions, guardrails and human-in-the-loop primitives. It is not automatically an agent architecture and must not become the authority for NABTA approvals, RLS or persistence.

Decision gate:
- SDK only if it cleanly supports a custom model/provider, NABTA tool adapters, and persisted traces outside SDK sessions.
- No SDK dependency added without approval.

## 5. OpenAI integration strategy

- Keep existing Gemini/OpenAI-compatible provider flexibility.
- Do not replace the provider abstraction.
- Use live AI only for teacher-supervised runs.
- Keep deterministic Mock mode for tests.
- Record provider, model, prompt version and usage.
- Enforce server-side token/cost caps.
- No client-side keys.
- No unrestricted endpoint calls.

## 6. Tool contracts and security boundaries

Read-only:
- `read_lesson_state`
- `read_classroom_evidence`
- `read_phase5_outcome` (safe projection)

Artifact:
- `generate_lesson_context`
- `generate_assessment`
- `run_learning_analysis`
- `propose_intervention`
- `request_teacher_review`

Forbidden:
- approve, publish, assign, grade, change XP, read answer keys, arbitrary SQL, cross-class access.

Every result is a discriminated JSON object with stable failure codes and no raw SQL/secret data.

## 7. Execution lifecycle and state machine

```text
queued → running → waiting_for_approval → running → completed
                    ↘ failed / stopped / cancelled
```

Limits:
- max turns
- max tool calls
- max retries per tool
- wall-clock timeout
- token budget
- cost budget
- duplicate tool-call guard
- no self-approval

## 8. Persistent state and database proposal

Proposed new additive tables:

### `agent_runs_v2`
Goal, teacher, lesson/classroom, status, provider/model, prompt version, turn/tool counts, token/cost usage, timestamps, failure code, idempotency key.

### `agent_run_steps`
Run id, sequence, kind (`plan`, `tool_call`, `tool_result`, `approval`, `final`), tool name, redacted input/output, status, artifact id, approval kind, latency, error code.

Do not duplicate artifact approvals. Existing artifact records remain authoritative.

RLS: teacher-only; server-only writes; no student access; trace redaction and retention policy.

## 9. Approval workflow

- Agent may create drafts only.
- Existing teacher approval actions remain authoritative.
- Agent stops at approval.
- Agent cannot approve, publish, assign or grade.
- Teacher can cancel or resume.
- Approval state is re-read from the database before every consequential tool.

## 10. Trace and observability

Teacher timeline:
goal → plan → tool → result → artifact → approval → decision → next action → completion/failure.

Show:
- tool sequence
- high-level rationale summary
- redacted inputs/results
- retries/errors
- budgets used
- artifact links
- approval state

Never expose hidden chain-of-thought, answer keys, raw student answers, secrets or cross-class data.

## 11. Error handling and reliability

- Invalid model output: repair once, then fail closed.
- Tool validation/authorization failure: terminal.
- Approval required: pause, no write.
- Provider timeout/outage: stop or explicit safe fallback.
- Duplicate artifacts: reuse/verify, do not duplicate.
- Run failure: no partial publish.
- All errors map to safe teacher-facing messages.

## 12. Cost and token controls

- Per-run max turns/tool calls.
- Per-run token/cost budget.
- Per-call timeout.
- No automatic retry beyond cap.
- Telemetry persisted.
- Live mode opt-in.
- Stop before exceeding approved budget.

## 13. Testing and evaluation strategy

Deterministic:
- tool contract tests
- authorization tests
- approval tests
- state transition tests
- duplicate/idempotency tests
- budget/timeout tests
- prompt-injection tests
- no answer-key leakage

Live:
- fixed synthetic lesson/classroom fixture
- tool-choice validity
- adaptive path after tool result
- failure adaptation
- human rubric
- token/cost reporting
- no production student data

## 14. Implementation stages

### 14.1 Contracts and tool adapters
- Add typed tool interfaces and adapters around existing core functions.
- Capture core redirect signals and verify artifacts.
- No DB/UI change.
- Tests: validation/authorization/artifact verification.

### 14.2 Run persistence
- Add run/step tables and RLS.
- Idempotency, budgets, cleanup.
- Tests: state transitions, ownership, cross-teacher denial.

### 14.3 Model-driven loop
- Supervisor prompt, tool schemas, observe/act loop.
- Max turns/retries/timeouts.
- Tests: dynamic tool choice, adaptation, failure stop.

### 14.4 Approval integration and trace UI
- Start/cancel/resume controls.
- Timeline and artifact links.
- Existing teacher actions remain approval source.
- Tests: cannot self-approve/publish; trace redaction.

### 14.5 Live evaluation and browser acceptance
- Synthetic fixture.
- Live provider run.
- Cost cap.
- Browser trace/approval flow.
- Regression all phases.

## 15. Acceptance criteria

- Live model chooses tools dynamically.
- Tool results change next action.
- Agent cannot approve/publish/assign/grade.
- Cross-class and answer-key access denied.
- Budget/timeout/retry stops enforced.
- Trace persisted and safe.
- Existing Phase 1–6 tests pass.
- One browser workflow completed.

## 16. Risks and mitigations

- SDK lock-in → custom-first, SDK spike only.
- Prompt injection → evidence/data separation, schema validation.
- Cost runaway → hard budgets.
- Duplicate artifacts → idempotency and existing constraints.
- Approval bypass → DB state authoritative.
- Trace leakage → redaction, RLS.
- Phase 5/6 regression → no contract edits; regression suite.
- Latency/demo failure → bounded runs, cached fixture, Mock fallback only for tests.

## 17. Dependencies on existing phases

- Phase 1 provider/provenance foundations.
- Phase 2/3 capabilities and orchestration contract.
- Phase 4 teacher studio.
- Phase 5 interventions frozen.
- Phase 6 recommendation/evidence closed.
- Phase 7 frozen.
- Phase 8/9 remain roadmap.

No phase is reopened by this plan.

## 18. Decisions requiring approval

1. Custom loop vs OpenAI Agents SDK.
2. Provider/model and live-test budget.
3. MVP workflow and approval granularity.
4. New run/step tables and retention.
5. Trace visibility.
6. Live evaluation data/provider policy.
7. Any SDK dependency.
8. Whether Phase 7 remains frozen during agent work.

**No implementation has begun.**
