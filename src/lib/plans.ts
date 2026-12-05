/**
 * The approved NABTA plans. Prices are in US dollars (Paddle does not bill in AED).
 *
 * The limits here are for display. The database enforces its own copy
 * (`school_plan_catalog`, migration 054); scripts/phase11/check_plans.mjs fails
 * when the two differ.
 */
export type PlanId = "core" | "growth" | "scale";
export type BillingPeriod = "monthly" | "annual";
/** `soon` marks a part of the plan that is not built yet, so no page promises it as working. */
export type PlanFeature = { label: string; soon?: boolean };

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
    audience: "For a small school getting started",
    monthly: 99,
    annual: 990,
    limits: { teachers: 10, classes: 5, studentsPerClass: 20, teachersPerClass: 8 },
    features: [
      { label: "Core learning platform" },
      { label: "Lessons, assignments and assessments" },
      { label: "Basic AI capabilities" },
      { label: "Student progress" },
      { label: "Basic reporting" },
      { label: "NABTA Axis Core: finds where a class needs help" },
    ],
  },
  {
    id: "growth",
    name: "Growth",
    audience: "For a school that acts on its results",
    monthly: 229,
    annual: 2290,
    popular: true,
    limits: { teachers: 30, classes: 15, studentsPerClass: 25, teachersPerClass: 8 },
    includes: "Everything in Core",
    features: [
      { label: "Advanced AI capabilities" },
      { label: "Advanced analytics" },
      { label: "Learning recommendations" },
      { label: "Educational interventions" },
      { label: "Cross-class reporting" },
      { label: "NABTA Axis Expanded: prepares practice and compares the result" },
    ],
  },
  {
    id: "scale",
    name: "Scale",
    audience: "For a large school led by evidence",
    monthly: 499,
    annual: 4990,
    limits: { teachers: 60, classes: 30, studentsPerClass: 30, teachersPerClass: 10 },
    includes: "Everything in Growth",
    features: [
      { label: "Institutional analytics" },
      { label: "School Intelligence Dashboard" },
      { label: "Custom roles", soon: true },
      { label: "Priority support" },
      { label: "Custom onboarding" },
      { label: "NABTA Axis Advanced: every class in one view" },
    ],
  },
];

export const findPlan = (id: string | null | undefined) => PLANS.find((plan) => plan.id === id);

export const usd = (amount: number) => `$${amount.toLocaleString("en-US")}`;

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