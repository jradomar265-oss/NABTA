/* eslint-disable @typescript-eslint/no-require-imports -- compiled CommonJS check */
const { buildInterventionPlan, parseInterventionPlan, planRevision } = require("../../.check-build/learning/intervention-plan.js");

let checks = 0;
const failures = [];
function check(condition, message) {
  checks += 1;
  if (!condition) failures.push(message);
}

const base = {
  classroomId: "7e000000-0000-4000-8000-000000000010",
  lessonId: "7e000000-0000-4000-8000-000000000021",
  objectiveId: "7e000000-0000-4000-8000-000000000031",
  objectiveStatement: "Compare fractions with unlike denominators.",
  scope: "class",
  studentId: null,
  analysisId: null,
  classStudentsWithAnswers: 0,
  objectiveAttempts: 0,
  objectiveStudentsAttempted: 0,
  insufficientEvidence: true,
  limitations: ["Thin evidence: treat this as a hypothesis."],
  practiceQuestionCount: 5,
  practiceDifficultyMix: { easy: 2, medium: 2, hard: 1 },
  followUpQuestionCount: 5,
  followUpDifficultyMix: { easy: 2, medium: 2, hard: 1 },
  rationale: "Teacher-reviewed proposal.",
};

const classPlan = buildInterventionPlan(base);
check(classPlan.version === "v1", "plan version must be v1");
check(classPlan.target.scope === "class" && classPlan.target.studentId === null, "class plan must not target a student");
check(classPlan.evidence.insufficientEvidence === true, "insufficient evidence must be preserved");
check(classPlan.evidence.limitations.length === 1, "limitations must be preserved");
check(classPlan.practice.questionCount === 5 && classPlan.followUp.questionCount === 5, "activity counts must be preserved");
check(planRevision(classPlan) === "v1:5:5", "review revision must describe plan/activity shape");
check(parseInterventionPlan(classPlan) !== null, "valid plan must parse");

const studentPlan = buildInterventionPlan({ ...base, scope: "student", studentId: "7e000000-0000-4000-8000-000000000002" });
check(studentPlan.target.scope === "student" && studentPlan.target.studentId !== null, "student plan must target a student");
check(parseInterventionPlan({ ...classPlan, version: "v2" }) === null, "unknown plan versions must not parse");
check(parseInterventionPlan({ ...classPlan, target: { ...classPlan.target, scope: "invalid" } }) === null, "invalid scope must not parse");
check(parseInterventionPlan({ ...classPlan, evidence: { ...classPlan.evidence, objectiveAttempts: -1 } }) === null, "negative evidence counts must not parse");
check(parseInterventionPlan(null) === null, "null plan must not parse");

if (failures.length) {
  console.log("FAILED");
  for (const failure of failures) console.log(" -", failure);
  process.exit(1);
}
console.log(`PASSED: ${checks} intervention-plan checks (contract, scope, evidence limitations, revision, rejection)`);
