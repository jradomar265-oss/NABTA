# NABTA — Independent Review of Design System Proposal V2

**Reviewer:** Principal Design Systems Architect / Senior Frontend Engineer (independent)
**Scope:** `docs/ui-redesign/proposal/` and the NABTA source at the time of review
**Mode:** READ-ONLY. No source, CSS, token, component, route, database or dependency change.
**Result:** V2 is directionally sound but contains **three factual errors** and **one strategic misfire**. Corrections are surgical, not structural.

---

## 1. Claim-by-claim verification

Every measurement in V2 was re-derived from the codebase.

| # | V2 claim | Verification result | Status |
|---|---|---|---|
| 1 | 73 colour tokens | `73` matches in `globals.css`; families lime(4) plant(10) forest(4) leaf(6) mint(3) water(3) gold(5) brand(10) fresh(7) amber(5) turquoise(5) canvas(1) surface(2) line(2) ink(3) danger(3) | ✅ correct |
| 2 | 172 hardcoded hex across 9 files | `172` occurrences, `9` files, with the exact per-file split V2 reported (45/34/31/21/14/9/8/7/3) | ✅ correct |
| 3 | ~121 UI vs ~51 artistic | Teacher Studio 100 + login 21 = **121 UI**; StudentWorld 31 + Hud 9 + stem 8 + renderer 3 = **51 art** | ✅ correct split |
| 4 | 24 distinct `text-[Npx]` sizes | Exactly **24** (9 → 68 px) | ✅ correct |
| 5 | "Eight global typography roles" | **Only 6 utilities exist**: `t-display, t-page, t-section, t-body, t-meta, t-micro`. `t-h1`, `t-h3`, `t-body-lg` **do not exist** — V2 presented proposed roles as existing | ❌ **inaccurate** |
| 6 | "Three existing table implementations (analytics ×2, classroom ×1)" | **One** `<table>` in the entire source (`features/teacher-analytics/components/dashboard.tsx`). The classroom table was removed in T2 Step 3 Increment B | ❌ **inaccurate** |
| 7 | Shared kit adoption is low | `<Button>` used **2×**, `<Card>` **2×**, `<LinkButton>` **0×** across 92 files; 20 raw `bg-plant-600`; 57 hand-rolled cards | ✅ correct (worse than stated) |
| 8 | 19 icons, 1.8 stroke, 4 sizes, RTL via `data-dir` | 19 glyphs confirmed; `IconSize = 16 \| 20 \| 24 \| 28`; stroke 1.8; RTL documented in the file header | ✅ correct |
| 9 | Nine icon additions each have a real call site | **Only `copy` is unambiguously justified.** `close` has **0** call sites (no dialog exists). `plus` has no add-affordance. `chevron-down` targets native `<select>`/`<summary>` which cannot host an SVG. `evidence`, `publish`, `draft`, `intervention` are real domain concepts but live **inside closed phases** | ❌ **overclaimed** |
| 10 | Eligible adoption targets: login is safe | Correct — login belongs to no closed phase. Teacher Studio is T1 and **not** eligible | ✅ correct |

**Conclusion:** the quantitative foundation is sound; the *interpretation* contains three errors.

---

## 2. Contradictions and weak decisions

### 2.1 "Premium = zero exceptions" vs. documented exceptions — **real contradiction**
V2 opens with "premium = … zero exceptions" and then defines five exception classes. Both cannot be true.
**Resolution:** the principle is *"no **unregistered** exceptions"*. Every deviation gets an entry with owner, reason, and scope. That is what the reference app actually does (its exceptions are invisible because they are owned).

### 2.2 Eight global + two specialist type roles — **partly necessary**
- Six utilities already exist; the 24 explicit sizes are the real problem.
- No new role is required to fix the sprawl. `t-data` (13 px tabular) is justified because teacher tables are dense.
- `t-world` is **not** a type role at all — the world renders on canvas.
**Correction:** keep **6 existing roles + `t-data`**, and add `t-body-lg` only if the landing page needs it. Total: **7 roles, not 10.**

### 2.3 The nine icons — **four have no honest call site**
| Icon | Real call site? | Verdict |
|---|---|---|
| `copy` | Classroom detail "Copy" join-code button | ✅ ship |
| `intervention` | Intervention panels (closed phase) | ⏸ when phase reopens |
| `publish` / `draft` | Status labels (closed phases) | ⏸ when phase reopens |
| `close` | none — no dialog/modal exists | ❌ do not add |
| `plus` | none — no add-affordance anywhere | ❌ do not add |
| `clock` | timestamps render as text, not iconography | ❌ do not add |
| `chevron-down` | native `<select>`/`<summary>`; an icon cannot be injected | ⏸ only if a custom disclosure is built |
**Correction:** **one** icon is justified today (`copy`); the rest are conditional.

### 2.4 Table extraction — **does not survive the evidence**
With a single `<table>` in the codebase, extracting a component is premature abstraction. **Defer** until a second table exists.

### 2.5 Three-language model — **sound, keep**
Global foundation + student language + teacher language + specialists correctly protects NABTA's identity and matches what the code already does (`data-surface` scoping).

### 2.6 `--art-*` tokens — **unnecessary complexity for a solo founder**
51 artistic values across 4 files do not need CSS variables: the canvas renderer cannot consume CSS variables conveniently, and the stem gradient is a single constant.
**Correction:** do **not** introduce `--art-*`. Instead, declare each art palette once as a typed constant (`WORLD_PALETTE`, `GROWTH_RAMP`) in its own module and document it. Zero runtime cost, zero token sprawl.

### 2.7 Verification ratchet — **fragile as proposed**
Counting arbitrary values across the tree breaks whenever a file is touched.
**Correction:** a **file allowlist**: the nine known files may contain hex; *any other file* with a hex literal fails. Stable, self-clearing as files are cleaned.

### 2.8 Workstream order — **D2 before D5 is a strategic misfire**
Under the protection rules, **every surface that would use the new icons is closed**. D2 therefore delivers near-zero visible improvement right now. The correct order for a solo founder near a deadline is: **documentation → verification → (visible change only where eligible) → icons when a surface reopens.**

---

## 3. Protection of approved work

| Phase | Status | Review implication |
|---|---|---|
| S1–S5, Quest Progression | Closed | Token-only edits still require separate authorisation |
| T1 Teacher Workspace | Closed | `features/teacher-studio/*` (100 hex) is **not** eligible |
| T2 Phase 1 Analytics | Closed | Table extraction there needs authorisation |
| T2 Step 3 Classroom Detail | Closed | `copy` icon would require reopening |
| F1.1 Landing | Implemented | Untouched; limitations remain future opportunities |

**No workstream in this review may touch a closed phase without a separate, explicit owner decision.**

---

## 4. Business value (solo founder, limited budget, competition deadline)

| Workstream | Visible improvement | Effort | Risk | Verdict |
|---|---|---|---|---|
| D1 Governance document | None (clarity) | ~1–2 h | Very low | **Do now** |
| D5 Verification script | None (protection) | ~1–2 h | Very low | **Do now** |
| Login tokenisation | Small but visible (login is a first-impression surface) | ~2 h | Low | **Optional, next** |
| D2 Icons | **Near zero** while surfaces are closed | 3–4 h | Low | **Defer** |
| D3 Table | None (one table, closed) | 3 h | Medium | **Defer** |
| D4 Teacher adoption | Would be visible | High | **High** | **Defer — requires reopening T1** |
| Art tokens | None | 2 h | Low | **Reject** (document instead) |

The highest product value per hour — under the protection rules — is **logging what is true** and **automating the guard**, not building universal components.

---

## 5. Corrected principles (the permanent rules)

1. **No unregistered visual deviations.** Any colour, radius, size or shadow outside the token set must have an owner-documented exception.
2. **Six type roles + `t-data`.** No new explicit `text-[Npx]` in new code; existing 24 sizes are a frozen debt to ratchet down only when a file is legitimately touched.
3. **Colour policy is categorical, not absolute.** UI colours → tokens. Canvas/art colours → typed module constants. Never inline hex in UI markup.
4. **Identity is three languages, one foundation.** Global tokens, student language (lime, soft, world), teacher language (plant, dense, data), plus specialist surfaces.
5. **Components are earned.** A shared component is built only when **two or more** live call sites exist. Today: none qualify beyond what exists.
6. **Closed means closed.** Improvements to closed surfaces are new, explicitly authorised work.
7. **Verification is a guard, not a migration.** Allowlist + fail-on-new.
8. **Premium comes from restraint, not from universality.** One accent, one radius family, one stroke weight, two elevations.

---

## 6. Corrected workstreams

### Documentation
**W1 — Design Governance Record** (no code)
- Files: new `docs/design-system.md` only.
- Deliverable: token map, colour-category table, exception register, type roles, component-earning rule.
- Approval: policy text. Complexity: **Low**.

### Infrastructure
**W2 — UI Guard Script** (no dependencies)
- Files: new `scripts/design/check_ui.mjs`.
- Rules: hex allowlist (9 files) + fail on new file with hex; radius allowlist; icon size allowlist; frozen count of `text-[Npx]`.
- Verification: passes on the current tree. Complexity: **Low**.

### Optional visible work (draft in progress, no UI change)
**W3 — Login tokenisation**
- Files: `src/app/login/page.tsx`, `src/app/login/sign-in-form.tsx` (21 hex, 2 files, no closed phase).
- Value: the login screen is the product's first impression after the landing page.
- Requires: explicit owner approval (it is a UI change). Complexity: **Low/Medium**.

### Conditional (only when a phase reopens)
**W4 — Icon `copy`** · **W5 — Icon domain set** · **W6 — Table** · **W7 — Teacher Studio tokenisation**

---

## 7. Explicitly deferred

| Item | Why deferred |
|---|---|
| Icon `close`, `plus`, `clock` | No call sites; would be invented use cases |
| Nine-icon "system" | Most call sites are inside closed phases |
| `<Table>` | One implementation exists |
| Dialog, Menu, Tooltip, Toast, RadioCard, Chart | Not justified by current call sites |
| `--art-*` tokens | Adds public API for 51 private values; constants are better |
| Teacher Studio tokenisation | Touches closed T1; high risk, no deadline value |
| Student World / Hud / stem tokenisation | Art, not UI; no visual defect observed |
| Alias removal (`brand/fresh/gold/turquoise`) | Breaking; no consumer audit; no benefit now |
| Type-scale migration | Frozen baseline + ratchet only; no bulk rewrite |
| F1.1 hero capture upgrade, OG image | Recorded as future opportunities; not to be acted on |

---

## 8. Owner decision sheet

Only decisions with real consequence:

1. **Verdict:** accept the corrections in this review (§5–§7) as V2.1 — yes/no.
2. **Build W1 (government doc) and W2 (guard script)** — small, no UI change.
3. **W3 (login tokenisation)** — approve or defer.
4. **Art colour handling:** constants in code (recommended) vs `--art-*` tokens.
5. **Alias policy:** leave all alias families untouched (recommended) vs schedule a consumer audit.
6. **Conditional work (W4–W7):** confirm none starts until a surface is reopened by a separate decision.

---

## 9. Final verdict

**APPROVE V2 WITH MINOR CORRECTIONS.**

The discovery work, the categorical colour policy, the three-language model and the protection stance are correct and should be kept. The corrections required are factual (tables, type roles, icon call sites) and strategic (order, art tokens, ratchet design) — none require re-deriving the audit.

---

*This review modified no application source, component, token, CSS, route, database or dependency. It created one document in the proposal directory.*
