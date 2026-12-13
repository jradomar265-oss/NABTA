import { completeJson } from "./chat";
import { analysisUserPrompt, lessonAnalysisSystemPrompt } from "./prompts";
import { parseAnalysis } from "./schema";
import { AiAnalysisError, type AnalyzerRun, type LessonAnalysisInput, type LessonAnalyzer } from "./types";

/**
 * OpenAI-compatible chat-completions adapter for lesson analysis.
 *
 * Any provider that speaks `/chat/completions` with JSON output works: only
 * `AI_BASE_URL`, `AI_API_KEY` and `AI_MODEL` change. The key is read from the
 * server environment and never reaches the browser bundle.
 */

type Config = { baseUrl: string; apiKey: string; model: string; providerId?: string; label?: string };

export function createHttpAnalyzer(config: Config): LessonAnalyzer {
  if (typeof window !== "undefined") {
    throw new Error("The HTTP analyser must run on the server only.");
  }

  const ask = (input: LessonAnalysisInput, repairReason?: string) =>
    completeJson(config, [
      { role: "system", content: lessonAnalysisSystemPrompt(input.locale) },
      { role: "user", content: analysisUserPrompt(input, repairReason) },
    ]);

  const providerId = config.providerId ?? "openai-compatible";

  return {
    id: providerId,
    label: config.label ?? `Live analyser (${config.model})`,
    isMock: false,

    async analyze(input: LessonAnalysisInput): Promise<AnalyzerRun> {
      const started = Date.now();
      const first = parseAnalysis(await ask(input));
      if (first.ok) {
        return { analysis: first.value, provider: providerId, model: config.model, durationMs: Date.now() - started, repaired: false };
      }

      // One bounded repair attempt, then fail honestly rather than storing junk.
      const second = parseAnalysis(await ask(input, first.reason));
      if (second.ok) {
        return { analysis: second.value, provider: providerId, model: config.model, durationMs: Date.now() - started, repaired: true };
      }

      throw new AiAnalysisError(
        "The AI returned a response that did not match the required structure, twice. Nothing was saved.",
        `invalid-output: ${second.reason}`,
      );
    },
  };
}
