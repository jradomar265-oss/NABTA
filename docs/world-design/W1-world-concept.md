# W1 — World Concept

**Status: ✅ APPROVED** (closed at the transition to W2)

Stage 2 · W1: World Identity. Approved provisionally with refinements, then closed.

---

## 1. World identity and working name

| Item | Value |
|---|---|
| **World** | **Nabta — the Verdant Reach** |
| **Settlement** | **Willowmere** |
| Landmarks | **Willowmere** settlement · **Whisper Grove** · **Twin Falls** · **Old Bridge** · **Cliff Steps** · **High Plateau** |

"Verdant Reach" gives the world its own identity beyond the product name — a valley that grows outward as the learner grows.

The six named landmarks align with the six locations seeded in `supabase/migrations/202611010015_world_foundation.sql` (`trailhead`, `cabin`, `bridge`, `grove`, `falls`, `gate`), so the concept lands on existing schema rather than requiring new structure.

## 2. Core story and purpose

A valley once tended by scholars has gone quiet. Its paths have overgrown, its gate has dimmed, its guardians scattered. The learner arrives at Willowmere as the first new arrival in a long time. Nothing is broken and nothing is rescued by force — the world is **dormant and waiting**, and it wakes through understanding.

The Stone Gate's light is fed by the valley's collected knowledge: every solved challenge brightens a little more of the map. **Progression is visible in the environment itself**, not confined to a menu.

**Purpose:** to make a learner's own learning legible to them — not a number, but a bridge repaired, a grove grown brighter, a gate opened.

## 3. Overall visual identity

Forest-led, warm, hand-tended.

| Element | Direction |
|---|---|
| Palette | Forest greens and moss (~55 % of screen), warm oak and terracotta, cool stone grey with moss, cyan-teal water, rare cherry-pink canopy accents |
| Rendering | Native pixel art, no smoothing, no gradients, no photographic texture; 1 px hard outline on silhouettes |
| Light | Top-left key light throughout; warm lantern/brazier accents as points of interest |
| Height | 1–2 tile elevation via cliff lips and stone steps — **never isometric** |
| Density | Generous negative space so avatars and quest markers read against foliage |

The world should feel **inhabited, not decorated** — every prop is something a person would own.

## 4. Main environmental themes — five bands

| Band | Theme | Emotional register |
|---|---|---|
| **Willowmere** | Shelter, belonging, first steps | safe |
| **The Path** | Journey, transition | curious |
| **Whisper Grove** | Depth, quiet focus | focused |
| **Twin Falls & Old Bridge** | Crossings, effort | challenged |
| **High Plateau & Stone Gate** | Achievement, overview | accomplished |

Each band has a distinct emotional register so students learn to read where they are and what is being asked.

## 5. Student experience and exploration philosophy

- Nothing is hidden behind guessing — locked paths always show why, and show the landmark beyond
- Every arrival is a small reward
- The student leads; quests appear as world objects approachable in any order within a zone
- **Failure costs nothing** — a wrong answer costs XP opportunity, never progress, never a penalty state
- One avatar, four facings; the world is what changes

## 6. One world for all grades, subjects and curricula

**Single world. Depth, not geography.**

| Mechanism | Scaling |
|---|---|
| Quest medallions | A location hosts many quests; the same landmark serves any band |
| NPC tutors | Curriculum-neutral characters whose dialogue is populated by the question being asked |
| Zone gating | Gated by mastery, not age or grade |
| Subject neutrality | Biomes carry no subject identity; subjects attach to challenges |
| Growth | The map extends outward by adding zones, not by duplicating |

## 7. Camera perspective and movement

| Property | Approved |
|---|---|
| Projection | **Top-down with slight downward 2.5D tilt** |
| Facing | 4-directional sprite facing |
| Camera | Follow-cam with deadzone, clamped to world bounds |
| Rejected | Isometric diamonds, side-scroller parallax, free rotation |

**Movement superseded:** W1 proposed "smooth 8-directional walk". **W3 closed this to strictly four-directional movement with diagonals disabled**, and that decision supersedes W1. See W3 §Movement.

## 8. Core visual design principles

1. One world, growing outward — never a new map per grade or subject
2. Forest first — foliage is the default; landmarks are clearings within it
3. Warmth over spectacle
4. Readable at a glance
5. Progress is environmental
6. Every prop earns its place
7. Consistent light — top-left key, warm accents only at points of interest
8. Reward arrival
9. Paced density — the world breathes
10. No dead ends — every locked path shows its destination

---

## Launch structure (accepted at W2)

| Status | Regions |
|---|---|
| **Initially explorable** | Willowmere · Whisper Grove |
| **Visible but locked** | Twin Falls & Old Bridge · Cliff Steps · High Plateau & Stone Gate |

Locked zones must not feel punitive and must not imply students are behind.

## W1 refinements accepted before W2

1. Environmental progression reflects **learning evidence and mastery**, not XP accumulation alone
2. Zone access supports **alternative learning paths** and avoids negative comparison
3. Movement and camera measurements are **design hypotheses** until visually tested

---

## Asset dependency noted at W1

Architecture assets (cottage, shrine gate, bridges, fences, gates, well, lanterns, banners) were **source-audited with Method A selected but NOT extracted**. This remains the material open dependency for any built landmark.
