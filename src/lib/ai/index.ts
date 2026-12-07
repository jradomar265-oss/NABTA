import { createHttpChallengeGenerator } from "./challenge-http";
import { mockChallengeGenerator } from "./challenge-mock";
import { resolveProviderSelection } from "./config";
import type { ChallengeGenerator } from "./challenge";
import { createGeminiAnalyzer, createGeminiChallengeGenerator, createGeminiTransport, GEMINI_API_BASE } from "./gemini";
import { createChatTransport, type ChatConfig, type ChatMessage } from "./chat";
import { createHttpAnalyzer } from "./http-analyzer";
import { mockLessonAnalyzer } from "./mock-analyzer";
import { mockLearningAnalyst } from "./analysis-mock";
import { createLiveLearningAnalyst } from "./analysis-live";
import type { LearningAnalyst } from "./analysis";
import { mockCompanion } from "./companion-mock";
import { createLiveCompanion } from "./companion-live";
import type { Companion } from "./companion";
import { mockLessonContextGenerator } from "./lesson-context-mock";
import { createLiveLessonContextGenerator } from "./lesson-context-live";
import { resolveOpenAIConfig } from "./lesson-context-openai";
import type { LessonContextGenerator } from "./lesson-context";
import type { AiSetup, LessonAnalyzer } from "./types";
import { AiAnalysisError } from "./types";

export { AiAnalysisError } from "./types";
export type { AiSetup, AnalyzerRun, LessonAnalysis, LessonAnalysisInput, LessonAnalyzer } from "./types";
export { parseAnalysis } from "./schema";
export { parseChallenge } from "./challenge";
export { parseObservations } from "./analysis";
export type { LearningAnalyst, LearningObservations, Observation } from "./analysis";
export { parseCompanionAnswer } from "./companion";
export type { Companion, CompanionAnswer, CompanionInput } from "./companion";
export type { ChallengeGenerator, ChallengeInput, ChallengeObjective, ChallengeRun, GeneratedQuestion } from "./challenge";
export { geminiSurfaceInUse, GEMINI_API_BASE } from "./gemini";
export {
  LESSON_CONTEXT_PROMPT_VERSION,
  LESSON_CONTEXT_SCHEMA_VERSION,
  OPENAI_LESSON_CONTEXT_PROMPT_VERSION,
  lessonContextSourceHash,
  parseLessonContext,
} from "./lesson-context";
export type {
  LessonContextFactSource,
  LessonContextGeneration,
  LessonContextGenerator,
  LessonContextRun,
  LessonContextSource,
  LessonContextUsage,
  LessonContextV1,
} from "./lesson-context";
export { mockLessonContextGenerator } from "./lesson-context-mock";
export { createLiveLessonContextGenerator } from "./lesson-context-live";
export type { LiveLessonContextGeneratorOptions } from "./lesson-context-live";
export { createOpenAILessonContextGenerator, resolveOpenAIConfig } from "./lesson-context-openai";
export {
  ORCHESTRATOR_CAPABILITIES,
  ORCHESTRATOR_CAPABILITY_SPECS,
  ORCHESTRATOR_PLAN_VERSION,
  ORCHESTRATOR_TOOL_ALLOWLIST,
  assertValidOrchestrationPlan,
  validateOrchestrationPlan,
} from "./orchestrator";
export type {
  OrchestrationApproval,
  OrchestrationApprovalKind,
  OrchestrationCapability,
  OrchestrationCapabilitySpec,
  OrchestrationPlan,
  OrchestrationPlanValidation,
  OrchestrationRequest,
  OrchestrationSideEffect,
  OrchestrationStep,
} from "./orchestrator";
export { planOrchestrationMock } from "./orchestrator-mock";
export type { OpenAILessonContextOptions } from "./lesson-context-openai";

type Resolved = { analyzer: LessonAnalyzer; setup: AiSetup };
type ResolvedChallenge = { generator: ChallengeGenerator; setup: AiSetup };
type ResolvedAnalyst = { analyst: LearningAnalyst; setup: AiSetup };
type ResolvedCompanion = { companion: Companion; setup: AiSetup };
type ResolvedContext = { generator: LessonContextGenerator; setup: AiSetup };

type AiConfig =
  | {
    live: true;
    kind: "gemini" | "openai-compatible";
    baseUrl: string;
    apiKey: string;
    model: string;
    providerId: string;
    providerLabel: string;
  }
  | { live: false; missing: string[] };

/**
 * Reads the provider configuration once, so analysis and generation can never
 * disagree about whether AI is live or mocked.
 *
 * The single contract lives in `resolveProviderSelection`: explicit `AI_PROVIDER`,
 * canonical `AI_API_KEY`/`AI_MODEL`/`AI_BASE_URL`, and documented OpenAI aliases.
 * A requested live provider with missing configuration throws; it never silently
 * becomes mock.
 */
function readConfig(env: Record<string, string | undefined>): AiConfig {
  const selection = resolveProviderSelection(env);
  if (selection.provider === "mock") return { live: false, missing: [] };
  if (selection.provider === "gemini") {
    return {
      live: true,
      kind: "gemini",
      baseUrl: selection.baseUrl || GEMINI_API_BASE,
      apiKey: selection.apiKey,
      model: selection.model,
      providerId: "gemini",
      providerLabel: `Gemini (${selection.model})`,
    };
  }
  return {
    live: true,
    kind: "openai-compatible",
    baseUrl: selection.baseUrl,
    apiKey: selection.apiKey,
    model: selection.model,
    providerId: "openai-compatible",
    providerLabel: `OpenAI-compatible endpoint (${selection.model})`,
  };
}

/**
 * Body text for a mock setup note.
 *
 * The UI already renders its own "Mock mode" / "Live AI" badge, so these strings
 * must not repeat that label — they only explain *why* it is mocked.
 */
function mockNote(missing: string[], extra?: string): string {
  const base = missing.length > 0
    ? `A live provider was requested but ${missing.join(", ")} ${missing.length === 1 ? "is" : "are"} missing, so this runs in mock mode.`
    : "No AI provider is configured, so results come from fixed rules over the lesson text rather than from a model.";
  return extra ? `${base} ${extra}` : base;
}

/** Chooses the lesson analyser. Defaults to mock; a half-configured live provider says so. */
export function resolveLessonAnalyzer(env: Record<string, string | undefined> = process.env): Resolved {
  const config = readConfig(env);

  if (config.live) {
    const analyzer = config.kind === "gemini"
      ? createGeminiAnalyzer({ baseUrl: config.baseUrl, apiKey: config.apiKey, model: config.model, providerId: config.providerId, label: `Live analyser — ${config.providerLabel}` })
      : createHttpAnalyzer({ baseUrl: config.baseUrl, apiKey: config.apiKey, model: config.model, providerId: config.providerId, label: `Live analyser — ${config.providerLabel}` });
    return {
      analyzer,
      setup: {
        isMock: false,
        provider: analyzer.id,
        label: analyzer.label,
        note: `${config.providerLabel} is configured. Output is still validated against the required structure before it is saved.`,
      },
    };
  }

  return {
    analyzer: mockLessonAnalyzer,
    setup: {
      isMock: true,
      provider: mockLessonAnalyzer.id,
      label: mockLessonAnalyzer.label,
      note: mockNote(config.missing),
    },
  };
}

/**
 * Chooses the challenge generator, using the same configuration as the analyser.
 * `complete` replaces the plain request, so the follow-up agent can keep question
 * writing inside its own budget, and adds a second check of the questions. Gemini has no such accounting, so it is refused there.
 */
export function resolveChallengeGenerator(
  env: Record<string, string | undefined> = process.env,
  complete?: (config: ChatConfig, messages: ChatMessage[]) => Promise<string>,
): ResolvedChallenge {
  const config = readConfig(env);

  if (config.live) {
    if (complete && config.kind === "gemini") throw new AiAnalysisError("The follow-up agent needs an OpenAI-compatible provider.");
    const generator = config.kind === "gemini"
      ? createGeminiChallengeGenerator({ baseUrl: config.baseUrl, apiKey: config.apiKey, model: config.model, providerId: config.providerId, label: `Live generator — ${config.providerLabel}` })
      : createHttpChallengeGenerator({ complete, review: Boolean(complete), baseUrl: config.baseUrl, apiKey: config.apiKey, model: config.model, providerId: config.providerId, label: `Live generator — ${config.providerLabel}` });
    return {
      generator,
      setup: {
        isMock: false,
        provider: generator.id,
        label: generator.label,
        note: `${config.providerLabel} is configured. Every question is validated, and its answer key stays on the server.`,
      },
    };
  }

  return {
    generator: mockChallengeGenerator,
    setup: {
      isMock: true,
      provider: mockChallengeGenerator.id,
      label: mockChallengeGenerator.label,
      note: mockNote(config.missing, "Only fraction lessons are supported."),
    },
  };
}

export function getLessonAnalyzer(): Resolved {
  return resolveLessonAnalyzer();
}

/** Chooses the learning analyst. Facts are always computed locally; only interpretation varies. */
export function resolveLearningAnalyst(env: Record<string, string | undefined> = process.env): ResolvedAnalyst {
  const config = readConfig(env);

  if (config.live) {
    const chat = config.kind === "gemini"
      ? createGeminiTransport({ baseUrl: config.baseUrl, apiKey: config.apiKey, model: config.model })
      : createChatTransport({ baseUrl: config.baseUrl, apiKey: config.apiKey, model: config.model });
    const analyst = createLiveLearningAnalyst({
      id: config.providerId,
      label: `Live analyst — ${config.providerLabel}`,
      model: config.model,
      chat,
    });
    return {
      analyst,
      setup: {
        isMock: false,
        provider: analyst.id,
        label: analyst.label,
        note: `${config.providerLabel} is configured. It only sees the computed fact sheet, and its output is validated before it is saved.`,
      },
    };
  }

  return {
    analyst: mockLearningAnalyst,
    setup: {
      isMock: true,
      provider: mockLearningAnalyst.id,
      label: mockLearningAnalyst.label,
      note: mockNote(config.missing),
    },
  };
}

export function getChallengeGenerator(): ResolvedChallenge {
  return resolveChallengeGenerator();
}

/** Chooses the student learning companion. It only ever sees one lesson. */
export function resolveCompanion(env: Record<string, string | undefined> = process.env): ResolvedCompanion {
  const config = readConfig(env);

  if (config.live) {
    const chat = config.kind === "gemini"
      ? createGeminiTransport({ baseUrl: config.baseUrl, apiKey: config.apiKey, model: config.model })
      : createChatTransport({ baseUrl: config.baseUrl, apiKey: config.apiKey, model: config.model });
    const companion = createLiveCompanion({
      id: config.providerId,
      label: `Live companion — ${config.providerLabel}`,
      model: config.model,
      chat,
    });
    return {
      companion,
      setup: {
        isMock: false,
        provider: companion.id,
        label: companion.label,
        note: `${config.providerLabel} is configured. The companion only sees this lesson, and every explanation must quote it.`,
      },
    };
  }

  return {
    companion: mockCompanion,
    setup: {
      isMock: true,
      provider: mockCompanion.id,
      label: mockCompanion.label,
      note: mockNote(config.missing, "Answers are matched from the lesson text by keyword, not written by a model."),
    },
  };
}

/**
 * Chooses the lesson-context generator from the same provider contract as every other
 * AI module (`resolveProviderSelection`), so lesson context can never disagree with the
 * analyser, the challenge generator or the companion about whether AI is live:
 *
 *   AI_PROVIDER empty or `mock` -> deterministic mock (no provider call), like the rest.
 *   AI_PROVIDER `openai`        -> live OpenAI Responses adapter. It keeps its stricter
 *                                  rules: the official endpoint only, and an explicit model.
 *   AI_PROVIDER `gemini`        -> refused with an actionable error. Lesson context uses
 *                                  OpenAI strict structured output, which has no Gemini
 *                                  adapter; it never quietly becomes mock.
 *   Unknown, incomplete or conflicting configuration throws the shared contract's error.
 */
export function resolveLessonContextGenerator(
  env: Record<string, string | undefined> = process.env,
): ResolvedContext {
  const selection = resolveProviderSelection(env);

  if (selection.provider === "mock") {
    return {
      generator: mockLessonContextGenerator,
      setup: {
        isMock: true,
        provider: "mock",
        label: "Mock lesson-context generator (deterministic, no model call)",
        note: mockNote([], "The lesson context is derived from the lesson text with fixed rules; no provider is called."),
      },
    };
  }

  if (selection.provider === "gemini") {
    throw new AiAnalysisError(
      'The lesson context needs AI_PROVIDER=openai. It uses OpenAI structured output, which is not available with Gemini. Set AI_PROVIDER to "openai" or "mock".',
      "provider:unsupported",
    );
  }

  const options = resolveOpenAIConfig(env);
  return {
    generator: createLiveLessonContextGenerator(options),
    setup: {
      isMock: false,
      provider: "openai",
      label: `OpenAI — ${options.model}`,
      note: "AI_PROVIDER=openai: live generation is enabled. Every response is validated against the lesson-context contract and the result stays a draft until a teacher reviews and approves it.",
    },
  };
}
