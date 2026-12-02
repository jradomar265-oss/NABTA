# NABTA â€” Project Master Roadmap

**Status:** Active development management document
**Owner:** Solo founder / programme owner
**Submission deadline:** **December 15, 2026**
**Product:** AI-Powered Student-First Learning Platform
**Tagline:** Learn. Play. Grow.
**Last updated:** 2026-11-28

This is the single source of truth for NABTA's development structure, phase status,
track ownership, current work and submission readiness.

> **Canonical phase authority:** the owner replaced the earlier Phase 1â€“9 schedule with the
> five-phase roadmap below on 2026-11-28. Historical Phase 1â€“9 records remain evidence and
> are not renumbered. Historical technical documents remain linked as evidence; they are not
> authoritative for phase names or status.

---

## 1. Official five-phase roadmap (owner update 2026-11-28)

| Phase | Scope | Status |
|---|---|---|
| **8** | Economy & Shop Completion | **COMPLETE & CLOSED** â€” isolated migrations, populated RLS, wallet/transaction concurrency, teacher/student API flows and closure evidence complete; browser UI limitation recorded |
| **9** | Remaining Core Features | **COMPLETE & CLOSED** â€” private lesson materials, TXT/PDF/DOCX extraction, teacher UI and mock context handoff delivered |
| **10** | AI Capabilities | **NOT STARTED** â€” mock-only today; includes the unfinished AI-agent/orchestration work previously tracked as Phase 3 |
| **11** | Final Polish & UX | **NOT STARTED** â€” includes the remaining localization, mobile, accessibility and visual-consistency work |
| **12** | Competition Submission & Deployment Readiness | **NOT STARTED** â€” staging, production deployment, demo and submission package |

### Phase 8 minimum closure scope

Only these items are required to close Phase 8:

1. Resolve the disposable test stackâ€™s `0.0.0.0` network binding.
2. Apply migrations in the isolated environment after separate Phase B approval.
3. Verify critical constraints and RLS permissions.
4. Verify essential wallet/transaction behavior, including idempotency and concurrency where relevant.
5. Verify student and teacher economy flows with authenticated sessions.
6. Fix only confirmed critical defects.
7. Produce the concise Phase 8 closure report.

### Phase boundaries

- D1â€“D8 remain approved; GATE-0 remains met.
- GATE-1 and GATE-2 remain unchanged.
- Phase 8 does not authorize funding, catalogue activation, production deployment or D2/D4 cutover.
- Phase 9 starts only after Phase 8 closure or explicit owner waiver.
- Phase 10 must not enable live AI or paid APIs without separate approval.
- Phase 11 preserves the existing visual identity; no unapproved redesign.
- Phase 12 is the only phase authorised to prepare production/competition deployment, subject to its own approvals.

---

## 1a. Historical Phase 1â€“9 record

**Status:** historical evidence. The schedule below is superseded by Â§1 but retained for traceability.

| Phase | Scope | Status |
|---|---|---|
| **1** | Lesson Intelligence | **COMPLETE** |
| **2** | Assessment Intelligence | **COMPLETE** |
| **3** | AI Agent Orchestration | **INCOMPLETE** â€” foundations exist; full agent execution remains incomplete |
| **4** | Evidence Intelligence / Difficulty Director | **COMPLETE** |
| **5** | Personalized Learning / Intervention Intelligence | **COMPLETE & FROZEN** |
| **6** | Learning Improvement Tracking | **COMPLETE & CLOSED** |
| **7** | Competitions & Leaderboards | **COMPLETE & CLOSED** â€” owner approved 2026-11-24 |
| **8** | XP Shop & Economy | **SUPERSEDED** â€” see Â§1; not the current schedule |
| **9** | Full Integration & QA | **SUPERSEDED** â€” see Â§1 |

### Historical phase rules (preserved for traceability)

- Phase 1, 2, 4, 5 and 6 are complete.
- Phase 5 and Phase 6 remain frozen/closed. Do not reopen without evidence of a
  genuine regression or critical security issue.
- Phase 3 is not complete. The existing orchestration contract and secured executor
  are foundations, not a demonstrated model-driven agent; this work now sits under Phase 10.
- Phase 7 is complete and closed by owner approval recorded 2026-11-24.
- The original Phase 8/9 schedule is superseded by Â§1.
- The current gates and restrictions in Â§1 remain authoritative.

---

## 2. Development tracks

### Track A â€” Core Development

Official Phases 8â€“12. Phase 8, Phase 9 and Phase 10 are complete and closed; Phase 10.5 is the next development phase and is NOT STARTED.

### Track B â€” AI Capabilities

Supporting workstreams, **not additional phases**:

- Agent Execution Layer
- Uploaded lesson-material understanding
- Study Buddy improvements
- AI provider integration and reliability
- Other AI improvements that directly strengthen NABTA

Track B work is scheduled under Phase 10.

### Track C â€” Product & Competition Readiness

Scheduled under Phases 11â€“12:

- Full UI/UX redesign
- Product integration and consistency
- End-to-end testing and security review
- Performance and reliability
- Competition prototype, demo, pitch deck and videos

Every task belongs to one track. Dependencies may cross tracks; ownership does not.

---

## 3. Master task list

This is the canonical checkbox register. Update this section as work is completed.

## Track 1 â€” Core Development

### Official five-phase roadmap

- [x] **Phase 8 â€” Economy & Shop Completion** (COMPLETE & CLOSED â€” 2026-11-30)
  - [x] Local economy schema/UI implementation
  - [x] Static UI checks and production build
  - [x] Isolated stack binding risk owner-accepted for disposable environment
  - [x] Apply/verify migrations in the disposable environment
  - [x] Critical constraints/RLS and wallet/transaction checks
  - [x] Authenticated student/teacher API flows
  - [x] Concise Phase 8 closure report
  - [ ] Authenticated browser UI verification â€” documented limitation
- [x] **Phase 9 â€” Remaining Core Features** (COMPLETE & CLOSED â€” 2026-11-30)
- [x] **Phase 10 â€” AI Capabilities** (COMPLETED â€” PASS WITH EXTERNAL BLOCKERS â€” 2026-12-01)
  - [x] Main Agent SDK and legacy runtime integration
  - [x] Shared reserve â†’ dispatch â†’ settle budget lifecycle
  - [x] Durable dispatch claims, token-bound settlement and pre-dispatch release
  - [x] Global and per-run budget accounting
  - [x] Local/Cloud environment separation
  - [x] Local Migration 043 applied and verified
  - [x] Source, runtime-contract, SDK, plan-rationale and provider-usage tests
  - [ ] DB-backed legacy runtime execution â€” documented external gap
  - [ ] Live OpenAI provider verification â€” documented external gap
  - [ ] External provider usage ingestion â€” documented external gap
  - [ ] Cloud deployment verification â€” documented external gap
  - Closure report: `docs/phase10/PHASE10_CLOSURE_REPORT.md`
- [ ] **Phase 10.5 â€” Commercial Foundation & NABTA Axis** (NOT STARTED â€” next phase)
- [x] **Phase 11.1 â€” School Foundation** (COMPLETE â€” 2026-12-02; isolated verification)
- [ ] **Phase 11.2 â€” Teacher & Class Operations** (PARTIALLY COMPLETE â€” teacher/class/assignment foundations implemented; full acceptance matrix pending)
- [ ] **Phase 11 â€” School Management** (IN PROGRESS â€” 11.1 complete; 11.2 partial; 11.3â€“11.7 NOT STARTED)
  - [x] School foundation migration authored
  - [x] Provisioning/lifecycle RPC foundation
  - [x] Teacher school page and server actions
  - [ ] School teacher/class operations
  - [ ] Student enrollment and academic workflow
  - [ ] School analytics
  - [ ] Subscriptions and entitlements
  - [ ] Imports, reports, audit and notifications
  - [ ] Full Phase 11 security/integration verification
  - Status: `docs/phase11/PHASE11_IMPLEMENTATION_STATUS.md`
- [ ] **Phase 12 â€” Competition Submission & Deployment Readiness** (NOT STARTED)

### Historical completed phases

- [x] Phase 1 â€” Lesson Intelligence
- [x] Phase 2 â€” Assessment Intelligence
- [ ] Phase 3 â€” AI Agent Orchestration (historical; now Phase 10)
- [x] Phase 4 â€” Evidence Intelligence / Difficulty Director
- [x] Phase 5 â€” Personalized Learning / Intervention Intelligence (COMPLETE & FROZEN)
- [x] Phase 6 â€” Learning Improvement Tracking (COMPLETE & CLOSED)
- [x] Phase 7 â€” Competitions & Leaderboards (COMPLETE & CLOSED)
- [x] Historical Phase 8/9 schedule superseded by the five-phase roadmap above

---

## Track 2 â€” AI Capabilities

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

## Track 3 â€” Product & Competition Readiness

### Full UI/UX Redesign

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

### Phase 7 â€” Competitions & Leaderboards

**Track:** A
**Status:** **COMPLETE & CLOSED** â€” owner approved 2026-11-24.

Final verification:

- XP settlement and reversal implementation completed.
- Database integrity tests passed, including Migration 030.
- Concurrency scenarios Aâ€“E passed with independent PostgreSQL sessions.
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

### Phase 8 â€” Economy & Shop Completion

**Track:** A
**Status:** **COMPLETE & CLOSED â€” 2026-11-30.**
**Dependency:** isolated Phase 8 environment; Phase B approval obtained.

Completed:

- Economy schema migrations 033â€“039 and full 001â€“039 ordered application.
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
Phases 1â€“6 complete/frozen/closed
              â”‚
              â–¼
Phase 7 â”€â”€â–º Phase 8 â”€â”€â–º Phase 9 â”€â”€â–º Phase 10 â”€â”€â–º Phase 10.5 â”€â”€â–º Phase 11 â”€â”€â–º Phase 12
                â”‚
                â””â”€â”€ isolated test stack, migrations, RLS, wallet/transaction evidence,
                    authenticated economy flows, closure report

Track B (scheduled under Phase 10)
Lesson materials approval â”€â”€â–º secure uploads/extraction â”€â”€â–º Study Buddy grounding
                                                        â””â”€â”€ Agent lesson-context tools
AI provider audit â”€â”€â–º live-mode decision â”€â”€â–º competition demo
Agent design approval â”€â”€â–º bounded runtime â”€â”€â–º teacher-supervised workflow

Track C (scheduled under Phases 11â€“12)
UI/UX polish â”€â”€â–º integration consistency â”€â”€â–º E2E/security/perf â”€â”€â–º submission package
```

### Blocking gates

1. **Phase 7 regression baseline** â€” satisfied and closed.
2. **Phase 8** â€” environment binding and Phase B approval required before database work.
3. **Phase 8 funding/catalogue/purchases/cutover** â€” D5-B/D7 and GATE-2 remain unchanged.
4. **Phase 9** â€” must not start until Phase 8 is closed or explicitly waived.
5. **Phase 10 live AI** â€” requires provider, cost and fallback approval.
6. **Phase 11** â€” must preserve the existing visual identity unless a redesign is approved.
7. **Phase 12** â€” requires a reliable working prototype, live access plan, deck, demo video and pitch video.

---

## 6. Current single next task

**Begin Phase 10.5 â€” Commercial Foundation & NABTA Axis.**

Current state:

1. Phase 7 is complete and closed.
2. Phase 8 is complete and closed as of 2026-11-30.
3. Phase 8 used the isolated disposable environment; its `0.0.0.0` binding risk was owner-accepted and remains limited to that environment.
4. Phase 8 temporary fixtures were removed; five synthetic accounts, two classrooms and memberships remain for reference.
5. Phase 9 is complete.
6. Phase 10 is COMPLETED â€” PASS WITH EXTERNAL BLOCKERS. See `docs/phase10/PHASE10_CLOSURE_REPORT.md`.
7. Phase 10.5 is the next development phase and has NOT STARTED.
8. Phase B, funding, catalogue, purchases, public D2/D4 cutover and production remain unauthorized.

Do not apply outstanding migrations, enable funding/catalogue/purchases, or deploy until separately approved.

---

## 7. Development rules

1. Preserve historical Phase 1â€“9 evidence, but follow the official Phase 8â€“12 schedule in Â§1.
2. Phase 5 and Phase 6 remain closed and must not be reopened without evidence of a
   genuine regression or critical security issue.
3. Do not create additional numbered phases or work packages; schedule supporting work under Phases 8â€“12.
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
| Phase 8 economy design | Phase 8 | **Approved:** D1â€“D8 recorded; GATE-0 met. D5-B defers funding, D7 keeps the catalogue empty. |
| Phase 8 closure evidence | Phase 9 | **Complete:** migrations, populated RLS, wallet/transaction concurrency, teacher/student API flows and closure report verified. Browser UI limitation recorded. |
| UI/UX sequencing | Phase 11 | Sequence after Phase 8 closure and before Phase 12; avoid parallel churn. |
| Competition submission scope | Submission | Freeze feature scope; prioritise reliable demo, deck and videos. |

---

## 9. Documentation map

### Current / authoritative references

- [Agent Execution Layer â€” Implementation Roadmap V1](./agent-execution-layer/IMPLEMENTATION_ROADMAP_V1.md)
  â€” technical plan; phase-status statements are historical.
- [Lesson Materials Upload Proposal V1](./lesson-materials/LESSON_MATERIALS_UPLOAD_PROPOSAL_V1.md)
  â€” awaiting approval.
- [Product Readiness Audit](./product-readiness/PRODUCT_READINESS_AUDIT.md) â€” readiness evidence.
- [Remediation Roadmap](./product-readiness/REMEDIATION_ROADMAP.md) â€” Track C input, not phases.
- [Competition documentation](./competitions/) â€” Phase 7 evidence.
- [Phase 7 Regression Baseline](./competitions/PHASE7_REGRESSION_BASELINE.md)
  â€” verified baseline and remaining Phase 7 blockers.
- [AI System Architecture Audit](./ai-learning/AI_SYSTEM_ARCHITECTURE_AUDIT.md)
  â€” technical architecture; its proposed phase map is superseded by this roadmap.
- [Deployment](./DEPLOYMENT.md), [Known Limitations](./KNOWN_LIMITATIONS.md),
  [E2E Verification](./E2E_VERIFICATION.md), [Smoke Test Report](./SMOKE_TEST_REPORT.md),
  [Test Report](./TEST_REPORT.md) â€” operational evidence.
- [Design System](./design-system.md), [UI redesign artifacts](./ui-redesign/) â€” Track C references.
- [Phase 5 Personalized Learning Plan](./PHASE_5_PERSONALIZED_LEARNING_PLAN.md)
  â€” historical design; Phase 5 is now frozen.
- [Phase 1 reports](./ai-learning/) â€” historical completed evidence.

### Historical only; not current status

- `README.md` â€” early-stage product description; outdated.
- `DEVELOPMENT_LOG.md` â€” historical â€œStage 1â€“9â€ log; not the Phase 1â€“9 roadmap.
- `NABTA_CHAMPIONSHIP_ASSESSMENT.md` â€” historical competition critique; environment
  claims are stale.
- Competition `PHASE_E` / `PHASE_F` reports â€” internal Phase 7 sub-phase labels;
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
| C-08 | â€œStage 1â€“9â€ in DEVELOPMENT_LOG can be confused with Phase 1â€“9. | Historical terminology; explicitly disambiguated. |
| C-09 | No prior authoritative Phase 9 definition. | Historical; the ownerâ€™s five-phase schedule now supersedes the old definition. |
| C-10 | Earlier roadmap required an approved Economy Contract before Phase 8 implementation, but D1â€“D8 are now approved and substantial local implementation exists. | **Resolved:** Phase 8 is complete and closed; D1â€“D8/GATE-0 recorded, GATE-1 broad and GATE-2 unchanged. |

---

## 10. Status summary

### Completed

- Phase 1 â€” Lesson Intelligence
- Phase 2 â€” Assessment Intelligence
- Phase 4 â€” Evidence Intelligence / Difficulty Director
- Phase 5 â€” Personalized Learning / Intervention Intelligence (frozen)
- Phase 6 â€” Learning Improvement Tracking (closed)
- Study Buddy `@Lesson` resolution
- Phase 7 competition regression baseline
- Phase 7 â€” Competitions & Leaderboards (closed, owner approved 2026-11-24)
- Initial Agent Execution Layer roadmap
- Bounded direct OpenAI API verification

### In progress / incomplete

- **Phase 9 â€” Remaining Core Features:** COMPLETE & CLOSED; lesson-material storage/extraction/handoff delivered.
- **Phase 10 â€” AI Capabilities:** COMPLETED â€” PASS WITH EXTERNAL BLOCKERS; local Migration 043 applied and verified.
- **Phase 10.5 â€” Commercial Foundation & NABTA Axis:** NOT STARTED; next development phase.
- **Phase 11 â€” School Management:** IN PROGRESS â€” 11.1 COMPLETE; 11.2 PARTIALLY COMPLETE; 11.3â€“11.7 NOT STARTED. See `docs/phase11/PHASE11_IMPLEMENTATION_STATUS.md`.
- **Phase 12 â€” Competition Submission & Deployment Readiness:** NOT STARTED.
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

**Current next action:** Phase 11.1 remains partial. Complete its Storage/release verification and acceptance criteria before starting 11.2. Phase 10 is closed with external verification gaps documented in `docs/phase10/PHASE10_CLOSURE_REPORT.md`; Production remains NO-GO.

