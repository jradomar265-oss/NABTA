// Migration 065: adoption analytics (Growth and Scale), default privileges, AI budget read.
// In-memory database, invented data only. Run: node scripts/verify/adoption.mjs
import { freshDb, as, rollback } from "./db.mjs";
import { seedDemo, P } from "./demo-seed.mjs";

const db = await freshDb();
await seedDemo(db);
const q = (sql, v = []) => db.query(sql, v);
const SCHOOL = "d0000000-0000-4000-8000-000000000101";
const DEMO_CLASS = "a0000000-0000-4000-8000-000000000001";
const CLASS2 = "d0000000-0000-4000-8000-000000000201";

const results = [];
const check = (name, ok, detail = "") => results.push([ok ? "PASS" : "FAIL", name, String(detail)]);
const setPlan = (plan, until = "now() + interval '30 days'") =>
  q(`update public.school_plans set plan=$2, valid_until=${until} where school_id=$1`, [SCHOOL, plan]);
const adoption = (who, role) => as(db, who, "select * from public.school_adoption($1, 28)", [SCHOOL], role ? { role } : {});
const trend = (who) => as(db, who, "select * from public.school_class_trend($1, 8)", [SCHOOL]);

// ---------------------------------------------------------------- catalog
const features = Object.fromEntries((await q("select plan, features from public.school_plan_catalog")).rows.map((r) => [r.plan, r.features]));
check("core has no adoption_analytics", !features.core.includes("adoption_analytics"), features.core);
check("growth has adoption_analytics", features.growth.includes("adoption_analytics"), features.growth);
check("scale has adoption_analytics", features.scale.includes("adoption_analytics"), features.scale);
check("scale keeps its earlier features", ["advanced_ai", "recommendations", "interventions", "cross_class_reports", "school_intelligence"].every((f) => features.scale.includes(f)), features.scale);

// ---------------------------------------------------------------- who may call
const owner = await adoption(P.owner[0]);
check("scale: owner reads adoption", !owner.error, owner.error);
const row = owner.rows?.[0] ?? {};
check("teachers counted from the school (2)", Number(row.teachers) === 2, row.teachers);
check("active teachers: only the one who assigned lessons (1)", Number(row.active_teachers) === 1, row.active_teachers);
check("open classes (2)", Number(row.classes) === 2, row.classes);
check("classes with lessons (1)", Number(row.classes_with_lessons) === 1, row.classes_with_lessons);
check("lessons assigned in the period (3, one from seed_demo.sql)", Number(row.lessons_assigned) === 3, row.lessons_assigned);
check("no approved interventions is a real zero, not null", row.interventions_approved !== null && Number(row.interventions_approved) === 0, row.interventions_approved);
check("students waiting for a teacher (0)", Number(row.students_waiting) === 0, row.students_waiting);
check("no per-teacher column is returned", !Object.keys(row).some((k) => /name|teacher_id/.test(k)), Object.keys(row));

for (const [label, who] of [["teacher", P.teacher[0]], ["student", P.s1[0]]]) {
  const r = await adoption(who);
  check(`${label} cannot read school adoption`, Boolean(r.error), r.error ?? "allowed");
  const t = await trend(who);
  check(`${label} cannot read class trend`, Boolean(t.error), t.error ?? "allowed");
}
const anon = await adoption(null, "anon");
check("anon cannot execute school_adoption", /permission denied/.test(anon.error ?? ""), anon.error ?? "allowed");

// ---------------------------------------------------------------- plans
for (const [plan, allowed] of [["core", false], ["growth", true], ["scale", true]]) {
  await db.exec("begin");
  await setPlan(plan);
  await db.exec("commit");
  const r = await adoption(P.owner[0]);
  const t = await trend(P.owner[0]);
  check(`${plan}: adoption ${allowed ? "allowed" : "refused by plan"}`, allowed ? !r.error : /plan does not include/.test(r.error ?? ""), r.error ?? "ok");
  check(`${plan}: class trend ${allowed ? "allowed" : "refused by plan"}`, allowed ? !t.error : /plan does not include/.test(t.error ?? ""), t.error ?? "ok");
}
await setPlan("scale", "now() - interval '1 day'");
const expired = await adoption(P.owner[0]);
check("expired plan: adoption refused", /plan does not include/.test(expired.error ?? ""), expired.error ?? "ok");
await setPlan("scale", "now() + interval '300 days'");

// ---------------------------------------------------------------- trend
const tr = await trend(P.owner[0]);
const rows = tr.rows ?? [];
check("trend: 2 classes x 8 weeks", rows.length === 16, rows.length);
const thisWeek = (cls) => rows.filter((r) => r.classroom_id === cls).at(-1) ?? {};
const a = thisWeek(DEMO_CLASS), b = thisWeek(CLASS2);
check("trend: Grade 8 this week, 4 enrolled", Number(a.enrolled) === 4, a.enrolled);
check("trend: Grade 8 this week, 4 active (Mariam, Yousef, Salma, Adam)", Number(a.active) === 4, a.active);
check("trend: Grade 7 this week, 1 enrolled and 0 active", Number(b.enrolled) === 1 && Number(b.active) === 0, `${b.enrolled}/${b.active}`);
const first = rows.find((r) => r.classroom_id === DEMO_CLASS) ?? {};
check("trend: 7 weeks ago nobody was enrolled (no data, not 0%)", Number(first.enrolled) === 0, first.enrolled);

// ---------------------------------------------------------------- interventions count
await db.exec("begin");
const lesson = (await q("select id from public.lessons where teacher_id=$1 limit 1", [P.teacher[0]])).rows[0].id;
await q("insert into public.interventions(teacher_id,classroom_id,lesson_id,title,status,approved_at) values ($1,$2,$3,'Practice on gases','approved',now())", [P.teacher[0], DEMO_CLASS, lesson]);
await q("insert into public.interventions(teacher_id,classroom_id,lesson_id,title,status) values ($1,$2,$3,'Draft only','draft')", [P.teacher2[0], CLASS2, lesson]);
await db.exec("commit");
const after = (await adoption(P.owner[0])).rows?.[0] ?? {};
check("interventions created in the period (3, one draft from seed_demo.sql)", Number(after.interventions_created) === 3, after.interventions_created);
check("interventions approved in the period (1)", Number(after.interventions_approved) === 1, after.interventions_approved);
check("a teacher who only drafted counts as active (2)", Number(after.active_teachers) === 2, after.active_teachers);

// ---------------------------------------------------------------- default privileges
await q("create function public.zz_added_later() returns int language sql as 'select 1'");
const priv = (await q("select has_function_privilege('anon','public.zz_added_later()','execute') anon, has_function_privilege('authenticated','public.zz_added_later()','execute') auth")).rows[0];
check("a function added later: anon cannot execute", priv.anon === false, priv.anon);
check("a function added later: signed-in users still can", priv.auth === true, priv.auth);
await q("drop function public.zz_added_later()");

// ---------------------------------------------------------------- AI budget
const studentBudget = await as(db, P.s1[0], "select * from public.main_agent_budget");
const teacherBudget = await as(db, P.teacher[0], "select * from public.main_agent_budget");
check("student no longer reads the global AI budget", studentBudget.rows?.length === 0, studentBudget.error ?? studentBudget.rows?.length);
check("teacher still reads the global AI budget", teacherBudget.rows?.length === 1, teacherBudget.error ?? teacherBudget.rows?.length);

// ---------------------------------------------------------------- rollback script
await rollback(db, "202611010065_adoption_analytics_down.sql");
const gone = (await q("select to_regprocedure('public.school_adoption(uuid,integer)') a, to_regprocedure('public.school_class_trend(uuid,integer)') b")).rows[0];
const cat = (await q("select features from public.school_plan_catalog where plan='scale'")).rows[0].features;
check("rollback removes both functions", gone.a === null && gone.b === null, JSON.stringify(gone));
check("rollback removes the feature from the catalog", !cat.includes("adoption_analytics"), cat);

let failed = 0;
for (const [s, name, detail] of results) {
  if (s === "FAIL") failed++;
  console.log(`${s}  ${name}${s === "FAIL" ? `  (${detail})` : ""}`);
}
console.log(`\n${results.length - failed} of ${results.length} passed`);
process.exit(failed ? 1 : 0);
