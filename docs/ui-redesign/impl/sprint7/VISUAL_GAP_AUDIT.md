# Sprint 7 — Visual Gap Audit

## Priority A — Teacher Studio: inconsistency RESOLVED

**Investigation result (live, presence-gated, 1440):**

| Check | Result |
|---|---|
| `#library` present | **true** |
| `#classes` present | **true** |
| Section headings in DOM order | `Lesson library`, `Classes`, `Create a class`, `Create a lesson` — reference order ✅ |
| Error state detected | false |
| Controls / sub-44 | 91 / **0** |
| Overflow | **0** |

**Conclusion:** the Sprint 6 `MISSING` markers were a **harness artefact** — the audit measured a partially streamed page because it did not gate on section presence. No product regression exists and **no product code was changed**.

## Gap assessment vs reference

### Teacher Studio (`/teacher`)
| # | Reference | Live | Severity | Files |
|---|---|---|---|---|
| T-1 | Dark forest sidebar with icon nav + lime active | **done** (sprint 3) | — | workspace-shell |
| T-2 | Wide lesson-library column + narrow classes rail | **done** (sprint 4/6) — 649 vs 447 px | — | teacher/page.tsx |
| T-3 | Top toolbar with search field and action cluster | **absent** — title block only | **High** | teacher/page.tsx |
| T-4 | KPI row as 4 equal cards with icon + delta | KPI strip is one card containing 4 cells | **Medium** | teacher/page.tsx |
| T-5 | Right rail contains a tall feature card (dark, image + CTA) | rail holds plain class cards | **Medium** | teacher/page.tsx |
| T-6 | Chart-style main surface | lesson list cards | Low (no equivalent data) | — |

### Student Quest (`/student/quest/[id]`)
| # | Reference | Live | Severity | Files |
|---|---|---|---|---|
| Q-1 | Three distinct zones | **structurally done** (sprint 6): lesson+assessment main, companion right rail | — | quest page |
| Q-2 | Companion as chat panel with orb + prompt chips + composer | companion card exists in rail but uses lesson-aware Q&A, no orb/chips | **High** | quest page |
| Q-3 | Assessment as its own surface with progress + primary action | plain cards, no progress indicator | **High** | quest page |
| Q-4 | Lime hero/lesson card with white inner panel | lesson text is plain prose | **Medium** | quest page |

### Classroom Detail (`/teacher/classrooms/[id]`)
| # | Reference | Live | Severity |
|---|---|---|---|
| C-1 | Captured at 390/768/1440 | **captured** (sprint 6) | — |
| C-2 | Compared to reference | **not compared** — no reference mapping exists for this route | — |
| C-3 | Teacher card language (surface + shadow + lime action) | partially applied | Medium |

### Landing / Login / Student home / Analytics
Theme-level alignment only. No layout work done. These pages were not re-audited this sprint.

## Audit conclusion

The gaps that remain are **real design work**, not theme work: teacher toolbar + KPI/rail composition (T-3..T-5) and quest zone interiors (Q-2..Q-4). None of it was implemented in this sprint.
