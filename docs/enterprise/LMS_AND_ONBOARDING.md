# LMS compatibility and onboarding

**Written:** 2026-12-06.

## LMS: what exists

| Direction | How | Limits |
|---|---|---|
| Into NABTA | Invitations page: paste addresses, or import a CSV file | Email addresses only: names and grades are ignored. Up to 500 addresses and 200 KB at a time. Since 2026-12-06 the file is checked on screen before anything is sent. |
| Out of NABTA | Reports page: classes, students and summary as CSV | UTF-8 with a byte-order mark so Arabic opens in Excel. Cells that would run as formulas are neutralised. |

## LMS: what does not exist

None of the following is implemented or tested:

- LTI;
- OneRoster;
- Google Classroom;
- Microsoft Teams or School Data Sync;
- Moodle;
- Canvas;
- a public API.

Sales material must not say NABTA integrates with any of them. The help page says so as well.

**Recommended next step:** a OneRoster CSV import for classes and enrollments. It reuses the existing class and enrollment functions and needs no new external service. It is not started.

## Onboarding: what exists

| For | What | Where |
|---|---|---|
| School leaders | Setup checklist: 6 steps on every plan. Scale adds 4 steps, one for each Scale feature, ticked from what teachers actually did. | `/school` overview |
| Teachers | Getting-started checklist: 6 steps, from first class to first student. | `/teacher` |
| Everyone | Help center: guides for school leaders, teachers, students and NABTA Axis, plus a list of what NABTA does not do yet. | `/help`, linked from the site footer and both checklists |
| Students | First-run flow and empty states that point to the class code | `/student` |

Every tick in both checklists comes from data that already exists. Nothing new is stored, and a checklist disappears when every step is done.

## Onboarding: what does not exist

- Video tutorials.
- A searchable help center.
- Live chat.
- A support inbox inside the app.
- Training sessions. NABTA does not offer them as a service, and no plan promises them.
