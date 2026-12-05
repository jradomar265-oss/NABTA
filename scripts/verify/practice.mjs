// Individual plans, phase C: practice, mastery checks and who may do what (migration 063).
// Fresh in-memory database with the invented demo data.
import { as, freshDb } from "./db.mjs";
import { P, seedDemo } from "./demo-seed.mjs";
import { approvedBank, buildPlans } from "./plan-fixture.mjs";

const db = await freshDb();
await seedDemo(db);
await approvedBank(db, "How plants make food");
await approvedBank(db, "Food chains and energy transfer", []);
await buildPlans(db);

let passed = 0, failed = 0;
const check = (name, ok, detail = "") => { ok ? passed++ : failed++; console.log(`${ok ? "PASS" : "FAIL"}  ${name}  ${ok ? "" : detail}`); };
const refused = (r) => Boolean(r.error);
const call = async (who, sql, params = []) => as(db, P[who][0], sql, params, { commit: true });
const value = (r) => (r.rows?.[0] ? Object.values(r.rows[0])[0] : undefined);
const key = async (questionId) => (await db.query("select correct_index, array_length(options,1) n, difficulty, purpose from public.bank_questions where id=$1", [questionId])).rows[0];

// --- My plan ----------------------------------------------------------------
const adamPlan = value(await call("s4", "select public.my_plan()"));
const food = adamPlan?.find((step) => step.lesson_title === "How plants make food");
check("Adam's plan has his step with the other way in, the example and his hint",
  food && food.status === "active" && food.explanation?.includes("small kitchen") && food.worked_example?.steps?.length === 3 && /Roots bring water/.test(food.hint ?? ""), JSON.stringify(food).slice(0, 300));
check("my_plan never carries an answer or a question", !/correct_index|correctIndex|"options"/.test(JSON.stringify(adamPlan)));
check("Salma (mastered) has an empty plan", (value(await call("s3", "select public.my_plan()")) ?? []).length === 0);
const step = food.step_id;

check("Salma cannot practise on Adam's step", refused(await call("s3", "select public.next_practice_question($1)", [step])));
check("the teacher cannot answer for Adam", refused(await call("teacher", "select public.answer_practice($1,$2,0)", [step, step])));
check("nobody writes attempts directly",
  refused(await call("s4", "insert into public.plan_attempts (step_id, question_id, round, choice_index, is_correct) values ($1,$1,0,0,true)", [step])));

// --- Adaptive practice ------------------------------------------------------
let q = value(await call("s4", "select public.next_practice_question($1)", [step]));
check("practice starts easy, and the question carries no answer", q?.difficulty === "easy" && !("correct_index" in q) && q.options?.length === 3, JSON.stringify(q));
const answer = async (who, s, question, right) => {
  const k = await key(question.question_id);
  return value(await call(who, "select public.answer_practice($1,$2,$3)", [s, question.question_id, right ? k.correct_index : (k.correct_index + 1) % k.n]));
};
let a = await answer("s4", step, q, false);
check("a wrong answer is graded on the server, with the explanation", a?.correct === false && typeof a.correct_index === "number" && a.explanation, JSON.stringify(a));
const q2 = value(await call("s4", "select public.next_practice_question($1)", [step]));
check("after a wrong easy answer it stays easy, with a different question", q2.difficulty === "easy" && q2.question_id !== q.question_id, JSON.stringify(q2));
a = await answer("s4", step, q2, true);
q = value(await call("s4", "select public.next_practice_question($1)", [step]));
check("after a right answer it moves up to medium", q.difficulty === "medium", q.difficulty);
check("an answer must be one of the options", refused(await call("s4", "select public.answer_practice($1,$2,7)", [step, q.question_id])));
const checkQ = (await db.query("select id from public.bank_questions where purpose='check' limit 1")).rows[0].id;
check("a check question cannot be answered as practice", refused(await call("s4", "select public.answer_practice($1,$2,0)", [step, checkQ])));

a = await answer("s4", step, q, false);
check("2 answers so far: the check is still closed", a.check.open === false, JSON.stringify(a.check));
check("the check questions cannot be fetched while closed", refused(await call("s4", "select public.mastery_check_questions($1)", [step])));
q = value(await call("s4", "select public.next_practice_question($1)", [step]));
check("after a wrong medium answer it drops back to easy", q.difficulty === "easy", q.difficulty);
await answer("s4", step, q, true);
q = value(await call("s4", "select public.next_practice_question($1)", [step]));
a = await answer("s4", step, q, true); // medium, right
check("4 answers with a right medium one open the check", a.check.open === true && a.check.round === 1, JSON.stringify(a.check));

// --- Mastery check, round 1 failed --------------------------------------------
const round1 = value(await call("s4", "select public.mastery_check_questions($1)", [step]));
const practiceIds = (await db.query("select id from public.bank_questions where purpose='practice'")).rows.map((r) => r.id);
check("the check has 3 questions, none from practice, without answers",
  round1?.length === 3 && round1.every((x) => !practiceIds.includes(x.question_id) && !("correct_index" in x)), JSON.stringify(round1).slice(0, 200));
const answers = async (questions, rightCount) => Object.fromEntries(await Promise.all(questions.map(async (x, i) => {
  const k = await key(x.question_id);
  return [x.question_id, i < rightCount ? k.correct_index : (k.correct_index + 1) % k.n];
})));
check("a check with a foreign question is refused",
  refused(await call("s4", "select public.submit_mastery_check($1,$2::jsonb)", [step, JSON.stringify({ [practiceIds[0]]: 0, [round1[1].question_id]: 0, [round1[2].question_id]: 0 })])));
let result = value(await call("s4", "select public.submit_mastery_check($1,$2::jsonb)", [step, JSON.stringify(await answers(round1, 2))]));
check("2 of 3 is not mastery (the 80% rule): round 1 failed, still working", result?.passed === false && result.right === 2 && result.status === "active", JSON.stringify(result).slice(0, 200));
check("the result explains each question", result.results?.length === 3 && result.results.every((r) => r.explanation));
check("the same round cannot be sent twice", refused(await call("s4", "select public.submit_mastery_check($1,$2::jsonb)", [step, JSON.stringify(await answers(round1, 3))])));

let plan = value(await call("s4", "select public.my_plan()")).find((x) => x.step_id === step);
check("after a failed round the check closes until 3 more practice answers, 2 right", plan.check.open === false && plan.check.round === 2, JSON.stringify(plan.check));
for (const right of [true, false, true]) {
  q = value(await call("s4", "select public.next_practice_question($1)", [step]));
  a = await answer("s4", step, q, right);
}
check("then round 2 opens", a.check.open === true && a.check.round === 2, JSON.stringify(a.check));
const round2 = value(await call("s4", "select public.mastery_check_questions($1)", [step]));
check("round 2 asks 3 questions Adam has not seen", round2.length === 3 && round2.every((x) => !round1.some((y) => y.question_id === x.question_id)));
result = value(await call("s4", "select public.submit_mastery_check($1,$2::jsonb)", [step, JSON.stringify(await answers(round2, 1))]));
check("a second failed round flags the step for the teacher", result.status === "needs_teacher", JSON.stringify(result).slice(0, 200));
check("a flagged step is closed to practice", refused(await call("s4", "select public.next_practice_question($1)", [step])));

// --- Yousef masters a step and the next one starts ----------------------------
let yousef = value(await call("s2", "select public.my_plan()"));
const yFood = yousef.find((x) => x.lesson_title === "How plants make food");
const yChains = yousef.find((x) => x.lesson_title === "Food chains and energy transfer");
check("Yousef has both steps (developing on plants, gap on food chains)", yFood && yChains, JSON.stringify(yousef.map((x) => [x.lesson_title, x.status])));
await db.query("update public.student_plan_steps set status='queued' where id=$1", [yChains.step_id]); // as if 3 were in hand
yousef = value(await call("s2", "select public.my_plan()"));
check("a waiting step shows no content yet", !yousef.find((x) => x.step_id === yChains.step_id).explanation);
// A student who keeps missing stays on easy questions; 8 answers open the check anyway.
const levels = new Set();
for (let i = 0; i < 8; i++) {
  q = value(await call("s2", "select public.next_practice_question($1)", [yFood.step_id]));
  levels.add(q.difficulty);
  a = await answer("s2", yFood.step_id, q, false);
  if (i === 6) check("7 wrong answers: still closed", a.check.open === false, JSON.stringify(a.check));
}
check("all wrong keeps practice on easy questions", levels.size === 1 && levels.has("easy"), [...levels].join());
check("8 answers open the check even when all were wrong", a.check.open === true, JSON.stringify(a.check));
const yRound = value(await call("s2", "select public.mastery_check_questions($1)", [yFood.step_id]));
result = value(await call("s2", "select public.submit_mastery_check($1,$2::jsonb)", [yFood.step_id, JSON.stringify(await answers(yRound, 3))]));
check("3 of 3: mastered", result.passed === true && result.status === "mastered", JSON.stringify(result).slice(0, 200));
yousef = value(await call("s2", "select public.my_plan()"));
check("the mastered step is dated and the waiting one starts",
  yousef.find((x) => x.step_id === yFood.step_id).mastered_at && yousef.find((x) => x.step_id === yChains.step_id).status === "active");
check("a mastered step is closed", refused(await call("s2", "select public.next_practice_question($1)", [yFood.step_id])));

// --- Who reads attempts --------------------------------------------------------
check("the class teacher reads Adam's answers", (await call("teacher", "select count(*)::int n from public.plan_attempts")).rows[0].n > 10);
check("another class's teacher reads none", (await call("teacher2", "select count(*)::int n from public.plan_attempts")).rows[0].n === 0);
const own = (await call("s2", "select count(*)::int n from public.plan_attempts")).rows[0].n;
const yours = (await db.query("select count(*)::int n from public.plan_attempts a join public.student_plan_steps s on s.id=a.step_id join public.student_plans p on p.id=s.plan_id where p.student_id=$1", [P.s2[0]])).rows[0].n;
check("Yousef reads only his own answers", own === yours && own > 0, `${own} vs ${yours}`);
check("anonymous cannot call any of it", refused(await as(db, null, "select public.my_plan()", [], { role: "anon" })));
check("helpers are not callable", refused(await call("s4", "select public.plan_own_step($1, false)", [step])));

console.log(`\n${passed}/${passed + failed} passed`);
process.exit(failed ? 1 : 0);
