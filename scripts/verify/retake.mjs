// One submission per student per activity (migration 068), on a fresh in-memory database
// (no real database, no AI call). Every call runs as a real signed-in user, like PostgREST does.
//
// The quest page hides the form after a submission and then shows the correct answers, so a
// second submission could only come from a direct RPC call with the key in hand. This checks
// that the database refuses it for a lesson challenge, a practice and a follow-up check, that
// nothing the first submission recorded changes (score, answers, XP, the mastery map), and that
// first submissions, other students and plan practice keep working.
//
// Run (the in-memory database needs these V8 flags on a busy machine):
//   node --liftoff --no-wasm-tier-up --no-wasm-dynamic-tiering --no-opt scripts/verify/retake.mjs
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { as, freshDb, REPO } from "./db.mjs";
import { P, seedDemo } from "./demo-seed.mjs";
import { seedAxisResult } from "./axis-result-fixture.mjs";

const results = [];
const check = (name, ok, detail = "") => { results.push([ok ? "PASS" : "FAIL", name]); console.log(ok ? "PASS" : "FAIL", name, detail ? `| ${String(detail).slice(0, 160)}` : ""); };

const db = await freshDb();
await seedDemo(db);
await seedAxisResult(db);
const q = (sql, v = []) => db.query(sql, v);
const seed = (n) => `d0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ab = (n) => `ab000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const CHALLENGE = seed(303), PRACTICE_CHECK = ab(3), FOLLOW_UP = ab(4);

const sys = async (sql, v = []) => {
  await q("select set_config('request.jwt.claim.role','service_role',false)");
  try { return (await q(sql, v)).rows; } finally { await q("select set_config('request.jwt.claim.role','',false)"); }
};
const keyOf = async (assessment) => Object.fromEntries((await sys(
  "select q.id, k.correct_index from public.questions q join public.answer_keys k on k.question_id=q.id where q.assessment_id=$1", [assessment]))
  .map((r) => [r.id, r.correct_index]));
const state = async (uid, assessment) => (await sys(`select
    (select count(*)::int from public.submissions where student_id=$1 and assessment_id=$2) submissions,
    (select string_agg(score||'/'||total, ',' order by attempt_no) from public.submissions where student_id=$1 and assessment_id=$2) scores,
    (select count(*)::int from public.student_answers a join public.submissions s on s.id=a.submission_id where s.student_id=$1 and s.assessment_id=$2) answers,
    (select xp from public.profiles where id=$1) xp,
    (select count(*)::int from public.xp_transactions where student_id=$1) xp_rows`, [uid, assessment]))[0];
const submit = (uid, assessment, answers) => as(db, uid, "select public.submit_challenge($1,$2::jsonb)", [assessment, JSON.stringify(answers)], { commit: true });

// 1. A lesson challenge: Yousef (s2) submitted 2 of 3 in the seed. A retake with the key is refused.
const s2 = P.s2[0];
const before = await state(s2, CHALLENGE);
check("seed: s2 has one submission on the challenge", before.submissions === 1, JSON.stringify(before));
const CLASS = "a0000000-0000-4000-8000-000000000001";
const mastery = () => as(db, P.teacher[0], "select objective_id, answers, correct, accuracy, status from public.classroom_mastery($1) where student_id=$2 order by objective_id", [CLASS, s2]);
const mapBefore = await mastery();
const key = await keyOf(CHALLENGE);
const retake = await submit(s2, CHALLENGE, key);
check("challenge: second submission refused", Boolean(retake.error), retake.error ?? "accepted");
check("challenge: refusal says already submitted (the app maps it to its own message)", /already submitted/i.test(retake.error ?? ""), retake.error);
const after = await state(s2, CHALLENGE);
check("challenge: submissions, score, answers and XP unchanged", JSON.stringify(after) === JSON.stringify(before), `${JSON.stringify(before)} -> ${JSON.stringify(after)}`);
const mapAfter = await mastery();
check("challenge: the teacher's mastery map for s2 is unchanged",
  !mapBefore.error && JSON.stringify(mapAfter.rows) === JSON.stringify(mapBefore.rows), mapBefore.error ?? mapAfter.error ?? "");

// 2. A first submission still works, and only once: Mariam (s1) has none on this challenge.
const s1 = P.s1[0];
const first = (await state(s1, CHALLENGE)).submissions;
if (first === 0) {
  const ok = await submit(s1, CHALLENGE, key);
  check("challenge: a first submission is accepted", !ok.error, ok.error ?? "");
  const again = await submit(s1, CHALLENGE, key);
  check("challenge: the same student's second try is refused", Boolean(again.error), again.error ?? "accepted");
  check("challenge: exactly one submission stored for s1", (await state(s1, CHALLENGE)).submissions === 1);
} else {
  check("fixture: s1 has no submission on the challenge", false, `found ${first}`);
}

// 3. Practice and follow-up checks of an Axis practice (s2 answered both in the fixture).
for (const [label, assessment] of [["practice", PRACTICE_CHECK], ["follow-up", FOLLOW_UP]]) {
  const b = await state(s2, assessment);
  const r = await submit(s2, assessment, await keyOf(assessment));
  check(`${label}: second submission refused`, Boolean(r.error) && /already submitted/i.test(r.error), r.error ?? "accepted");
  check(`${label}: nothing changed`, JSON.stringify(await state(s2, assessment)) === JSON.stringify(b));
}

// 4. The guard sits on the table: a direct insert of attempt 2 (any path, even service role) is refused.
let direct;
try { await sys("insert into public.submissions(student_id,assessment_id,attempt_no) values ($1,$2,2)", [s2, CHALLENGE]); direct = "accepted"; }
catch (e) { direct = e.message; }
check("table: a direct attempt-2 insert is refused", /already submitted/i.test(direct), direct);
const asStudent = await as(db, s2, "insert into public.submissions(student_id,assessment_id,attempt_no) values ($1,$2,2)", [s2, CHALLENGE]);
check("table: a student cannot insert a submission row directly", Boolean(asStudent.error), asStudent.error ?? "accepted");

// 5. Other students are not affected: a class member with no submission on a published challenge.
const free = (await sys(`select m.student_id, a.id assessment from public.classroom_memberships m
    join public.lesson_assignments la on la.classroom_id = m.classroom_id
    join public.assessments a on a.lesson_id = la.lesson_id and a.kind = 'challenge' and a.status = 'published'
   where m.classroom_id = $1 and m.student_id <> $2
     and not exists (select 1 from public.submissions s where s.student_id = m.student_id and s.assessment_id = a.id)
   order by m.student_id, a.id limit 1`, [CLASS, s1]))[0];
if (free) {
  const r = await submit(free.student_id, free.assessment, await keyOf(free.assessment));
  check("another student's first submission is accepted", !r.error, r.error ?? "");
} else {
  check("fixture: a class member with no submission", false, "none found");
}
// 6. Earlier retakes stay as they were (the migration does not touch existing rows), and plan
//    practice uses plan_attempts, which this guard does not cover.
const sql = readFileSync(join(REPO, "supabase", "migrations", "202611010068_one_submission_per_activity.sql"), "utf8");
check("migration: no update or delete of existing rows", !/\b(update|delete\s+from|truncate)\b/i.test(sql.replace(/--.*$/gm, "")));
const plans = readFileSync(join(REPO, "supabase", "migrations", "202611010063_plan_practice_and_checks.sql"), "utf8");
check("plan practice and checks do not write submissions", !/insert into public\.submissions/i.test(plans));
const trig = (await sys("select count(*)::int n from pg_trigger where tgname='one_submission_per_activity_trg' and tgrelid='public.submissions'::regclass"))[0].n;
check("trigger installed on public.submissions", trig === 1);
const exec = (await sys("select has_function_privilege('authenticated','public.one_submission_per_activity_guard()','execute') v"))[0].v;
check("guard function not callable by signed-in users", exec === false);

const failed = results.filter(([s]) => s === "FAIL").length;
console.log(`\n${results.length - failed} of ${results.length} passed`);
process.exit(failed ? 1 : 0);
