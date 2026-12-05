import { cancelSubscription, keepSubscription, openBillingPortal, openInvoice } from "@/app/actions/billing";
import { Alert } from "@/components/ui";
import { Icon } from "@/components/ui/icon";
import { NoSchool, SchoolFrame } from "@/features/schools/school-frame";
import { SubscriptionPlans } from "@/features/schools/subscription-plans";
import { planForPrice, readPaddleConfig } from "@/lib/billing/config";
import { paddle, type PaddleTransaction } from "@/lib/billing/paddle-api";
import { findPlan, usd } from "@/lib/plans";
import { loadSchool } from "@/lib/schools/load";
import { day, loadSchoolOverview, type SchoolOverview } from "@/lib/schools/overview";

type SearchParams = Promise<{ school?: string; notice?: string; error?: string }>;
type BillingRow = {
  paddle_subscription_id: string; paddle_customer_id: string; status: string; plan: string; billing_period: string;
  current_period_end: string | null; scheduled_action: string | null; scheduled_at: string | null;
};
type Pill = { label: string; tone: "good" | "warn" | "bad" | "quiet" };

const TXN_STATUS: Record<string, string> = {
  completed: "Paid", paid: "Paid", billed: "Billed", past_due: "Overdue", canceled: "Canceled", draft: "Not paid", ready: "Not paid",
};

export default async function SchoolSubscriptionPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const loaded = await loadSchool(params.school);
  if (!loaded?.context?.canManage) return <NoSchool managersOnly={Boolean(loaded?.context)} />;
  const { supabase, context } = loaded;
  const schoolId = context.school.id;
  const overview = await loadSchoolOverview(supabase, schoolId);
  const plan = findPlan(overview?.plan);
  const isOwner = context.membership.school_role === "owner";
  const billing = readPaddleConfig();
  const { data: subscription } = await supabase
    .from("billing_subscriptions")
    .select("paddle_subscription_id, paddle_customer_id, status, plan, billing_period, current_period_end, scheduled_action, scheduled_at")
    .eq("school_id", schoolId)
    .maybeSingle();
  const sub = subscription as BillingRow | null;
  const live = Boolean(sub && sub.status !== "canceled");

  let history: PaddleTransaction[] | null = null;
  if (billing.ok && isOwner && sub) {
    try {
      history = await paddle<PaddleTransaction[]>(billing.config, "GET", `/transactions?customer_id=${sub.paddle_customer_id}&per_page=10&order_by=created_at[DESC]`);
    } catch {
      history = null;
    }
  }

  const mode = !billing.ok || !isOwner ? "view" : live && sub && ["active", "trialing"].includes(sub.status) ? "change" : live ? "view" : "checkout";
  const current = live && sub ? { plan: sub.plan, period: sub.billing_period } : plan && overview ? { plan: plan.id, period: overview.billing_period ?? "monthly" } : null;
  const hidden = <input name="schoolId" type="hidden" value={schoolId} />;

  return (
    <SchoolFrame context={context} error={params.error} notice={params.notice} title="Subscription">
      {overview ? <CurrentPlan hidden={hidden} isOwner={isOwner && billing.ok} overview={overview} sub={live ? sub : null} /> : <Alert tone="error">The subscription could not be loaded.</Alert>}

      {sub && live && sub.status === "past_due" ? (
        <Alert tone="error">Paddle could not take the last payment and is trying again. The school keeps its plan for 7 days. Update the payment method to keep it.</Alert>
      ) : null}
      {sub && live && sub.scheduled_action === "cancel" ? (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-gold-300 bg-gold-50 p-5">
          <p className="text-sm leading-6 text-ink">
            <span className="font-semibold">The subscription ends{sub.scheduled_at ? ` on ${day(sub.scheduled_at)}` : " at the end of the period"}.</span>{" "}
            Until then everything works. After it, members keep their access but nobody new can be added.
          </p>
          {isOwner && billing.ok ? (
            <form action={keepSubscription}>{hidden}<button className="press min-h-11 rounded-full bg-plant-600 px-5 text-sm font-semibold text-white hover:bg-plant-700" type="submit">Keep the subscription</button></form>
          ) : null}
        </div>
      ) : null}

      <section aria-labelledby="plans" className="space-y-4">
        <div>
          <h2 className="t-section" id="plans">{mode === "checkout" ? "Choose a plan" : mode === "change" ? "Change plan" : "Plans"}</h2>
          <p className="mt-1 text-sm text-ink-muted">
            {mode === "checkout"
              ? "One price for the whole school. Pay monthly, or yearly and get two months free."
              : mode === "change"
                ? "You can move up to a bigger plan or to yearly billing. It starts straight away and Paddle charges only the difference. Moving down is not available during a subscription."
                : !billing.ok
                  ? "Online payment is not set up on this server yet."
                  : "Only the school's owner can subscribe, change or cancel."}
          </p>
        </div>
        <SubscriptionPlans clientToken={billing.ok ? billing.config.clientToken : undefined} current={current} mode={mode} schoolId={schoolId} />
      </section>

      {history && history.length ? (
        <section aria-labelledby="history" className="rounded-xl border border-line bg-surface">
          <h2 className="t-section px-5 pt-5 sm:px-6" id="history">Billing history</h2>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[34rem] text-sm">
              <thead>
                <tr className="border-b border-line text-start text-ink-muted">
                  <th className="px-5 py-2 text-start font-medium sm:px-6" scope="col">Date</th>
                  <th className="px-3 py-2 text-start font-medium" scope="col">Plan</th>
                  <th className="px-3 py-2 text-end font-medium" scope="col">Amount</th>
                  <th className="px-3 py-2 text-start font-medium" scope="col">Status</th>
                  <th className="px-5 py-2 text-end font-medium sm:px-6" scope="col"><span className="sr-only">Invoice</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {history.map((txn) => {
                  const bought = billing.ok ? planForPrice(billing.config, txn.items?.[0]?.price?.id ?? "") : null;
                  const total = txn.details?.totals?.grand_total;
                  const currency = txn.details?.totals?.currency_code ?? txn.currency_code;
                  const paid = ["billed", "completed", "paid"].includes(txn.status);
                  return (
                    <tr key={txn.id}>
                      <td className="px-5 py-3 text-ink sm:px-6">{day(txn.billed_at ?? txn.created_at)}</td>
                      <td className="px-3 py-3 text-ink-soft">{bought ? `${findPlan(bought.plan)?.name}, ${bought.period === "annual" ? "yearly" : "monthly"}` : "—"}</td>
                      <td className="px-3 py-3 text-end font-medium tabular-nums text-ink">{total && currency ? money(Number(total) / 100, currency) : "—"}</td>
                      <td className="px-3 py-3"><StatusPill pill={{ label: TXN_STATUS[txn.status] ?? txn.status, tone: paid ? "good" : txn.status === "past_due" ? "bad" : "quiet" }} /></td>
                      <td className="px-5 py-3 text-end sm:px-6">
                        {paid ? (
                          <form action={openInvoice}>{hidden}<input name="transactionId" type="hidden" value={txn.id} /><button className="min-h-11 font-semibold text-plant-600 underline-offset-4 hover:underline" type="submit">Invoice</button></form>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {isOwner && billing.ok && sub && live && sub.scheduled_action !== "cancel" ? (
        <details className="group rounded-xl border border-line bg-surface p-5 sm:px-6">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 font-medium text-ink">
            Cancel the subscription
            <Icon className="text-ink-muted transition-transform group-open:rotate-90" name="chevron" size={16} />
          </summary>
          <p className="mt-3 max-w-[60ch] text-sm leading-6 text-ink-soft">
            Nothing changes until {sub.current_period_end ? day(sub.current_period_end) : "the end of the paid period"}. After that, members keep their access to what exists, but nobody new can be added and the plan&apos;s features stop. You can undo this until then.
          </p>
          <form action={cancelSubscription} className="mt-4">{hidden}<button className="min-h-11 rounded-full border border-danger-700 px-5 text-sm font-semibold text-danger-700 hover:bg-danger-700 hover:text-white" type="submit">Cancel at the end of the period</button></form>
        </details>
      ) : null}

      {billing.ok ? (
        <p className="flex items-center gap-2 text-sm text-ink-muted">
          <Icon className="shrink-0" name="lock" size={16} />
          Payments are handled by Paddle. NABTA never sees card details. Test mode (Sandbox): no real money is taken.
        </p>
      ) : null}
    </SchoolFrame>
  );
}

function CurrentPlan({ overview, sub, isOwner, hidden }: { overview: SchoolOverview; sub: BillingRow | null; isOwner: boolean; hidden: React.ReactNode }) {
  const plan = findPlan(overview.plan);
  const annual = (sub?.billing_period ?? overview.billing_period) === "annual";
  const pill: Pill = !plan
    ? { label: "No plan", tone: "quiet" }
    : sub?.status === "past_due"
      ? { label: "Payment overdue", tone: "warn" }
      : sub?.scheduled_action === "cancel"
        ? { label: "Ending", tone: "warn" }
        : !overview.plan_active
          ? { label: "Ended", tone: "bad" }
          : sub
            ? { label: "Active", tone: "good" }
            : { label: "Pilot, set by NABTA", tone: "quiet" };

  return (
    <section aria-labelledby="current-plan" className="overflow-hidden rounded-2xl bg-plant-800 text-white">
      <div className="grid gap-8 p-6 sm:p-8 lg:grid-cols-[3fr_2fr]">
        <div>
          <p className="text-sm font-medium text-white/70">Current plan</p>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <h2 className="text-4xl font-semibold" id="current-plan">{plan ? plan.name : "No plan yet"}</h2>
            <StatusPill dark pill={pill} />
          </div>
          {plan ? (
            <p className="mt-3 text-lg">
              <span className="font-semibold tabular-nums">{usd(annual ? plan.annual : plan.monthly)}</span>
              <span className="text-white/70">{annual ? " a year" : " a month"}</span>
            </p>
          ) : null}
          <p className="mt-2 text-sm leading-6 text-white/80">
            {!plan
              ? "Choose a plan below to add teachers, classes and students."
              : !overview.plan_active
                ? `Ended on ${day(overview.valid_until!)}. Members keep their access, but nobody new can be added.`
                : sub?.scheduled_action === "cancel" && sub.scheduled_at
                  ? `Ends on ${day(sub.scheduled_at)}.`
                  : sub?.current_period_end
                    ? `Renews on ${day(sub.current_period_end)}.`
                    : overview.valid_until ? `Active until ${day(overview.valid_until)}.` : "Active, with no end date."}
          </p>
          {isOwner && sub ? (
            <form action={openBillingPortal} className="mt-6">
              {hidden}
              <button className="press inline-flex min-h-11 items-center gap-2 rounded-full bg-white px-5 text-sm font-semibold text-plant-800 hover:bg-white/90" type="submit">
                Payment method and receipts
                <Icon name="arrow-right" size={16} />
              </button>
            </form>
          ) : null}
        </div>

        {overview.max_teachers !== null && overview.max_classes !== null ? (
          <div className="space-y-5 rounded-xl bg-white/10 p-5">
            <Meter label="Teachers" max={overview.max_teachers} used={overview.teachers} />
            <Meter label="Classes" max={overview.max_classes} used={overview.classes} />
            <dl className="grid grid-cols-2 gap-4 border-t border-white/15 pt-4 text-sm">
              <div><dt className="text-white/70">Students per class</dt><dd className="text-xl font-semibold tabular-nums">{overview.max_students_per_class}</dd></div>
              <div><dt className="text-white/70">Teachers per class</dt><dd className="text-xl font-semibold tabular-nums">{overview.max_teachers_per_class}</dd></div>
            </dl>
          </div>
        ) : null}
      </div>
    </section>
  );
}

function Meter({ label, used, max }: { label: string; used: number; max: number }) {
  const pct = Math.min(100, Math.round((used / max) * 100));
  const full = used >= max;
  return (
    <div>
      <div className="flex items-baseline justify-between text-sm">
        <span className="font-medium">{label}</span>
        <span className="tabular-nums text-white/80"><span className="font-semibold text-white">{used}</span> of {max}</span>
      </div>
      <div aria-label={`${label}: ${used} of ${max}`} aria-valuemax={max} aria-valuemin={0} aria-valuenow={used} className="mt-2 h-2 overflow-hidden rounded-full bg-white/15" role="meter">
        <div className={`h-full rounded-full ${full ? "bg-gold-300" : "bg-plant-300"}`} style={{ width: `${pct}%` }} />
      </div>
      {full ? <p className="mt-1 text-xs text-gold-100">Full. A bigger plan adds more.</p> : null}
    </div>
  );
}

function StatusPill({ pill, dark = false }: { pill: Pill; dark?: boolean }) {
  const tones = dark
    ? { good: "bg-plant-300 text-plant-800", warn: "bg-gold-300 text-charcoal", bad: "bg-white text-danger-700", quiet: "bg-white/15 text-white" }
    : { good: "bg-plant-100 text-plant-700", warn: "bg-gold-100 text-gold-700", bad: "bg-danger-700/10 text-danger-700", quiet: "bg-surface-muted text-ink-soft" };
  return <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${tones[pill.tone]}`}>{pill.label}</span>;
}

function money(amount: number, currency: string) {
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(amount);
  } catch {
    return `${amount.toFixed(2)} ${currency}`;
  }
}
