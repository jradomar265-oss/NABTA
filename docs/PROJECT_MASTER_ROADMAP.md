# NABTA — Project Master Roadmap

**Status:** Active development management document
**Owner:** Solo founder / programme owner
**Submission deadline:** **December 15, 2026**
**Product:** AI-Powered Student-First Learning Platform
**Tagline:** Learn. Play. Grow.
**Last updated:** 2026-12-04

This is the single source of truth for NABTA's development structure, phase status,
track ownership, current work and submission readiness.

> **Canonical phase authority:** the owner replaced the earlier Phase 1–9 schedule with the
> five-phase roadmap below on 2026-11-28. Historical Phase 1–9 records remain evidence and
> are not renumbered. Historical technical documents remain linked as evidence; they are not
> authoritative for phase names or status.

---

## 1. Official five-phase roadmap (owner update 2026-11-28)

| Phase | Scope | Status |
|---|---|---|
| **8** | Economy & Shop Completion | **COMPLETE & CLOSED** — isolated migrations, populated RLS, wallet/transaction concurrency, teacher/student API flows and closure evidence complete; browser UI limitation recorded |
| **9** | Remaining Core Features | **COMPLETE & CLOSED** — private lesson materials, TXT/PDF/DOCX extraction, teacher UI and mock context handoff delivered |
| **10** | AI Capabilities | **NOT STARTED** — mock-only today; includes the unfinished AI-agent/orchestration work previously tracked as Phase 3 |
| **11** | Final Polish & UX | **NOT STARTED** — includes the remaining localization, mobile, accessibility and visual-consistency work |
| **12** | Competition Submission & Deployment Readiness | **NOT STARTED** — staging, production deployment, demo and submission package |

### Phase 8 minimum closure scope

Only these items are required to close Phase 8:

1. Resolve the disposable test stack’s `0.0.0.0` network binding.
2. Apply migrations in the isolated environment after separate Phase B approval.
3. Verify critical constraints and RLS permissions.
4. Verify essential wallet/transaction behavior, including idempotency and concurrency where relevant.
5. Verify student and teacher economy flows with authenticated sessions.
6. Fix only confirmed critical defects.
7. Produce the concise Phase 8 closure report.

### Phase boundaries

- D1–D8 remain approved; GATE-0 remains met.
- GATE-1 and GATE-2 remain unchanged.
- Phase 8 does not authorize funding, catalogue activation, production deployment or D2/D4 cutover.
- Phase 9 starts only after Phase 8 closure or explicit owner waiver.
- Phase 10 must not enable live AI or paid APIs without separate approval.
- Phase 11 preserves the existing visual identity; no unapproved redesign.
- Phase 12 is the only phase authorised to prepare production/competition deployment, subject to its own approvals.

---

## 1a. Historical Phase 1–9 record

**Status:** historical evidence. The schedule below is superseded by §1 but retained for traceability.

| Phase | Scope | Status |
|---|---|---|
| **1** | Lesson Intelligence | **COMPLETE** |
| **2** | Assessment Intelligence | **COMPLETE** |
| **3** | AI Agent Orchestration | **INCOMPLETE** — foundations exist; full agent execution remains incomplete |
| **4** | Evidence Intelligence / Difficulty Director | **COMPLETE** |
| **5** | Personalized Learning / Intervention Intelligence | **COMPLETE & FROZEN** |
| **6** | Learning Improvement Tracking | **COMPLETE & CLOSED** |
| **7** | Competitions & Leaderboards | **COMPLETE & CLOSED** — owner approved 2026-11-24 |
| **8** | XP Shop & Economy | **SUPERSEDED** — see §1; not the current schedule |
| **9** | Full Integration & QA | **SUPERSEDED** — see §1 |

### Historical phase rules (preserved for traceability)

- Phase 1, 2, 4, 5 and 6 are complete.
- Phase 5 and Phase 6 remain frozen/closed. Do not reopen without evidence of a
  genuine regression or critical security issue.
- Phase 3 is not complete. The existing orchestration contract and secured executor
  are foundations, not a demonstrated model-driven agent; this work now sits under Phase 10.
- Phase 7 is complete and closed by owner approval recorded 2026-11-24.
- The original Phase 8/9 schedule is superseded by §1.
- The current gates and restrictions in §1 remain authoritative.

---

## 2. Development tracks

### Track A — Core Development

Official Phases 8–12. Phase 8, Phase 9 and Phase 10 are complete and closed; Phase 10.5 (NABTA Axis) is implemented locally; migration 055 is not applied to the real database.

### Track B — AI Capabilities

Supporting workstreams, **not additional phases**:

- Agent Execution Layer
- Uploaded lesson-material understanding
- Study Buddy improvements
- AI provider integration and reliability
- Other AI improvements that directly strengthen NABTA

Track B work is scheduled under Phase 10.

### Track C — Product & Competition Readiness

Scheduled under Phases 11–12:

- Full UI/UX redesign
- Product integration and consistency
- End-to-end testing and security review
- Performance and reliability
- Competition prototype, demo, pitch deck and videos

Every task belongs to one track. Dependencies may cross tracks; ownership does not.

---

## 3. Master task list

This is the canonical checkbox register. Update this section as work is completed.

## Track 1 — Core Development

### Official five-phase roadmap

- [x] **Phase 8 — Economy & Shop Completion** (COMPLETE & CLOSED — 2026-11-30)
  - [x] Local economy schema/UI implementation
  - [x] Static UI checks and production build
  - [x] Isolated stack binding risk owner-accepted for disposable environment
  - [x] Apply/verify migrations in the disposable environment
  - [x] Critical constraints/RLS and wallet/transaction checks
  - [x] Authenticated student/teacher API flows
  - [x] Concise Phase 8 closure report
  - [ ] Authenticated browser UI verification — documented limitation
- [x] **Phase 9 — Remaining Core Features** (COMPLETE & CLOSED — 2026-11-30)
- [x] **Phase 10 — AI Capabilities** (COMPLETED — PASS WITH EXTERNAL BLOCKERS — 2026-12-01)
  - [x] Main Agent SDK and legacy runtime integration
  - [x] Shared reserve → dispatch → settle budget lifecycle
  - [x] Durable dispatch claims, token-bound settlement and pre-dispatch release
  - [x] Global and per-run budget accounting
  - [x] Local/Cloud environment separation
  - [x] Local Migration 043 applied and verified
  - [x] Source, runtime-contract, SDK, plan-rationale and provider-usage tests
  - [ ] DB-backed legacy runtime execution — documented external gap
  - [ ] Live OpenAI provider verification — documented external gap
  - [ ] External provider usage ingestion — documented external gap
  - [ ] Cloud deployment verification — documented external gap
  - Closure report: `docs/phase10/PHASE10_CLOSURE_REPORT.md`
- [ ] **Phase 10.5 — Commercial Foundation & NABTA Axis** (implemented and tested locally 2026-12-05; migration 055 awaits approval; see `docs/phase10/NABTA_AXIS.md`)
- [x] **Phase 11.1 — School Foundation** (COMPLETE — 2026-12-02; isolated verification)
- [x] **Phase 11.2 — Teacher & Class Operations** (implemented; see the status file)
- [ ] **Phase 11 — School Management** (implemented and tested locally 2026-12-04; migrations 044–054 await approval for the real database)
  - [x] School foundation migration authored
  - [x] Provisioning/lifecycle RPC foundation
  - [x] Teacher school page and server actions
  - [x] School teacher/class operations
  - [x] Student enrollment and academic workflow
  - [x] School analytics
  - [x] Subscriptions and entitlements
  - [x] Imports, reports, audit and notifications
  - [ ] Full Phase 11 security/integration verification (passed locally; real Supabase run pending)
  - Status: `docs/phase11/PHASE11_IMPLEMENTATION_STATUS.md`
- [ ] **Phase 12 — Competition Submission & Deployment Readiness** (NOT STARTED)

### Historical completed phases

- [x] Phase 1 — Lesson Intelligence
- [x] Phase 2 — Assessment Intelligence
- [ ] Phase 3 — AI Agent Orchestration (historical; now Phase 10)
- [x] Phase 4 — Evidence Intelligence / Difficulty Director
- [x] Phase 5 — Personalized Learning / Intervention Intelligence (COMPLETE & FROZEN)
- [x] Phase 6 — Learning Improvement Tracking (COMPLETE & CLOSED)
- [x] Phase 7 — Competitions & Leaderboards (COMPLETE & CLOSED)
- [x] Historical Phase 8/9 schedule superseded by the five-phase roadmap above

---

## Track 2 — AI Capabilities

### Lesson Materials & AI Understanding

- [ ] Review and approve the existing Lesson Materials Upload Proposal.
- [ ] Implement secure teacher-only lesson material uploads.
- [ ] Implement file validation, size limits, and safe storage.
- [ ] Implement text extraction for approved file formats.
- [ ] Build AI lesson understanding using both required lesson text and uploaded materials.
- [ ] Preserve source provenance and lesson-context integrity.
- [ ] Support material replacement, removal, and context invalidation.
- [ ] Test that students cannot access unauthorized files or extracted content.

### Study Buddy

- [x] Implement `@Lesson` reference resolution.
- [ ] Resolve the 40-character lesson minimum versus the 80-character companion threshold.
- [ ] Improve lesson-grounded responses.
- [ ] Verify authorization and cross-class isolation.
- [ ] Test responses grounded in uploaded materials once implemented.

### Agent Execution Layer

- [x] Create the initial technical implementation roadmap.
- [ ] Review and approve the implementation design.
- [ ] Implement bounded, model-driven tool selection.
- [ ] Reuse existing secured NABTA capabilities.
- [ ] Add execution limits, retries, cancellation, and duplicate prevention.
- [ ] Persist execution steps and meaningful traces.
- [ ] Enforce teacher approval boundaries.
- [ ] Test successful, failed, interrupted, and unauthorized executions.

### AI Provider Integration

- [x] Complete bounded direct OpenAI API verification.
- [ ] Audit provider configuration for each AI capability.
- [ ] Verify structured output, error handling, timeouts, and fallback behavior.
- [ ] Verify token and cost limits.
- [ ] Decide whether live OpenAI integration is appropriate.
- [ ] Keep Mock mode available for deterministic testing.

---

## Track 3 — Product & Competition Readiness

### Full UI/UX Redesign

**Status 2026-12-04:** built on `ui/brainly-v2` for the student, teacher, school, pricing, landing, sign-in and onboarding screens, and checked locally with invented data. The boxes stay open until the project owner reviews it. Principles: `docs/design-system.md` §1.2.

- [ ] Redesign the student experience.
- [ ] Redesign the teacher experience.
- [ ] Redesign the landing page.
- [ ] Establish a consistent visual design system.
- [ ] Improve responsive layouts and accessibility.
- [ ] Ensure all major workflows feel like one cohesive product.

### Product Integration

- [ ] Integrate all completed learning capabilities.
- [ ] Integrate AI capabilities into the correct student and teacher workflows.
- [ ] Verify navigation and user journeys.
- [ ] Verify loading, empty, error, and success states.
- [ ] Remove confusing or unfinished experiences.

### Security & Quality

- [ ] Review authentication and authorization.
- [ ] Verify Supabase RLS policies.
- [ ] Protect answer keys and assessment integrity.
- [ ] Verify teacher approval requirements.
- [ ] Test student data isolation.
- [ ] Run regression tests for Phases 5 and 6.
- [ ] Run full end-to-end student and teacher workflows.
- [ ] Run typecheck, lint, build, and all required project checks.
- [ ] Resolve critical bugs and security issues.
- [ ] Verify production configuration and deployment readiness.

### Competition Submission

- [ ] Prepare a working prototype with reliable test access.
- [ ] Prepare the competition pitch deck.
- [ ] Record a demo video (maximum 2 minutes).
- [ ] Record a pitch video (maximum 6 minutes).
- [ ] Prepare a clear explanation of NABTA's problem, solution, AI architecture, and impact.
- [ ] Test the complete demonstration from beginning to end.
- [ ] Submit all required materials by December 15, 2026.

---

## 4. Current work and verified status

### Phase 7 — Competitions & Leaderboards

**Track:** A
**Status:** **COMPLETE & CLOSED** — owner approved 2026-11-24.

Final verification:

- XP settlement and reversal implementation completed.
- Database integrity tests passed, including Migration 030.
- Concurrency scenarios A–E passed with independent PostgreSQL sessions.
- Competition regression checks passed: **74/74**.
- Phase 5 and Phase 6 regression suites passed.
- XP reconciliation passed.
- Student privacy checks passed.
- Authenticated Teacher B authorization isolation: **PASS**.
- Browser console inspection: **PASS**.
- Fixture cleanup: **confirmed**.
- No defects discovered during final verification.
- No source-code, migration, or Phase 7 implementation changes were required.

Closure record:
[Phase 7 Closure Record](./competitions/PHASE7_CLOSURE_READINESS.md).

### Phase 8 — Economy & Shop Completion

**Track:** A
**Status:** **COMPLETE & CLOSED — 2026-11-30.**
**Dependency:** isolated Phase 8 environment; Phase B approval obtained.

Completed:

- Economy schema migrations 033–039 and full 001–039 ordered application.
- Student wallet, shop, inventory, history, pagination and disabled-shop state.
- Teacher classroom shop settings and toggle RPC.
- Static Phase 8 checks: 15/15 student/economy and 7/7 teacher.
- Typecheck, targeted ESLint and production build pass.
- Populated transaction-history and inventory isolation verified.
- Sequential idempotency, concurrent same-key, same-wallet and different-wallet purchases verified.
- Teacher ownership, student disabled-shop and insufficient-balance failures verified.
- Temporary fixtures removed; five synthetic accounts, two classrooms and memberships preserved.
- Browser UI remains a documented limitation; authenticated API/RLS flows passed.


### Lesson Materials & AI Understanding

**Track:** B
**Status:** Required lesson text exists; uploads/extraction not implemented.

Verified:

- Teacher lesson creation requires meaningful core text.
- No private storage bucket, lesson-material table, storage RLS or extraction pipeline exists.
- The upload proposal is documented and awaiting approval.

### Study Buddy

**Track:** B
**Status:** Basic functional implementation complete; production-grade grounding pending.

Verified:

- `@Lesson` resolution works against RLS-visible assignments.
- Text questions, answer persistence and a browser voice button are implemented.
- The app provider remains `mock`.
- The 40-character lesson minimum and 80-character companion grounding threshold
  are unresolved.
- Uploaded-material grounding is not possible until lesson materials ship.

### Agent Execution Layer

**Track:** B
**Status:** Plan only.

Verified:

- Existing orchestration contract and secured one-step executor exist.
- Planner is deterministic Mock; no model-driven tool loop.
- No agent run/step tables or runtime implementation.

### AI Provider Integration

**Track:** B
**Status:** Direct test complete; app live mode not enabled.

Verified:

- Bounded direct OpenAI-compatible test passed connectivity, structured JSON and
  function calling.
- Invalid-model request failed closed.
- Token usage: 227 tokens total; no app configuration changed.
- `AI_PROVIDER` remains `mock`.

### UI/UX, integration, security and competition

**Track:** C
**Status:** Partial artifacts and audits exist; no formal completion.

- UI redesign artifacts and design-system work exist.
- Product-readiness documentation exists.
- No completed end-to-end competition demo, pitch deck or videos.
- Submission deadline is **December 15, 2026**.

---

## 5. Dependencies and blockers

```text
Phases 1–6 complete/frozen/closed
              │
              ▼
Phase 7 ──► Phase 8 ──► Phase 9 ──► Phase 10 ──► Phase 10.5 ──► Phase 11 ──► Phase 12
                │
                └── isolated test stack, migrations, RLS, wallet/transaction evidence,
                    authenticated economy flows, closure report

Track B (scheduled under Phase 10)
Lesson materials approval ──► secure uploads/extraction ──► Study Buddy grounding
                                                        └── Agent lesson-context tools
AI provider audit ──► live-mode decision ──► competition demo
Agent design approval ──► bounded runtime ──► teacher-supervised workflow

Track C (scheduled under Phases 11–12)
UI/UX polish ──► integration consistency ──► E2E/security/perf ──► submission package
```

### Blocking gates

1. **Phase 7 regression baseline** — satisfied and closed.
2. **Phase 8** — environment binding and Phase B approval required before database work.
3. **Phase 8 funding/catalogue/purchases/cutover** — D5-B/D7 and GATE-2 remain unchanged.
4. **Phase 9** — must not start until Phase 8 is closed or explicitly waived.
5. **Phase 10 live AI** — requires provider, cost and fallback approval.
6. **Phase 11** — must preserve the existing visual identity unless a redesign is approved.
7. **Phase 12** — requires a reliable working prototype, live access plan, deck, demo video and pitch video.

---

## 6. Current single next task

**Apply the approved migrations 044-055, then finish the championship entry.**

Current state:

1. Phase 7 is complete and closed.
2. Phase 8 is complete and closed as of 2026-11-30.
3. Phase 8 used the isolated disposable environment; its `0.0.0.0` binding risk was owner-accepted and remains limited to that environment.
4. Phase 8 temporary fixtures were removed; five synthetic accounts, two classrooms and memberships remain for reference.
5. Phase 9 is complete.
6. Phase 10 is COMPLETED — PASS WITH EXTERNAL BLOCKERS. See `docs/phase10/PHASE10_CLOSURE_REPORT.md`.
7. Phase 10.5 (NABTA Axis) is implemented and tested locally. The owner confirmed the definition and approved migrations 044-055 for the real database on 2026-12-05. They are not applied yet: first check which earlier migrations that database has. See `docs/phase10/NABTA_AXIS.md`.
8. Phase B, funding, catalogue, purchases, public D2/D4 cutover and production remain unauthorized.

Do not apply outstanding migrations, enable funding/catalogue/purchases, or deploy until separately approved.

---

## 7. Development rules

1. Preserve historical Phase 1–9 evidence, but follow the official Phase 8–12 schedule in §1.
2. Phase 5 and Phase 6 remain closed and must not be reopened without evidence of a
   genuine regression or critical security issue.
3. Do not create additional numbered phases or work packages; schedule supporting work under Phases 8–12.
4. Keep supporting work within the three tracks and the current phase boundary.
5. Prioritize a working, reliable product over feature count.
6. No paid services, API spending, or new paid dependencies without approval.
7. No database migrations, storage infrastructure, or major architectural changes
   without design review and approval.
8. Do not expose secrets or modify `.env.local` without authorization.
9. Test every meaningful implementation incrementally; do not repeat already-passing tests
   unless a change invalidates them.
10. Do not claim a feature complete without implementation and test evidence.
11. Protect the December 15, 2026 submission deadline. Defer nonessential features
    rather than compromise core reliability.
12. Keep documentation consolidated in `docs/PROJECT_MASTER_ROADMAP.md`; prefer targeted
    verification over additional audit documents.

---

## 8. Approval decisions

| Decision | Needed before | Recommendation |
|---|---|---|
| Phase 7 regression baseline | Phase 7 implementation | **Complete:** `npm run check:competitions` passes 32/32, 20/20, 22/22. |
| Phase 7 reward settlement implementation | Phase 7 implementation / Phase 8 | **Complete and closed:** canonical settlement/reversal and migration 030 verified. |
| Competition XP/points semantics | Phase 7 closure / Phase 8 | **Resolved:** competition awards settle into the canonical XP ledger. |
| Lesson materials storage design | Upload implementation | Approve private bucket + materials table + storage RLS + TXT-first extraction. |
| Live AI provider mode | Real AI demo | Approve provider, model, cost cap and fallback. |
| Agent Execution Layer design | Runtime implementation | Approve custom bounded loop vs SDK spike; approve state/trace/authority boundaries. |
| Phase 8 economy design | Phase 8 | **Approved:** D1–D8 recorded; GATE-0 met. D5-B defers funding, D7 keeps the catalogue empty. |
| Phase 8 closure evidence | Phase 9 | **Complete:** migrations, populated RLS, wallet/transaction concurrency, teacher/student API flows and closure report verified. Browser UI limitation recorded. |
| UI/UX sequencing | Phase 11 | Sequence after Phase 8 closure and before Phase 12; avoid parallel churn. |
| Competition submission scope | Submission | Freeze feature scope; prioritise reliable demo, deck and videos. |

---

## 9. Documentation map

### Current / authoritative references

- [Agent Execution Layer — Implementation Roadmap V1](./agent-execution-layer/IMPLEMENTATION_ROADMAP_V1.md)
  — technical plan; phase-status statements are historical.
- [Lesson Materials Upload Proposal V1](./lesson-materials/LESSON_MATERIALS_UPLOAD_PROPOSAL_V1.md)
  — awaiting approval.
- [Product Readiness Audit](./product-readiness/PRODUCT_READINESS_AUDIT.md) — readiness evidence.
- [Remediation Roadmap](./product-readiness/REMEDIATION_ROADMAP.md) — Track C input, not phases.
- [Competition documentation](./competitions/) — Phase 7 evidence.
- [Phase 7 Regression Baseline](./competitions/PHASE7_REGRESSION_BASELINE.md)
  — verified baseline and remaining Phase 7 blockers.
- [AI System Architecture Audit](./ai-learning/AI_SYSTEM_ARCHITECTURE_AUDIT.md)
  — technical architecture; its proposed phase map is superseded by this roadmap.
- [Deployment](./DEPLOYMENT.md), [Known Limitations](./KNOWN_LIMITATIONS.md),
  [E2E Verification](./E2E_VERIFICATION.md), [Smoke Test Report](./SMOKE_TEST_REPORT.md),
  [Test Report](./TEST_REPORT.md) — operational evidence.
- [Design System](./design-system.md), [UI redesign artifacts](./ui-redesign/) — Track C references.
- [Phase 5 Personalized Learning Plan](./PHASE_5_PERSONALIZED_LEARNING_PLAN.md)
  — historical design; Phase 5 is now frozen.
- [Phase 1 reports](./ai-learning/) — historical completed evidence.

### Historical only; not current status

- `README.md` — early-stage product description; outdated.
- `DEVELOPMENT_LOG.md` — historical “Stage 1–9” log; not the Phase 1–9 roadmap.
- `NABTA_CHAMPIONSHIP_ASSESSMENT.md` — historical competition critique; environment
  claims are stale.
- Competition `PHASE_E` / `PHASE_F` reports — internal Phase 7 sub-phase labels;
  not global phases.

### Conflict resolution log

| ID | Conflict | Resolution |
|---|---|---|
| C-01 | Earlier AI audit proposed Phase 2 = student study materials; owner task list defines Phase 2 = Assessment Intelligence. | **Resolved by canonical owner list.** Lesson materials now belong to Track B, not Phase 2. Old proposed phase map is superseded. |
| C-02 | AI audit called Phase 7 complete before closure verification. | Superseded: Phase 7 is complete and closed by owner approval 2026-11-24. |
| C-03 | Agent roadmap said Phase 7 remains frozen. | Technical plan valid; phase status superseded by this roadmap. |
| C-04 | README describes early-stage product. | Historical; needs separate documentation update. |
| C-05 | Championship assessment claims hosted DB is behind and newest features broken. | Historical; environment claims not verified in current local state. |
| C-06 | Phase 5 plan says implementation not approved. | Historical; Phase 5 now complete/frozen. |
| C-07 | `verify_016` stale fixture; competition tests not wired into check. | **Resolved:** fixture repaired; `npm run check:competitions` passes all three suites. |
| C-08 | “Stage 1–9” in DEVELOPMENT_LOG can be confused with Phase 1–9. | Historical terminology; explicitly disambiguated. |
| C-09 | No prior authoritative Phase 9 definition. | Historical; the owner’s five-phase schedule now supersedes the old definition. |
| C-10 | Earlier roadmap required an approved Economy Contract before Phase 8 implementation, but D1–D8 are now approved and substantial local implementation exists. | **Resolved:** Phase 8 is complete and closed; D1–D8/GATE-0 recorded, GATE-1 broad and GATE-2 unchanged. |

---

## 10. Status summary

### Completed

- Phase 1 — Lesson Intelligence
- Phase 2 — Assessment Intelligence
- Phase 4 — Evidence Intelligence / Difficulty Director
- Phase 5 — Personalized Learning / Intervention Intelligence (frozen)
- Phase 6 — Learning Improvement Tracking (closed)
- Study Buddy `@Lesson` resolution
- Phase 7 competition regression baseline
- Phase 7 — Competitions & Leaderboards (closed, owner approved 2026-11-24)
- Initial Agent Execution Layer roadmap
- Bounded direct OpenAI API verification

### In progress / incomplete

- **Phase 9 — Remaining Core Features:** COMPLETE & CLOSED; lesson-material storage/extraction/handoff delivered.
- **Phase 10 — AI Capabilities:** COMPLETED — PASS WITH EXTERNAL BLOCKERS; local Migration 043 applied and verified.
- **Phase 10.5 — Commercial Foundation & NABTA Axis:** implemented and tested locally; migration 055 awaits approval for the real database.
- **Phase 11 — School Management:** implemented and tested locally 2026-12-04; migrations 044–054 await approval for the real database. See `docs/phase11/PHASE11_IMPLEMENTATION_STATUS.md`.
- **Phase 12 — Competition Submission & Deployment Readiness:** NOT STARTED.
- Lesson materials uploads/extraction (proposal awaiting approval).
- Agent Execution Layer runtime.
- Study Buddy production-quality grounding.
- AI provider audit and live-mode decision.
- Track C UI/UX, integration, security and competition submission.

### Critical path to December 15, 2026

1. Complete the smallest reliable AI capability needed for the competition narrative (Phase 10), without live-key risk until approved.
2. Address the smallest reliable AI capability needed for the competition narrative (Phase 10), without live-key risk until approved.
3. Complete Phase 11 polish and Phase 12 demo/deck/video/deployment readiness.
4. Submit.

**Current next action:** owner review of the redesigned interface, then the deck and the demo video. Phase 11 waits only for approval to apply its migrations. Production remains NO-GO.

