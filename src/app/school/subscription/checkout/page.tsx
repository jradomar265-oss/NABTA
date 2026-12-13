import Link from "next/link";
import { redirect } from "next/navigation";

import { Icon } from "@/components/ui/icon";
import { PaddleCheckout } from "@/features/schools/paddle-checkout";
import { NoSchool, SchoolFrame } from "@/features/schools/school-frame";
import { schoolSubscription } from "@/i18n/messages/school-subscription";
import { getMessages } from "@/i18n/server";
import { readPaddleConfig } from "@/lib/billing/config";
import { findPlan, type BillingPeriod, type PlanId } from "@/lib/plans";
import { loadSchool } from "@/lib/schools/load";

type SearchParams = Promise<{ school?: string; plan?: string; period?: string }>;

/** NABTA's payment page: the order on one side, Paddle's secure form on the other. Owner only. */
export default async function SchoolCheckoutPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const loaded = await loadSchool(params.school);
  if (!loaded?.context?.canManage) return <NoSchool managersOnly={Boolean(loaded?.context)} />;
  const { supabase, context } = loaded;
  const schoolId = context.school.id;
  const back = `/school/subscription?school=${schoolId}`;
  const t = (await getMessages(schoolSubscription)).checkout;

  const plan = findPlan(params.plan);
  const period: BillingPeriod | null = params.period === "annual" || params.period === "monthly" ? params.period : null;
  const billing = readPaddleConfig();
  if (!plan || !period || !billing.ok || context.membership.school_role !== "owner") redirect(back);

  const { data: existing } = await supabase.from("billing_subscriptions").select("status").eq("school_id", schoolId).maybeSingle();
  if (existing && existing.status !== "canceled") {
    redirect(`${back}&error=${encodeURIComponent(t.alreadySubscribed)}`);
  }

  return (
    <SchoolFrame
      action={
        <Link className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-plant-600 hover:underline" href={back}>
          <Icon name="arrow-left" size={16} />{t.backToPlans}
        </Link>
      }
      context={context}
      title={t.title}
    >
      <PaddleCheckout key={`${plan.id}-${period}`} clientToken={billing.config.clientToken} period={period} plan={plan.id as PlanId} schoolId={schoolId} />
    </SchoolFrame>
  );
}
