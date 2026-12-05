import type { Decision } from "@/lib/agent/follow-up/policy";

export type RunRow = {
  id: string;
  goal: string;
  classroom_id: string | null;
  status: "running" | "awaiting_input" | "awaiting_approval" | "completed" | "blocked" | "failed";
  provider: string;
  model: string;
  cost_usd: number;
  input_tokens: number;
  output_tokens: number;
  started_at: string;
  finished_at: string | null;
  error_code: string | null;
};

export const DECISION_TITLE: Record<Decision, string> = {
  practice_ready: "Practice is ready for your review",
  gap_found: "The class needs help here",
  result_ready: "The follow-up result is in",
  need_more_answers: "Not enough answers yet",
  no_gap: "No practice needed now",
  cannot_continue: "The agent could not continue",
};

export const FAILURE: Record<string, string> = {
  no_credit: "The AI account has no credit left. Nothing was changed. Add credit, then start again.",
  budget_reached: "The spending limit for the agent was reached, so it stopped. Nothing was assigned.",
  timeout: "The run took too long and was stopped. Nothing was assigned. Start it again.",
  no_decision: "The agent could not reach a clear decision. Nothing was assigned. Start it again.",
  failed: "The run stopped because of a technical problem. Nothing was assigned. Start it again.",
};