// "Approve before publish" for lesson challenges (migration 069), on a fresh in-memory database
// (no real database, no AI call). Every step runs as the signed-in teacher, like a direct
// PostgREST call, which is the path the server actions cannot guard.
//
// Run (the in-memory database needs these V8 flags on a busy machine):
//   node --liftoff --no-wasm-tier-up --no-wasm-dynamic-tiering --no-opt scripts/verify/challenge-approval.mjs
import { as, freshDb } from "./db.mjs";
import { P, seedDemo } from "./demo-seed.mjs";

const results = [];
const check = (name, ok, detail = "") => { results.push([ok ? "PASS" : "FAIL", name]); console.log(ok ? "PASS" : "FAIL", name, detail ? `| ${String(detail).slice(0, 160)}` : ""); };

const db = await freshDb();
await seedDemo(db);
const q = (sql, v = []) => db.query(sql, v);
const id = (n) => `c9000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const CLASS = "a0000000-0000-4000-8000-000000000001";
const TEACHER = P.teacher[0], STUDENT = P.s2[0];
const LESSON = id(1), LESSON2 = id(2), CHALLENGE = id(10), Q1 = id(20), Q2 = id(21);

const sys = async (sql, v = []) => {
  await q("select set_config('request.jwt.claim.role','service_role',false)");
  try { return (await q(sql, v)).rows; } finally { await q("select set_config('request.jwt.claim.role','',false)"); }
};
const teacher = (sql, v = []) => as(db, TEACHER, sql, v, { commit: true });
const row = async () => (await sys("select status, approved_at, published_at from public.assessments where id=$1", [CHALLENGE]))[0];
const studentSees = async () => (await as(db, STUDENT, "select count(*)::int n from public.questions where assessment_id=$1", [CHALLENGE])).rows?.[0]?.n ?? -1;

// Fixture: two lessons of the teacher, the first assigned to the demo class (service role).
await sys("insert into public.lessons(id,teacher_id,title,learning_objective,content) values ($1,$3,'Water cycle','Describe the water cycle.','Water evaporates, condenses and falls as rain.'), ($2,$3,'Rocks','Name rock types.','Igneous, sedimentary and metamorphic rocks.')", [LESSON, LESSON2, TEACHER]);
await sys("insert into public.lesson_assignments(lesson_id,classroom_id) values ($1,$2)", [LESSON, CLASS]);

// 1. A new challenge starts as a draft.
for (const status of ["published", "approved"]) {
  const r = await teacher("insert into public.assessments(id,lesson_id,teacher_id,title,kind,status) values ($1,$2,$3,'Water cycle challenge','challenge',$4)", [CHALLENGE, LESSON, TEACHER, status]);
  check(`insert: a new challenge cannot start as ${status}`, Boolean(r.error), r.error ?? "accepted");
}
const created = await teacher("insert into public.assessments(id,lesson_id,teacher_id,title,kind,status,approved_at,published_at) values ($1,$2,$3,'Water cycle challenge','challenge','draft',now(),now())", [CHALLENGE, LESSON, TEACHER]);
let r0 = await row();
check("insert: a draft is accepted, and caller-set approval/publication times are cleared", !created.error && r0.approved_at === null && r0.published_at === null, created.error ?? JSON.stringify(r0));

// 2. Draft -> published directly is refused; approval needs keyed questions.
let r = await teacher("update public.assessments set status='published' where id=$1", [CHALLENGE]);
check("draft -> published is refused", Boolean(r.error) && /approved/i.test(r.error), r.error ?? "accepted");
r = await teacher("update public.assessments set status='approved' where id=$1", [CHALLENGE]);
check("approve with no questions is refused", Boolean(r.error), r.error ?? "accepted");
await teacher("insert into public.questions(id,assessment_id,position,kind,prompt,options) values ($1,$2,0,'multiple_choice','What makes water evaporate?',array['Heat','Salt','Wind only'])", [Q1, CHALLENGE]);
r = await teacher("update public.assessments set status='approved' where id=$1", [CHALLENGE]);
check("approve with a question that has no answer key is refused", Boolean(r.error), r.error ?? "accepted");
await teacher("insert into public.answer_keys(question_id,correct_index,explanation) values ($1,0,'Heat from the sun.')", [Q1]);
r = await teacher("update public.assessments set status='approved', approved_at='2001-01-01' where id=$1", [CHALLENGE]);
r0 = await row();
check("approve with keyed questions is accepted", !r.error && r0.status === "approved", r.error ?? r0.status);
check("approved_at is set by the database, not by the caller", r0.approved_at && new Date(r0.approved_at).getFullYear() > 2001, String(r0.approved_at));
check("student does not see an approved, unpublished challenge", (await studentSees()) === 0);

// 3. Approved -> published works; the time comes from the database.
r = await teacher("update public.assessments set status='published', published_at='2001-01-01' where id=$1", [CHALLENGE]);
r0 = await row();
check("approved -> published is accepted", !r.error && r0.status === "published", r.error ?? r0.status);
check("published_at is set by the database", r0.published_at && new Date(r0.published_at).getFullYear() > 2001, String(r0.published_at));
check("student sees the published challenge", (await studentSees()) === 1);
const approvedAt = r0.approved_at;

// 4. Unpublish returns to approved and keeps the approval time.
r = await teacher("update public.assessments set status='approved' where id=$1", [CHALLENGE]);
r0 = await row();
check("unpublish: published -> approved keeps approved_at and clears published_at", !r.error && r0.status === "approved" && String(r0.approved_at) === String(approvedAt) && r0.published_at === null, r.error ?? JSON.stringify(r0));
await teacher("update public.assessments set status='published' where id=$1", [CHALLENGE]);

// 5. Changing content after approval sends the challenge back to draft (stale approval).
const back = async (label, sql, v) => {
  await teacher("update public.assessments set status='approved' where id=$1 and status='draft'", [CHALLENGE]);
  await teacher("update public.assessments set status='published' where id=$1 and status='approved'", [CHALLENGE]);
  const before = (await row()).status;
  const res = await teacher(sql, v);
  const after = await row();
  check(`${label}: a published challenge returns to draft`, before === "published" && !res.error && after.status === "draft" && after.approved_at === null && after.published_at === null, res.error ?? `${before} -> ${after.status}`);
};
await back("question prompt edited", "update public.questions set prompt='What makes sea water evaporate?' where id=$1", [Q1]);
check("student no longer sees the edited challenge", (await studentSees()) === 0);
await back("answer key edited", "update public.answer_keys set correct_index=0, explanation='The sun heats the water.' where question_id=$1", [Q1]);
await back("question added", "insert into public.questions(id,assessment_id,position,kind,prompt,options) values ($1,$2,1,'true_false','Clouds are made of water droplets.',array['True','False'])", [Q2, CHALLENGE]);
r = await teacher("update public.assessments set status='approved' where id=$1", [CHALLENGE]);
check("the added question has no key yet, so approval is refused again", Boolean(r.error), r.error ?? "accepted");
await teacher("insert into public.answer_keys(question_id,correct_index,explanation) values ($1,0,'Droplets form clouds.')", [Q2]);
await back("question removed", "delete from public.questions where id=$1", [Q2]);

// 6. Kind cannot change; a practice activity is not a way around the rule.
r = await teacher("update public.assessments set kind='practice' where id=$1", [CHALLENGE]);
check("kind cannot change", Boolean(r.error), r.error ?? "accepted");

// 7. The app's own order still works end to end (as generateChallenges, approve, publish do).
//    First-time creation is a plain insert: the one-challenge-per-lesson index is partial, so an
//    upsert on (lesson_id, kind) has no constraint to target (fixed in assessments-core.ts).
const C2 = id(11), Q3 = id(22);
r = await teacher("insert into public.assessments(id,lesson_id,teacher_id,title,kind,status,approved_at,published_at) values ($1,$2,$3,'Rocks challenge','challenge','draft',null,null)", [C2, LESSON2, TEACHER]);
const steps = [r];
steps.push(await teacher("insert into public.questions(id,assessment_id,position,kind,prompt,options) values ($1,$2,0,'multiple_choice','Which rock forms from lava?',array['Igneous','Sedimentary'])", [Q3, C2]));
steps.push(await teacher("insert into public.answer_keys(question_id,correct_index,explanation) values ($1,0,'Lava cools into igneous rock.')", [Q3]));
steps.push(await teacher("update public.assessments set status='approved', approved_at=now(), updated_at=now() where id=$1", [C2]));
steps.push(await teacher("update public.assessments set status='published', published_at=now(), updated_at=now() where id=$1", [C2]));
const final = (await sys("select status from public.assessments where id=$1", [C2]))[0]?.status;
check("app order: generate draft, add keyed questions, approve, publish", steps.every((s) => !s.error) && final === "published", steps.find((s) => s.error)?.error ?? final);

// 8. Deleting a lesson with a published challenge still cascades cleanly.
r = await sys("delete from public.lessons where id=$1 returning id", [LESSON2]).then(() => ({})).catch((e) => ({ error: e.message }));
check("lesson delete cascades through a published challenge", !r.error, r.error ?? "");
r = await teacher("delete from public.assessments where id=$1", [CHALLENGE]);
check("teacher can delete their challenge (questions and keys cascade)", !r.error, r.error ?? "");

// 9. Seeds and maintenance (no signed-in user) are not affected; practice keeps its own guard.
const seeded = (await sys("select count(*)::int n from public.assessments where kind='challenge' and status='published'"))[0].n;
check("seeded published challenges are untouched", seeded > 0, `${seeded}`);
const fns = (await sys("select count(*)::int n from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in ('challenge_status_guard','challenge_content_change_guard') and has_function_privilege('authenticated', p.oid, 'execute')"))[0].n;
check("guard functions are not callable by signed-in users", fns === 0, `${fns}`);

const failed = results.filter(([s]) => s === "FAIL").length;
console.log(`\n${results.length - failed} of ${results.length} passed`);
process.exit(failed ? 1 : 0);
