"use client";

import Link from "next/link";
import { useState } from "react";
import { useFormStatus } from "react-dom";

import { changePlan } from "@/app/actions/billing";
import { Icon } from "@/components/ui/icon";
import { canChangeTo, PLANS, usd, type BillingPeriod, type PlanId } from "@/lib/plans";

const PERIODS: { id: BillingPeriod; label: string; note?: string }[] = [
  { id: "monthly", label: "Monthly" },
  { id: "annual", label: "Annual", note: "2 months free" },
];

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

  return (
    <div>
      <div aria-label="Billing period" className="flex w-fit rounded-full border border-line bg-surface p-1" role="group">
        {PERIODS.map((option) => {
          const on = period === option.id;
          return (
            <button
              aria-pressed={on}
              className={`flex min-h-11 items-center gap-2 rounded-full px-5 text-sm font-medium transition-colors ${on ? "bg-plant-800 text-white" : "text-ink-soft hover:bg-surface-muted"}`}
              key={option.id}
              onClick={() => setPeriod(option.id)}
              type="button"
            >
              {option.label}
              {option.note ? <span className="rounded-full bg-gold-100 px-2 py-0.5 text-xs font-semibold text-gold-700">{option.note}</span> : null}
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
                <p className="absolute -top-3.5 start-6 rounded-full bg-plant-600 px-3 py-1 text-xs font-semibold text-white">Your plan</p>
              ) : plan.popular ? (
                <p className="absolute -top-3.5 start-6 rounded-full bg-gold-300 px-3 py-1 text-xs font-semibold text-charcoal">Most popular</p>
              ) : null}

              <h3 className="text-xl font-semibold text-ink" id={`sub-plan-${plan.id}`}>{plan.name}</h3>
              <p className="mt-1 text-sm text-ink-muted">{plan.audience}</p>

              <p aria-live="polite" className="mt-5 flex items-baseline gap-1.5">
                <span className="text-4xl font-semibold tabular-nums text-ink">{usd(plan[period])}</span>
                <span className="text-sm text-ink-muted">{period === "annual" ? "/ year" : "/ month"}</span>
              </p>
              <p className="mt-1 min-h-5 text-sm text-plant-600">
                {period === "annual" ? `You save ${usd(saving)} a year` : `or ${usd(plan.annual)} a year`}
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
                <Limit label="teachers" value={plan.limits.teachers} />
                <Limit label="classes" value={plan.limits.classes} />
                <Limit label="students per class" value={plan.limits.studentsPerClass} />
                <Limit label="teachers per class" value={plan.limits.teachersPerClass} />
              </ul>

              <ul className="mt-6 space-y-2.5 text-sm">
                {plan.includes ? <li className="font-semibold text-ink">{plan.includes}, plus:</li> : null}
                {plan.features.map((feature) => (
                  <li className={`flex items-start gap-2.5 ${feature.soon ? "text-ink-muted" : "text-ink-soft"}`} key={feature.label}>
                    <Icon className={`mt-0.5 shrink-0 ${feature.soon ? "text-ink-muted" : "text-plant-600"}`} name={feature.soon ? "seedling" : "check"} size={16} />
                    <span>{feature.label}{feature.soon ? ", coming later" : ""}</span>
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

function Limit({ value, label }: { value: number; label: string }) {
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
  const full = "flex min-h-12 w-full items-center justify-center rounded-full px-6 text-base font-semibold";
  if (exact) {
    return <p className={`${full} border border-plant-600 text-plant-600`}><Icon className="me-2" name="check" size={16} />Current plan</p>;
  }
  if (mode === "checkout" && clientToken) {
    return (
      <Link className={`${full} press bg-plant-600 text-white hover:bg-plant-700`} href={`/school/subscription/checkout?school=${schoolId}&plan=${plan}&period=${period}`}>
        Subscribe to {name}
      </Link>
    );
  }
  if (mode === "change" && current) {
    if (!canChangeTo(current, { plan, period })) {
      return (
        <p className={`${full} cursor-default bg-surface-muted text-sm font-medium text-ink-muted`}>
          {direction === "down" ? "Smaller than your plan" : "Not available mid-year"}
        </p>
      );
    }
    const label = direction === "up" ? `Upgrade to ${name}` : "Switch to yearly";
    return (
      <form
        action={changePlan}
        onSubmit={(event) => {
          const note = "Paddle charges the difference today, for the rest of the current period.";
          if (!window.confirm(`Change the school's plan to ${name}, billed ${period === "annual" ? "yearly" : "monthly"}?\n\n${note}`)) event.preventDefault();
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
  return (
    <button aria-busy={pending} className={`${className} disabled:opacity-60`} disabled={pending} type="submit">
      {pending ? "Changing the plan…" : label}
    </button>
  );
}
