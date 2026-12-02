# Deployment guide — NABTA MVP

**Status:** the MVP has never been deployed. This document is the procedure, written
so that the first deployment is boring.

---

## 1. Prerequisites

| Requirement | Notes |
|---|---|
| Node.js | The project was built with Node 24. `node -v` before installing. |
| Supabase project | Free tier is sufficient for the MVP. |
| Host | Vercel is the intended target (Next.js native). |
| AI provider | **Optional.** Without one, NABTA runs in clearly-labelled mock mode. |

## 2. Environment variables

Create `.env.local` locally, and the same keys in the host's dashboard for production.

| Variable | Required | Example | Notes |
|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | yes | `https://xxxx.supabase.co` | Project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | yes | `sb_publishable_...` | Safe to expose; RLS does the work |
| `SUPABASE_SERVICE_ROLE_KEY` | **no** | — | Do **not** set this unless a server task needs it. It bypasses RLS. |
| `AI_PROVIDER` | no | `mock` \| `openai` \| `gemini` | Explicit provider. Unset means mock. A requested live provider with missing settings fails closed; it never silently falls back to mock. |
| `AI_API_KEY` | for live | `sk-...` | Server-side key. Canonical setting; never use `NEXT_PUBLIC_`. |
| `AI_MODEL` | for live | model ID verified in official docs | Required exact model ID; no default model is assumed. |
| `AI_BASE_URL` | no | `https://api.openai.com/v1` | OpenAI-compatible endpoint; lesson-context validates the official host. |
| `OPENAI_API_KEY` / `OPENAI_MODEL` / `OPENAI_BASE_URL` | legacy aliases | — | Accepted only when the canonical variable is absent. Conflicting canonical/legacy values fail closed. |
| `OPENAI_MAX_OUTPUT_TOKENS` | no | `2500` | Bounded 256–16 000. |
| `OPENAI_MAX_RESPONSE_BYTES` | no | `524288` (512 KiB) | Bounded 16 KiB–4 MiB; hard response-body cap. |
| `OPENAI_TIMEOUT_MS` | no | `45000` | Bounded 1 000–120 000. |
| `OPENAI_MAX_ATTEMPTS` | no | `2` | Bounded 1–5; retries only 429/5xx/network/timeout. |
| `OPENAI_PRICE_INPUT_PER_M` / `OPENAI_PRICE_OUTPUT_PER_M` | no | — | Operator-supplied pricing; set both or neither. |

Canonical provider behavior is documented in
[AI Provider Configuration](./AI_PROVIDER_CONFIGURATION.md).
| `LESSON_CONTEXT_PROVENANCE_SECRET` | with B1 applied | — | **Server-only, mandatory for lesson-context generation after migration 020.** Minimum 32 bytes; must exactly match the Supabase Vault secret `lesson_context_provenance_hmac_v1`. Used for HMAC-SHA256 provenance signing. Never `NEXT_PUBLIC_`, never in source/migrations/reports; generation fails closed when absent. |

Rules:

- Nothing secret may be prefixed `NEXT_PUBLIC_`.
- `.env.local` is git-ignored. Confirm with `git check-ignore -v .env.local`.
- After changing any env value, **restart the dev server**. Next.js does not hot-reload
  server environment variables.

### B1 provenance secret (Vault + server env)

Migration 020 (B1) signs lesson-context writes with HMAC-SHA256. The signing key lives in **both** places and must match exactly:

1. Supabase Vault secret named `lesson_context_provenance_hmac_v1` (read only by the SECURITY DEFINER RPC; authenticated/anon have no Vault access).
2. Server-only environment variable `LESSON_CONTEXT_PROVENANCE_SECRET` (min 32 bytes) used by the server action to sign.

Provisioning is an **ops step performed only after migration 020 is approved and applied**; it must never be committed or embedded in a migration. Example (run in the Supabase SQL editor as an admin/owner, with a generated high-entropy value kept in the deployment secret manager):

```sql
-- OPS STEP ONLY — do not commit the secret value.
select vault.create_secret('<generated-secret>', 'lesson_context_provenance_hmac_v1', 'B1 lesson-context provenance HMAC key');
```

- **Rotation:** update the Vault secret (new value) and `LESSON_CONTEXT_PROVENANCE_SECRET` together, then restart the server. A mismatch fails closed: new signed writes are rejected until both match; existing approved contexts are unaffected.
- **Emergency revocation:** update the Vault secret to a new random value without updating the server (or remove it). All signed lesson-context writes fail closed immediately; reads/approval of existing contexts continue. Rotate the server env value to restore.
- No `SUPABASE_SERVICE_ROLE_KEY` is used by B1.

## 3. Database

### Fresh project

Run **`supabase/ALL_MIGRATIONS.sql`** once, in the SQL editor. It contains all
migrations verbatim in filename order.

It is deliberately **not idempotent** — a fresh install should fail loudly rather
than half-apply. If it fails part-way, the project is in a partial state: read the
error, fix the cause, and re-run from the failed section, not from the top.

### Existing project

Run **`supabase/PENDING_MIGRATIONS.sql`**. It contains only the migrations still
outstanding, chosen by inspecting the actual schema rather than by filename, and every
statement in it is safe to re-run.

### Migration order (for manual application)

| # | File | Adds |
|---|---|---|
| 1 | `202611010001_profiles.sql` | `app_role` enum, `profiles`, signup trigger |
| 2 | `..._0002_stage3_learning_core.sql` | classrooms, memberships, lessons, assignments, xp/level columns, RLS |
| 3 | `..._0003_lesson_study_progress.sql` | study progress |
| 4 | `..._0004_stage4_ai_lesson_understanding.sql` | `agent_runs`, `lesson_objectives` |
| 5 | `..._0005_stage5_challenges.sql` | assessments, questions, answer_keys |
| 6 | `..._0006_stage6_study_quests.sql` | submissions, answers, XP ledger, achievements, `submit_challenge` |
| 7 | `..._0007_stage7_learning_analysis.sql` | `learning_analyses` |
| 8 | `..._0008_stage8_companion.sql` | `companion_messages` |
| 9 | `..._0009_stage8_interventions.sql` | `assessments.kind`, `interventions` |
| 10 | `..._0010_stage9_comparability.sql` | `questions.difficulty`, `interventions.scope` |
| 11 | `..._0011_fix_student_lessons_policy.sql` | fixes the lessons RLS policy |
| 12 | `..._0012_education_context.sql` | grade, subject, curriculum on classrooms |
| 13 | `..._0013_fix_correlated_policies.sql` | fixes three correlated policies |

Regenerate the two bundled files after adding a migration:

```
node scripts/db/build-migration-files.mjs
```

## 4. Supabase settings to check

| Setting | Value | Why |
|---|---|---|
| Auth → Providers → Email | enabled | Only sign-in method used |
| Auth → Confirm email | your choice | Off is easier for a demo; on is correct for production |
| Auth → Site URL | your deployed URL | Otherwise confirmation links point at localhost |
| Auth → Redirect URLs | `http://localhost:3001/**` and the deployed URL | Called back after sign-in |
| Database → Extensions | `pgcrypto` available | Used by `gen_random_uuid()` |

Creating a teacher: sign up normally, then promote in the SQL editor.

```sql
update public.profiles set role = 'teacher'
where id = (select id from auth.users where email = 'teacher@test.com');
```

## 5. Local run

```
npm install
npm run dev -- -p 3001
```

The dev server runs on **3001**, not 3000.

```
npm run typecheck     # tsc --noEmit
npm run lint          # eslint
npm run build         # next build
npm run check:ai      # 6 offline AI suites, no network
npm run check:world   # world/camera/path/medallion checks
npm run check:live    # opt-in: makes one real provider call
```

**Windows note:** this project builds with `next build --webpack` because the native
SWC binary fails on this machine. Do not "simplify" the scripts back to plain
`next build` without testing on the target OS.

**Stop the dev server before `npm run build`.** They share `.next` and will corrupt
each other.

## 6. Deploy

1. Push the repository to GitHub (nothing is pushed yet).
2. Import it into the host.
3. Set every environment variable from §2 in the host dashboard.
4. Build command `npm run build`, output as the host detects for Next.js.
5. Deploy, then open the deployed URL and complete §7.

## 7. Pre-flight checklist

Run before declaring a deployment good.

**Database**
- [ ] `ALL_MIGRATIONS.sql` or `PENDING_MIGRATIONS.sql` applied without error
- [ ] `select count(*) from public.profiles` returns rows (signup trigger works)
- [ ] `answer_keys` returns **0 rows** to an authenticated student

**Auth and roles**
- [ ] Teacher can sign in and reach `/teacher`
- [ ] Student can sign in and reach `/student`
- [ ] A student hitting `/teacher` is refused, and a teacher hitting `/student` is refused
- [ ] Sign-out works and the session does not persist

**Product**
- [ ] Teacher creates a class with grade and subject
- [ ] Teacher creates a lesson and the analysis produces objectives
- [ ] Objectives can be approved; challenges can be generated, approved and published
- [ ] Student joins with the code and sees the quest
- [ ] Lesson text is visible to the student (this was broken before `0011`)
- [ ] Submitting grades correctly and awards XP exactly once
- [ ] Analytics runs; with one student it reports insufficient evidence
- [ ] An intervention cannot be assigned before it is approved

**World**
- [ ] Terrain renders, no missing images in the console
- [ ] Character walks the path; camera pans; pinch-zoom works on a touch device
- [ ] Locked/available/completed medallions match real progress
- [ ] With reduced motion enabled, no animation runs and nothing breaks

**Hygiene**
- [ ] No secrets in the repository (`git log -p | grep -i "api_key"`)
- [ ] `.env.local` is git-ignored
- [ ] Console has no errors on first load of `/`, `/teacher`, `/student`

## 8. Rollback

Migrations here have no down-migrations. To undo:

- **Restore from a Supabase backup** (Database → Backups) — the only complete undo.
- Or reverse a specific change by hand: policies and functions can be dropped and
  recreated from the numbered migration that introduced them. Tables cannot be
  un-dropped.

Take a manual backup before applying anything to a database holding data anyone cares
about.
