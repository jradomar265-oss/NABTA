/* eslint-disable @typescript-eslint/no-require-imports -- Node check script loads the compiled CommonJS build */
/**
 * Phase 4 Task 3 — teacher-controlled difficulty integration checks.
 *
 * Verifies exact mix enforcement in the parser and Mock, and static contracts that
 * only a trusted classroom analysis + explicit confirmation can reach generation.
 */
const fs = require("node:fs");
const path = require("node:path");
const { directDifficulty } = require("../../.check-build/learning/difficulty-director.js");
const { parseChallenge } = require("../../.check-build/ai/challenge.js");
const { mockChallengeGenerator } = require("../../.check-build/ai/challenge-mock.js");

const root = path.join(__dirname, "..", "..");
const read = (relative) => fs.readFileSync(path.join(root, relative), "utf8");
const action = read("src/app/actions/assessments.ts");
const core = read("src/lib/server/ai-actions/assessments-core.ts");
const helper = read("src/lib/server/ai-actions/difficulty-context.ts");
const panel = read("src/features/teacher-classroom/components/difficulty-adaptation-panel.tsx");

const failures = [];
const check = (condition, message) => { if (!condition) failures.push(message); };

const OBJ_A = "3f2504e0-4f89-41d3-9a0c-0305e82c3301";
const OBJ_B = "3f2504e0-4f89-41d3-9a0c-0305e82c3302";
const allowed = [OBJ_A, OBJ_B];
const questions = [
  { prompt: "Which fraction is equivalent to 1/2?", kind: "multiple_choice", options: ["2/4", "1/3", "3/5", "2/5"], correctIndex: 0, explanation: "2/4 reduces to 1/2.", objectiveId: OBJ_A, difficulty: "easy" },
  { prompt: "Which fraction is equivalent to 3/4?", kind: "multiple_choice", options: ["6/8", "3/4", "2/3", "1/2"], correctIndex: 0, explanation: "6/8 reduces to 3/4.", objectiveId: OBJ_B, difficulty: "easy" },
  { prompt: "Simplify 6/8.", kind: "multiple_choice", options: ["3/4", "2/3", "6/8", "1/2"], correctIndex: 0, explanation: "Divide by 2.", objectiveId: OBJ_B, difficulty: "medium" },
  { prompt: "Compare 2/3 and 3/4.", kind: "multiple_choice", options: ["3/4", "2/3", "equal", "neither"], correctIndex: 0, explanation: "3/4 is greater.", objectiveId: OBJ_A, difficulty: "medium" },
];
const exactMix = { easy: 2, medium: 2, hard: 0 };
const coverage = { requireAllObjectives: true, requiredDifficultyMix: exactMix };

check(parseChallenge({ questions }, allowed, coverage).ok, "exact approved mix must be accepted");
const wrongMix = questions.map((question) => ({ ...question, difficulty: question.difficulty === "easy" ? "hard" : "easy" }));
check(!parseChallenge({ questions: wrongMix }, allowed, coverage).ok, "a different generated mix must be rejected");
check(!parseChallenge({ questions }, allowed, { requireAllObjectives: true, requiredDifficultyMix: { easy: 5, medium: 0, hard: 0 } }).ok, "a mix with the wrong total must be rejected");

const baseInput = {
  title: "Fractions",
  content: "Equivalent fractions have the same value even when numerators and denominators differ. To compare fractions, use a common denominator or compare to one half. Simplifying divides numerator and denominator by a common factor. Examples: 2/4 = 1/2 and 3/4 > 2/3.",
  objectives: [
    { id: OBJ_A, statement: "Recognise equivalent fractions.", skills: ["equivalent fractions"] },
    { id: OBJ_B, statement: "Compare fractions with unlike denominators.", skills: ["compare fractions"] },
  ],
};

(async () => {
  const mock = await mockChallengeGenerator.generate({ ...baseInput, requirements: { questionCount: 4, difficultyMix: exactMix } });
  const counts = { easy: 0, medium: 0, hard: 0 };
  for (const question of mock.challenge.questions) counts[question.difficulty] += 1;
  check(JSON.stringify(counts) === JSON.stringify(exactMix), `Mock must honor the exact approved mix, got ${JSON.stringify(counts)}`);

  const ordinary = await mockChallengeGenerator.generate({ ...baseInput, requirements: { questionCount: 4 } });
  check(ordinary.challenge.questions.every((question) => question.difficulty === "medium"), "ordinary Mock generation must remain unchanged (all medium)");

  const lowEvidence = directDifficulty({
    direction: "harder",
    reason: "Two objectives secure.",
    questionCount: 4,
    evidence: { studentsWithAnswers: 2, objectives: [{ objectiveId: OBJ_A, attempts: 2, studentsAttempted: 2 }] },
  });
  check(lowEvidence.ok === false, "insufficient evidence must refuse adaptation");

  // Action only carries a confirmed classroom + lesson; no client mix/direction/evidence.
  check(action.includes('formData.get("confirmDifficulty") === "true"'), "action must require explicit confirmation");
  check(action.includes("difficultyClassroomId"), "action must pass the trusted classroom id");
  check(!/name="(difficultyMix|direction|evidence)"/.test(panel), "panel must not submit client mix/direction/evidence");
  check(panel.includes('name="confirmDifficulty"') && panel.includes('name="classroomId"'), "panel must submit confirmation/classroom only");
  check(panel.includes("directDifficulty"), "panel must reuse the Director");
  // The panel text now comes from a catalogue, so the heading is its `proposedMix` key rather than English text.
  check(panel.includes("limitations") && (panel.includes("Proposed mix") || panel.includes("proposedMix")), "panel must show mix, evidence and limitations");

  // Core must load trusted evidence and only then pass an approved mix to generation.
  check(core.includes("loadTrustedDifficultyMix"), "core must load trusted evidence");
  check(core.includes("if (confirmDifficulty)"), "core must gate adaptation on explicit confirmation");
  check(core.includes("...(difficultyMix ? { difficultyMix } : {})"), "approved mix must reach generator requirements");
  check(helper.includes('.eq("teacher_id", userId)'), "evidence helper must constrain to the owning teacher");
  check(helper.includes('.eq("classroom_id", classroomId)') && helper.includes('.eq("lesson_id", lessonId)'), "evidence helper must verify classroom/lesson assignment");
  check(helper.includes("evidence_snapshot"), "evidence must come from the stored analysis snapshot");
  check(helper.includes("directDifficulty"), "evidence helper must reuse the Director");
  check(!helper.includes("students]") && !helper.includes("displayName"), "evidence helper must not read student records");

  // Existing protections must remain around the new path.
  check(core.includes("regenerationBlockReason") && core.indexOf("regenerationBlockReason") < core.indexOf("difficultyMix"), "regeneration guard must precede adaptation");
  check(core.includes("if (!outcome.ok)") && core.indexOf("if (!outcome.ok)") < core.indexOf("const run = outcome.run"), "generation failure must be handled before success persistence");

  if (failures.length) {
    console.log("FAILED");
    for (const failure of failures) console.log(" -", failure);
    process.exit(1);
  }
  console.log("PASSED: difficulty integration (trusted evidence, confirmation, approved mix in parser/Mock, insufficient evidence refusal, protections, no client mix)");
})();
