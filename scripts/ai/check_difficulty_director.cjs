/* eslint-disable @typescript-eslint/no-require-imports -- Node check script loads the compiled CommonJS build */
/**
 * Phase 4 — deterministic Difficulty Director checks.
 *
 *   node scripts/ai/check_difficulty_director.cjs
 */
const {
  MIN_ANSWERS_PER_OBJECTIVE,
  MIN_STUDENTS,
  MAX_QUESTIONS,
  directDifficulty,
} = require("../../.check-build/learning/difficulty-director.js");

const failures = [];
const check = (condition, message) => { if (!condition) failures.push(message); };

const evidence = {
  studentsWithAnswers: 3,
  objectives: [
    { objectiveId: "3f2504e0-4f89-41d3-9a0c-0305e82c3301", attempts: 5, studentsAttempted: 3 },
    { objectiveId: "3f2504e0-4f89-41d3-9a0c-0305e82c3302", attempts: 4, studentsAttempted: 2 },
  ],
};
const base = { direction: "easier", reason: "Two objectives were secure on this assessment.", questionCount: 4, evidence };
const total = (mix) => mix.easy + mix.medium + mix.hard;

// All directions, exact expected mixes at 4 questions.
const easier = directDifficulty(base);
const keep = directDifficulty({ ...base, direction: "keep" });
const harder = directDifficulty({ ...base, direction: "harder" });
check(easier.ok && JSON.stringify(easier.mix) === JSON.stringify({ easy: 3, medium: 1, hard: 0 }), "easier mix must be deterministic");
check(keep.ok && JSON.stringify(keep.mix) === JSON.stringify({ easy: 1, medium: 2, hard: 1 }), "keep mix must be deterministic");
check(harder.ok && JSON.stringify(harder.mix) === JSON.stringify({ easy: 1, medium: 1, hard: 2 }), "harder mix must be deterministic");
check(easier.ok && easier.requiresTeacherApproval === true && easier.applied === false, "director must require teacher approval and never self-apply");
check(easier.ok && easier.reason.length > 0 && easier.evidence.objectives.length === 2, "result must include direction reason and evidence counts");
check(easier.ok && easier.limitations.some((line) => /individual student/i.test(line)), "result must state class-level scope");

// Every direction and every allowed question count totals exactly.
for (const direction of ["easier", "keep", "harder"]) {
  for (let count = 1; count <= MAX_QUESTIONS; count += 1) {
    const result = directDifficulty({ ...base, direction, questionCount: count });
    check(result.ok && total(result.mix) === count, `${direction} mix at ${count} questions must sum exactly`);
    check(result.ok && [result.mix.easy, result.mix.medium, result.mix.hard].every((n) => Number.isInteger(n) && n >= 0), `${direction} mix at ${count} must be non-negative integers`);
  }
}
check(directDifficulty({ ...base, questionCount: 1 }).mix.easy === 1, "one easier question must be easy");
check(directDifficulty({ ...base, direction: "harder", questionCount: 1 }).mix.hard === 1, "one harder question must be hard");
check(directDifficulty({ ...base, direction: "keep", questionCount: 1 }).mix.medium === 1, "one keep question must be medium");

// Minimum evidence and invalid inputs refuse.
const invalidCases = [
  [{ ...base, evidence: { ...evidence, studentsWithAnswers: MIN_STUDENTS - 1 } }, "too few students"],
  [{ ...base, evidence: { ...evidence, objectives: [] } }, "no objectives"],
  [{ ...base, evidence: { ...evidence, objectives: [{ ...evidence.objectives[0], attempts: MIN_ANSWERS_PER_OBJECTIVE - 1 }] } }, "too few objective answers"],
  [{ ...base, evidence: { ...evidence, objectives: [{ ...evidence.objectives[0], studentsAttempted: MIN_STUDENTS - 1 }] } }, "too few objective students"],
  [{ ...base, evidence: { ...evidence, objectives: [{ ...evidence.objectives[0], studentsAttempted: 99 }] } }, "students > attempts"],
  [{ ...base, evidence: { studentsWithAnswers: 3, objectives: [{ ...evidence.objectives[0], attempts: 2.5 }] } }, "non-integer attempts"],
  [{ ...base, evidence: { ...evidence, objectives: [{ ...evidence.objectives[0], studentsAttempted: 4 }] } }, "objective students exceed class total"],
  [{ ...base, questionCount: 0 }, "zero questions"],
  [{ ...base, questionCount: MAX_QUESTIONS + 1 }, "too many questions"],
  [{ ...base, questionCount: 2.5 }, "fractional questions"],
  [{ ...base, direction: "impossible" }, "unknown direction"],
  [{ ...base, reason: "   " }, "empty reason"],
  [{ ...base, evidence: null }, "missing evidence"],
];
for (const [input, label] of invalidCases) {
  const result = directDifficulty(input);
  check(result.ok === false && result.reason.length > 0, `${label} must be refused with a reason`);
}

// Determinism and no forbidden data/network.
check(JSON.stringify(directDifficulty(base)) === JSON.stringify(directDifficulty(base)), "repeated calls must be identical");
const forbiddenKey = /(studentId|studentIds|studentName|displayName|correctIndex|answerKey|answers?Key|xp|mastery)/i;
const walk = (value, path) => {
  if (Array.isArray(value)) return value.forEach((item, index) => walk(item, `${path}[${index}]`));
  if (value && typeof value === "object") {
    for (const [key, child] of Object.entries(value)) {
      check(!forbiddenKey.test(key), `result must not expose ${path}.${key}`);
      walk(child, `${path}.${key}`);
    }
  }
};
walk(easier, "result");

const originalFetch = globalThis.fetch;
let networkCalls = 0;
globalThis.fetch = async () => { networkCalls += 1; throw new Error("network forbidden"); };
try {
  directDifficulty(base);
  directDifficulty({ ...base, direction: "harder", questionCount: 8 });
  check(networkCalls === 0, "director must make zero network calls");
} finally { globalThis.fetch = originalFetch; }

if (failures.length) {
  console.log("FAILED");
  for (const failure of failures) console.log(" -", failure);
  process.exit(1);
}
console.log("PASSED: difficulty director (all directions, deterministic integer mixes, exact totals, minimum evidence, invalid inputs, no student/answer-key/XP fields, zero network)");
