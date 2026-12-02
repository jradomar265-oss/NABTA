# NABTA — Championship Readiness Assessment

**Date:** 18 November 2026 · **Assessed against:** Create AI Agents Championship (Academy + Workshop 1–3 materials in `ChampionChip Files/`)

> **Addendum (same day, after reading the official Submission Guide PDF).** The guide raises the bar from three deliverables to **four**: working prototype with live test access + pitch deck (cover, 12 content slides, closing) + **2-minute demo video embedded in deck slide 4** + **6-minute pitch video** (2-min demo + 4-min deck, face visible). It also publishes the jury weights: Real Value & Problem Validation 20%, Technical Execution & Reliability 20%, Trust, Safety & Human Oversight 15%, Innovation & Defensibility 15%, Business Viability & Scalability 20%, Pitch & Communication 10%. Portal opens 4 Dec 2026, closes 4 Jan 2027. A deck draft and the required Canvas/Agent Card answers now exist under `pitch/`.
**Method:** full inventory of the championship folder (4,881 files), all 15 Word docs, 3 PDFs, 3 videos (metadata), the Workshop 3 exemplar; plus a code audit and live-environment probe of the NABTA repo (`ui/brainly-v2`, HEAD `a75ada0`).

---

## 1. The short answer

**NABTA is a genuinely good product that is not yet a good championship entry.**

- As **software**: strong. 20 migrations, 41 RLS policies, ~26 role-checked server actions, a single server-side grading RPC, HMAC-signed AI provenance, 18 offline test suites green, polished UI. Internal audit rates it *CONDITIONALLY READY* for a scripted single-class demo.
- As a **championship submission**: incomplete. The competition asks for three things — **AI agent prototype, pitch deck, demo video** — and for NABTA only the prototype exists, and the prototype's live environment is currently broken for its newest features.

If the championship were judged today, NABTA would score well on "is this a real AI agent with real safeguards" and lose points on "show me it working", "is it one clear problem", and two of three required deliverables.

---

## 2. What the championship actually requires

From `Submission.md` / `Submission.txt` in the championship folder:

1. **AI Agent Prototype** — present your AI agent and demonstrate how it addresses a real-world challenge.
2. **Pitch Deck** — idea, problem, proposed solution, potential impact.
3. **Demo Video** — showcase how the agent works, its key features and capabilities.

The taught rubric (lessons 1–10, workshops 1–3) adds the judging lens:

| Taught idea | Where it is tested |
|---|---|
| Choose the simplest approach (label / draft / workflow / agent) | Lesson 1 |
| Brief with goal, context, limits, "done when", checks | Lessons 2–3 |
| One server-side check the app must always make | Lesson 5 |
| Secrets stay server-side; first tool read-only | Lesson 6 |
| Guide in instructions, **enforce in code** | Lesson 7 |
| Six test cases incl. hidden instruction | Lesson 8 |
| Human approval for the one irreversible action + who pays | Lesson 9 |
| Opportunity map: problem, evidence vs assumption, costs, D/A/T pitch, pilot | Lesson 10 |

**Folder content check:** of the 4,881 files, 2,866 are third-party skill libraries (`all-skills/`: Zoom SDK, Anthropic, Vercel marketing skills) and are reference material, not deliverables. The Workshop 3 pack (`lead-to-loyal-n8n.json`, `lead-to-loyal-CLAUDE.md`, motion video/storyboard) and `team-misbah-demo-*` are the **exemplars** — "Misbah assistant", a designer's quote agent (reads price list → drafts quote → nothing sent without approval, AED 49/month, EN/AR). **None of it is NABTA.** There is no NABTA pitch deck and no NABTA demo video anywhere.

---

## 3. What a judge would see (and the headline problem)

NABTA is a teacher + student classroom product: teacher creates a class → pushes a lesson → AI drafts objectives → teacher approves → AI generates a challenge → teacher publishes → student answers → **server** grades, awards XP → teacher reads analytics → proposed intervention practice. There is also a study buddy, a shop, competitions and XP leaderboards.

Two structural issues for a competition:

1. **Breadth vs the brief.** The academy rewards one sharp agent with one clear problem. NABTA is a platform. A judge will struggle to say what the *agent* is in one line unless you frame it for them.
2. **The AI is not agentic in the tool sense.** The model gets no tools; it produces validated JSON artifacts that a human approves. That is a defensible, even sophisticated, choice (Lesson 1's "simplest approach first", Lesson 7's "enforce in code") — but it must be argued explicitly, or it reads as "no agent".

---

## 4. Scorecard vs the championship rubric

| Criterion | Verdict | Evidence |
|---|---|---|
| **Goal** | 2/2 | Explicit role + task per AI surface (`src/lib/ai/prompts.ts`, analysis/companion prompts) |
| **Context** | 2/2 | Grade/subject/curriculum block, lesson text capped at 12k, approved objectives (`src/lib/education/context.ts`) |
| **Knowledge** | 2/2 | Approved sources only; grounding validators reject invented citations (`companion.ts`, `analysis.ts`) |
| **Tools** | 1/2 | Model has **no tools** by design; orchestrator is mock-only (`src/lib/ai/orchestrator.ts`) |
| **Actions** | 2/2 | AI only drafts; every publish/assign is a human teacher action |
| **Checks** | 1/2 | zod + grounding + bounded repair + `agent_runs` audit — but no live-model eval and no prompt-injection test |
| **Output** | 2/2 | Strict JSON contracts, mock/live badges, drafts, run metadata |
| **Prompt total** | **12/14** | Strong on paper; never validated against a live model |
| **Safety rules** | OK | Drafts only, approved references only, refuses instead of inventing, personal data minimised in analytics. Injection-as-data only half-implemented (lesson text + student question unfenced) |
| **Human approval** | Strong with holes | Objectives/assessment/lesson-context/intervention/competition gates all enforced server-side; **but** `unpublishAssessment` can jump a draft straight to approved, re-analysis deletes approved objectives, approve/publish never require an answer key |
| **Secrets / server checks** | Strong | Keys server-only with browser guards; every mutating action re-reads DB role; RLS is the real boundary; answer keys have no student policy |
| **Tests** | OK | `check:ai` 18 suites, `check:world`, `check:progression` 17/17, `check:analytics` 28/28, SQL harnesses for competitions/provenance; no CI, no browser E2E, runtime RLS unproven |
| **Costs / who pays** | Weak | No quotas, no rate limits, no persisted token/cost. Mock is free; live is unbounded per teacher |
| **Honest failure** | Strong | Mock always labelled, failed runs recorded, comparator refuses causal claims, `causalClaim` hard-coded false |

---

## 5. Blockers between NABTA and a good championship showing

### P0 — would break or hollow the live demo today

| # | Issue | Evidence |
|---|---|---|
| 1 | **The configured database is 6 migrations behind the code.** The dev server inlines the hosted Supabase project (`syihlkyrppoxzajjuplu`). Live probe: `competitions`, `world_locations`, `lesson_contexts`, `class_students`, `lesson_context_provenance_receipts` all return `PGRST205` (missing). Tables up to migration 0014 exist. So the competitions/leaderboards pages, the lesson-context panel and the world foundation **cannot work** in the current environment. | PostgREST probe, 18 Nov |
| 2 | **AI runs in `AI_PROVIDER=mock`.** `check:live` correctly reports "nothing to test". The mock analyser emits canned fraction objectives for any lesson and the mock challenge generator refuses non-fraction lessons — a judge demoing a Science lesson sees fractions or a refusal. | `.env.local`, `mock-analyzer.ts:119`, `challenge-mock.ts:140` |
| 3 | **No pitch deck and no NABTA demo video.** Two of the three required deliverables are absent. The demo assets in the folder are the Misbah assistant exemplar, not NABTA. | Folder inventory |
| 4 | **No production build.** `npm run build` fails inside this sandbox with `spawn EPERM` (Next's build worker cannot be forked here) — environmental, not code. But it means no `BUILD_ID`/`.next/server`, so `next start` has nothing to serve; a normal terminal must confirm it. | build-checker, `.next/diagnostics/build-diagnostics.json` |
| 5 | **Missing `LESSON_CONTEXT_PROVENANCE_SECRET`.** Lesson-context generation fails closed with "provenance signing is not configured" — correct behaviour, but the feature will error if demoed. | `DEPLOYMENT.md`, runtime config |

### P1 — a curious judge can trigger these

| # | Issue | Why it matters |
|---|---|---|
| 6 | README says the app is "Stage 1 auth + pixel art, lessons/assessments/AI not implemented" while 20 migrations and the full loop exist; it also claims the student home renders a pixel-art world, but `StudentWorld` is imported by **no route**. The code is a month ahead of its own docs, in both directions. | First impression vs reality |
| 7 | Re-analysis deletes already-approved AI objectives; `unpublishAssessment` bypasses approval; a question without an answer key is silently skipped by grading. | Undermines the "enforced in code" claim |
| 8 | `/student/buddy` "Ask a question…" composer is decorative spans with no action, and the home page links to it. | Dead primary affordance |
| 9 | Competition XP is displayed ("Winner +X XP") but never written to XP/level. | A reward that doesn't happen |
| 10 | Class join codes are 6 hex chars (2^24), unthrottled, with a "not found" oracle and no teacher approval. | Enumerable into other classes |
| 11 | 133 uncommitted files, branch never pushed, no upstream; nothing deployed. | If the laptop dies, the entry dies |

---

## 6. What "good" looks like for the championship — and NABTA's angle

The folder's own exemplar is the model: one user, one problem, one approval gate, a price, a 90-second demo. NABTA's best story is not "a learning platform". It is:

> **"The teacher's lesson-prep agent: it drafts objectives and questions from a lesson, the teacher approves, and students only ever see approved work — while the server, not the prompt, enforces every rule."**

That framing plays directly to the academy's priorities (Lesson 7 enforce-in-code, Lesson 9 approvals, Lesson 6 secrets, Lesson 8 test record) and away from NABTA's weakness (breadth, no tool-using autonomy). The competitive differentiator is real: most championship entries show a charming agent with weak guardrails; NABTA shows an ordinary-looking agent with *unusually strong* guardrails — no student policy on answer keys, grading only in SQL, mock labelled everywhere, causal claims hard-coded false.

---

## 7. Suggested 48-hour plan

**Must (P0):**
1. **Pick one database and make it current.** Either point `.env.local` at the running local stack (which already has 0015/0016/0019 and seeded data) and apply `0020`, or apply migrations `0015`–`0020` to the hosted project from `supabase/migrations/` — never `supabase/apply_all.sql` (stale at 0011).
2. **Decide the AI story.** Either make one real live call (`npm run check:live` after fixing the Gemini challenge prompt drift, which omits the `difficulty` field its validator requires) or script a fractions lesson and say "deterministic mock, chosen deliberately" on stage.
3. **Produce the two missing deliverables:** a 6–8 slide deck on the one-line story above, and a 90-second demo video (teacher analyse → approve → publish → student submit → server-graded XP → analytics).
4. **Confirm `npm run build` and `next start` in a normal terminal**, then stop both existing dev servers (they share `.next`).

**Should (P1):** rewrite README to current state and drop the world claim; preserve approved objectives on re-analysis; make keyless questions fail closed; either wire or remove the buddy composer; label competition XP honestly ("competition points, separate from your total XP").

**Nice:** add a prompt-injection test to `check:ai` (lesson text and student question fenced as data); rate-limit or teacher-approve class joins; commit and push.

---

## 8. Evidence appendix

- **Championship materials:** 15 `.docx` (10 lesson companion sheets, 3 worksheets, Workshop 1 lab + prompt sheet), 3 `.pdf`, 5 `.mp4` (2 NABTA-unrelated demos), 2 `.xlsx`, 23 `.csv` (Sandline exemplar price list/FAQ/leads), 4 `.zip` (co-founder plugin, motion-demo).
- **Code checks run:** `npm run typecheck` PASS (2.9 s) · `lint` PASS (0 errors, 25 warnings) · `build` blocked by sandbox (`spawn EPERM`) · `check:world` PASS · `check:ai` PASS (18 suites) · `check:live` skipped by design (mock).
- **Database probes:** hosted project → tables for migrations 0015–0020 missing, 0001–0014 present; local stack → 0015/0016/0019 present, 0020 missing; seeded: 1 classroom, 3 lessons, 4 profiles, 1 competition.
- **Docs reviewed:** `README.md`, `DEVELOPMENT_LOG.md` (459 lines), `docs/KNOWN_LIMITATIONS.md`, `docs/product-readiness/PRODUCT_READINESS_AUDIT.md` (self-audit, 14 P1 findings, no P0), `docs/SMOKE_TEST_REPORT.md`, `docs/DEPLOYMENT.md`, competition/provenance reports.

**Bottom line:** NABTA is better engineered than most competition entries and better protected than almost any. It is not yet *presented* like one. Fix the environment, pick the one-line story, make the deck and the video — then it is a credible, distinctive entry.
