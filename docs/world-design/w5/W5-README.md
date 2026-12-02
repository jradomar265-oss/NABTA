# W5 Asset Mapping - Closure Summary

**Status: W5 ASSET MAPPING - APPROVED AND CLOSED.**

**W6 is NOT authorized.**

Documentation and mapping only. No art generated, no Architecture Phase 3 extraction, no source modifications, no application integration, no commits or pushes.

---

## 1. Inventory (verified PASS only)

| Family | PASS |
|---|---:|
| Terrain | 38 |
| Water | 68 |
| Vegetation | 92 |
| **Total** | **198** |

Excluded: W21 and W26 remain REVIEW (clipped foam); not mapped.

## 2. Cell manifest - 384 rows

| Class | Count |
|---|---:|
| EXCEPTION | 1 |
| FRAME | 76 |
| GROUND | 280 |
| PROP | 9 |
| WATER | 18 |

| Base-asset status | Count |
|---|---:|
| GAP_L3_NO_FLAT_TOP | 15 |
| NOT_APPLICABLE | 104 |
| UNRESOLVED_UNASSIGNED | 172 |
| VERIFIED | 93 |

Unresolved values are marked, never invented: 251 cells have UNRESOLVED elevation, 172 have UNRESOLVED traversal.

## 3. High Plateau ground coverage (GAP-08 - remains OPEN)

The 15 open L3 ground cells have **no verified suitable base asset** and are marked `GAP_L3_NO_FLAT_TOP`.

| Cell |
|---|
| (19,1) (19,2) (19,3) (19,4) |
| (20,1) (20,2) (20,3) (20,4) |
| (21,1) (21,2) (21,3) (21,4) |
| (22,1) (22,3) (22,4) |

`terrain_plateau_01` (217x213) and `terrain_plateau_03` (176x212) are **oversize raised blocks** (~1.5 x 1.5 cells), not flat ground tops. **Neither is assigned as a final base tile.** No substitute was invented.

## 4. Terrain repetition audit

| Level | Cells | Tiles | Avg uses | Max | Longest run |
|---|---:|---:|---:|---:|---:|
| L0 | 20 | 9 | 2.22 | 4 | 2 |
| L1 | 60 | 9 | 6.67 | 8 | 2 |
| L2 | 13 | 9 | 1.44 | 3 | 2 |
| L3 | 15 | 0 | - | - | - | **NO_VERIFIED_BASE_ASSET** |

`terrain_grass_01..09` are **133-151 px wide** - irregular patches, not a seamless 140 px tileset. Repetition is the smaller problem; seams are the larger one.

## 5. Vegetation placement and reuse

| Metric | Value |
|---|---:|
| Available | 92 |
| Curated | 61 |
| Excluded | 31 |
| Land sprites | 57 |
| Decoration cells | 63 |
| **Reused sprites** | **6** |

**Every reused asset is documented with coordinates and adjacency below.**

| Asset | Category | Uses | Cells | Min Manhattan | Adjacent? |
|---|---|---:|---|---:|---|
| VG001 | tree | 2 | (20,4) (1,11) | 26 | NO |
| VG002 | tree | 2 | (21,1) (1,14) | 33 | NO |
| VG003 | tree | 2 | (21,4) (2,11) | 26 | NO |
| VG004 | tree | 2 | (22,1) (2,13) | 32 | NO |
| VG005 | tree | 2 | (22,3) (3,11) | 27 | NO |
| VG006 | tree | 2 | (22,4) (3,13) | 28 | NO |

All six are **tree** sprites. Minimum separation is 26 cells.

**Provisional expectation only:** duplicate trees are *not expected* to appear on screen together, but this **cannot be guaranteed** until actual viewport dimensions and zoom limits are tested in W6. The approved placements are **not** changed to support this expectation.

**Honest caveat:** non-adjacency is a consequence of the sorted placement order, not a designed guarantee. A minimum-separation rule (e.g. Manhattan >= 4) should be enforced in the renderer rather than relied on by luck.

### 5.1 Placements versus ground base

Every one of the 63 vegetation placements was audited against `base_asset_status`.

| Base status | Placements |
|---|---:|
| GAP_L3_NO_FLAT_TOP | 9 |
| VERIFIED | 54 |

**9 placements sit on cells without a verified ground base** (`GAP_L3_NO_FLAT_TOP`). Each is marked `GROUND_BASE_ABSENT` in `vegetation-placement.json`, with its coordinate and asset ID.

| Cell | Asset | Category | Renderable as intended? |
|---|---|---|---|
| (19,1) | VG080 | wood_prop_stump | **NO** - no ground base |
| (20,1) | VG089 | stone_prop_moss | **NO** - no ground base |
| (21,1) | VG002 | tree | **NO** - no ground base |
| (22,1) | VG004 | tree | **NO** - no ground base |
| (19,2) | VG087 | stone_prop | **NO** - no ground base |
| (22,3) | VG005 | tree | **NO** - no ground base |
| (20,4) | VG001 | tree | **NO** - no ground base |
| (21,4) | VG003 | tree | **NO** - no ground base |
| (22,4) | VG006 | tree | **NO** - no ground base |

These are **not** treated as fully mapped ground decorations. The sprite files exist and will render, but they would float over missing terrain. They remain blocked by **GAP-08**, which stays **OPEN**. No substitute terrain asset was assigned.

## 6. Rendering vs playability

| Region | Cells | Terrain | Water | Landmark | Node assets | Prototype |
|---|---:|---|---|---|---|---|
| Willowmere | 24 | partial - grass patches only (irregular 133-151px) | pond C3 2 cells | BLOCKED - cottage GAP-01 | N3 only (1 of 4) | **visual only** |
| Whisper Grove | 56 | partial - grass patches only | lake C2 4 cells | partial - ancient tree VALIDATED | N5,N7,N8 (3 of 5) | **visual only** |
| Twin Falls & Old Bridge | 20 | partial | C1 13 cells - strongest family | BLOCKED - bridge GAP-03 | N10 (1 of 3) | **visual only** |
| Cliff Steps | 15 | partial - cliff pieces plentiful | none | partial - cairns BLOCKED | N13,N14 (2 of 3) | **visual only** |
| High Plateau & Stone Gate | 16 | GAP - no flat tops (GAP-08) | none | BLOCKED - gate GAP-02 | 0 of 3 | **NOT renderable as ground** |

### Blocking requirements

| ID | Requirement | Blocks |
|---|---|---|
| GAP-06 | player character sprite + idle/walk, 4-directional | ANY traversable prototype - no avatar exists |
| GAP-01..05 | architecture assets | every built landmark and T2/T4 art |
| GAP-08 | flat plateau ground tops | the entire L3 region as ground |
| GAP-07 | quest medallion states | node state legibility (deferred to W6 CSS/Canvas) |
| GAP-12 | elevation + terrain design for 251 unassigned cells | full-world traversal |

### Verdict

NO region can host a COMPLETE TRAVERSABLE prototype. All five can host a VISUAL-ONLY prototype except High Plateau, which has no flat ground asset at all. The missing player character (GAP-06) is the single blocking requirement for any traversal.

**Explicitly not claimed:** the world is fully playable; the world is complete; traversal is possible.

## 7. Gap register

12 entries in `gap-register.json`. GAP-08 remains **OPEN**.

## 8. Files

```
W5-README.md                    this document
cell-manifest.csv / .json       384 rows + base_asset_status
inventory-verified.json         198 PASS + exclusions
edge-graph.json                 728 edges
terrain-ground-map.json         assignment + repetition (L3 unassigned)
l3-ground-gap.json              the 15 L3 cells, GAP-08 open
water-slot-map.json             C1/C2/C3 by coverage
vegetation-placement.json       61 curated, 63 cells, reuse audit
sprite-bounds.json              198 bounds vs collision
gap-register.json               12 gaps, node map, prop validation
rendering-vs-playability.json   region verdicts + blockers
```

---

## 9. W5 closure record

**W5 - Asset Mapping is APPROVED and CLOSED.**

Approved on the following basis:

- 384-cell manifest and 728-edge graph, with unresolved values marked and none invented
- Verified 198-asset inventory (38 terrain + 68 water + 92 vegetation); W21 and W26 remain REVIEW
- 63 vegetation placements audited against `base_asset_status`; 9 recorded as `GROUND_BASE_ABSENT`
- Provisional - not guaranteed - repeated-tree viewport expectation, pending W6 viewport testing
- Complete 12-entry gap register

### Closed, with gaps preserved as open

**No gap is resolved by this closure.** Every documented gap remains open and blocking for the
work it blocks. Specifically still open and still requiring separate authorization:

| Item | Status |
|---|---|
| GAP-01..05 - architecture assets (cottage, gate, bridge, steps, props) | OPEN - Architecture Phase 3 not authorized |
| GAP-06 - player character sprite, idle/walk, 4-directional | OPEN - character design/generation not authorized |
| GAP-07 - quest medallion states | OPEN - deferred to a W6 CSS/Canvas prototype, itself not authorized |
| GAP-08 - flat High Plateau ground tops | OPEN - 15 L3 cells have no verified base asset |
| GAP-09 / GAP-10 - seamless grass, ramp/scree tiles | OPEN |
| GAP-11 - 11 node base objects | OPEN |
| GAP-12 - elevation and terrain for 251 unassigned cells | OPEN |
| 9 `GROUND_BASE_ABSENT` vegetation placements | OPEN - blocked by GAP-08 |
| 3 unvalidated landmark footprints | OPEN |

### Still requiring separate approval

- Architecture Phase 3 extraction
- Character design and generation
- Any new art generation
- W6 visual prototype and application integration

No commits or pushes were made. W1-W4 decisions are unchanged.
