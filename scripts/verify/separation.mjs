// School manager accounts and teacher accounts are separate (migrations 059 and 060).
// Checks the database rules directly, on a fresh in-memory database with the demo data.
import { as, freshDb } from "./db.mjs";
import { P, seedDemo } from "./demo-seed.mjs";

const db = await freshDb();
await seedDemo(db);
const SCHOOL = "d0000000-0000-4000-8000-000000000101";
const CLASS = "a0000000-0000-4000-8000-000000000001";
let passed = 0, failed = 0;
const check = (name, ok, detail = "") => { ok ? passed++ : failed++; console.log(`${ok ? "PASS" : "FAIL"}  ${name}  ${ok ? "" : detail}`); };
const refused = (r, pattern) => Boolean(r.error) && (!pattern || pattern.test(String(r.error.message ?? r.error)));

// Two extra accounts made here: a new school manager and a new teacher, neither in the school yet.
const MANAGER = "d0000000-0000-4000-8000-000000000901", TEACHER = "d0000000-0000-4000-8000-000000000902";
await db.query("select set_config('request.jwt.claim.role','service_role',false)");
for (const [uid, email, role] of [[MANAGER, "manager@demo.test", "school"], [TEACHER, "teacher9@demo.test", "teacher"]]) {
  await db.query("insert into auth.users(id,email) values ($1,$2)", [uid, email]);
  await db.query("update public.profiles set role=$2::public.app_role, display_name=$3 where id=$1", [uid, role, email]);
}
await db.query("select set_config('request.jwt.claim.role','',false)");

const roleOf = async (uid) => (await db.query("select role::text as r from public.profiles where id=$1", [uid])).rows[0].r;
check("owner of the demo school is a school account", (await roleOf(P.owner[0])) === "school");

// Memberships must match the account type.
check("teacher account cannot become Admin",
  refused(await as(db, P.owner[0], "select public.create_school_membership($1,$2,'admin')", [SCHOOL, TEACHER]), /profile role/));
check("school account cannot become Teacher",
  refused(await as(db, P.owner[0], "select public.create_school_membership($1,$2,'teacher')", [SCHOOL, MANAGER]), /profile role/));
const asAdmin = await as(db, P.owner[0], "select public.create_school_membership($1,$2,'admin')", [SCHOOL, MANAGER], { commit: true });
check("school account can become Admin", !asAdmin.error, String(asAdmin.error?.message ?? ""));
const asTeacher = await as(db, P.owner[0], "select public.create_school_membership($1,$2,'teacher')", [SCHOOL, TEACHER], { commit: true });
check("teacher account can become Teacher", !asTeacher.error, String(asTeacher.error?.message ?? ""));

// Role changes cannot cross account types.
const membership = async (uid) => (await db.query("select id from public.school_memberships where school_id=$1 and user_id=$2", [SCHOOL, uid])).rows[0].id;
check("a Teacher cannot be changed to Admin",
  refused(await as(db, P.owner[0], "select public.change_school_membership($1,null,'admin')", [await membership(TEACHER)]), /profile role/));
check("an Admin cannot be changed to Teacher",
  refused(await as(db, P.owner[0], "select public.change_school_membership($1,null,'teacher')", [await membership(MANAGER)]), /profile role/));
const promote = await as(db, P.owner[0], "select public.change_school_membership($1,null,'owner')", [await membership(MANAGER)]);
check("an Admin can be made Owner", !promote.error, String(promote.error?.message ?? ""));

// A school account never leads or teaches a class.
check("school account cannot be added as a class teacher",
  refused(await as(db, P.owner[0], "select public.add_class_teacher($1,$2)", [CLASS, MANAGER]), /teacher/));
check("school account cannot create its own class",
  refused(await as(db, MANAGER, "insert into public.classrooms(teacher_id,name,grade_level,subject,curriculum) values ($1,'Mine',8,'Science','National')", [MANAGER])));
const direct = await as(db, null, "update public.classrooms set teacher_id=$2 where id=$1", [CLASS, MANAGER], { role: "service_role" });
check("even the service role cannot make a school account lead a class", refused(direct, /teacher account/), String(direct.error?.message ?? "no error"));
const coTeach = await as(db, P.owner[0], "select public.add_class_teacher($1,$2)", [CLASS, TEACHER]);
check("a teacher account can still be added as a class teacher", !coTeach.error, String(coTeach.error?.message ?? ""));

// New schools start with a school account as Owner.
await db.query("select set_config('request.jwt.claim.role','service_role',false)");
await db.query("insert into public.school_provisioning_operators(user_id,added_by) values ($1,$1) on conflict do nothing", [P.operator[0]]);
await db.query("select set_config('request.jwt.claim.role','',false)");
check("a new school cannot have a teacher account as Owner",
  refused(await as(db, P.operator[0], "select public.request_school_provisioning('Teacher-owned',$1)", [TEACHER]), /school account/));
const ok = await as(db, P.operator[0], "select public.request_school_provisioning('Manager-owned',$1)", [MANAGER]);
check("a new school can have a school account as Owner", !ok.error, String(ok.error?.message ?? ""));

console.log(`\n${passed}/${passed + failed} passed`);
process.exit(failed ? 1 : 0);
