// Migration 066: a school above its plan after a downgrade made outside the app (Paddle or an operator).
// In-memory database, invented data only. Run: node scripts/verify/overage.mjs
import { freshDb, as, rollback } from "./db.mjs";
import { seedDemo, P } from "./demo-seed.mjs";

const db = await freshDb();
await seedDemo(db);
const q = (sql, v = []) => db.query(sql, v);
const SCHOOL = "d0000000-0000-4000-8000-000000000101";
const DEMO_CLASS = "a0000000-0000-4000-8000-000000000001";
// Direct writes below act as the demo teacher, as the app would.
await q("select set_config('request.jwt.claim.sub',$1,false), set_config('request.jwt.claims',$2,false)", [P.teacher[0], JSON.stringify({ sub: P.teacher[0], role: "authenticated" })]);

const results = [];
const check = (name, ok, detail = "") => results.push([ok ? "PASS" : "FAIL", name, String(detail)]);
/** Runs one statement and undoes it. Returns the error message, or null if it worked. */
const attempt = async (sql, v = []) => {
  await db.exec("begin");
  try { await q(sql, v); await db.exec("rollback"); return null; } catch (e) { await db.exec("rollback"); return e.message; }
};
const since = async () => (await q("select over_limit_since from public.school_plans where school_id=$1", [SCHOOL])).rows[0].over_limit_since;
const status = (who, plan = null) => as(db, who, "select * from public.school_plan_status($1, $2)", [SCHOOL, plan]);
let evt = 0;
const paddle = (plan, minutes) => as(db, null,
  "select public.billing_apply_subscription($1,'subscription.updated',now() + make_interval(mins => $2),$3,'sub_demo','ctm_demo','active',$4,'annual','pri_demo',now()+interval '300 days',null,null) r",
  [`evt_overage${++evt}`, minutes, SCHOOL, plan], { role: "service_role", commit: true });
const lesson = (await q("select id from public.lessons where teacher_id=$1 limit 1", [P.teacher[0]])).rows[0].id;
const newClass = (name) => q("insert into public.classrooms(teacher_id,name,grade_level,subject,curriculum,school_id) values ($1,$2,9,'Maths','National',$3) returning id", [P.teacher[0], name, SCHOOL]).then((r) => r.rows[0].id);

// ---------------------------------------------------------------- the starting point fits
check("scale school with 2 classes is within its plan", (await since()) === null, await since());
const extra = [];
for (let i = 1; i <= 4; i++) extra.push(await newClass(`Extra class ${i}`));
check("6 classes on Scale: still within the plan", (await since()) === null, await since());

// ---------------------------------------------------------------- Paddle-side downgrade to Core (5 classes)
const down = await paddle("core", 1);
check("webhook applies the downgrade (Paddle has already charged it)", down.rows?.[0]?.r === "applied", down.error ?? down.rows?.[0]?.r);
const marked = await since();
check("the school is marked over its plan", marked !== null, marked);
const st = (await status(P.owner[0])).rows?.[0] ?? {};
check("owner sees plan, classes 6 of 5, over", st.plan === "core" && st.classes === 6 && st.max_classes === 5 && st.over === true, JSON.stringify(st));
const days = (Date.parse(st.restricted_from) - Date.parse(st.over_limit_since)) / 86_400_000;
check("restriction starts 14 days after the downgrade", Math.round(days) === 14, days);
check("nothing was archived or removed", (await q("select count(*)::int n from public.classrooms where school_id=$1 and archived_at is null", [SCHOOL])).rows[0].n === 6);

// ---------------------------------------------------------------- during the grace period
check("grace: status says not restricted yet", st.restricted === false, st.restricted);
check("grace: teachers are not told yet", ((await as(db, P.teacher[0], "select * from public.my_school_restrictions()")).rows ?? [1]).length === 0);
check("grace: a lesson can still be assigned", (await attempt("insert into public.lesson_assignments(lesson_id,classroom_id) values ($1,$2)", [lesson, extra[0]])) === null);
const opening = await attempt("insert into public.classrooms(teacher_id,name,grade_level,subject,curriculum,school_id) values ($1,'Seventh',9,'Maths','National',$2)", [P.teacher[0], SCHOOL]);
check("grace: a new class is refused by the existing limit", /school plan limit: classes/.test(opening ?? ""), opening);

// ---------------------------------------------------------------- after the grace period
await q("update public.school_plans set over_limit_since = now() - interval '15 days' where school_id=$1", [SCHOOL]);
// Core has no analysis or intervention feature, which refuses them for another reason.
// Lend it Growth's features in this test only, so the new rule is what refuses them.
const coreFeatures = (await q("select features from public.school_plan_catalog where plan='core'")).rows[0].features;
await q("update public.school_plan_catalog set features = (select features from public.school_plan_catalog where plan='growth') where plan='core'");
for (const [label, sql, v] of [
  ["run a class analysis", "insert into public.learning_analyses(teacher_id,classroom_id,provider,evidence_snapshot,observations) values ($1,$2,'test','{}','[]')", [P.teacher[0], DEMO_CLASS]],
  ["prepare an intervention", "insert into public.interventions(teacher_id,classroom_id,lesson_id,title) values ($1,$2,$3,'Practice')", [P.teacher[0], DEMO_CLASS, lesson]],
]) {
  await q("update public.school_plans set over_limit_since = null where school_id=$1", [SCHOOL]);
  const before = await attempt(sql, v);
  await q("update public.school_plans set over_limit_since = now() - interval '15 days' where school_id=$1", [SCHOOL]);
  check(`control: ${label} works when within the plan`, before === null, before);
}
const blocked = [
  ["assign a lesson", "insert into public.lesson_assignments(lesson_id,classroom_id) values ($1,$2)", [lesson, extra[0]]],
  ["run a class analysis", "insert into public.learning_analyses(teacher_id,classroom_id,provider,evidence_snapshot,observations) values ($1,$2,'test','{}','[]')", [P.teacher[0], DEMO_CLASS]],
  ["prepare an intervention", "insert into public.interventions(teacher_id,classroom_id,lesson_id,title) values ($1,$2,$3,'Practice')", [P.teacher[0], DEMO_CLASS, lesson]],
  ["start an agent run on a school class", "insert into public.main_agent_runs(teacher_id,goal,classroom_id,provider,model) values ($1,'Plan a lesson',$2,'test','test')", [P.teacher[0], DEMO_CLASS]],
];
for (const [label, sql, v] of blocked) {
  const err = await attempt(sql, v);
  check(`after grace: cannot ${label}`, /over its plan limits/.test(err ?? ""), err ?? "allowed");
}
await q("update public.school_plan_catalog set features = $1 where plan='core'", [coreFeatures]);
const own = await attempt("insert into public.main_agent_runs(teacher_id,goal,provider,model) values ($1,'Plan a lesson','test','test')", [P.teacher[0]]);
check("after grace: an agent run with no class still works", own === null, own);
const solo = (await q("insert into public.classrooms(teacher_id,name,grade_level,subject,curriculum) values ($1,'My own class',8,'Science','National') returning id", [P.teacher[0]])).rows[0].id;
const soloErr = await attempt("insert into public.lesson_assignments(lesson_id,classroom_id) values ($1,$2)", [lesson, solo]);
check("after grace: a teacher's own class outside the school is unaffected", soloErr === null, soloErr);
const seen = await as(db, P.s1[0], "select count(*)::int n from public.lesson_assignments where classroom_id=$1", [DEMO_CLASS]);
check("after grace: students still see the lessons they had", (seen.rows?.[0]?.n ?? 0) > 0, seen.error ?? seen.rows?.[0]?.n);
check("after grace: status says restricted", (await status(P.owner[0])).rows?.[0]?.restricted === true);
const mine = await as(db, P.teacher[0], "select * from public.my_school_restrictions()");
check("after grace: the teacher is told which school and since when", mine.rows?.length === 1 && mine.rows[0].school_id === SCHOOL && mine.rows[0].restricted_from !== null, mine.error ?? JSON.stringify(mine.rows));
const pupil = await as(db, P.s1[0], "select * from public.my_school_restrictions()");
check("after grace: students are not told about the school's billing", pupil.rows?.length === 0, pupil.error ?? pupil.rows?.length);
const anErr = await attempt("update public.classrooms set name = name where id=$1", [DEMO_CLASS]);
check("after grace: existing classes can still be edited", anErr === null, anErr);

// ---------------------------------------------------------------- the school fixes it itself
await q("update public.classrooms set archived_at = now() where id=$1", [extra[3]]);
check("archiving one class brings it within Core: mark cleared", (await since()) === null, await since());
check("teacher notice disappears with it", ((await as(db, P.teacher[0], "select * from public.my_school_restrictions()")).rows ?? [1]).length === 0);
check("restriction lifts at once",(await attempt("insert into public.lesson_assignments(lesson_id,classroom_id) values ($1,$2)", [lesson, extra[0]])) === null);

// ---------------------------------------------------------------- an upgrade also clears it
await q("update public.school_plans set plan='scale' where school_id=$1", [SCHOOL]);
await q("update public.classrooms set archived_at = null where id=$1", [extra[3]]);
await paddle("core", 2);
check("second Paddle downgrade marks it again", (await since()) !== null);
const renew = await since();
await paddle("core", 3);
check("a later event on the same plan keeps the original date", String(await since()) === String(renew), `${renew} / ${await since()}`);
await paddle("growth", 4);
check("Paddle upgrade to Growth clears it", (await since()) === null, await since());

// ---------------------------------------------------------------- operator path, and students per class
await q("update public.school_plans set plan='core' where school_id=$1", [SCHOOL]);
check("operator lowering the plan directly is caught too", (await since()) !== null);
await q("update public.school_plans set plan='growth' where school_id=$1", [SCHOOL]);
await q("insert into public.school_plan_catalog values ('zz_tiny', 60, 30, 1, 10, '{}')");
const tiny = (await status(P.owner[0], "zz_tiny")).rows?.[0] ?? {};
check("students per class are measured too", tiny.classes_over_students >= 1 && tiny.over === true, JSON.stringify(tiny));
check("measuring another plan does not report the school's own dates", tiny.over_limit_since === null && tiny.restricted_from === null, JSON.stringify(tiny));
await q("delete from public.school_plan_catalog where plan='zz_tiny'");
const fits = (await status(P.owner[0], "growth")).rows?.[0] ?? {};
check("growth: fits, nothing over", fits.over === false, JSON.stringify(fits));

// ---------------------------------------------------------------- who may read it
for (const [label, who] of [["teacher", P.teacher[0]], ["student", P.s1[0]]]) {
  const r = await status(who);
  check(`${label} cannot read the plan status`, Boolean(r.error), r.error ?? "allowed");
}
const anon = await as(db, null, "select * from public.school_plan_status($1)", [SCHOOL], { role: "anon" });
check("anon cannot execute school_plan_status", /permission denied/.test(anon.error ?? ""), anon.error ?? "allowed");
const internal = await as(db, P.owner[0], "select public.school_refresh_overage($1)", [SCHOOL]);
check("owner cannot call the internal refresh", /permission denied/.test(internal.error ?? ""), internal.error ?? "allowed");
const bad = await status(P.owner[0], "platinum");
check("an unknown plan is refused", /unknown plan/.test(bad.error ?? ""), bad.error ?? "allowed");

// ---------------------------------------------------------------- rollback script
await rollback(db, "202611010066_plan_overage_down.sql");
const col = (await q("select count(*)::int n from information_schema.columns where table_name='school_plans' and column_name='over_limit_since'")).rows[0].n;
check("rollback removes the column and functions", col === 0 && (await q("select to_regprocedure('public.school_plan_status(uuid,text)') f")).rows[0].f === null);
check("after rollback, assignments work as before", (await attempt("insert into public.lesson_assignments(lesson_id,classroom_id) values ($1,$2)", [lesson, extra[1]])) === null);

let failed = 0;
for (const [s, name, detail] of results) {
  if (s === "FAIL") failed++;
  console.log(`${s}  ${name}${s === "FAIL" ? `  (${detail})` : ""}`);
}
console.log(`\n${results.length - failed} of ${results.length} passed`);
process.exit(failed ? 1 : 0);
