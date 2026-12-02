# NABTA — Unified World Experience · V3.0 Blueprint

**Status:** design proposal. Nothing implemented. All artefacts live in `docs/unified-world-v3/`.
**Rule:** this document proposes; the owner approves phases individually.

---

## A. Product-wide visual direction — "One World, Three Vantages"

NABTA is **one place**. A visitor meets it at the gate, a student travels it, a teacher reads it as a map. The world is not a background behind dashboards; it is the *spatial model* of the product.

| Vantage | Metaphor | Job |
|---|---|---|
| **Gate** (landing) | The trailhead | Make the world legible in five seconds; prove it is a real product |
| **Trail** (student) | The world itself | Explore, see progress as places, enter quests |
| **Atlas** (teacher) | The cartographer's table | See every classroom as a region; read evidence in a ledger |

### Verified starting point (this changes the plan)

The pixel world **exists but is dormant**. `src/features/student-world/components/StudentWorld.tsx` (21 KB canvas renderer) is imported only by `src/features/learning-path/components/learning-path.tsx`, which is itself **dead code**. The live student home renders a DOM "stem" instead. Real world art exists (`public/assets/nabta/world/…`: terrain, forest clearing, player sheet, quest nodes, `world-preview.png`).

**Consequence:** V3 is not a restyle. Phase 0 must **reactivate and harden** the world renderer. This is the largest and riskiest item in the programme and every later phase depends on it.

### Rejected alternatives (and why)

| Alternative | Verdict |
|---|---|
| Teacher as an avatar walking the world | ❌ Slower than a dashboard; gimmicky; harms task completion |
| Teacher dashboard with green skin | ❌ The owner explicitly rejected this; it would not read as one product |
| Landing with the world as a full-bleed background | ❌ Reads decorative; weak information hierarchy |
| Student home keeping the DOM stem | ❌ The "world" would remain a picture, not an interface |
| **Atlas + Ledger** (world map for navigation, ledger for data) | ✅ **Chosen** — one identity, professional density |

---

## B. Landing Page blueprint — "The Gate"

**Structure**
1. **Nav** — leaf mark, The world / For students / For teachers / How it works, Sign in, **Enter NABTA**.
2. **Hero** — headline *"Every lesson is a place you can reach."*; the world scene framed as an **entrance** (rounded gate frame, region label pinned bottom-left, depth gradient), not a background wash.
3. **Pillars** — One world, not three apps · Progress you can walk · Evidence the teacher can read.
4. **Two experience cards** — For students (Explore the world) and For teachers (Read the atlas), each with a cropped world image.
5. **How it works** — Assign → Learn → Prove → Grow (kept from F1.1 copy, unchanged claims).
6. **Closing CTA** — the trail continues; Enter NABTA.
7. **Footer** — identity, Explore, Access.

**Interactions:** the gate image slightly parallax-shifts on scroll (disabled under reduced motion); quest markers pulse once on entry.
**Constraint:** F1.1 copy and claims are preserved; only composition and the world integration change.

---

## C. Student Experience blueprint — "The Trail"

**Layout**
- **Full-viewport world** (top-down, slight 2.5D), pan by drag, zoom 1×–2×, keyboard arrows.
- **HUD**: region chip + avatar (top-left), XP/level orb (top-right), zoom control (bottom-left).
- **Quest markers**: pixel-art nodes in the world, each with a **DOM label plate** (`COMPLETED` / `CURRENT QUEST` / `LOCKED`) for guaranteed contrast and screen readers.
- **Companion dock**: the lime orb bottom-right; expands into a sheet, never covers the path.
- **Bottom bar**: World · Path · Ask · Profile (44 px, active pill).

**Progression presentation:** the trail *is* the progression. Completed segments behind you, current node at the front, locked nodes beyond a gate. The existing single-lane rules are unchanged; only the presentation changes.

**Responsive**
- 390: world crops to the path corridor, markers stack vertically, companion collapses to a 56 px orb.
- 768: 1.4× zoom suits the corridor.
- 1024+: full map with HUD.

**Accessibility:** marker plates are focusable in progression order; `aria-label` states status; no colour-only state (labels + shape); reduced motion freezes parallax.

---

## D. Teacher Experience blueprint — "The Atlas"

**Core idea:** the teacher sees **the same world**, rendered as a cartographic map (desaturated ~45 %, darker), with **regions = classrooms** and **markers = lesson/evidence states**. Data lives in a docked **Evidence Ledger** — a professional surface, not a game object.

### Screen concepts

| Screen | Composition |
|---|---|
| **Teacher home (Studio)** | Rail + ledger-first layout; a small atlas strip at the top showing today's classes as regions. Keeps the existing KPI strip. |
| **Atlas (new entry point)** | Map (flexible) + Ledger (≈40 % width). Clicking a region focuses it and filters the ledger. |
| **Classroom overview** | Region header (name, join code, counts) + lesson cards + evidence summary — existing T2.3 structure, restyled into ledger language. |
| **Classroom detail** | Region ledger: objectives with sample sizes, interventions, next actions. |
| **Lesson management** | Library remains a ledger with lesson rows; the world appears only as context. |
| **Assessment creation/review** | Ledger form + draft/publish state chips. No game metaphor. |
| **Evidence & analytics** | Chart + objective ledger; the world contributes only the region header strip. |
| **Intervention management** | Ledger rows with draft / approved / assigned chips and explicit actions. |

**Density rule:** the map never exceeds ~40 % of a working screen; the ledger always wins on a data task. The world supplies *where*, the ledger supplies *what*.

**Prototype critique (honest):** the prototype atlas is still too green and too large; the ledger should widen to ~440 px at 1440 and the map should desaturate further. The world is context, not content, for teachers.

---

## E. Design system V3.0

### Three layers
| Layer | Owns | Token source |
|---|---|---|
| **World** | Canvas art, nodes, HUD plates | Typed constants (`WORLD_PALETTE`) |
| **Chrome** | Navigation, buttons, cards, inputs | Existing CSS tokens |
| **Ledger** | Tables, chips, data typography | CSS tokens + `t-data` |

### Colour
- Keep the existing semantic tokens; **no new UI palettes**.
- World colours stay in typed constants; teacher atlas is a **filter** over the same art (no second palette).
- Status: existing `leaf / amber / danger / water / mint`.
- Rule: no inline hex in UI markup; no unregistered deviations.

### Typography
`t-display · t-page · t-section · t-body · t-meta · t-micro` + `t-data` (ledger). World labels use a plate component, not new sizes.

### Iconography
Extend the existing 19 → **24**: add `copy`, `chevron-down`, `evidence`, `intervention`, `publish`, `draft` (same 24 px grid, 1.8 stroke). Pixel-world nodes keep their own art; UI never draws world icons.

### Spacing / radius / elevation / motion
Chrome `8/12/16/24`; world plates `10/14`; elevation soft + lift only; motion 120/180 ms UI, ambient world motion with reduced-motion fallback.

### Components (owner per layer)
`WorldStage` · `QuestMarker` · `HUDPlate` · `RegionChip` · `CompanionDock` (world) — `AtlasMap` · `AtlasPin` (atlas) — `LedgerTable` · `EvidenceChip` · `StatStrip` (ledger) — existing `Button/Card/Badge/Alert/Skeleton` (chrome).

---

## F. Screen inventory & migration map

| Route | Today | V3.0 |
|---|---|---|
| `/` | F1.1 landing | **Gate** (Phase 1) |
| `/student` | DOM stem + cards | **Trail** world (Phase 2) |
| `/student/quest/[id]` | Quest page | **Quest overlay** over dimmed world (Phase 3) |
| `/login` | Pre-system form | Gate threshold (Phase 6, light touch) |
| `/teacher` | Studio | Studio + atlas strip (Phase 4) |
| `/teacher/atlas` | — | **New Atlas route** (Phase 4) |
| `/teacher/classrooms/[id]` | Classroom detail | Region ledger (Phase 4) |
| `/teacher/analytics` | Analytics | Ledger analytics (Phase 5) |

---

## G. Before → after

| Dimension | Before | After |
|---|---|---|
| Identity | World latent; student sees a DOM path | World is the interface |
| Teacher | Conventional dashboard, green accents | Atlas + ledger: same world, professional density |
| Landing | Product screenshots in frames | The gate into the world |
| Icons | 19 | 24, one family |
| Colour | 172 hex in closed files | World in constants; UI in tokens |
| Motion | Minimal | Ambient world + restrained UI |

---

## H. Implementation roadmap

| Phase | Scope | Routes/files | Deps | Outcome | Risks | Effort | Approval |
|---|---|---|---|---|---|---|---|
| **P0** | Reactivate world engine behind a flag; perf + a11y harness | `StudentWorld.tsx`, `renderer.ts`, `camera.ts`, `path.ts`, `/student` | none | World renders reliably; 60 fps desktop, 30 fps mobile | Canvas perf; a11y; asset load | 3–5 d | **Required** |
| **P1** | Gate landing | `src/app/page.tsx`, `features/landing/*` | P0 art only | Landing reads as entrance | Copy/claims must stay | 1–2 d | Required |
| **P2** | Trail shell: world as home + HUD + markers + companion dock | `/student`, new `features/trail/*` | P0 | Student home is the world | Regresses S1–S5 UX; mobile | 3–4 d | Required |
| **P3** | Quest overlay | `/student/quest/[id]` | P2 | Quest opens over the world | Readability; back-nav | 2–3 d | Required |
| **P4** | Atlas + region ledger; classroom detail restyle | `/teacher`, new `/teacher/atlas`, `/teacher/classrooms/[id]` | P0–P2, tokens | Teacher belongs to the world | Density/usability; T1/T2.3 regression | 4–6 d | Required |
| **P5** | Analytics + evidence in ledger language | `/teacher/analytics` | P4 | One ledger language | Chart regressions | 3–4 d | Required |
| **P6** | Consistency, a11y, motion, mobile polish, QA | all | P1–P5 | Coherent product | Scope creep | 2–3 d | Required |

**Total:** ≈ **18–27 working days** (4–6 weeks solo with AI assistance), excluding asset production.

**Verification per phase:** five-width captures, keyboard + focus, reduced-motion, 44 px targets, no horizontal overflow, contrast on marker plates, and the existing check suite (`tsc`, lint, build, world, ai, progression, analytics, UI guard).

---

## I. Assets

**Available:** forest clearing terrain (203 KB), world preview, player sheet, quest-node sheet, object sprites.
**Missing (must be produced or commissioned):** 3 additional regions (riverlands, cliffs, grove), region gates/bridges variants, character variants, 2–3 HUD plate styles, atlas pin set. Estimated 5–8 asset workdays.

---

## J. Risks and trade-offs

1. **The world is dormant** — P0 is a real engineering task, not a cosmetic one.
2. **Teacher usability vs world identity** — the atlas must stay ≤40 % of a working screen.
3. **Canvas accessibility** — DOM plates are mandatory, not optional.
4. **Mobile world** — panning on touch must not fight page scroll; needs a gesture guard.
5. **Closed-phase regression** — S1–S5, T1, T2.1, T2.3, F1.1 are live references; each phase needs before/after evidence.
6. **Time to competition** — P0–P2 alone deliver the strongest visible differentiation; P4–P5 are the teacher half.

---

## K. Owner decisions

1. Approve the **one-world/three-vantage** concept and the **Atlas + Ledger** teacher solution.
2. Approve **reactivating the dormant world renderer** (P0) as the foundation.
3. Approve phase order and confirm **P0–P2** as the competition-critical core.
4. Choose the world's **art direction degree**: keep the current 16-bit forest look (recommended) or commission a higher-fidelity pass.
5. Decide on **missing regeneration assets** (3 regions) — produce in-house or defer to 1 region.
6. Confirm **`/teacher/atlas`** as a new route.
7. Confirm F1.1 landing copy/claims must remain unchanged (recommended: yes).
