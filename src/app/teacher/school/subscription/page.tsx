import { Alert, Badge, ProgressBar } from "@/components/ui";
import { Icon } from "@/components/ui/icon";
import { NoSchool, SchoolFrame } from "@/features/schools/school-frame";
import { aed, findPlan, PLANS } from "@/lib/plans";
import { loadSchool } from "@/lib/schools/load";
import { day, loadSchoolOverview } from "@/lib/schools/overview";

type SearchParams = Promise<{ school?: string }>;

export default async function SchoolSubscriptionPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const loaded = await loadSchool(params.school);
  if (!loaded?.context?.canManage) return <NoSchool managersOnly={Boolean(loaded?.context)} />;
  const { supabase, context } = loaded;
  const overview = await loadSchoolOverview(supabase, context.school.id);
  const plan = findPlan(overview?.plan);
  const rank = plan ? PLANS.indexOf(plan) : -1;

  return (
    <SchoolFrame context={context} title="Subscription">
      {overview ? (
        <section className="grid gap-8 rounded-xl border border-line bg-surface p-5 sm:p-8 lg:grid-cols-[2fr_3fr]">
          <div>
            <h2 className="text-3xl font-medium text-ink">{plan ? `${plan.name} plan` : "No plan yet"}</h2>
            {plan ? (
              <p className="mt-2 text-base text-ink-soft">
                {overview.billing_period === "annual" ? `${aed(plan.annual)} a year` : `${aed(plan.monthly)} a month`}
              </p>
            ) : null}
            <p className="mt-4 text-sm leading-6 text-ink-muted">
              {!plan
                ? "Nobody new can be added until NABTA records a plan for this school."
                : !overview.plan_active
                  ? `Ended on ${day(overview.valid_until!)}. Members keep their access, but nobody new can be added.`
                  : overview.valid_until ? `Active until ${day(overview.valid_until)}.` : "Active, with no end date."}
            </p>
            <p className="mt-4 text-sm leading-6 text-ink-muted">NABTA records plan changes with the school. No payment is taken in the app.</p>
          </div>
          {overview.max_teachers !== null && overview.max_classes !== null ? (
            <div className="space-y-5">
              <ProgressBar label="Teachers" tone="brand" value={(overview.teachers / overview.max_teachers) * 100} valueLabel={`${overview.teachers} of ${overview.max_teachers}`} />
              <ProgressBar label="Classes" tone="brand" value={(overview.classes / overview.max_classes) * 100} valueLabel={`${overview.classes} of ${overview.max_classes}`} />
              <dl className="grid grid-cols-2 gap-4 text-sm text-ink-soft">
                <div><dt>Students in one class</dt><dd className="text-2xl font-medium text-ink">Up to {overview.max_students_per_class}</dd></div>
                <div><dt>Teachers in one class</dt><dd className="text-2xl font-medium text-ink">Up to {overview.max_teachers_per_class}</dd></div>
              </dl>
            </div>
          ) : null}
        </section>
      ) : <Alert tone="error">The subscription could not be loaded.</Alert>}

      <section aria-labelledby="entitlements">
        <h2 className="t-section" id="entitlements">What each plan includes</h2>
        <div className="mt-3 grid gap-4 lg:grid-cols-3">
          {PLANS.map((option, index) => (
            <article className={`rounded-xl border bg-surface p-5 sm:p-6 ${option === plan ? "border-2 border-plant-600" : "border-line"}`} key={option.id}>
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-xl font-semibold text-ink">{option.name}</h3>
                {option === plan ? <Badge tone="brand">Your plan</Badge> : null}
              </div>
              <p className="mt-1 text-sm text-ink-muted">{aed(option.monthly)} a month, or {aed(option.annual)} a year</p>
              <ul className="mt-4 space-y-2 text-sm">
                {option.includes ? <li className="font-medium text-ink">{option.includes}</li> : null}
                {option.features.map((feature) => (
                  <li className="flex items-start gap-2 text-ink-soft" key={feature.label}>
                    <Icon className={`mt-0.5 shrink-0 ${!feature.soon && index <= rank ? "text-plant-600" : "text-ink-muted"}`} name={!feature.soon && index <= rank ? "check" : feature.soon ? "spark" : "lock"} size={16} />
                    <span>{feature.label}{feature.soon ? <span className="text-ink-muted">, coming later</span> : null}</span>
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      </section>
    </SchoolFrame>
  );
}
