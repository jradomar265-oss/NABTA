/* eslint-disable @typescript-eslint/no-require-imports -- compiled CommonJS integration check */
const path = require("path");
const Module = require("module");
const root = process.cwd();
const originalResolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, isMain, options) {
  if (request.startsWith("@/lib/")) request = path.join(root, ".check-build", request.slice(6));
  else if (request.startsWith("@/")) request = path.join(root, ".check-build", request.slice(2));
  return originalResolve.call(this, request, parent, isMain, options);
};
const { createClient } = require(path.join(root, "node_modules", "@supabase", "supabase-js"));
const { refreshStudentLearningRecommendations } = require(path.join(root, ".check-build", "server", "learning", "improvement.js"));

const required = [
  "NABTA_LOCAL_URL",
  "NABTA_LOCAL_ANON",
  "NABTA_STUDENT_JWT",
  "NABTA_STUDENT_ID",
  "NABTA_CLASSROOM_ID",
  "LEARNING_RECOMMENDATION_SIGNING_SECRET",
];
for (const name of required) {
  if (!process.env[name]) {
    console.log(`SKIPPED: ${name} is not configured for the integration fixture.`);
    process.exit(0);
  }
}

let checks = 0;
const failures = [];
function check(ok, message) {
  checks += 1;
  if (!ok) failures.push(message);
}
function safe(value, seen = new Set()) {
  if (value === null || typeof value !== "object") return true;
  if (seen.has(value)) return false;
  seen.add(value);
  if (Array.isArray(value)) return value.every((item) => safe(item, seen));
  for (const key of Object.keys(value)) {
    if (["correctIndex", "correct_index", "answerKey", "answer_key", "answersRaw", "evaluation", "teacherEvaluation"].includes(key)) return false;
    if (!safe(value[key], seen)) return false;
  }
  return true;
}

(async () => {
  const student = createClient(process.env.NABTA_LOCAL_URL, process.env.NABTA_LOCAL_ANON, {
    auth: { persistSession: false },
    global: { headers: { Authorization: `Bearer ${process.env.NABTA_STUDENT_JWT}` } },
  });
  const first = await refreshStudentLearningRecommendations({
    supabase: student,
    user: { id: process.env.NABTA_STUDENT_ID },
    classroomId: process.env.NABTA_CLASSROOM_ID,
  });
  check(Array.isArray(first), "service returns a recommendation array");
  check(first.length > 0, "trusted server workflow persists a recommendation");
  check(safe(first), "student-safe response contains no raw answers, keys or teacher evaluation data");
  check(first.every((item) => item.descriptiveOnly === true), "recommendations are explicitly descriptive");
  check(first.every((item) => item.limitations.length > 0), "recommendations include limitations");
  if (first.length > 0) {
    check(["active", "shown", "started"].includes(first[0].status), "saved recommendation has a valid active lifecycle status");
    check(typeof first[0].evidence.answers === "number" && typeof first[0].evidence.accuracy === "number", "response evidence is aggregate-only");
  }

  const second = await refreshStudentLearningRecommendations({
    supabase: student,
    user: { id: process.env.NABTA_STUDENT_ID },
    classroomId: process.env.NABTA_CLASSROOM_ID,
  });
  check(second.length === first.length, "repeated refresh is idempotent in count");
  check(JSON.stringify(first.map((item) => item.id)) === JSON.stringify(second.map((item) => item.id)), "repeated refresh preserves recommendation identities");

  if (process.env.NABTA_TEACHER_JWT && process.env.NABTA_TEACHER_ID) {
    const teacher = createClient(process.env.NABTA_LOCAL_URL, process.env.NABTA_LOCAL_ANON, {
      auth: { persistSession: false },
      global: { headers: { Authorization: `Bearer ${process.env.NABTA_TEACHER_JWT}` } },
    });
    let rejected = false;
    try {
      await refreshStudentLearningRecommendations({
        supabase: teacher,
        user: { id: process.env.NABTA_TEACHER_ID },
        classroomId: process.env.NABTA_CLASSROOM_ID,
      });
    } catch {
      rejected = true;
    }
    check(rejected, "teacher cannot use the student refresh workflow");
  }

  if (failures.length) {
    console.log("FAILED");
    for (const failure of failures) console.log(" -", failure);
    process.exit(1);
  }
  console.log(`PASSED: ${checks} learning-improvement service integration checks`);
  process.exit(0);
})().catch((error) => {
  console.log("FAILED: service integration");
  console.log(String(error && error.message));
  process.exit(1);
});
