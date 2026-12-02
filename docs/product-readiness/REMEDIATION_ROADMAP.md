# NABTA — Remediation Roadmap

Derived from [`PRODUCT_READINESS_AUDIT.md`](./PRODUCT_READINESS_AUDIT.md) and the specialist reports in `_findings/`.
Effort is engineering effort for one developer with AI assistance. **No item here is approved for implementation.**

---

## 1. Critical fixes (must land before any pilot)

| # | Fix | Why | Evidence | Effort | Verification |
|---|---|---|---|---|---|
| C1 | **Name students in teacher views** — add a class-scoped teacher SELECT policy on `profiles` (teacher of the classroom may read display_name/avatar of members) | Analytics and rosters currently show "Student" for every row; the evidence product cannot identify who needs help | T-01; `0001:18-21`; `analytics/page.tsx:69-74` | 0.5 d | RLS test: teacher A reads members of own class, 0 rows of other class; analytics shows names |
| C2 | **Scope evidence to the classroom** — filter `student_answers` → submissions → assignments by `classroom_id` in analysis and analytics queries | One lesson assigned to two classes mixes their students' evidence | T-02; `classrooms/[id]/page.tsx:67-113`; `analysis.ts:85-111` | 1 d | Two classes, same lesson, different answers → each class sees only its own counts |
| C3 | **Wire the real comparability guard** — import `lib/learning/comparability.ts` where movement is claimed, or remove movement claims | Product documents "not directly comparable" while UI says "moved up" | T-07; `comparability.ts:102` never imported | 0.5 d | Unit test: differing counts/difficulty/distinctness ⇒ "not comparable" |
| C4 | **Make regeneration non-destructive** — soft-delete questions or block regeneration once submissions exist; warn in UI | One click destroys graded evidence while keeping stale scores | T-09/BE-02; `assessments.ts:163`; `0006:25` | 1–2 d | Submit as student, regenerate, answers still present or action refused |
| C5 | **Make re-analysis non-destructive** — preserve approved objectives, or require explicit confirmation that nulls links | Destroys approved AI work and question→objective links | T-08; `lesson-objectives.ts:116-138` | 1 d | Re-analyse an approved lesson; objectives and links intact |
| C6 | **Harden join codes (BE-01)** — ≥10 chars base32, rate-limit attempts, remove the distinct not-found oracle, optional teacher approval | 24-bit codes + unthrottled `SECURITY DEFINER` RPC ⇒ unauthorized enrollment, content access, analytics poisoning | BE-01; `0002:15,153-163` | 1 d | 10k wrong guesses rate-limited; non-member sees 0 rows of a foreign class |

**Band total ≈ 5–6 days.** C1–C3 restore truthfulness of the evidence surfaces; C4–C6 remove data-destruction and enrollment risk.

---

## 2. Core MVP completion

| # | Item | Evidence | Effort |
|---|---|---|---|
| M1 | Practice/follow-up scoped per **class + objective**, not per lesson; add ordering gate (practice before follow-up) | T-04, T-05; `0009:14-15` | 2 d |
| M2 | Assessment-kind awareness in studio: approve/publish the specific assessment, not "the lesson card" | T-06; `teacher/page.tsx:56-58,94-102` | 1 d |
| M3 | Intervention question review screen before publishing | T-10; `interventions.ts:231-248` | 1 d |
| M4 | Close the unpublish→approved bypass | T-13; `assessments.ts:336-351` | 0.5 d |
| M5 | Grade keyless questions explicitly (fail fast or mark unscored) and block approval when keys are incomplete | BE-03; `0006:186,199-204` | 1 d |
| M6 | XP: award per challenge kind, correct reason strings, no XP for ungraded practice | BE-05; `0006:42,245` | 1 d |
| M7 | Fix onboarding "Stone" enum mismatch | BE-12 | 0.5 h |
| M8 | Delete or regenerate stale `supabase/apply_all.sql` | BE-11 | 0.5 h |

**Band total ≈ 7–8 days.**

---

## 3. Reliability and security improvements

| # | Item | Evidence | Effort |
|---|---|---|---|
| R1 | Make `companion_messages` server-written only; teacher oversight transcript becomes tamper-evident | BE-10; `0008:54-62` | 1 d |
| R2 | Retake path: enforce attempt limits server-side; stop exposing the full key after attempt 1 | BE (P2) | 1 d |
| R3 | Separate challenge / practice / follow-up evidence in analysis (no blended fact sheets) | T-02 adjacent | 1 d |
| R4 | Add authenticated E2E coverage: sign-in → submit → grade → XP → analytics (the current gap) | QA §coverage | 2–3 d |
| R5 | Run the never-executed manual matrix (TEST_REPORT §C generate→approve→publish, §I authz) | QA | 1 d |
| R6 | Add `check:smoke` service-role prerequisites to CI secrets so the 9 blocked assertions run | QA | 0.5 d |
| R7 | Student and QA specialist audits to complete the audit's two missing dimensions | this audit | 1 d |

**Band total ≈ 7–9 days.**

---

## 4. Competition demonstration preparation

| # | Item | Purpose | Effort |
|---|---|---|---|
| D1 | Freeze a **demo dataset**: one class, one lesson, one student, one approved challenge, one graded submission | Prevents the pitch from touching a destructive or contaminated path | 0.5 d |
| D2 | Script the narrative order: teacher creates → AI proposes → teacher approves → student learns → evidence → intervention | Keeps the demo on verified surfaces | 0.5 d |
| D3 | Known-limitations slide: mock AI provider, single-class scope, unverified live model | Honesty under judging | 0.5 d |
| D4 | Guard the risky controls during demo (disable regenerate/re-analyse in demo build, or hide behind a flag) | Removes the two click-to-destroy actions from the room | 0.5 d |

---

## 5. Post-MVP improvements

- Multi-grade / multi-subject curriculum architecture (currently lesson-scoped, not curriculum-scoped).
- Achievements engine with real targets (missing targets were correctly not invented in the UI).
- Level thresholds and streak mechanics **only if** the data model defines them.
- Teacher-facing companion transcript viewer (policy exists, UI does not).
- Performance: index policy subqueries; measure analytics with realistic class sizes.
- Backup/restore verification for the evidence tables.

---

## Sequencing

```
Week 1   C1 C2 C3 C6           (truth + safety on existing surfaces)
Week 2   C4 C5 M5 M6 M7 M8     (stop data loss, correct grading/XP)
Week 3   M1 M2 M3 M4           (complete the intervention and approval model)
Week 4   R1 R2 R3 D1–D4        (security polish + demo hardening)
Later    R4–R7, post-MVP
```

**Minimum to move the readiness verdict from CONDITIONALLY READY to READY FOR MVP DEMONSTRATION:** C1, C2, C3, C4, C5, C6 (band 1) plus D1–D4.
