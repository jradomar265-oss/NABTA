# Pixel Crawler Reference Reconstruction — Analysis Report

Source reference: `reference.png` (downloaded from the itch.io URL), 794 × 794.
Installed pack audited: `Pixel Crawler - Free Pack 2.11`.

## Method

1. The reference was downloaded and inspected at full size plus two zooms (`reference-inspect.png`).
2. **Pixel-exact patch matching**: 16 × 16 patches taken from the reference were compared against
   all 112 sheets large enough to contain them, using sliding-window SSD. Per-pixel mean squared
   difference is reported, so a genuine match approaches 0 and an unrelated asset is in the thousands.
3. **Scale hypothesis test**: the same patch was re-matched after downscaling the reference to
   0.75, 0.67 and 0.5 to determine whether the mockup is upscaled.

## Scale finding — VERIFIED

| Reference scale | Best per-pixel error |
|---|---:|
| **1.00 (native)** | **85.79** |
| 0.75 | 479.46 |
| 0.67 | 681.17 |
| 0.50 | 292.91 |

Native 1:1 gives by far the lowest error. **The reference is at the same pixel scale as the pack** —
it is not an upscaled render, so pixel matching is a valid test.

## Patch matching results

| Reference element | Best source sheet | Offset | Per-pixel error | Verdict |
|---|---|---|---:|---|
| River shoreline | `Environment/Tilesets/Water_tiles.png` | 375,146 | **85.79** | **PARTIAL** — same art family, not identical |
| Grass interior | `Water_tiles.png` (next: `Wall_Variations`) | 57,42 | 1041.53 | **UNCONFIRMED** |
| Water interior | `Water_tiles.png` | 192,25 | 1408.65 | **UNCONFIRMED** |
| Dirt path / grass edge | `MockUps/Tavern.png` | 1863,352 | 3338.48 | **UNCONFIRMED** |

The river shoreline result is **6× to 8× better than any alternative**, which is a real signal:
the free pack does contain the water/island art family used in the mockup.

The other three are not close. In particular the **grass and dirt path of the reference have no
counterpart in the installed pack** — not at a different offset, not at a different scale.

## Phase 1 — Reference breakdown and likely sources

| # | System | Likely source | Confidence |
|---|---|---|---|
| 1 | Grass ground with tufts and value variation | *no match found* | **UNCONFIRMED** — pack grass is flat (only 2 textured interior tiles, both near-uniform) |
| 2 | River, shoreline, brown soil lip | `Water_tiles.png` islands (grass/dirt rim + water), used inverted or cropped | **PARTIAL** |
| 3 | Trees — round canopies, green/yellow/orange, several sizes | `Props/Static/Vegetation.png` (20 sprites), or `Trees/Model_01` | **PARTIAL** |
| 4 | House — teal shingle roof, timber walls, windows, door | `Structures/Buildings/Roofs.png` + `Walls.png` | **VERIFIED (components)** — both sheets contain these exact pieces |
| 5 | Wooden dock / pier | not identified by name; `Sawmill/Base.png`, `Level_1/2` contain plank platforms | **UNCONFIRMED** |
| 6 | White picket fences | present as small pieces in `Farm.png` / `Walls.png` | **PARTIAL** |
| 7 | Farm plots, crops, scarecrow | `Props/Static/Farm.png` | **VERIFIED** |
| 8 | Character | `Entities/Characters/Body_A` | **VERIFIED** |
| 9 | Rocks, flowers, small details | `Rocks.png`, `Vegetation.png`, `Tools.png` | **VERIFIED** |

## Phase 3 — How the reference is constructed

**Verified**
- Sprite scale is native and identical to the pack's.
- The house is assembled from separate roof, wall, window and door pieces — it is not one sprite.
- Vegetation is layered sprites over ground, with trees drawn in front of and behind buildings.
- The river bank contains a **brown soil band between water and grass**, matching the island
  stamps' rim structure in `Water_tiles`.

**Hypothesis (not proven)**
- The river is built from the island stamps' water/rim region cropped and reused, rather than a
  dedicated river autotile.
- The reference was made with the **paid/extended** pack, which supplies the textured grass,
  dirt paths and water autotile that the free 2.11 pack lacks.

## Why the reconstruction test was not completed

Phase 4 requires grass, a river section, vegetation clusters and rocks. Phase 2 established:

| Required | Status in installed pack |
|---|---|
| Textured grass comparable to reference | **absent** — 2 near-flat interior tiles |
| Water with an organic usable edge against grass | **absent** — the only water is a rectangle or an island stamp |
| Dirt path | **absent** — 0 grass↔dirt tiles |

Building Phase 4 from these would repeat the failures already produced in
`verdant-flat/` and `verdant-flat/phase1-stamp-test/`. Per the brief ("do not force the assets",
"do not claim an element is unavailable until all relevant sheets have been inspected"), all 112
candidate sheets were searched, and the conclusion is that the terrain art the reference depends on
is **not present in the free pack**.

## Files in this directory

| File | Contents |
|---|---|
| `reference.png` | the downloaded reference, unmodified |
| `reference-inspect.png` | full view plus two zooms |
| `patch-match.json` | per-patch best match: sheet, offset, per-pixel error |

## Boundaries observed

No asset modified, recoloured, redrawn or generated. No production integration. W1–W5 untouched.
No purchases. No commits or pushes.
