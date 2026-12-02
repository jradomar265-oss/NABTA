# NABTA — Board v2 QA & Accessibility Checklist

**Author:** QA & Accessibility Specialist (independent)
**Scope of this document:** the check plan for `docs/ui-redesign/proposal/board/v2/design-board.html`.
**Status:** Phase 1 — checklist written before the merged board exists. Verdicts live in `qa-report.md` (Phase 2).
**Constraint:** QA reads only; QA writes only `qa-checklist.md` and `qa-report.md`. No source, token, CSS, dependency, DB or commit change is made by QA.

---

## 0. How this checklist is used

### 0.1 Evidence grades — every verdict must name one

| Tag | Meaning | What counts |
|---|---|---|
| **M — measured** | A value read back from the rendered board or computed by formula | `getBoundingClientRect()` / `getComputedStyle()` from a headless render at a stated width, or WCAG 2.1 relative-luminance contrast arithmetic on two declared hex values |
| **V — visually inspected** | A rendered capture was looked at | PNG at a stated width, produced from the board file itself |
| **C — code-inspected** | Read from the board's HTML/CSS or from the NABTA source | exact file + line reference |
| **D — document/fact** | A statement in a proposal doc cross-checked against verified source | proposal line + source file:line |

**Prohibited:** "PASS because it looks right", "PASS (by inspection)" without a stated artefact, or any PASS whose evidence column cannot be reproduced by a third party. If a check was not performed, the verdict is **NOT VERIFIED** — never PASS.

### 0.2 Verdict scale

| Verdict | Requires |
|---|---|
| **PASS** | The binary condition was observed true, with grade M/V/C/D evidence cited. |
| **FAIL** | The binary condition was observed false, with the exact element, measured/declared value and line reference. |
| **NOT VERIFIED** | Not observed (e.g. behaviour that a static board cannot exhibit, or a capture that was not produced). The report must state *why* it could not be observed. |

### 0.3 Evidence set produced in Phase 2 (no repo artefacts)

This checklist is deliberately written so the evidence is reproducible from the board file alone:

1. **Widths:** render the board in headless Edge (`msedge --headless=new --hide-scrollbars --window-size=W,H`, or CDP `Emulation.setDeviceMetricsOverride`) at **390, 768, 1024, 1440, 1920** CSS px. Screenshots are written to `%TEMP%` only — never into the repo.
2. **Computed values:** read with CDP `Runtime.evaluate` on the same page — `getBoundingClientRect()`, `getComputedStyle()` (font-size, line-height, border-radius, box-shadow, color, background-color, font-family), and `document.documentElement.scrollWidth` vs `innerWidth` for overflow.
3. **Contrast:** WCAG 2.1 formula (`(L1+0.05)/(L2+0.05)`, sRGB relative luminance) applied to the **declared** colour pairs actually used by the three depicted screens. Results are reported as computed ratios, with the pair named.
4. **Keyboard/semantics:** DOM order + attribute inspection (`tabindex`, `aria-*`, `role`, headings outline) straight from the board HTML — valid because the board is static HTML; JS behaviour of the real product is **not** claimed.
5. **Source cross-reference:** NABTA source facts were verified in Phase 1 and are frozen in §2; the Phase 2 report cites these verified source lines, not recollection.

> The board is a static HTML proposal, not the running app. Every verdict therefore describes **the board's depiction and its declared system**, and this limit is restated in the report.

> **Clarification added during Phase 2 (E2/E3, F12).** The v2 artefact is a fixed-width desktop spec sheet that contains fixed 1440/768/390 frames. The Phase 2 report therefore records two distinct measurements for the responsive items: (a) the sheet's own `document.scrollWidth` vs viewport, and (b) the depicted frame's content box vs its nominal width. A width counts as "covered" only when a render or an explicit contract exists for it; annotated-only widths are reported as NOT VERIFIED. This clarification changes no item's pass/fail wording.

---

## 1. Verified baseline — facts this checklist is measured against

All of the following were verified by reading the NABTA source in Phase 1. A board statement that contradicts one of these is a FAIL, and a board omission is judged against them.

| # | Verified fact | Source of truth |
|---|---|---|
| 1 | The **live** student home renders a **DOM "stem"** (`KnowledgeStem`) — not the canvas world. | `src/app/student/page.tsx:305-311`; `src/features/learning-path/components/lesson-stem.tsx` |
| 2 | The **pixel-art world is dormant**: `StudentWorld.tsx` is imported only by `learning-path.tsx`, which is itself dead code; the art exists in `public/assets/nabta/world/**` (`world-preview.png`, terrain, player sheet, quest nodes). | `docs/unified-world-v3/BLUEPRINT.md:20`; `src/features/student-world/**` |
| 3 | Real student module labels: **"Your stem"**, **"Material"**, **"Achievements"**, **"Ask NABTA"**, **"What your answers show"**, **"Your classes"**, **"Lesson material"**. | `src/app/student/page.tsx:307,286,292,185,345,361,383` |
| 4 | Real lesson status strings: **"Ready to start"**, **"In progress"**, **"Waiting for your teacher"**, **"Continue lesson"**, **"Start lesson"**, **"Not available yet"**. | `src/app/student/page.tsx:246-266` |
| 5 | Real student bottom nav = **4 items**: Home, Learn, Ask, Profile. **"Ask" is disabled/focus-removed when the student has no assignment.** The rail also lists "Not available yet" destinations (Leaderboards, Competitions, Shop, Profile, More). | `src/components/shells/student-shell.tsx:92-97,112-144,203-231` |
| 6 | Real XP rule: `into = xp % 100`, `toNext = 100 - into`, shown as `"{xp} XP"` + `"Level {level} · {toNext} to next"`. | `src/components/ui/index.tsx:204-233` |
| 7 | Real profile fields queried: `display_name, xp, level, avatar_key, onboarding_completed`. **There is no streak field.** | `src/app/student/page.tsx:32` |
| 8 | Real teacher KPI labels and hints: **"Classes"**, **"Students joined" / "student places across your classes"**, **"Lessons awaiting review" / "no approved objectives yet"**, **"Challenges awaiting action" / "draft or approved, not published"**. | `src/app/teacher/page.tsx:140-160` |
| 9 | Real teacher page composition: KPI strip → **"Needs attention"** band → **Classes** column (join code, "N students joined", "Class analytics") → **Lesson library** column ("Learning objectives (x/y approved)", "Challenges (n questions · status)", assign form) → **"Create a class or a lesson"** disclosure. | `src/app/teacher/page.tsx:162-279` |
| 10 | Real teacher nav: **Studio · Analytics · Classes · Library** + Sign out. | `src/components/workspace-shell.tsx` |
| 11 | Real teacher tone rule: **no gradient canvas, no pastel tiles, no pill CTAs, plant accent, 12–16 px (board v1 permits 16–18) radii**. | `docs/ui-redesign/proposal/brainly-direction.md:64-68,95` |
| 12 | Real landing order: Hero → Pillars → Students → Teachers → How it works → Closing CTA → Footer. Hero/lede/pillar copy is F1.1 approved copy. | `src/app/page.tsx:10-24`; `src/features/landing/components/hero.tsx:14-20`; `pillars.tsx:3-19` |
| 13 | Radius scale in tokens: **sm 8 · md 12 · lg 16 · xl 24 px**; shadows only **`soft` + `lift`**. | `src/app/globals.css:114-120` |
| 14 | Icon family: **19 glyphs, 1.8 stroke, sizes 16/20/24/28, `currentColor`, decorative = `aria-hidden`**; filled glyphs are only `more/play/star/spark`. | `src/components/ui/icon.tsx` |
| 15 | Focus ring: global 2 px `turquoise-500`; overridden to `plant-600` on `[data-surface=student|teacher|landing]`. No `outline:none` without a replacement. | `src/app/globals.css:151-170` |
| 16 | Rejected by the approved direction: pro-upsell/paid tier, gamified badge density / pressure mechanics, streak pressure. | `brainly-direction.md:20-21` |
| 17 | Board v1 image path is `../../../../public/assets/nabta/world/previews/world-preview.png` from `board/` — correct **only** at that directory depth. From `board/v2/` the same relative path resolves to `docs/ui-redesign/proposal/public/…` and breaks. | `board/design-board.html:322` |

---

## 2. Checklist

Legend for **How checked**: **M** measured · **V** visually inspected · **C** code-inspected · **D** document/fact cross-check.

### A. Fidelity to real NABTA features and data

| ID | Binary requirement | How checked |
|---|---|---|
| **A1** | Every product module shown on each of the three screens exists in the real surface named on that screen, or the board marks it as proposed. Zero modules without a code counterpart. | **C**: enumerate every module block in the board's landing/student/teacher sections; for each, locate the real component/route or the "proposed" label. Cite board lines + source file:line. |
| **A2** | All product labels are the real NABTA labels, character-for-character: "Your stem", "Material", "Achievements", "Ask NABTA", "What your answers show", "Lesson material". ("Your learning path", "Awards", "Progress" are FAILs.) | **C**: diff rendered labels against baseline rows 3–4, 8. Any substitution → FAIL with both strings. |
| **A3** | Sample data is internally consistent with the product's own rules — e.g. `Level 2 · 98 XP to next` requires the visible XP value ≡ 2 (mod 100); `2 of 3 complete` requires exactly 3 path nodes of which 2 are complete; a class's lesson belongs to that class's subject. | **M/C**: arithmetic on visible numbers; cross-check every paired counter (path list vs "n of m", tiles vs module counts, KPI vs list counts). |
| **A4** | Join codes shown are 6-character uppercase alphanumeric (real generator format), not arbitrary strings. | **C**: inspect the code strings in the teacher block; regex `^[A-Z0-9]{6}$`. |
| **A5** | Teacher KPI labels and their hint text are the real ones, including the honesty qualifiers ("student places across your classes", "no approved objectives yet", "draft or approved, not published"). Dropping a qualifier is a FAIL. | **C**: compare against baseline row 8. |
| **A6** | The teacher composition shown is the real `/teacher` composition (KPI → Needs attention → Classes → Lesson library → create disclosure) **or** any module drawn from another route (`/teacher/classrooms/[id]`, `/teacher/analytics`) is labelled with that route. | **C**: provenance table per teacher module. Unlabelled cross-route module → FAIL. |
| **A7** | The landing hero headline, lede and three pillar titles/bodies are the F1.1 approved copy, unchanged in claims; only the surface treatment may change. | **C**: string-compare against `hero.tsx:14-20` and `pillars.tsx:3-19`; cite the first differing word. |
| **A8** | The landing depiction represents the real page (all six sections + footer) **or** is explicitly captioned as a partial/zoom view naming the omitted sections. | **C/V**: baseline row 12 vs board sections; caption text inspected. |
| **A9** | The student depiction includes the real evidence module **"What your answers show"** and the real "Your classes" module, or the board explicitly declares them out of scope for this view. | **C**: board student block vs baseline row 3. Silent omission → FAIL. |
| **A10** | The live progression module depicted is the real one (DOM stem rail with its four honest states: completed / active / available / waiting / locked) **or** the board states which progression model it depicts and why it differs. | **C**: board path module vs `lesson-stem.tsx` state set (baseline rows 1–2). |
| **A11** | No impossible value: every number, date, duration or percentage shown maps to a real column the depicted page can produce (e.g. `agent_runs.created_at` for "last analysis"). | **C**: per-number provenance list; unresolved number → FAIL. |
| **A12** | Teacher display name/avatar and student greeting use real fields (`display_name`, avatar initial); no fake person names in a way that implies accounts exist. Placeholders are allowed if visually marked as sample/placeholder. | **C**: field provenance + placeholder marking. |

### B. No invented functionality

| ID | Binary requirement | How checked |
|---|---|---|
| **B1** | Every button, link, tab and chip that looks actionable maps to a real affordance (route, form action, anchor, disclosure) or is marked as proposed. | **C**: build an affordance inventory (label → destination/action); each row must resolve to `src/app`/`src/features` or a "proposed" annotation. |
| **B2** | No depicted route that does not exist. Specifically, unbuilt destinations (`/student/leaderboards`, `/student/competitions`, `/student/shop`, `/student/more`) must not appear as live navigation. | **C**: extract every `href`; check each against `src/app/**/page.tsx`; FAIL on nonexistent path. |
| **B3** | Disabled-capable affordances are depicted honestly: "Ask" is shown either enabled **with** the visible condition that makes it enabled (an active quest exists), or disabled. | **C**: baseline row 5 vs board nav + hero card; state the enabling condition found. |
| **B4** | No monetisation: zero upgrade / pro / trial / price / premium-lock copy or badge. | **C**: regex sweep of board text for `upgrade|pro\b|premium|trial|price|subscribe|free plan`. Any hit → FAIL. |
| **B5** | No invented data visualisation: any chart/sparkline/ring maps to a real figure the product computes, or is labelled illustrative. | **C**: chart inventory → real data source; unbacked ring/bar → FAIL. |
| **B6** | No invented AI capability: the companion is depicted only as the docked/inline question surface with the teacher-visibility note; no voice mode, no second assistant, no new autonomy. | **C**: companion mentions vs `src/app/student/quest/[assignmentId]/page.tsx` companion section + F1.1 claims. |
| **B7** | No invented counters: every chip/counter is backed by a queried field. **Streak is forbidden** (no streak field exists); badges only from the three real achievement codes. | **C**: counter inventory → baseline rows 6–7; `.from("profiles")` field list; `ACHIEVEMENTS` map in `student/page.tsx:415-419`. |
| **B8** | The board does not present itself as implemented: it stays labelled a proposal, and no copy claims something is shipped/live. | **C**: board header/tag copy + any "live/shipped/implemented" claims. |

### C. Pixel-art path preserved — and not the overall interface

| ID | Binary requirement | How checked |
|---|---|---|
| **C1** | The pixel-art asset appears **only** inside the student screen, in a contained module. Zero occurrences on the landing screen and zero on the teacher screen. | **C**: locate every reference (path/asset/`pixel`/`world`) per screen block; any occurrence outside student → FAIL. |
| **C2** | The pixel module is not the page canvas: it is not `position:fixed`/full-bleed, and its rendered area is ≤ 40 % of the depicted student screen's area. | **M**: `getBoundingClientRect()` of the module vs the phone/screen frame; ratio reported. |
| **C3** | The art is unmodified: the real asset is referenced (same file), no recolour filter, no CSS-drawn substitute pixel art in place of it. | **C**: `src` resolves to `public/assets/nabta/world/**`; inspect filter/opacity/custom pixel art. |
| **C4** | No new game chrome: no coins, hearts/lives, energy, inventory, shop, loot, or sprite characters outside the pixel module. | **C/V**: label + icon sweep across the three screens. |
| **C5** | The live progression module is not silently replaced by a decorative list: if a path checklist is drawn, it must be the real stem model (real statuses, real labels) and it must not be a second, competing path widget alongside the pixel module. | **C**: board path widget vs baseline rows 1,3,4; duplicate-path detection. |
| **C6** | The board's narrative keeps the path as a **feature**: no claim that the world/pixel art is the interface, the home canvas, or the navigation model. | **D**: compare board narrative lines against the approved direction (`brainly-direction.md:3,61,118`) — world is a feature, not the shell. |
| **C7** | The pixel image has alt text that names it and does not claim interactivity; if purely decorative it is `aria-hidden`. | **C**: inspect `<img alt>` / `aria-hidden`. Empty alt on a content image → FAIL. |
| **C8** | Self-consistency: the board's own "Never" rules (no pixel art on landing/teacher, no invented metrics, no one-off radii) hold on its own rendered screens. | **C/V**: take the board's rule statements as assertions and test each against §A–§G results. |

### D. One-product consistency across the three screens

| ID | Binary requirement | How checked |
|---|---|---|
| **D1** | The leaf mark and wordmark lockup are the same component on all three screens (same geometry, same colours, same relative size class). | **C/V**: extract the three lockups; compare markup + measured size. |
| **D2** | Exactly one shadow family with two depths (`card`, `float`). No third distinct `box-shadow` value anywhere in the three screens. | **M/C**: collect all `box-shadow` declarations; group by value; report count (must be ≤2 product shadows + documented decorative glow). |
| **D3** | One accent per screen: lime drives the student primary action, plant drives the teacher primary action; neither screen shows both accents competing for the primary CTA, and the landing uses lime for its single most important action. | **M/C**: sample the primary CTA's computed `background-color` per screen; flag a second accent of equal salience. |
| **D4** | Radius family is a declared, closed set: every used `border-radius` ∈ the board's own declared set, count ≤ 8 (incl. pill), and no undeclared value appears. | **M/C**: regex all `border-radius` values; set-compare against the board's radii specimen; list extras. |
| **D5** | Icon family: one stroke weight (1.8), sizes ∈ {16, 20, 24, 28}, `currentColor`; filled glyphs only the documented set. | **C**: inventory every inline `<svg>` (`stroke-width`, `width`/`height`, `fill`). |
| **D6** | Every `font-size` in the three screens maps to a declared type role; no undeclared size. | **M/C**: collect all font sizes; map to the board's type scale; list unmapped. |
| **D7** | The same component keeps the same geometry on every screen it appears (card radius/padding/shadow, chip height/radius, row height). | **M**: compare measured values for repeated components across screens. |
| **D8** | Density modes match the declared contract: landing/student 24 px + float; teacher 16–18 px + card shadow; teacher never uses pill CTAs. | **M**: measured radius/shadow per screen vs the board's density table. |
| **D9** | Spacing rhythm is one grid (8/12/16/24): no gap/padding outside the declared steps in the three screens. | **M/C**: inventory margins/paddings/gaps; list off-grid values. |
| **D10** | No screen-specific colour: all colours used come from the board's declared palette; every hex resolves to a named token or a documented art constant. | **C**: hex inventory per screen → palette mapping; orphans → FAIL. |

### E. Responsive coverage 390 / 768 / 1024 / 1440 / 1920

| ID | Binary requirement | How checked |
|---|---|---|
| **E1** | The board defines a layout contract for each of the five widths (real media queries **or** an explicit written breakpoint spec), and each contract is testable. | **C**: extract `@media` rules + any written breakpoint table; every width covered. |
| **E2** | No horizontal overflow at any of the five widths: `document.scrollWidth ≤ viewport width` (tolerance 1 px). | **M**: measured per width. |
| **E3** | At 390: the student depiction is a true 390 CSS-px surface (not a scaled bitmap) **or** a 390 capture is present; no essential label wraps to a broken state. | **M/V**: measured frame width ±1 px; capture inspected. |
| **E4** | At 768: a defined reflow is observable (rail/bar switch, two-column landing, or documented stack) with no clipped content. | **M/V**: measured + capture. |
| **E5** | At 1024: the `lg` rail breakpoint behaves as documented; landing two-column holds; no content under the floating nav. | **M/V**: measured + capture. |
| **E6** | At 1440: desktop composition is as designed; content respects its max width; teacher density unchanged. | **M/V**: measured + capture. |
| **E7** | At 1920: content is bounded (max-width ≤ ~1200/1344/1440 px per real max-w-* values) and does not stretch edge-to-edge. | **M**: measured content width per section. |
| **E8** | No essential text is occluded by decorative shapes or overlapping cards at any width (decorative layers must not sit over labels). | **M/V**: hit-test label boxes against decorative elements; inspect captures. |

### F. Accessibility floor

| ID | Binary requirement | How checked |
|---|---|---|
| **F1** | Every interactive target is ≥ 44×44 CSS px (both axes), except inline links inside running prose. | **M**: `getBoundingClientRect()` of every `a`/`button`/`[role=button]`/`summary`; list failures with label + size. |
| **F2** | A visible focus indicator is defined for every interactive element on all three screens; contrast of the indicator vs its adjacent background ≥ 3:1; no `outline:none` without a replacement. | **C/M**: inspect focus rules; compute contrast of ring colour vs adjacent background. |
| **F3** | Semantics: each depicted product screen has one `h1` and a non-skipping heading order; decorative board chrome is not part of the product heading outline. | **C**: heading outline per screen. |
| **F4** | Landmarks present and labelled: `header`, `nav` (with accessible name), `main`, `footer`; current nav item exposes `aria-current`. | **C**: DOM attribute inspection. |
| **F5** | Contrast: body text ≥ 4.5:1; large text (≥ 24 px, or ≥ 18.66 px bold) ≥ 3:1; UI borders/icons that carry meaning ≥ 3:1 — for every foreground/background pair used in the three screens. | **M**: WCAG arithmetic on declared pairs; list each pair with its ratio. |
| **F6** | No product text below 10 px; body/meta text respects a readable minimum (real product floor: 10 px micro, 11 px meta, 12.5–13 px body). | **M/C**: font-size inventory; list every value < 10 px and every body-text value < 12 px. |
| **F7** | No colour-only state: path states, chips and statuses carry text or shape, not hue alone. | **C/V**: inspect the path/state chips and dots; text/shape present? |
| **F8** | Alt text: every `<img>` has non-empty `alt` or is `aria-hidden`; every decorative inline SVG is `aria-hidden="true"`; icon-only buttons have an accessible name. | **C**: DOM sweep. |
| **F9** | The pixel-art image's alt describes the real content; no alt text contradicts the image or claims functionality. | **C/V**: read alt, view the image. |
| **F10** | Forms/disclosures: labelled inputs, native `details/summary` keyboard-operable, skip link present on the landing depiction (real page has one). | **C**: inspect depicted forms/disclosure/skip link. |
| **F11** | Motion: any transition/animation has a `prefers-reduced-motion` fallback. | **C**: animation inventory + media-query coverage. |
| **F12** | Reflow: at 320 CSS-px logical width the content remains usable with no 2-D scrolling (WCAG 1.4.10 proxy: 390 capture at ~125 % — or a 320 px render). | **M**: overflow measurement at 320. |

### G. Typography / colour / radius / shadow consistency (system ↔ usage)

| ID | Binary requirement | How checked |
|---|---|---|
| **G1** | Every hex used in the three depicted screens is declared in the board's own system section; no orphan colour. | **C**: hex → declared-token mapping; orphans listed. |
| **G2** | Every radius used has a named role in the board's radii specimen, and its usage matches the role's stated scope. | **C**: radius-value → role mapping. |
| **G3** | Every shadow used is one of the declared elevations; the declaration and the usage agree (same value, not approximately same). | **C/M**: value comparison. |
| **G4** | The declared type scale is complete and honest: each declared role is actually used, and each used size is actually declared. | **C**: bidirectional set-diff between declared and used sizes. |
| **G5** | Geist is the rendered family (measured `font-family` begins with Geist) with an intentional, stated fallback — not an accidental fallback to a generic sans in the board. | **M**: computed `font-family` on body + headings. |
| **G6** | Radius follows density mode: teacher cards ≤ 18 px; only chips/avatars may be pill there. Any 24 px card or pill CTA on the teacher screen is a FAIL. | **M**: per-screen radius inventory with element names. |
| **G7** | Borders use the softened treatment consistently (one border colour family, `line/60`-class opacity), not a mix of strong hairline and borderless cards on the same screen. | **C**: border declarations per screen. |
| **G8** | Rendered hierarchy is monotonic: h1 size > h2 > h3 > body; tracking/size ratios match the declared scale (no equal-sized heading levels). | **M**: measured font sizes/tracking in DOM order. |
| **G9** | Line-height ≥ 1.5 on multi-line body copy; headings may be tighter but ≥ 1.0 with no clipping. | **M**: computed line-height ÷ font-size per text block. |

### H. EdTech direction — not a game

| ID | Binary requirement | How checked |
|---|---|---|
| **H1** | No invented game systems in the depicted screens: no energy/lives/coins/shop/leaderboard/competition/streak UI. (Real "Not available yet" destinations may only appear as unavailable.) | **C**: label sweep; cross-check baseline row 5. |
| **H2** | XP reads as progress, not currency: no spend/purchase/loot framing, no XP price tags. | **C**: copy inspection around every XP mention. |
| **H3** | Teacher screen stays professional: no playful illustration, no gradient canvas, no pastel category tiles, no pill primary CTA. | **M/V**: measured radius/canvas per screen + capture. |
| **H4** | Student screen is motivating without pressure: no countdown, no loss warning, no "you're behind", no comparison to peers. | **C**: copy sweep for pressure patterns. |
| **H5** | Learning vocabulary dominates: lesson / objective / evidence / challenge / feedback / progress outnumber metaphor-only labels. | **C**: label census, ratio reported. |
| **H6** | Landing reads as an EdTech product page: claims + evidence + product depiction, not a game trailer; the pixel world is not the landing hero. | **C/V**: section-by-section inspection. |
| **H7** | Gamification density cap: ≤ 3 gamified elements per student screen (e.g. XP, progress ring, achievement count). | **C**: count and list them. |
| **H8** | Nothing implies competitive ranking or public comparison. | **C**: label sweep for rank/leaderboard/top/position/compare. |

### P. Process integrity (for the QA report itself)

| ID | Binary requirement | How checked |
|---|---|---|
| **P1** | Every verdict in `qa-report.md` carries a method tag (M/V/C/D) and a reproducible reference (element + value/line). | **C**: report self-audit; no untagged verdict. |
| **P2** | Sample/placeholder data is visibly labelled in the board; unlabelled invented data is reported as a finding. | **C/V**: find the label or record its absence. |
| **P3** | The board contains no claim of implementation/ship status. | **C**: copy sweep. |
| **P4** | The v2 work changed no application source: `git status --porcelain` shows only `docs/ui-redesign/proposal/board/**`. | **M**: git status. |
| **P5** | The board is self-contained: no network dependency (no remote fonts/CDN/scripts), and every local asset reference resolves **from the `board/v2/` directory depth**. | **C/M**: extract every `src`/`href`/`url()`; resolve relative paths against `board/v2/`; check for `http(s)://`. |
| **P6** | No QA fix was performed: QA produced documentation only, and the report states this. | **M**: git diff scope + report statement. |

---

## 3. Prioritisation rule for corrections (used in Phase 2)

| Priority | Definition | Examples |
|---|---|---|
| **P0 — blocks approval** | Fidelity lie, invented feature presented as real, pixel path turned into the interface, broken asset on the board, accessibility floor breach on a primary action, contrast failure on body text. | A1/A2/B7/C5/F5 |
| **P1 — must fix before handoff** | Responsive gap, missing focus state, sub-44 px target on a secondary action, undeclared radius/shadow/colour, occluded text. | E2/E8/F1/F2/D2/D4/G1 |
| **P2 — should fix** | Terminology polish, density/spacing drift, decorative misalignment, alt-text quality. | A12/B8/G7/C7 |
| **P3 — note only** | Proposal-scope observations that do not break the board. | off-grid 2 px gaps, sample-data naming |

Every finding in `qa-report.md` will be listed once at its highest applicable priority, with: **ID → what → where (element + board line) → measured/declared value → why it matters → suggested correction (owned by the implementer, not QA)**.

---

## 4. Explicit non-goals

- QA does **not** implement, refactor, restyle or "quickly fix" the board or any source file.
- QA does **not** validate the running Next.js app; it validates the board's depiction against verified source facts.
- QA does **not** claim runtime behaviour (focus order in a browser, animation smoothness, live-data correctness) that a static HTML board cannot exhibit — those are **NOT VERIFIED**, stated as such.
- QA does **not** re-run the design direction debate; the direction in `brainly-direction.md` is the approved reference for §C/§H.

---

*Phase 1 deliverable. Written after reading `board/design-board.html` (v1), `brainly-direction.md`, `src/app/student/page.tsx`, `src/app/teacher/page.tsx`, `src/app/page.tsx`, `src/features/landing/components/*`, `src/components/shells/*`, `src/components/workspace-shell.tsx`, `src/features/learning-path/components/*`, `src/features/student-world/**`, `src/components/ui/index.tsx`, `src/app/globals.css`, `docs/design-system.md`, `docs/unified-world-v3/BLUEPRINT.md`, `docs/ui-redesign/proposal/review-v2.md`. No application file was modified.*
