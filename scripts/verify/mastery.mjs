// Individual plans, phase A: the per-student mastery map and who may read it (migration 061).
// Fresh in-memory database with the invented demo data.
import { as, freshDb } from "./db.mjs";
import { P, seedDemo } from "./demo-seed.mjs";

const db = await freshDb();
await db.query("select set_config('request.jwt.claim.role','service_role',false)");
// Each wrong option of lesson 1 reveals the same misunderstanding, so a student who
// picks wrong twice has a named, repeated mistake. Set before the seed's answers.
await seedDemo(db);
const CLASS = "a0000000-0000-4000-8000-000000000001";
await db.query("select set_config('request.jwt.claim.role','service_role',false)");
await db.query(`update public.answer_keys k
  set option_misconceptions = (select array_agg(case when i - 1 = k.correct_index then '' else 'Mixes up what a plant takes in and what it gives out.' end order by i)
                                 from generate_subscripts(q.options, 1) i)
  from public.questions q join public.lessons l on l.id = (select lesson_id from public.assessments a where a.id = q.assessment_id)
  where q.id = k.question_id and l.title = 'How plants make food'`);
await db.query("select set_config('request.jwt.claim.role','',false)");

let passed = 0, failed = 0;
const check = (name, ok, detail = "") => { ok ? passed++ : failed++; console.log(`${ok ? "PASS" : "FAIL"}  ${name}  ${ok ? "" : detail}`); };
const refused = (r) => Boolean(r.error);

const map = await as(db, P.teacher[0], "select * from public.classroom_mastery($1)", [CLASS]);
check("the class teacher reads the map", !map.error, String(map.error?.message ?? ""));
const rows = map.rows ?? [];
const cell = (who, lesson) => rows.find((r) => r.student_id === P[who][0] && r.lesson_title === lesson);
const food = "How plants make food", soil = "Life in the soil";

// The seed: s3 3/3 and s4 1/3 and s2 2/3 on lesson 1; s3 2/2 on lesson 2.
check("3 of 3 -> mastered (100%)", cell("s3", food)?.status === "mastered" && cell("s3", food)?.accuracy === 100, JSON.stringify(cell("s3", food)));
check("2 of 3 -> developing (67%)", cell("s2", food)?.status === "developing" && cell("s2", food)?.accuracy === 67, JSON.stringify(cell("s2", food)));
check("1 of 3 -> gap (33%)", cell("s4", food)?.status === "gap", JSON.stringify(cell("s4", food)));
check("2 answers -> not enough evidence", cell("s3", soil)?.status === "insufficient" && cell("s3", soil)?.answers === 2, JSON.stringify(cell("s3", soil)));
check("a mistake made twice is named", cell("s4", food)?.top_misconception === "Mixes up what a plant takes in and what it gives out." && cell("s4", food)?.misconception_count === 2, JSON.stringify(cell("s4", food)));
check("a single slip is not named", !cell("s2", food)?.top_misconception, JSON.stringify(cell("s2", food)));
check("a student with no answers has no row", !rows.some((r) => r.student_id === P.s6[0]));
check("a student of another class is not in the map", !rows.some((r) => r.student_id === P.s5[0]));
check("students carry their display names", cell("s4", food)?.student_name === "Adam");

// Who may read it.
check("a student cannot read the class map", refused(await as(db, P.s3[0], "select * from public.classroom_mastery($1)", [CLASS])));
check("another class's teacher cannot read it", refused(await as(db, P.teacher2[0], "select * from public.classroom_mastery($1)", [CLASS])));
check("the school manager cannot read it (not a teacher of the class)", refused(await as(db, P.owner[0], "select * from public.classroom_mastery($1)", [CLASS])));
check("anonymous cannot call it", refused(await as(db, null, "select * from public.classroom_mastery($1)", [CLASS], { role: "anon" })));

// Misconception notes reveal wrong options, so students never read them.
const keys = await as(db, P.s4[0], "select option_misconceptions from public.answer_keys");
check("a student reads no answer keys or notes", !keys.error ? (keys.rows ?? []).length === 0 : true, JSON.stringify(keys.rows?.slice(0, 1)));
const teacherKeys = await as(db, P.teacher[0], "select count(*)::int as n from public.answer_keys where option_misconceptions is not null");
const allNoted = (await db.query("select count(*)::int as n from public.answer_keys where option_misconceptions is not null")).rows[0].n;
check("the teacher reads every note on their own questions", allNoted > 0 && teacherKeys.rows?.[0]?.n === allNoted, `${JSON.stringify(teacherKeys.rows)} of ${allNoted}`);

// The notes must line up with the options.
const bad = await as(db, P.teacher[0], "update public.answer_keys set option_misconceptions = array['only one'] where question_id = (select question_id from public.answer_keys limit 1)");
check("a single-entry note list is refused", refused(bad));

console.log(`\n${passed}/${passed + failed} passed`);
process.exit(failed ? 1 : 0);
