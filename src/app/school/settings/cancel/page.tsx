import Link from "next/link";
import { redirect } from "next/navigation";

import { cancelSubscription } from "@/app/actions/billing";
import { buttonClasses } from "@/components/ui";
import { Icon } from "@/components/ui/icon";
import { NoSchool, SchoolFrame } from "@/features/schools/school-frame";
import { CANCEL_REASONS, type CancelReason } from "@/lib/billing/cancel-reasons";
import { findPlan } from "@/lib/plans";
import { loadSchool } from "@/lib/schools/load";
import { day, loadSchoolOverview } from "@/lib/schools/overview";

type SearchParams = Promise<{ school?: string; step?: string; reason?: string; error?: string }>;

/**
 * Cancelling takes three steps: what the school loses, why it is leaving, then a typed
 * confirmation. Each step offers to keep the plan first; none of them hides the way out.
 */
export default async function CancelSubscriptionPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const loaded = await loadSchool(params.school);
  if (!loaded?.context?.canManage) return <NoSchool managersOnly={Boolean(loaded?.context)} />;
  const { supabase, context } = loaded;
  const schoolId = context.school.id;
  const settings = `/school/settings?school=${schoolId}`;
  if (context.membership.school_role !== "owner") redirect(`${settings}&error=${encodeURIComponent("Only the school's owner can cancel.")}`);

  const { data: sub } = await supabase
    .from("billing_subscriptions")
    .select("status, plan, billing_period, current_period_end, scheduled_action")
    .eq("school_id", schoolId)
    .maybeSingle();
  if (!sub || sub.status === "canceled") redirect(`${settings}&error=${encodeURIComponent("The school has no subscription to cancel.")}`);
  if (sub.scheduled_action === "cancel") redirect(settings);

  const overview = await loadSchoolOverview(supabase, schoolId);
  const plan = findPlan(sub.plan);
  const ends = sub.current_period_end ? day(sub.current_period_end) : "the end of the paid period";
  const step = params.step === "3" && params.reason ? 3 : params.step === "2" ? 2 : 1;
  const reason = CANCEL_REASONS.find((item) => item.id === params.reason);
  const here = (n: number, extra = "") => `/school/settings/cancel?school=${schoolId}&step=${n}${extra}`;
  const keep = (
    <Link className={buttonClasses("primary", "md", "w-full justify-center sm:w-auto")} href={settings}>
      <Icon name="check" size={16} />Keep my {plan?.name ?? ""} plan
    </Link>
  );

  return (
    <SchoolFrame context={context} error={params.error} title="Cancel the subscription">
      <ol aria-label="Steps" className="flex gap-2 text-xs font-medium text-ink-muted">
        {["What changes", "Why", "Confirm"].map((label, i) => (
          <li className={`flex items-center gap-2 rounded-full px-3 py-1 ${i + 1 === step ? "bg-plant-100 text-plant-700" : "bg-surface-muted"}`} key={label}>
            <span className="tabular-nums">{i + 1}</span>{label}
          </li>
        ))}
      </ol>

      {step === 1 ? (
        <section className="space-y-5 rounded-xl border border-line bg-surface p-5 sm:p-6">
          <div>
            <h2 className="t-section">Before you go: here is what {context.school.name} would lose</h2>
            <p className="mt-1 text-sm text-ink-muted">Nothing changes until {ends}. After that:</p>
          </div>
          {overview ? (
            <dl className="grid gap-3 sm:grid-cols-3">
              {[
                ["Students learning", overview.students],
                ["Classes", overview.classes],
                ["Teachers", overview.teachers],
              ].map(([label, value]) => (
                <div className="rounded-lg bg-surface-muted p-4" key={label}>
                  <dt className="text-sm text-ink-muted">{label}</dt>
                  <dd className="text-2xl font-semibold tabular-nums text-ink">{value}</dd>
                </div>
              ))}
            </dl>
          ) : null}
          <ul className="space-y-2 text-sm text-ink-soft">
            <li className="flex gap-2"><Icon className="mt-0.5 shrink-0 text-danger-700" name="x" size={16} />Nobody new can join: no new teachers, classes or students.</li>
            {(plan?.features ?? []).map((feature) => (
              <li className="flex gap-2" key={feature.label}><Icon className="mt-0.5 shrink-0 text-danger-700" name="x" size={16} />{feature.label} stops.</li>
            ))}
            <li className="flex gap-2"><Icon className="mt-0.5 shrink-0 text-plant-600" name="check" size={16} />Members keep their access to what already exists.</li>
          </ul>
          <div className="flex flex-wrap items-center gap-4 border-t border-line pt-5">
            {keep}
            <Link className="min-h-11 content-center text-sm text-ink-muted underline-offset-4 hover:underline" href={here(2)}>Continue to cancel</Link>
          </div>
        </section>
      ) : null}

      {step === 2 ? (
        <form action="/school/settings/cancel" className="space-y-5 rounded-xl border border-line bg-surface p-5 sm:p-6" method="get">
          <input name="school" type="hidden" value={schoolId} />
          <input name="step" type="hidden" value="3" />
          <fieldset>
            <legend className="t-section">Why is the school leaving?</legend>
            <p className="mt-1 text-sm text-ink-muted">Pick the closest answer. It helps us fix what is not working.</p>
            <div className="mt-4 grid gap-2">
              {CANCEL_REASONS.map((item) => (
                <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border border-line px-4 py-2 text-sm text-ink has-checked:border-plant-600 has-checked:bg-plant-50" key={item.id}>
                  <input className="size-4 accent-plant-600" defaultChecked={item.id === params.reason} name="reason" required type="radio" value={item.id} />
                  {item.label}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="flex flex-wrap items-center gap-4 border-t border-line pt-5">
            {keep}
            <button className="min-h-11 text-sm text-ink-muted underline-offset-4 hover:underline" type="submit">Continue</button>
          </div>
        </form>
      ) : null}

      {step === 3 && reason ? (
        <>
          <Offer reason={reason.id} schoolId={schoolId} monthly={sub.billing_period === "monthly"} />
          <form action={cancelSubscription} className="space-y-5 rounded-xl border border-line bg-surface p-5 sm:p-6">
            <input name="schoolId" type="hidden" value={schoolId} />
            <input name="reason" type="hidden" value={reason.id} />
            <div>
              <h2 className="t-section">Confirm the cancellation</h2>
              <p className="mt-1 max-w-[62ch] text-sm leading-6 text-ink-soft">
                The {plan?.name} plan stays active until <span className="font-semibold text-ink">{ends}</span>, then ends. You can undo this from Settings until that date.
              </p>
            </div>
            <label className="block text-sm text-ink" htmlFor="confirmName">
              Type the school name to confirm: <span className="font-semibold">{context.school.name}</span>
              <input autoComplete="off" className="mt-2 block min-h-11 w-full rounded-lg border border-line bg-surface px-3 text-base text-ink focus:border-plant-600 focus:outline-none focus:ring-2 focus:ring-plant-600/30" id="confirmName" name="confirmName" required spellCheck={false} />
            </label>
            <label className="flex items-start gap-3 text-sm text-ink-soft">
              <input className="mt-1 size-4 accent-plant-600" name="understood" required type="checkbox" value="yes" />
              I understand that after {ends} nobody new can join and the plan&apos;s features stop.
            </label>
            <div className="flex flex-wrap items-center gap-4 border-t border-line pt-5">
              {keep}
              <button className="min-h-11 rounded-full border border-danger-700 px-5 text-sm font-semibold text-danger-700 hover:bg-danger-700 hover:text-white" type="submit">
                Cancel the subscription
              </button>
            </div>
          </form>
          <Link className="inline-block min-h-11 content-center text-sm text-ink-muted underline-offset-4 hover:underline" href={here(2, `&reason=${reason.id}`)}>Back</Link>
        </>
      ) : null}
    </SchoolFrame>
  );
}

/** One real alternative for each reason. Only things NABTA already does: no invented discounts. */
function Offer({ reason, schoolId, monthly }: { reason: CancelReason; schoolId: string; monthly: boolean }) {
  const offers: Partial<Record<CancelReason, { title: string; body: string; href: string; cta: string }>> = {
    price: monthly
      ? { title: "Yearly billing costs less", body: "Paying yearly gives the school two months free, and Paddle counts what you already paid this month.", href: `/school/subscription?school=${schoolId}#plans`, cta: "Switch to yearly" }
      : undefined,
    not_used: { title: "Let NABTA Axis show where to start", body: "Axis reads every class's results and names the weakest point, so teachers know what to do next.", href: `/school/axis?school=${schoolId}`, cta: "Open NABTA Axis" },
    teachers: { title: "Teachers get an email link to start", body: "Add teachers from the portal: each gets a link, chooses a password and lands in their classes.", href: `/school/teachers?school=${schoolId}`, cta: "Add teachers" },
  };
  const offer = offers[reason];
  if (!offer) return null;
  return (
    <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl bg-plant-800 p-5 text-white sm:p-6">
      <div className="max-w-[60ch]">
        <h2 className="text-lg font-semibold">{offer.title}</h2>
        <p className="mt-1 text-sm leading-6 text-white/80">{offer.body}</p>
      </div>
      <Link className="press inline-flex min-h-11 items-center gap-2 rounded-full bg-white px-5 text-sm font-semibold text-plant-800 hover:bg-white/90" href={offer.href}>
        {offer.cta}<Icon name="arrow-right" size={16} />
      </Link>
    </section>
  );
}
