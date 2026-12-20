/**
 * GPT-6 Luna, GPT-6 Sol and GPT-6.1 Terra reason by default, and while they reason OpenAI
 * rejects `temperature`. With reasoning effort "none" they accept `temperature` and function
 * calling in Chat Completions, which keeps the requests NABTA already sends working.
 * Older models (gpt-4o-mini, gpt-4.1-mini) reject the reasoning field, so it is only sent
 * to the models that take "none". Source: OpenAI "Using GPT-6" migration guide.
 */
const NO_REASONING_MODELS = /^(?:gpt-6-luna|gpt-6-sol|gpt-6\.1-terra)(?:$|-)/i;

export function takesNoReasoning(model: string | null | undefined): boolean {
  return NO_REASONING_MODELS.test((model ?? "").trim());
}

/** Extra Chat Completions fields for this model: `{ reasoning_effort: "none" }` or nothing. */
export function chatReasoningFields(model: string | null | undefined): { reasoning_effort?: "none" } {
  return takesNoReasoning(model) ? { reasoning_effort: "none" } : {};
}

/** Extra Agents SDK model settings for this model: `{ reasoning: { effort: "none" } }` or nothing. */
export function agentReasoningSettings(model: string | null | undefined): { reasoning?: { effort: "none" } } {
  return takesNoReasoning(model) ? { reasoning: { effort: "none" } } : {};
}

/**
 * The output-token cap, in the field this model accepts. GPT-6 Luna, Sol and 6.1 Terra reject
 * `max_tokens` ("Use 'max_completion_tokens' instead"); older models keep `max_tokens`.
 */
export function chatTokenLimitField(model: string | null | undefined, limit: number): { max_tokens: number } | { max_completion_tokens: number } {
  return takesNoReasoning(model) ? { max_completion_tokens: limit } : { max_tokens: limit };
}

/**
 * The same cap as Agents SDK model settings. The SDK always writes `maxTokens` as `max_tokens`,
 * so for the GPT-6 models the cap goes through `providerData` as `max_completion_tokens`.
 */
export function agentTokenLimitSettings(model: string | null | undefined, limit: number): { maxTokens: number } | { providerData: { max_completion_tokens: number } } {
  return takesNoReasoning(model) ? { providerData: { max_completion_tokens: limit } } : { maxTokens: limit };
}
