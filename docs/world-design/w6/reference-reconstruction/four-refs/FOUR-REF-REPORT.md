# Four-Reference Investigation

References downloaded to this folder; see `four-references.png` for the contact sheet.

| File | Size | Platform |
|---|---|---|
| `snow_forest.png` | 1600×1600 | itch.io |
| `forest_mine.png` | 1600×1600 | itch.io |
| `riverside.png` | 794×794 | itch.io |
| `greenhouse.png` | 1600×1600 | itch.io |

## 1. Individual breakdowns

### snow_forest (1600×1600)
- **Terrain:** snow field (near-white with blue-grey shading) with exposed grey rock outcrops; a frozen stream with blue ice crystals.
- **Elevation:** rock ledges / snow banks with hard edges — the only reference of the four with a clear stepped terrain.
- **Vegetation:** dark green conifers, uniform type, varied sizes.
- **Details:** grey boulders, small stones, dead grass tufts.
- **Layering:** snow → rocks → conifers → waterfall/ice.
- **Match:** best pack match `Floors_Tiles.png` @ 60,376 — **MSE 152.8**, a weak match.

### forest_mine (1600×1600)
- **Terrain:** brown earth with rock wall faces; a mine adit (dark opening) with a wooden ladder.
- **Vegetation:** broadleaf trees, tall bare dead trees, purple flowers, mushrooms, ferns.
- **Details:** boulders, wooden planks, dirt mounds.
- **Layering:** earth base → rock walls → cave opening → trees → small props.
- **Match:** `Floors_Tiles.png` @ 54,178 — **MSE 16.8, the strongest match of all four**.

### riverside (794×794)
- **Terrain:** green grass, blue river with a **brown soil band** between water and grass, soft light-brown dirt paths.
- **Structures:** teal shingle-roof cottage, long wooden dock with posts, white picket fences.
- **Vegetation:** broadleaf trees in green/yellow/orange, reeds and lily pads at the water.
- **Match:** `Water_tiles.png` @ 375,146 — **MSE 85.8**, partial.

### greenhouse (1600×1600)
- **Terrain:** green grass with **soft grey-brown winding paths**.
- **Structures:** large glass greenhouse with teal roof; wooden crop frames; white picket fences; crates of carrots and pumpkins.
- **Vegetation:** broadleaf trees (green/orange), pumpkin vines, planted beds.
- **Match:** a `Wall_Tiles.png` region — **MSE 23.1**, strong.

## 2. Cross-reference comparison

| Question | Finding |
|---|---|
| Assets shared between scenes | Trees (broadleaf + conifer), boulders, fences, crop beds, the character, grass appear in riverside and greenhouse |
| Terrain pieces in multiple scenes | **No.** Each scene uses a different base terrain: snow, brown earth, green grass |
| Different biome sets? | **Yes, visually** — snow / earth / grass are distinct palettes and materials |
| Tiles vs stamps vs sprites | All four are **layered compositions**: terrain base + large multi-tile shapes + individual sprites with occlusion |
| Extended/paid version? | **Not yet proven.** Matching found MSE 16.8–23.1 against installed sheets, which is near-exact — evidence *against* the "different pack" hypothesis |

## 3. Scale finding

All references match best at **native 1.0 scale**, not when downscaled:

| Reference | MSE @1.0 | MSE @0.5 |
|---|---:|---:|
| snow_forest | 152.8 | 481.6 |
| forest_mine | 16.8 | 17.8 |
| greenhouse | 23.1 | 81.0 |

So the four scenes share the pack's native pixel scale. The 1600 px files are not upscales of a smaller scene in a way that breaks matching.

## 4. What this reverses

An earlier report in this project concluded the **free pack does not contain the terrain** used in these mockups. **That conclusion is not supported by this measurement.** Mean squared error of 16.8 and 23.1 against `Floors_Tiles.png` and a `Wall_Tiles.png` region is far closer to "identical pixels" than to "unrelated art" (unrelated patches scored 1000–3300).

**Working conclusion: the installed pack very likely contains all the terrain these scenes use.** The earlier failures were method failures, not asset failures.

## 5. What is NOT established

- **Visual confirmation failed.** In `match-verification.png` I paired a reference patch with match coordinates taken from a *different* patch of the same scene, so the side-by-side does not correspond. Published here as a failed check, not as evidence.
- One reported match coordinate (`Wall_Tiles.png` @ 642,76) is **outside the bounds** of a 400×400 sheet, which means at least one recorded number is unreliable. The matching harness needs a bounds assertion before its output can be trusted.
- The snow scene's weak match (152.8) may mean either different assets or simply that my three sample patches missed the terrain.

## 6. Reconstruction proposal (not built)

Once matching is trustworthy, reconstruct from the **forest_mine** scene, because it has the strongest match and the simplest terrain (earth base + rock wall + cave).

Proposed composition, ~320×256 native:
1. Base: earth/dirt region from `Floors_Tiles.png` around the verified offset.
2. One rock-wall run from `Wall_Tiles.png`.
3. Two tree clusters from `Vegetation.png` at two scales.
4. Three to five boulders from `Rocks.png`.
5. One dead tree as focal point.

Grass and path stay out of it until their source regions are confirmed — they are the two elements that failed to match in the riverside scene.

## 7. Boundaries

No asset modified, recoloured or generated. No purchase. No production integration. W1–W5 untouched.
No commits or pushes.
