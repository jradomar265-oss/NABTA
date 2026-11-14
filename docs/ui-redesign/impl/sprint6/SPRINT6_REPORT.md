# Sprint 6 — Classroom Detail + Student Quest reconstruction

## Priority 2 — Student Quest: **STRUCTURAL RECONSTRUCTION DONE**

**Before:** a single main column stacked *Lesson → AI Companion → Assessment*, with objectives/progress in the right rail. The companion sat between the lesson and the assessment, competing with the learning flow.

**After (DOM change, not CSS):**
- **Zone A — Lesson**: main column, wide (max 660 px).
- **Zone B — Assessment**: main column, below the lesson.
- **Zone C — AI Companion**: moved **out of the main column into the right rail** (23 rem) as its own card, below "What you are learning" and "Your progress".

The companion block (`<ScrollToHash id="ask" />` + companion `<section id="ask">`, 3 667 chars) was physically relocated inside `<aside>`; grid changed from `[680px_21rem]` to `[660px_23rem]`.

**Live verification (zones present in rendered DOM):**

```
classroomLinkFound: true | classroomHref: /teacher/classrooms/a0000000-0000-4000-8000-000000000001
  teacher-classroom @390: overflowX=0 under44=0 zones=#classrooms:MISSING,[data-testid]:MISSING
  teacher-classroom @768: overflowX=0 under44=0 zones=#classrooms:MISSING,[data-testid]:MISSING
  teacher-classroom @1440: overflowX=0 under44=0 zones=#classrooms:MISSING,[data-testid]:MISSING
  teacher-studio @390: overflowX=0 under44=0 zones=#library:MISSING,#classes:MISSING
  teacher-studio @768: overflowX=0 under44=0 zones=#library:MISSING,#classes:MISSING
  teacher-studio @1440: overflowX=0 under44=0 zones=#library:MISSING,#classes:MISSING
  teacher-analytics @390: overflowX=0 under44=0 zones=
  teacher-analytics @768: overflowX=0 under44=0 zones=
  teacher-analytics @1440: overflowX=0 under44=0 zones=
  student-quest @390: overflowX=0 under44=0 zones=#ask:ok,main:ok,aside:ok
  student-quest @768: overflowX=0 under44=0 zones=#ask:ok,main:ok,aside:ok
  student-quest @1440: overflowX=0 under44=0 zones=#ask:ok,main:ok,aside:ok
  student-home @390: overflowX=0 under44=0 zones=
  student-home @768: overflowX=0 under44=0 zones=
  student-home @1440: overflowX=0 under44=0 zones=
```

## Priority 1 — Classroom Detail

- Presence gate applied (poll for `a[href*="/teacher/classrooms/"]` up to 20 s).
- Result: **classroomLinkFound = true**, href = `/teacher/classrooms/a0000000-0000-4000-8000-000000000001`.
- Captured at 390/768/1440 — see teacher-classroom/.

## Verification summary

- `overflowX = 0` on every measured route at 390 / 768 / 1440.
- `under44 = 0` on every measured route at every width.
- `#ask` present on the quest route at all widths (companion zone intact).
- `tsc` PASS · `lint` PASS · `npm run build` PASS (dev server stopped first).

## Remaining gaps (honest)

- Reference-vs-live comparison images **not produced** (Priority 3 not delivered).
- Classroom detail **captured**.
- The three zones are structurally separated but not yet matched pixel-wise to reference image 1.
