import { randomInt } from "node:crypto";

import { completeJson, type ChatConfig, type ChatMessage } from "./chat";
import { parseChallenge, thinObjectiveIds, type ChallengeGenerator, type ChallengeInput, type ChallengeRequirements, type ChallengeRun, type GeneratedChallenge, type GeneratedQuestion } from "./challenge";
import { ARABIC_ORDER_DEPENDENT_OPTION } from "./language";
import { challengeSystemPrompt, challengeUserPrompt } from "./prompts";
import { reviewQuestions, withoutPlantedText } from "./question-review";
import { offObjective } from "./objective-fit";
import { AiAnalysisError } from "./types";

/** What is still missing once some questions are kept. */
function withoutKept(requirements: ChallengeRequirements | undefined, kept: GeneratedQuestion[]): ChallengeRequirements {
  const rest = <K extends string>(mix: Partial<Record<K, number>> | undefined, of: (question: GeneratedQuestion) => K) =>
    mix && (Object.fromEntries(Object.entries(mix).map(([key, count]) => [key, Math.max(0, Number(count) - kept.filter((question) => of(question) === key).length)])) as Partial<Record<K, number>>);
  return {
    ...requirements,
    questionCount: requirements?.questionCount && requirements.questionCount - kept.length,
    difficultyMix: rest(requirements?.difficultyMix, (question) => question.difficulty),
    kindMix: rest(requirements?.kindMix, (question) => question.kind),
    avoidPrompts: [...(requirements?.avoidPrompts ?? []), ...kept.map((question) => question.prompt)],
    // The replacements fill gaps; the per-objective count is checked on the whole set.
    perObjective: undefined,
  };
}

/** Models favour some positions, and lesson text could ask for one. The order is decided here instead. */
export function shuffleOptions(challenge: GeneratedChallenge): GeneratedChallenge {
  return {
    questions: challenge.questions.map((question) => {
      // Options such as "Both of these" or "All of the above" depend on their place.
      if (question.kind === "true_false" || question.options.some((option) => /\b(above|below|both|all of|none of)\b/i.test(option) || ARABIC_ORDER_DEPENDENT_OPTION.test(option))) return question;
      const order = question.options.map((_, index) => index);
      for (let i = order.length - 1; i > 0; i--) {
        const j = randomInt(i + 1);
        [order[i], order[j]] = [order[j], order[i]];
      }
      return {
        ...question,
        options: order.map((index) => question.options[index]),
        correctIndex: order.indexOf(question.correctIndex),
        // The notes travel with their options.
        ...(question.misconceptions ? { misconceptions: order.map((index) => question.misconceptions![index]) } : {}),
      };
    }),
  };
}

export function createHttpChallengeGenerator(config: {
  baseUrl: string;
  apiKey: string;
  model: string;
  providerId?: string;
  label?: string;
  complete?: (config: ChatConfig, messages: ChatMessage[]) => Promise<string>;
  /** Remove text planted in the lesson first, and check the questions with a separate request. */
  review?: boolean;
}): ChallengeGenerator {
  if (typeof window !== "undefined") {
    throw new Error("The HTTP challenge generator must run on the server only.");
  }

  // A diagnostic of up to 24 questions with explanations and per-option notes takes far longer
  // than the 25 s chat default to write, so the wait grows with the questions asked for.
  let timeoutMs = 60_000;
  const request = (messages: ChatMessage[]) =>
    config.complete ? config.complete(config, messages) : completeJson(config, messages, timeoutMs);
  const ask = (input: ChallengeInput, repairReason?: string) =>
    request([
      { role: "system", content: challengeSystemPrompt(input.context, input.locale) },
      { role: "user", content: challengeUserPrompt(input, repairReason) },
    ]);

  // Practice and its follow-up use the same lesson, so it is scanned once.
  let scanned: { lesson: string; clean: string } | null = null;
  const providerId = config.providerId ?? "openai-compatible";

  return {
    id: providerId,
    label: config.label ?? `Live generator (${config.model})`,
    isMock: false,

    async generate(input: ChallengeInput): Promise<ChallengeRun> {
      const started = Date.now();
      const allowed = input.objectives.map((objective) => objective.id);

      const attempts = config.review ? 4 : 2;
      timeoutMs = Math.min(120_000, 30_000 + 4_000 * (input.requirements?.questionCount ?? 10));
      if (config.review && scanned?.lesson !== input.content) scanned = { lesson: input.content, clean: await withoutPlantedText(request, input.content) };
      const content = config.review ? scanned!.clean : input.content;
      const { requirements } = input;
      const kept: GeneratedQuestion[] = [];
      let reason: string | undefined;

      for (let attempt = 0; attempt < attempts; attempt++) {
        // Questions that passed the review stay. Only the missing ones are written again.
        const wanted = kept.length ? withoutKept(requirements, kept) : requirements;
        // In a diagnostic, replacements go to the objectives that are still short.
        const short = kept.length && requirements?.perObjective ? thinObjectiveIds(kept, allowed, requirements.perObjective) : [];
        const objectives = short.length ? input.objectives.filter((objective) => short.includes(objective.id)) : input.objectives;
        const parsed = parseChallenge(await ask({ ...input, objectives, content, requirements: wanted }, reason), allowed, {
          requireAllObjectives: kept.length === 0,
          requiredDifficultyMix: wanted?.difficultyMix,
          minPerObjective: kept.length === 0 ? requirements?.perObjective : undefined,
        });
        if (!parsed.ok) {
          reason = parsed.reason;
          continue;
        }
        // The fixed-rules fit check runs on every live answer; the AI review adds its own findings.
        const reviewed = config.review ? await reviewQuestions(request, parsed.value, input.objectives) : [];
        const problems = parsed.value.questions.map((question, index) => reviewed[index] || offObjective(question, input.objectives) || null);
        kept.push(...parsed.value.questions.filter((_, index) => !problems[index]));
        const found = problems.filter(Boolean);
        const thin = requirements?.perObjective ? thinObjectiveIds(kept, allowed, requirements.perObjective) : [];
        if (thin.length > 0) {
          reason = [...found, `every objective needs ${requirements!.perObjective} questions; write more for the objectives that have fewer`].join("; ");
          continue;
        }
        if (kept.length > 0 && (found.length === 0 || kept.length >= (requirements?.questionCount ?? 1))) {
          const questions = kept.slice(0, requirements?.questionCount ?? kept.length);
          const cut = requirements?.perObjective ? thinObjectiveIds(questions, allowed, requirements.perObjective) : [];
          if (cut.length > 0) {
            // Trimming to the requested count left an objective short: ask for a better spread.
            kept.length = 0;
            reason = `every objective needs ${requirements!.perObjective} questions within ${requirements!.questionCount} in total; spread them evenly`;
            continue;
          }
          return { challenge: shuffleOptions({ questions }), provider: providerId, model: config.model, durationMs: Date.now() - started, repaired: attempt > 0 };
        }
        reason = found.join("; ");
      }

      throw new AiAnalysisError(
        "The AI returned questions that did not pass the checks. Nothing was saved.",
        `invalid-output: ${reason}`,
      );
    },
  };
}
