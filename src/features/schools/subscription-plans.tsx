"use client";

import Link from "next/link";
import { useState } from "react";
import { useFormStatus } from "react-dom";

import { changePlan } from "@/app/actions/billing";
import { Icon } from "@/components/ui/icon";
import { useI18n } from "@/i18n/client";
import { pricing } from "@/i18n/messages/pricing";
import { schoolSubscription } from "@/i18n/messages/school-subscription";
import { canChangeTo, formatUsd, PLANS, type BillingPeriod, type PlanId } from "@/lib/plans";

const PERIODS: BillingPeriod[] = ["monthly", "annual"];

/**
 * The three plans with a monthly / annual switch.
 * checkout: no subscription yet, each card opens Paddle checkout.
 * change:   an active subscription, each card switches plan through Paddle.
 * view:     the plans only (not the owner, or payment is not set up).
 */
export function SubscriptionPlans({ mode, current, schoolId, clientToken }: {
  mode: "checkout" | "change" | "view";
  current: { plan: string; period: string } | null;
  schoolId: string;
  clientToken?: string;
}) {
  const [period, setPeriod] = useState<BillingPeriod>(current?.period === "annual" ? "annual" : "monthly");
  const currentRank = PLANS.findIndex((plan) => plan.id === current?.plan);
  const { m, fmt, locale } = useI18n(schoolSubscription);
  const copy = useI18n(pricing).m;
  const t = m.switcher;
  const usd = (amount: number) => formatUsd(amount, locale);

  return (
    <div>
      <div aria-label={t.period} className="flex w-fit rounded-full border border-line bg-surface p-1" role="group">
        {PERIODS.map((option) => {
          const on = period === option;
          return (
            <button
              aria-pressed={on}
              className={`flex min-h-11 items-center gap-2 rounded-full px-5 text-sm font-medium transition-colors ${on ? "bg-plant-800 text-white" : "text-ink-soft hover:bg-surface-muted"}`}
              key={option}
              onClick={() => setPeriod(option)}
              type="button"
            >
              {option === "annual" ? t.annual : t.monthly}
              {option === "annual" ? <span className="rounded-full bg-gold-100 px-2 py-0.5 text-xs font-semibold text-gold-700">{t.free}</span> : null}
            </button>
          );
        })}
      </div>

      <div className="mt-6 grid items-stretch gap-5 lg:grid-cols-3">
        {PLANS.map((plan, index) => {
          const isCurrent = current?.plan === plan.id;
          const exact = isCurrent && current?.period === period;
          const saving = plan.monthly * 12 - plan.annual;
          return (
            <article
              aria-labelledby={`sub-plan-${plan.id}`}
              className={`relative flex flex-col rounded-xl bg-surface p-6 ${isCurrent ? "border-2 border-plant-600" : plan.popular ? "border-2 border-gold-300" : "border border-line"}`}
              key={plan.id}
            >
              {isCurrent ? (
                <p className="absolute -top-3.5 start-6 rounded-full bg-plant-600 px-3 py-1 text-xs font-semibold text-white">{t.yourPlan}</p>
              ) : plan.popular ? (
                <p className="absolute -top-3.5 start-6 rounded-full bg-gold-300 px-3 py-1 text-xs font-semibold text-charcoal">{t.popular}</p>
              ) : null}

              <h3 className="text-xl font-semibold text-ink" id={`sub-plan-${plan.id}`}>{plan.name}</h3>
              <p className="mt-1 text-sm text-ink-muted">{copy.plans[plan.id].audience}</p>

              <p aria-live="polite" className="mt-5 flex items-baseline gap-1.5">
                <span className="text-4xl font-semibold tabular-nums text-ink">{usd(plan[period])}</span>
                <span className="text-sm text-ink-muted">{period === "annual" ? t.perYear : t.perMonth}</span>
              </p>
              <p className="mt-1 min-h-5 text-sm text-plant-600">
                {period === "annual" ? fmt.fill(t.save, { amount: usd(saving) }) : fmt.fill(t.orYearly, { amount: usd(plan.annual) })}
              </p>

              <div className="mt-5">
                <PlanAction
                  clientToken={clientToken}
                  current={current}
                  direction={currentRank < 0 ? "new" : index > currentRank ? "up" : index < currentRank ? "down" : "same"}
                  exact={exact}
                  mode={mode}
                  name={plan.name}
                  period={period}
                  plan={plan.id}
                  schoolId={schoolId}
                />
              </div>

              <ul className="mt-6 grid grid-cols-2 gap-3 rounded-lg bg-surface-muted p-4 text-sm">
                <Limit label={t.limits.teachers} value={fmt.number(plan.limits.teachers)} />
                <Limit label={t.limits.classes} value={fmt.number(plan.limits.classes)} />
                <Limit label={t.limits.studentsPerClass} value={fmt.number(plan.limits.studentsPerClass)} />
                <Limit label={t.limits.teachersPerClass} value={fmt.number(plan.limits.teachersPerClass)} />
              </ul>

              <ul className="mt-6 space-y-2.5 text-sm">
                {plan.includes ? <li className="font-semibold text-ink">{fmt.fill(t.includesPlus, { includes: copy.plans[plan.id].includes })}</li> : null}
                {plan.features.map((feature) => (
                  <li className={`flex items-start gap-2.5 ${feature.soon ? "text-ink-muted" : "text-ink-soft"}`} key={feature.key}>
                    <Icon className={`mt-0.5 shrink-0 ${feature.soon ? "text-ink-muted" : "text-plant-600"}`} name={feature.soon ? "seedling" : "check"} size={16} />
                    <span>{feature.soon ? fmt.fill(t.comingLater, { feature: copy.features[feature.key] }) : copy.features[feature.key]}</span>
                  </li>
                ))}
              </ul>
            </article>
          );
        })}
      </div>
    </div>
  );
}

function Limit({ value, label }: { value: string; label: string }) {
  return (
    <li>
      <span className="block text-lg font-semibold tabular-nums text-ink">{value}</span>
      <span className="text-ink-muted">{label}</span>
    </li>
  );
}

function PlanAction({ mode, plan, name, period, schoolId, clientToken, direction, exact, current }: {
  mode: "checkout" | "change" | "view";
  current: { plan: string; period: string } | null;
  plan: PlanId;
  name: string;
  period: BillingPeriod;
  schoolId: string;
  clientToken?: string;
  direction: "new" | "up" | "down" | "same";
  exact: boolean;
}) {
  const { m, fmt } = useI18n(schoolSubscription);
  const t = m.switcher;
  const full = "flex min-h-12 w-full items-center justify-center rounded-full px-6 text-base font-semibold";
  if (exact) {
    return <p className={`${full} border border-plant-600 text-plant-600`}><Icon className="me-2" name="check" size={16} />{t.currentPlan}</p>;
  }
  if (mode === "checkout" && clientToken) {
    return (
      <Link className={`${full} press bg-plant-600 text-white hover:bg-plant-700`} href={`/school/subscription/checkout?school=${schoolId}&plan=${plan}&period=${period}`}>
        {fmt.fill(t.subscribe, { plan: name })}
      </Link>
    );
  }
  if (mode === "change" && current) {
    if (!canChangeTo(current, { plan, period })) {
      return (
        <p className={`${full} cursor-default bg-surface-muted text-sm font-medium text-ink-muted`}>
          {direction === "down" ? t.smaller : t.notMidYear}
        </p>
      );
    }
    const label = direction === "up" ? fmt.fill(t.upgrade, { plan: name }) : t.toYearly;
    return (
      <form
        action={changePlan}
        onSubmit={(event) => {
          const question = fmt.fill(period === "annual" ? t.confirmYearly : t.confirmMonthly, { plan: name });
          if (!window.confirm(`${question}\n\n${t.confirmNote}`)) event.preventDefault();
        }}
      >
        <input name="schoolId" type="hidden" value={schoolId} />
        <input name="plan" type="hidden" value={plan} />
        <input name="period" type="hidden" value={period} />
        <ChangeButton className={`${full} press bg-plant-600 text-white hover:bg-plant-700`} label={label} />
      </form>
    );
  }
  return null;
}

/** Disabled while the change is with Paddle, so a second click cannot send it twice. */
function ChangeButton({ className, label }: { className: string; label: string }) {
  const { pending } = useFormStatus();
  const { m } = useI18n(schoolSubscription);
  return (
    <button aria-busy={pending} className={`${className} disabled:opacity-60`} disabled={pending} type="submit">
      {pending ? m.switcher.changing : label}
    </button>
  );
}
