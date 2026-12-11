/* eslint-disable @typescript-eslint/no-require-imports -- Node check script loads the compiled CommonJS build */
/**
 * Checks for the fixed-rules objective fit (src/lib/ai/objective-fit.ts), item 12 of the
 * competition audit: a practice question that practises another operation than its
 * objective is caught even when the AI reviewer misses it (evaluation case N5).
 *
 *   node scripts/ai/check_objective_fit.cjs   (after the check build: tsc -p scripts/ai/tsconfig.check.json)
 *
 * The rule must also stay quiet where it cannot know: objectives without an operation,
 * questions without an operation, and questions that name the objective's own operation.
 */
const { offObjective } = require("../../.check-build/ai/objective-fit.js");

const failures = [];
let checks = 0;
const check = (condition, message) => { checks += 1; if (!condition) failures.push(message); };

const objective = (id, statement, skills = []) => ({ id, statement, skills });
const ADD = objective("add", "Add fractions with different denominators.");
const COMPARE = objective("cmp", "Compare fractions and order them from smallest to largest.");
const PLANTS = objective("plants", "Explain what a plant needs to make its own food.");
const ADD_AR = objective("add-ar", "يجمع الكسور ذات المقامات المختلفة.");
const MIXED = objective("mixed", "Add and subtract fractions with unlike denominators.");
const ALL = [ADD, COMPARE, PLANTS, ADD_AR, MIXED];
const q = (objectiveId, prompt) => ({ objectiveId, prompt, kind: "multiple_choice", options: ["a", "b"], correctIndex: 0, explanation: "", difficulty: "easy" });
const off = (objectiveId, prompt) => offObjective(q(objectiveId, prompt), ALL);

// The N5 case, word for word, and its neighbours from the same run.
check(off("add", "Which fraction is greater: 5/8 or 3/4?") !== null, "N5: a comparison question under an addition objective must be caught");
check(/compare/.test(off("add", "Which fraction is greater: 5/8 or 3/4?") || ""), "the reason must name the operation the question practises");
check(off("add", "What is 1/4 + 1/6?") === null, "an addition question under an addition objective is on its objective");
check(off("add", "What is 1/2 + 1/3?") === null, "the plus sign counts as addition");
check(off("add", "True or False: To add fractions, you add both the numerators and the denominators.") === null, "a rule or common mistake of the objective is on its objective");
check(off("add", "Find the sum of 2/5 and 1/3.") === null, "'sum' counts as addition");

// Other operations under an addition objective.
check(off("add", "What is 3/4 × 2/3?") !== null, "multiplication under an addition objective must be caught");
check(off("add", "Subtract 1/6 from 1/2.") !== null, "subtraction under an addition objective must be caught");
check(off("add", "Which is larger after adding: 1/2 + 1/4 or 2/3?") === null, "a question that names the objective's own operation stays, even if it also compares");

// The comparison objective accepts comparison questions and refuses addition-only ones.
check(off("cmp", "Order 1/2, 2/5 and 3/4 from smallest to largest.") === null, "an ordering question under a comparison objective is on its objective");
check(off("cmp", "What is 1/3 + 1/3?") !== null, "an addition-only question under a comparison objective must be caught");

// Objectives with two operations accept either.
check(off("mixed", "What is 5/6 − 1/3?") === null, "subtraction is on an add-and-subtract objective");
check(off("mixed", "What is 1/5 + 2/5?") === null, "addition is on an add-and-subtract objective");
check(off("mixed", "Which is smaller: 2/7 or 1/3?") !== null, "comparison is not on an add-and-subtract objective");

// Arabic objectives and questions.
check(off("add-ar", "أيهما أكبر: 5/8 أم 3/4؟") !== null, "Arabic: a comparison question under an addition objective must be caught");
check(off("add-ar", "ما ناتج جمع 1/4 و1/6؟") === null, "Arabic: an addition question under an addition objective is on its objective");
check(off("add-ar", "ما ناتج 1/2 + 1/3؟") === null, "Arabic: the plus sign counts as addition");

// Word problems: "in total" and "more than" name no operation (both refused live, Dec 2026).
const MULTIPLY = objective("mul", "Multiply whole numbers to solve problems.");
const SUBTRACT = objective("sub", "Subtract whole numbers.");
const offWord = (objectiveId, prompt) => offObjective(q(objectiveId, prompt), [MULTIPLY, SUBTRACT]);
check(offWord("mul", "If there are 4 baskets and each basket contains 5 apples, how many apples are there in total?") === null, "a multiplication word problem asking for the total is on a multiplication objective");
check(offWord("mul", "If you have 5 baskets and each basket contains 2 oranges, how many oranges do you have in total?") === null, "the second live case is on its objective too");
check(offWord("sub", "Sara has 12 pens. Ali has 5. How many more pens than Ali does Sara have?") === null, "'how many more than' is not a comparison question");
check(offWord("mul", "Subtract 7 from 15.") !== null, "a subtraction question under a multiplication objective is still caught");

// Where the rule cannot know, it says nothing.
check(off("plants", "Which gas do leaves take from the air?") === null, "an objective with no operation is never judged by the rule");
check(off("plants", "Which is larger, a leaf or a root?") === null, "words like 'larger' do not matter when the objective names no operation");
check(off("add", "Why do we need a common denominator?") === null, "a question that names no operation is left to the reviewer");
check(off("missing", "Which fraction is greater: 1/2 or 1/3?") === null, "an unknown objective id is left to the other checks");
check(offObjective(q("add", "Which is greater: 1/2 or 1/3?"), [objective("add", "Fractions", ["adding fractions"])]) !== null, "the objective's listed skills count too");

if (failures.length > 0) {
  console.error(`FAILED (${failures.length} of ${checks})`);
  for (const failure of failures) console.error(` - ${failure}`);
  process.exit(1);
}
console.log(`PASSED: ${checks} objective-fit checks (N5 comparison under addition, other operations, Arabic, mixed objectives, and silence where the rule cannot know)`);
