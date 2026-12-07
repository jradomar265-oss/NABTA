// DEMO_AXIS_RESULT=1: an Axis run whose practice was approved, assigned and answered, so the
// run page shows a before/after result to save. Invented data only; built through the app's own
// database functions (review guard, assign_intervention, submit_challenge), no AI call.
import { as } from "./db.mjs";
import { P } from "./demo-seed.mjs";

const id = (n) => `ab000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const seed = (n) => `d0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
export const AXIS_RESULT_RUN = id(1);
export const AXIS_RESULT_PRACTICE = id(2);
const CLASS = "a0000000-0000-4000-8000-000000000001";
const LESSON = seed(300), OBJECTIVE = seed(302), CHALLENGE = seed(303);
const PRACTICE_CHECK = id(3), FOLLOW_UP = id(4);

// Same shape as the lesson's challenge (3 multiple-choice questions, easy/medium/hard, one objective), new wording.
const PRACTICE_QUESTIONS = [
  [id(10), "Which gas do leaves take from the air?", ["Carbon dioxide", "Oxygen", "Helium"], "easy"],
  [id(11), "What does a plant make in its leaves?", ["Sugar", "Soil", "Salt"], "medium"],
];
const FOLLOW_UP_QUESTIONS = [
  [id(20), "A plant needs which gas to make sugar?", ["Carbon dioxide", "Nitrogen", "Oxygen"], "easy"],
  [id(21), "Which part of a plant makes most of its food?", ["The leaves", "The roots", "The flowers"], "medium"],
  [id(22), "What does chlorophyll take in?", ["Light", "Salt", "Soil"], "hard"],
];
// How many follow-up questions each student gets right (first attempt). The challenge results come from the demo seed.
const FOLLOW_UP_RIGHT = { s2: 3, s3: 3, s4: 2 };

export async function seedAxisResult(db) {
  const q = (sql, v = []) => db.query(sql, v);
  const teacher = P.teacher[0];
  const must = (r, what) => { if (r.error) throw new Error(`axis-result fixture, ${what}: ${r.error}`); return r; };

  await q("select set_config('request.jwt.claim.role','service_role',false)");
  await q("insert into public.interventions(id,teacher_id,classroom_id,lesson_id,objective_id,title,rationale,status,scope,plan) values ($1,$2,$3,$4,$5,'Practice: what a plant needs','Invented demo practice.','draft','class','{}')",
    [AXIS_RESULT_PRACTICE, teacher, CLASS, LESSON, OBJECTIVE]);
  await q("insert into public.assessments(id,lesson_id,teacher_id,intervention_id,title,kind,status) values ($1,$3,$4,$5,'Practice','practice','draft'), ($2,$3,$4,$5,'Follow-up check','follow_up','draft')",
    [PRACTICE_CHECK, FOLLOW_UP, LESSON, teacher, AXIS_RESULT_PRACTICE]);
  await q("update public.interventions set practice_assessment_id=$2, follow_up_assessment_id=$3 where id=$1", [AXIS_RESULT_PRACTICE, PRACTICE_CHECK, FOLLOW_UP]);
  for (const [assessment, list] of [[PRACTICE_CHECK, PRACTICE_QUESTIONS], [FOLLOW_UP, FOLLOW_UP_QUESTIONS]]) {
    for (const [i, [qid, prompt, options, difficulty]] of list.entries()) {
      await q("insert into public.questions(id,assessment_id,position,kind,prompt,options,objective_id,difficulty) values ($1,$2,$3,'multiple_choice',$4,$5,$6,$7)", [qid, assessment, i, prompt, options, OBJECTIVE, difficulty]);
      await q("insert into public.answer_keys(question_id,correct_index,explanation) values ($1,0,'Look back at the lesson.')", [qid]);
    }
  }
  await q("select set_config('request.jwt.claim.role','',false)");

  must(await as(db, teacher, "update public.interventions set reviewed_at=now(), reviewed_by=$2, reviewed_revision='v1:1:1', status='approved', approved_at=now() where id=$1", [AXIS_RESULT_PRACTICE, teacher], { commit: true }), "approve");
  must(await as(db, teacher, "select public.assign_intervention($1)", [AXIS_RESULT_PRACTICE], { commit: true }), "assign");

  for (const [who, right] of Object.entries(FOLLOW_UP_RIGHT)) {
    const uid = P[who][0];
    must(await as(db, uid, "select public.submit_challenge($1,$2::jsonb)", [PRACTICE_CHECK, JSON.stringify(Object.fromEntries(PRACTICE_QUESTIONS.map(([qid]) => [qid, 0])))], { commit: true }), `${who} practice`);
    const answers = Object.fromEntries(FOLLOW_UP_QUESTIONS.map(([qid], i) => [qid, i < right ? 0 : 1]));
    must(await as(db, uid, "select public.submit_challenge($1,$2::jsonb)", [FOLLOW_UP, JSON.stringify(answers)], { commit: true }), `${who} follow-up`);
  }

  // The run, as the agent leaves it after compare_result. Its numbers are counted from the stored first attempts.
  await q("select set_config('request.jwt.claim.role','service_role',false)");
  const share = async (assessment) => (await q(`select count(*)::int answers, count(*) filter (where a.is_correct)::int correct
      from public.student_answers a join public.submissions s on s.id = a.submission_id join public.questions qq on qq.id = a.question_id
     where s.assessment_id = $1 and s.attempt_no = 1 and qq.objective_id = $2 and s.student_id = any($3::uuid[])`,
    [assessment, OBJECTIVE, Object.keys(FOLLOW_UP_RIGHT).map((w) => P[w][0])])).rows[0];
  const before = await share(CHALLENGE), after = await share(FOLLOW_UP);
  const pct = (r) => Math.round((100 * r.correct) / r.answers);
  const comparison = {
    practiceId: AXIS_RESULT_PRACTICE, objective: "Explain what a plant needs to make its own food.", comparable: true,
    beforePercent: pct(before), afterPercent: pct(after), beforeAnswers: before.answers, afterAnswers: after.answers,
    students: Object.keys(FOLLOW_UP_RIGHT).length, changePoints: pct(after) - pct(before), notes: [],
  };
  await q("insert into public.main_agent_runs(id,teacher_id,goal,classroom_id,provider,model,status,finished_at) values ($1,$2,'How did the follow-up go?',$3,'rules','fixed-rules','completed',now())", [AXIS_RESULT_RUN, teacher, CLASS]);
  await q("insert into public.main_agent_events(run_id,seq,type,payload) values ($1,1,'step',$2::jsonb)", [AXIS_RESULT_RUN, JSON.stringify({
    tool: "compare_result", ok: true, ms: 40, input: { practice: "practice-1" }, output: null, title: "Compared the first check with the follow-up",
    detail: `${comparison.students} students did both. Only their first attempts on this objective count.`,
  })]);
  await q("insert into public.main_agent_events(run_id,seq,type,payload) values ($1,2,'result',$2::jsonb)", [AXIS_RESULT_RUN, JSON.stringify({
    decision: "result_ready", practiceId: AXIS_RESULT_PRACTICE, comparison, plans: null,
    message: `Before: ${comparison.beforePercent}%. After: ${comparison.afterPercent}%. This describes the two checks; it is not proof of its cause.`,
  })]);
  await q("select set_config('request.jwt.claim.role','',false)");
}
