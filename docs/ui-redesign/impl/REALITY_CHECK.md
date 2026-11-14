# NABTA — UI Reality Check

**Mode:** diagnostic only. No source, token, component, schema or auth changes. No commits.
**Date:** 2026-11-14 · **Evidence:** live captures in `docs/ui-redesign/impl/reality-check/` (18 screenshots, 3 widths × 6 routes).

---

## 1. Executive summary

The user is right, and the reason is not environmental. The repository, branch, commit and dev server are all exactly as expected — yet **the Brainly-inspired redesign was never actually applied to the pages**.

What was actually implemented on branch `ui/brainly-v2`:

- one new CSS utility (`surface-gradient`) applied on **2** surfaces,
- two unused/rarely-used button variants,
- a card radius change in the shared kit,
- one lime CTA and one gradient root on the landing page,
- accessibility fixes (44 px targets, contrast) that are deliberately **invisible**.

What was **not** implemented:

- the Teacher Studio was never re-themed — it still renders its own hardcoded palette (**95 hardcoded hex values vs 5 token utilities** in `src/features/teacher-studio/`),
- the student dashboard keeps the S1–S5 look; only its shell background changed,
- no page layout on any route was rebuilt to the approved board.

The approved visual board (`docs/ui-redesign/proposal/board/v2/design-board.html`) exists as **static HTML reference only**. It was never translated into page components. That is the gap the user is seeing.

**Verdict on the previous "UI implementation CLOSED" report: it was wrong to call it a redesign.** It was a foundations + accessibility pass plus two cosmetic surface tweaks.

---

## 2. Actual repository, branch, commit

| Fact | Value |
|---|---|
| Repository | `C:\Users\gamex\Documents\ChatGPT\Ai Teacher Agent` |
| Branch | `ui/brainly-v2` ✅ expected |
| HEAD | `c508013` ✅ expected |
| `c508013` present in branch | yes (`git branch --contains`) |
| Working tree | 13 changed paths — pre-existing (`package.json`, docs) + new audit docs; **no source edits by this phase** |

Recent history confirms the commits exist: `c508013`, `1f852f5`, `9ccee7b`, `21c1663`, `a94fb4b`.

---

## 3. Running server verification

| Check | Result |
|---|---|
| Port 3000 listener | pid **23556**, started 2026-11-14 12:24 |
| Command line | `next\dist\server\lib\start-server.js` under `…\Ai Teacher Agent\node_modules` |
| Started from this repo | **yes** — path is the audited repository |
| Next dev process | pid 64240, `next dev --webpack` |
| Second app server | none (port 8080 is a separate `httpd`, unrelated) |
| Stale `.next` risk | ruled out — server was started after the last commit; pages render current code (verified: `surface-gradient` class present on `/student` and `/`) |

**Conclusion:** the browser is showing the correct application. The absence of visual change is not a caching, branch or server problem.

---

## 4. Design-system implementation audit

Measured across source (hex literals vs semantic token utilities):

| Area | Files | Hardcoded hex | Token utilities | Assessment |
|---|---|---|---|---|
| `src/features/teacher-studio` | 3 | **95** | **5** | ❌ **own palette** |
| `src/app/teacher` | 9 | 0 | 56 | ✅ token-based |
| `src/features/teacher-classroom` | 5 | 0 | 46 | ✅ token-based |
| `src/features/teacher-analytics` | 1 | 0 | 61 | ✅ token-based |
| `src/app/student` | 5 | 0 | 56 | ✅ token-based |
| `src/features/landing` | 10 | 0 | 82 | ✅ token-based |
| `src/components/ui` | 2 | 0 | 48 | ✅ token-based |

**The newly added design-system surface is barely used:**

| Utility / variant added in B1 | Uses |
|---|---|
| `.surface-gradient` | **2** (`/student` shell, `/` root) |
| `.radius-card` | **0** |
| `Button variant="lime"` | **0** |
| `Button variant="soft"` | **0** |
| `buttonClasses(..., "pill")` | 3 (internal definitions only) |

Shared-kit adoption is also partial: `src/app/teacher/page.tsx` imports the UI kit, but **`/teacher/classrooms/[id]` and `/teacher/analytics` do not** — they style their own cards and buttons.

---

## 5. Page-by-page status

| Route | Status | Evidence |
|---|---|---|
| `/` landing | **PARTIALLY IMPLEMENTED** | gradient root + lime pill CTA applied; layout, hero composition, product shot and section rhythm are the old F1.1 structure — not the approved board |
| `/login` | **NOT IMPLEMENTED** | untouched pre-system form; no lime identity, no gradient, no new card language |
| `/student` | **PARTIALLY IMPLEMENTED** | gradient shell + pastel tile plates + contrast; hero, layout and section order are the S1–S5 design |
| `/student/quest/[id]` | **NOT IMPLEMENTED** | no redesign applied at all |
| `/teacher` | **PARTIALLY IMPLEMENTED** | neutral canvas + plant buttons (old T1 look); no lime identity |
| `/teacher/classrooms/[id]` | **NOT IMPLEMENTED** | no redesign; does not even use the shared UI kit |
| `/teacher/analytics` | **NOT IMPLEMENTED** | same |

---

## 6. Student visual audit

- Background: soft gradient introduced (`surface-gradient`) — visible but subtle.
- Hero: lime band with white pill CTA — this is **S1–S5 design**, not new.
- Tiles: pastel plates (mint / water / gold) — new, but small.
- Typography/cards/radii: unchanged from S1–S5.
- Pixel-art path: present as a contained feature, untouched. ✅
- Net visible delta for a returning user: **a pale green page wash and slightly warmer tile icons.**

## 7. Teacher visual audit

- Canvas: `bg-canvas` flat neutral; **no lime**.
- Sidebar: white with `plant-50` active state (old T1 identity).
- Buttons: plant-green (`#227a55` via tokens) — correct NABTA green but not the lime accent.
- Cards: white, 16 px radius, hairline border — old T1 styling.
- Studio panels (`LessonObjectivesPanel`, `AssessmentPanel`, `QuestionEditor`): **fully hardcoded palette** (`#1f674a`, `#dce4d8`, `#edf3e9`, `#fdf1e3`, `#e8f0fb` …) — they are visually from a different product.
- Net visible delta: **none**. This is what the user is seeing.

## 8. Teacher theme-alignment audit

| Element | Required (shared NABTA identity) | Actual | Gap |
|---|---|---|---|
| Page background | soft green/lime stage | flat `#fbfaf6` | ❌ |
| Sidebar | lime accent for active item | `plant-50` tint | ⚠️ partial |
| Primary buttons | lime accent system | plant green | ⚠️ partial |
| Secondary buttons | soft neutral | bordered neutral | ⚠️ partial |
| Cards | elevated white, 16–24 px, soft shadow | white, 16 px, soft shadow | ✅ close |
| Studio panels | tokens | **95 hex** | ❌ |
| Inputs/selects | token input style | mixed, hardcoded borders (`#d5dfd4`) | ❌ |
| Badges | token status palette | mixed hex statuses | ⚠️ |
| Empty/loading/error | shared patterns | ad-hoc | ❌ |

---

## 9. Reference vs live comparison

| Page | Approved reference | Actual | Severity |
|---|---|---|---|
| Landing | gradient stage, floating product card, lime pill CTAs, pastel pillars | gradient + lime CTA only; F1.1 layout | **P1** |
| Student home | card-dense EdTech with avatar header, lime hero, pastel tiles, companion | S1–S5 layout with new wash | **P1** |
| Teacher studio | same lime/green identity, professional density | neutral old T1 workspace + 95-hex panels | **P0 (for this brief)** |

---

## 10. Fresh screenshot index

`docs/ui-redesign/impl/reality-check/` — 18 files, 390/768/1440:

`01-landing/` · `02-login/` · `03-student-home/` · `04-student-quest/` (real assignment id) · `05-teacher-studio/` · `07-teacher-analytics/`

**Not captured:** `/teacher/classrooms/[id]` — the teacher page exposes no classroom link in its rendered DOM at this data state (`class: none found`). BLOCKED by navigation, not by auth.

---

## 11. Exact root cause

**Primary cause — the redesign was never implemented at page level.** The B1–B5 programme added utilities and variants, but no page was rebuilt against the approved board. Measured proof: the new utilities are used 2 times, 0 times and 0 times.

**Contributing factor 1 — Teacher Studio bypasses the design system.** 95 hardcoded hex values in three components means no token change — including this entire programme — can ever reach the teacher panels.

**Contributing factor 2 — partial shared-kit adoption.** Two of three teacher routes do not import the UI kit, so shared component changes cannot propagate.

**Contributing factor 3 — the "CLOSED" report described intent, not rendered outcome.** It verified builds, checks and contrast, none of which prove visual change.

**Ruled out:** wrong branch, wrong repo, wrong server, stale `.next`, browser cache.

---

## 12. Confirmed defects and severity

| ID | Severity | Defect |
|---|---|---|
| RC-01 | **P0 (brief)** | Teacher Studio does not use the approved NABTA theme at all |
| RC-02 | P1 | Approved board never translated into page components (all routes) |
| RC-03 | P1 | `Button variant="lime"/"soft"`, `.radius-card`, pill geometry unused — dead design-system surface |
| RC-04 | P1 | `/login`, `/student/quest/[id]`, teacher classroom, teacher analytics untouched |
| RC-05 | P2 | Two teacher routes bypass the shared UI kit |
| RC-06 | P2 | 95 hardcoded hex values in teacher-studio block token propagation |
| RC-07 | P3 | Previous readiness/closure reports overstated visual completion |

---

## 13. Recommended corrective plan

See [`UI_ALIGNMENT_ROADMAP.md`](./UI_ALIGNMENT_ROADMAP.md). Sequence: **B1** tokenise the three studio panels (removes the 95-hex blocker), **B2** teacher theme alignment, **B3** student consistency, **B4** landing/login, **B5** visual QA against the board.

**No implementation has begun. Awaiting authorization.**
