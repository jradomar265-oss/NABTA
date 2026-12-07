// Runs the judge bundle (pitch/judge-link/1..5) on a fresh in-memory Postgres shaped like a new Supabase project.
// Checks that the files apply in order and that the demo data ends in the state the demo script expects.
// No real database is touched. Usage: node scripts/verify/judge-bundle.mjs
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "./vendor/pglite/package/dist/index.js";
import { pgcrypto } from "./vendor/pglite/package/dist/contrib/pgcrypto.js";
import { REPO } from "./db.mjs";

const BOOTSTRAP = `
create role anon nologin noinherit;
create role authenticated nologin noinherit;
create role service_role nologin noinherit bypassrls;
create role authenticator noinherit login;
grant anon, authenticated, service_role to authenticator;
create schema extensions; grant usage on schema extensions to public;
create extension pgcrypto with schema extensions;
create schema auth; grant usage on schema auth to public;
create table auth.users (instance_id uuid, id uuid primary key default gen_random_uuid(), aud text, role text, email text,
  encrypted_password text, email_confirmed_at timestamptz, confirmation_token text, recovery_token text,
  email_change_token_new text, email_change text, raw_app_meta_data jsonb default '{}'::jsonb,
  raw_user_meta_data jsonb default '{}'::jsonb, created_at timestamptz default now(), updated_at timestamptz default now());
create table auth.identities (id uuid primary key default gen_random_uuid(), provider_id text, user_id uuid references auth.users(id),
  identity_data jsonb, provider text, last_sign_in_at timestamptz, created_at timestamptz, updated_at timestamptz);
create function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create function auth.role() returns text language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.role', true), '') $$;
create function auth.jwt() returns jsonb language sql stable as
  $$ select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb) $$;
create schema storage; grant usage on schema storage to public;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid, metadata jsonb);
alter table storage.objects enable row level security;
grant all on storage.objects to authenticated, service_role;
create function storage.foldername(name text) returns text[] language sql immutable as
  $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name,'/'),1)-1] $$;
create schema vault;
create table vault.secrets (id uuid primary key default gen_random_uuid(), name text unique, secret text);
create view vault.decrypted_secrets as select id, name, secret as decrypted_secret from vault.secrets;
create function vault.create_secret(p_secret text, p_name text) returns uuid language sql as
  $$ insert into vault.secrets (name, secret) values (p_name, p_secret) returning id $$;
grant usage on schema public to anon, authenticated, service_role;
`;

const dir = join(REPO, "pitch", "judge-link");
const read = (f) => readFileSync(join(dir, f), "utf8").replace(/^﻿/, "");
let failed = 0;
const check = (name, ok, detail = "") => { console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` (${detail})` : ""}`); if (!ok) failed++; };

const db = new PGlite({ extensions: { pgcrypto } });
await db.exec(BOOTSTRAP);
for (const f of ["1-tables.sql", "2-tables.sql", "3-tables.sql", "4-tables.sql"]) {
  try { await db.exec(read(f)); check(f, true); } catch (e) { check(f, false, e.message); process.exit(1); }
}
// Placeholder password, only for this in-memory run.
const demo = read("5-demo-data.sql").replace("'CHOOSE-A-PASSWORD'", "'local-test-only-123'");
try { await db.exec(demo); check("5-demo-data.sql", true); } catch (e) { check("5-demo-data.sql", false, `${e.message}${e.where ? " | " + e.where.split("\n")[0] : ""}`); process.exit(1); }

const one = async (sql) => (await db.query(sql)).rows[0];
const r1 = await one(`select count(*)::int n from public.assessments where kind = 'challenge' and status = 'published'`);
check("first checks stay published (6 judges x 4 lessons)", r1.n === 24, `got ${r1.n}`);
const r2 = await one(`select count(*)::int n from public.interventions where status <> 'draft'`);
check("class 2 practice approved for every judge", r2.n === 6, `got ${r2.n}`);
const r3 = await one(`select count(*)::int n from public.submissions`);
check("answers recorded", r3.n > 0, `${r3.n} submissions`);
const r4 = await one(`select count(*)::int n from (select student_id, assessment_id from public.submissions group by 1, 2 having count(*) > 1) x`);
check("one submission per student and check", r4.n === 0, `${r4.n} duplicates`);
const r5 = await one(`select count(*)::int n from public.student_plans`);
check("individual plans built", r5.n > 0, `${r5.n} plans`);
const r6 = await one(`select count(*)::int n from auth.users where encrypted_password = extensions.crypt('local-test-only-123', encrypted_password)`);
check("12 sign-in accounts (6 teachers, 6 students)", r6.n === 12, `got ${r6.n}`);
const r7 = await one(`select count(*)::int n from vault.decrypted_secrets`);
check("two shared keys created", r7.n === 2, `got ${r7.n}`);
// Optional file 6 (live run). Before any approval it must stop and change nothing.
const file6 = read("6-live-run-answers.sql");
const before = (await one(`select count(*)::int n from public.submissions`)).n;
try { await db.exec(file6); check("file 6 stops before approval", false, "it ran"); }
catch (e) { await db.exec("rollback").catch(() => {}); check("file 6 stops before approval", /STOP: sign in as judge6/.test(e.message) && (await one(`select count(*)::int n from public.submissions`)).n === before, e.message.slice(0, 80)); }
// Stand-in for the live step: judge6 approves a practice for Grade 6 Maths (the same path as class 2 in file 5).
await db.exec(`do $$ declare t uuid; room uuid; l record; iv uuid; p uuid; f uuid; q integer; begin
  select id into t from auth.users where email = 'judge6@nabta.test';
  select id into room from public.classrooms where teacher_id = t and name = 'Grade 6 Maths';
  select a.lesson_id as lesson, o.id as objective into l from public.lesson_assignments a join public.lesson_objectives o on o.lesson_id = a.lesson_id
    join public.lessons x on x.id = a.lesson_id where a.classroom_id = room and x.title = 'Comparing fractions';
  perform set_config('request.jwt.claim.sub', t::text, true);
  insert into public.interventions (teacher_id, classroom_id, lesson_id, objective_id, title, rationale, status, scope, reviewed_revision, plan)
    values (t, room, l.lesson, l.objective, 'Practice: compare fractions', 'test', 'draft', 'class', 'v1:3:3', jsonb_build_object('version', 'v1', 'rationale', 'test',
      'target', jsonb_build_object('classroomId', room, 'lessonId', l.lesson, 'objectiveId', l.objective, 'objectiveStatement', 'Compare fractions with different denominators.', 'scope', 'class', 'studentId', null),
      'evidence', jsonb_build_object('analysisId', null, 'classStudentsWithAnswers', 5, 'objectiveAttempts', 15, 'objectiveStudentsAttempted', 5, 'insufficientEvidence', false, 'limitations', '[]'::jsonb),
      'practice', '{"questionCount":3,"difficultyMix":{"medium":3}}'::jsonb, 'followUp', '{"questionCount":3,"difficultyMix":{"medium":3}}'::jsonb)) returning id into iv;
  insert into public.assessments (lesson_id, teacher_id, intervention_id, title, kind, status) values (l.lesson, t, iv, 'p', 'practice', 'draft') returning id into p;
  insert into public.assessments (lesson_id, teacher_id, intervention_id, title, kind, status) values (l.lesson, t, iv, 'f', 'follow_up', 'draft') returning id into f;
  for q in 0..5 loop
    insert into public.questions (assessment_id, position, kind, prompt, options, objective_id, difficulty)
      values (case when q < 3 then p else f end, case when q < 3 then q else q - 3 end, 'multiple_choice', 'Practice question number ' || q, array['First option','Second option','Third option'], l.objective, 'medium');
    insert into public.answer_keys (question_id, correct_index, explanation) select id, 0, 'x' from public.questions where prompt = 'Practice question number ' || q and assessment_id in (p, f);
  end loop;
  update public.interventions set practice_assessment_id = p, follow_up_assessment_id = f where id = iv;
  update public.interventions set status = 'approved', approved_at = now(), reviewed_at = now(), reviewed_by = t, reviewed_revision = 'v1:3:3' where id = iv;
  perform public.assign_intervention(iv);
  perform set_config('request.jwt.claim.sub', '', true);
end $$;`);
try { await db.exec(file6); check("file 6 answers after approval", true); } catch (e) { check("file 6 answers after approval", false, e.message); }
const r8 = await one(`select count(*)::int n from public.submissions s join public.assessments a on a.id = s.assessment_id where a.kind in ('practice','follow_up') and a.title in ('p','f')`);
check("5 students x practice and follow-up", r8.n === 10, `got ${r8.n}`);
try { await db.exec(file6); check("file 6 refuses a second run", false, "it ran"); }
catch (e) { await db.exec("rollback").catch(() => {}); check("file 6 refuses a second run", /already has answers/.test(e.message), e.message.slice(0, 80)); }

const statuses = (await db.query(`select status, count(*)::int n from public.student_plan_steps group by 1 order by 1`)).rows;
console.log("plan step states:", statuses.map((s) => `${s.status}=${s.n}`).join(", "));
console.log(failed ? `${failed} FAILED` : "ALL PASS");
process.exit(failed ? 1 : 0);
