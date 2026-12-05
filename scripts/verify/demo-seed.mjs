// Synthetic demo data. All people, schools and scores here are invented.
import { readFileSync } from "node:fs";
import { REPO, as } from "./db.mjs";

const id = (n) => `d0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
export const P = {
  operator: [id(1), "operator@demo.test", "Nabta Operator", "school"],
  owner: [id(2), "owner@demo.test", "Huda Salem", "school"],
  teacher: [id(3), "teacher@test.com", "Layla Mansour", "teacher"],
  teacher2: [id(4), "omar@demo.test", "Omar Khalil", "teacher"],
  s1: [id(11), "student@test.com", "Mariam", "student"],
  s2: [id(12), "student2@test.com", "Yousef", "student"],
  s3: [id(13), "s3@demo.test", "Salma", "student"],
  s4: [id(14), "s4@demo.test", "Adam", "student"],
  s5: [id(15), "s5@demo.test", "Noor", "student"],
  s6: [id(16), "new@demo.test", "Karim", "student"],
};
const SCHOOL = id(101), CLASS2 = id(201), DEMO_CLASS = "a0000000-0000-4000-8000-000000000001";

export async function seedDemo(db) {
  const q = (sql, v = []) => db.query(sql, v);
  await q("select set_config('request.jwt.claim.role','service_role',false)");
  for (const [uid, email, name, role] of Object.values(P)) {
    await q("insert into auth.users(id,email) values ($1,$2)", [uid, email]);
    await q("update public.profiles set display_name=$2, role=$3::public.app_role, onboarding_completed=true where id=$1", [uid, name, role]);
  }

  // School and staff exist before the class so the repository's own demo seed lands in it.
  await q("insert into public.school_provisioning_operators(user_id,added_by) values ($1,$1)", [P.operator[0]]);
  await q("insert into public.schools(id,name,status,provisioned_by) values ($1,'Al Noor School','active',$2)", [SCHOOL, P.operator[0]]);
  await q("insert into public.school_plans(school_id,plan,billing_period,valid_until,updated_by) values ($1,'scale','annual',now()+interval '300 days',$2)", [SCHOOL, P.operator[0]]);
  for (const [who, role] of [["owner", "owner"], ["teacher", "teacher"], ["teacher2", "teacher"], ["s1", "student"], ["s2", "student"], ["s3", "student"], ["s4", "student"], ["s5", "student"]])
    await q("insert into public.school_memberships(school_id,user_id,school_role,created_by) values ($1,$2,$3,$4)", [SCHOOL, P[who][0], role, P.owner[0]]);

  await q("insert into public.classrooms(id,teacher_id,name,grade_level,subject,curriculum,school_id) values ($1,$2,'Grade 8 Science',8,'Science','National',$3), ($4,$5,'Grade 7 Science',7,'Science','National',$3)",
    [DEMO_CLASS, P.teacher[0], SCHOOL, CLASS2, P.teacher2[0]]);
  await q("select set_config('nabta.school_enrollment','allowed',false)");
  await db.exec(readFileSync(`${REPO}\\supabase\\seed_demo.sql`, "utf8").replace(/^﻿/, ""));
  for (const [c, who] of [[DEMO_CLASS, "s1"], [DEMO_CLASS, "s2"], [DEMO_CLASS, "s3"], [DEMO_CLASS, "s4"], [CLASS2, "s5"]]) {
    await q("insert into public.school_enrollments(school_id,classroom_id,student_id,created_by,started_at) values ($1,$2,$3,$4,now()-interval '20 days')", [SCHOOL, c, P[who][0], P.owner[0]]);
    await q("insert into public.classroom_memberships(classroom_id,student_id) values ($1,$2) on conflict do nothing", [c, P[who][0]]);
  }

  // Each question: prompt, options, correct index, and per option what choosing it reveals ("" = correct).
  const LESSONS = [
    ["How plants make food", "Photosynthesis lets a plant turn sunlight, water and carbon dioxide into sugar and oxygen. It happens in the leaves, inside chloroplasts. Chlorophyll is the green pigment that captures the light.",
      "Explain what a plant needs to make its own food.",
      [["Which gas does a plant take in to make food?", ["Carbon dioxide", "Oxygen", "Nitrogen"], 0, ["", "Mixes up what a plant takes in with what it gives out.", "Thinks any gas in the air feeds the plant."]],
       ["Where does photosynthesis mostly happen?", ["In the leaves", "In the roots", "In the seeds"], 0, ["", "Thinks a plant gets its food from the soil through its roots.", "Confuses where food is made with where it is stored."]],
       ["What captures the light?", ["Soil", "Chlorophyll", "Water"], 1, ["Thinks a plant gets its food from the soil through its roots.", "", "Thinks a plant gets its food from the soil through its roots."]]]],
    ["Life in the soil", "Healthy soil is full of living things. Worms open air spaces, and bacteria and fungi break down dead leaves into nutrients that roots can take up.",
      "Describe how living things keep soil healthy.",
      [["What do worms do for soil?", ["Open air spaces", "Block the water", "Remove nutrients"], 0, ["", "Sees worms as harmful to soil.", "Thinks living things only take from the soil."]],
       ["Fungi break down dead leaves.", ["True", "False"], 0, ["", "Does not see decomposers as part of the soil's life."]]]],
  ];
  let k = 300;
  const made = [];
  for (const [title, content, objective, questions] of LESSONS) {
    const lesson = id(k++), assignment = id(k++), obj = id(k++), assess = id(k++);
    await q("insert into public.lessons(id,teacher_id,title,learning_objective,content) values ($1,$2,$3,$4,$5)", [lesson, P.teacher[0], title, objective, content]);
    await q("insert into public.lesson_objectives(id,lesson_id,teacher_id,position,statement,source,approved) values ($1,$2,$3,0,$4,'teacher',true)", [obj, lesson, P.teacher[0], objective]);
    await q("insert into public.lesson_assignments(id,lesson_id,classroom_id,due_at) values ($1,$2,$3,now()+interval '7 days')", [assignment, lesson, DEMO_CLASS]);
    await q("insert into public.assessments(id,lesson_id,teacher_id,title,kind,status,approved_at,published_at) values ($1,$2,$3,$4,'challenge','published',now(),now())", [assess, lesson, P.teacher[0], title]);
    const qs = [];
    for (const [i, [prompt, options, correct, notes]] of questions.entries()) {
      const qid = id(k++); qs.push([qid, options.length, correct]);
      await q("insert into public.questions(id,assessment_id,position,kind,prompt,options,objective_id,difficulty) values ($1,$2,$3,$4,$5,$6,$7,$8)", [qid, assess, i, options.length === 2 ? "true_false" : "multiple_choice", prompt, options, obj, ["easy", "medium", "hard"][i % 3]]);
      await q("insert into public.answer_keys(question_id,correct_index,explanation,option_misconceptions) values ($1,$2,'Look back at the lesson.',$3)", [qid, correct, notes]);
    }
    made.push({ assignment, assess, qs });
  }
  await q("insert into public.chapters(id,teacher_id,title,description,position) values ($1,$2,'Ecosystems','How living things feed, grow and depend on each other.',0)", [id(401), P.teacher[0]]);
  await q("insert into public.chapter_lessons(chapter_id,lesson_id,position) select $1, id, (row_number() over (order by created_at, id))::int - 1 from public.lessons where teacher_id=$2", [id(401), P.teacher[0]]);
  await q("select set_config('request.jwt.claim.role','',false), set_config('nabta.school_enrollment','',false)");

  // Student work goes through the app's own functions, so XP and wallets stay consistent.
  const work = [["s3", 0, 3], ["s4", 0, 1], ["s2", 0, 2], ["s3", 1, 2]];
  for (const [who, lesson, right] of work) {
    const { assignment, assess, qs } = made[lesson];
    const a = await as(db, P[who][0], "insert into public.lesson_study_progress(student_id,assignment_id) values ($1,$2) on conflict do nothing", [P[who][0], assignment], { commit: true });
    const b = await as(db, P[who][0], "select public.mark_lesson_studied($1)", [assignment], { commit: true });
    if (a.error && b.error) console.log("seed study:", b.error);
    const answers = Object.fromEntries(qs.map(([qid, count, correct], i) => [qid, i < right ? correct : (correct + 1) % count]));
    const s = await as(db, P[who][0], "select public.submit_challenge($1,$2::jsonb)", [assess, JSON.stringify(answers)], { commit: true });
    if (s.error) console.log("seed submit:", s.error);
  }
  const comp = await as(db, P.teacher[0], "select public.create_competition_draft($1,$2,'Plant power week',now()-interval '1 hour',now()+interval '3 days',30,5,0,3) as id", [DEMO_CLASS, made[0].assess], { commit: true });
  const pub = comp.error ? comp : await as(db, P.teacher[0], "select public.publish_competition($1)", [comp.rows[0].id], { commit: true });
  if (pub.error) console.log("seed competition:", pub.error);
  const r = await as(db, P.owner[0], "select public.create_school_invitations($1, array['new@demo.test','parent.mail@demo.test'],'student',$2)", [SCHOOL, DEMO_CLASS], { commit: true });
  if (r.error) console.log("seed invite:", r.error);
}
