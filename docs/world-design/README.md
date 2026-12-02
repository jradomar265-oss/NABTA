# NABTA — World Design Archive

**Permanent record of the World Design decisions taken in Stage 2 (W1–W4).**

This archive was created on explicit authorization as a documentation-only task. It reconstructs the approved and proposed design records from the conversation in which they were decided. **No original design file existed before this archive** — W1–W4 were delivered in conversation only. Content is therefore a faithful reconstruction, not a recovered original.

---

## Index

| Document | Phase | Status |
|---|---|---|
| [W1-world-concept.md](./W1-world-concept.md) | W1 — World Identity | ✅ **APPROVED** |
| [W2-world-geography-rev4.md](./W2-world-geography-rev4.md) | W2 — World Geography | ✅ **APPROVED AND CLOSED** (Revision 4 + addendum) |
| [W3-learning-geography-rev4.1.md](./W3-learning-geography-rev4.1.md) | W3 — Learning Geography | ✅ **APPROVED AND CLOSED** (Revision 4.1) |
| [W4-map-blueprint-rev1-proposal.md](./W4-map-blueprint-rev1-proposal.md) | W4 — Map Blueprint | ⚠️ **PROPOSAL ONLY — NOT APPROVED** |

**The distinction matters.** W1, W2 and W3 are binding. W4 is an unapproved proposal and may change.

---

## Revision history

| Phase | Revisions delivered | Final state |
|---|---|---|
| W1 | W1 (single) | Approved provisionally, then closed |
| W2 | Rev 1 → Rev 2 → Rev 3 → **Rev 4** → addendum | Rev 4 approved; addendum recorded decisions |
| W3 | Rev 1 → 3.2 → 3.3 → 3.4 → 3.5 → 3.6 → 3.7 → 3.8 → 3.9 → 4.0 → **4.1** | Rev 4.1 approved and closed |
| W4 | Rev 1 → Rev 1 corrections → source reconciliation | **Rev 1 remains a proposal** |

Superseded revisions are not reproduced here. Where a superseded value still causes confusion, it is named explicitly so the record cannot regress.

---

## Binding decisions at a glance

- **World:** Nabta — the Verdant Reach · settlement **Willowmere**
- **Canvas:** 24 × 16 cells · 140 px cells · **3 360 × 2 240 px** (see W2 note on the 2 256 error)
- **Regions:** 5, **131 cells** total, half-open rectangles
- **Unassigned:** **253 cells** (76 perimeter + 5 buffered water + 64 corridors + 108 wilderness)
- **Water:** **19 cells**, **3 components** (C1 13 · C2 4 · C3 2); lake and pond are **spring-fed and isolated**
- **Quest nodes:** **18** coordinates, **9 explorable / 9 dormant**
- **Trail:** **14 waypoints** = 13 primary + 1 spur at (11,9); **primary route = 33 cells**
- **Transitions:** T1, T2, T3, T4 only; **T1 open at launch**
- **Movement:** four-directional, diagonals disabled
- **Elevations:** L0 Willowmere · L1 Grove + Falls · L2 Cliff Steps · L3 Plateau
- **Database seed:** untouched; its Trailhead coordinate is legacy reference data

---

## Known open issues (not resolved by this archive)

**Learning policy (W3, ten items, all still open — see W3 document):** band-to-grade mapping · M1 family-diversity bound · threshold calibration · `n = 6` for youngest band · C2 re-teach depth · 30-minute inactivity window · dual-role artefact confirmation · reflection validity after rejection · C3 new-session rule for young learners · teacher visibility of retries.

**Map/visual (W4):** perimeter appearance unresolved · BFS node distances **provisional** until terrain walkability is defined · "no nodes on cliff faces" is **UNVERIFIED** · camera parameters provisional · two-emissive rule provisional.

**Structural:** this archive is the first persisted record. Before W5, or any handoff, these documents are the only on-disk source.

---

## Archive conventions

- **`NOT RECOVERED — REQUIRES SOURCE CONFIRMATION`** marks any detail that could not be reconstructed confidently from the conversation.
- Revisions that were superseded but remain reference points are named, never restored.
- Open questions are preserved as open. Nothing is silently resolved.
- Counts and coordinates are reproduced exactly as approved, with the verification that established them where relevant.

---

## Scope statement

Created under a documentation-only authorization. No application code, configuration, `.gitignore`, assets, database objects, migrations or deployments were touched. Nothing was committed or pushed. W5 was not started.
