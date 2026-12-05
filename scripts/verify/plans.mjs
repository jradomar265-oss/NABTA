// Individual plans, phase B: practice banks, their approval, and plans per student (migration 062).
// Fresh in-memory database with the invented demo data.
import { as, freshDb } from "./db.mjs";
import { P, seedDemo } from "./demo-seed.mjs";

const db = await freshDb();
await seedDemo(db);
const CLASS = "a0000000-0000-4000-8000-000000000001";

let passed = 0, failed = 0;
const check = (name, ok, detail = "") => { ok ? passed++ : failed++; console.log(`${ok ? "PASS" : "FAIL"}  ${name}  ${ok ? "" : detail}`); };
const refused = (r) => Boolean(r.error);
const T = P.teacher[0];

const objectiveOf = async (title) => (await db.query(
  "select o.id, o.lesson_id from public.lesson_objectives o join public.lessons l on l.id = o.lesson_id where l.title = $1", [title])).rows[0];
const food = await objectiveOf("How plants make food");
const soil = await objectiveOf("Life in the soil");
const MISTAKE = "Thinks a plant gets its food from the soil through its roots.";

const bankSql = `insert into public.objective_banks (objective_id, lesson_id, teacher_id, explanation, worked_example, remedies)
  values ($1, $2, $3, 'A leaf works like a small kitchen: it takes in air and water and uses light to cook sugar.',
          '{"problem":"Where does a bean plant get the carbon in its sugar?","steps":["Name what goes in","Find where it happens"],"answer":"From carbon dioxide in the air"}'::jsonb,
          $4::jsonb) returning id`;
const remedies = JSON.stringify([{ misconception: MISTAKE, hint: "Roots bring water, not food. Look at what the leaf takes from the air." }]);

async function addQuestions(bankId, { practice = [2, 2, 2], checks = 6 } = {}) {
  let position = 0;
  const rows = [];
  ["easy", "medium", "hard"].forEach((difficulty, level) => {
    for (let i = 0; i < practice[level]; i++) rows.push(["practice", difficulty]);
  });
  for (let i = 0; i < checks; i++) rows.push(["check", i % 2 ? "hard" : "medium"]);
  for (const [purpose, difficulty] of rows) {
    const r = await as(db, T, `insert into public.bank_questions (bank_id, position, purpose, difficulty, kind, prompt, options, correct_index, explanation, hint, option_misconceptions)
      values ($1,$2,$3,$4,'multiple_choice',$5, array['Carbon dioxide','Oxygen','Soil'], 0, 'Leaves take in carbon dioxide.', 'Think about the air.', array['', 'Mixes up in and out.', $6])`,
      [bankId, position, purpose, difficulty, `Question ${position}: what does a leaf take in to make sugar?`, MISTAKE], { commit: true });
    if (r.error) return r;
    position++;
  }
  return {};
}

// --- Banks ---------------------------------------------------------------
const made = await as(db, T, bankSql, [food.id, food.lesson_id, T, remedies], { commit: true });
check("the lesson's teacher creates a bank", !made.error, made.error);
const bank = made.rows?.[0]?.id;
check("a new bank starts as a draft", (await db.query("select status from public.objective_banks where id=$1", [bank])).rows[0]?.status === "draft");

check("another teacher cannot create a bank for this objective",
  refused(await as(db, P.teacher2[0], bankSql, [soil.id, soil.lesson_id, P.teacher2[0], "[]"])));
check("a teacher cannot create a bank in someone else's name",
  refused(await as(db, P.teacher2[0], bankSql, [soil.id, soil.lesson_id, T, "[]"])));
check("a student cannot create a bank", refused(await as(db, P.s4[0], bankSql, [soil.id, soil.lesson_id, P.s4[0], "[]"])));

await addQuestions(bank, { practice: [2, 2, 1] });
const early = await as(db, T, "update public.objective_banks set status='approved' where id=$1", [bank]);
check("a bank short of hard practice cannot be approved", refused(early) && /2 easy, 2 medium and 2 hard/.test(early.error), early.error);
await as(db, T, `insert into public.bank_questions (bank_id, position, purpose, difficulty, kind, prompt, options, correct_index, explanation, hint)
  values ($1, 20, 'practice', 'hard', 'true_false', 'A plant takes its food ready-made from the soil.', array['True','False'], 1, 'It makes food in its leaves.', 'Where is food made?')`, [bank], { commit: true });
const approve = await as(db, T, "update public.objective_banks set status='approved' where id=$1 returning approved_at", [bank], { commit: true });
check("a complete bank is approved, with the time", !approve.error && approve.rows?.[0]?.approved_at, approve.error);

check("another teacher cannot approve or edit it",
  (await as(db, P.teacher2[0], "update public.objective_banks set teacher_note='x' where id=$1", [bank])).count === 0);
check("questions of an approved bank cannot change",
  refused(await as(db, T, "update public.bank_questions set prompt='Changed: what does a leaf take in?' where bank_id=$1", [bank])));
check("the explanation of an approved bank cannot change",
  refused(await as(db, T, "update public.objective_banks set explanation=repeat('Another way in. ', 4) where id=$1", [bank])));
check("the teacher's own materials can still be added",
  !(await as(db, T, "update public.objective_banks set teacher_note='Watch the class video first.', teacher_link='https://example.org/video' where id=$1", [bank], { commit: true })).error);
check("a link must be https", refused(await as(db, T, "update public.objective_banks set teacher_link='javascript:alert(1)' where id=$1", [bank])));
check("an approved bank cannot be deleted", (await as(db, T, "delete from public.objective_banks where id=$1", [bank])).count === 0);

// Who reads banks.
check("a student reads no banks", (await as(db, P.s4[0], "select * from public.objective_banks")).rows?.length === 0);
check("a student reads no bank questions (they hold the answers)", (await as(db, P.s4[0], "select * from public.bank_questions")).rows?.length === 0);
check("a teacher of another class reads no banks", (await as(db, P.teacher2[0], "select * from public.objective_banks")).rows?.length === 0);
check("anonymous reads nothing", refused(await as(db, null, "select * from public.objective_banks", [], { role: "anon" })));

// --- Plans ----------------------------------------------------------------
// The seed: on "How plants make food", Salma 3/3, Yousef 2/3 (developing), Adam 1/3 (gap, repeated mistake).
check("a student cannot build plans", refused(await as(db, P.s4[0], "select * from public.build_class_plans($1)", [CLASS])));
check("another class's teacher cannot build them", refused(await as(db, P.teacher2[0], "select * from public.build_class_plans($1)", [CLASS])));
check("the school manager cannot build them", refused(await as(db, P.owner[0], "select * from public.build_class_plans($1)", [CLASS])));
check("nobody writes plans directly",
  refused(await as(db, T, "insert into public.student_plans (classroom_id, student_id) values ($1,$2)", [CLASS, P.s4[0]])));

const built = await as(db, T, "select * from public.build_class_plans($1)", [CLASS], { commit: true });
check("the class teacher builds the plans", !built.error, built.error);
const summary = built.rows?.[0] ?? {};
check("2 plans: Adam (gap) and Yousef (developing); Salma mastered it", summary.plans_created === 2 && summary.steps_added === 2, JSON.stringify(summary));

const steps = (await db.query(`select pr.display_name, s.* from public.student_plan_steps s join public.student_plans p on p.id = s.plan_id
  join public.profiles pr on pr.id = p.student_id order by pr.display_name`)).rows;
const adam = steps.find((s) => s.display_name === "Adam");
check("Adam's step starts from his gap at 33%", adam?.start_status === "gap" && adam?.start_accuracy === 33 && adam?.status === "active", JSON.stringify(adam));
check("Adam's step carries his repeated mistake and the hint written for it",
  adam?.misconception === MISTAKE && /Roots bring water/.test(adam?.hint ?? ""), JSON.stringify(adam));
const yousef = steps.find((s) => s.display_name === "Yousef");
check("Yousef has no repeated mistake, so no matched hint", yousef && !yousef.misconception && !yousef.hint, JSON.stringify(yousef));
check("no plan for Salma", !steps.some((s) => s.display_name === "Salma"));

const again = await as(db, T, "select * from public.build_class_plans($1)", [CLASS], { commit: true });
check("building again adds nothing twice", again.rows?.[0]?.plans_created === 0 && again.rows?.[0]?.steps_added === 0, JSON.stringify(again.rows));

check("Adam reads his own plan", (await as(db, P.s4[0], "select * from public.student_plan_steps")).rows?.length === 1);
check("Salma reads no one else's plan", (await as(db, P.s3[0], "select * from public.student_plans")).rows?.length === 0);
check("another class's teacher reads no plans", (await as(db, P.teacher2[0], "select * from public.student_plans")).rows?.length === 0);
check("a bank in use cannot go back to draft",
  refused(await as(db, T, "update public.objective_banks set status='draft' where id=$1", [bank])));

// At most 3 steps in hand: give Adam four more approved banks on new gap objectives.
await db.query("select set_config('request.jwt.claim.role','service_role',false)");
const extra = [];
for (let i = 1; i <= 4; i++) {
  const o = (await db.query("insert into public.lesson_objectives (lesson_id, teacher_id, position, statement, source, approved) values ($1,$2,$3,$4,'teacher',true) returning id",
    [food.lesson_id, T, i, `Extra objective ${i} about how leaves use light.`])).rows[0].id;
  extra.push(o);
}
await db.query("select set_config('request.jwt.claim.role','',false)");
// Adam answers 3 questions per new objective, 1 right each time (a gap).
const asmt = (await db.query("select a.id from public.assessments a where a.lesson_id = $1", [food.lesson_id])).rows[0].id;
const sub = (await db.query("select id from public.submissions where assessment_id=$1 and student_id=$2", [asmt, P.s4[0]])).rows[0].id;
await db.query("select set_config('request.jwt.claim.role','service_role',false)");
let pos = 50;
for (const o of extra) {
  for (let i = 0; i < 3; i++) {
    const q = (await db.query("insert into public.questions (assessment_id, position, kind, prompt, options, objective_id) values ($1,$2,'multiple_choice',$3,array['A','B'],$4) returning id",
      [asmt, pos++, `Extra question ${pos} about light and leaves?`, o])).rows[0].id;
    await db.query("insert into public.student_answers (submission_id, question_id, choice_index, is_correct) values ($1,$2,0,$3)", [sub, q, i === 0]);
  }
  const b = (await as(db, T, bankSql, [o, food.lesson_id, T, "[]"], { commit: true })).rows[0].id;
  await addQuestions(b);
  await as(db, T, "update public.objective_banks set status='approved' where id=$1", [b], { commit: true });
}
await db.query("select set_config('request.jwt.claim.role','',false)");
const third = await as(db, T, "select * from public.build_class_plans($1)", [CLASS], { commit: true });
check("4 new gaps are added to Adam's plan", third.rows?.[0]?.steps_added === 4, JSON.stringify(third));
const mine = (await db.query(`select s.status, count(*)::int n from public.student_plan_steps s join public.student_plans p on p.id=s.plan_id
  where p.student_id=$1 group by s.status`, [P.s4[0]])).rows;
const n = (status) => mine.find((r) => r.status === status)?.n ?? 0;
check("Adam has 3 steps active and 2 waiting", n("active") === 3 && n("queued") === 2, JSON.stringify(mine));

// A gap with no approved bank waits for one: the seed's "Food chains" objective (Mariam 2/3, Yousef 1/3).
const draftOnly = (await as(db, T, "select * from public.build_class_plans($1)", [CLASS])).rows?.[0];
check("the summary counts objectives still waiting for an approved bank (Food chains)", draftOnly?.objectives_waiting === 1, JSON.stringify(draftOnly));
check("Mariam gets no plan while her only gap has no approved bank",
  !(await db.query("select 1 from public.student_plans where student_id=$1", [P.s1[0]])).rows.length);

// Deleting a lesson takes its banks, questions and steps with it.
await db.query("select set_config('request.jwt.claim.role','service_role',false)");
const del = await db.query("delete from public.lessons where id=$1", [soil.lesson_id]).then(() => ({}), (e) => ({ error: e.message }));
await db.query("select set_config('request.jwt.claim.role','',false)");
check("a lesson can still be deleted", !del.error, del.error);

console.log(`\n${passed}/${passed + failed} passed`);
process.exit(failed ? 1 : 0);
