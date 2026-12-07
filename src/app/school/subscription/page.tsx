import Link from "next/link";

import { keepSubscription, openBillingPortal, openInvoice } from "@/app/actions/billing";
import { Alert } from "@/components/ui";
import { Icon } from "@/components/ui/icon";
import { NoSchool, SchoolFrame } from "@/features/schools/school-frame";
import { SubscriptionPlans } from "@/features/schools/subscription-plans";
import { planForPrice, readPaddleConfig } from "@/lib/billing/config";
import { paddle, type PaddleTransaction } from "@/lib/billing/paddle-api";
import type { Locale } from "@/i18n/config";
import type { Messages } from "@/i18n/define";
import { formatCurrency, type Formatter } from "@/i18n/format";
import { schoolSubscription } from "@/i18n/messages/school-subscription";
import { getI18n } from "@/i18n/server";
import { findPlan, formatUsd } from "@/lib/plans";
import { loadSchool } from "@/lib/schools/load";
import { loadSchoolOverview, type SchoolOverview } from "@/lib/schools/overview";

type SearchParams = Promise<{ school?: string; notice?: string; error?: string }>;
type BillingRow = {
  paddle_subscription_id: string; paddle_customer_id: string; status: string; plan: string; billing_period: string;
  current_period_end: string | null; scheduled_action: string | null; scheduled_at: string | null;
};
type Pill = { label: string; tone: "good" | "warn" | "bad" | "quiet" };
type Text = Messages<typeof schoolSubscription.en>;

export default async function SchoolSubscriptionPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const loaded = await loadSchool(params.school);
  if (!loaded?.context?.canManage) return <NoSchool managersOnly={Boolean(loaded?.context)} />;
  const { supabase, context } = loaded;
  const { m, fmt, locale } = await getI18n(schoolSubscription);
  const t = m.page;
  const txnStatus = (status: string) => (t.txn as Record<string, string>)[status] ?? status;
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
    <SchoolFrame context={context} error={params.error} notice={params.notice} title={t.title}>
      {overview ? <CurrentPlan fmt={fmt} hidden={hidden} isOwner={isOwner && billing.ok} locale={locale} overview={overview} sub={live ? sub : null} t={m.current} /> : <Alert tone="error">{t.loadFailed}</Alert>}

      {sub && live && sub.status === "past_due" ? (
        <Alert tone="error">{t.pastDue}</Alert>
      ) : null}
      {sub && live && sub.scheduled_action === "cancel" ? (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-gold-300 bg-gold-50 p-5">
          <p className="text-sm leading-6 text-ink">
            <span className="font-semibold">{sub.scheduled_at ? fmt.fill(t.endsOn, { date: fmt.date(sub.scheduled_at) }) : t.endsAtPeriodEnd}</span>{" "}
            {t.untilThen}
          </p>
          {isOwner && billing.ok ? (
            <form action={keepSubscription}>{hidden}<button className="press min-h-11 rounded-full bg-plant-600 px-5 text-sm font-semibold text-white hover:bg-plant-700" type="submit">{t.keep}</button></form>
          ) : null}
        </div>
      ) : null}

      <section aria-labelledby="plans" className="space-y-4">
        <div>
          <h2 className="t-section" id="plans">{mode === "checkout" ? t.choosePlan : mode === "change" ? t.changePlan : t.plans}</h2>
          <p className="mt-1 text-sm text-ink-muted">
            {mode === "checkout"
              ? t.checkoutNote
              : mode === "change"
                ? t.changeNote
                : !billing.ok
                  ? t.notSetUp
                  : t.ownerOnly}
          </p>
        </div>
        <SubscriptionPlans clientToken={billing.ok ? billing.config.clientToken : undefined} current={current} mode={mode} schoolId={schoolId} />
      </section>

      {history && history.length ? (
        <section aria-labelledby="history" className="rounded-xl border border-line bg-surface">
          <h2 className="t-section px-5 pt-5 sm:px-6" id="history">{t.history}</h2>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[34rem] text-sm">
              <thead>
                <tr className="border-b border-line text-start text-ink-muted">
                  <th className="px-5 py-2 text-start font-medium sm:px-6" scope="col">{t.columns.date}</th>
                  <th className="px-3 py-2 text-start font-medium" scope="col">{t.columns.plan}</th>
                  <th className="px-3 py-2 text-end font-medium" scope="col">{t.columns.amount}</th>
                  <th className="px-3 py-2 text-start font-medium" scope="col">{t.columns.status}</th>
                  <th className="px-5 py-2 text-end font-medium sm:px-6" scope="col"><span className="sr-only">{t.columns.invoice}</span></th>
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
                      <td className="px-5 py-3 text-ink sm:px-6">{fmt.date(txn.billed_at ?? txn.created_at)}</td>
                      <td className="px-3 py-3 text-ink-soft">{bought ? fmt.fill(t.planPeriod, { plan: findPlan(bought.plan)?.name ?? bought.plan, period: bought.period === "annual" ? m.yearly : m.monthly }) : m.dash}</td>
                      <td className="px-3 py-3 text-end font-medium tabular-nums text-ink">{total && currency ? money(Number(total) / 100, currency, locale) : m.dash}</td>
                      <td className="px-3 py-3"><StatusPill pill={{ label: txnStatus(txn.status), tone: paid ? "good" : txn.status === "past_due" ? "bad" : "quiet" }} /></td>
                      <td className="px-5 py-3 text-end sm:px-6">
                        {paid ? (
                          <form action={openInvoice}>{hidden}<input name="transactionId" type="hidden" value={txn.id} /><button className="min-h-11 font-semibold text-plant-600 underline-offset-4 hover:underline" type="submit">{t.invoice}</button></form>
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
        <p className="text-sm text-ink-muted">
          {fmt.rich(t.toCancel, { link: (chunk) => <Link className="underline underline-offset-4 hover:text-ink" href={`/school/settings/cancel?school=${schoolId}`}>{chunk}</Link> })}
        </p>
      ) : null}

      {billing.ok ? (
        <p className="flex items-center gap-2 text-sm text-ink-muted">
          <Icon className="shrink-0" name="lock" size={16} />
          {t.paddleNote}
        </p>
      ) : null}
    </SchoolFrame>
  );
}

function CurrentPlan({ overview, sub, isOwner, hidden, t, fmt, locale }: {
  overview: SchoolOverview; sub: BillingRow | null; isOwner: boolean; hidden: React.ReactNode; t: Text["current"]; fmt: Formatter; locale: Locale;
}) {
  const plan = findPlan(overview.plan);
  const annual = (sub?.billing_period ?? overview.billing_period) === "annual";
  const pill: Pill = !plan
    ? { label: t.noPlan, tone: "quiet" }
    : sub?.status === "past_due"
      ? { label: t.overdue, tone: "warn" }
      : sub?.scheduled_action === "cancel"
        ? { label: t.ending, tone: "warn" }
        : !overview.plan_active
          ? { label: t.ended, tone: "bad" }
          : sub
            ? { label: t.active, tone: "good" }
            : { label: t.pilot, tone: "quiet" };

  return (
    <section aria-labelledby="current-plan" className="overflow-hidden rounded-2xl bg-plant-800 text-white">
      <div className="grid gap-8 p-6 sm:p-8 lg:grid-cols-[3fr_2fr]">
        <div>
          <p className="text-sm font-medium text-white/70">{t.label}</p>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <h2 className="text-4xl font-semibold" id="current-plan">{plan ? plan.name : t.noPlanYet}</h2>
            <StatusPill dark pill={pill} />
          </div>
          {plan ? (
            <p className="mt-3 text-lg">
              <span className="font-semibold tabular-nums">{formatUsd(annual ? plan.annual : plan.monthly, locale)}</span>
              <span className="text-white/70">{annual ? t.aYear : t.aMonth}</span>
            </p>
          ) : null}
          <p className="mt-2 text-sm leading-6 text-white/80">
            {!plan
              ? t.chooseBelow
              : !overview.plan_active
                ? fmt.fill(t.endedOn, { date: fmt.date(overview.valid_until!) })
                : sub?.scheduled_action === "cancel" && sub.scheduled_at
                  ? fmt.fill(t.endsOn, { date: fmt.date(sub.scheduled_at) })
                  : sub?.current_period_end
                    ? fmt.fill(t.renewsOn, { date: fmt.date(sub.current_period_end) })
                    : overview.valid_until ? fmt.fill(t.activeUntil, { date: fmt.date(overview.valid_until) }) : t.activeNoEnd}
          </p>
          {isOwner && sub ? (
            <form action={openBillingPortal} className="mt-6">
              {hidden}
              <button className="press inline-flex min-h-11 items-center gap-2 rounded-full bg-white px-5 text-sm font-semibold text-plant-800 hover:bg-white/90" type="submit">
                {t.portal}
                <Icon name="arrow-right" size={16} />
              </button>
            </form>
          ) : null}
        </div>

        {overview.max_teachers !== null && overview.max_classes !== null ? (
          <div className="space-y-5 rounded-xl bg-white/10 p-5">
            <Meter fmt={fmt} label={t.teachers} max={overview.max_teachers} t={t} used={overview.teachers} />
            <Meter fmt={fmt} label={t.classes} max={overview.max_classes} t={t} used={overview.classes} />
            <dl className="grid grid-cols-2 gap-4 border-t border-white/15 pt-4 text-sm">
              <div><dt className="text-white/70">{t.studentsPerClass}</dt><dd className="text-xl font-semibold tabular-nums">{overview.max_students_per_class === null ? null : fmt.number(overview.max_students_per_class)}</dd></div>
              <div><dt className="text-white/70">{t.teachersPerClass}</dt><dd className="text-xl font-semibold tabular-nums">{overview.max_teachers_per_class === null ? null : fmt.number(overview.max_teachers_per_class)}</dd></div>
            </dl>
          </div>
        ) : null}
      </div>
    </section>
  );
}

/** The bar fills from the reading start. */
function Meter({ label, used, max, t, fmt }: { label: string; used: number; max: number; t: Text["current"]; fmt: Formatter }) {
  const pct = Math.min(100, Math.round((used / max) * 100));
  const full = used >= max;
  return (
    <div>
      <div className="flex items-baseline justify-between text-sm">
        <span className="font-medium">{label}</span>
        <span className="tabular-nums text-white/80">{fmt.rich(t.usedOf, { used: (chunk) => <span className="font-semibold text-white">{chunk}</span> }, { used: fmt.number(used), max: fmt.number(max) })}</span>
      </div>
      <div aria-label={fmt.fill(t.meterLabel, { label, used: fmt.number(used), max: fmt.number(max) })} aria-valuemax={max} aria-valuemin={0} aria-valuenow={used} className="mt-2 h-2 overflow-hidden rounded-full bg-white/15" role="meter">
        <div className={`h-full rounded-full ${full ? "bg-gold-300" : "bg-plant-300"}`} style={{ width: `${pct}%` }} />
      </div>
      {full ? <p className="mt-1 text-xs text-gold-100">{t.full}</p> : null}
    </div>
  );
}

function StatusPill({ pill, dark = false }: { pill: Pill; dark?: boolean }) {
  const tones = dark
    ? { good: "bg-plant-300 text-plant-800", warn: "bg-gold-300 text-charcoal", bad: "bg-white text-danger-700", quiet: "bg-white/15 text-white" }
    : { good: "bg-plant-100 text-plant-700", warn: "bg-gold-100 text-gold-700", bad: "bg-danger-700/10 text-danger-700", quiet: "bg-surface-muted text-ink-soft" };
  return <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${tones[pill.tone]}`}>{pill.label}</span>;
}

/** English keeps its en-US amounts ("$229.00"); Arabic uses the Arabic currency format. */
function money(amount: number, currency: string, locale: Locale) {
  try {
    return locale === "en" ? new Intl.NumberFormat("en-US", { style: "currency", currency }).format(amount) : formatCurrency(locale, amount, currency);
  } catch {
    return `${amount.toFixed(2)} ${currency}`;
  }
}
