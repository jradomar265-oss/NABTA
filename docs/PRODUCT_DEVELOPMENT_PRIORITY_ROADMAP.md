# NABTA — Product Development Priority Roadmap

> **Roadmap status:** superseded for phase names/status by
> [`PROJECT_MASTER_ROADMAP.md`](./PROJECT_MASTER_ROADMAP.md) (owner update 2026-11-28).
> This document is retained for its technical audit evidence; its “Phase 8 not started”
> and old Phase 1–9 schedule are historical.

**Status:** Audit and planning only. No features implemented.
**Audit date:** 2026-11-24
**Roadmap source:** `docs/PROJECT_MASTER_ROADMAP.md`
**Phase 7:** COMPLETE & CLOSED
**Phase 8:** NOT STARTED — NOT AUTHORIZED
**Phase 9:** NOT STARTED

This document distinguishes verified repository evidence from assumptions. A feature is
not considered working merely because documentation describes it.

## 1. Executive summary

NABTA has a credible, differentiated vertical slice: a student world with lessons,
challenges, Study Buddy, competitions, XP settlement and leaderboards; a teacher studio
with AI-assisted lesson context, objectives, challenge generation, interventions and
competition controls; and a consistent premium UI direction.

The largest competition risk is not the absence of more features. It is that the **core AI
differentiator has never been demonstrated with a live model**, the product has **never
been deployed**, and the **Arabic, mobile, accessibility and live-demo experience are not
verified**. Phase 8's shop is intentionally not authorized and is not competition-critical.

The recommended strategy is to stop adding surface area and make the existing vertical
slice demonstrably excellent, live, bilingual-ready and reliable.

## 2. Verified current product state

### Verified from routes/source

- Export/login: `/` and `/login`.
- Student: dashboard, Study Buddy, competitions, leaderboards, profile, quest, shop.
- Teacher: dashboard, analytics, classroom detail, classroom competitions, intervention.
- Next.js 16 App Router, React, TypeScript, Tailwind, Supabase SSR/RLS.
- Student world/path, lesson discovery, quest submission, challenge feedback, XP.
- Teacher lesson creation, objective approval, challenge generation/review/publish,
  assignment, analytics, interventions, competition settlement.
- Study Buddy and lesson/objective/assessment/intervention code paths.
- Competition/leaderboard implementation and Phase 7 closure evidence.
- Shop is an honest empty-state page; no Phase 8 implementation.

### Verified from documentation/source

- AI providers support `mock|openai`, but the documented current default is mock.
- `KNOWN_LIMITATIONS.md` states every AI surface has only run against the deterministic
  mock; no live model response has been validated.
- Orchestration has a secured one-step executor and a mock planner; it is not a
  model-driven multi-step agent.
- Lesson-material uploads/extraction are not implemented.
- The deployment guide states the MVP has never been deployed.
- `layout.tsx` is `lang="en"` with Latin font subsets; no runtime Arabic translation layer
  is visible. RTL CSS rules exist, but that is not Arabic localization.
- Mobile/accessibility behavior is not evidenced across viewports; documentation explicitly
  calls mobile, reduced-motion and animation stability unproven.

### Not verified

- Live AI quality, latency, cost, failure recovery and safety.
- Production deployment, hosted auth redirects, migrations and environment parity.
- Full Arabic UI, RTL content correctness or bilingual assessment content.
- Mobile usability, keyboard/screen-reader accessibility, reduced motion.
- Broad cross-class RLS regression coverage beyond existing Phase 7 evidence.
- Live-demo reliability under an unfamiliar machine/network.

## 3. Product strengths

1. **Coherent teacher-control principle** — AI proposes, teacher approves, system enforces.
2. **End-to-end learning loop** — lesson → objectives → challenge → submission → feedback →
   XP → intervention.
3. **Student motivation surface** — world/path, XP, competitions, leaderboards.
4. **Teacher studio depth** — class management, lesson context, objectives, challenges,
   analytics, interventions and competition settlement in one place.
5. **Competition integrity** — Phase 7 settlement/reversal/concurrency evidence is unusually
   strong for an MVP.
6. **Design direction** — consistent tokens, typography, icon system and premium EdTech
   visual language.
7. **Honest product posture** — mock AI and empty shop are labelled rather than faked.

## 4. Critical weaknesses

| ID | Weakness | Evidence | Consequence |
|---|---|---|---|
| W1 | AI has never run live | `KNOWN_LIMITATIONS.md`; mock provider paths | The main differentiator is unproven to judges |
| W2 | No production deployment | `DEPLOYMENT.md`; unpushed feature branch | Live demo depends on local machine; no hosted proof |
| W3 | Arabic runtime absent | `lang="en"`, Latin fonts, no i18n layer | Weak fit for UAE/Gulf positioning |
| W4 | Mobile/accessibility unverified | Documentation; no viewport evidence | Demo may fail on phone/tablet or with keyboard |
| W5 | AI Agent is mock/one-step | orchestration source/docs | “AI Teacher Agent” sounds broader than the demo |
| W6 | Lesson-material uploads absent | docs/source | Teachers cannot use their own material end to end |
| W7 | Onboarding is login-only | `/login`; no signup/reset flow | Cannot self-serve demo accounts; operational friction |
| W8 | Broad RLS regression evidence incomplete | `KNOWN_LIMITATIONS.md` section 7 | Security claim rests on design, not full tests |
| W9 | Shop empty / Phase 8 blocked | shop page; decision record | Expected roadmap feature absent; not competition-critical |
| W10 | Educational-value evidence limited | no outcome analytics/claim pack | Hard to prove impact beyond anecdote |

## 5. Prioritized backlog

### P0 — Critical for competition readiness

#### P0-1. Live AI vertical-slice validation
- **Current status:** Mock only.
- **Evidence:** `KNOWN_LIMITATIONS.md`; `AI_PROVIDER` default/mock paths.
- **Why:** NABTA's differentiation is AI-assisted teaching, not another quiz app.
- **Impact:** Judges must see a real model produce a useful, grounded draft.
- **Competition impact:** Critical.
- **Complexity:** Medium; provider code exists.
- **Dependencies:** Explicit owner authorization; $6 credit; cost cap; no billing reactivation.
- **Risk:** Latency/cost/quality/failure; could expose weak prompts.
- **Acceptance:** One controlled live run for lesson context or challenge generation, with
  grounded source, teacher approval gate, fallback, latency/cost evidence and no secret
  leakage. No paid call without separate approval.

#### P0-2. Production/demo environment and fixtures
- **Current status:** Never deployed; current feature branch unpushed.
- **Evidence:** `DEPLOYMENT.md`; Git branch state.
- **Why:** A local-only demo is fragile and cannot prove hosted auth/RLS/migrations.
- **Impact:** Reliability for judges, mentors and reviewers.
- **Complexity:** Medium-low; Vercel/Supabase plans not active and not authorized.
- **Dependencies:** Owner approval for hosting/subscription, migrations, secrets.
- **Risk:** Environment drift, auth redirects, migration failures.
- **Acceptance:** Deployed URL, seeded teacher/student demo, full teacher→student→competition
  flow, rollback note and evidence.

### P1 — High impact before submission

#### P1-1. Arabic/English product readiness
- **Current status:** English UI; RTL CSS only.
- **Evidence:** `layout.tsx`; CSS RTL rules; no translation catalogue.
- **Why:** Target market and competition narrative.
- **Impact:** Accessibility and credibility in UAE.
- **Complexity:** High if full i18n; medium for a curated Arabic demo surface.
- **Dependencies:** Product decision on bilingual scope.
- **Risk:** RTL layout breakage, mixed-language content, font issues.
- **Acceptance:** At minimum a coherent Arabic demo path (login, student dashboard, quest,
  competition) or an explicit owner decision to remain English-only.

#### P1-2. Mobile, responsive and accessibility verification
- **Current status:** Responsive classes exist; unverified.
- **Evidence:** Docs; no systematic viewport/a11y evidence.
- **Why:** Live demo may use a phone; accessibility is product quality.
- **Complexity:** Medium.
- **Dependencies:** Browser QA.
- **Risk:** Overlooked layout/overflow/focus issues.
- **Acceptance:** 360/390/768/1280 checks, keyboard navigation, focus, contrast, reduced
  motion; no blocking issues in core flows.

#### P1-3. Security/RLS regression suite
- **Current status:** Strong targeted Phase 7 tests; broad cross-class test missing.
- **Evidence:** `KNOWN_LIMITATIONS.md` section 7.
- **Why:** Student/teacher privacy is core trust.
- **Complexity:** Medium.
- **Dependencies:** Test accounts/classes.
- **Risk:** False confidence from RLS design.
- **Acceptance:** Cross-class student isolation, teacher isolation, direct-write denial,
  answer-key secrecy, anonymous denial.

#### P1-4. Demo onboarding and account recovery
- **Current status:** Login only; accounts provisioned externally.
- **Evidence:** login page; README/deployment instructions.
- **Why:** Judges/mentors need reliable access.
- **Complexity:** Low-medium; avoid building full school onboarding.
- **Dependencies:** Auth product decision.
- **Risk:** Account lockout during demo.
- **Acceptance:** Documented demo accounts, reset path or admin-assisted recovery, clean
  role routing.

#### P1-5. Reliable competition demo narrative
- **Current status:** Core competition flow verified; no packaged demo script.
- **Evidence:** Phase 7 closure/browser evidence.
- **Why:** A working feature is not automatically a compelling 2-minute story.
- **Complexity:** Low; manual.
- **Dependencies:** Stable deployed environment.
- **Risk:** Demo drifts into technical explanation.
- **Acceptance:** Timed script: teacher creates/approves → student learns/submits → XP
  settles → leaderboard updates.

### P2 — Valuable after competition-critical work

#### P2-1. Lesson-material uploads and grounded understanding
- **Status:** Not implemented.
- **Why:** Teachers want their own content.
- **Complexity:** High (storage, RLS, extraction, privacy).
- **Dependencies:** Phase 8? No; Track B approval.
- **Acceptance:** Private upload, TXT-first extraction, grounded lesson context, teacher
  approval.

#### P2-2. Model-driven multi-step Agent Execution Layer
- **Status:** Mock planner/one-step executor only.
- **Why:** Makes the AI Teacher Agent claim real.
- **Complexity:** High; bounded tools/state/approval.
- **Dependencies:** AI design approval, budget.
- **Acceptance:** One supervised workflow with trace, approval gate, failure/fallback.

#### P2-3. Phase 8 XP shop
- **Status:** NOT AUTHORIZED; empty shop.
- **Why:** Roadmap value, but not needed for core learning proof.
- **Dependencies:** D1–D8 and GATE-1/GATE-2.
- **Acceptance:** Only after explicit authorization; no implementation now.

#### P2-4. Broad UI redesign continuation
- **Status:** Partial artifacts; current UI coherent but not fully redesigned.
- **Why:** Premium polish.
- **Dependencies:** Track C staging.
- **Acceptance:** Staged changes, visual regression, no big-bang replacement.

#### P2-5. Educational-value evidence pack
- **Status:** No outcome claims.
- **Why:** Competition judges ask for impact, not only features.
- **Complexity:** Low-medium.
- **Acceptance:** Before/after learning evidence from a controlled demo class, clearly
  labelled as pilot evidence.

### P3 — Optional polish

- Advanced animations/world art.
- More competition formats.
- Rich analytics exports.
- Additional languages.
- Accessibility beyond WCAG baseline.
- Performance micro-optimizations.

## 6. Recommended execution order

1. **P0-1 Live AI validation** — one controlled run, explicit budget approval.
2. **P0-2 Demo deployment/fixtures** — hosted, reproducible environment.
3. **P1-2 Mobile/accessibility** — fix core-flow blockers.
4. **P1-3 Security/RLS regression** — prove isolation.
5. **P1-5 Demo narrative** — timed, reliable story.
6. **P1-1 Arabic readiness** — scoped bilingual demo.
7. **P1-4 Onboarding recovery** — reduce demo friction.
8. **P2 Evidence pack** — educational value.
9. **P2 Agent/lesson materials** — only after competition-critical work.
10. **P2 Phase 8** — only after explicit authorization.
11. **P3 polish.**

## 7. Dependencies and blockers

### Critical blockers

- No approved budget for live AI calls; billing is cancelled and must remain so.
- No production deployment approval or active host.
- No solution yet for Arabic runtime localization.
- No systematic mobile/accessibility evidence.
- No broad cross-class security regression suite.
- Phase 8 is not authorized.

### Dependencies

- Live AI requires explicit authorization, a cost cap and a fallback plan.
- Deployment requires owner-approved hosting and secrets; no paid service without approval.
- Arabic requires a scope decision: full i18n vs curated demo path.
- Security testing requires disposable multi-class fixtures.
- Phase 8 requires D1–D8, GATE-1 and GATE-2.

## 8. Competition-readiness assessment

**Current rating: MODERATE — strong workflow, not yet a reliable live AI demonstration.**

Strengths for judges:

- real teacher/student workflow;
- teacher approval and system enforcement;
- competition integrity and settlement evidence;
- coherent visual identity.

Gaps that could lose the competition:

- mock AI outputs visibly wrong outside fractions;
- live AI never demonstrated;
- no hosted deployment;
- mobile/Arabic/accessibility unproven;
- no concise evidence of learning impact;
- “AI Agent” claim broader than the implemented one-step/mock orchestration.

## 9. Work that can proceed without Phase 8

- Live AI validation under separate budget authorization.
- Deployment/demo environment.
- Mobile/accessibility audit and fixes.
- Security/RLS regression tests.
- Arabic demo localization.
- Onboarding/recovery improvements.
- Demo script, screenshots and evidence pack.
- Lesson material design/approval work.
- Agent execution design (not implementation without approval).

Phase 8 is not a dependency for any of these.

## 10. Work deliberately deferred

- Phase 8 XP shop implementation.
- Phase 9 full integration/QA.
- Full agent runtime and multi-step autonomy.
- Uploaded lesson-material storage/extraction.
- Full Arabic translation of every string.
- Full UI/UX redesign.
- Additional competition formats and gamification.
- Paid infrastructure, APIs or subscriptions.

## Budget and billing safety

- OpenAI credit: **$6.00**, expiry **2027-12-01**.
- Billing plan: **cancelled**.
- Do not reactivate billing, enable auto-recharge, make paid API calls during this audit, or
  purchase subscriptions.
- Any future live API test requires explicit authorization, a defined purpose, a cost cap
  and a fallback. No paid call was made in this audit.

## Evidence classification

**Verified:** routes/source, package scripts, layout language, shop empty-state, mock AI
documentation, deployment guide, Phase 7 closure, phase statuses, Git state.

**Not verified:** live AI quality, hosted deployment, Arabic runtime strings, mobile and
accessibility behavior, broad RLS regression, performance under demo conditions.

**Assumption:** a short Arabic/English demo path is more valuable than translating every
string; this requires owner approval.
