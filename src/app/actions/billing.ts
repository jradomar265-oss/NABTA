"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { readPaddleConfig, type PaddleConfig } from "@/lib/billing/config";
import { paddle, PaddleError, type PaddleSubscription, type PaddleTransaction } from "@/lib/billing/paddle-api";
import { requireActionRole } from "@/lib/auth/action-role";
import { CANCEL_REASON_IDS } from "@/lib/billing/cancel-reasons";
import { canChangeTo, findPlan, type BillingPeriod, type PlanId } from "@/lib/plans";

const schoolOnly = z.object({ schoolId: z.string().uuid() });
import { loadSchoolOverview } from "@/lib/schools/overview";
import { createSchoolProvisioningClient } from "@/lib/server/schools/provision";

const choice = z.object({
  schoolId: z.string().uuid(),
  plan: z.enum(["core", "growth", "scale"]),
  period: z.enum(["monthly", "annual"]),
}).strict();

function back(schoolId: string, message: string, kind: "notice" | "error" = "notice"): never {
  revalidatePath("/school/subscription");
  redirect(`/school/subscription?school=${encodeURIComponent(schoolId)}&${kind}=${encodeURIComponent(message)}`);
}

/** Only the school's Owner may pay, change or cancel. Every check is on the server. */
async function ownerOf(schoolId: string) {
  const { supabase, user } = await requireActionRole("school");
  const { data: role } = await supabase.rpc("current_school_role", { p_school_id: schoolId });
  return role === "owner" ? { supabase, user } : null;
}

function config(): PaddleConfig | null {
  const loaded = readPaddleConfig();
  return loaded.ok ? loaded.config : null;
}

/** A smaller plan must still hold the teachers and classes the school already has. */
async function fitsPlan(supabase: Awaited<ReturnType<typeof requireActionRole>>["supabase"], schoolId: string, plan: PlanId) {
  const overview = await loadSchoolOverview(supabase, schoolId);
  const target = findPlan(plan)!;
  if (!overview) return "The school's usage could not be read.";
  if (overview.teachers > target.limits.teachers) return `${target.name} allows ${target.limits.teachers} teachers; the school has ${overview.teachers}.`;
  if (overview.classes > target.limits.classes) return `${target.name} allows ${target.limits.classes} classes; the school has ${overview.classes}.`;
  return null;
}

async function currentSubscription(supabase: Awaited<ReturnType<typeof requireActionRole>>["supabase"], schoolId: string) {
  const { data } = await supabase
    .from("billing_subscriptions")
    .select("paddle_subscription_id, paddle_customer_id, status, plan, billing_period, scheduled_action")
    .eq("school_id", schoolId)
    .maybeSingle();
  return data as null | { paddle_subscription_id: string; paddle_customer_id: string; status: string; plan: string; billing_period: string; scheduled_action: string | null };
}

export type CheckoutResult = { transactionId: string } | { error: string };

/**
 * Creates a Paddle transaction for the chosen plan. The price and the school are decided
 * here on the server; the browser only receives the transaction ID to open checkout.
 */
export async function startCheckout(input: { schoolId: string; plan: string; period: string }): Promise<CheckoutResult> {
  const parsed = choice.safeParse(input);
  if (!parsed.success) return { error: "Choose a plan and a billing period." };
  const { schoolId, plan, period } = parsed.data;

  const owner = await ownerOf(schoolId);
  if (!owner) return { error: "Only the school's owner can subscribe." };
  const paddleConfig = config();
  if (!paddleConfig) return { error: "Payments are not set up on this server yet." };

  const existing = await currentSubscription(owner.supabase, schoolId);
  if (existing && existing.status !== "canceled") return { error: "The school already has a subscription. Change the plan instead." };
  const misfit = await fitsPlan(owner.supabase, schoolId, plan);
  if (misfit) return { error: misfit };

  try {
    const { data: school } = await owner.supabase.from("schools").select("name").eq("id", schoolId).maybeSingle();
    const customerId = await ensureCustomer(paddleConfig, schoolId, owner.user.email ?? "", (school?.name as string | undefined) ?? "School");
    const transaction = await paddle<{ id: string }>(paddleConfig, "POST", "/transactions", {
      items: [{ price_id: paddleConfig.prices[`${plan}_${period as BillingPeriod}`], quantity: 1 }],
      customer_id: customerId,
      custom_data: { school_id: schoolId },
    });
    return { transactionId: transaction.id };
  } catch (error) {
    return { error: error instanceof PaddleError ? `Paddle refused the checkout (${error.code}).` : "The checkout could not be started. Try again." };
  }
}

/** One Paddle customer per school, recorded by NABTA before any payment. */
async function ensureCustomer(paddleConfig: PaddleConfig, schoolId: string, email: string, schoolName: string) {
  const admin = createSchoolProvisioningClient();
  const { data: known } = await admin.rpc("billing_customer_for", { p_school_id: schoolId });
  if (typeof known === "string") return known;
  if (!email) throw new Error("The owner account has no email.");

  let customerId: string;
  try {
    const created = await paddle<{ id: string }>(paddleConfig, "POST", "/customers", {
      email,
      name: schoolName,
      custom_data: { school_id: schoolId },
    });
    customerId = created.id;
  } catch (error) {
    // The owner's email may already be a Paddle customer (for example, from another school).
    if (!(error instanceof PaddleError) || error.status !== 409) throw error;
    const found = await paddle<{ id: string }[]>(paddleConfig, "GET", `/customers?email=${encodeURIComponent(email)}`);
    if (!found[0]) throw error;
    customerId = found[0].id;
  }
  const { error } = await admin.rpc("billing_link_customer", { p_school_id: schoolId, p_customer_id: customerId });
  if (error) throw new Error("The billing customer could not be recorded.");
  return customerId;
}

export async function changePlan(formData: FormData) {
  const parsed = choice.safeParse({ schoolId: formData.get("schoolId"), plan: formData.get("plan"), period: formData.get("period") });
  const schoolId = String(formData.get("schoolId") ?? "");
  if (!parsed.success) return back(schoolId, "Choose a plan and a billing period.", "error");
  const owner = await ownerOf(schoolId);
  if (!owner) return back(schoolId, "Only the school's owner can change the plan.", "error");
  const paddleConfig = config();
  if (!paddleConfig) return back(schoolId, "Payments are not set up on this server yet.", "error");

  const current = await currentSubscription(owner.supabase, schoolId);
  if (!current || !["active", "trialing"].includes(current.status)) return back(schoolId, "Only an active subscription can change plan.", "error");
  if (current.plan === parsed.data.plan && current.billing_period === parsed.data.period) return back(schoolId, "That is already the school's plan.", "error");
  if (!canChangeTo({ plan: current.plan, period: current.billing_period }, parsed.data)) {
    return back(schoolId, "A subscription can only move to a bigger plan or to yearly billing.", "error");
  }

  try {
    await paddle<PaddleSubscription>(paddleConfig, "PATCH", `/subscriptions/${current.paddle_subscription_id}`, {
      items: [{ price_id: paddleConfig.prices[`${parsed.data.plan}_${parsed.data.period}`], quantity: 1 }],
      proration_billing_mode: "prorated_immediately",
    });
  } catch (error) {
    return back(schoolId, error instanceof PaddleError ? `Paddle refused the change (${error.code}).` : "The change could not be sent. Try again.", "error");
  }
  // The plan changes only when Paddle's signed webhook arrives, usually within seconds. Wait for it.
  const name = findPlan(parsed.data.plan)!.name;
  for (let attempt = 0; attempt < 12; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    const now = await currentSubscription(owner.supabase, schoolId);
    if (now?.plan === parsed.data.plan && now.billing_period === parsed.data.period) {
      return back(schoolId, `The school is now on ${name}, billed ${parsed.data.period === "annual" ? "yearly" : "monthly"}.`);
    }
  }
  return back(schoolId, "Paddle accepted the change. It shows here as soon as Paddle confirms it; refresh in a minute.");
}

/** For the payment page: has Paddle's webhook turned the payment into an active plan yet? */
export async function checkoutStatus(schoolId: string): Promise<{ active: boolean; plan: string | null }> {
  if (!schoolOnly.safeParse({ schoolId }).success) return { active: false, plan: null };
  const owner = await ownerOf(schoolId);
  if (!owner) return { active: false, plan: null };
  const current = await currentSubscription(owner.supabase, schoolId);
  return { active: Boolean(current && ["active", "trialing"].includes(current.status)), plan: current?.plan ?? null };
}

export async function cancelSubscription(formData: FormData) {
  const schoolId = String(formData.get("schoolId") ?? "");
  const parsed = z.object({
    schoolId: z.string().uuid(),
    reason: z.enum(CANCEL_REASON_IDS),
    confirmName: z.string().trim().min(1).max(160),
    understood: z.literal("yes"),
  }).safeParse({
    schoolId,
    reason: formData.get("reason"),
    confirmName: formData.get("confirmName"),
    understood: formData.get("understood"),
  });
  const retry = (message: string): never => {
    const reason = encodeURIComponent(String(formData.get("reason") ?? ""));
    redirect(`/school/settings/cancel?school=${encodeURIComponent(schoolId)}&step=3&reason=${reason}&error=${encodeURIComponent(message)}`);
  };
  if (!parsed.success) return retry("Type the school name and tick the box to confirm.");
  const owner = await ownerOf(schoolId);
  if (!owner) return back(schoolId, "Only the school's owner can cancel.", "error");

  const { data: school } = await owner.supabase.from("schools").select("name").eq("id", schoolId).maybeSingle();
  if (!school || parsed.data.confirmName.toLocaleLowerCase() !== String(school.name).trim().toLocaleLowerCase()) {
    return retry("The name you typed does not match the school name.");
  }

  const paddleConfig = config();
  const current = await currentSubscription(owner.supabase, schoolId);
  if (!paddleConfig || !current || current.status === "canceled") return back(schoolId, "There is no subscription to cancel.", "error");

  try {
    await paddle(paddleConfig, "POST", `/subscriptions/${current.paddle_subscription_id}/cancel`, { effective_from: "next_billing_period" });
  } catch (error) {
    return retry(error instanceof PaddleError ? `Paddle refused the cancellation (${error.code}).` : "The cancellation could not be sent.");
  }
  revalidatePath("/school/settings");
  redirect(`/school/settings?school=${encodeURIComponent(schoolId)}&notice=${encodeURIComponent("The subscription is cancelled. The plan stays active until the end of the paid period, and you can undo this here until then.")}`);
}

/** Removes a scheduled cancellation, so the subscription renews as before. */
export async function keepSubscription(formData: FormData) {
  const schoolId = String(formData.get("schoolId") ?? "");
  if (!schoolOnly.safeParse({ schoolId }).success) return back(schoolId, "That request was incomplete.", "error");
  const owner = await ownerOf(schoolId);
  if (!owner) return back(schoolId, "Only the school's owner can do this.", "error");
  const paddleConfig = config();
  const current = await currentSubscription(owner.supabase, schoolId);
  if (!paddleConfig || !current || current.scheduled_action !== "cancel") return back(schoolId, "No cancellation is scheduled.", "error");
  try {
    await paddle(paddleConfig, "PATCH", `/subscriptions/${current.paddle_subscription_id}`, { scheduled_change: null });
  } catch {
    return back(schoolId, "Paddle did not accept the change. Try again.", "error");
  }
  if (formData.get("from") === "settings") {
    revalidatePath("/school/settings");
    redirect(`/school/settings?school=${encodeURIComponent(schoolId)}&notice=${encodeURIComponent("The subscription will renew as before.")}`);
  }
  return back(schoolId, "The subscription will renew as before.");
}

/** Paddle's own customer portal: payment method, invoices, billing details. */
export async function openBillingPortal(formData: FormData) {
  const schoolId = String(formData.get("schoolId") ?? "");
  if (!schoolOnly.safeParse({ schoolId }).success) return back(schoolId, "That request was incomplete.", "error");
  const owner = await ownerOf(schoolId);
  if (!owner) return back(schoolId, "Only the school's owner can open billing.", "error");
  const paddleConfig = config();
  const current = await currentSubscription(owner.supabase, schoolId);
  if (!paddleConfig || !current) return back(schoolId, "The school has no billing account yet.", "error");

  let url: string;
  try {
    const session = await paddle<{ urls: { general: { overview: string } } }>(
      paddleConfig, "POST", `/customers/${current.paddle_customer_id}/portal-sessions`,
      { subscription_ids: [current.paddle_subscription_id] },
    );
    url = session.urls.general.overview;
  } catch {
    return back(schoolId, "The billing portal could not be opened. Try again.", "error");
  }
  redirect(url);
}

/** Opens one invoice, after checking that the transaction belongs to this school. */
export async function openInvoice(formData: FormData) {
  const schoolId = String(formData.get("schoolId") ?? "");
  const transactionId = String(formData.get("transactionId") ?? "");
  if (!schoolOnly.safeParse({ schoolId }).success || !/^txn_[a-z0-9]+$/.test(transactionId)) return back(schoolId, "That invoice request was invalid.", "error");
  const owner = await ownerOf(schoolId);
  if (!owner) return back(schoolId, "Only the school's owner can open invoices.", "error");
  const paddleConfig = config();
  const current = await currentSubscription(owner.supabase, schoolId);
  if (!paddleConfig || !current) return back(schoolId, "The school has no billing account yet.", "error");

  let url: string | null = null;
  let owned = true;
  try {
    const transaction = await paddle<PaddleTransaction>(paddleConfig, "GET", `/transactions/${transactionId}`);
    owned = transaction.customer_id === current.paddle_customer_id;
    if (owned) url = (await paddle<{ url: string }>(paddleConfig, "GET", `/transactions/${transactionId}/invoice`)).url;
  } catch {
    url = null;
  }
  if (!owned) return back(schoolId, "That invoice is not this school's.", "error");
  if (!url) return back(schoolId, "The invoice is not available yet.", "error");
  redirect(url);
}
