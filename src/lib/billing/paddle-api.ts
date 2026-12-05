import type { PaddleConfig } from "@/lib/billing/config";

export class PaddleError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

/** One call to the Paddle Billing API. The key stays on the server and is never logged. */
export async function paddle<T>(config: PaddleConfig, method: "GET" | "POST" | "PATCH", path: string, body?: unknown): Promise<T> {
  const response = await fetch(config.apiBase + path, {
    method,
    headers: { Authorization: `Bearer ${config.apiKey}`, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  const json = (await response.json().catch(() => null)) as { data?: T; error?: { code?: string; detail?: string } } | null;
  if (!response.ok || !json || json.data === undefined) {
    throw new PaddleError(response.status, json?.error?.code ?? "unknown", json?.error?.detail ?? `Paddle returned ${response.status}`);
  }
  return json.data;
}

export type PaddleSubscription = {
  id: string;
  status: "active" | "canceled" | "past_due" | "paused" | "trialing";
  customer_id: string;
  custom_data: Record<string, unknown> | null;
  current_billing_period: { starts_at: string; ends_at: string } | null;
  scheduled_change: { action: "cancel" | "pause" | "resume"; effective_at: string } | null;
  items: { price: { id: string }; quantity: number }[];
};

export type PaddleTransaction = {
  id: string;
  status: string;
  customer_id: string | null;
  subscription_id: string | null;
  custom_data: Record<string, unknown> | null;
  billed_at: string | null;
  created_at: string;
  details?: { totals?: { grand_total?: string; currency_code?: string } };
  currency_code?: string;
  items?: { price?: { id?: string } }[];
};
