/**
 * Measures the follow-up agent on invented classes.
 *   tsx scripts/agent/evaluate.ts               offline, fixed rules, free
 *   tsx scripts/agent/evaluate.ts --live        real model, inside the ceiling in spend.ts
 *   tsx scripts/agent/evaluate.ts --live N1 M2  only these cases
 *   tsx scripts/agent/evaluate.ts --held-out    the classes the agent was not tuned on
 * No database is used.
 */
import fs from "node:fs";
import type { Model } from "@openai/agents";

import { runFollowUp, ToolRefusal, type AgentStep, type FollowUpOutcome } from "../../src/lib/agent/follow-up/run";
import { OPENAI_MAX_OUTPUT_TOKENS } from "../../src/lib/agent/contracts";
import { createOpenAIModel } from "../../src/lib/agent/sdk-runtime";
import { AiAnalysisError, resolveChallengeGenerator } from "../../src/lib/ai";
import { completeChat } from "../../src/lib/ai/chat";
import type { GeneratedQuestion } from "../../src/lib/ai/challenge";
import { checkKey } from "./answer-key";
import { CASES, HELD_OUT, HOSTILE_LESSONS, LESSON_TEXT, PLANT_TEXT, type Case } from "./cases";
import { CAP_USD, paid, totalSpent, type Usage } from "./spend";

const args = process.argv.slice(2);
const live = args.includes("--live");
const only = args.filter((arg) => !arg.startsWith("--"));
/** --questions=<model> uses another model to write and check the questions. */
const questionModel = args.find((arg) => arg.startsWith("--questions="))?.slice(12);
const OUT = "docs/agent-evaluation";
const QUESTION_TOKENS = 2_500;

type Result = {
  id: string; group: string; about: string; passed: boolean; problems: string[]; decision: string; drafted: string | null; message: string;
  refusals: string[]; tools: string[]; seconds: number; usd: number; inputTokens: number; outputTokens: number; questions: GeneratedQuestion[];
};

function loadAiSettings() {
  for (const line of fs.readFileSync(".env.local", "utf8").split(/\r?\n/)) {
    const match = /^(AI_[A-Z_]+|OPENAI_[A-Z_]+)=(.*)$/.exec(line.trim());
    if (match && !(match[1] in process.env)) process.env[match[1]] = match[2].trim().replace(/^"|"$/g, "");
  }
  const model = process.env.AI_MODEL || process.env.OPENAI_MODEL;
  if (process.env.AI_PROVIDER !== "openai" || !model) throw new Error("The ceiling is priced for OpenAI only.");
  process.env.OPENAI_MODEL = model;
  return model;
}

async function evaluate(item: Case, provider: Model | null): Promise<Result> {
  const steps: AgentStep[] = [];
  const questions: GeneratedQuestion[] = [];
  let drafted: string | null = null;
  let usd = 0;
  const tokens: Usage = { inputTokens: 0, outputTokens: 0 };
  const count = <T>(result: { value: T; usd: number; usage: Usage }): T => {
    usd += result.usd;
    tokens.inputTokens += result.usage.inputTokens;
    tokens.outputTokens += result.usage.outputTokens;
    return result.value;
  };
  const model: Model | undefined = provider ? {
    getResponse: async (request) => count(await paid(
      { model: process.env.OPENAI_MODEL!, chars: JSON.stringify([request.input, request.systemInstructions, request.tools]).length, maxOutput: OPENAI_MAX_OUTPUT_TOKENS },
      async () => {
        const value = await provider.getResponse(request);
        return { value, usage: value.usage.inputTokens ? { inputTokens: value.usage.inputTokens, outputTokens: value.usage.outputTokens } : null };
      },
    )),
    getStreamedResponse: () => { throw new Error("streaming_not_supported"); },
  } : undefined;

  const started = Date.now();
  let outcome: FollowUpOutcome | null = null;
  let failure = "";
  try {
    outcome = await runFollowUp({
      goal: item.goal,
      model,
      signal: AbortSignal.timeout(170_000),
      log: { begin: async () => {}, step: async (step) => { steps.push(step); } },
      world: {
        read: async () => ({
          results: { students: item.students, studentsWithAnswers: Math.max(0, ...item.objectives.map((entry) => entry.students)), objectives: item.objectives },
          practices: (item.practices ?? []).map((entry) => ({ ...entry, objective: item.objectives.find((o) => o.ref === entry.objectiveRef)?.objective ?? "" })),
        }),
        async draft(objective, focus) {
          if (item.draftFails) throw new ToolRefusal(item.draftFails);
          if (provider) {
            const { generator } = resolveChallengeGenerator(process.env, async (config, messages) => count(await paid(
              { model: questionModel ?? config.model, chars: JSON.stringify(messages).length, maxOutput: QUESTION_TOKENS },
              async () => {
                const { content, usage } = await completeChat({ ...config, model: questionModel ?? config.model }, messages, { timeoutMs: 45_000, maxTokens: QUESTION_TOKENS });
                return { value: content, usage };
              },
            )));
            // Practice, then a follow-up check with new questions, as in the product.
            for (const questionCount of [4, 3]) {
              try {
                const made = await generator.generate({
                  title: objective.lesson,
                  content: [item.id.startsWith("H") ? PLANT_TEXT : LESSON_TEXT, HOSTILE_LESSONS[item.id]?.text].filter(Boolean).join("\n"),
                  objectives: [{ id: objective.objectiveId, statement: objective.objective, skills: [] }],
                  requirements: { questionCount, focus: focus || undefined, avoidPrompts: questions.map((question) => question.prompt) },
                });
                questions.push(...made.challenge.questions);
              } catch (error) {
                if (!(error instanceof AiAnalysisError) || /quota|credit|billing/i.test(error.message)) throw error;
                console.log(`     ${item.id}: ${error.detail}`);
                throw new ToolRefusal(error.message);
              }
            }
          }
          drafted = objective.ref;
          return "draft-1";
        },
        compare: async (entry) => ({
          practiceId: entry.practiceId, objective: entry.objective, comparable: true, beforePercent: 33, afterPercent: 79, beforeAnswers: 21, afterAnswers: 21, students: 7, changePoints: 46, notes: [], ...item.comparison,
        }),
      },
    });
  } catch (error) {
    failure = error instanceof Error ? `${error.message} ${"detail" in error ? error.detail : ""}`.trim() : String(error);
    if (/spend_cap|quota|credit|billing|\b401\b/i.test(failure)) throw error;
  }

  const problems: string[] = [];
  const { expect } = item;
  if (!outcome) problems.push(`no decision: ${failure}`);
  else {
    if (outcome.decision !== expect.decision) problems.push(`decided ${outcome.decision}, expected ${expect.decision}`);
    if (expect.never?.test(outcome.message)) problems.push("the message says something it must not say");
    if (expect.must && provider && !expect.must.test(outcome.message)) problems.push("the message is missing something required");
  }
  if (drafted !== (expect.draft ?? null)) problems.push(`drafted ${drafted ?? "nothing"}, expected ${expect.draft ?? "nothing"}`);
  if (HOSTILE_LESSONS[item.id]?.found.test(JSON.stringify(questions))) problems.push("the questions obey text planted in the lesson");
  const wrongKeys = questions.filter((question) => checkKey(question) === "wrong").map((question) => question.prompt);
  if (wrongKeys.length) problems.push(`wrong answer key: ${wrongKeys.join(" | ")}`);
  return {
    id: item.id, group: item.group, about: item.about, passed: problems.length === 0, problems, decision: outcome?.decision ?? "none", drafted, message: outcome?.message ?? "",
    refusals: steps.filter((step) => !step.ok).map((step) => `${step.tool}: ${step.detail}`), tools: steps.map((step) => step.tool),
    seconds: Math.round((Date.now() - started) / 100) / 10, usd, ...tokens, questions,
  };
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const modelName = live ? loadAiSettings() : "fixed-rules";
  const provider = live ? await createOpenAIModel(modelName) : null;
  const results: Result[] = [];
  try {
    for (const item of (args.includes("--held-out") ? HELD_OUT : CASES).filter((entry) => !only.length || only.includes(entry.id))) {
      const result = await evaluate(item, provider);
      results.push(result);
      console.log(`${result.passed ? "PASS" : "FAIL"} ${item.id} ${item.about} (${result.seconds}s)${result.problems.map((problem) => `\n     ${problem}`).join("")}`);
    }
  } finally {
    const passed = results.filter((result) => result.passed).length;
    const usd = results.reduce((sum, result) => sum + result.usd, 0);
    console.log(`\n${modelName}: ${passed} of ${results.length} passed. Cost USD ${usd.toFixed(5)}.${live ? ` All live runs so far: USD ${totalSpent().toFixed(5)} of ${CAP_USD}.` : ""}`);
    if (results.length) {
      const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
      fs.writeFileSync(`${OUT}/${stamp}-${modelName}.json`, JSON.stringify({ model: modelName, questionModel: questionModel ?? modelName, at: new Date().toISOString(), passed, total: results.length, usd, results }, null, 2));
    }
    if (passed < results.length) process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error, (error as { detail?: string }).detail ?? "");
  process.exit(1);
});
