"use client";

import { useState } from "react";

import { Icon } from "@/components/ui/icon";
import { useI18n } from "@/i18n/client";
import { pricing } from "@/i18n/messages/pricing";
import { formatUsd, PLANS, type BillingPeriod } from "@/lib/plans";

const PERIODS: BillingPeriod[] = ["monthly", "annual"];

export function PlanCards({ hrefs }: { hrefs: Record<string, string> }) {
  const [period, setPeriod] = useState<BillingPeriod>("monthly");
  const { m, fmt, locale } = useI18n(pricing);
  const t = m.cards;

  return (
    <>
      <fieldset className="mx-auto flex w-fit rounded-full bg-white/10 p-1">
        <legend className="sr-only">{t.period}</legend>
        {PERIODS.map((option) => (
          <label
            className="press relative flex min-h-11 cursor-pointer items-center rounded-full px-5 text-sm font-medium text-white has-[:checked]:bg-white has-[:checked]:text-[var(--color-plant-800)] has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-gold-300"
            key={option}
          >
            <input checked={period === option} className="sr-only" name="period" onChange={() => setPeriod(option)} type="radio" value={option} />
            {option === "annual" ? t.annual : t.monthly}
          </label>
        ))}
      </fieldset>

      <div className="mt-10 grid items-start gap-5 lg:grid-cols-3">
        {PLANS.map((plan) => (
          <article
            aria-labelledby={`plan-${plan.id}`}
            className={`relative flex h-full flex-col rounded-xl bg-surface p-6 text-ink sm:p-8 ${plan.popular ? "border-2 border-gold-300 shadow-lift" : "border border-line"}`}
            key={plan.id}
          >
            {plan.popular ? <p className="absolute -top-4 start-6 rounded-full bg-gold-300 px-4 py-1 text-sm font-semibold text-charcoal sm:start-8">{t.popular}</p> : null}
            <h2 className="text-2xl font-semibold" id={`plan-${plan.id}`}>{plan.name}</h2>
            <p className="mt-1 text-sm text-ink-muted">{m.plans[plan.id].audience}</p>
            <p aria-live="polite" className="mt-6">
              <span className="text-4xl font-semibold tabular-nums">{formatUsd(plan[period], locale)}</span>{" "}
              <span className="text-sm text-ink-muted">{period === "annual" ? t.perYear : t.perMonth}</span>
            </p>
            <a
              className={`press mt-6 flex min-h-12 items-center justify-center rounded-full px-6 text-base font-semibold ${plan.popular ? "bg-plant-600 text-white hover:bg-plant-700" : "border border-line-strong text-ink hover:bg-mint-50"}`}
              href={hrefs[plan.id]}
            >
              {fmt.fill(t.start, { plan: plan.name })}
            </a>
            <ul className="mt-6 space-y-2 rounded-lg bg-lime-100 p-4 text-sm font-medium text-ink">
              <li>{fmt.fill(t.teachersClasses, { teachers: fmt.number(plan.limits.teachers), classes: fmt.number(plan.limits.classes) })}</li>
              <li>{fmt.fill(t.studentsEach, { n: fmt.number(plan.limits.studentsPerClass) })}</li>
              <li>{fmt.fill(t.teachersEach, { n: fmt.number(plan.limits.teachersPerClass) })}</li>
            </ul>
            <ul className="mt-6 space-y-3 text-base">
              {plan.includes ? <li className="font-semibold">{fmt.fill(t.includesPlus, { includes: m.plans[plan.id].includes })}</li> : null}
              {plan.features.map((feature) => (
                <li className={`flex items-start gap-3 ${feature.soon ? "text-ink-muted" : ""}`} key={feature.key}>
                  <Icon className={`mt-0.5 shrink-0 ${feature.soon ? "text-ink-muted" : "text-plant-600"}`} name={feature.soon ? "seedling" : "check"} size={20} />
                  <span>{m.features[feature.key]}{feature.soon ? <span className="block text-sm">{t.comingLater}</span> : null}</span>
                </li>
              ))}
            </ul>
          </article>
        ))}
      </div>
    </>
  );
}
