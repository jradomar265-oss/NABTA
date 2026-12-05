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
