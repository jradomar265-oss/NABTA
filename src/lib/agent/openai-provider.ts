import { chatReasoningFields, chatTokenLimitField } from "@/lib/ai/model-params";
import { canonicalToolName, OPENAI_MAX_OUTPUT_TOKENS, type AgentDecision } from "./contracts";

export type OpenAIMessage =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string | null; tool_calls?: OpenAIToolCall[] }
  | { role: "tool"; tool_call_id: string; content: string };

export type OpenAIToolCall = {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
};

export type ProviderTurn = {
  assistant: OpenAIMessage;
  decision: AgentDecision;
  toolCallId: string | null;
  inputTokens: number;
  outputTokens: number;
  usageAvailable?: boolean;
};

export class AgentProviderError extends Error {
  readonly code: string;
  constructor(message: string, code = "provider_error") {
    super(message);
    this.name = "AgentProviderError";
    this.code = code;
  }
}

function parseArguments(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    throw new AgentProviderError("The provider returned invalid tool arguments.", "invalid_tool_arguments");
  }
}

export async function openAIReason(
  messages: OpenAIMessage[],
  tools: unknown[],
): Promise<ProviderTurn> {
  const apiKey = process.env.AI_API_KEY;
  const baseUrl = (process.env.AI_BASE_URL ?? "https://api.openai.com/v1").replace(/\/$/, "");
  const model = process.env.AI_MODEL ?? process.env.OPENAI_MODEL;
  if (!apiKey || !model) throw new AgentProviderError("OpenAI is not configured.", "provider_not_configured");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Number(process.env.OPENAI_TIMEOUT_MS ?? 30000));
  let response: Response;
  try {
    response = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        messages,
        tools,
        tool_choice: "auto",
        temperature: 0.2,
        ...chatReasoningFields(model),
        ...chatTokenLimitField(model, OPENAI_MAX_OUTPUT_TOKENS),
      }),
      signal: controller.signal,
    });
  } catch (error) {
    clearTimeout(timer);
    throw new AgentProviderError(
      error instanceof Error && error.name === "AbortError" ? "OpenAI request timed out." : "OpenAI request failed.",
      "provider_unreachable",
    );
  }
  clearTimeout(timer);

  if (!response.ok) {
    throw new AgentProviderError(`OpenAI returned HTTP ${response.status}.`, `provider_http_${response.status}`);
  }

  const payload = await response.json() as {
    choices?: Array<{ message?: { content?: string | null; tool_calls?: OpenAIToolCall[] } }>;
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };
  const message = payload.choices?.[0]?.message;
  if (!message) throw new AgentProviderError("OpenAI returned no assistant message.", "empty_provider_response");

  const inputTokens = payload.usage?.prompt_tokens ?? 0;
  const outputTokens = payload.usage?.completion_tokens ?? 0;
  const usageAvailable = payload.usage !== undefined
    && (payload.usage.prompt_tokens !== undefined || payload.usage.completion_tokens !== undefined);
  const call = message.tool_calls?.[0];
  if (!call) {
    const content = (message.content ?? "").trim();
    const decision: AgentDecision = content
      ? { type: "finish", summary: content.slice(0, 1000) }
      : { type: "ask_teacher", question: "The agent could not determine a next step. How would you like to proceed?" };
    return {
      assistant: { role: "assistant", content: message.content ?? null },
      decision,
      toolCallId: null,
      inputTokens,
      outputTokens,
      usageAvailable,
    };
  }

  const input = parseArguments(call.function.arguments);
  let decision: AgentDecision;
  const canonicalName = canonicalToolName(call.function.name);
  if (canonicalName === "agent.plan") {
    const plan = input as { summary?: string; steps?: unknown[] };
    decision = {
      type: "plan",
      summary: String(plan.summary ?? "Plan recorded."),
      steps: Array.isArray(plan.steps)
        ? plan.steps.map((step, index) => {
          const item = step as { id?: string; title?: string; toolId?: string; input?: unknown; rationale?: string };
          return {
            id: String(item.id ?? `step-${index + 1}`),
            title: String(item.title ?? "Investigate"),
            toolId: String(item.toolId ?? ""),
            input: item.input ?? {},
            rationale: String(item.rationale ?? ""),
          };
        })
        : [],
    };
  } else if (canonicalName === "agent.finish") {
    decision = { type: "finish", summary: String((input as { summary?: string }).summary ?? "Goal completed.") };
  } else if (canonicalName === "agent.ask_teacher") {
    decision = { type: "ask_teacher", question: String((input as { question?: string }).question ?? "Please provide more information.") };
  } else {
    decision = {
      type: "call_tool",
      toolId: canonicalName,
      input,
      rationale: "Selected by the model from the allowlisted tool catalog.",
    };
  }

  return {
    assistant: { role: "assistant", content: message.content ?? null, tool_calls: [call] },
    decision,
    toolCallId: call.id,
    inputTokens,
    outputTokens,
    usageAvailable,
  };
}


