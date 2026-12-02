import { AiAnalysisError } from "./types";

export type ProviderSelection =
  | { provider: "mock" }
  | { provider: "gemini"; apiKey: string; model: string; baseUrl?: string }
  | { provider: "openai"; apiKey: string; model: string; baseUrl: string };

function value(env: Record<string, string | undefined>, key: string): string {
  return (env[key] ?? "").trim();
}

/**
 * Resolve a canonical setting and its legacy alias.
 *
 * Canonical always wins when only one is present. Setting both to different values is a
 * configuration error: silently choosing one would make provider behavior depend on
 * undocumented precedence. Secrets are never included in the error detail.
 */
export function readAliased(
  env: Record<string, string | undefined>,
  canonical: string,
  legacy: string,
): string {
  const primary = value(env, canonical);
  const fallback = value(env, legacy);
  if (primary && fallback && primary !== fallback) {
    throw new AiAnalysisError(
      `Conflicting AI configuration: ${canonical} and ${legacy} are both set to different values.`,
      `config:conflicting:${canonical}`,
    );
  }
  return primary || fallback;
}

function missing(names: string[]): never {
  throw new AiAnalysisError(
    `AI provider configuration is incomplete. Set ${names.join(" and ")}.`,
    "config:missing",
  );
}

/**
 * The single provider contract for all AI modules.
 *
 * AI_PROVIDER is explicit:
 *   mock            -> deterministic mock, no credentials, no network
 *   openai          -> live OpenAI-compatible endpoint
 *   openai-compatible -> legacy alias for openai
 *   gemini          -> live Gemini endpoint
 *
 * Canonical settings are AI_API_KEY, AI_MODEL and AI_BASE_URL. The OpenAI aliases
 * OPENAI_API_KEY, OPENAI_MODEL and OPENAI_BASE_URL remain accepted for compatibility.
 * A requested live provider never silently falls back to mock.
 */
export function resolveProviderSelection(
  env: Record<string, string | undefined> = process.env,
): ProviderSelection {
  const requested = value(env, "AI_PROVIDER").toLowerCase();

  if (requested === "" || requested === "mock") {
    return { provider: "mock" };
  }

  if (requested === "gemini" || requested === "google") {
    const apiKey = readAliased(env, "AI_API_KEY", "GEMINI_API_KEY");
    const model = value(env, "AI_MODEL");
    if (!apiKey || !model) {
      missing([
        ...(!apiKey ? ["AI_API_KEY (or GEMINI_API_KEY)"] : []),
        ...(!model ? ["AI_MODEL"] : []),
      ]);
    }
    return { provider: "gemini", apiKey, model, baseUrl: value(env, "AI_BASE_URL") || undefined };
  }

  if (requested === "openai" || requested === "openai-compatible") {
    const apiKey = readAliased(env, "AI_API_KEY", "OPENAI_API_KEY");
    const model = readAliased(env, "AI_MODEL", "OPENAI_MODEL");
    if (!apiKey || !model) {
      missing([
        ...(!apiKey ? ["AI_API_KEY (or OPENAI_API_KEY)"] : []),
        ...(!model ? ["AI_MODEL (or OPENAI_MODEL)"] : []),
      ]);
    }
    return {
      provider: "openai",
      apiKey,
      model,
      baseUrl: readAliased(env, "AI_BASE_URL", "OPENAI_BASE_URL") || "https://api.openai.com/v1",
    };
  }

  throw new AiAnalysisError(
    `Unknown AI_PROVIDER "${requested}". Set AI_PROVIDER to "mock", "openai" or "gemini".`,
    "config:unknown-provider",
  );
}

/** OpenAI-compatible config for adapters that need the strict OpenAI base URL. */
export function resolveOpenAICompatibleConfig(
  env: Record<string, string | undefined> = process.env,
): { apiKey: string; model: string; baseUrl: string } {
  const selection = resolveProviderSelection(env);
  if (selection.provider !== "openai") {
    throw new AiAnalysisError(
      "The OpenAI adapter requires AI_PROVIDER=openai.",
      "config:wrong-provider",
    );
  }
  return { apiKey: selection.apiKey, model: selection.model, baseUrl: selection.baseUrl };
}
