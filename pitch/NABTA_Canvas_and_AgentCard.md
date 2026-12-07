# NABTA — AI Agent Business Canvas & Agent Card

> **Outdated (7 Dec 2026).** Do not copy from this draft. The current answers for all 48 canvas questions and the 13 Agent Card prompts are in `pitch/submission/index.html` (published as the "NABTA Submission Pack" artifact). They include the four teacher interviews of 5–6 December 2026 and the per-student plans. This draft predates both.

**Purpose:** the Create AI Agents Championship submission portal asks for answers built on the 12-section **AI Agent Business Canvas** (48 questions) and the 13-prompt **Agent Card**. This document answers both for NABTA so the portal can be filled in one sitting.
**Version:** draft 1 · 18 Nov 2026 · companion to `NABTA_Pitch_Deck_v1.pptx`

**Label key** (keep these labels in the portal answers — the guide rewards separating facts from forecasts):
- **D** = demonstrated in the prototype or measured in our own tests
- **A** = assumption, not yet validated
- **T** = target, to be measured
- **☐** = evidence still missing (do this before submission)

---

## Part 1 — AI Agent Business Canvas (12 sections)

### 1. Problem
- **What specific problem does your agent solve?** Teachers must turn an existing lesson into objectives, questions and follow-up evidence — by hand, every week. **D** (the workflow exists in the product) · **A** (that the time cost matters enough to pay for).
- **Who experiences it, and how often?** Grade 6–12 subject teachers, weekly; Heads of Curriculum when they need evidence of progress. **A**
- **What does this problem cost in time or money?** Estimated 30–45 minutes of preparation per lesson. At a loaded teacher cost of AED 60/hour that is ~AED 30–45 per lesson, or roughly AED 1,200 per teacher per school year at 30 lessons. **A** — ☐ time 5 teachers to replace this estimate.
- **What evidence confirms the problem exists?** Currently only workflow inference and internal design review — **no teacher evidence yet**. ☐ 5 interviews by 20 Dec 2026.

### 2. Market Opportunity
- **How large is the addressable market?** ~700 UAE private schools serving ~1.1M students (KHDA/ADEK/SPEA/MOE consolidated 2024–25). **D** (sourced).
- **What evidence shows demand for the solution?** None yet beyond the structural argument (AI policy pressure + inspection evidence). **A**
- **TAM / SAM / SOM?** TAM ≈ AED 12.6M/yr (700 schools × AED 18k) · SAM ≈ AED 7.6M/yr (~420 British/IB/American schools in Dubai + Abu Dhabi) · SOM (3 yrs) 30 schools ≈ AED 540k ARR. All **A/T** — bottom-up, no forecast.
- **Which segment first?** Dubai and Abu Dhabi British/IB/American secondary schools with an active Head of Digital Learning. **A**

### 3. Solution
- **What task does the agent complete end to end?** From a saved lesson: draft objectives with evidence quotes → teacher approval → objective-linked challenge questions → publish → student answers → server grading → per-objective evidence → optional class practice draft. **D** (built; mock provider only).
- **Why an agent and not an app/chatbot?** It must decide which lesson content supports which objective, choose a difficulty mix, and refuse when grounding is missing — not retrieve fixed content. **D/A**
- **What triggers it, what result?** Trigger: teacher saves a lesson and presses Analyse. Result: a reviewable draft set that cannot reach students until approved. **D**
- **What already works in the prototype?** Teacher studio, lesson analysis, objective approval, challenge generation + edit + publish, student quest + submission, server grading, XP once, analytics, competitions. **D** — ☐ demo environment must be current first (see §13 notes).

### 4. Current Solutions
- **How do users solve this today?** Shared drives, hand-written worksheets, textbook question banks, and ad-hoc ChatGPT prompts. **A**
- **What tools/processes/workarounds exist?** LMS question banks (Classroom/Moodle), quiz generators (Quizizz, Kahoot), generic AI assistants. **D** (public features)
- **Where do they fall short?** They generate, but do not produce an approval record, do not hide answer keys by policy, and rarely return per-objective evidence. **D** (design review) / **A** (which gap users care about most).
- **What would make users switch?** One visible, auditable approval trail plus a time saving they can feel in the first week. **A**

### 5. Target Audience
- **Who benefits directly?** Students (grades 6–12) and their teachers. **D**
- **Who uses it, who pays?** Teachers and students use it; the school (or school group) pays. **D** — the split is explicit in the architecture (roles).
- **Which industries/communities?** UAE private K-12 education; later GCC private schools and tutoring centres. **A**
- **How will you reach the first users?** Founder-led outreach to named Heads of Curriculum, plus one group pilot campus. **T**

### 6. Ideal Customer Persona
- **Describe the ideal user and their daily tasks.** Ms. Layla, Grade 8 science teacher, 4 classes, ~110 students, 6–8 hours of preparation per week, marks in a spreadsheet. **A** (composite persona, to be replaced by a real interview).
- **What frustrations or constraints?** Time, inspection pressure, and no way to prove what the class actually misunderstood. **A**
- **How frequently would they use it?** 2–4 lessons per week. **T**
- **What proof do you have from real users?** None yet. ☐

### 7. Key Differentiators
- **What makes this hard to replace?** The approval + evidence layer is policy and schema, not prompt copy: RLS, answer keys with no student policy, one `SECURITY DEFINER` grading function, append-only audit. **D**
- **What unique data/workflow/capability helps?** Lesson-to-objective grounding with evidence quotes; teacher approval state that students cannot bypass. **D**
- **How is it better than alternatives?** Measurable: content cannot reach students unapproved; answer keys are unreadable even if the UI is bypassed. **D**
- **How will you demonstrate measurable value?** Minutes saved per lesson, edits per draft, share of drafts accepted unchanged, per-objective accuracy movement. **T**

### 8. Competitors
- **Direct competitors?** AI quiz/lesson generators sold to schools. **A** — ☐ name 2–3 with pricing before submitting.
- **Indirect competitors?** LMS question banks, textbook platforms, generic AI assistants, and "do nothing". **D**
- **How do features, costs and outcomes compare?** See deck slide 8 matrix (● / ~ / ✕). **D** for the capability table; **A** for competitor pricing.
- **What is your sustainable edge?** The accountability record inside the school, plus local curriculum/Arabic coverage — not the model. **A**

### 9. Go-to-Market Plan
- **How will you acquire the first customers?** Named-account outreach (20 schools), teacher interviews, one paid pilot (AED 6k), one group pilot campus. **T**
- **Which channels/partnerships?** Direct to Heads of Curriculum/Digital Learning; teacher subject communities; GESS Dubai; EdTech resellers already selling into KHDA schools. **A**
- **6–12 month launch plan?** Dec 2026 demo-ready → Jan 2027 first pilot → Mar 2027 3 schools → May 2027 finale-ready. **T**
- **How will you measure adoption and retention?** Weekly active teachers and lessons prepared per teacher per week — not seats sold. **T**

### 10. Commercial Model
- **Who pays, for what unit, at what price?** The school; annual per-school licence (Starter AED 6,000 up to 15 teachers; School AED 18,000 unlimited campus; Group from AED 60,000); per-teacher add-on AED 250. All **A** — none charged yet.
- **What does one completed task cost?** Model ≈ USD 0.001–0.004 per analysis (12k-char lesson), one bounded repair worst case, hosting <USD 0.001; plus ~2 minutes of teacher review (≈ AED 2) — the largest line. **A** — ☐ meter real token use.
- **How do usage and volume affect margin?** Agent cost is near-linear but tiny; human review dominates, and that is the customer's own time. Margin improves with school-wide adoption. **A**
- **How will you fund or sustain it?** Pre-seed (USD 60–90k for 9 months) or founder-funded; pilot fees offset hosting. **T**

### 11. Operational & Agent Model
- **Which models, tools and data?** Server-only provider key (OpenAI-compatible endpoint; Gemini adapter exists), zod-validated JSON, Supabase Postgres with RLS. **D**
- **Workflow and approval points?** Save lesson → analyse → draft objectives → teacher approves → generate → teacher publishes → student submits → server grades. **D**
- **How are user data and access protected?** RLS scoped to class membership; no student policy on answer keys; server-side grading; API keys never in the browser. **D**
- **What tests, failures and retests prove reliability?** 18 automated AI/logic suites and SQL assertion harnesses on the schema; one real RLS failure found (students could read zero lessons), fixed with a regression test. **D** — ☐ live-model accuracy is not measured.

### 12. Key Partners & Scale
- **Which partners/platforms are essential?** A school group pilot sponsor; an education advisor with KHDA/ADEK inspection experience; model provider; Supabase hosting. **A**
- **What dependencies and risks could block growth?** Student-data/guardian-consent compliance, provider price/behaviour changes, school procurement cycles, Arabic localisation. **A**
- **How will you handle more users?** Stateless Next.js server actions + Postgres; per-school tenancy already modelled; rate limits and quotas to add. **D** (architecture) / **T** (load).
- **What resources and milestones come next?** The four dated milestones in deck slide 11. **T**

---

## Part 2 — AI Agent Card (13 prompts)

| # | Prompt | NABTA answer |
|---|---|---|
| 1 | **Defined task** | Turn a saved lesson into approved learning objectives, then objective-linked challenge questions, then per-objective evidence for the teacher. |
| 2 | **Trigger** | A teacher saves a lesson and presses "Analyse"; later, a separate press to generate, approve and publish. |
| 3 | **Workflow** | 1) read lesson + class grade/subject/curriculum → 2) draft 3–6 objectives, each with an evidence quote → 3) teacher edits/approves → 4) generate questions tied to approved objective ids → 5) teacher edits/approves/publishes → 6) student answers on the quest page → 7) server grades against answer keys → 8) XP once + evidence per objective → 9) optional draft practice for the class. |
| 4 | **Tools and integrations** | No model tools. The model returns structured JSON only; the server holds all capabilities (DB reads/writes, grading RPC). Optional provider: any OpenAI-compatible endpoint; Gemini adapter available. |
| 5 | **Data sources** | Lesson text (≤12,000 chars), class grade/subject/curriculum, approved objectives, approved lesson context, student answers (for analysis). Never the answer key, never another class's rows. |
| 6 | **Shape** | One teacher-facing agent with four capabilities: analyse lesson, generate challenge, coach the student (grounded Q&A), interpret class evidence. No autonomous sub-agents; an orchestrator exists but is mock-only and cannot approve or publish. |
| 7 | **Human approval points** | • Approve objectives (single/bulk) • Approve challenge set → publish • Approve and assign practice/follow-up • Approve competition results and marks. Nothing AI-generated reaches a student without one of these. |
| 8 | **When unsure or it fails** | No approved objective → generation refused. Lesson too short to ground → asks for more text. Model output unusable after one bounded repair → nothing saved, run recorded as failed and shown to the teacher. Missing provenance secret → fails closed with an explicit message. |
| 9 | **Data handling** | Supabase Postgres with row-level security scoped to class membership; answer keys have no student policy at all; grading happens in a `SECURITY DEFINER` function; keys stay server-side; analytics AI receives aggregates only, no student names or ids. |
| 10 | **Cost per task** | Estimated USD 0.003–0.01 per lesson analysis including one retry and amortised hosting; ~2 minutes of teacher review (≈ AED 2) is the dominant cost. Not yet metered in the app. |
| 11 | **Built and planned** | **Built:** teacher studio, lesson analysis → objectives → approval → challenge → publish, student quest + submit, server grading, XP/levels/achievements, teacher analytics, interventions draft/approve/assign, competitions + leaderboards, lesson-context provenance. **Planned:** live-provider validation, per-student targeting, Arabic runtime, billing/onboarding, deployment. |
| 12 | **Limitations** | Live-model quality unmeasured (mock is the default provider); mock only handles fraction content for challenge generation; no per-student intervention targeting; no Arabic strings; not deployed — judges need a controlled demo; no cost/rate metering yet. |
| 13 | **Links** | ☐ Put the working demo link, test credentials and the unlisted demo video here. Must stay live until the end of the Championship. |

---

## Part 3 — What the guide changes vs. the earlier plan

The official Submission Guide (not the short `Submission.md` in the workshop folder) requires **four** components, not three:

| # | Component | Status for NABTA |
|---|---|---|
| 1 | Working AI Agent Prototype + test access until the Championship ends | Built. ☐ Demo DB is 6 migrations behind the code; AI is `mock`; nothing is deployed. |
| 2 | Pitch Deck (12 content slides + cover + closing) | **Draft prepared** — `NABTA_Pitch_Deck_v1.pptx`, speaker notes included. |
| 3 | Demo Video ≤2 min, embedded in deck **slide 4**, face visible, English 1080p, unlisted link | ☐ Not recorded. Storyboard is on slide 4 of the deck. |
| 4 | Pitch Video ≤6 min = 2-min demo + 4-min deck walkthrough, face visible, unlisted link | ☐ Not recorded. |

**Jury weights** — and where NABTA stands today:

| Weight | Criterion | NABTA now |
|---|---|---|
| 20% | Real Value & Problem Validation | **Weak** — no teacher interviews, no pilot, no demand evidence. Highest-value fix before 4 Jan. |
| 20% | Technical Execution & Reliability | **Strong on paper** — 18 test suites, SQL harnesses; but demo env broken and live model unverified. |
| 15% | Trust, Safety & Human Oversight | **Strongest** — approval enforced in policy/schema, not prompts. Needs one slide of hard evidence. |
| 15% | Innovation & Defensibility | **Moderate** — provenance receipts, comparability guard, causal-claim refusal. |
| 20% | Business Viability & Scalability | **Weakest** — pricing and market are assumptions; no cost metering, no billing. |
| 10% | Pitch & Communication | **Now covered by this deck** — needs the two videos. |

**Deadlines:** portal opens **4 Dec 2026**; submission closes **4 Jan 2027**; semi-finalists end of Jan; semi-final pitch days **March 2027**; Grand Finale **Dubai, 6 May 2027**.
