# W2 — World Geography, Revision 4 (+ approved addendum)

**Status: ✅ APPROVED AND CLOSED**

Stage 2 · W2: World Geography & Layout. Revision 4 approved; addendum recorded final decisions. **W2 Revision 4 is authoritative and must not be modified.**

---

## 1. Coordinate system

**Model A — one unified world canvas.** (Model B, five positioned regions, was rejected because `world_regions` has no geometry columns.)

| Property | Value |
|---|---|
| Grid | **24 × 16 cells** = 384 cells |
| Cell size | 140 × 140 px |
| World | **3 360 × 2 240 px** |
| Aspect | 1.500 : 1 |
| Convention | **Half-open** `[x₀, x₁) × [y₀, y₁)` — the upper bound is never owned |
| Cell semantics | Cells indexed by **origin**; positions quoted as **cell centres** `(col + 0.5, row + 0.5)` |
| Normalisation | `x% = (col + 0.5) / 24 × 100` · `y% = (row + 0.5) / 16 × 100` |

> **⚠️ Arithmetic note.** The approved W2 Rev 4 text recorded the world as **3 360 × 2 256 px**. That is arithmetically inconsistent: 16 × 140 = **2 240**, not 2 256. The value was corrected to **2 240** during W4 Rev 1 on explicit instruction. The original figure is preserved here so the correction is visible and cannot regress. If any downstream artefact quotes 2 256, it is wrong.

## 2. Region boundaries — five disjoint rectangles

| Region | Columns | Rows | Area |
|---|---|---|---|
| **Willowmere** | `[1, 7)` | `[11, 15)` | 24 |
| **Whisper Grove** | `[5, 12)` | `[3, 11)` | 56 |
| **Twin Falls & Old Bridge** | `[12, 16)` | `[6, 11)` | 20 |
| **Cliff Steps** | `[16, 19)` | `[4, 9)` | 15 |
| **High Plateau & Stone Gate** | `[19, 23)` | `[1, 5)` | 16 |
| **Total assigned** | | | **131** |

Disjointness holds at every shared edge under the half-open convention.

## 3. Unassigned cells — 253, mutually exclusive

| Category | Cells |
|---|---|
| **Perimeter / boundary** (rows 0 & 15 = 48; cols 0 & 23 excl. corners = 28) | **76** |
| Buffered water outside regions: (12,5) (8,11) (8,12) (8,13) (7,14) | **5** |
| Future expansion corridors — E1 `[1,5)×[1,4)` 12 · E2 `[7,12)×[1,3)` 10 · E3 `[16,23)×[9,15)` 42 | **64** |
| Wilderness buffer | **108** |
| **Total** | **253** ✅ |

`131 + 253 = 384` ✅

> **Perimeter appearance is UNRESOLVED.** The count is approved; whether the 76 cells render as cliff wall, forest, water or fog is **not** an approved decision.

## 4. Water — 19 cells, 3 components

**C1 — falls, river and streams (13 cells)**

```
(12,5) gorge L2
  └ (12,6) Twin Falls — drop L2→L1
      └ (12,7) (12,8) (12,9) (12,10) river, north→south along col 12
          └ (11,10) (10,10) (9,10) (8,10) stream, west along row 10
              └ (8,11) (8,12) (8,13) stream, south along col 8
```

**C2 — Whisper Grove lake (4 cells):** `(9,7) (10,7) (9,8) (10,8)`

**C3 — Willowmere pond (2 cells):** `(6,14) (7,14)`

**Spring-fed status (approved):** C2 and C3 have **no surface-water connection** to C1. This is a designed fact, not a defect. The lake and pond are canonically spring-fed.

**Rejected:** adding `(10,9)` or `(8,14)` to connect them. Water stays at **19**.

## 5. Old Bridge — geometry

| Element | Cells | Kind |
|---|---|---|
| River water cell | **(12,8)** | Water — normally impassable |
| **Walkable deck** | **(12,8) — exactly one cell** | Traversal override |
| West bank | (11,8) | Grove, L1, land |
| East bank | (13,8) | Falls, L1, land |
| Visual structure | Posts, ropes, plank edges extending ≈½ cell onto each bank | **Decorative only** |

**Traversal override:** entering a water cell is allowed only if it is in `traversable_over_water = { (12,8) bridge, (12,7) log-once-restored }`. All other water is impassable from every direction.

**Alternative crossing:** fallen log at **(12,7)** — west bank (11,7) → log (12,7) → east bank (13,7). Locked at launch (log wedged in rocks, visible blocker). Levels L1→L1, no rise. Rejoins the trail at (13,7) → (13,8).

## 6. Elevation and transitions

| Level | Holder |
|---|---|
| **L0** | Willowmere (all cells) |
| **L1** | Whisper Grove, Twin Falls & Old Bridge |
| **L2** | Cliff Steps |
| **L3** | High Plateau & Stone Gate |

**Local exceptions on unassigned cells** (elevation is a separate property from region ownership):

- **(12,5)** — gorge, **L2** (waterfall source)
- **(12,11)** — buffer, **L0** (cascade base)

All other unassigned cells are **undesigned** — no uniform elevation is assigned.

### The four transitions — the only walkable level changes on the map

| ID | Cell A | Cell B | Change | Type |
|---|---|---|---|---|
| **T1** | (6,11) Willowmere **L0** | (6,10) Grove **L1** | +1 | Grass ramp — **open at launch** |
| **T2** | (11,8) Grove L1 | (12,8) Falls L1 | 0 | Bridge deck — a crossing, not a rise |
| **T3** | (15,8) Falls **L1** | (16,8) Cliffs **L2** | +1 | Scree slope |
| **T4** | (18,4) Cliffs **L2** | (19,4) Plateau **L3** | +1 | Stone steps |

Every other region-boundary adjacency is either **cliff face** or **water** — verified: 1 cliff pair Grove/Willowmere, 4 water/gate pairs Grove/Falls, 2 cliff pairs + 1 scree Falls/Cliffs, 1 step pair Cliffs/Plateau.

**Waterfalls are not walkable:** (12,5)→(12,6) and the (12,10)→(12,11) cascade are vertical drops with no walkable edge.

**Movement:** four-directional only. **Diagonals disabled** — this structurally prevents bypassing the bridge, the scree, the steps or the pond.

## 7. Trail — 14 waypoints

**13 primary waypoints**

| # | Cell | x% | y% | Level | Note |
|---|---|---|---|---|---|
| 1 | (4,13) | 18.8 | 84.4 | L0 | Trailhead |
| 2 | (6,11) | 27.1 | 71.9 | L0→L1 | **T1** |
| 3 | **(7,9)** | 31.3 | **59.4** | L1 | Grove south entry |
| 4 | (9,6) | 39.6 | 40.6 | L1 | Grove heart |
| 5 | (11,8) | 47.9 | 53.1 | L1 | Bridge approach |
| 6 | (12,8) | 52.1 | 53.1 | L1 | **Bridge deck** |
| 7 | (13,8) | 56.3 | 53.1 | L1 | East bank |
| 8 | (15,8) | 64.6 | 53.1 | L1 | Falls overlook |
| 9 | (16,8) | 68.8 | 53.1 | L1→L2 | **T3** |
| 10 | (18,5) | 77.1 | 34.4 | L2 | Shelf |
| 11 | (18,4) | 77.1 | 28.1 | L2 | Cliff top |
| 12 | (19,4) | 81.3 | 28.1 | L2→L3 | **T4** |
| 13 | (21,2) | 89.6 | 15.6 | L3 | **Stone Gate** |

**1 optional spur:** `(11,9)` — one cell south of (11,8); optional quest spur, not mandatory.

> ### ⚠️ Waypoint 3 — (7,9) is authoritative
>
> The W2 trail table has recorded waypoint 3 as **(7,9)** since **Rev 3**, with y = 59.4 %.
>
> **Rev 4 did not restate the waypoint table** — it preserved "14 trail waypoints (13 primary + 1 spur)" and "all 14 waypoints unchanged" **by explicit reference to Rev 3**. The value therefore inherits as **(7,9)**.
>
> **(7,10) appears only in Rev 2, which Rev 3 superseded.** It must not be restored. (Note: (7,10) *is* a legitimate **route connector cell** — see `(6,10) → (7,10) → (7,9)` — which is likely the source of the confusion.)
>
> A W4 Rev 1 correction briefly reverted this to (7,10). That was a regression to a superseded value and was withdrawn.

**Result of the trail:** exactly one waypoint touches water — the bridge at (12,8). Confirmed.

## 8. Quest nodes — 18 coordinates

| Region | Cells |
|---|---|
| **Willowmere (4)** | (3,12) (5,13) (2,14) (6,12) |
| **Whisper Grove (5)** | (8,5) (10,4) (6,5) (11,9) (9,9) |
| **Twin Falls & Old Bridge (3)** | (13,7) (14,9) (15,9) |
| **Cliff Steps (3)** | (16,5) (17,7) (18,6) |
| **High Plateau & Stone Gate (3)** | (19,3) (20,2) (21,3) |

**9 explorable** (Willowmere 4 + Grove 5) · **9 dormant** (Falls 3 + Cliffs 3 + Plateau 3).

None sits in water. Verified against the 19-cell water list.

## 9. Camera and playable-cell estimates

| Property | Status |
|---|---|
| Viewport | ~1 672 × 941 px ≈ **11.9 × 6.7 cells** — hypothesis, visually untested |
| Follow | Deadzone 6 × 3 cells — hypothesis |
| Clamp | Hard-clamped to world bounds — hypothesis |

**Playable cells are ESTIMATES only.** Known water 14 inside regions; known walkable (trail) 39; known non-walkable cliff face 3; **unclassified 75**. Node density must not be quoted from these as verified geometry.

## 10. Database seed — documented mismatch, not reconciled

| Item | Value |
|---|---|
| Seeded `trailhead` (x, y) | **(46.0 %, 84.0 %)** |
| Design trailhead | cell (4,13) ≈ **(18.8 %, 84.4 %)** |
| Difference | ≈ 27.2 pp in x |
| Status | **Legacy reference data.** The seed came from the reference screenshot's composition. The design places the settlement on the south-west edge. **No migration is proposed here.** |

## 11. Decisions recorded in the approved addendum

1. Water stays at **19 cells, 3 components**; lake and pond **spring-fed**; no additions
2. Waypoint 5 (11,9) is an **optional one-cell quest spur**, not a mandatory waypoint
3. **Launch movement is four-directional**; diagonals disabled — supersedes W1's 8-directional hypothesis
4. **Region ownership and elevation are separate properties**; local elevation exceptions are permitted on unassigned cells
5. **Database seed untouched**; its Trailhead mismatch is legacy reference data

## 12. Final consistency record

| Check | Result |
|---|---|
| Region areas | 24 + 56 + 20 + 15 + 16 = **131** ✅ |
| Unassigned | 76 + 5 + 64 + 108 = **253** ✅ |
| Map total | 131 + 253 = **384** ✅ |
| Water | 13 + 4 + 2 = **19** ✅ |
| Water components | **3** ✅ |
| Nodes | 9 + 9 = **18** ✅ |
| Waypoints | 13 primary + 1 spur = **14** ✅ |
| Transitions | **4**, only walkable level changes ✅ |
| Crossings | Bridge (12,8) open · log (12,7) locked ✅ |
