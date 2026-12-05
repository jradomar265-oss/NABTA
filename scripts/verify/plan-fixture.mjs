// Test fixture: an approved practice bank for one objective, from the invented bank in fake-bank.mjs.
import { as } from "./db.mjs";
import { fakeBank } from "./fake-bank.mjs";
import { P } from "./demo-seed.mjs";

export const CLASS = "a0000000-0000-4000-8000-000000000001";
export const MISTAKE = "Thinks a plant gets its food from the soil through its roots.";

export async function objectiveByLesson(db, title) {
  return (await db.query("select o.id, o.lesson_id from public.lesson_objectives o join public.lessons l on l.id = o.lesson_id where l.title = $1 order by o.position limit 1", [title])).rows[0];
}

/** Writes and approves a bank as the lesson's teacher. Returns the bank id. */
export async function approvedBank(db, lessonTitle, misconceptions = [MISTAKE]) {
  const objective = await objectiveByLesson(db, lessonTitle);
  const bank = fakeBank(misconceptions);
  const made = await as(db, P.teacher[0], `insert into public.objective_banks (objective_id, lesson_id, teacher_id, explanation, worked_example, remedies)
    values ($1,$2,$3,$4,$5::jsonb,$6::jsonb) returning id`,
  [objective.id, objective.lesson_id, P.teacher[0], bank.explanation, JSON.stringify(bank.workedExample), JSON.stringify(bank.remedies)], { commit: true });
  if (made.error) throw new Error(made.error);
  const id = made.rows[0].id;
  for (const [position, q] of bank.questions.entries()) {
    const r = await as(db, P.teacher[0], `insert into public.bank_questions (bank_id, position, purpose, difficulty, kind, prompt, options, correct_index, explanation, hint, option_misconceptions)
      values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
    [id, position, q.purpose, q.difficulty, q.kind, q.prompt, q.options, q.correctIndex, q.explanation, q.hint, q.misconceptions], { commit: true });
    if (r.error) throw new Error(r.error);
  }
  const ok = await as(db, P.teacher[0], "update public.objective_banks set status='approved' where id=$1", [id], { commit: true });
  if (ok.error) throw new Error(ok.error);
  return id;
}

export async function buildPlans(db) {
  const r = await as(db, P.teacher[0], "select * from public.build_class_plans($1)", [CLASS], { commit: true });
  if (r.error) throw new Error(r.error);
  return r.rows[0];
}


const rpcValue = (r) => {
  if (r.error) throw new Error(String(r.error));
  return Object.values(r.rows[0])[0];
};

/**
 * Drives one plan step to "needs your help" through the student's own functions: wrong practice
 * answers until each check opens, then two failed checks. Returns the last check result.
 */
export async function flagStep(db, studentKey, stepId) {
  const call = async (sql, params) => rpcValue(await as(db, P[studentKey][0], sql, params, { commit: true }));
  const wrong = async (questionId) => {
    const k = (await db.query("select correct_index, array_length(options,1) n from public.bank_questions where id=$1", [questionId])).rows[0];
    return (k.correct_index + 1) % k.n;
  };
  let result;
  for (let round = 1; round <= 2; round++) {
    for (let i = 0; i < 12; i++) {
      const q = await call("select public.next_practice_question($1)", [stepId]);
      const a = await call("select public.answer_practice($1,$2,$3)", [stepId, q.question_id, await wrong(q.question_id)]);
      if (a.check.open) break;
    }
    const questions = await call("select public.mastery_check_questions($1)", [stepId]);
    const answers = Object.fromEntries(await Promise.all(questions.map(async (x) => [x.question_id, await wrong(x.question_id)])));
    result = await call("select public.submit_mastery_check($1,$2::jsonb)", [stepId, JSON.stringify(answers)]);
  }
  return result;
}

/** The step id of a student's plan step for a lesson. */
export async function stepFor(db, studentKey, lessonTitle) {
  return (await db.query(`select s.id from public.student_plan_steps s
      join public.student_plans p on p.id = s.plan_id
      join public.lesson_objectives o on o.id = s.objective_id
      join public.lessons l on l.id = o.lesson_id
     where p.student_id = $1 and l.title = $2`, [P[studentKey][0], lessonTitle])).rows[0]?.id;
}

/** Drives one plan step to mastery through the student's own functions: right answers, then a 3 of 3 check. */
export async function masterStep(db, studentKey, stepId) {
  const call = async (sql, params) => rpcValue(await as(db, P[studentKey][0], sql, params, { commit: true }));
  const right = async (questionId) => (await db.query("select correct_index from public.bank_questions where id=$1", [questionId])).rows[0].correct_index;
  for (let i = 0; i < 12; i++) {
    const q = await call("select public.next_practice_question($1)", [stepId]);
    const a = await call("select public.answer_practice($1,$2,$3)", [stepId, q.question_id, await right(q.question_id)]);
    if (a.check.open) break;
  }
  const questions = await call("select public.mastery_check_questions($1)", [stepId]);
  const answers = Object.fromEntries(await Promise.all(questions.map(async (x) => [x.question_id, await right(x.question_id)])));
  return call("select public.submit_mastery_check($1,$2::jsonb)", [stepId, JSON.stringify(answers)]);
}

/**
 * Demo data for individual plans (invented, local only): approved banks for two objectives, the plans
 * built from them, Adam's step mastered, Yousef's flagged for the teacher, Mariam still working.
 */
export async function seedPlanDemo(db) {
  await approvedBank(db, "How plants make food");
  await approvedBank(db, "Food chains and energy transfer", []);
  await buildPlans(db);
  await masterStep(db, "s4", await stepFor(db, "s4", "How plants make food"));
  await flagStep(db, "s2", await stepFor(db, "s2", "How plants make food"));
}