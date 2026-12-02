# NABTA — Student Experience: Phase Status & S3 Handoff

**Scope:** S1–S3 of the student-experience redesign. All three phases are APPROVED / CLOSED.
**Written:** 2026-11-10
**Authority:** S1, S2 and S3 were approved by the project owner. S3 was approved on 2026-11-10.

---

## Phase status

| Phase | Scope | Status |
|---|---|---|
| **S1** | Student shell & navigation | **APPROVED / CLOSED** (owner) |
| **S2** | Student Home | **APPROVED / CLOSED** (owner) |
| **S3** | Quest page & AI Study Buddy | **APPROVED / CLOSED** (owner, 2026-11-10) |

S3 approval belongs exclusively to the project owner and was granted on
2026-11-10. This document records an approval already given; it does not itself
constitute approval. No phase beyond S3 has been designed, started or authorised.

---

## S3 — implemented and verified

| Item | Evidence |
|---|---|
| **Safe Companion Markdown rendering** — answers render through `LessonText` (`lesson-text.tsx`), a dependency-free React renderer. No `dangerouslySetInnerHTML`. | Measured in the live page: **0** literal `**`, **2** `<strong>` inside `#ask`. Before/after: `docs/ui-redesign/s3/compare-390-before-after.png` |
| **Progress / completion styling** — the two existing binary states (`studied`, `challengeSubmitted`) render as chips; no new metric introduced. | Visible at 1024 and 1440 in `docs/ui-redesign/s3/quest-1024.png`, `quest-1440.png` |
| **Sticky rail correction** — `overflow-x-hidden` → `overflow-x-clip` on the shell root. The hidden value created a scroll container that silently disabled `position: sticky` on the objectives/progress rail. | Before: rail at `top: -6037`. After: `top: 24`, `stuck: true`, at `scrollY: 6238`. |
| **Four-viewport inspection of the Quest page** | 390 / 768 / 1024 / 1440 all opened and reviewed — `docs/ui-redesign/s3/quest-{390,768,1024,1440}.png` |
| **Student Home regression review** after the shell change | No overflow, no clipping, no console errors, rail/bar correct at every breakpoint. **Zero source changes were needed.** `docs/ui-redesign/s3/home-regression/` |
| **Headline hierarchy** (owner-directed, after the S3 review) — "What are we growing today?" is now the page's dominant object. | 36 / 54 / 62 px across widths, two lines at every width, no overflow. |
| **Functional regression** — Home → Quest, lesson structured rendering, Companion submission and history, refusal bubbles, tab-bar Ask, direct `#ask` deep link | All executed and passing. Deep link measured `scrollY 6238`, target `top 24`. |

### Implemented but NOT visually verified

**Assessment question containers.** The question blocks gained a numbered badge,
larger prompt type and row separators. The markup is code-reviewed and compiles,
but **no unsubmitted assessment exists for the test account**, so the form has
never been rendered for inspection. Answer names, `required` attributes, option
order and question order were preserved by inspection of the diff only.

---

## Known limitations (do not remove)

1. **Question-container styling is not visually verified** — requires an
   assessment that is published but not yet submitted.
2. **Learn / Profile anchor testing was inconclusive** — both clicks reported
   `scrollY 619` because the page reaches its scroll boundary, so the two landing
   positions could not be distinguished from each other.
3. **Assessment selection, grading and XP verification remain
   BLOCKED — NOT EXECUTED.** The classroom isolation gate failed: the sole member
   of the Fractions classroom could not be confirmed as `student@test.com`, and
   that classroom's analytics (`5/5 correct across 5 objectives`) do not match the
   test account's visible activity. This needs a separate **Data Integrity Audit**.
4. **Zero database writes** were made at any point in S1–S3.
5. **Project checks passed in the S3 completion pass and again after the
   headline change**, but they were **not rerun during the final Home regression
   review** (that review changed no source files).

---

## Project checks

| Check | Result | When |
|---|---|---|
| `npx tsc --noEmit` | ✅ pass | completion pass + after headline change |
| `npm run lint` | ✅ pass | completion pass + after headline change |
| `npm run build` | ✅ compiled | completion pass + after headline change |
| `npm run check:world` | ✅ PASSED | completion pass + after headline change |
| `npm run check:ai` | ✅ 6/6 | completion pass + after headline change |

`check:smoke` and `check:live` were **not** run (the former needs a server on
:3001, the latter needs a live AI provider key).

---

## Boundaries observed

No changes to `supabase/**`, `src/app/actions/**`, `src/lib/**`, `proxy.ts`,
authentication, RLS, AI prompts or provider configuration, grading, XP or
intervention logic. No new dependencies, paid assets or routes. Nothing committed
or pushed.

---

## Handoff to the next phase

Nothing further is in progress. **S4 has not been designed or started.** The next
phase must be proposed separately and requires explicit owner approval before any
work begins.

Suggested candidates, for the owner to choose between — none of these is
authorised:

1. **Assessment / XP end-to-end verification**, once a classroom exists whose sole
   member is provably the test account. This is the only way to close S3's last
   unverified claim.
2. **Markdown / lesson-content decision** — the store still renders lesson bodies
   through the in-house renderer; a fuller renderer was never approved.
3. **Teacher workspace** and **landing page** redesign — both explicitly out of
   scope until the student experience is signed off.

### Reusable references

- Design system: `docs/design/stage-a-preview.html`
- Reference comparison: `docs/ui-redesign/s2/compare-390.png`
- S3 evidence: `docs/ui-redesign/s3/`
- Project-wide MVP limitations: `docs/KNOWN_LIMITATIONS.md` (separate, broader scope)
