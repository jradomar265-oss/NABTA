# Sprint 5 — Regression investigation & verification

## Priority 1 — the 768px "regression": NOT a product defect

**Investigation**
- Sprint 4 reported `under44 = 91` at 768px on `/teacher`.
- Sprint 5 diagnostic at 768px after a settled render: **`under44 = 0`**, controls counted, **no duplicated `#library`** (1), **no duplicated `#classes`** (1).
- The block-splice did **not** duplicate content; div-depth matching closed both blocks exactly once.

**Root cause:** measurement timing. Sprint 4's harness measured during a streaming/unstyled frame, when anchors and buttons render at their intrinsic (unstyled) heights — all under 44px. Sprint 3 waited longer and saw 0; Sprint 5 added an explicit stability gate (poll until the control count is unchanged across two samples) and also sees 0.

**No fix to product code was required**, and none was made. The harness was fixed instead — which is the correct correction, because the defect was in the measurement.

## Verification matrix (stability-gated, live, authenticated)

```
classroomHref: NOT FOUND
  teacher-studio @390: controls=85 under44=0 overflowX=0 dupLib=1 dupCls=1
  teacher-studio @768: controls=85 under44=0 overflowX=0 dupLib=1 dupCls=1
  teacher-studio @1440: controls=85 under44=0 overflowX=0 dupLib=1 dupCls=1
  teacher-analytics @390: controls=10 under44=0 overflowX=0 dupLib=0 dupCls=0
  teacher-analytics @768: controls=10 under44=0 overflowX=0 dupLib=0 dupCls=0
  teacher-analytics @1440: controls=10 under44=0 overflowX=0 dupLib=0 dupCls=0
  student-home @390: controls=6 under44=0 overflowX=0 dupLib=0 dupCls=0
  student-home @768: controls=6 under44=0 overflowX=0 dupLib=0 dupCls=0
  student-home @1440: controls=6 under44=0 overflowX=0 dupLib=0 dupCls=0
  student-quest @390: controls=6 under44=0 overflowX=0 dupLib=0 dupCls=0
  student-quest @768: controls=6 under44=0 overflowX=0 dupLib=0 dupCls=0
  student-quest @1440: controls=6 under44=0 overflowX=0 dupLib=0 dupCls=0
```

- `overflowX = 0` on every route at 390 / 768 / 1440.
- `under44 = 0` on every measured route at every width.
- `#library` and `#classes` appear exactly once (no duplication).

## Priorities 2–4

- **Classroom detail:** still NOT captured — link not present in the settled /teacher DOM.
- **Student quest three-zone reconstruction:** **NOT DONE.** The page retains its previous two-column composition.
- **Reference comparisons:** not produced.

## Honest conclusion

Sprint 5 resolved Priority 1 correctly (the regression was a harness artefact; the harness is now gated). Teacher Studio keeps its reference structure (library wide, classes rail). All routes measured have zero overflow and zero undersized targets after settling. **The Student Quest three-zone reconstruction was not delivered**, so Sprint 5 is **PARTIAL**, not complete.
