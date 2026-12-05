# NABTA Axis (Phase 10.5)

NABTA Axis is the school's follow-up centre. The learning follow-up agent is its engine.
The owner confirmed this definition on 2026-12-05.

| Level | Plan | What it does |
|---|---|---|
| Axis Core | Core | The agent reads a class's results and names the weakest point. |
| Axis Expanded | Growth | It also prepares practice for the teacher to approve, then compares before and after. |
| Axis Advanced | Scale | Owners and admins also see where every class needs help, in one view without student names. |

## Rules

- The database decides the level: `classroom_axis_level` for the teacher who leads the class, `school_axis` for owners and admins.
- A school without an active plan has no Axis. Lessons and classes still work.
- A class outside any school gets Axis Expanded.
- Practice prepared before a downgrade stays available for the teacher to approve or set aside.
- The agent cannot assign, grade or send anything. A teacher approves practice first.

## State

- Migration `202611010055_nabta_axis.sql`, with a rollback file. Applied to the real database on 2026-12-05 with migrations 044 to 058; `classroom_axis_level` and `school_axis` exist there.
- Tested locally: plan levels and limits (`scripts/verify/entitlements.mjs`, 50/50), agent guards (18/18), offline evaluation (21/22, N3 expected).
- Not verified yet: an Axis run on the real database (the last agent run there is from 2026-11-11, before Axis), and any run with a real AI model. The app on the real database still uses the mock model; a real model costs money and needs the owner's approval.