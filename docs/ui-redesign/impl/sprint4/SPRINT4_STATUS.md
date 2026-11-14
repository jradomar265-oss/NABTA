# Sprint 4 — status (honest)

## Completed
**Teacher Studio structure — DONE (Priority 1)**
- DOM order physically swapped: `#library` now precedes `#classes` in the JSX tree.
- Live verification @1440: `first = library`, library width **649 px** vs classes **447 px** (grid `1.45fr 1fr`) — the reference's wide-main + narrow-rail relationship.
- `overflowX = 0` at 390 / 768 / 1440.
- `tsc` PASS · `lint` PASS · `npm run build` PASS (dev server stopped first).
- Evidence: `sprint4/teacher-studio/{390,768,1440}.png`, `sprint4/teacher-verify.json`.

## Regression found and NOT resolved
At **768 px the teacher page reports 91 interactive elements under 44 px** (it reported 0 before the swap). This is a real signal that must be investigated before the teacher route is accepted. Possible causes: content duplicated by the block swap, or the stacked layout exposing controls that were previously in the hidden rail.

## Not done
- **Student Quest three-zone reconstruction** — not started this sprint.
- **Classroom Detail** — still not captured (harness fix exists but not re-run for this route).
- Reference-vs-live side-by-side comparison images — not produced.
- Analytics / student home / landing / login — not reconstructed.

## Conclusion
Sprint 4 is **INCOMPLETE**. Priority 1 achieved the required structural relationship; Priority 2 and 3 were not delivered; one regression is open.
