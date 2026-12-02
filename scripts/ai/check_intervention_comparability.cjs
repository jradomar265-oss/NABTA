/* eslint-disable @typescript-eslint/no-require-imports -- compiled CommonJS check */
const { checkComparability } = require("../../.check-build/learning/comparability.js");
const { checkCompatibility } = require("../../.check-build/learning/compare.js");

let checks = 0;
const failures = [];
function check(ok, message) { checks += 1; if (!ok) failures.push(message); }

function q(index, overrides = {}) {
  return {
    id: `q-${index}`,
    objectiveId: "objective-a",
    kind: "multiple_choice",
    prompt: `Distinct prompt number ${index} about fractions`,
    difficulty: "medium",
    ...overrides,
  };
}
const baseline = [q(1), q(2), q(3), q(4)];
const match = [q(11), q(12), q(13), q(14)];

let result = checkComparability(baseline, match);
check(result.comparable === true, "matching pair must be comparable");
check(result.limitations.length === 1, "comparability must always show the limitation");

result = checkComparability(baseline, [q(11), q(12), q(13), q(14), q(15), q(16)]);
check(!result.comparable && result.mismatches.some((m) => m.area === "count"), "question count drift must be incomparable");

result = checkComparability(baseline, [q(11, { kind: "true_false" }), q(12, { kind: "true_false" }), q(13), q(14)]);
check(!result.comparable && result.mismatches.some((m) => m.area === "kinds"), "question type drift must be incomparable");

result = checkComparability(baseline, [q(11, { objectiveId: "objective-b" }), q(12), q(13), q(14)]);
check(!result.comparable && result.mismatches.some((m) => m.area === "objectives"), "objective drift must be incomparable");

result = checkComparability(baseline, [q(11, { difficulty: "easy" }), q(12, { difficulty: "easy" }), q(13, { difficulty: "easy" }), q(14, { difficulty: "easy" })]);
check(!result.comparable && result.mismatches.some((m) => m.area === "difficulty"), "difficulty drift must be incomparable");

result = checkComparability(baseline, [q(1), q(12), q(13), q(14)]);
check(!result.comparable && result.mismatches.some((m) => m.area === "distinctness"), "identical question must be incomparable as a fresh check");

result = checkComparability([], match);
check(!result.comparable, "missing baseline questions must be incomparable");
check(checkCompatibility("challenge", "follow_up").compatible === true, "challenge vs follow-up is compatible");
check(checkCompatibility("practice", "follow_up").compatible === false, "practice vs follow-up is not a compatible pair");
check(checkCompatibility("challenge", "challenge").compatible === false, "same kind is not comparable");

if (failures.length) {
  console.log("FAILED");
  for (const failure of failures) console.log(" -", failure);
  process.exit(1);
}
console.log(`PASSED: ${checks} intervention comparability checks (count/type/objective/difficulty/distinctness and pairwise rules)`);
