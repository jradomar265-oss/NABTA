import type { SupabaseClient } from "@supabase/supabase-js";

import { planForPrice, type PaddleConfig } from "@/lib/billing/config";
import type { PaddleSubscription, PaddleTransaction } from "@/lib/billing/paddle-api";

export type PaddleEvent = {
  event_id: string;
  event_type: string;
  occurred_at: string;
  notification_id?: string;
  data: Record<string, unknown>;
};

export type HandleResult =
  | { status: 200; outcome: "applied" | "duplicate" | "stale" | "logged" | "ignored"; detail?: string }
  | { status: 400; outcome: "rejected"; detail: string }
  | { status: 500; outcome: "error"; detail: string };

const SUBSCRIPTION_EVENTS = new Set([
  "subscription.created", "subscription.updated", "subscription.activated", "subscription.canceled",
  "subscription.past_due", "subscription.paused", "subscription.resumed", "subscription.trialing",
]);
const TRANSACTION_EVENTS = new Set(["transaction.completed", "transaction.payment_failed", "transaction.past_due"]);

export function parseEvent(raw: string): PaddleEvent | null {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  const event = value as Partial<PaddleEvent> | null;
  if (
    !event || typeof event !== "object" ||
    typeof event.event_id !== "string" || !/^evt_[a-z0-9]+$/.test(event.event_id) ||
    typeof event.event_type !== "string" ||
    typeof event.occurred_at !== "string" || Number.isNaN(Date.parse(event.occurred_at)) ||
    !event.data || typeof event.data !== "object"
  ) return null;
  return event as PaddleEvent;
}

/**
 * Applies one verified Paddle event. The school always comes from NABTA's own record of
 * which school owns the Paddle customer, never from data in the payload alone.
 * `admin` is the service-role client; every write goes through billing_* functions.
 */
export async function handlePaddleEvent(event: PaddleEvent, config: PaddleConfig, admin: SupabaseClient): Promise<HandleResult> {
  if (SUBSCRIPTION_EVENTS.has(event.event_type)) {
    const sub = event.data as unknown as PaddleSubscription;
    if (typeof sub.id !== "string" || typeof sub.customer_id !== "string" || !Array.isArray(sub.items) || !sub.items.length) {
      return { status: 400, outcome: "rejected", detail: "subscription payload is incomplete" };
    }
    const schoolId = await schoolFor(admin, sub.customer_id, sub.id);
    if (!schoolId) return { status: 500, outcome: "error", detail: "no school for this customer yet" }; // Paddle retries
    const claimed = sub.custom_data?.school_id;
    if (claimed !== undefined && claimed !== schoolId) {
      return { status: 400, outcome: "rejected", detail: "custom_data school does not match the customer's school" };
    }
    const mapped = planForPrice(config, sub.items[0].price.id);
    if (!mapped) return { status: 400, outcome: "rejected", detail: "unknown price" };

    const { data, error } = await admin.rpc("billing_apply_subscription", {
      p_event_id: event.event_id,
      p_event_type: event.event_type,
      p_occurred_at: event.occurred_at,
      p_school_id: schoolId,
      p_subscription_id: sub.id,
      p_customer_id: sub.customer_id,
      p_status: sub.status,
      p_plan: mapped.plan,
      p_billing_period: mapped.period,
      p_price_id: sub.items[0].price.id,
      p_period_end: sub.current_billing_period?.ends_at ?? null,
      p_scheduled_action: sub.scheduled_change?.action ?? null,
      p_scheduled_at: sub.scheduled_change?.effective_at ?? null,
    });
    if (error) return { status: 500, outcome: "error", detail: "could not apply the subscription" };
    return { status: 200, outcome: data as "applied" | "duplicate" | "stale" };
  }

  if (TRANSACTION_EVENTS.has(event.event_type)) {
    const txn = event.data as unknown as PaddleTransaction;
    const schoolId = txn.customer_id ? await schoolFor(admin, txn.customer_id, txn.subscription_id ?? "") : null;
    const { data, error } = await admin.rpc("billing_log_event", {
      p_event_id: event.event_id,
      p_event_type: event.event_type,
      p_occurred_at: event.occurred_at,
      p_school_id: schoolId,
    });
    if (error) return { status: 500, outcome: "error", detail: "could not log the event" };
    return { status: 200, outcome: data as "logged" | "duplicate" };
  }

  // Other event types are acknowledged so Paddle stops retrying, and change nothing.
  return { status: 200, outcome: "ignored", detail: event.event_type };
}

async function schoolFor(admin: SupabaseClient, customerId: string, subscriptionId: string) {
  const { data } = await admin.rpc("billing_school_for", { p_customer_id: customerId, p_subscription_id: subscriptionId });
  return typeof data === "string" ? data : null;
}
