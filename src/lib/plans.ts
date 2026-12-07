// Relative imports: scripts/verify/check-paddle-prices.ts loads this file outside Next.js.
import { intlLocale, type Locale } from "../i18n/config";
import type { pricing } from "../i18n/messages/pricing";

/**
 * The approved NABTA plans. Prices are in US dollars (Paddle does not bill in AED).
 *
 * The limits here are for display. The database enforces its own copy
 * (`school_plan_catalog`, migration 054); scripts/phase11/check_plans.mjs fails
 * when the two differ.
 *
 * `label`, `audience` and `includes` are the English copy. Pages show the copy of the
 * interface language from the `pricing` catalogue: `features[feature.key]` and `plans[plan.id]`.
 */
export type PlanId = "core" | "growth" | "scale";
export type BillingPeriod = "monthly" | "annual";
export type PlanFeatureKey = keyof typeof pricing.en.features;
/** `soon` marks a part of the plan that is not built yet, so no page promises it as working. */
export type PlanFeature = { key: PlanFeatureKey; label: string; soon?: boolean };

export type Plan = {
  id: PlanId;
  name: string;
  audience: string;
  monthly: number;
  annual: number;
  popular?: boolean;
  limits: { teachers: number; classes: number; studentsPerClass: number; teachersPerClass: number };
  includes?: string;
  features: PlanFeature[];
};

export const PLANS: Plan[] = [
  {
    id: "core",
    name: "Core",
    audience: "For a small school getting started", // i18n-ignore: English reference copy; pages read the catalogue
    monthly: 99,
    annual: 990,
    limits: { teachers: 10, classes: 5, studentsPerClass: 20, teachersPerClass: 8 },
    features: [
      { key: "platform", label: "Core learning platform" }, // i18n-ignore: English reference copy; pages read the catalogue
      { key: "lessons", label: "Lessons, assignments and assessments" }, // i18n-ignore: English reference copy; pages read the catalogue
      { key: "basicAi", label: "Basic AI capabilities" }, // i18n-ignore: English reference copy; pages read the catalogue
      { key: "progress", label: "Student progress" }, // i18n-ignore: English reference copy; pages read the catalogue
      { key: "basicReporting", label: "Basic reporting" }, // i18n-ignore: English reference copy; pages read the catalogue
      { key: "axisCore", label: "NABTA Axis Core: finds where a class needs help" }, // i18n-ignore: English reference copy; pages read the catalogue
      { key: "help", label: "Help center and a setup checklist" }, // i18n-ignore: English reference copy; pages read the catalogue
    ],
  },
  {
    id: "growth",
    name: "Growth",
    audience: "For a school that acts on its results", // i18n-ignore: English reference copy; pages read the catalogue
    monthly: 229,
    annual: 2290,
    popular: true,
    limits: { teachers: 30, classes: 15, studentsPerClass: 25, teachersPerClass: 8 },
    includes: "Everything in Core", // i18n-ignore: English reference copy; pages read the catalogue
    features: [
      { key: "advancedAi", label: "Advanced AI capabilities" }, // i18n-ignore: English reference copy; pages read the catalogue
      { key: "analytics", label: "Advanced analytics: how teachers and classes use NABTA" }, // i18n-ignore: English reference copy; pages read the catalogue
      { key: "recommendations", label: "Learning recommendations" }, // i18n-ignore: English reference copy; pages read the catalogue
      { key: "interventions", label: "Educational interventions" }, // i18n-ignore: English reference copy; pages read the catalogue
      { key: "crossClass", label: "Cross-class reporting" }, // i18n-ignore: English reference copy; pages read the catalogue
      { key: "axisExpanded", label: "NABTA Axis Expanded: prepares practice and compares the result" }, // i18n-ignore: English reference copy; pages read the catalogue
    ],
  },
  {
    id: "scale",
    name: "Scale",
    audience: "For a large school led by evidence", // i18n-ignore: English reference copy; pages read the catalogue
    monthly: 499,
    annual: 4990,
    limits: { teachers: 60, classes: 30, studentsPerClass: 30, teachersPerClass: 10 },
    includes: "Everything in Growth", // i18n-ignore: English reference copy; pages read the catalogue
    features: [
      { key: "institutional", label: "Institutional analytics" }, // i18n-ignore: English reference copy; pages read the catalogue
      { key: "intelligence", label: "School Intelligence Dashboard" }, // i18n-ignore: English reference copy; pages read the catalogue
      { key: "customRoles", label: "Custom roles", soon: true }, // i18n-ignore: English reference copy; pages read the catalogue
      { key: "checklist", label: "Setup checklist that covers every Scale feature" }, // i18n-ignore: English reference copy; pages read the catalogue
      { key: "axisAdvanced", label: "NABTA Axis Advanced: every class in one view" }, // i18n-ignore: English reference copy; pages read the catalogue
    ],
  },
];

export const findPlan = (id: string | null | undefined) => PLANS.find((plan) => plan.id === id);

export const usd = (amount: number) => `$${amount.toLocaleString("en-US")}`;

/** A plan price in the interface language: "$2,290" in English (unchanged), the Arabic currency format otherwise. */
export const formatUsd = (amount: number, locale: Locale) =>
  locale === "en" ? usd(amount) : new Intl.NumberFormat(intlLocale(locale), { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(amount);

/**
 * A school may only move up during a subscription: to a bigger plan, or from monthly to
 * yearly billing. Never to a smaller plan, and never from yearly back to monthly.
 */
export function canChangeTo(current: { plan: string; period: string }, target: { plan: PlanId; period: BillingPeriod }) {
  const from = PLANS.findIndex((plan) => plan.id === current.plan);
  const to = PLANS.findIndex((plan) => plan.id === target.plan);
  if (from < 0 || to < from) return false;
  if (current.period === "annual" && target.period === "monthly") return false;
  return !(to === from && current.period === target.period);
}
