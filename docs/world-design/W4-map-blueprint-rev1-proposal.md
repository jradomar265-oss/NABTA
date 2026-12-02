# W4 — Map Blueprint, Revision 1 (with corrections)

> # ⚠️ PROPOSAL ONLY — NOT APPROVED
>
> This document is **not** a binding design record. W1, W2 Rev 4 and W3 Rev 4.1 are binding; **W4 is not**. Every visual and camera decision below is a proposal awaiting review, and several are explicitly provisional.
>
> Nothing here modifies W2 Revision 4.

Stage 2 · W4: translating the approved W1 identity, W2 geography and W3 learning geography into one coherent, implementation-ready map blueprint — without beginning asset integration.

---

## 1. Canvas

| Property | Value | Status |
|---|---|---|
| Grid | 24 × 16 cells (384) | ✅ approved (W2) |
| Cell size | 140 × 140 px | ✅ approved (W2) |
| **World** | **3 360 × 2 240 px** | ✅ arithmetic — 24×140, 16×140 |
| Aspect | **1.500 : 1** exactly | ✅ |
| Viewport | ~1 672 × 941 px ≈ **11.9 × 6.7 cells** | 🔶 **provisional** |
| Traversal extent | ≈ **2.01 × 2.38 viewports** | 🔶 provisional |

> **Correction recorded:** the approved W2 text stated the height as **2 256 px**. That contradicts 16 × 140 = **2 240**. W4 Rev 1 corrected the figure on instruction. W2's original figure is preserved in the W2 archive so the correction stays visible.

## 2. Master composition

The map reads **south-west to north-east along a rising diagonal**: lowland settlement → forest mass → water crossing → cliff shelf → high plateau.

```
SW (low, open, warm) ─────────────► NE (high, enclosed, cold stone)
Willowmere      Grove     Falls      Cliffs     Gate
L0              L1        L1         L2         L3
```

**Visual mass:**

| Region | Cells | Share of 131 | Role |
|---|---|---|---|
| Whisper Grove | 56 | **43 %** | Dominant mass — the world *is* forest |
| Willowmere | 24 | 18 % | Warm anchor, bottom-left |
| Twin Falls & Bridge | 20 | 15 % | Vertical water ribbon through the centre |
| Cliff Steps | 15 | 11 % | Stone gradient, right side |
| High Plateau & Gate | 16 | 12 % | Focal summit, top-right |

**Balance rule:** green mass occupies the left/centre two-thirds; stone the right third; water threads diagonally between them. The bottom-right is deliberately emptiest.

**Five-tier visual hierarchy:** Willowmere (warm lanterns, smoke) → Grove (deep canopy, dappled light) → Twin Falls (bright moving water, white spray) → Cliff Steps (pale steps cutting dark cliff) → Stone Gate (the only progress-driven light).

## 3. Emissive rule — corrected

An earlier draft claimed "one emissive object in the world". That contradicted a later section. **Withdrawn.**

**Adopted proposal (🔶 unapproved): two emissive *categories*, distinct roles.**

| Category | Instances | Role | Behaviour |
|---|---|---|---|
| **World-state emissive** | **Stone Gate only** | encodes accumulated mastery | intensity driven by W3 evidence — **the only light that changes with progress** |
| **Local prop emissive** | **Fire** (campfire, braziers) | shelter, warmth | static |

**Rationale:** the verified architecture inventory contains campfires and two braziers; a one-emissive rule would force them unlit and read as broken props. The constraint that does the compositional work is **"only one light changes with progress."**

**Still a hard limit:** no other emissive — no glowing windows, no magic plants, no glows on quest nodes beyond their approved pulse overlay.

## 4. Terrain composition

| Level | Regions | Base terrain | Cliff treatment |
|---|---|---|---|
| **L0** | Willowmere | grass + dirt paths, worn edges | none internal |
| **L1** | Grove, Falls | deep grass, moss, leaf litter | low banks only |
| **L2** | Cliff Steps | grey stone, moss overgrowth, scree | exposed rock faces |
| **L3** | High Plateau | pale worn stone, sparse grass | rim cliffs |

**Where cliffs appear:** at T3 (the map's main cliff face, scree is its only break), at T4 (plateau rim, steps the only break), and at the Grove/Willowmere boundary (fence + bank, walkable only at T1).

**Rule:** every cliff face has exactly **one** designed break. Cliffs climbable anywhere are not cliffs.

**Slopes:** cliff faces drawn on the **north face** of the higher cell (consistent with top-left light). A distinct 1-cell **cliff lip** band marks every level change. Slopes (T1 ramp, T3 scree) use diagonal-edge tiles, immediately separable from cliff face.

> ### ⚠️ Perimeter — UNRESOLVED
>
> The **76 perimeter cells** are an approved *count* (W2 Rev 4 §3). Their **appearance is not an approved decision.** An earlier draft claimed a "continuous cliff wall"; that claim is **withdrawn**. W4 specifies no perimeter art direction. Whether the boundary renders as cliff, forest, water or fog is an open question.

## 5. Water composition

| Component | Cells | Visual character | Motion |
|---|---|---|---|
| **C1** falls–river (13) | (12,5) gorge → (12,6) falls → col 12 rows 6–10 → row 10 cols 8–11 → col 8 rows 11–13 | bright moving water, white foam, dark rock banks | ✅ animated flow |
| **C2** lake (4) | (9,7) (10,7) (9,8) (10,8) | deep still water, lily pads, reflection | ⏸ **still** |
| **C3** pond (2) | (6,14) (7,14) | shallow still water, reeds | ⏸ **still** |

**Continuity rule:** same palette across all three — same base blue, same highlight ramp. **Motion is the differentiator, not colour.** This is the visual expression of the approved structural fact that C2 and C3 have no surface connection to C1.

**No connecting channel may be drawn** — it would contradict W2.

**Falls:** the map's only vertical water. (12,5) gorge at L2 visible above; (12,6) Twin Falls drops L2→L1 with a 1-cell-wide white plume and splash pool. Visible as a spray plume from two viewports away.

## 6. Trail composition

### Primary route — 33 cells

**Counting convention:** cells listed once each in traversal order, including both endpoints, **excluding** the optional spur, no duplicates.

| # | Cell | # | Cell | # | Cell |
|---|---|---|---|---|---|
| 1 | (4,13) | 12 | (8,6) | 23 | (17,8) |
| 2 | (5,13) | 13 | (9,6) | 24 | (18,8) |
| 3 | (6,13) | 14 | (10,6) | 25 | (18,7) |
| 4 | (6,12) | 15 | (11,6) | 26 | (18,6) |
| 5 | (6,11) | 16 | (11,7) | 27 | (18,5) |
| 6 | (6,10) | 17 | (11,8) | 28 | (18,4) |
| 7 | (7,10) | 18 | (12,8) | 29 | (19,4) |
| 8 | (7,9) | 19 | (13,8) | 30 | (19,3) |
| 9 | (8,9) | 20 | (14,8) | 31 | (20,3) |
| 10 | (8,8) | 21 | (15,8) | 32 | (20,2) |
| 11 | (8,7) | 22 | (16,8) | 33 | (21,2) |

**Total: 33** — 13 waypoints + 20 connectors. An earlier draft said 35; that was an arithmetic error.

**Water check:** every cell is land except **(12,8)**, the approved bridge deck.

**Optional spur:** `(11,9)` — one cell south of (11,8).

> **Note on (7,10):** cell #7 is a **route connector**, not waypoint 3. Waypoint 3 is **(7,9)** per W2 Rev 3/4. The path runs `(6,10) → (7,10) → (7,9)`. Confusing the connector for the waypoint is what produced a brief, withdrawn attempt to change waypoint 3.

### Readability

One cell wide throughout · always the lightest walkable value on screen · grass fringe, never a hard line · unbroken from trailhead to Gate except the bridge deck · exactly one primary crossing.

## 7. Landmarks

| Region | Landmark | Visual prominence |
|---|---|---|
| Willowmere | Cottage cluster + garden | warm roof colour, the map's only chimney smoke |
| Whisper Grove | Ancient tree at grove heart | largest single silhouette by height |
| Twin Falls | Falls + Old Bridge | bright spray, dark stone; only warm-wood object over water |
| Cliff Steps | Stepped cairns | pale stone against dark cliff — highest local contrast |
| High Plateau | **Stone Gate** | the only progress-driven emissive |

**Breadcrumb rule:** exactly **one** next-landmark is recognisable from each region entrance. From Willowmere: Grove canopy and T1 ramp only. From Grove heart: bridge, cliff face, falls spray at frame edge. From the cliff shelf: plateau rim and Gate glow. **The Gate is never visible from the settlement.**

## 8. Quest nodes — placement and classification

### Classification (**corrected** — earlier draft wrongly claimed only N8 touches the trail)

| Class | Count | Nodes |
|---|---|---|
| **On the primary route** | **5** | N2 (5,13) · N4 (6,12) · N15 (18,6) · N16 (19,3) · N17 (20,2) |
| **On the optional spur** | **1** | N8 (11,9) |
| **Reached by a separate access spur** | **12** | N1, N3, N5, N6, N7, N9, N10, N11, N12, N13, N14, N18 |

Five nodes sharing a route cell is not a defect — a node on the path with no side-branch is efficient.

### Access spurs

| Node | Spur path | Water crossed? |
|---|---|---|
| N1 | (4,13) → (4,12) → (3,12) | no |
| N3 | (4,13) → (4,14) → (3,14) → (2,14) | no |
| N5 | (8,6) → (8,5) | no |
| N6 | (10,6) → (10,5) → (10,4) | no |
| N7 | (8,6) → (7,6) → (6,6) → (6,5) | no |
| N9 | (8,9) → (9,9) | no |
| N10 | (13,8) → (13,7) | no |
| N11 | (14,8) → (14,9) | no |
| N12 | (15,8) → (15,9) | no |
| N13 | (18,5) → (17,5) → (16,5) | no |
| N14 | (17,8) → (17,7) | no |
| N18 | (21,2) → (21,3) | no |

### Distances — 🔶 **PROVISIONAL**

BFS over the grid, four-directional, water impassable except (12,8), distance to nearest **route cell**.

| Node | BFS | Node | BFS | Node | BFS |
|---|---|---|---|---|---|
| N1 | 2 | N7 | 3 | N13 | 2 |
| N2 | **0** | N8 | 1 | N14 | 1 |
| N3 | 3 | N9 | 1 | N15 | **0** |
| N4 | **0** | N10 | 1 | N16 | **0** |
| N5 | 1 | N11 | 1 | N17 | **0** |
| N6 | 2 | N12 | 1 | N18 | 1 |

Distribution: 0 → 5 nodes · 1 → 8 · 2 → 3 · 3 → 2. Maximum **3**.

> **PROVISIONAL STATUS.** BFS treats **every non-water cell as walkable**. Per-cell terrain walkability is **not yet designed**. These distances will change once cliffs, region boundaries and impassable scenery are specified. They are correct **against the approved water map only** and must not be used as final path lengths.

### Node visual states

| State | Treatment | Never |
|---|---|---|
| **Accessible** | steady soft pulse, warm ring | — |
| **Dormant** | slow dim pulse + **progress ring** on the landmark | ❌ padlock · ❌ countdown · ❌ greyed-out wall |
| **Gated** | the gate object shows its own progress ring | ❌ "locked" label |
| **Completed** | quiet settled glow, ring full and still | ❌ removal of the node |

## 9. Exploration readability

| Concept | Visual expression |
|---|---|
| Open path | continuous lighter-value trail |
| Waking path | the trail fades at the gate — the *land* is visible, the *way* is not yet |
| Earned progress | additive only: lanterns, canopy colour, rope tension, cairn marks, gate glow |

## 10. Camera and navigation — all provisional

| Property | Value | Status |
|---|---|---|
| Projection: top-down, slight 2.5D | ✅ **approved** (W1) |
| Four-directional movement, diagonals disabled | ✅ **approved** (W3) |
| Viewport ≈ 11.9 × 6.7 cells | 🔶 **provisional** |
| Deadzone 6 × 3 cells | 🔶 **provisional** |
| Zoom: none at launch | 🔶 **provisional** |
| Minimap: none at launch | 🔶 **provisional** |
| Clamp to bounds, no void | 🔶 **provisional** |
| Integer-only pixel scaling | 🔶 **provisional** |

Only projection and four-directional movement carry approved status.

## 11. Visual consistency

| Property | Rule | Status |
|---|---|---|
| Light | top-left key, universally; shadows bottom-right; no exceptions | 🔶 provisional |
| Pixel scale | one native pixel size across all asset families; no mixed density | 🔶 provisional |
| Palette | forest greens dominant; warm oak; cool stone with moss; cyan-teal water; rare cherry-pink | 🔶 provisional |
| Outlines | 1 px hard outline; no anti-aliasing, no smoothing, no gradients | 🔶 provisional |
| Emissives | two categories only (Gate world-state, fire local) | 🔶 provisional |
| Weather / time | none at launch — no fog, rain, or day/night cycle | 🔶 provisional |

## 12. W5 handoff — what the next phase will need

1. **Cell manifest** — 384 rows: `col,row · region_id · elevation · terrain_family · walkable · traversal_exception · water_component`
2. Terrain variant map per cell (edge, corner, cliff lip, slope, plain)
3. Transition art list — 4 transitions × tile set
4. Water cell map — 19 cells + component + motion flag
5. Trail cell list — 14 cells + edge-fringe variants
6. Landmark bounding boxes — 5 rectangles
7. Node sprite list — 18 entries: cell, state, base object, overlay
8. Camera parameters — viewport, deadzone, clamp, scaling
9. Palette tokens per material family
10. State-visual spec — 4 exploration states × treatment

**W5 must not need to invent geography.** Everything spatial is fixed; W5 assigns verified assets to slots.

## 13. Coordinate preservation audit

| Item | Count | Status |
|---|---|---|
| Regions | 5 | ✅ unchanged |
| Quest nodes | **18** | ✅ zero moved; none in water |
| Waypoints | 14 (13 + 1 spur) | ✅ unchanged; **waypoint 3 = (7,9)** |
| Route cells | **33** | ✅ enumerated, water-verified |
| Water cells | **19** (13 + 4 + 2) | ✅ unchanged |
| Transitions | T1–T4 | ✅ unchanged |
| Traversal exceptions | (12,8) bridge · (12,7) future log | ✅ no others |
| W2 Revision 4 | — | ✅ **not modified** |

**Verified:** no node in water · no unapproved traversal exception · no grade-specific region · no subject-specific location · no new geography · no new gameplay rules.

## 14. Unverified claims — stated explicitly

| Claim | Status |
|---|---|
| "No nodes on cliff faces" | ❓ **UNVERIFIED** — requires approved per-cell terrain data that does not exist. Demoted from "verified". |
| BFS node distances | 🔶 **PROVISIONAL** — depend on undesigned terrain walkability |
| Playable-cell counts | 🔶 estimates from W2, not surveyed |

## 15. Open issues

**Map/visual (W4):** perimeter appearance · per-cell terrain walkability · BFS distances · camera viewport/deadzone/zoom/minimap/clamp · two-emissive rule · cliff-lip band width · integer scaling.

**Learning policy (W3, untouched):** band-to-grade mapping · M1 family-diversity bound · threshold calibration · `n = 6` for youngest band · C2 re-teach depth · 30-minute inactivity window · dual-role artefact confirmation · reflection validity after rejection · C3 new-session rule for young learners · teacher visibility of retries.

## 16. Approval checklist

| # | Item | Approved? |
|---|---|---|
| 1 | Master composition and hierarchy | ☐ |
| 2 | Terrain and elevation vocabulary | ☐ |
| 3 | Water composition and motion rule | ☐ |
| 4 | Trail composition (33 cells) | ☐ |
| 5 | Landmark placement and prominence | ☐ |
| 6 | 18-node placement, classification and states | ☐ |
| 7 | Exploration readability | ☐ |
| 8 | Camera parameters | ☐ |
| 9 | Visual consistency rules | ☐ |
| 10 | W5 handoff list | ☐ |

**Nothing in W4 is approved. Nothing in this document modifies W1, W2 or W3.**
