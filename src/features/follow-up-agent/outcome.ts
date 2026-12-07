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

// The decision titles and failure sentences live in the teacher-axis catalogue
// (src/i18n/messages/teacher-axis.ts), keyed by Decision and by error_code.
