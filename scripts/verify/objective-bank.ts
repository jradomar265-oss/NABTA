// Individual plans, phase B: the practice bank generator, with a fake model (no network).
import { createBankGenerator, parseBank, resolveBankGenerator } from "../../src/lib/ai/objective-bank";
import { fakeBank } from "./fake-bank.mjs";

const MISTAKE = "Thinks a plant gets its food from the soil through its roots.";
const input = {
  lessonTitle: "How plants make food",
  lessonContent: "Photosynthesis lets a plant turn sunlight, water and carbon dioxide into sugar and oxygen. It happens in the leaves.",
  objective: { id: "11111111-1111-4111-8111-111111111111", statement: "Explain what a plant needs to make its own food." },
  misconceptions: [MISTAKE],
  avoidPrompts: ["Which gas does a plant take in to make food?"],
};

let passed = 0, failed = 0;
const check = (name: string, ok: boolean, detail = "") => { if (ok) passed++; else failed++; console.log(`${ok ? "PASS" : "FAIL"}  ${name}  ${ok ? "" : detail}`); };

async function main() {
  const good = parseBank(fakeBank([MISTAKE]), input);
  check("a complete bank is accepted", good.ok, JSON.stringify(good).slice(0, 200));

  const short = parseBank(fakeBank([MISTAKE], { practice: [2, 2, 1] }), input);
  check("a bank with 1 hard practice question is refused", !short.ok && /2 easy, 2 medium and 2 hard/.test(short.reason));
  const fewChecks = parseBank(fakeBank([MISTAKE], { checks: 5 }), input);
  check("a bank with 5 check questions is refused", !fewChecks.ok && /6 check questions/.test(fewChecks.reason));

  const easyCheck = fakeBank([MISTAKE]);
  easyCheck.questions[6].difficulty = "easy";
  const easy = parseBank(easyCheck, input);
  check("an easy check question is refused", !easy.ok);

  const repeat = fakeBank([MISTAKE]);
  repeat.questions[3].prompt = "Which gas does a plant take in to make food?";
  check("a prompt from the diagnostic is refused", !parseBank(repeat, input).ok);

  const link = fakeBank([MISTAKE]);
  link.explanation += " See www.example.com for more.";
  check("a web address is refused", !parseBank(link, input).ok);

  const invented = fakeBank([MISTAKE, "A mistake nobody made in class."]);
  const kept = parseBank(invented, input);
  check("a hint for a mistake the diagnostic did not find is dropped", kept.ok && kept.value.remedies.length === 1 && kept.value.remedies[0].misconception === MISTAKE);

  if (good.ok) {
    const aligned = good.value.questions.every((question) => question.options[question.correctIndex] === "Carbon dioxide from the air" && question.misconceptions?.[question.correctIndex] === "");
    check("after shuffling, the answer and the notes stay with their options", aligned);
  }

  // Through the generator: first answer short, second complete.
  const answers = [JSON.stringify(fakeBank([MISTAKE], { checks: 3 })), JSON.stringify(fakeBank([MISTAKE]))];
  const prompts: string[] = [];
  const generator = createBankGenerator({
    baseUrl: "http://fake", apiKey: "fake", model: "fake",
    complete: async (_config, messages) => { prompts.push(messages.map((m) => m.content).join("\n")); return answers.shift() ?? ""; },
  });
  const run = await generator.generate(input);
  check("a short answer is retried once, then accepted", run.repaired && run.bank.questions.length === 12 && prompts.length === 2);
  check("the retry says what was wrong", /6 check questions/.test(prompts[1] ?? ""));
  check("the prompt carries the class's mistakes and the prompts to avoid", prompts[0].includes(MISTAKE) && prompts[0].includes("Which gas does a plant take in"));

  const failing = createBankGenerator({ baseUrl: "http://fake", apiKey: "fake", model: "fake", complete: async () => "not json" });
  const error = await failing.generate(input).then(() => null, (e: Error) => e);
  check("two bad answers end with an error and nothing to save", error !== null && /did not pass the checks/.test(error.message));

  check("mock mode has no bank generator", resolveBankGenerator({ AI_PROVIDER: "mock" }).generator === null);

  console.log(`\n${passed}/${passed + failed} passed`);
  process.exit(failed ? 1 : 0);
}
main();
