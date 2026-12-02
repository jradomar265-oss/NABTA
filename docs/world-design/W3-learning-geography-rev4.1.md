# W3 — Learning Geography, Revision 4.1 (+ closure record)

**Status: ✅ APPROVED AND CLOSED**

Stage 2 · W3: how learning activities, progression, quests, landmarks and evidence fit into the approved Verdant Reach world. **Geography is unchanged by W3.**

---

## 1. Three-part progression model

The central correction of W3: three different ideas had been called "unlock". They are now permanently separated.

| | **A. Exploration access** | **B. Learning mastery** | **C. Milestone completion** |
|---|---|---|---|
| Question | May I walk there? | Do I understand this objective? | Have I completed the Gate challenge? |
| Governed by | Rule R + gate extras | M1 + M2 + M3, per objective | Mastered set + breadth + teacher-confirmed artefact + reflection |
| Proves | readiness to try | understanding | consolidation |
| Proves nothing about | understanding | travel rights | — |

**A never implies B. B never gates A. XP is an input to none of the three.**

## 2. Rule R — exploration readiness

### R1 — qualifying visits

```
≥ 2 qualifying visits to the SAME region, ≥ 6 hours apart (start-to-start)
```

A qualifying visit is a server-recorded **completed learning interaction** containing **≥1 server-graded response**. Opening the app, entering the map, or viewing a node does **not** count. Multiple nodes within one session = **one visit**.

**Context binding:** every visit stores `classroom_id` and `band_id`. Visits contribute to R1 **only within their exact context** `Student + Classroom + Region + Band`. A Classroom or Band change **closes the current visit** (fourth close condition, earliest-fires). Historical visits are restored on return, never transferred.

**Visit close:** earliest of — leaving the region · 30 min inactivity · session end · context switch.

### R2 — evidence (one of two)

**R2(a) accuracy signal**

```
≥5 previously-unseen server-graded items at the current band
correct >= ceil(0.60 × n)
```

Worked: 5 items → ≥3 · 6 → ≥4 · 8 → ≥5 · 10 → ≥6.

**R2(b) completed re-teach cycle**

```
Step 1  Pre-teach set: ≥3 items, < 60 % correct
Step 2  Guided re-teach module COMPLETED (see C2)
Step 3  Post-teach set: ≥3 PREVIOUSLY UNSEEN items,
        correct >= ceil((2/3) × n)      (3 items → ≥2, displayed 67 %)
```

All three steps in order, same region, same band. (b) requires only **3** post-teach items versus (a)'s 5 — deliberately more accessible because guided instruction preceded it.

### Family diversity (applies to R2)

| Rule | Value |
|---|---|
| Max items per `item_family_id` per pending evaluation | **2** |
| **Minimum distinct families** | **`ceil(n / 2)`** — 3 at n=5–6, 4 at n=7–8, 5 at n=10 |

## 3. Gates

| Gate | Condition 1 | Condition 2 | Condition 3 | Extra may be a visit? | Third activity? |
|---|---|---|---|---|---|
| **T1** | — | — | — | **OPEN at launch** — physical transition, not a gate | — |
| **T2 — Old Bridge** | R1 in Grove | R2 in Grove | — | — | no |
| **T3 — Cliff Steps** | R1 in Falls | R2 in Falls | **Transfer *attempt*** at N10/N11 | ✅ may be visit 1 or 2 | ❌ **not required** |
| **T4 — High Plateau** | R1 in Cliffs | R2 in Cliffs | **Staged-check *attempt*** at N15 (stage 1, ≥1 response) | ✅ may be visit 1 or 2 | ❌ **not required** |

**Hard rules:** a Transfer attempt must **never require success**; a staged-check attempt must **never require passing**. Success belongs to mastery, not access.

**Gate extras are never hidden inside Rule R** — they appear as separate visible conditions ("2 of 2 visits · evidence met · transfer tried").

## 4. Learning mastery

| Signal | Definition |
|---|---|
| **M1** | `correct >= ceil(0.8 × n)` on **n ≥ 5** globally-unseen items at the objective's band, **on each of two occasions** |
| **M2** | Those two occasions are **≥24 h apart** — measured `occasion2.opened_at − occasion1.opened_at`, `opened_at` = first eligible response |
| **M3** | **Successful** transfer of the same objective at a **different node archetype** |

Worked M1 thresholds: 5 → ≥4 · 6 → ≥5 · 7 → ≥6 · 8 → ≥7 · 10 → ≥8.

**M1 family diversity:** ≤2 per `item_family_id` **per occasion**, applied independently to each occasion (not pooled).

**M1 occasion lifecycle:** opens with a **fixed planned size `n`, 5–10, default 6**, set before any response. Closes permanently at exactly `n` eligible responses.

| State | Condition |
|---|---|
| **Open** | `answered < n`; slots available |
| **Incomplete** | session ended with `answered < n` — **resumes to Open**; filled slots immutable; only remaining slots fillable |
| **Closed — Qualifying** | `answered = n`, all requirements met — terminal |
| **Closed — Non-Qualifying** | `answered = n`, any requirement missed — terminal; a **new** occasion may open later |
| **Qualified — Awaiting M2** | occasion 1 closed qualifying; the objective awaits its second occasion |

**Occasion 2 cannot open before 24 h from the accepted Occasion 1's `opened_at`.** An early attempt creates no occasion; its responses are practice only (novelty still consumed).

**Attempt ≠ qualifying occasion.** Failed attempts are retained permanently and occupy no qualifying slot. The first attempt closing *Qualifying* becomes the accepted Occasion 1 and sets the M2 anchor; a failed Occasion-2 retry **never resets** that anchor.

## 5. Milestone completion

| Requirement | Value |
|---|---|
| Mastered objectives | **≥3** |
| Distinct subjects | **≥2** — and the 3 masteries **must span both subjects** |
| Distinct subject definition | **top-level curriculum subject** (Mathematics, Science, Arabic…) — strands are not subjects |
| Teacher-confirmed open-ended artefact | **1** |
| Reflection completed | **1** |

**Authority sequence:** system computes mastery → system checks breadth and reflection → **teacher confirms the artefact** → system records completion. AI cannot make a final academic judgement on ambiguous open-ended work.

## 6. Quest nodes — all 18

Coordinates preserved from W2. **N8 renamed to The Fern Overlook.**

| ID | Cell | Identity | Archetype | State |
|---|---|---|---|---|
| N1 | (3,12) | The Notice Board | Observe | Explorable |
| N2 | (5,13) | The Hearth Circle | Practise (low stakes) | Explorable |
| N3 | (2,14) | The Pond Stones | Observe / Measure | Explorable |
| N4 | (6,12) | The Garden Gate | Apply | Explorable |
| N5 | (8,5) | The Moss Archive | Explain | Explorable |
| N6 | (10,4) | The Canopy Platform | Reflect / Explain-back | Explorable |
| N7 | (6,5) | The Fallen Log | Deep Practice | Explorable |
| **N8** | **(11,9)** | **The Fern Overlook** | Observe / classify at distance | Explorable (spur) |
| N9 | (9,9) | The Sparkle Path | Spaced Review | Explorable |
| N10 | (13,7) | The Falls Ledge | Apply / Transfer | Dormant |
| N11 | (14,9) | The Bridge Keystone | Connect | Dormant |
| N12 | (15,9) | The Spray Basin | Model | Dormant |
| N13 | (16,5) | The Scree Shelf | Scaffolded Practice | Dormant |
| N14 | (17,7) | The Chimney Crack | **Repair** | Dormant |
| N15 | (18,6) | The Step Cairns | Staged mastery check | Dormant |
| N16 | (19,3) | The Wind Table | Reflect / metacognition | Dormant |
| N17 | (20,2) | The Shelf of Works | Create / portfolio | Dormant |
| N18 | (21,3) | The Gate Threshold | Milestone | Dormant |

**N8 note:** renamed from "The Lake Shallows" because the nearest lake cell (10,8) is **diagonal** from (11,9) and therefore not adjacent under four-directional movement. The node is a **viewpoint** with a clear sightline west-north-west across intervening ground — no shoreline, no adjacency claim. **Elevation remains L1**; any "raised" appearance is visual only and must not alter the approved cell elevation.

## 7. Evaluation purpose — three-value model (Rev 4.1)

Every server-graded response is assigned **exactly one** purpose at recording, **immutably**:

| Purpose | Serves | May also serve? |
|---|---|---|
| `R2_GATE_TALLY` | a gate's Rule R evidence | ❌ |
| `M1_MASTERY_OCCASION` | one M1 occasion of one objective | ❌ |
| `C2_RETEACH_CHECK` | C2 re-teach completion | ❌ |

**Mutual exclusion both directions.** A `C2_RETEACH_CHECK` cannot feed R2 or M1; an R2/M1 response cannot satisfy C2. **C2 completion evidence must never become mastery evidence through reuse.**

**Novelty is unaffected by purpose** — a variant presented as a C2 check is recorded as `presented` and is never globally unseen again.

**Purpose ≠ participation.** A response's evaluation purpose is **response-level**; its ability to establish R1 is **session-level**. A C2 check response can establish R1 participation while serving only C2.

## 8. Novelty and exposure

```
UNIQUE ( student_id, variant_signature )     ← global, context-free
```

| Field | Identifies |
|---|---|
| `item_family_id` | the underlying question/family (stable) |
| `item_instance_id` | one specific generated variant |
| `variant_signature` | material content: family + stem template + normalised parameters + required reasoning ops + answer form |

**A new `item_instance_id` alone never makes a previously presented question novel.**

**Exposure lifecycle:** `presented` (at first display, before any answer) → `answered` | `discarded`. **Never deleted or reset** by classroom switching, band switching or return. Novelty is **global per student for life**.

**Material change test:** a variant is legitimately new only if values/operands, context, reasoning demanded or answer form materially change — re-skins and re-ordering are **the same signature**.

## 9. Retry conditions — C1 / C2 / C3

```
A new M1 occasion may open only when ALL THREE hold:
  C1  the previous occasion is CLOSED (immutable)
  C2  a guided RE-TEACH module for the objective is COMPLETED
  C3  the new occasion opens in a SESSION AFTER the failed occasion's session ENDED
```

Retries are **unlimited and condition-based** — no cap, no timer. Rationale: caps punish persistence, timers teach nothing.

### C2 — verifiable completion

**C2 requires a response the server successfully EVALUATED. Correctness is irrelevant.**

| Response | Evaluated? | Satisfies C2? |
|---|---|---|
| Correct | ✅ | ✅ |
| **Incorrect** | ✅ | ✅ **— the intended case** |
| Blank | ❌ | ❌ |
| Malformed | ❌ | ❌ |
| Abandoned | ❌ | ❌ |
| Open-ended awaiting teacher review | ⏸ | ❌ — an objectively gradable check is also required |

C2 = level 4: `re_teach_completed` written server-side, requiring 100 % of mandatory activities completed, **≥1 server-graded check answered**, no mandatory step skipped, completion written by the server. **A client-side button click alone is never sufficient.**

### C3 — session guarantees

| | Guarantee |
|---|---|
| G1 | Server-authoritative closure — no client can close, extend or reopen |
| G2 | Atomic: exactly one `closed_at`, set once |
| G3 | Closed `session_id` is permanently dead |
| G4 | A request at/after the boundary is never served by the old session |
| G5 | ≤1 active session per `Student + Classroom + Band`; competing creation serialized |
| G6 | **Concurrent tabs share the one active session** — no cross-tab bypass |
| G7 | `last_activity_at` server-derived only; client clocks and idle pings cannot extend |
| G8 | `closed_at = last_activity_at + inactivity_window` — deterministic |

Refresh, tab reopen and activity relaunch all **fail** C3 (same session resumes). Session closure is distinct from visit closure: closing a visit never closes a session.

## 10. Evidence authority

| Evidence | Produced by | Counts toward exploration | Mastery | Milestone |
|---|---|---|---|---|
| Objective responses | server grading | ✅ R2(a) | ✅ M1 | ✅ contributes |
| Re-teach cycle completion | server-recorded sequence | ✅ R2(b) | ❌ | ❌ |
| AI explanatory feedback | AI | ❌ | ❌ | ❌ |
| AI misconception hypothesis | AI | ❌ | ❌ | ❌ |
| Teacher-reviewed open-ended assessment | AI drafts, **teacher approves** | ❌ | ✅ masters the objective | ✅ **required** |
| Transfer evidence | server-validated | ✅ as *attempt* | ✅ M3 | ✅ contributes |

**Hard limits:** AI never assigns a grade of record, never makes high-impact placement decisions, never makes an unreviewed final mastery judgement. Teacher approval is required before any assessment or intervention is published. Answer keys never reach the client.

## 11. Environmental progression — additive only

| Evidence | World change |
|---|---|
| Strand gaining evidence | Willowmere lanterns brighten |
| Breadth across subjects | Grove canopy gains colour |
| Transfer success | Bridge ropes tighten |
| **Completed re-teach cycle** | **A mark is carved into the Step Cairns** |
| Accumulated mastery | Stone Gate glow intensifies |

**Nothing ever dims, decays or is removed.** The earlier "moss recedes with first-attempt accuracy" idea was **withdrawn** as punitive.

**N13 support usage** is recorded for adaptation only — never displayed as a score, never ranked, never labelled a deficit.

## 12. Three student journeys (summary)

| Student | Path | Transfer success | Reached Plateau | Milestone |
|---|---|---|---|---|
| **Layla** Grade 2 | R2(a) cold evidence throughout | not required | ✅ | pending M3 |
| **Omar** Grade 7 | R2(b) after re-teaching, twice | attempted | ✅ | pending M3 |
| **Sara** Grade 10 | R2(a) after re-teach | **never successful** | ✅ | ❌ **blocked at C** |

Sara's case is the deliberate demonstration: **exploration was never mastery.** She crosses all three gates with zero successful transfers and correctly cannot complete the milestone.

## 13. Provisonal thresholds (NOT empirically validated)

| Threshold | Value | Status |
|---|---|---|
| R2(a) | 60 % | 🔶 provisional |
| R2(b) | 2/3 (`ceil`) | 🔶 provisional |
| M1 | 80 % | 🔶 provisional |
| Occasion size `n` | 5–10, default 6 | 🔶 provisional |
| Inactivity window | 30 minutes | 🔶 provisional |

Verification requires real item-performance data and controlled review.

## 14. Open issues carried forward — ALL STILL OPEN

| # | Item | Status |
|---|---|---|
| 1 | Band-to-grade mapping | ❓ open |
| 2 | **M1 family-diversity bound** (`ceil(n/2)` vs capping M1 `n` at 6) | ❓ **OPEN — implementation consistency** |
| 3 | Threshold calibration (60 % / 2/3 / 80 %) | 🔶 provisional |
| 4 | `n = 6` suitability for the youngest band | 🔶 provisional |
| 5 | C2 re-teach module depth | 🔶 provisional |
| 6 | 30-minute session/visit inactivity window | 🔶 provisional |
| 7 | Dual-role artefact confirmation UI | ❓ open |
| 8 | Reflection validity after artefact rejection | ❓ open |
| 9 | C3 new-session rule for young learners | 🔶 provisional |
| 10 | Teacher visibility of retries | ❓ open policy |

**Note on item 2:** the same arithmetic that corrected R2's family minimum applies to M1 — Rev 3.4/3.5/3.7 state "≥3 distinct families", exact at the default `n = 6` but understating the bound for `n = 7–10`. **No M1 rule was changed.** Recorded as OPEN for implementation consistency.

## 15. W3 closure record

| Item | Recorded |
|---|---|
| W3 status | **APPROVED AND CLOSED** |
| Three-value purpose model | Accepted |
| C2-only sessions qualifying for R1 | Accepted — participation only |
| R2 minimum family diversity | `ceil(n / 2)` |
| M1 family-diversity observation | OPEN — no M1 rule changed |
| W1 / W2 / W3 prior decisions | Preserved |
| W2 Revision 4 | Untouched |
