/* eslint-disable @typescript-eslint/no-require-imports -- Node check script loads the compiled CommonJS build */
/**
 * Phase 4 Task 2 — analysis provider privacy checks.
 *
 * Proves every provider-bound analysis payload is built from the sanitised
 * aggregate whitelist: no student names/ids, no correct indices, no option counts,
 * no answer-key-derived distractor text. Also checks all live payload attempts
 * (initial + repair), Mock determinism/zero-network and fail-closed behaviour.
 */
const { buildAnalysisFacts } = require("../../.check-build/learning/analysis.js");
const {
  AnalysisSanitisationError,
  analysisUserPrompt,
  factsForPrompt,
  sanitiseAnalysisFactsForProvider,
} = require("../../.check-build/ai/analysis.js");
const { createLiveLearningAnalyst } = require("../../.check-build/ai/analysis-live.js");
const { mockLearningAnalyst } = require("../../.check-build/ai/analysis-mock.js");

const failures = [];
const check = (condition, message) => { if (!condition) failures.push(message); };

const OBJ_A = "3f2504e0-4f89-41d3-9a0c-0305e82c3301";
const OBJ_B = "3f2504e0-4f89-41d3-9a0c-0305e82c3302";
const STUDENT_ONE = "student-id-sentinel-7f3a";
const STUDENT_TWO = "student-id-sentinel-9c2b";
const NAME_ONE = "PII-Student-Aisha-sentinel";
const NAME_TWO = "PII-Student-Omar-sentinel";
const CORRECT_OPTION = "CORRECT-KEY-SENTINEL";
const WRONG_OPTION = "WRONG-DISTRACTOR-SENTINEL";

const objectives = [
  { id: OBJ_A, statement: "Recognise equivalent fractions." },
  { id: OBJ_B, statement: "Simplify a fraction using a common factor." },
];
const questions = [
  { id: "q1", objectiveId: OBJ_A, options: [CORRECT_OPTION, "1/3", WRONG_OPTION, "2/5"], prompt: "Equivalent to 1/2?" },
  { id: "q2", objectiveId: OBJ_A, options: ["3/6", "1/4", "2/5", "4/6"], prompt: "Equivalent to 1/2 again?" },
];
const answers = [
  { questionId: "q1", objectiveId: OBJ_A, choiceIndex: 0, correctIndex: 0, isCorrect: true, options: questions[0].options, studentId: STUDENT_ONE, submittedAt: "" },
  { questionId: "q2", objectiveId: OBJ_A, choiceIndex: 2, correctIndex: 0, isCorrect: false, options: questions[1].options, studentId: STUDENT_ONE, submittedAt: "" },
  { questionId: "q1", objectiveId: OBJ_A, choiceIndex: 0, correctIndex: 0, isCorrect: true, options: questions[0].options, studentId: STUDENT_TWO, submittedAt: "" },
];
const facts = buildAnalysisFacts({
  classroom: { id: "class-1", name: "Grade 6 Maths" },
  lessons: [{ id: "lesson-1", title: "Fractions" }],
  objectives,
  questions,
  answers,
  students: [{ id: STUDENT_ONE, displayName: NAME_ONE }, { id: STUDENT_TWO, displayName: NAME_TWO }],
});

const forbidden = [NAME_ONE, NAME_TWO, STUDENT_ONE, STUDENT_TWO, CORRECT_OPTION, WRONG_OPTION, "correctIndex", "optionCounts", "topDistractor", "Students who answered", "correct option", "option counts"];
const scan = (label, value) => {
  const text = typeof value === "string" ? value : JSON.stringify(value);
  for (const marker of forbidden) check(!text.includes(marker), `${label} must not contain ${marker}`);
};

const prompt = factsForPrompt(facts);
scan("factsForPrompt", prompt);
check(prompt.includes("3 answers") && prompt.includes("2 student(s)"), "safe aggregate totals must be preserved");
check(prompt.includes("Recognise equivalent fractions.") && prompt.includes("Equivalent to 1/2?"), "objective/question context must be preserved");
check(prompt.includes("answered 3 times"), "per-objective aggregate attempts must be preserved");

const userPrompt = analysisUserPrompt(facts, [OBJ_A, OBJ_B]);
scan("analysisUserPrompt", userPrompt);
const sanitised = sanitiseAnalysisFactsForProvider(facts);
scan("sanitised facts", sanitised);
check(!Object.prototype.hasOwnProperty.call(sanitised, "students"), "sanitised payload must have no student collection");
check(!sanitised.questions.some((question) => "correctIndex" in question || "optionCounts" in question), "sanitised questions must have no key/option fields");
check(sanitised.totals.answers === 3 && sanitised.totals.studentsWithAnswers === 2, "sanitised totals must stay accurate");

const validObservations = {
  summary: "The class answered three questions across one objective.",
  observations: [{
    kind: "strength",
    objectiveId: OBJ_A,
    statement: "Equivalent fractions are secure for this class on this evidence.",
    evidence: "2 of 3 answers correct (67%) from 2 students.",
    confidence: "low",
  }],
  challengeItems: [],
  difficultyRecommendation: null,
  limitations: ["One assessment of one class."],
  insufficientEvidence: false,
};

(async () => {
  // Live provider path: initial attempt invalid -> repair attempt valid. Both payloads checked.
  const calls = [];
  const analyst = createLiveLearningAnalyst({
    id: "privacy-test",
    label: "Privacy test",
    model: "test",
    chat: async (system, user) => {
      calls.push({ system, user });
      return calls.length === 1 ? "{}" : JSON.stringify(validObservations);
    },
  });
  const run = await analyst.analyse(facts);
  check(run.repaired === true, "repair attempt must be exercised");
  check(calls.length === 2, "live path must make exactly initial + repair calls");
  for (const call of calls) {
    scan("live system prompt", call.system);
    scan("live user prompt", call.user);
  }

  // Mock remains deterministic and network-free.
  const originalFetch = globalThis.fetch;
  let networkCalls = 0;
  globalThis.fetch = async () => { networkCalls += 1; throw new Error("network forbidden"); };
  try {
    const first = await mockLearningAnalyst.analyse(facts);
    const second = await mockLearningAnalyst.analyse(facts);
    check(JSON.stringify(first.observations) === JSON.stringify(second.observations), "mock analysis must be deterministic");
    check(networkCalls === 0, "mock analysis must not use the network");
  } finally { globalThis.fetch = originalFetch; }

  // Fail closed on malformed facts instead of sending a raw fallback.
  for (const bad of [null, {}, { ...facts, objectives: null }, { ...facts, questions: undefined }, { ...facts, totals: null }]) {
    let failedClosed = false;
    try { factsForPrompt(bad); } catch (error) { failedClosed = error instanceof AnalysisSanitisationError; }
    check(failedClosed, "malformed facts must fail closed with AnalysisSanitisationError");
  }

  if (failures.length) {
    console.log("FAILED");
    for (const failure of failures) console.log(" -", failure);
    process.exit(1);
  }
  console.log("PASSED: analysis privacy (no student ids/names, no answer keys/options, safe aggregates, initial+repair payloads, mock deterministic/zero-network, fail-closed)");
})();
