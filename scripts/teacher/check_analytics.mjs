/**
 * Pure assertions for the teacher analytics aggregation.
 *
 * These mirror the real fixture data (Science / Fractions / the Food chains
 * intervention) so a regression in the arithmetic is caught before it reaches the
 * dashboard. Run with: npm run check:analytics
 */

import {
  SUPPORT_CLASSIFICATION,
  accuracyPercent,
  activityBuckets,
  challengeCompletion,
  challengeOpportunities,
  classifySupport,
  evidenceStateFor,
  objectivePerformance,
  pairIntervention,
  sideEvidence,
  studentInsights,
} from "../../src/lib/teacher/analytics.ts";

let pass = 0;
const failures = [];

function check(id, description, fn) {
  try {
    fn();
    pass += 1;
    console.log(`  ✓ ${id}  ${description}`);
  } catch (error) {
    failures.push(`${id} ${description}: ${error.message}`);
    console.log(`  ✗ ${id}  ${description} — ${error.message}`);
  }
}

function eq(actual, expected, label) {
  if (actual !== expected) throw new Error(`${label ?? "value"}: expected ${expected}, got ${actual}`);
}

function ok(condition, message) {
  if (!condition) throw new Error(message);
}

/* ------------------------------------------------------------------ fixtures */

const SCIENCE = "class-science";
const FRACTIONS = "class-fractions";

const members = [
  { classroomId: SCIENCE, studentId: "stu-a" },
  { classroomId: SCIENCE, studentId: "stu-b" },
  { classroomId: FRACTIONS, studentId: "stu-a" }, // in both classrooms
];

const assignments = [
  { classroomId: SCIENCE, lessonId: "lesson-food" },
  { classroomId: FRACTIONS, lessonId: "lesson-fractions" },
];

const assessments = [
  { id: "asm-food-challenge", lessonId: "lesson-food", kind: "challenge", status: "published" },
  { id: "asm-food-practice", lessonId: "lesson-food", kind: "practice", status: "published" },
  { id: "asm-food-followup", lessonId: "lesson-food", kind: "follow_up", status: "published" },
  { id: "asm-frac-challenge", lessonId: "lesson-fractions", kind: "challenge", status: "published" },
  { id: "asm-food-draft", lessonId: "lesson-food", kind: "challenge", status: "draft" },
];

const submissions = [
  { studentId: "stu-a", assessmentId: "asm-frac-challenge", score: 5, total: 5, submittedAt: "2026-11-02T10:00:00Z" },
  { studentId: "stu-a", assessmentId: "asm-food-challenge", score: 3, total: 4, submittedAt: "2026-11-02T11:00:00Z" },
  { studentId: "stu-b", assessmentId: "asm-food-challenge", score: 2, total: 4, submittedAt: "2026-11-02T12:00:00Z" },
  { studentId: "stu-a", assessmentId: "asm-food-practice", score: 2, total: 2, submittedAt: "2026-11-03T09:00:00Z" },
  { studentId: "stu-a", assessmentId: "asm-food-followup", score: 2, total: 2, submittedAt: "2026-11-03T10:00:00Z" },
];

/* ------------------------------------------------------------------- tests */

console.log("CHALLENGE COMPLETION");

check("C-01", "Science challenge completion is 2/2 = 100%", () => {
  const pairs = challengeOpportunities({ kind: "classroom", id: SCIENCE }, members, assignments, assessments);
  const result = challengeCompletion(pairs, submissions);
  eq(result.denominator, 2, "denominator");
  eq(result.numerator, 2, "numerator");
  eq(result.percent, 100, "percent");
});

check("C-02", "Fractions challenge completion is 1/1 = 100%", () => {
  const pairs = challengeOpportunities({ kind: "classroom", id: FRACTIONS }, members, assignments, assessments);
  const result = challengeCompletion(pairs, submissions);
  eq(result.denominator, 1, "denominator");
  eq(result.numerator, 1, "numerator");
  eq(result.percent, 100, "percent");
});

check("C-03", "All classrooms challenge completion is 3/3 = 100%", () => {
  const pairs = challengeOpportunities({ kind: "all" }, members, assignments, assessments);
  const result = challengeCompletion(pairs, submissions);
  eq(result.denominator, 3, "denominator");
  eq(result.numerator, 3, "numerator");
  eq(result.percent, 100, "percent");
});

check("C-04", "Practice and follow-up submissions never count toward challenge completion", () => {
  const pairs = challengeOpportunities({ kind: "all" }, members, assignments, assessments);
  const withExtras = challengeCompletion(pairs, [
    ...submissions,
    { studentId: "stu-b", assessmentId: "asm-food-practice", score: 2, total: 2, submittedAt: "2026-11-03T11:00:00Z" },
  ]);
  eq(withExtras.numerator, 3, "numerator unchanged");
  eq(withExtras.denominator, 3, "denominator unchanged");
});

check("C-05", "A draft challenge is not an opportunity", () => {
  const pairs = challengeOpportunities({ kind: "classroom", id: SCIENCE }, members, assignments, assessments);
  ok(![...pairs].some((key) => key.includes("asm-food-draft")), "draft assessment leaked into opportunities");
});

check("C-06", "Duplicate classroom assignment does not double count a pair", () => {
  const shared = [
    { classroomId: SCIENCE, lessonId: "lesson-food" },
    { classroomId: FRACTIONS, lessonId: "lesson-food" }, // same lesson in both classrooms
  ];
  // stu-a belongs to both classrooms; stu-b only to Science.
  const pairs = challengeOpportunities({ kind: "all" }, members, shared, assessments);
  eq(pairs.size, 2, "pair count");
  const result = challengeCompletion(pairs, submissions);
  eq(result.denominator, 2, "denominator");
  eq(result.numerator, 2, "numerator");
  eq(result.percent, 100, "percent");
});

check("C-07", "Zero eligible opportunities yields null, never 0%", () => {
  const result = challengeCompletion(new Set(), submissions);
  eq(result.denominator, 0, "denominator");
  eq(result.percent, null, "percent");
});

check("C-08", "A submission outside the opportunity set is ignored", () => {
  const pairs = challengeOpportunities({ kind: "classroom", id: FRACTIONS }, members, assignments, assessments);
  const result = challengeCompletion(pairs, [
    { studentId: "stu-a", assessmentId: "asm-food-challenge", score: 4, total: 4, submittedAt: "2026-11-02T10:00:00Z" },
  ]);
  eq(result.numerator, 0, "numerator");
  eq(result.percent, 0, "percent");
});

console.log("\nSUPPORT CLASSIFICATION");

check("S-01", "Fewer than three answers is never classified", () => {
  eq(classifySupport(0, 0), "insufficient", "zero answers");
  eq(classifySupport(2, 0), "insufficient", "two answers");
});

check("S-02", "Three answers below 60% needs support", () => {
  eq(classifySupport(3, 1), "needs-support", "33%");
  eq(classifySupport(4, 2), "needs-support", "50%");
});

check("S-03", "Exactly 60% is not flagged (boundary inclusive)", () => {
  eq(classifySupport(5, 3), "no-flag", "60%");
  eq(classifySupport(3, 3), "no-flag", "100%");
});

check("S-04", "Thresholds live in one exported constant", () => {
  eq(SUPPORT_CLASSIFICATION.minAnswers, 3, "minAnswers");
  eq(SUPPORT_CLASSIFICATION.accuracyBelow, 0.6, "accuracyBelow");
});

check("S-05", "Accuracy helper returns null without evidence", () => {
  eq(accuracyPercent(0, 0), null, "no evidence");
  eq(accuracyPercent(1, 3), 33.3, "rounded percent");
});

check("S-06", "Evidence states", () => {
  eq(evidenceStateFor(0), "none", "none");
  eq(evidenceStateFor(1), "insufficient", "1");
  eq(evidenceStateFor(2), "insufficient", "2");
  eq(evidenceStateFor(3), "usable", "3");
});

console.log("\nOBJECTIVES AND STUDENTS");

const classroomsById = new Map([
  [SCIENCE, "Science"],
  [FRACTIONS, "Fractions"],
]);
const lessonsById = new Map([
  ["lesson-food", "Food chains"],
  ["lesson-fractions", "Fractions"],
]);

check("O-01", "Objectives with zero answers are kept, not dropped", () => {
  const rows = objectivePerformance(
    { kind: "all" },
    [
      { id: "obj-a", lessonId: "lesson-food", statement: "Explain energy flow" },
      { id: "obj-b", lessonId: "lesson-food", statement: "Identify producers" },
    ],
    assignments,
    classroomsById,
    lessonsById,
    new Map([["obj-a", { answers: 4, correct: 3 }]]),
  );
  eq(rows.length, 2, "row count");
  const b = rows.find((row) => row.objectiveId === "obj-b");
  eq(b.state, "none", "state");
  eq(b.accuracy, null, "accuracy");
});

check("O-02", "Insufficient evidence is not rendered as 0%", () => {
  const rows = objectivePerformance(
    { kind: "all" },
    [{ id: "obj-c", lessonId: "lesson-food", statement: "Trace a food web" }],
    assignments,
    classroomsById,
    lessonsById,
    new Map([["obj-c", { answers: 2, correct: 0 }]]),
  );
  eq(rows[0].state, "insufficient", "state");
  eq(rows[0].accuracy, null, "accuracy");
});

check("O-03", "Similar wording with different ids stays two rows", () => {
  const rows = objectivePerformance(
    { kind: "all" },
    [
      { id: "obj-1", lessonId: "lesson-food", statement: "Explain energy flow" },
      { id: "obj-2", lessonId: "lesson-fractions", statement: "Explain energy flow" },
    ],
    assignments,
    classroomsById,
    lessonsById,
    new Map(),
  );
  eq(rows.length, 2, "row count");
});

check("O-04", "Classroom attribution is attached to each objective row", () => {
  const rows = objectivePerformance(
    { kind: "all" },
    [{ id: "obj-a", lessonId: "lesson-food", statement: "Explain energy flow" }],
    assignments,
    classroomsById,
    lessonsById,
    new Map(),
  );
  eq(rows[0].classroomNames.join(","), "Science", "classroom");
  eq(rows[0].lessonTitle, "Food chains", "lesson");
});

check("ST-01", "Student in two classrooms is one row with both names", () => {
  const rows = studentInsights(
    { kind: "all" },
    members,
    classroomsById,
    new Map([["stu-a", "Amina"]]),
    new Map([["stu-a", { answers: 4, correct: 4, lastActivity: "2026-11-03T10:00:00Z" }]]),
  );
  eq(rows.length, 2, "row count");
  const a = rows.find((row) => row.studentId === "stu-a");
  eq(a.classroomNames.sort().join(","), "Fractions,Science", "classrooms");
  eq(a.state, "no-flag", "state");
});

check("ST-02", "A student with insufficient answers carries no percentage", () => {
  const rows = studentInsights(
    { kind: "all" },
    members,
    classroomsById,
    new Map([["stu-b", "Bilal"]]),
    new Map([["stu-b", { answers: 2, correct: 0, lastActivity: null }]]),
  );
  const b = rows.find((row) => row.studentId === "stu-b");
  eq(b.state, "insufficient", "state");
  eq(b.accuracy, null, "accuracy");
});

console.log("\nACTIVITY");

check("A-01", "Activity buckets count studies and submissions per day", () => {
  const now = new Date("2026-11-04T12:00:00Z");
  const days = activityBuckets(
    [
      { at: "2026-11-02T10:00:00Z", type: "submission" },
      { at: "2026-11-02T11:00:00Z", type: "submission" },
      { at: "2026-11-02T12:00:00Z", type: "study" },
      { at: "2026-11-03T10:00:00Z", type: "submission" },
    ],
    "all",
    now,
  );
  eq(days.length, 2, "days");
  eq(days[0].date, "2026-11-02", "first day");
  eq(days[0].submissions, 2, "submissions");
  eq(days[0].studies, 1, "studies");
});

check("A-02", "A 7-day range excludes older events", () => {
  const now = new Date("2026-11-10T12:00:00Z");
  const days = activityBuckets(
    [
      { at: "2026-11-02T10:00:00Z", type: "submission" },
      { at: "2026-11-09T10:00:00Z", type: "submission" },
    ],
    "7",
    now,
  );
  eq(days.length, 1, "days");
  eq(days[0].date, "2026-11-09", "date");
});

console.log("\nINTERVENTIONS");

const interventionAssessments = [
  { id: "asm-food-challenge", lessonId: "lesson-food", kind: "challenge", status: "published" },
  { id: "asm-food-practice", lessonId: "lesson-food", kind: "practice", status: "published" },
  { id: "asm-food-followup", lessonId: "lesson-food", kind: "follow_up", status: "published" },
];

const intervention = {
  id: "int-1",
  classroomId: SCIENCE,
  lessonId: "lesson-food",
  objectiveId: "obj-a",
  title: "Practice: energy flow",
  status: "assigned",
  practiceAssessmentId: "asm-food-practice",
  followUpAssessmentId: "asm-food-followup",
};

check("I-01", "Baseline is selected explicitly by kind = challenge", () => {
  const pairing = pairIntervention(intervention, interventionAssessments);
  ok(pairing.ok, "expected a pairing");
  eq(pairing.baselineAssessmentId, "asm-food-challenge", "baseline");
  eq(pairing.practiceAssessmentId, "asm-food-practice", "practice");
  eq(pairing.followUpAssessmentId, "asm-food-followup", "follow-up");
});

check("I-02", "No challenge for the lesson means Baseline unavailable", () => {
  const pairing = pairIntervention(intervention, [
    { id: "asm-food-practice", lessonId: "lesson-food", kind: "practice", status: "published" },
  ]);
  eq(pairing.ok, false, "ok");
  ok(/Baseline unavailable/.test(pairing.reason), "reason");
});

check("I-03", "Missing target objective means nothing to compare", () => {
  const pairing = pairIntervention({ ...intervention, objectiveId: null }, interventionAssessments);
  eq(pairing.ok, false, "ok");
});

check("I-04", "A missing linked practice assessment is reported, not ignored", () => {
  const pairing = pairIntervention({ ...intervention, practiceAssessmentId: "gone" }, interventionAssessments);
  eq(pairing.ok, false, "ok");
});

check("I-05", "Side evidence is restricted to the intervention objective", () => {
  const questionObjective = new Map([
    ["q1", "obj-a"],
    ["q2", "obj-a"],
    ["q3", "obj-other"],
  ]);
  const questionIds = new Set(["q1", "q2", "q3"]);
  const answers = [
    { questionId: "q1", isCorrect: true },
    { questionId: "q2", isCorrect: false },
    { questionId: "q3", isCorrect: true },
  ];
  const evidence = sideEvidence(questionObjective, answers, questionIds, "obj-a");
  eq(evidence.attempts, 2, "attempts");
  eq(evidence.correct, 1, "correct");
});

check("I-06", "Answers for deleted questions are dropped, not counted", () => {
  const questionObjective = new Map([["q1", "obj-a"]]);
  const answers = [
    { questionId: "q1", isCorrect: true },
    { questionId: "q-deleted", isCorrect: true },
  ];
  const evidence = sideEvidence(questionObjective, answers, new Set(["q1"]), "obj-a");
  eq(evidence.attempts, 1, "attempts");
});

console.log(`\nANALYTICS  PASS ${pass}  FAIL ${failures.length}`);
if (failures.length > 0) {
  for (const failure of failures) console.log(`  FAIL ${failure}`);
  process.exit(1);
}
