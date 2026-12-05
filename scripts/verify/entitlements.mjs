// Plan entitlements enforced by the database, per plan (Core / Growth / Scale / expired).
// Every scenario runs inside a transaction that is rolled back. Invented data only.
import { freshDb, as } from "./db.mjs";
import { seedDemo, P } from "./demo-seed.mjs";

const db = await freshDb();
await seedDemo(db);
const q = (sql, v = []) => db.query(sql, v);
const A = "d0000000-0000-4000-8000-000000000101";
const uid = (k, n) => `f${k}000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

// A pool of invented teacher and student accounts.
for (let i = 1; i <= 65; i++) {
  await q("insert into auth.users(id,email) values ($1,$2)", [uid(1, i), `t${i}@pool.test`]);
  await q("update public.profiles set role='teacher', onboarding_completed=true where id=$1", [uid(1, i)]);
}
for (let i = 1; i <= 35; i++) {
  await q("insert into auth.users(id,email) values ($1,$2)", [uid(2, i), `s${i}@pool.test`]);
  await q("update public.profiles set role='student', onboarding_completed=true where id=$1", [uid(2, i)]);
}

const results = [];
const check = (name, ok, detail = "") => results.push([ok ? "PASS" : "FAIL", name, String(detail)]);
async function scenario(fn) { await db.exec("begin"); try { return await fn(); } finally { await db.exec("rollback"); } }
async function savepoint(sql, params) {
  await db.exec("savepoint s");
  try { await q(sql, params); await db.exec("release savepoint s"); return null; }
  catch (e) { await db.exec("rollback to savepoint s"); return e.message; }
}
const setPlan = (plan, until = "now() + interval '30 days'") =>
  q(`update public.school_plans set plan=$2, billing_period='monthly', valid_until=${until} where school_id=$1`, [A, plan]);

async function fillUntil(kind, max) {
  // returns [how many more were accepted, the first refusal message]
  let added = 0, refusal = null;
  for (let i = 1; i <= max + 5 && !refusal; i++) {
    let err;
    if (kind === "teachers") {
      err = await savepoint("insert into public.school_memberships(school_id,user_id,school_role,created_by) values ($1,$2,'teacher',$3)", [A, uid(1, i), P.owner[0]]);
    } else if (kind === "classes") {
      err = await savepoint("insert into public.classrooms(teacher_id,name,grade_level,subject,curriculum,school_id) values ($1,$2,9,'Maths','National',$3)", [P.teacher[0], `Pool class ${i}`, A]);
    }
    if (err) refusal = err; else added++;
  }
  return [added, refusal];
}

const actAs = (user) => q("select set_config('request.jwt.claim.sub',$1,true), set_config('request.jwt.claims',$2,true)", [user, JSON.stringify({ sub: user, role: "authenticated" })]);
async function studentsInNewClass(max) {
  await actAs(P.teacher[0]);
  await q("select set_config('nabta.school_enrollment','allowed',true)");
  const cls = (await q("insert into public.classrooms(teacher_id,name,grade_level,subject,curriculum,school_id) values ($1,'Limit class',9,'Maths','National',$2) returning id", [P.teacher[0], A])).rows[0].id;
  let added = 0, refusal = null;
  for (let i = 1; i <= max + 3 && !refusal; i++) {
    await savepoint("insert into public.school_memberships(school_id,user_id,school_role,created_by) values ($1,$2,'student',$3) on conflict do nothing", [A, uid(2, i), P.owner[0]]);
    const err = await savepoint("insert into public.school_enrollments(school_id,classroom_id,student_id,created_by) values ($1,$2,$3,$4)", [A, cls, uid(2, i), P.owner[0]]);
    if (err) refusal = err; else added++;
  }
  return [added, refusal];
}

const counts = async () => ({
  teachers: Number((await q("select count(*) n from public.school_teacher_ids($1)", [A])).rows[0].n),
  classes: Number((await q("select count(*) n from public.classrooms where school_id=$1 and archived_at is null", [A])).rows[0].n),
});
const feature = async (f) => (await q("select public.school_has_feature($1,$2) ok", [A, f])).rows[0].ok;
// Runs one statement as an authenticated user inside the open scenario transaction,
// then rolls back to the savepoint (which also undoes the role and claims).
async function asIn(user, sql, params, { keep = false } = {}) {
  await db.exec("savepoint u");
  try {
    await q("select set_config('request.jwt.claim.sub',$1,true), set_config('request.jwt.claim.role','authenticated',true), set_config('request.jwt.claims',$2,true)", [user, JSON.stringify({ sub: user, role: "authenticated" })]);
    await db.exec("set local role authenticated");
    const r = await q(sql, params);
    if (keep) { await db.exec("reset role"); await db.exec("release savepoint u"); }
    return { rows: r.rows };
  } catch (e) {
    keep = false;
    return { error: e.message };
  } finally {
    if (!keep) { await db.exec("rollback to savepoint u"); await db.exec("release savepoint u"); }
  }
}
const rpcAs = async (user, sql) => { const r = await asIn(user, sql, [A]); return r.error ?? "ok"; };
const catalog = Object.fromEntries((await q("select * from public.school_plan_catalog")).rows.map((r) => [r.plan, r]));

const FEATURES = ["advanced_ai", "recommendations", "interventions", "cross_class_reports", "school_intelligence"];
const EXPECT = {
  core: [],
  growth: ["advanced_ai", "recommendations", "interventions", "cross_class_reports"],
  scale: FEATURES,
};

for (const plan of ["core", "growth", "scale"]) {
  const c = catalog[plan];
  await scenario(async () => {
    await setPlan(plan);
    for (const f of FEATURES) check(`${plan}: ${f} ${EXPECT[plan].includes(f) ? "on" : "off"}`, (await feature(f)) === EXPECT[plan].includes(f));
    const cross = await rpcAs(P.owner[0], "select * from public.school_class_analytics($1)");
    check(`${plan}: owner cross-class analytics ${EXPECT[plan].includes("cross_class_reports") ? "allowed" : "refused"}`, (cross === "ok") === EXPECT[plan].includes("cross_class_reports"), cross);
    const intel = await rpcAs(P.owner[0], "select * from public.school_intelligence($1, 8)");
    check(`${plan}: owner school intelligence ${plan === "scale" ? "allowed" : "refused"}`, (intel === "ok") === (plan === "scale"), intel);
    const own = await rpcAs(P.teacher[0], "select * from public.school_class_analytics($1)");
    check(`${plan}: teacher still sees own class analytics`, own === "ok", own);

    // Feature triggers on the tables (any write path): the trigger runs before NOT NULL checks,
    // so "plan does not include" means refused by plan; any other error means the plan let it through.
    const cls = (await q("select id from public.classrooms where school_id=$1 limit 1", [A])).rows[0].id;
    for (const [table, f] of [["interventions", "interventions"], ["learning_analyses", "advanced_ai"]]) {
      const err = await savepoint(`insert into public.${table}(classroom_id) values ($1)`, [cls]);
      const blocked = Boolean(err?.includes("plan does not include"));
      check(`${plan}: ${table} insert ${EXPECT[plan].includes(f) ? "passes plan check" : "blocked by plan"}`, blocked === !EXPECT[plan].includes(f), err?.slice(0, 70));
    }
  });

  await scenario(async () => {
    await setPlan(plan);
    const before = await counts();
    const [added, refusal] = await fillUntil("teachers", c.max_teachers);
    check(`${plan}: teachers capped at ${c.max_teachers}`, before.teachers + added === c.max_teachers && /limit: teachers/.test(refusal ?? ""), `${before.teachers}+${added}, ${refusal}`);
  });
  await scenario(async () => {
    await setPlan(plan);
    const before = await counts();
    await actAs(P.teacher[0]);
    const [added, refusal] = await fillUntil("classes", c.max_classes);
    check(`${plan}: classes capped at ${c.max_classes}`, before.classes + added === c.max_classes && /limit: classes/.test(refusal ?? ""), `${before.classes}+${added}, ${refusal}`);
  });
  await scenario(async () => {
    // Teachers in one class = the lead + co-teachers, added by the owner through add_class_teacher.
    await setPlan(plan);
    await actAs(P.teacher[0]);
    const cls = (await q("insert into public.classrooms(teacher_id,name,grade_level,subject,curriculum,school_id) values ($1,'Shared class',9,'Maths','National',$2) returning id", [P.teacher[0], A])).rows[0].id;
    for (let i = 1; i <= c.max_teachers_per_class + 2; i++)
      await savepoint("insert into public.school_memberships(school_id,user_id,school_role,created_by) values ($1,$2,'teacher',$3) on conflict do nothing", [A, uid(1, i), P.owner[0]]);
    let added = 0, refusal = null;
    for (let i = 1; i <= c.max_teachers_per_class + 2 && !refusal; i++) {
      const r = await asIn(P.owner[0], "select public.add_class_teacher($1,$2)", [cls, uid(1, i)], { keep: true });
      if (r.error) refusal = r.error; else added++;
    }
    check(`${plan}: teachers per class capped at ${c.max_teachers_per_class}`, 1 + added === c.max_teachers_per_class && /teachers in class/.test(refusal ?? ""), `lead+${added}, ${refusal}`);
  });
  await scenario(async () => {
    await setPlan(plan);
    const [added, refusal] = await studentsInNewClass(c.max_students_per_class);
    check(`${plan}: students per class capped at ${c.max_students_per_class}`, added === c.max_students_per_class && /students in class/.test(refusal ?? ""), `${added}, ${refusal}`);
  });
}

// Expired plan: nothing new can be added, features are off, existing data stays readable.
await scenario(async () => {
  await setPlan("scale", "now() - interval '1 day'");
  await actAs(P.teacher[0]);
  for (const f of FEATURES) check(`expired: ${f} off`, (await feature(f)) === false);
  const err = await savepoint("insert into public.classrooms(teacher_id,name,grade_level,subject,curriculum,school_id) values ($1,'After expiry',9,'Maths','National',$2)", [P.teacher[0], A]);
  check("expired: new class refused", /no active plan/.test(err ?? ""), err);
  const t = await savepoint("insert into public.school_memberships(school_id,user_id,school_role,created_by) values ($1,$2,'teacher',$3)", [A, uid(1, 1), P.owner[0]]);
  check("expired: new teacher refused", /no active plan/.test(t ?? ""), t);
  const read = await asIn(P.teacher[0], "select 1 from public.classrooms where school_id=$1", [A]);
  check("expired: teacher still reads existing classes", !read.error && read.rows.length > 0, read.error ?? read.rows.length);
});

for (const r of results) console.log(r.join("  "));
console.log(`${results.filter((r) => r[0] === "PASS").length}/${results.length} passed`);
