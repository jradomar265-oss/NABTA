// Individual plans, phase A: the diagnostic challenge generator, with a fake model (no network).
import { parseChallenge } from "../../src/lib/ai/challenge";
import { createHttpChallengeGenerator } from "../../src/lib/ai/challenge-http";

const A = "11111111-1111-4111-8111-111111111111", B = "22222222-2222-4222-8222-222222222222";
const note = "Thinks the plant takes in oxygen to make food.";
const q = (objectiveId: string, n: number, difficulty: "easy" | "medium" | "hard") => ({
  prompt: `Question ${objectiveId.slice(0, 1)}-${n}: which gas does a leaf take in to make sugar?`,
  kind: "multiple_choice",
  explanation: "Leaves take in carbon dioxide and use light to make sugar.",
  options: ["Carbon dioxide", `Oxygen ${n}`, `Nitrogen ${n}`],
  correctIndex: 0,
  objectiveId,
  difficulty,
  misconceptions: ["", note, "Thinks any gas in the air feeds the plant."],
});
const full = { questions: [q(A, 1, "easy"), q(A, 2, "medium"), q(A, 3, "hard"), q(B, 4, "easy"), q(B, 5, "medium"), q(B, 6, "hard")] };

let passed = 0, failed = 0;
const check = (name: string, ok: boolean, detail = "") => { if (ok) passed++; else failed++; console.log(`${ok ? "PASS" : "FAIL"}  ${name}  ${ok ? "" : detail}`); };

async function main() {
  check("3 per objective with notes is accepted", parseChallenge(full, [A, B], { requireAllObjectives: true, minPerObjective: 3 }).ok);
  const thin = parseChallenge({ questions: full.questions.slice(0, 5) }, [A, B], { minPerObjective: 3 });
  check("an objective with 2 questions is refused", !thin.ok && /needs 3 questions/.test(thin.reason), JSON.stringify(thin));
  const misaligned = parseChallenge({ questions: [{ ...q(A, 1, "easy"), misconceptions: ["", note] }] }, [A]);
  check("notes that do not match the options are refused", !misaligned.ok);
  const correctNoted = parseChallenge({ questions: [{ ...q(A, 1, "easy"), misconceptions: [note, note, note] }] }, [A]);
  check("a note on the correct option is refused", !correctNoted.ok);
  const noNotes = parseChallenge({ questions: [{ ...q(A, 1, "easy"), misconceptions: undefined }] }, [A]);
  check("questions without notes are still accepted", noNotes.ok);

  // Through the generator: the first answer is short, the second is complete.
  const answers = [JSON.stringify({ questions: full.questions.slice(0, 4) }), JSON.stringify(full)];
  const prompts: string[] = [];
  const generator = createHttpChallengeGenerator({
    baseUrl: "http://fake", apiKey: "fake", model: "fake",
    complete: async (_config, messages) => { prompts.push(messages.map((m) => m.content).join("\n")); return answers.shift() ?? JSON.stringify(full); },
  });
  const run = await generator.generate({
    title: "How plants make food", content: "Plants take in carbon dioxide and water and use sunlight to make sugar. ".repeat(4),
    objectives: [{ id: A, statement: "Name what a plant takes in.", skills: [] }, { id: B, statement: "Explain where it happens.", skills: [] }],
    requirements: { questionCount: 6, perObjective: 3 },
  });
  check("the diagnostic asks for 3 questions per objective", /exactly 3 questions for every approved objective/.test(prompts[0] ?? ""));
  check("the prompt asks for a note on each wrong option", /misconceptions/.test(prompts[0] ?? ""));
  check("a short answer is retried, then 6 questions come back", run.challenge.questions.length === 6 && run.repaired, String(run.challenge.questions.length));
  const aligned = run.challenge.questions.every((question) =>
    question.misconceptions?.[question.correctIndex] === "" &&
    question.options.every((option, index) => option === "Carbon dioxide" ? question.misconceptions?.[index] === "" : question.misconceptions?.[index] !== ""));
  check("after shuffling, each note stays with its option", aligned, JSON.stringify(run.challenge.questions[0]));
  const oxygen = run.challenge.questions.find((question) => question.options.some((option) => option.startsWith("Oxygen")))!;
  check("the oxygen option keeps the oxygen note", oxygen.misconceptions?.[oxygen.options.findIndex((option) => option.startsWith("Oxygen"))] === note);

  console.log(`\n${passed}/${passed + failed} passed`);
  process.exit(failed ? 1 : 0);
}
main();
