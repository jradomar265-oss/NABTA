// Cross-school isolation at the database level (RLS + security-definer functions).
// Two invented schools; every check runs as a real authenticated user, like PostgREST.
import { freshDb, as } from "./db.mjs";
import { seedDemo, P } from "./demo-seed.mjs";
import { CLASS as A_CLASS, approvedBank, buildPlans, flagStep, stepFor } from "./plan-fixture.mjs";

const db = await freshDb();
await seedDemo(db);
// School A's individual plans: approved banks, built plans, and one step flagged for the teacher.
await approvedBank(db, "How plants make food");
await approvedBank(db, "Food chains and energy transfer", []);
await buildPlans(db);
const aStep = await stepFor(db, "s4", "How plants make food");
await flagStep(db, "s4", aStep);
const q = (sql, v = []) => db.query(sql, v);
const id = (n) => `e0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const A = "d0000000-0000-4000-8000-000000000101";
const B = { school: id(1), owner: id(2), teacher: id(3), student: id(4), cls: id(5), lesson: id(6), assess: id(7), question: id(8), assignment: id(9), invite: id(10) };

// --- School B, built as the service role
await q("select set_config('request.jwt.claim.role','service_role',false)");
for (const [uid, email, role] of [[B.owner, "ownerb@demo.test", "teacher"], [B.teacher, "teacherb@demo.test", "teacher"], [B.student, "studentb@demo.test", "student"]]) {
  await q("insert into auth.users(id,email) values ($1,$2)", [uid, email]);
  await q("update public.profiles set role=$2::public.app_role, onboarding_completed=true where id=$1", [uid, role]);
}
await q("insert into public.schools(id,name,status,provisioned_by) values ($1,'Other School','active',$2)", [B.school, B.owner]);
await q("insert into public.school_plans(school_id,plan,billing_period,valid_until,updated_by) values ($1,'growth','monthly',now()+interval '30 days',$2)", [B.school, B.owner]);
for (const [u, r] of [[B.owner, "owner"], [B.teacher, "teacher"], [B.student, "student"]])
  await q("insert into public.school_memberships(school_id,user_id,school_role,created_by) values ($1,$2,$3,$4)", [B.school, u, r, B.owner]);
await q("insert into public.classrooms(id,teacher_id,name,grade_level,subject,curriculum,school_id) values ($1,$2,'B Grade 9 Maths',9,'Maths','National',$3)", [B.cls, B.teacher, B.school]);
await q("select set_config('nabta.school_enrollment','allowed',false)");
await q("insert into public.school_enrollments(school_id,classroom_id,student_id,created_by) values ($1,$2,$3,$4)", [B.school, B.cls, B.student, B.owner]);
await q("insert into public.classroom_memberships(classroom_id,student_id) values ($1,$2) on conflict do nothing", [B.cls, B.student]);
await q("insert into public.lessons(id,teacher_id,title,learning_objective,content) values ($1,$2,'B secret lesson','B objective','B content')", [B.lesson, B.teacher]);
await q("insert into public.lesson_assignments(id,lesson_id,classroom_id,due_at) values ($1,$2,$3,now()+interval '7 days')", [B.assignment, B.lesson, B.cls]);
await q("insert into public.assessments(id,lesson_id,teacher_id,title,kind,status,approved_at,published_at) values ($1,$2,$3,'B quiz','challenge','published',now(),now())", [B.assess, B.lesson, B.teacher]);
await q("insert into public.questions(id,assessment_id,position,kind,prompt,options) values ($1,$2,0,'true_false','B question',$3)", [B.question, B.assess, ["True", "False"]]);
await q("insert into public.answer_keys(question_id,correct_index,explanation) values ($1,0,'x')", [B.question]);
await q("insert into public.school_invitations(id,school_id,email,school_role,invited_by) values ($1,$2,'newb@demo.test','teacher',$3)", [B.invite, B.school, B.owner]);
await q("insert into public.billing_customers(school_id,paddle_customer_id) values ($1,'ctm_b')", [B.school]);
await q("insert into public.billing_subscriptions(school_id,paddle_subscription_id,paddle_customer_id,status,plan,billing_period,price_id,last_event_at) values ($1,'sub_b','ctm_b','active','growth','monthly','pri_x',now())", [B.school]);

const results = [];
let check = (name, ok, detail = "") => results.push([ok ? "PASS" : "FAIL", name, detail]);
const rows = async (uid, sql, params = []) => {
  const r = await as(db, uid, sql, params);
  return r.error ? `error: ${r.error.slice(0, 70)}` : r.rows.length;
};
const refusedWhy = {};
const refused = async (uid, sql, params = []) => {
  const r = await as(db, uid, sql, params);
  refusedWhy.last = r.error ?? JSON.stringify(r.rows).slice(0, 120);
  return Boolean(r.error);
};

const visible = [
  ["schools", "select 1 from public.schools where id=$1", [B.school]],
  ["school memberships", "select 1 from public.school_memberships where school_id=$1", [B.school]],
  ["school plans", "select 1 from public.school_plans where school_id=$1", [B.school]],
  ["school enrollments", "select 1 from public.school_enrollments where school_id=$1", [B.school]],
  ["school invitations", "select 1 from public.school_invitations where school_id=$1", [B.school]],
  ["classrooms", "select 1 from public.classrooms where id=$1", [B.cls]],
  ["classroom memberships (students)", "select 1 from public.classroom_memberships where classroom_id=$1", [B.cls]],
  ["teacher/student profiles", "select 1 from public.profiles where id = any($1)", [[B.teacher, B.student, B.owner]]],
  ["lessons", "select 1 from public.lessons where id=$1", [B.lesson]],
  ["lesson assignments", "select 1 from public.lesson_assignments where id=$1", [B.assignment]],
  ["assessments", "select 1 from public.assessments where id=$1", [B.assess]],
  ["questions", "select 1 from public.questions where id=$1", [B.question]],
  ["billing subscriptions", "select 1 from public.billing_subscriptions where school_id=$1", [B.school]],
];
const viewers = [["owner of school A", P.owner[0]], ["teacher of school A", P.teacher[0]], ["student of school A", P.s1[0]]];
for (const [who, uid] of viewers) {
  for (const [what, sql, params] of visible) {
    const n = await rows(uid, sql, params);
    check(`${who} cannot read school B ${what}`, n === 0 || String(n).startsWith("error"), String(n));
  }
}

// Sanity: school B's own owner does see its data (so the zeros above are real isolation).
check("control: owner B sees own school", (await rows(B.owner, "select 1 from public.schools where id=$1", [B.school])) === 1);
check("control: owner B sees own subscription", (await rows(B.owner, "select 1 from public.billing_subscriptions where school_id=$1", [B.school])) === 1);
check("control: student B still sees own assigned challenge", (await rows(B.student, "select 1 from public.assessments where id=$1", [B.assess])) === 1);
check("control: student B still sees its questions", (await rows(B.student, "select 1 from public.questions where id=$1", [B.question])) === 1);
check("control: student B cannot read answer keys", (await rows(B.student, "select 1 from public.answer_keys where question_id=$1", [B.question])) !== 1);
check("control: owner A sees own school", (await rows(P.owner[0], "select 1 from public.schools where id=$1", [A])) === 1);

// Reports and analytics RPCs for another school.
for (const [fn, args] of [
  ["school_overview", "$1"], ["list_school_students", "$1"], ["list_school_teachers", "$1"], ["school_class_analytics", "$1"], ["school_audit_log", "$1"],
]) {
  const n = await rows(P.owner[0], `select * from public.${fn}(${args})`, [B.school]);
  check(`owner A gets nothing from ${fn}(school B)`, n === 0 || String(n).startsWith("error"), String(n));
}

// Writes into another school.
const origCheck = check;
const checkW = (name, ok) => origCheck(name, ok, (refusedWhy.last ?? "").slice(0, 90));
check = checkW;
check("owner A cannot add a member to school B", await refused(P.owner[0], "select public.create_school_membership($1,$2,'teacher')", [B.school, P.teacher2[0]]));
check("owner A cannot invite into school B", await refused(P.owner[0], "select public.create_school_invitations($1,array['x@demo.test'],'teacher',null)", [B.school]));
check("owner A cannot put a teacher on B's class", await refused(P.owner[0], "select public.add_class_teacher($1,$2)", [B.cls, P.teacher[0]]));
check("owner A cannot cancel B's invitation", await refused(P.owner[0], "select public.cancel_school_invitation($1)", [B.invite]));
check("owner A cannot rename school B", await refused(P.owner[0], "select public.rename_school($1,'Hacked')", [B.school]));
// Migration 070: invitation audit rows, only by a manager of the same school, about a member of it.
const auditSql = "select public.log_teacher_invitation_event($1,$2,$3)";
check("owner A cannot log an invitation event in school B", await refused(P.owner[0], auditSql, [B.school, B.teacher, "invitation_resent"]));
check("owner A cannot log an event about a non-member", await refused(P.owner[0], auditSql, [A, B.teacher, "invitation_resent"]));
check("a teacher cannot log invitation events", await refused(P.teacher[0], auditSql, [A, P.teacher2[0], "invitation_resent"]));
check("a student cannot log invitation events", await refused(P.s1[0], auditSql, [A, P.teacher[0], "invitation_resent"]));
check("free-text event names are refused", await refused(P.owner[0], auditSql, [A, P.teacher[0], "anything I like"]));
check("anon cannot call the invitation audit", Boolean((await as(db, null, auditSql, [A, P.teacher[0], "invitation_resent"], { role: "anon" })).error));
check("control: owner A logs an event about own teacher", !(await refused(P.owner[0], auditSql, [A, P.teacher[0], "invitation_resent"])), refusedWhy.last);
const upd = await as(db, P.owner[0], "update public.classrooms set name='Hacked' where id=$1 returning 1", [B.cls]).then((r) => r.rows.length).catch(() => 0);
check("owner A cannot edit B's classroom directly", upd === 0, String(upd));
check("owner A cannot change B's plan", await refused(P.owner[0], "select public.set_school_plan($1,'scale','annual',null)", [B.school]));
check("owner A cannot write billing for B", await refused(P.owner[0], "select public.billing_apply_subscription('evt_x','subscription.updated',now(),$1,'sub_b','ctm_b','active','scale','annual','pri_x',null,null,null)", [B.school]));

// Individual plans of school A, seen from school B (migrations 062-064).
check = origCheck;
const planTables = [
  ["practice banks", "select 1 from public.objective_banks"],
  ["bank questions (with answers)", "select 1 from public.bank_questions"],
  ["student plans", "select 1 from public.student_plans"],
  ["plan steps and flags", "select 1 from public.student_plan_steps"],
  ["practice and check answers", "select 1 from public.plan_attempts"],
];
const bViewers = [["owner of school B", B.owner], ["teacher of school B", B.teacher], ["student of school B", B.student]];
for (const [who, uid] of bViewers) {
  for (const [what, sql] of planTables) {
    const n = await rows(uid, sql);
    check(`${who} cannot read school A ${what}`, n === 0 || String(n).startsWith("error"), String(n));
  }
}
const bPlan = await as(db, B.student, "select public.my_plan() v");
check("student B's own plan is empty, with nothing from school A", !bPlan.error && (bPlan.rows[0].v ?? []).length === 0, JSON.stringify(bPlan.rows?.[0]).slice(0, 100));
check("control: teacher A reads its own plans and the flag",
  (await rows(P.teacher[0], "select 1 from public.student_plan_steps where id=$1 and status='needs_teacher'", [aStep])) === 1);

check = checkW;
check("teacher B cannot resolve school A's flag", await refused(B.teacher, "select public.resolve_plan_step($1)", [aStep]));
check("owner B cannot resolve school A's flag", await refused(B.owner, "select public.resolve_plan_step($1)", [aStep]));
check("teacher B cannot build school A's plans", await refused(B.teacher, "select * from public.build_class_plans($1)", [A_CLASS]));
check("student B cannot practise on school A's step", await refused(B.student, "select public.next_practice_question($1)", [aStep]));
check("student B cannot open school A's mastery check", await refused(B.student, "select public.mastery_check_questions($1)", [aStep]));
check("student B cannot send a check for school A's step", await refused(B.student, "select public.submit_mastery_check($1,'{}'::jsonb)", [aStep]));
const bankRow = (await q("select id from public.objective_banks limit 1")).rows[0].id;
const edit = await as(db, B.teacher, "update public.objective_banks set explanation='Hacked' where id=$1 returning 1", [bankRow]);
check("teacher B cannot edit school A's bank", Boolean(edit.error) || edit.rows.length === 0);
check = origCheck;
check("school A's flag is untouched", (await q("select status from public.student_plan_steps where id=$1", [aStep])).rows[0].status === "needs_teacher");

// Signed-out visitors may not call any security-definer function (migration 058).
const anonFns = (await q("select p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.prosecdef and has_function_privilege('anon', p.oid, 'execute')")).rows.map((r) => r.proname);
check("anon can execute no security-definer function", anonFns.length === 0, anonFns.join(","));
const authFns = (await q("select count(*)::int n from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in ('submit_challenge','join_classroom_by_code','mark_lesson_studied','is_classroom_member') and has_function_privilege('authenticated', p.oid, 'execute')")).rows[0].n;
check("signed-in users keep the student functions", authFns === 4, String(authFns));
// The student flow through a function that lost its PUBLIC grant still works.
const studied = await as(db, B.student, "select public.mark_lesson_studied($1)", [B.assignment]);
check("student B can still mark an assigned lesson studied", !studied.error, studied.error ?? "");

for (const r of results) console.log(r.join("  "));
console.log(`${results.filter((r) => r[0] === "PASS").length}/${results.length} passed`);
