// Fills the cloud TEST school "NABTA Test School (delete after test)" with a small invented
// class so NABTA Axis has results to read. Approved by the owner on 2026-12-05.
// Writes only inside that school. Every id it makes goes to out/axis-cloud-manifest.json
// so it can all be removed later (removal needs the owner's approval).
// Never prints a key. Run with SUPABASE_ENV=cloud.
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";

import * as nextEnv from "@next/env";
import { createClient } from "@supabase/supabase-js";

import { getSupabaseServerConfig } from "../../src/lib/supabase/env";

nextEnv.loadEnvConfig(process.cwd());
const SCHOOL = "d8679e62-e2ea-4df2-8b10-9a49455f0efb";
const OUT = "scripts/verify/out";
const MANIFEST = `${OUT}/axis-cloud-manifest.json`;
const NODE = process.execPath;
const CLI = "node_modules/supabase/dist/supabase.js";

function cli(args: string[]) {
  const text = execFileSync(NODE, [CLI, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  return JSON.parse(text.slice(text.indexOf("{"))) as { rows: Record<string, string>[] };
}

const STUDENTS = [["Rana (test)", "axis.rana"], ["Sami (test)", "axis.sami"], ["Dina (test)", "axis.dina"], ["Fadi (test)", "axis.fadi"]];
const LESSONS = [
  ["How plants make food", "Photosynthesis lets a plant turn sunlight, water and carbon dioxide into sugar and oxygen. It happens in the leaves, inside chloroplasts. Chlorophyll is the green pigment that captures the light.",
    "Explain what a plant needs to make its own food.",
    [["Which gas does a plant take in to make food?", ["Carbon dioxide", "Oxygen", "Nitrogen"], 0], ["Where does photosynthesis mostly happen?", ["In the leaves", "In the roots", "In the seeds"], 0], ["What captures the light?", ["Soil", "Chlorophyll", "Water"], 1]]],
  ["Life in the soil", "Healthy soil is full of living things. Worms open air spaces, and bacteria and fungi break down dead leaves into nutrients that roots can take up.",
    "Describe how living things keep soil healthy.",
    [["What do worms do for soil?", ["Open air spaces", "Block the water", "Remove nutrients"], 0], ["Fungi break down dead leaves.", ["True", "False"], 0]]],
] as const;
// [student index, lesson index, how many of the first questions are right]: lesson 1 is the weak one.
const WORK = [[0, 0, 1], [1, 0, 0], [2, 0, 2], [3, 0, 1], [0, 1, 2], [1, 1, 2], [2, 1, 1]] as const;

const lit = (value: string) => `'${value.replace(/'/g, "''")}'`;

async function main() {
  if (existsSync(MANIFEST)) throw new Error(`${MANIFEST} exists: the seed already ran. Nothing was changed.`);
  const school = cli(["db", "query", "--remote", "--read-only", `select user_id::text as owner, (select count(*) from public.classrooms where school_id = '${SCHOOL}')::text as classes from public.school_memberships where school_id = '${SCHOOL}' and school_role = 'owner'`]);
  const owner = school.rows[0]?.owner;
  if (!owner || school.rows[0].classes !== "0") throw new Error("The test school is not in the expected state (one owner, no classes). Nothing was changed.");

  const config = getSupabaseServerConfig();
  if (!config.url.includes("syihlkyrppoxzajjuplu")) throw new Error("Not pointed at the NABTA cloud project. Nothing was changed.");
  const admin = createClient(config.url, config.serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });

  mkdirSync(OUT, { recursive: true });
  const manifest = { school: SCHOOL, owner, users: [] as string[], classroom: randomUUID(), lessons: [] as string[], assessments: [] as string[], created_at: new Date().toISOString() };
  const save = () => writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2));

  // 1. Student accounts: confirmed directly, no email sent, no password set.
  for (const [name, local] of STUDENTS) {
    const { data, error } = await admin.auth.admin.createUser({ email: `${local}@nabta-test.invalid`, email_confirm: true, user_metadata: { display_name: name } });
    if (error || !data.user) { save(); throw new Error(`Account ${local} could not be created (${error?.code ?? "unknown"}). Made so far: ${MANIFEST}`); }
    manifest.users.push(data.user.id);
    save();
  }
  console.log(`created ${manifest.users.length} student accounts`);

  // 2. Everything else in one transaction, through the app's own tables and functions.
  const svc = `select set_config('request.jwt.claim.role','service_role',true), set_config('request.jwt.claims','{"role":"service_role"}',true);`;
  const asUser = (uid: string) => `select set_config('request.jwt.claim.sub',${lit(uid)},true), set_config('request.jwt.claim.role','authenticated',true), set_config('request.jwt.claims',${lit(JSON.stringify({ sub: uid, role: "authenticated" }))},true); set local role authenticated;`;
  const sql: string[] = ["begin;", svc];
  STUDENTS.forEach(([name], i) => sql.push(`update public.profiles set display_name=${lit(name)}, role='student', onboarding_completed=true where id=${lit(manifest.users[i])};`));
  manifest.users.forEach((uid) => sql.push(`insert into public.school_memberships(school_id,user_id,school_role,created_by) values (${lit(SCHOOL)},${lit(uid)},'student',${lit(owner)});`));
  sql.push(`insert into public.classrooms(id,teacher_id,name,grade_level,subject,curriculum,school_id) values (${lit(manifest.classroom)},${lit(owner)},'Axis Test Class',8,'Science','National',${lit(SCHOOL)});`);
  sql.push("select set_config('nabta.school_enrollment','allowed',true);");
  manifest.users.forEach((uid) => {
    sql.push(`insert into public.school_enrollments(school_id,classroom_id,student_id,created_by,started_at) values (${lit(SCHOOL)},${lit(manifest.classroom)},${lit(uid)},${lit(owner)},now()-interval '14 days');`);
    sql.push(`insert into public.classroom_memberships(classroom_id,student_id) values (${lit(manifest.classroom)},${lit(uid)}) on conflict do nothing;`);
  });

  const made: { assignment: string; assess: string; qs: [string, number, number][] }[] = [];
  for (const [title, content, objective, questions] of LESSONS) {
    const lesson = randomUUID(), assignment = randomUUID(), obj = randomUUID(), assess = randomUUID();
    manifest.lessons.push(lesson); manifest.assessments.push(assess);
    sql.push(`insert into public.lessons(id,teacher_id,title,learning_objective,content) values (${lit(lesson)},${lit(owner)},${lit(title)},${lit(objective)},${lit(content)});`);
    sql.push(`insert into public.lesson_objectives(id,lesson_id,teacher_id,position,statement,source,approved) values (${lit(obj)},${lit(lesson)},${lit(owner)},0,${lit(objective)},'teacher',true);`);
    sql.push(`insert into public.lesson_assignments(id,lesson_id,classroom_id,due_at) values (${lit(assignment)},${lit(lesson)},${lit(manifest.classroom)},now()+interval '7 days');`);
    sql.push(`insert into public.assessments(id,lesson_id,teacher_id,title,kind,status,approved_at,published_at) values (${lit(assess)},${lit(lesson)},${lit(owner)},${lit(title)},'challenge','published',now(),now());`);
    const qs: [string, number, number][] = [];
    questions.forEach(([prompt, options, correct], i) => {
      const qid = randomUUID(); qs.push([qid, options.length, correct]);
      sql.push(`insert into public.questions(id,assessment_id,position,kind,prompt,options,objective_id) values (${lit(qid)},${lit(assess)},${i},'${options.length === 2 ? "true_false" : "multiple_choice"}',${lit(prompt)},array[${options.map(lit).join(",")}],${lit(obj)});`);
      sql.push(`insert into public.answer_keys(question_id,correct_index,explanation) values (${lit(qid)},${correct},'Look back at the lesson.');`);
    });
    made.push({ assignment, assess, qs });
  }
  sql.push("select set_config('nabta.school_enrollment','',true);");

  // Student work goes through the app's own functions, as each student.
  for (const [s, l, right] of WORK) {
    const uid = manifest.users[s], { assignment, assess, qs } = made[l];
    const answers = Object.fromEntries(qs.map(([qid, count, correct], i) => [qid, i < right ? correct : (correct + 1) % count]));
    sql.push(asUser(uid));
    sql.push(`select public.mark_lesson_studied(${lit(assignment)});`);
    sql.push(`select public.submit_challenge(${lit(assess)},${lit(JSON.stringify(answers))}::jsonb);`);
    sql.push("reset role;", svc);
  }
  sql.push("commit;");
  save();
  const file = `${OUT}/axis-cloud-seed.sql`;
  writeFileSync(file, sql.join("\n"));
  try {
    execFileSync(NODE, [CLI, "db", "query", "--remote", "--yes", "-f", file], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  } catch (error) {
    const text = String((error as { stderr?: string }).stderr ?? "");
    throw new Error(`The SQL part failed and was rolled back; the ${manifest.users.length} accounts remain (see ${MANIFEST}).\n${text.slice(0, 600)}`);
  }
  console.log(`class ${manifest.classroom}, ${manifest.lessons.length} lessons, ${WORK.length} results. Manifest: ${MANIFEST}`);
}
main().catch((error) => { console.log(String(error.message ?? error)); process.exit(1); });
