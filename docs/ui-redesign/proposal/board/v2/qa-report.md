# NABTA — Board v2 QA & Accessibility Report

**Reviewer:** QA & Accessibility Specialist (independent)
**Artefact under review:** `docs/ui-redesign/proposal/board/v2/design-board.html` (613 lines), with `system-spec.md` and the seven PNG captures in the same folder.
**Checklist:** `qa-checklist.md` (81 items, Phase 1 — written before the merged board existed).
**Mode:** READ ONLY. QA wrote exactly two files: `qa-checklist.md` and this report. No source, CSS, token, component, route, dependency, database or commit change was made by QA, and **no fix was performed** — every item below is a report, not a repair.
**Date of audit:** 2026-11-13 (cycle 1), re-audited same day (cycle 2).

---

## Re-audit (cycle 2)

**Artefact re-audited:** `docs/ui-redesign/proposal/board/v2/design-board.html`, now 615 lines / 58,824 bytes, SHA-256 `FD0080A5AE73E1E439B30CD606D7AEC9E6571A71D320F28029E2EB093333817A` (cycle 1 was 613 lines / 58,206 bytes). `system-spec.md` is **unchanged** (mtime 15:23, before the cycle-2 board edit at 15:36).
**Method:** identical to cycle 1 — headless Edge 157.0.4341.46 over CDP, `getBoundingClientRect`/`getComputedStyle` at 390/768/1024/1440/1600, all 9 depicted frames re-captured at 2×, 291 text/background contrast pairs re-computed, paint-order occlusion test over the `.lchip` box, plus fresh static inventory. Evidence in `%TEMP%\nabta-qa\c2-*` — nothing written to the repo. **QA fixed nothing; this section is report-only.**

### R1. Headline result

| Scope | PASS | FAIL | NOT VERIFIED |
|---|---|---|---|
| The 41 re-graded items (37 prior FAILs + 4 prior NVs) | **6** | **31** | **4** |
| Whole checklist (40 unchanged cycle-1 PASSes + the 41 above) | **46** | **31** | **4** |

**Six previously-failing items now PASS:** **C5, F2, F5, F8, G3, G6**. **Four NOT VERIFIED items remain NOT VERIFIED** (E5, E7, F12, P4) — see R5/R6.
**No cycle-1 PASS regressed.** Spot-checked with fresh measurements: 3 images still resolve (960×640, student frames only), all 14 anchors still `href="#"`, 0 monetisation/game words, 0 animation/transition declarations, 0 remote URLs, labels "Your learning path"/"Awards" still 0, join codes still 6-char, `document.title` and proposal tag unchanged.

**Remaining blocking work: 1 × P0 and 15 × P1** (list in R4). The single P0 is the landing mobile frame still containing the student app's bottom navigation.

### R2. Verification of the 11 claimed cycle-2 changes

| # | Claim | Verified? | Fresh evidence (M = measured, C = code, V = visual) |
|---|---|---|---|
| 1 | Decorative circle removed from landing hero; no overlap with `.lchip` | ✅ **true** | **M**: only absolute elements in the landing frame are `.label` (no overlap) and `.lesson .rings` (rect intersects but is clipped by `overflow:hidden`); a 5×5 `elementsFromPoint` grid across the chip returns **only chip-or-ancestor** — nothing paints over it. Chip box `72.7 × 26.5` at `x 1397.3, y 1028.3`. **V**: `c2-frame0.png` shows "⚡ 102 XP" fully legible. Circle removed at `design-board.html:297`. |
| 2 | Student 390 `.inner` is `display:block`; title/descender wrap fixed | ✅ **true** | **M**: 390 hero `.inner` 326×133; `h3` now **306 × 21 px** (was 58.2 × 105), `.desc` **306 × 16.5** (was 46.8 × 67.5). `display:block` inline at `:465`. **V**: `c2-frame5.png` — title on one line, description two lines. |
| 3 | 768/390 pixel cards retitled "Pixel-art path / EXISTING FEATURE"; no card claims "Your stem" while showing only art | ✅ **true** | **M** (`probe2`/`probe3`): card titles — 1440 "Your stem" (3 nodes, no img) + "Pixel-art path" (img, 0 nodes); 768 "Pixel-art path" (img); 390 "Pixel-art path" (img). Markup `:403`, `:452`, `:481`. **C5 flips to PASS.** Residual: the real stem node list is not depicted at 768/390 at all (A10/D7 remain). |
| 4 | Every min-height < 44 raised to 44; 33/33 controls ≥ 44 | ⚠️ **mostly** | **M**: 29 `min-height:44px` + 1 `46px` declarations, **0 below 44**; all 33 depicted controls measure **≥44 high**. In **both axes 32 of 33** pass: the "📚" material control (`:463`) is **39.8 × 44** (width < 44). So `33/33 ≥44` is true in height, not in width. **F1 still FAIL (P3).** |
| 5 | Teacher KPIs restored to 4 with "Students joined" and real qualifiers | ✅ at 1440 / ❌ at 768 & 390 | **M**: 1440 has 4 KPIs with exact strings ("Classes"/"2 with students", "Students joined"/"student places across your classes", "Lessons awaiting review"/"no approved objectives yet", "Challenges awaiting action"/"draft or approved, not published", `:505-508`). 768 still "Awaiting review" / "Challenges" + truncated hints (`:558-559`); 390 still only 2 KPIs "Classes"/"Students" (`:578-579`). **A5/A6 remain FAIL.** |
| 6 | Radii normalised to 12/16/24/pill (22/18/14/13 removed); shadows now equal the tokens | ⚠️ **partly / shadows ✅** | **M**: 22/18/14/13 are gone ✓, but **11 distinct radii remain**: `6, 8, 9, 10, 11, 12, 16, 20, 24, 34, 999` — undeclared by the spec set (8/12/16/24/full): **6, 9, 10, 11, 20** (34 = phone bezel, board chrome). Shadows are now **exactly** the token values: `0 1px 2px .05 + 0 8px 24px -12px .18` and `0 2px 4px .06 + 0 18px 40px -20px .28` (`:17-18`) → **G3 flips to PASS**. **D4/G2 remain FAIL**, and the declarations are now stale: the specimen renders 24 but is labelled "22" (`:235`), the density table still says 22 / 14–22 (`:258-259`). |
| 7 | `.lfrow` labels moved from ink-muted to ink-soft | ✅ **true** | **M**: `.lfrow span` is `var(--ink-soft)` (`:100`); contrast re-audit: **0 failures in 291 pairs** (was 2 × 4.30). **F5 flips to PASS.** |
| 8 | Type floor: everything below 11 px raised; 1 node remains under 10 px | ✅ **true** (count confirmed) | **M**: CSS minimum font-size is now **11px** (107 declarations) — no CSS rule below 11. Text elements < 10 px = **1 of 291**: the 390 student ring's SVG label "2/3" at `font-size="9"` (`:471`); two more SVG labels are 10 px (`:292`, `:382`). **F6 remains FAIL (P3)** strictly, but the fix is essentially complete. |
| 9 | `:focus-visible` added; aria-hidden on 20 SVGs (0 unlabelled); `aria-current` on 5 items | ✅ **true** | **M/C**: 1 focus rule `:focus-visible{outline:2px solid #227a55;outline-offset:2px;border-radius:inherit}` (`:24`); **25 SVGs, 0 without `aria-hidden`** (was 20 unlabelled); `aria-current` count **5** (`:357,:368,:485,:496,:592`). **F2 and F8 flip to PASS** — with one implementation note: on the dark `forest-800` active pill the ring must switch to `lime-400` (spec §14.2; plant-600 on forest-800 is 2.77:1). |
| 10 | Headlines restored; progress reconciled 1/1/1; invented actions relabelled | ⚠️ **partly** | ✅ Headlines full F1.1 at 768 (`:318`) and 390 (`:340`). ✅ Student pathhead/tile/nodes now **1 of 3 / 1 completed / 1 current / 1 locked** (`:386,:391,:393-395`). ❌ **The three progress rings still read "2/3"** (`:292` landing, `:382` student 1440, `:471` student 390) → same-screen conflict with "1 of 3 completed", and the landing inset still says "2 of 3 complete" (`:295`, `:323`). ❌ "Review" and "Dismiss" buttons remain (`:515`); "OPEN" chips became "Collapsed" ✓ (`:535-536`); "View achievements" / "Open your stem" / "Open library" now map to plausible real affordances. **A3, A7, B1 remain FAIL.** |
| 11 | Header declares a fixed 1440-wide artboard; 1024/1920 renders out of scope | ✅ **true** | **C**: `:204` — "This is a fixed 1440-wide artboard (view at ≥ 1440 px); responsive behaviour is specified in §5 and depicted by the 768/390 frames." The board no longer implies missing renders. **But one other artefact still claims them:** `system-spec.md:556` says "the board shows 390 (student), **1024** and 1440 (landing, teacher)" — now false; and `system-spec.md:582` (§17.17) still describes the draft as carrying 22 px radii / 8–11 px labels / 38 px buttons, all of which the cycle-2 board has fixed. Both spec statements are stale and must be corrected before the spec is cited as value authority. |

### R3. Re-graded verdicts (37 prior FAILs + 4 prior NVs)

| ID | Cycle 1 | Cycle 2 | Cycle-2 evidence (fresh) |
|---|---|---|---|
| A1 | FAIL | **FAIL** | Landing 390 frame still renders the student app's bottom nav Home/Learn/Ask/Profile (`:357`; **M** `pnavInLanding: true`); no "Sign in" outside the 1440 frame (**M** `signInCount [1,0,0,0,…]`); the real "Not available yet" list still absent (grep 0). The landing page's own navigation is still not the landing page's. |
| A3 | FAIL | **FAIL** | Ring "2/3" at `:292,:382,:471` vs tile "1 of 3 completed" `:386` and pathhead "1 of 3" `:391` on the same 1440 screen; nodes 1/1/1 at `:393-395`; landing inset still "2 of 3 complete" `:295,:323`. XP arithmetic still correct (102 → 98 to next). Only the node states were reconciled. |
| A5 | FAIL | **FAIL** | 1440 exact ✅ (`:505-508`); 768 abbreviations "Awaiting review"/"Challenges" + truncated hints (`:558-559`); 390 two KPIs only (`:578-579`). |
| A6 | FAIL | **FAIL** | 4 KPIs at 1440 ✅ but 2 at 390; 768/390 "Needs attention" still shows classroom-detail evidence ("Needs support"/"Insufficient", `:563-564,:583-584`) while 1440 shows lesson rows (`:513-514`). |
| A7 | FAIL | **FAIL** | Headlines restored (`:318,:340`) ✅; ledes still rewritten at 768 (`:319`) and 390 (`:341`); 768 pillars still 2 of 3 (`:327-328`). |
| A8 | FAIL | **FAIL** | Landing depiction is still hero → pillars → footer only; the header note explains the artboard width, not that four real sections are omitted, and does not name them. |
| A10 | FAIL | **FAIL** | Desktop shows a compact single-lane chip list with COMPLETED/CURRENT/LOCKED (`:393-398`) and still does not state that the live module is a vertical bottom-up stem; at 768/390 the stem module is not depicted at all (measured `.pnode` count 0 in both frames). |
| B1 | FAIL | **FAIL** | "Review" + "Dismiss" (`:515`) still have no real counterpart (real attention band has no actions, `teacher/page.tsx:162-170`). "Collapsed" chips are acceptable state labels now. |
| C5 | FAIL | **PASS** | All three pixel cards titled "Pixel-art path / EXISTING FEATURE" (`:403,:452,:481`); **M** stemCards: 1440 "Your stem" 3 nodes no image, 768/390 "Pixel-art path" image 0 nodes. No card claims to be the stem while showing only the world. |
| C8 | FAIL | **FAIL** | The board's own "Never: … one-off radii or type sizes" (`:610`) is still contradicted: 11 radii incl. 6/9/10/11/20 and 23 type sizes; the radii specimen renders 24 but labels it "22" (`:235`). |
| D4 | FAIL | **FAIL** | Radii improved 15 → **11 distinct** (`6,8,9,10,11,12,16,20,24,34,999`); undeclared 6/9/10/11/20 (34 = bezel). |
| D5 | FAIL | **FAIL** | Rendered icon widths `14,15,16,17,18,19,26,36`; allowed 16/20/24/28 — 20/24/28 never used. |
| D6 | FAIL | **FAIL** | 23 distinct font sizes; **17 unmapped** to the 7 roles (9,10,11.5,12.5,15,15.5,16,17,19,20,21,22,25,26,29,34,50). |
| D7 | FAIL | **FAIL** | Cross-screen counters disagree (landing 2 of 3 vs student 1 of 3); 768 student has 2 tiles and no Ask row (`:447-449` vs `:385-388`); teacher KPI counts 4/4/2; 768/390 attention content differs from 1440. |
| D8 | FAIL | **FAIL** | Student/landing cards now 24 ✅ (`:33,:84`), teacher cards 16 ✅, but `.hero2` is **20 px** (`:152`) vs declared 24, and teacher 390 KPI is **12 px** (`:578`) vs declared 16. |
| D9 | FAIL | **FAIL** | Off-grid spacing still used inside frames: measured values include 1,2,3,5,6,7,9,10,11,13,14,18,22,34 px against a 4 px base. |
| D10 | FAIL | **FAIL** | Non-token colours still on product surfaces: gradient stops `#e9f5d0`/`#f2f8e6` (`:20`), warn chip `#fdf1e3`/`#8a5a13` (`:136`), fake token `--lime-300 #dff98f` (`:9`), `#f0f7df` (`:21`). `#f2ffd0` removal ✅. |
| E2 | FAIL | **FAIL** | **M** sheet `scrollWidth` 915/1104/1232/1440 vs viewport 390/768/1024/1440. Now explicitly declared as a fixed-1440 artboard (`:204`), so this is **P3/informational**: product frames do not overflow; the 28 px inner overflow is clipped decoration. |
| E3 | FAIL | **FAIL** | 390 frame content box still **374 px** (390 − 2×8 px bezel, `:66`); measured frame `scrollWidth` 374. Readability half of the item is fixed (R2.2) — **P2** now. |
| E4 | FAIL | **FAIL** | 768 landing header still has **0** nav links and no Sign in (**M** `l768navLinks 0`, real shows links at ≥768); teacher 768 still lacks the required floating pill bar; student 768 still 2 tiles / no Ask row. |
| E8 | FAIL | **FAIL** | ✅ Occlusion fixed (paint-order grid) and 390 hero fixed; ❌ student 1440 clipping **worsened**: `.student-main` `scrollHeight 916 / clientHeight 818` → **98 px clipped** (was 50) — the Companion card and pixel-card bottom are cut by the fixed 820 px frame (`:146`). Type growth from the 11 px floor caused it. |
| E5 | NOT VERIFIED | **NOT VERIFIED** | No 1024 render exists and none is now required under the declared artboard scope — not a missing deliverable. Caveat: `system-spec.md:556` still claims a 1024 board render. |
| E7 | NOT VERIFIED | **NOT VERIFIED** | Same for 1920: only the §5 behaviour row exists; no render required under the declared scope. |
| F1 | FAIL | **FAIL** | **M**: all depicted controls ≥44 high (29 min-height:44 declarations, 0 below); 32/33 ≥44 in both axes; the "📚" control is **39.8 × 44** (`:463`). **P3**. |
| F2 | FAIL | **PASS** | `:focus-visible` rule added (`:24`), applies to all 14 real anchors; ring plant-600 vs white/canvas/plant-50 = **5.27 / 5.05 / 4.81** (all ≥ 3:1); plant-600 on forest-800 = 2.77 < 3 — must switch to lime-400 on the dark active pill (spec §14.2), which the board does not exercise today because that pill is a span. |
| F3 | FAIL | **FAIL** | Heading outlines unchanged — landing 1440 `[h1,h3]` (`:275,:288`), student 1440 `[h1,h3,h2×4]`, student 390 `[h1,h3]`; teacher frames correct. **P2**. |
| F4 | FAIL | **FAIL** | `aria-current` now 5 ✅, but header/main/footer still **0/0/0** and all 3 `<nav>` elements still have no `aria-label` (**M** `navLabels ["","",""]`). |
| F5 | FAIL | **PASS** | 0 failures of **291** measured text/background pairs (was 2 × 4.30). The `.lfrow` labels are now `ink-soft` (`:100`) = 8.05:1. |
| F6 | FAIL | **FAIL** | **1 of 291** text elements < 10 px: ring label "2/3" at 9 px (`:471`). CSS floor is 11 px. **P3**. |
| F8 | FAIL | **PASS** | **25 SVGs, 0 missing `aria-hidden`** (was 20 unlabelled). Note: the 📚 control (`:463`) still needs a real accessible name (`aria-label="Lesson material"`) in implementation. |
| F10 | FAIL | **FAIL** | Skip link still absent (grep 0); no labelled form control depicted ("Join a class" `:419` with no code field); mobile nav items remain non-semantic spans. **P2**. |
| G1 | FAIL | **FAIL** | Gradient measured `rgb(233,245,208) → rgb(242,248,230) → canvas` (`:20`), not the spec's lime-50 → mint-50 → canvas; warn chip `#fdf1e3`/`#8a5a13` (`:136`); `--lime-300`/`#f0f7df` still declared (`:9,:21`). |
| G2 | FAIL | **FAIL** | Declarations stale/contradictory: specimen renders 24 labelled "22" (`:235`); density table 22 and 14–22 (`:258-259`); actual cards 24 (`:33,:84`), tiles 16, hero 20 (`:152`). |
| G3 | FAIL | **PASS** | `--shadow-card` (`:17`) and `--shadow-float` (`:18`) now have **exactly** the token values of `--shadow-soft` / `--shadow-lift` (measured computed strings match). Only the variable names differ. |
| G4 | FAIL | **FAIL** | CSS floor 11 px ✅ but 23 sizes and 17 unmapped; the 7-role scale is still not the used scale. |
| G5 | FAIL | **FAIL** | Unchanged known delta: no `@font-face` / webfont — `document.fonts.size 0`; canvas width "Geist" 184.8 == unknown-font 184.8 (Segoe 202.6). Captures remain fallback-face. **P2**. |
| G6 | FAIL | **PASS** | Teacher cards now **16 px** (`:120,:126`), no 24 px cards, no pill CTA, chips pill-allowed — the 13 px card that failed is gone. KPI 12 px at 390 is within the ≤18 rule (declaration mismatch recorded under D8/G2). |
| G8 | FAIL | **FAIL** | Student `h2` 12.5 px (`:127`) still smaller than hero `h3` 17 px (`:154`). |
| G9 | FAIL | **FAIL** | `.objrow p` line-height still 1.45 (`:141`). **P3**. |
| F12 | NOT VERIFIED | **NOT VERIFIED** | No 320 artefact; artboard is fixed 1440. |
| P4 | NOT VERIFIED | **NOT VERIFIED** | `git status` still shows pre-existing modifications across `src/` (`globals.css`, `page.tsx`, `student/page.tsx`, `teacher/page.tsx`, shells, renderer…) and no clean baseline for this workstream; QA cannot attribute or clear them. |

### R4. What still stands (P0/P1 only)

| Priority | ID | What still stands |
|---|---|---|
| **P0** | **A1** | The landing 390 frame renders the student app's bottom navigation (Home active) — an app shell on the marketing page — and the landing header still has no Sign in below 1440. |
| **P1** | A3 | Progress rings read "2/3" (`:292,:382,:471`) while the same screen says "1 of 3 completed" (`:386,:391`); landing still says "2 of 3 complete" (`:295,:323`). Label the ring "2 of 3 started" or set it to 1/3, and reconcile the landing inset. |
| **P1** | A6 | Teacher 390 drops two of the four real KPIs (`:578-579`); 768/390 "Needs attention" uses classroom-detail evidence chips (`:563-564,:583-584`) instead of lesson/challenge rows. |
| **P1** | A7 | Landing ledes still rewritten at 768 (`:319`) and 390 (`:341`); one of three approved pillars still missing at 768 (`:327-328`). |
| **P1** | B1 | "Review" and "Dismiss" (`:515`) are still invented teacher actions. |
| **P1** | E4 | 768 landing loses the three nav links and Sign in that the real product shows at ≥768; teacher 768 still has no floating pill bar. |
| **P1** | E8 | Student 1440 clips **98 px** of content (was 50) — raise the frame height or reduce content height; a board must not hide the Companion card. |
| **P1** | F4 | No `header`/`main`/`footer` landmarks and no accessible names on the three `<nav>` elements (acknowledged known delta, but it is an accessibility-floor item). |
| **P1** | G1 / G2 / G4 | Non-token gradient + warn chip + fake token; radius declarations stale (specimen "22" on a 24 px swatch, density table 14–22); 17 of 23 type sizes unmapped to the 7 roles. The board's rendered system still differs from the spec that calls itself the value authority. |
| **P1** | D4 / D6 / D7 / D8 / D10 | 5 undeclared radii; 17 undeclared type sizes; cross-width and cross-screen inconsistencies; `.hero2` 20 px vs 24 and teacher-390 KPI 12 px vs 16; three non-token colour sources. |

**P2:** A5 (768/390 KPI abbreviations), A8 (omitted landing sections not captioned), A10 (stem depiction undeclared / absent at 768–390), C8 (own "Never" rules), D5 (icon sizes), D9 (off-grid spacing), E3 (374 px content box), F3 (heading skips), F10 (skip link / form semantics), G5 (Geist not embedded — known), G8 (h2 < h3).
**P3:** E2 (sheet overflow, now declared by design), F1 (39.8 px-wide icon control), F6 (one 9 px SVG label), G9 (1.45 line-height).

### R5. E5/E7 ruling under the declared artboard scope

Under the new header statement (`:204`) the artefact is a **fixed 1440-wide artboard**; 1024/1920 renders are no longer missing deliverables, and the responsive contract for them stays in §5 (and spec §13). **E5 and E7 therefore remain NOT VERIFIED rather than FAIL** — there is still no render to measure, but nothing in the board claims one. **One other artefact still claims those widths:** `system-spec.md:556` ("the board shows 390 (student), 1024 and 1440 (landing, teacher)") — this is now false and should be corrected; `system-spec.md:582` (§17.17) is also stale (it describes 22 px radii, 8–11 px labels and 38 px buttons that the cycle-2 board has fixed). No PNG capture claims 1024/1920 either (all seven remain 1600 px wide and only cover 1440/768/390).

### R6. Regression check on cycle-1 PASSes

No regression found. Fresh evidence: images 3/3 load (960×640, all inside student frames); anchors 14/14 `href="#"`; contrast 291 pairs / 0 fails; monetisation + game vocabulary 0 hits; animation/transition declarations 0; remote URLs 0; forbidden v1 labels 0; join codes unchanged; `aria-current` 5; heading content unchanged. The only movement among PASS items is the *amount* of student-1440 clipping (50 → 98 px), which belongs to the already-failing E8 and is recorded there.

### R7. Scope statement for cycle 2

QA edited **one file only**: this `qa-report.md` (new top section). No board, spec, source, CSS, token, dependency, database or commit change was made by QA, and no fix was applied. Every cycle-2 verdict above names its method (M/V/C) and its evidence.

---

## 0. Verdict summary (cycle 1 snapshot)

> Cycle-1 figures below (40 PASS / 37 FAIL / 4 NOT VERIFIED) describe the **pre-cycle-2** file. Current status is in **Re-audit (cycle 2)** above: **46 PASS / 31 FAIL / 4 NOT VERIFIED**.

| Verdict | Count | Items |
|---|---|---|
| **PASS** | **40** | A2, A4, A9, A11, A12 · B2, B3, B4, B5, B6, B7, B8 · C1, C2, C3, C4, C6, C7 · D1, D2, D3 · E1, E6 · F7, F9, F11 · G7 · H1–H8 · P1, P2, P3, P5, P6 |
| **FAIL** | **37** | A1, A3, A5, A6, A7, A8, A10 · B1 · C5, C8 · D4, D5, D6, D7, D8, D9, D10 · E2, E3, E4, E8 · F1, F2, F3, F4, F5, F6, F8, F10 · G1, G2, G3, G4, G5, G6, G8, G9 |
| **NOT VERIFIED** | **4** | E5 (no 1024 render), E7 (no 1920 render), F12 (no 320 artefact), P4 (source-change provenance) |

**Direction:** the board is a genuine improvement over v1 — the real terminology is in, the streak is gone, sample data is declared, the teacher composition is much closer to `/teacher`, and the pixel art is contained at 1440. It is **not approvable as-is**: **5 P0 findings and 20 P1 findings** would ship a broken mobile student screen, a contradicting pixel-path story, and a failed accessibility floor.

### 0.1 The one finding that matters most

`sections/system-spec.md` §17.17 **already documents** that the rendered board still carries values the spec retires (22 px cards, board-local shadows, 8–11 px labels, 38 px buttons) and declares itself "the value authority where they differ." That means **what the owner sees in the board is not what the spec approves**. Approving the rendered board approves
- 22 px card radii (spec: 24),
- `--shadow-card`/`--shadow-float` (spec: `--shadow-soft`/`--shadow-lift`),
- 8–9.5 px labels (spec floor: 11 px micro / 12 px meta),
- 32–42 px controls (spec floor: 44 px).

Six FAILs below are exactly this gap (D4, D8, F1, F6, G2, G3). Either the board is regenerated to the spec, or the spec's authority claim is what gets approved — the two cannot both be true at handoff.

---

## 1. Method (what was measured, and how)

| Method | Detail |
|---|---|
| **Rendered measurements (M)** | Headless Microsoft Edge **157.0.4341.46** driven over CDP, board loaded from `file:///`, `Emulation.setDeviceMetricsOverride` at 390 / 768 / 1024 / 1440 / 1920, then `getBoundingClientRect()` and `getComputedStyle()` on the live DOM. Screenshots and JSON written to `%TEMP%\nabta-qa\` only — **nothing was written into the repo**. |
| **Frame captures (V)** | Each of the 9 depicted frames captured at 2× via `Page.captureScreenshot` with a clip on its bounding box (`v2f-frame0…8.png`). The board's own PNG captures were also opened: `v2-landing-1440.png`, `v2-student-1440.png`, `v2-teacher-1440.png`, `v2-landing-responsive.png`, `v2-student-responsive.png`, `v2-teacher-responsive.png` — all are **1600 px wide**; the "responsive" set contains only 768 + 390; there is **no 1024 and no 1920 capture anywhere in the folder**. |
| **Contrast (M)** | WCAG 2.1 relative-luminance arithmetic run on every text-bearing element inside a `.frame`: rendered `color` composited over the nearest opaque ancestor background (alpha composited up the tree), threshold 4.5:1 body / 3:1 large. 288 text elements audited; 286 pass, 2 fail. |
| **Code inspection (C)** | The board HTML/CSS (line numbers cited), `system-spec.md`, and the NABTA source facts frozen in `qa-checklist.md` §1 (verified in Phase 1 against `src/app/student/page.tsx`, `src/app/teacher/page.tsx`, `src/app/page.tsx`, `src/features/landing/components/*`, `src/components/shells/*`, `src/components/workspace-shell.tsx`, `src/features/learning-path/components/*`, `src/components/ui/index.tsx`, `src/app/globals.css`). |
| **Limits** | The board is a static proposal. Runtime behaviour of the future app (focus order in a browser, live data, animation smoothness) is **not** claimed anywhere in this report; those items are marked NOT VERIFIED. |

Commands are reproducible from `%TEMP%\nabta-qa\measure3.mjs <absolute path to design-board.html> <prefix> 390 768 1024 1440 1920`, `probe.mjs`, `probe2.mjs` (probe outputs: `v2-probe.json`, `v2-probe2.json`, `v2f-measure.json`).

---

## 2. Prioritised correction list

### P0 — blocks approval

| # | Finding | Evidence | Suggested correction (owner = implementer, not QA) |
|---|---|---|---|
| **P0-1** | **Landing proof card's XP chip is covered by the decorative lime circle.** The most prominent data label on the landing page is unreadable: "⚡ 102 XP" shows as "102" with the chip's right 47 px painted over. | **M**: decorative SVG `x 1423→1503, y 917.7→997.7` (80×80) vs `.lchip` `x 1402.3→1470, y 962.7→987.7` → **47 × 25 px overlap**; confirmed in `v2f-frame0.png` (chip text clipped). Decorative element: `design-board.html:296`; chip: `:285`. | Move the decoration out of the card's text box (e.g. `top:-40px;right:-40px` and `z-index` below the card, or drop it entirely — spec §1.5 allows at most one lime-400 shape "never behind text"). |
| **P0-2** | **Pixel art becomes "Your stem" on mobile and tablet.** At 768 and 390 the only path card is titled "Your stem" and contains **only the world image** (`hasNodes: 0`); the desktop version is a separate card titled "Pixel-art path — EXISTING FEATURE". The story the board tells is true at 1440 and false at the other two widths. | **M**: `.pathcard` with `img`: 1440 title "Pixel-art path", 768/390 title "Your stem", `hasNodes 0`; images at `design-board.html:452` and `:481` sit inside the stem card (desktop at `:405`). **V**: `v2f-frame4.png`, `v2f-frame5.png`, `v2-student-responsive.png`. | On 768/390 keep two separate elements: the DOM stem node list (or a compact version of it) **plus** a card explicitly labelled as the existing pixel-art feature — never the art as the stem itself. |
| **P0-3** | **Student 390 hero card is unreadable.** The flex row squeezes three children; the lesson title column is 58 px wide, so "Food chains and energy transfer" renders one word per line and the description is a 47 px column. | **M**: `.hero2 .inner` 326×128; `h3` **58.2 px** wide, `h 105`; `.desc` **46.8 px** wide; eyebrow 71 px. **V**: `v2f-frame5.png` / `v2-student-responsive.png`. Markup: `design-board.html:462-470`. | Stack the hero at 390 (`flex-direction:column`, title full width, ring below or top-right absolute) and let the description sit under the title. |
| **P0-4** | **Accessibility floor breached on the depicted controls.** 24 of the board's 33 depicted buttons are below the 44 px floor, including the product's primary action on landings and cards. | **M**: heights 32/34/36/38/40/42 px — e.g. "Start lesson" 38, "Enter NABTA" 40 & 42, "Open stem" 32, "Join a class" 34, "Dismiss" 36, "Create" 32. 25 `min-height` declarations below 44 in CSS (`design-board.html:95,49-52,398,418,423,513,520,529,535,549,571`). The board's own system strip says "44 px min" (`:251`) and spec §4.4 forbids 32–36 px buttons — the board contradicts both. | Use 44 px (`min-h-11`) for every control, 48 px for floating-bar items; delete the 32–38 px sizes. |
| **P0-5** | **Teacher KPI label is not the product's label, and one KPI is missing.** Desktop shows "Student places" where the real page says **"Students joined"**; the real strip has **four** KPIs (Classes · Students joined · Lessons awaiting review · Challenges awaiting action), the board shows three. | **M/C**: `design-board.html:504` ("Student places"), `:505`, `:506`; real source `src/app/teacher/page.tsx:142-159` (four `<div>` KPIs, label "Students joined"). Under 768/390 the labels are additionally abbreviated ("Awaiting review", "Challenges", "Students") and hints truncated ("no approved objectives", "draft or approved") — `:556,:557,:577`. | Restore all four real labels + full qualifiers at every width; use 4-up/2-up/2-up tiles per spec §7.1 rather than deleting KPIs. |

### P1 — fix before handoff

| # | Finding | Evidence | Suggested correction |
|---|---|---|---|
| **P1-1** | **Invented teacher actions and states.** "Review" and "Dismiss" buttons in the Needs-attention card, and "OPEN" status chips in the Create card, do not exist on `/teacher`; the real Needs-attention is a summary band, and Create is a `details` disclosure with real forms. | **C**: `design-board.html:513` (`Review`, `Dismiss`), `:533-534` (`Open` chips); real: `src/app/teacher/page.tsx:162-170` (attention band, no buttons), `:238-279` (single `<details>` create). | Remove Dismiss; make Review a real link (or drop); replace the Create card with the real two-form disclosure. |
| **P1-2** | **Landing mobile page contains the student app's bottom navigation.** A marketing page renders Home/Learn/Ask/Profile with Home active, and has no "Sign in". | **C**: `design-board.html:356` inside the landing 390 frame; real landing has no bottom nav (`src/app/page.tsx`), header always shows Sign in (`site-header.tsx`); spec §10.1 requires Sign in at all widths. **M/V**: `pnavInLanding: true`, `signInCount [1,0,0,0,…]`. | Delete the bottom bar from the landing frames; add Sign in to 768/390 headers. |
| **P1-3** | **Landing 768 drops the three section nav links that the real product shows at ≥768**, and no floating pill bar appears on the 768 teacher frame (required below 1024). | **M**: `l768navLinks: 0`; real header `hidden md:flex` shows at 768 (`site-header.tsx`); spec §13.1 "768: links visible", §10.4 "<1024: top bar **plus** pill bar". **V**: `v2f-frame1.png`, `v2f-frame7.png`. | Show the nav at 768; add the pill bar to teacher 768 or state the crop. |
| **P1-4** | **Landing copy/claims change at 768/390.** The real lede and headline are kept at 1440 but shortened at 768 and 390, and the 768 pillars drop one of the three approved pillars. | **C**: `:318` ("Each assigned lesson becomes the next step…"), `:339` headline "One path. Visible progress." (drops "Every student."), `:340` short lede, `:326-327` 2 of 3 pillars. Real copy: `hero.tsx:14-20`, `pillars.tsx:3-19`; the approved rule is F1.1 copy unchanged (`brainly-direction.md:55`). | Use the approved headline/lede/pillars verbatim at every width (reflow, do not rewrite). |
| **P1-5** | **Sample-data arithmetic is inconsistent on the student path.** "2 of 3 complete" / ring "2/3" while the node list shows exactly **one** completed node (Fractions), one current (Ecosystems), one locked (Decomposers). | **C**: `:294` "2 of 3 complete"; `:390` "2 of 3"; `:392` COMPLETED (Fractions), `:393` CURRENT (Ecosystems), `:394` LOCKED (Decomposers). Real page computes completed from graded submissions and prints "{completed} of {n} complete" (`src/app/student/page.tsx:279,308`). | Either mark two nodes completed, or change the counter to the "started" count and label it "2 of 3 started". |
| **P1-6** | **Needs-attention content on 768/390 is classroom-detail evidence, not `/teacher` content.** It shows objective statements with "NEEDS SUPPORT"/"INSUFFICIENT" chips, while the 1440 version shows lesson/challenge rows. | **C**: `:561-562` (768), `:581-582` (390) vs `:511-512` (1440); real /teacher attention lists lessons/challenge sets (`teacher/page.tsx:164-168`); the evidence chips live in `/teacher/classrooms/[id]`. **V**: `v2f-frame7/8.png`. | Use the same `/teacher` attention content at all widths; if classroom evidence is shown, label it with its route. |
| **P1-7** | **No focus indicator is defined anywhere.** A keyboard user gets no visible focus on any of the three screens. | **M/C**: `focusRuleCount: 0` (no `:focus`/`:focus-visible` rule in the board's 157 rules); spec §14.2 requires a 2 px `plant-600` ring, offset 2. | Add the ring to every interactive element (and to the depicted controls once they are given real semantics). |
| **P1-8** | **No landmarks, no accessible names, no `aria-current`.** The depicted app shells have `header 0 / main 0 / footer 0`; the three `<nav>` elements are unlabelled; no active nav item exposes `aria-current`. | **M/C**: measured `landmarkCounts {header:0, main:0, footer:0, nav:3, navLabels:[null,null,null], ariaCurrent:0}`; real shells use `<nav aria-label="Student">` + `aria-current` (`student-shell.tsx:112,204`; `workspace-shell.tsx`). | Use real landmarks and labels; mark the active item. |
| **P1-9** | **Two body-text contrast failures (4.30:1 < 4.5).** The landing product card's "Your stem" / "Achievements" sublabels put `ink-muted` `#66736d` on `surface-muted` `#f1efe8` — the exact pair the spec prohibits (§14.4, §17.6). | **M**: 2 pairs at **4.30** (`font 9.5px`), element `.lfrow span`; spec's own table lists this pair at 4.31 as prohibited. | Use `ink-soft` on the muted tiles (8.05) or move the label to a mint/surface background. |
| **P1-10** | **98 of 288 text elements (34 %) render below 10 px**, including 8 px KPI labels and 9 px status chips. | **M**: `smallText 98 / 288`; 45 CSS declarations at 8/8.5/9/9.5 px (`design-board.html:41,43,46,56,67,92,94,99,120,122,132,133,161,165,182,186,190,227,345,352,353,392-394,459,475-477,576-587`). Spec §17.5 itself calls this a defect. | Raise to the spec roles: micro 11, meta 12, body 14 — 8–9.5 px is not a product size. |
| **P1-11** | **Student 1440 content is clipped by 50 px** — the aside's last card ("Companion") and the pixel card's bottom edge are cut off by the fixed 820 px frame with `overflow:hidden`. | **M**: `.student-main` `scrollHeight 868 / clientHeight 818` → **50 px clipped** (`design-board.html:145`); visible in `v2f-frame3.png`. | Raise the frame height (or reduce card padding) so nothing is clipped; a design board must not hide content. |
| **P1-12** | **Geist is not rendered by the board.** No `@font-face` and no font request exist; the measured "Geist" line width equals the unknown-font width (184.8 = 184.8), while Segoe UI measures 202.6. All seven captures are therefore in a fallback face. | **M/C**: `document.fonts.size 0`, `faces []`, canvas width test in `v2-probe.json`; CSS declares Geist at `design-board.html:19`. | Embed or reference Geist for the review artefact, or state in the capture captions that the type face is approximate. |
| **P1-13** | **No 1024 and no 1920 render exists**, although the board claims five-width coverage (§5 table) and the spec's §16 says the board "shows … 1024 and 1440 (landing, teacher)" — it does not. | **V**: folder contains 1440 + 768 + 390 captures only (all 1600 px wide); frame widths measured `1440/768/390` ×3. | Add 1024 and 1920 frames/captures, or correct spec §16 and state that those widths are annotated, not rendered. |
| **P1-14** | **Declared system ≠ used system.** 15 distinct radii (declared 8/12/16/24/full), 27 font sizes (declared 7 roles), 4 shadow values where the declared token values are not used, and a non-token gradient. | **M/C**: radii `6,8,9,10,11,12,13,14,16,18,20,22,24,34,999`; fontSizes `8…50` (27 values); `--shadow-card/--shadow-float` (`:17-18`) instead of `--shadow-soft/--shadow-lift`; canvas gradient `rgb(233,245,208) … rgb(242,248,230)` = v1 `#e9f5d0/#f2f8e6` (`:20`), which spec §1.5 replaces. | Regenerate the board's CSS from the spec's token set (spec Appendix B) before any visual approval. |
| **P1-15** | **Non-token colours on product surfaces**, plus a fake token name. | **M/C**: warn chip `#fdf1e3`/`#8a5a13` (:135) — spec §17.3 retires these; decorative `#f2ffd0` (:296) — spec §1.5 retires; `--lime-300:#dff98f` (:9) is not a token and is unused; `--f0f7df` (:21) not a token. | Use `gold-50`/`gold-700` and `lime-400`; delete the dead variables. |
| **P1-16** | **Icon sizes outside the four allowed sizes.** | **M/C**: rendered `width` values 14, 15, 17, 18, 19, 26, 36 (plus the 44-viewBox rings and an 80 px decoration); allowed 16/20/24/28 (`icon.tsx`; spec §11). | Snap to 16/20/24/28. |
| **P1-17** | **Student rail active state uses the teacher accent** (`plant-50` / `plant-700`) — the one place where the two-accent law leaks. | **M**: `.rlink.on` computed `bg rgb(237,247,241)` = plant-50, `color rgb(26,95,67)` = plant-700 (`design-board.html:113`); spec §10.3/§17.14 specify `lime-50`/`forest-800`. | Use the lime active treatment on the student rail. |
| **P1-18** | **Heading outline skips levels** in the landing and student frames (`h1 → h3`, no `h2`). | **M**: per-frame outlines — landing 1440 `[h1,h3]`; student 1440 `[h1,h3,h2,h2,h2,h2]`; student 768 `[h1,h3]`; student 390 `[h1,h3]` (`design-board.html:287,378`). | Use `h2` for card titles under the page `h1`; keep one `h1` per screen. |
| **P1-19** | **Most decorative SVGs are not hidden from assistive tech**, and one icon-only control has no accessible name (an emoji in a span). | **M/C**: 26 SVGs, only 6 `aria-hidden="true"`; 22 inside frames; e.g. brand marks at `:267,312,335,366,494…`; the "📚" control at `:462` is a bare span. | Add `aria-hidden="true"` to decorative icons; give icon-only controls an `sr-only` label. |
| **P1-20** | **No skip link, and no labelled form control** on the landing depiction (the real page has a skip link; "Join a class" is shown without the real code input). | **M/C**: `skipLink: 0`; real skip link `src/app/page.tsx:12-19`; "Join a class" button at `:418` with no input; real form `student/page.tsx:369-374`. | Add the skip link; depict the join-code field with its label. |

### P2 — should fix

| # | Finding | Evidence |
|---|---|---|
| P2-1 | Student tile sublabel deviates from real copy: "2 of 3 lessons" vs real "2 of 3 complete". | `design-board.html:385`; real `student/page.tsx:279`. |
| P2-2 | XP subline adds "XP": "Level 2 · 98 XP to next" vs real "Level {n} · {toNext} to next". | `:371`; real `ui/index.tsx:227-229` (the maths 102 % 100 → 98 to next is correct). |
| P2-3 | "What your answers show" content format deviates: board shows lesson names + "83% correct", real shows **objective statements** + "correct/total" fraction. | `:412-413`; real `student/page.tsx:346-357`. |
| P2-4 | Teacher header meta line "Studio · teacher · 3 classes · last analysis 3 Nov 2026, 08:46 PM" is not part of the real `/teacher` header (the real header is eyebrow + title + description); last-run data exists per lesson in the objectives panel. | `:500`; real `teacher/page.tsx:129-136`; `agent_runs` lastRun in `page.tsx:104-108`. |
| P2-5 | Student rail omits the real "Not available yet" destination list (Leaderboards, Competitions, Shop, Profile, More). | Real `student-shell.tsx:32-38,135-144`; grep "Not available yet" → 0 in board. |
| P2-6 | Student 768 frame drops the "Your stem" tile (real 3-up tiles at all widths) and the "Ask NABTA" quick-action row. | `design-board.html:446-449` vs `:384-388`; measured 2 tiles, 0 quick actions. |
| P2-7 | Tile icon semantics drift (Material uses `book`, real uses `layers`; stem uses `path`, real uses `progress`); not a family violation, only a mapping one. | `:385-387` vs `student/page.tsx:276,283,290`. |
| P2-8 | The 768 landing lede/8 px hints and the 768 student/teacher frames are cropped by fixed heights, so "responsive" captures show only above-the-fold; the board does not say so. | Frames `height:620px` (`:64`); captures. |
| P2-9 | Student h2/h3 hierarchy is inverted by size (card `h2` 12.5 px vs hero `h3` 17 px). | `:126` vs `:153`. |
| P2-10 | Row body line-height 1.45 (below 1.5) on wrapping teacher row text. | `:140` (`.objrow p`). |
| P2-11 | Radius scale in the board's own specimen (12/16/**22**/pill) contradicts the spec (8/12/16/**24**/full). | `:229-236` vs `system-spec.md:141-147`. |
| P2-12 | `board-v2-full.png` is 1600×6482 — a very tall artefact; the section captures are easier to review, but the folder gives no 1024/1920 section captures. | PNG header measurement. |
| P2-13 | Alt text on the pixel image describes *preservation* ("preserved unchanged inside a feature card") rather than what the image shows; acceptable but not ideal for a screen-reader user. | `:405,452,481`. |
| P2-14 | Teacher 390 uses 2 KPI tiles where the spec's 2-up rule implies four tiles in two rows; it silently drops two real metrics. | `:576-577`; spec §13.3. |

### P3 — note only

- Duplicate "Your stem" label on the student screen (tile + path card) is acceptable but on 768/390 the same label names the pixel-art card (see P0-2) — the ambiguity is the symptom, not the label.
- The board's "Never: one-off radii or type sizes" (`:608`) is contradicted by its own rendering (see C8) — keep the rule, fix the artefact.
- The decorative lime circle also appears beside the 1440 student header? It does not; only on the landing card.
- Board chrome colours (`#efece4` page, `#d9d4c8` section rule, `#10201a` bezel) are permitted scaffolding per spec §16 — not counted as violations.

---

## 3. Claim-by-claim check of the hand-off description

| Claim received | Verified? | Evidence |
|---|---|---|
| Labels now real ("Your stem", "Achievements", "What your answers show", "Your classes", "Ask NABTA") | ✅ **true** | `design-board.html:385,387,411,416,427`; grep "Your learning path" = 0, "Awards" = 0 |
| Streak removed; Achievements count only | ✅ **true** | no "streak" text; `:387,:421` show counts only; no badge names |
| Pixel art is a separate contained card, not the home canvas | ⚠️ **true at 1440 only** | 1440: separate card `:401-407`, area 12.4 % of frame; **768/390: art sits inside the "Your stem" card**, nodes 0 (`probe2`) — see P0-2 |
| Student path is a DOM node list (completed/current/locked) with "Single lane" note | ✅ at 1440; ❌ at 768/390 | `:389-400`; absent at `:450-453`, `:479-482` |
| Teacher mirrors real composition with exact qualifiers | ⚠️ **partly** | qualifier strings exact (`:504-506`), but label "Student places" ≠ real "Students joined", 3 KPIs not 4, and 768/390 attention content is classroom evidence — see P0-5, P1-6 |
| Evidence/targeted-practice cards removed from /teacher | ✅ **true at 1440** | `:508-537`; but evidence chips reappear in 768/390 attention rows |
| Landing hero copy is the real F1.1 copy | ✅ at 1440; ❌ at 768/390 | `:274-275` exact; `:318,:339,:340` altered — see P1-4 |
| Image path 5 levels, all three `<img>` load | ✅ **true** | 3 × `naturalWidth 960` (`probe`), path `../../../../../public/...`; `P5` PASS |
| Sample figures disclosed as sample data | ✅ **true** | `:203` ("…Personal figures below are sample data illustrating real states…") |
| 390/768/1024/1440/1920 renders exist | ⚠️ **partly** | 390/768/1440 yes; **1024 and 1920 do not exist** in the folder or the board |

---

## 4. Per-item verdicts

Evidence tags: **M** measured · **V** visually inspected · **C** code-inspected · **D** document/fact cross-check. Line numbers refer to `design-board.html` unless prefixed with `spec:` (`system-spec.md`).

### A. Fidelity to real NABTA features and data — 5 PASS / 7 FAIL

| ID | Verdict | Evidence |
|---|---|---|
| **A1** | **FAIL** | Every module maps to a real surface **except one**: the 390 landing frame renders the student app's bottom navigation (Home/Learn/Ask/Profile, Home active) at `:356` — a marketing page has no such bar (real landing: `src/app/page.tsx`; spec §10.1). **C/M/V** (`pnavInLanding: true`; `v2f-frame2.png`). Additional omissions: no "Not available yet" list (real `student-shell.tsx:135-144`), "Sign in" only at 1440 (`signInCount [1,0,0,0,…]`). |
| **A2** | **PASS** | All five required labels exact: "Your stem" `:385,390,451,480`; "Material" `:386,447`; "Achievements" `:387,421,448`; "Ask NABTA" `:427,462`; "What your answers show" `:411`; "Your classes" `:416`. Forbidden v1 strings absent (grep: "Your learning path" 0, "Awards" 0). **C** — two copy deviations registered as P2-1/P2-2, not label substitutions. |
| **A3** | **FAIL** | "2 of 3 complete" (`:294`) and ring "2/3" (`:391`) vs the node list: 1 COMPLETED, 1 CURRENT, 1 LOCKED (`:392-394`) — a page that renders "2 of 3 complete" cannot also render only one completed node (real rule: `student/page.tsx:279,308`). Otherwise arithmetic is sound: 102 % 100 = 2 → "98 to next" ✓ (`:371`); 3 nodes = 3 lessons ✓. **C/M** |
| **A4** | **PASS** | Join codes `77E710`, `10C6E9`, `F99CB2` all match `^[A-Z0-9]{6}$` (`:517-519`); real input is `maxLength={6}` (`student/page.tsx:371`). **C** |
| **A5** | **FAIL** | Real label "Students joined" is rendered as "Student places" at 1440 (`:504`; real `teacher/page.tsx:146-147`). Hints are exact at 1440 (`student places across your classes`, `no approved objectives yet`, `draft or approved, not published` ✓) but truncated at 768 (`:556-557`) and 390 (`:576-577`, labels "Students", "Classes" only). **C/M** |
| **A6** | **FAIL** | Real `/teacher` has **four** KPIs (`teacher/page.tsx:140-160`); board shows 3 (`:503-507`) and 2 at 390 (`:575-578`). The "Needs attention" content is right at 1440 but swaps to classroom-detail evidence at 768/390 (`:561-562`, `:581-582`) with no route label. The "Create" card invents "OPEN" chips (`:533-534`) instead of the real two-form disclosure. **C/V** |
| **A7** | **FAIL** | 1440 headline/lede/pillars are the approved F1.1 copy verbatim (`:274-275`, `:300-302` ✓). At 768 the lede is rewritten (`:318`), at 390 the headline drops "Every student." (`:339`) and the lede is rewritten (`:340`); the 768 pillar set shows 2 of 3 (`:326-327`). Real copy: `hero.tsx:14-20`, `pillars.tsx:3-19`; rule: `brainly-direction.md:55`. **C** |
| **A8** | **FAIL** | The landing depiction shows hero → pillars → footer. The real page also has Students, Teachers, How it works and a closing CTA (`src/app/page.tsx:10-24`); none is depicted and the frame is not captioned as a partial view (caption only says "Gradient canvas…", `:263`). **C/V** |
| **A9** | **PASS** | Both real supporting modules are present: "What your answers show" `:410-414`, "Your classes" `:415-419` (real: `student/page.tsx:345-376`). Content format deviation registered (P2-3). **C** |
| **A10** | **FAIL** | The board depicts a compact single-lane chip list with the note "Single lane — the next node opens when the work is complete" (`:397`), but it does not state that the live module is a vertical bottom-up stem rail, and it prints status words the live module does not (COMPLETED/LOCKED; live: "Current" pill + lock icon + explanation, `lesson-stem.tsx`). At 768/390 the progression depiction disappears entirely (see P0-2). **C** |
| **A11** | **PASS** | Every number maps to a real column: XP/level (`profiles.xp/level`), `2 of 3` (assignments/submissions), `6 answers · 83 %` (student_answers/submissions), join codes (`classrooms.join_code`), `last analysis 3 Nov 2026` (`agent_runs.created_at`). Placement of the meta line is a P2 observation (P2-4). **C** |
| **A12** | **PASS** | "Hello, student" placeholder + explicit sample-data disclosure in the board header (`:203`); avatar initial from `display_name` (real `ui/index.tsx:248`). **C** |

### B. No invented functionality — 7 PASS / 1 FAIL

| ID | Verdict | Evidence |
|---|---|---|
| **B1** | **FAIL** | Invented actions/states: "Review" + "Dismiss" (`:513`), "OPEN" chips (`:533-534`), and the landing bottom navigation (A1). Additionally **29 of 33 depicted controls are non-semantic spans** (`pseudoControls`), i.e. the board draws controls the real code cannot render as controls yet. **C/M** |
| **B2** | **PASS** | Every `href` is `"#"`; no nonexistent route is depicted (`a` tags: 14, all `#`). No `/student/leaderboards`-style links. **C/M** |
| **B3** | **PASS** | "Ask" is shown enabled and the enabling condition is visible (active lesson card with "Start lesson", `:376-383`) — the real rule is Ask deep-links to the current assignment and disables without one (`student-shell.tsx:95`). Static board cannot show the disabled state; noted. **C** |
| **B4** | **PASS** | Regex sweep for upgrade/pro/premium/trial/price/subscribe: 0 hits (the 9 "energy" hits are lesson content "energy transfer"). **C** |
| **B5** | **PASS** | The only visualisations are the progress ring ("2/3") and the XP chip — both map to computed product figures (`completed/total`, `profiles.xp`); no invented chart or trend. Ring-vs-nodes inconsistency is scored under A3, not here. **C** |
| **B6** | **PASS** | Companion is depicted only as a card tied to "Ask NABTA" with "Explains the lesson — never gives challenge answers" (`:426-427`) — within the real companion contract and F1.1 claims; no voice mode, no second assistant. **C** |
| **B7** | **PASS** | No streak; counters are `xp`, `level`, achievements count, assignments count, lesson count, join entries — all real fields (`student/page.tsx:32,59,286-293`). Achievement names are not invented. **C** |
| **B8** | **PASS** | Board header says "Proposal only — not implemented" (`:201`); no ship claims. **C** |

### C. Pixel-art path preserved, not the interface — 6 PASS / 2 FAIL

| ID | Verdict | Evidence |
|---|---|---|
| **C1** | **PASS** | Exactly 3 pixel-art references, all inside student frames (`:405`, `:452`, `:481`); none in landing or teacher frames. **C/M** |
| **C2** | **PASS** | Module area / frame area: **12.4 %** (1440), **17.1 %** (768), **12.3 %** (390) — all ≤ 40 %; no fixed/absolute full-bleed use. **M** (`probe2`) |
| **C3** | **PASS** | Real asset `public/assets/nabta/world/previews/world-preview.png` (natural 960×640), `object-fit:cover`, `image-rendering:pixelated` (`:405`); no recolour/filter/replacement art. **M/C** |
| **C4** | **PASS** | No coins/hearts/lives/energy/shop/loot/sprites outside the module. **C** |
| **C5** | **FAIL** | At 768/390 the pixel art **is** the "Your stem" card: card title "Your stem", `hasNodes 0`, image inside it (`:450-453`, `:479-482`). Desktop presents two separate cards (`:389-407`). The board therefore both (a) contradicts its own "EXISTING FEATURE" framing and (b) removes the real progression model at small widths. **M/V** (`probe2`: `cardTitle` 768/390 = "Your stem"; `v2f-frame4/5.png`) |
| **C6** | **PASS** | Narrative is unambiguous: "never the overall interface" (`:203`), "never as the home canvas" (`:361`), "never the shell" (`:610`); pixel art is not the canvas anywhere (C2). **D/C** |
| **C7** | **PASS** | All 3 images have non-empty alt (`:405,452,481`) naming pixel-art path/artwork, no interactivity claim (wording observation P2-13). **C** |
| **C8** | **FAIL** | The board's own "Never" list (`:608`: "one-off radii or type sizes", "inline hex in UI") is contradicted by its rendering: 15 radii, 27 type sizes, non-token gradient/warn/decor hexes (G1/G2/G4). Self-consistency is a binary requirement. **C/M** |

### D. One-product consistency — 3 PASS / 7 FAIL

| ID | Verdict | Evidence |
|---|---|---|
| **D1** | **PASS** | Same leaf path (`M12 20.5V11…`), same `plant-600` plate + white glyph at every appearance (36/32/30/28 px, radius 11/10/9/8 proportionally). Geometry and colours identical. **C/M** |
| **D2** | **PASS** | Two elevation depths + two lime state rings that mirror real product rings (`.av` `0 0 0 3px`, `.pnode` `0 0 0 3px`). No third *elevation*. Note: the two elevations are the retired `--shadow-card/--shadow-float`, not the declared tokens → scored under G3. **M/C** |
| **D3** | **PASS** | Primary CTA per screen is single-accent: landing lime (`:276`), student lime (`:379`), teacher plant (`:501`). Observation: the student rail's active item uses plant-50/plant-700 (P1-17). **M/C** |
| **D4** | **FAIL** | 15 distinct radii used: `6,8,9,10,11,12,13,14,16,18,20,22,24,34,999`. Declared set is 8/12/16/24/full (spec §3.1) or 12/16/22/pill (board `:229-236`). Undeclared: 6,9,10,11,13,14,18,20,22,34. **M/C** |
| **D5** | **FAIL** | Icon sizes rendered: **14, 15, 17, 18, 19, 26, 36** plus an 80 px decoration and three CSS-sized rings; 16 appears once, 20/24/28 never. Allowed by the icon family: 16/20/24/28 (`icon.tsx`; spec §11). Stroke 1.8 and `currentColor` are consistent ✓. **M/C** |
| **D6** | **FAIL** | 27 font sizes (8→50). Mapped to roles: 11,12,13,14,18,24,30; the other **21** (8,8.5,9,9.5,10,10.5,11.5,12.5,15,15.5,16,17,19,20,21,22,25,26,29,34,50) are undeclared. **M** |
| **D7** | **FAIL** | Same product differs across widths: tiles 3-up vs 2-up (missing "Your stem" tile, `:446-449`), "Ask NABTA" row absent at 768 (`:384-388` vs 768), KPI count 3→4→2, attention content changes (P1-6), rail item height 42 px vs 44 spec, status chips 9 px vs 8 px. **M/C** |
| **D8** | **FAIL** | Student/landing cards are 22 px (`:32`) not the declared 24; teacher 390 cards 13 px and KPIs 12 px (`:576-579`, measured) not 16; teacher density otherwise obeys (no pill CTA ✓, flat canvas ✓). **M** |
| **D9** | **FAIL** | Off-grid spacing against the 4 px base: paddings 22, 18, 14, 13, 11, 9, 8, 7, 6, 5 px (e.g. `:114` `padding:18px 22px`, `:157` `11px`, `:162` `13px`, `:181` `6px`, `:66` gap 22). **M/C** |
| **D10** | **FAIL** | Non-palette colours on product surfaces: gradient stops `#e9f5d0`/`#f2f8e6` (`:20`), warn chip `#fdf1e3`/`#8a5a13` (`:135`), decoration `#f2ffd0` (`:296`), fake token `--lime-300 #dff98f` (`:9`). Board chrome hexes are permitted (spec §16). **M/C** |

### E. Responsive coverage — 2 PASS / 4 FAIL / 2 NOT VERIFIED

| ID | Verdict | Evidence |
|---|---|---|
| **E1** | **PASS** | A written layout contract for all five widths exists in the board (`:594-602`) and in spec §13 (390/768/1024/1440/1920 rows). **C** |
| **E2** | **FAIL** | Board document overflows horizontally at 390 (915 > 390), 768 (1104 > 768) and 1024 (1232 > 1024) — measured, because the sheet is a fixed ~1560 px canvas containing fixed 1440/768/390 frames. At the frame level the depicted screens do not overflow, but the sheet cannot be reviewed at those widths. The one inner 28 px overflow in the landing `.lesson` is the decorative rings element clipped by `overflow:hidden` (intentional). **M** |
| **E3** | **FAIL** | The "390" frame's **content box is 374 px**, not 390 (390 total minus 2×8 px bezel, `:65`); measured `.frame.mob` scrollWidth 374. Plus the 390 student hero is unreadable (P0-3). **M/V** |
| **E4** | **FAIL** | 768 reflow removes content rather than reflowing it: landing header loses the three nav links (real shows them at ≥768: `hidden md:flex`), teacher 768 has no floating pill bar (required <1024, spec §10.4), student 768 loses the third tile and the Ask row. **M/C/V** |
| **E5** | **NOT VERIFIED** | No 1024 frame or capture exists anywhere (frames measured 1440/768/390 ×3; captures 1600-wide 1440 + responsive 768/390). The written contract cannot be verified without a render. **V/M** |
| **E6** | **PASS** | 1440 composition renders and is readable (teacher density flat, student 2-column, landing hero + product card). Note: no `max-width` cap is applied inside the 1440 frame (real landing container is 1200 px) — composition observation. **V/M** |
| **E7** | **NOT VERIFIED** | No 1920 frame or capture exists; only the written row "content max 1200, centred" (`:601`). **V/C** |
| **E8** | **FAIL** | Occlusion/clipping: (a) decorative circle covers 47×25 px of the XP chip (P0-1); (b) student 390 hero title column 58 px (P0-3); (c) student 1440 `.student-main` clips **50 px** of content (P1-11). **M/V** |

### F. Accessibility floor — 3 PASS / 8 FAIL / 1 NOT VERIFIED

| ID | Verdict | Evidence |
|---|---|---|
| **F1** | **FAIL** | 24 of 33 depicted controls are 32–42 px high (measured list incl. "Start lesson" 38, "Enter NABTA" 40/42, "Open stem" 32, "Join a class" 34, "Dismiss" 36, "Create" 32); 25 CSS `min-height` declarations < 44. Real targets in frames: nav links 44 ✓, rails 42 ✗. **M** |
| **F2** | **FAIL** | Zero focus rules in the board's 157 CSS rules (`focusRuleCount: 0`); no visible focus state is depicted for any control; spec §14.2 mandates a 2 px plant-600 ring. **M/C** |
| **F3** | **FAIL** | Heading outline skips levels in landing and student frames (measured: landing `[h1,h3]`; student 1440 `[h1,h3,h2…]`; student 768/390 `[h1,h3]`). Teacher frames are correct (`[h1,h2…]`). **M** |
| **F4** | **FAIL** | `header 0 / main 0 / footer 0`; 3 `<nav>` all without accessible name; 0 `aria-current` on active items. **M** |
| **F5** | **FAIL** | 286/288 text pairs pass; the 2 failures are `ink-muted #66736d` on `surface-muted #f1efe8` = **4.30** (< 4.5) at 9.5 px (`.lfrow span`, `:294`). The spec itself lists this pair as prohibited (§14.4) and flags it (§17.6). **M** |
| **F6** | **FAIL** | 98 of 288 text elements (34 %) are below 10 px; 45 CSS declarations at 8/8.5/9/9.5 px. Body/meta text is below the real product floor (10 micro / 12 meta / 14 body). **M** |
| **F7** | **PASS** | Status is never colour-only: COMPLETED/CURRENT/LOCKED, PUBLISHED/DRAFT NEEDED/NO CHALLENGE, NEEDS SUPPORT/INSUFFICIENT, JOINED — all carry words (`:392-394, 511-512, 517, 561-562`). **C/V** |
| **F8** | **FAIL** | 26 SVGs, only 6 `aria-hidden="true"`; 22 inside frames mostly unhidden (brand marks, tile icons, pnav icons); the icon-only "📚" control (`:462`) has no accessible name. **M/C** |
| **F9** | **PASS** | 3 images, all with non-empty descriptive alt naming the pixel-art path (natural sizes resolve, so alt matches content); no interactivity claims. **C/V** |
| **F10** | **FAIL** | No skip link (`skipLink: 0`; real landing has one); no labelled inputs depicted (the "Join a class" affordance has no code field, `:418`); mobile nav items are `span`s, not links (`:356, 484, 590`). **M/C** |
| **F11** | **PASS** | The board declares no transitions/animations at all, so there is nothing to reduce; no autoplay/parallax. **M/C** |
| **F12** | **NOT VERIFIED** | No 320 px artefact and the depicted screens are fixed at 390 minimum; the board sheet itself overflows at 390 (915 px), so a reflow check would test the spec sheet, not the product. Spec §14.11 asserts 320 support — unverifiable from this artefact. **M** |

### G. Typography / colour / radius / shadow consistency — 1 PASS / 8 FAIL

| ID | Verdict | Evidence |
|---|---|---|
| **G1** | **FAIL** | Non-declared colours on product surfaces: canvas gradient `rgb(233,245,208)→rgb(242,248,230)` = `#e9f5d0`/`#f2f8e6` (`:20`, measured computed `background-image`), warn chip `#fdf1e3`/`#8a5a13` (`:135`), decorative `#f2ffd0` (`:296`), unused fake token `#dff98f` (`:9`). Spec §1.5/§17.3 retire all of these. **M/C** |
| **G2** | **FAIL** | Radius values are used outside every declared role set (15 values vs 5 declared), so the specimen does not describe the artefact. **M/C** |
| **G3** | **FAIL** | Declared elevation tokens are `--shadow-soft`/`--shadow-lift` (spec §3.2); the board declares and renders `--shadow-card` (`0 10px 30px -18px…`) and `--shadow-float` (`0 18px 44px -22px…`) (`:17-18`, measured exact strings). Different values, so the declaration and usage disagree. **M/C** |
| **G4** | **FAIL** | Bidirectional set-diff: declared roles 30/36 display, 24 page, 18 section, 14 body, 12 meta, 11 micro (+13 data, E1 38/56 landing) vs used 8–50; **21 used sizes unmapped**, and 4 declared sizes (36, 38, 56, 13/24 in context) are not used at their role. **M/C** |
| **G5** | **FAIL** | Geist is not rendered: no `@font-face`, `document.fonts.size 0`, and canvas text width for "Geist" equals the unknown-font control (184.8 = 184.8) while Segoe UI is 202.6 — the seven captures use a fallback face, so the board's type metrics are not the approved face. **M/C** |
| **G6** | **FAIL** | Teacher density breaks: teacher 390 KPI radius **12 px** and `card2` radius **13 px** (`:576-579`, measured), declared teacher radius 16; teacher 1440/768 cards are 16 ✓ and teacher CTAs are 12 px rect ✓. **M** |
| **G7** | **PASS** | One border family with consistent soft opacity (`rgb(227 223 212/.6)` and `/.7`) across cards; no mix of strong hairlines and borderless cards on a screen. **C/M** |
| **G8** | **FAIL** | Hierarchy is non-monotonic: student card `h2` is 12.5 px while a hero `h3` is 17 px (`:126` vs `:153`), so a lower heading level outranks a higher one. Landing/teacher frames are monotonic. **M/C** |
| **G9** | **FAIL** | Teacher row primary text uses `line-height:1.45` (< 1.5) on wrapping copy (`:140`); most body copy passes (1.55–1.7). **M/C** |

### H. EdTech, not a game — 8 PASS / 0 FAIL

| ID | Verdict | Evidence |
|---|---|---|
| **H1** | **PASS** | No energy/lives/coins/shop/leaderboard/competition/streak UI; "energy" hits are lesson content. Unavailable real destinations are simply absent (not faked). **C** |
| **H2** | **PASS** | XP appears as a chip/level only (`:285,371`); no spend/loot/price framing. **C** |
| **H3** | **PASS** | Teacher screens: flat canvas, no gradient (`:173`), no pastel tiles, plant CTA, 12 px rect buttons; no pill CTA in teacher content. **M/C/V** |
| **H4** | **PASS** | No countdown, loss warning, "you're behind", or peer comparison; copy mirrors the real motivating tone (`:373`). **C** |
| **H5** | **PASS** | Lesson/objective/evidence/challenge/feedback vocabulary dominates; metaphor-only labels are limited to the approved tagline. **C** |
| **H6** | **PASS** | Landing reads as a product page (claims + evidence + product depiction); pixel world is not the hero and appears nowhere on landing. **V/C** |
| **H7** | **PASS** | Student screen gamified elements: XP chip, progress ring, achievements count = **3** (cap ≤ 3). **C** |
| **H8** | **PASS** | No rank/leaderboard/top/position/compare anywhere. **C** |

### P. Process integrity — 5 PASS / 0 FAIL / 1 NOT VERIFIED

| ID | Verdict | Evidence |
|---|---|---|
| **P1** | **PASS** | This report self-audit: every verdict above carries a method tag and a reproducible reference. **C** |
| **P2** | **PASS** | Sample data disclosed in the board header (`:203`). **C** |
| **P3** | **PASS** | "Proposal only — not implemented" (`:201`); no ship claims. **C** |
| **P4** | **NOT VERIFIED** | `git status --porcelain` shows many modified source files (`src/app/globals.css`, `src/app/page.tsx`, `src/app/student/page.tsx`, `src/app/teacher/page.tsx`, …) and untracked directories outside the board folder. They are **pre-existing / other-workstream** changes that QA cannot attribute, and there is no clean baseline for this workstream — so "the board work changed no source" is neither confirmed nor refuted. **M** |
| **P5** | **PASS** | Self-contained: 0 `http(s)` references; all 3 images resolve from the 5-level depth (`naturalWidth 960`); no remote fonts/scripts. **M/C** |
| **P6** | **PASS** | QA produced documentation only: `qa-checklist.md` and `qa-report.md`; the `git` diff for QA's own work is two files; no fix applied. **M** |

---

## 5. Explicitly NOT VERIFIED (and why)

| Item | Reason |
|---|---|
| E5 (1024) | No 1024 frame or capture exists; the board cannot be re-rendered at 1024 without reflowing its fixed-width frames, and the written contract alone is not a render. |
| E7 (1920) | Same — written row only. |
| F12 (320 reflow) | No 320 artefact; the sheet's own fixed width makes a 320 render meaningless for judging the product screens. |
| P4 (source provenance) | The worktree contains pre-existing modifications across `src/`; QA cannot attribute them to this board without a clean baseline. |

Runtime behaviours (actual keyboard focus traversal, live data binding, hover states in the built app) are **not** claimed by this report and are outside what a static HTML proposal can evidence.

---

## 6. Verdict on the board overall

**CHANGES REQUIRED — not approvable as presented, close to approvable as specified.**

What is genuinely right: real terminology, real KPI qualifiers, sample data disclosed, the streak gone, teacher composition corrected, the 1440 student screen legible and attractive, the pixel art contained and honest in the narrative, contrast broadly excellent (286/288 pairs), no invented game systems, and a thorough, well-researched system spec behind it.

What blocks it: (1) the board renders values the spec retires — a visual approval would approve the wrong system; (2) the mobile/tablet student screen is broken and its path story contradicts the desktop; (3) the landing page's most prominent data label is painted over; (4) the 44 px floor, the focus ring, the label sizes and the small-screen copy all breach the project's own rules; (5) three widths (1024, 1920) and the 320/390 boundary have no rendered evidence.

If the P0 items and P1-1…P1-11 are corrected, a re-audit of this checklist should be able to clear the board.

---

## 7. Statement of scope

- QA wrote **only** `qa-checklist.md` and this `qa-report.md`.
- No source, CSS, token, component, route, dependency, database or commit was changed by QA.
- Screenshots and JSON used as evidence live in `%TEMP%\nabta-qa\` and are intentionally not committed; the commands needed to regenerate them are in §1.
- Every verdict above is binary, method-tagged and traceable to a board line, a measured value, or a verified source line.

*End of report.*
