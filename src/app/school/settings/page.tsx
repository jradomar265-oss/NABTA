import Link from "next/link";

import { keepSubscription } from "@/app/actions/billing";
import { renameSchool } from "@/app/actions/school-admin";
import { buttonClasses, Field, Input } from "@/components/ui";
import { PendingSubmitButton } from "@/components/ui/pending-submit-button";
import { NoSchool, SchoolFrame } from "@/features/schools/school-frame";
import { schoolSubscription } from "@/i18n/messages/school-subscription";
import { getI18n } from "@/i18n/server";
import { findPlan } from "@/lib/plans";
import { loadSchool } from "@/lib/schools/load";

type SearchParams = Promise<{ school?: string; notice?: string; error?: string }>;

const ROLES = ["owner", "admin", "teacher"] as const;

export default async function SchoolSettingsPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const loaded = await loadSchool(params.school);
  if (!loaded?.context?.canManage) return <NoSchool managersOnly={Boolean(loaded?.context)} />;
  const { supabase, context } = loaded;
  const { m, fmt } = await getI18n(schoolSubscription);
  const t = m.settings;
  const isOwner = context.membership.school_role === "owner";
  const { data: sub } = isOwner
    ? await supabase
        .from("billing_subscriptions")
        .select("status, plan, billing_period, current_period_end, scheduled_action, scheduled_at")
        .eq("school_id", context.school.id)
        .maybeSingle()
    : { data: null };
  const plan = findPlan(sub?.plan);

  return (
    <SchoolFrame context={context} error={params.error} notice={params.notice} title={t.title}>
      <section className="rounded-xl border border-line bg-surface p-5 sm:p-6">
        {isOwner ? (
          <form action={renameSchool} className="flex flex-wrap items-end gap-3">
            <input name="schoolId" type="hidden" value={context.school.id} />
            <Field className="min-w-0 flex-1 basis-64" htmlFor="name" label={t.schoolName}>
              <Input defaultValue={context.school.name} id="name" maxLength={160} name="name" required />
            </Field>
            <PendingSubmitButton className={buttonClasses("primary")} pendingLabel={t.saving}>{t.saveName}</PendingSubmitButton>
          </form>
        ) : (
          <>
            <h2 className="text-sm font-semibold text-ink">{t.schoolName}</h2>
            <p className="mt-1 text-base text-ink">{context.school.name}</p>
            <p className="mt-1 text-sm text-ink-muted">{t.ownerCanChange}</p>
          </>
        )}
      </section>

      <section className="rounded-xl border border-line bg-surface p-5 sm:p-6">
        <h2 className="t-section">{t.roles}</h2>
        <dl className="mt-3 divide-y divide-line">
          {ROLES.map((role) => (
            <div className="grid gap-1 py-3 text-sm sm:grid-cols-[8rem_1fr]" key={role}>
              <dt className="font-semibold text-ink">{t.roleList[role].name}</dt>
              <dd className="text-ink-soft">{t.roleList[role].can}</dd>
            </div>
          ))}
        </dl>
        <Link className={buttonClasses("secondary", "md", "mt-3")} href={`/school/teachers?school=${context.school.id}`}>{t.changeRoles}</Link>
      </section>

      <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-line bg-surface p-5 sm:p-6">
        <div>
          <h2 className="t-section">{t.activityLog}</h2>
          <p className="text-sm text-ink-muted">{t.activityNote}</p>
        </div>
        <Link className={buttonClasses("secondary")} href={`/school/audit?school=${context.school.id}`}>{t.openLog}</Link>
      </section>

      {isOwner && sub && sub.status !== "canceled" ? (
        <section className="rounded-xl border border-line bg-surface p-5 sm:p-6">
          <h2 className="t-section">{t.subscription}</h2>
          {sub.scheduled_action === "cancel" ? (
            <div className="mt-2 flex flex-wrap items-center justify-between gap-4">
              <p className="max-w-[60ch] text-sm leading-6 text-ink-soft">
                <span className="font-semibold text-ink">
                  {sub.scheduled_at
                    ? fmt.fill(t.planEndsOn, { plan: plan?.name ?? "", date: fmt.date(sub.scheduled_at) })
                    : fmt.fill(t.planEndsAtPeriodEnd, { plan: plan?.name ?? "" })}
                </span>{" "}
                {t.untilThen}
              </p>
              <form action={keepSubscription}>
                <input name="schoolId" type="hidden" value={context.school.id} />
                <input name="from" type="hidden" value="settings" />
                <PendingSubmitButton className={buttonClasses("primary")} pendingLabel={t.keeping}>{t.keep}</PendingSubmitButton>
              </form>
            </div>
          ) : (
            <>
              <p className="mt-1 text-sm text-ink-muted">
                {fmt.fill(sub.current_period_end ? t.planLineRenews : t.planLine, {
                  plan: plan?.name ?? "",
                  period: sub.billing_period === "annual" ? m.yearly : m.monthly,
                  date: sub.current_period_end ? fmt.date(sub.current_period_end) : "",
                })}
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-4">
                <Link className={buttonClasses("secondary")} href={`/school/subscription?school=${context.school.id}`}>{t.manage}</Link>
                <Link className="min-h-11 content-center text-sm text-ink-muted underline-offset-4 hover:underline" href={`/school/settings/cancel?school=${context.school.id}`}>
                  {t.cancel}
                </Link>
              </div>
            </>
          )}
        </section>
      ) : null}
    </SchoolFrame>
  );
}
