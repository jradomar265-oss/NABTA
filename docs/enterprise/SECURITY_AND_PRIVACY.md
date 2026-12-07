# Security and privacy overview for schools

**Written:** 2026-12-06, from the code on branch `ui/brainly-v2`. This describes controls that exist in the code.

It is not a statement of legal compliance with any law or standard. No qualified legal review has been done yet. No system is completely secure, and this document does not claim that NABTA is.

## Who sees what

| Person | Sees |
|---|---|
| Student | Their own work, plan and study-assistant questions. |
| Teacher | Students in their own classes: work, scores, plans and study-assistant questions. |
| School owner or admin | Every student and class in their school, including each student's lessons and challenge scores (`/school/students/[id]`). Not study-assistant questions. |
| Another school | Nothing. Tested with two schools and real signed-in users (`scripts/verify/isolation.mjs`). |
| NABTA operator | Can create a school. Cannot read its students through the app. |

## Controls in place

- **Row-level security** is on for all 78 tables in the `public` schema. No migration grants table access to anonymous users.
- **Roles cannot be self-assigned.** A new account is a student. The role column cannot be changed through the API.
- **Server-side checks.** Every page and server action checks the signed-in user and role before reading data. The service key is used only after an explicit permission check (school provisioning, teacher account creation, the signed Paddle webhook).
- **Database functions:**
  - Functions that bypass row security check the caller themselves and run with an empty search path.
  - Migration 065 (local, not yet in the cloud) makes every function added later non-executable by anonymous users by default.
- **Append-only records:**
  - School membership events, competition history and lesson-context history cannot be edited or deleted.
  - A student cannot edit or delete a study-assistant question once it is answered.
- **Files:** lesson materials sit in a private bucket. Only txt, pdf and docx up to 5 MB are accepted, and only the owning teacher can read them; school owners and admins can read them too. The size is checked again on the server.
- **Payments:** Paddle takes the payment. NABTA never sees card details. Paddle receives the owner's email and the school name, not student data. Live payments are refused by code until the owner enables them.
- **No third-party analytics** or tracking scripts.

## What reaches an AI provider (OpenAI or Google Gemini)

| Feature | Sent | Not sent |
|---|---|---|
| Study assistant | Lesson text, the student's question, the last 3 turns | Name, email |
| Class analysis | Class name, lesson titles, counts | Student names |
| Axis follow-up | Class totals and common mistakes; lesson text when it prepares questions | Student names or IDs |

**Known gap:** a student can type personal details into a question, and the question is sent as written. The page warns students not to do this, but there is no automatic filtering yet.

## Not in place yet

| Gap | Effect | Next step |
|---|---|---|
| No privacy policy, terms of use or data processing agreement | A school cannot sign a data agreement today | Draft them, then have a qualified lawyer review them |
| No self-service export or deletion | Requests go through the school and NABTA by hand | Build an owner-approved export and delete flow |
| No retention limits | Study-assistant questions and agent logs are kept until deleted | Decide retention periods with the lawyer |
| No written incident-response plan | No agreed steps or timing for telling schools about a breach | Write one |
| Backups depend on the Supabase plan | Daily backups need Supabase Pro | Subscribe before real school data |
| Two server logs print error details | Could include lesson text in hosting logs | Trim the logged fields |

## Changed on 2026-12-06 (local, tested)

These changes are in migration 065: 39 of 39 checks passed on an in-memory database. They are not yet applied to the cloud.

- Students can no longer read the global AI budget row. Teachers still can.
- New database functions are no longer executable by anonymous users by default.
- The student-data page and the Phase 11 report now state plainly that school owners and admins see each student's record.
