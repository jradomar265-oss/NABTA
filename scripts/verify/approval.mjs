// Three guarantees the demo relies on, checked on a fresh in-memory database (no real database,
// no AI call). Every check runs as a real signed-in user, like PostgREST does.
//
//  1. The teacher's approval of Axis practice (decideOnPractice in src/app/actions/follow-up-agent.ts):
//     the question fingerprint changes when a question or an answer changes, the approval is
//     taken once, only by the teacher who owns the run and only before it expires, and the
//     database refuses to publish practice nobody reviewed.
//  2. A student never reads a classmate's submissions or answers.
//  3. A student never sees a challenge, or its questions, before it is published.
//
// The server action itself needs a Next request, so it is not called here: its database steps
// are run as the teacher in the same order, and its order of checks is read from the source.
//
// Run (TypeScript imports, and the in-memory database needs these V8 flags on a busy machine):
//   node --liftoff --no-wasm-tier-up --import tsx scripts/verify/approval.mjs
import { readFileSync } from "node:fs";

import { as, freshDb, REPO } from "./db.mjs";
import { P, seedDemo } from "./demo-seed.mjs";
// The app's own function. tsx loads the project's .ts as CommonJS, so its exports sit on `default`.
const server = await import("../../src/lib/agent/follow-up/server.ts");
const practiceHash = server.practiceHash ?? server.default.practiceHash;

const results = [];
const check = (name, ok, detail = "") => { results.push([ok ? "PASS" : "FAIL", name]); console.log(ok ? "PASS" : "FAIL", name, detail ? `| ${String(detail).slice(0, 160)}` : ""); };

const db = await freshDb();
await seedDemo(db);
const q = (sql, v = []) => db.query(sql, v);
const id = (n) => `f0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const seed = (n) => `d0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const CLASS = "a0000000-0000-4000-8000-000000000001";
const LESSON = seed(300), CHALLENGE = seed(303);
const TEACHER = P.teacher[0], OTHER_TEACHER = P.teacher2[0];
const PRACTICE = id(1), PRACTICE_CHECK = id(2), FOLLOW_UP = id(3), Q1 = id(4), Q2 = id(5);

// --- Fixture: a class practice as Axis saves it (draft), built as the service role ---------------
await q("select set_config('request.jwt.claim.role','service_role',false)");
await q("insert into public.interventions(id,teacher_id,classroom_id,lesson_id,title,rationale,status,scope,plan) values ($1,$2,$3,$4,'Practice on gases','fixture','draft','class','{}')", [PRACTICE, TEACHER, CLASS, LESSON]);
await q("insert into public.assessments(id,lesson_id,teacher_id,intervention_id,title,kind,status) values ($1,$3,$4,$5,'Practice','practice','draft'), ($2,$3,$4,$5,'Follow-up check','follow_up','draft')", [PRACTICE_CHECK, FOLLOW_UP, LESSON, TEACHER, PRACTICE]);
await q("update public.interventions set practice_assessment_id=$2, follow_up_assessment_id=$3 where id=$1", [PRACTICE, PRACTICE_CHECK, FOLLOW_UP]);
await q(`insert into public.questions(id,assessment_id,position,kind,prompt,options,objective_id,difficulty) values
  ($1,$3,0,'multiple_choice','Which gas does a leaf take in?',array['Carbon dioxide','Oxygen','Nitrogen'],$5,'easy'),
  ($2,$4,0,'multiple_choice','Which gas does a plant give out in light?',array['Oxygen','Carbon dioxide','Helium'],$5,'easy')`, [Q1, Q2, PRACTICE_CHECK, FOLLOW_UP, seed(302)]);
await q("insert into public.answer_keys(question_id,correct_index,explanation) values ($1,0,'Leaves take in carbon dioxide.'), ($2,0,'Plants give out oxygen.')", [Q1, Q2]);
await q("select set_config('request.jwt.claim.role','',false)");

/** The query practiceHash sends through supabase-js, answered by the in-memory database as `uid`. */
function supabaseAs(uid) {
  const sql = `select q.id, q.position, q.kind, q.prompt, q.options,
                      jsonb_build_object('kind', a.kind, 'intervention_id', a.intervention_id) as assessments,
                      (select jsonb_build_object('correct_index', k.correct_index, 'explanation', k.explanation)
                         from public.answer_keys k where k.question_id = q.id) as answer_keys
                 from public.questions q join public.assessments a on a.id = q.assessment_id
                where a.intervention_id = $1 order by q.id`;
  return {
    from(table) {
      if (table !== "questions") throw new Error(`unexpected table ${table}`);
      let intervention;
      const builder = {
        select: () => builder,
        eq: (column, value) => { if (column === "assessments.intervention_id") intervention = value; return builder; },
        order: async () => { const r = await as(db, uid, sql, [intervention]); return { data: r.rows ?? null, error: r.error ? { message: r.error } : null }; },
      };
      return builder;
    },
  };
}
const hashAs = (uid) => practiceHash(supabaseAs(uid), PRACTICE);

// --- 1. The teacher's approval ---------------------------------------------------------------
const shown = await hashAs(TEACHER);
check("the fingerprint covers the practice's questions", typeof shown === "string" && shown.length > 20, shown);
check("the fingerprint is stable when nothing changed", (await hashAs(TEACHER)) === shown);
check("another teacher gets no fingerprint (cannot read the questions)", (await hashAs(OTHER_TEACHER)) === null);

const run = await as(db, TEACHER, "insert into public.main_agent_runs(teacher_id,goal,classroom_id,provider,model,status) values ($1,'Find where this class needs help.',$2,'rules','fixed-rules','awaiting_approval') returning id", [TEACHER, CLASS], { commit: true });
const RUN = run.rows?.[0]?.id;
const approval = (expires) => as(db, TEACHER,
  "insert into public.main_agent_approvals(run_id,plan_revision,step_id,tool_id,plan_hash,input_hash,expires_at) values ($1,1,$2,'assign_intervention','plan',$3,$4) returning id",
  [RUN, PRACTICE, shown, expires], { commit: true });
check("the run and its pending approval are saved by the teacher", Boolean(RUN) && !(await approval(new Date(Date.now() + 14 * 86_400_000).toISOString())).error);

// What decideOnPractice does with the approval: take it only while pending and not expired.
const take = (uid, seen) => as(db, uid,
  "update public.main_agent_approvals set status='approved', approved_by=$3, input_hash=$2 where step_id=$1 and status='pending' and expires_at > now() returning id, run_id",
  [PRACTICE, seen, uid], { commit: true });

// The questions change after the page was shown: the fingerprint no longer matches.
await as(db, TEACHER, "update public.questions set prompt='Which gas does a leaf take in from the air?' where id=$1", [Q1], { commit: true });
const afterPrompt = await hashAs(TEACHER);
check("editing a question changes the fingerprint", afterPrompt !== shown);
await as(db, TEACHER, "update public.questions set prompt='Which gas does a leaf take in?' where id=$1", [Q1], { commit: true });
check("restoring the question restores the fingerprint", (await hashAs(TEACHER)) === shown);
await as(db, TEACHER, "update public.answer_keys set correct_index=1 where question_id=$1", [Q2], { commit: true });
const afterKey = await hashAs(TEACHER);
check("changing only a marked answer changes the fingerprint", afterKey !== shown);
check("so the page's fingerprint is refused and the practice stays a draft",
  afterKey !== shown && (await q("select status from public.interventions where id=$1", [PRACTICE])).rows[0].status === "draft");
await as(db, TEACHER, "update public.answer_keys set correct_index=0 where question_id=$1", [Q2], { commit: true });

check("another teacher cannot take this teacher's approval", ((await take(OTHER_TEACHER, shown)).rows ?? []).length === 0);
const first = await take(TEACHER, shown);
check("the teacher takes the approval once", (first.rows ?? []).length === 1, first.error);
check("a second click or a second tab takes nothing", ((await take(TEACHER, shown)).rows ?? []).length === 0);

const expiredPractice = id(9);
await q("select set_config('request.jwt.claim.role','service_role',false)");
await q("insert into public.main_agent_approvals(run_id,plan_revision,step_id,tool_id,plan_hash,input_hash,expires_at) values ($1,1,$2,'assign_intervention','plan','x',now()-interval '1 minute')", [RUN, expiredPractice]);
await q("select set_config('request.jwt.claim.role','',false)");
const expired = await as(db, TEACHER, "update public.main_agent_approvals set status='approved', approved_by=$2 where step_id=$1 and status='pending' and expires_at > now() returning id", [expiredPractice, TEACHER], { commit: true });
check("an expired approval cannot be taken", (expired.rows ?? []).length === 0);

// Students see nothing before the teacher assigns.
const studentSees = async (uid) => (await as(db, uid, "select id from public.assessments where id in ($1,$2) union all select id from public.questions where id in ($3,$4)", [PRACTICE_CHECK, FOLLOW_UP, Q1, Q2])).rows?.length ?? -1;
check("before approval, a student of the class sees neither the practice nor its questions", (await studentSees(P.s1[0])) === 0);

// The database side of approving (intervention_review_guard, assign_intervention).
const noReview = await as(db, TEACHER, "update public.interventions set status='approved', approved_at=now() where id=$1", [PRACTICE]);
check("approving without a review is refused by the database", Boolean(noReview.error), noReview.error);
const someoneElse = await as(db, TEACHER, "update public.interventions set reviewed_at=now(), reviewed_by=$2, reviewed_revision='v1:1:1', status='approved', approved_at=now() where id=$1", [PRACTICE, OTHER_TEACHER]);
check("a review signed with another person's id is refused", Boolean(someoneElse.error), someoneElse.error);
const early = await as(db, TEACHER, "select public.assign_intervention($1)", [PRACTICE]);
check("assigning a practice that is not approved is refused", Boolean(early.error), early.error);
const agentAlone = await as(db, OTHER_TEACHER, "update public.interventions set reviewed_at=now(), reviewed_by=$2, reviewed_revision='v1:1:1', status='approved', approved_at=now() where id=$1 returning id", [PRACTICE, OTHER_TEACHER]);
check("another teacher cannot approve this practice", Boolean(agentAlone.error) || (agentAlone.rows ?? []).length === 0, agentAlone.error);

const approved = await as(db, TEACHER, "update public.interventions set reviewed_at=now(), reviewed_by=$2, reviewed_revision='v1:1:1', status='approved', approved_at=now() where id=$1 and status='draft'", [PRACTICE, TEACHER], { commit: true });
const assigned = approved.error ? approved : await as(db, TEACHER, "select public.assign_intervention($1)", [PRACTICE], { commit: true });
check("the teacher's own review, then assigning, succeeds", !assigned.error, assigned.error);
check("assigning publishes the practice and its follow-up", Number((await q("select count(*) n from public.assessments where intervention_id=$1 and status='published'", [PRACTICE])).rows[0].n) === 2);
const access = await as(db, P.s1[0], "select public.student_can_access_activity($1) practice, public.student_can_access_activity($2) follow_up", [PRACTICE_CHECK, FOLLOW_UP]);
check("after assigning, the student can open the practice but not yet the follow-up", access.rows?.[0]?.practice === true && access.rows?.[0]?.follow_up === false, JSON.stringify(access));

// The order of checks inside the server action, read from its source.
const action = readFileSync(`${REPO}/src/app/actions/follow-up-agent.ts`, "utf8");
const decide = action.slice(action.indexOf("export async function decideOnPractice"));
const at = (text) => decide.indexOf(text);
check("the action compares the fingerprint before it takes the approval",
  at("practiceHash(supabase, practiceId) !== seen") > 0 && at("practiceHash(supabase, practiceId) !== seen") < at('.from("main_agent_approvals")'));
check("it takes the approval only while pending and not expired",
  /\.eq\("step_id", practiceId\)\.eq\("status", "pending"\)\.gt\("expires_at", now\)/.test(decide));
check("if assigning fails, the practice returns to draft and the approval to pending",
  /status: "draft", approved_at: null/.test(decide) && /status: "pending", approved_by: null/.test(decide) && at('status: "draft", approved_at: null') < at('status: "consumed"'));
check("only a draft can be decided", at('practice.status !== "draft"') > 0 && at('practice.status !== "draft"') < at("practiceHash("));

// --- 2. Classmates' submissions and answers -------------------------------------------------
const subs = async (uid) => (await as(db, uid, "select student_id from public.submissions")).rows ?? [];
const answers = async (uid) => (await as(db, uid, "select s.student_id from public.student_answers a join public.submissions s on s.id = a.submission_id")).rows ?? [];
const adam = await subs(P.s4[0]);
check("a student reads their own submissions", adam.length > 0 && adam.every((r) => r.student_id === P.s4[0]), JSON.stringify(adam));
check("and only their own answers", (await answers(P.s4[0])).every((r) => r.student_id === P.s4[0]));
const salmaSub = (await q("select id from public.submissions where student_id=$1 limit 1", [P.s3[0]])).rows[0].id;
const peek = await as(db, P.s4[0], "select (select count(*) from public.submissions where id=$1) subs, (select count(*) from public.student_answers where submission_id=$1) answers", [salmaSub]);
check("a classmate's submission and its answers are invisible", Number(peek.rows?.[0]?.subs) === 0 && Number(peek.rows?.[0]?.answers) === 0, JSON.stringify(peek));
for (const who of ["s1", "s2", "s3"]) {
  const own = P[who][0];
  check(`${P[who][2]} also reads only their own submissions and answers`, (await subs(own)).every((r) => r.student_id === own) && (await answers(own)).every((r) => r.student_id === own));
}
check("a student of another class reads none of this class's work", (await subs(P.s5[0])).every((r) => r.student_id === P.s5[0]) && (await answers(P.s5[0])).every((r) => r.student_id === P.s5[0]));
const sneak = await as(db, P.s4[0], "update public.submissions set score=0 where student_id=$1", [P.s3[0]]);
check("a student cannot change a classmate's submission", Boolean(sneak.error) || sneak.count === 0, JSON.stringify(sneak));
check("the teacher of the class reads all of them", (await subs(TEACHER)).length >= 4);

// --- 3. Challenges before they are published ---------------------------------------------------
// A lesson has one challenge, so each unpublished challenge gets its own lesson, assigned to the class.
const DRAFT = id(20), APPROVED = id(21), DQ = id(22), AQ = id(23), L_DRAFT = id(24), L_APPROVED = id(25);
await q("select set_config('request.jwt.claim.role','service_role',false)");
await q("insert into public.lessons(id,teacher_id,title,content) values ($1,$3,'Draft lesson','Plants need light.'), ($2,$3,'Approved lesson','Plants need water.')", [L_DRAFT, L_APPROVED, TEACHER]);
await q("insert into public.lesson_assignments(lesson_id,classroom_id) values ($1,$3), ($2,$3)", [L_DRAFT, L_APPROVED, CLASS]);
await q("insert into public.assessments(id,lesson_id,teacher_id,title,kind,status) values ($1,$3,$5,'Draft challenge','challenge','draft'), ($2,$4,$5,'Approved challenge','challenge','approved')", [DRAFT, APPROVED, L_DRAFT, L_APPROVED, TEACHER]);
await q(`insert into public.questions(id,assessment_id,position,kind,prompt,options,objective_id,difficulty) values
  ($1,$3,0,'multiple_choice','Draft question?',array['A','B'],null,'easy'), ($2,$4,0,'multiple_choice','Approved question?',array['A','B'],null,'easy')`, [DQ, AQ, DRAFT, APPROVED]);
await q("insert into public.answer_keys(question_id,correct_index,explanation) values ($1,0,'x'), ($2,0,'x')", [DQ, AQ]);
await q("select set_config('request.jwt.claim.role','',false)");
for (const [who, uid] of [["a student of the class", P.s1[0]], ["a student who already submitted", P.s4[0]], ["a student of another class", P.s5[0]]]) {
  const seen = await as(db, uid, "select id from public.assessments where id in ($1,$2) union all select id from public.questions where id in ($3,$4)", [DRAFT, APPROVED, DQ, AQ]);
  check(`${who} sees no draft or approved-only challenge, nor its questions`, (seen.rows ?? []).length === 0, JSON.stringify(seen));
}
const sub = await as(db, P.s1[0], "select public.submit_challenge($1, $2::jsonb)", [DRAFT, JSON.stringify({ [DQ]: 0 })]);
check("submitting to a draft challenge is refused", Boolean(sub.error), sub.error);
const subApproved = await as(db, P.s1[0], "select public.submit_challenge($1, $2::jsonb)", [APPROVED, JSON.stringify({ [AQ]: 0 })]);
check("submitting to an approved but unpublished challenge is refused", Boolean(subApproved.error), subApproved.error);
check("the teacher still sees both", ((await as(db, TEACHER, "select id from public.assessments where id in ($1,$2)", [DRAFT, APPROVED])).rows ?? []).length === 2);
check("the published challenge stays visible to the class", ((await as(db, P.s1[0], "select id from public.assessments where id=$1", [CHALLENGE])).rows ?? []).length === 1);

const passed = results.filter((r) => r[0] === "PASS").length;
console.log(`\n${passed}/${results.length} passed`);
if (passed !== results.length) process.exit(1);
