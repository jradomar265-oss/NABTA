import Link from "next/link";

import { keepSubscription } from "@/app/actions/billing";
import { renameSchool } from "@/app/actions/school-admin";
import { buttonClasses, Field, Input } from "@/components/ui";
import { PendingSubmitButton } from "@/components/ui/pending-submit-button";
import { NoSchool, SchoolFrame } from "@/features/schools/school-frame";
import { findPlan } from "@/lib/plans";
import { loadSchool } from "@/lib/schools/load";
import { day } from "@/lib/schools/overview";

type SearchParams = Promise<{ school?: string; notice?: string; error?: string }>;

const ROLES = [
  ["Owner", "Everything an admin can do, and the school name. A school always keeps one owner."],
  ["Admin", "Members, classes, enrollments, invitations and reports."],
  ["Teacher", "Their own classes, students and lessons."],
];

export default async function SchoolSettingsPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const loaded = await loadSchool(params.school);
  if (!loaded?.context?.canManage) return <NoSchool managersOnly={Boolean(loaded?.context)} />;
  const { supabase, context } = loaded;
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
    <SchoolFrame context={context} error={params.error} notice={params.notice} title="Settings">
      <section className="rounded-xl border border-line bg-surface p-5 sm:p-6">
        {isOwner ? (
          <form action={renameSchool} className="flex flex-wrap items-end gap-3">
            <input name="schoolId" type="hidden" value={context.school.id} />
            <Field className="min-w-0 flex-1 basis-64" htmlFor="name" label="School name">
              <Input defaultValue={context.school.name} id="name" maxLength={160} name="name" required />
            </Field>
            <PendingSubmitButton className={buttonClasses("primary")} pendingLabel="Saving…">Save name</PendingSubmitButton>
          </form>
        ) : (
          <>
            <h2 className="text-sm font-semibold text-ink">School name</h2>
            <p className="mt-1 text-base text-ink">{context.school.name}</p>
            <p className="mt-1 text-sm text-ink-muted">The school owner can change it.</p>
          </>
        )}
      </section>

      <section className="rounded-xl border border-line bg-surface p-5 sm:p-6">
        <h2 className="t-section">Roles</h2>
        <dl className="mt-3 divide-y divide-line">
          {ROLES.map(([role, can]) => (
            <div className="grid gap-1 py-3 text-sm sm:grid-cols-[8rem_1fr]" key={role}>
              <dt className="font-semibold text-ink">{role}</dt>
              <dd className="text-ink-soft">{can}</dd>
            </div>
          ))}
        </dl>
        <Link className={buttonClasses("secondary", "md", "mt-3")} href={`/school/teachers?school=${context.school.id}`}>Change roles</Link>
      </section>

      <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-line bg-surface p-5 sm:p-6">
        <div>
          <h2 className="t-section">Activity log</h2>
          <p className="text-sm text-ink-muted">Who changed members, classes, enrollments and the plan.</p>
        </div>
        <Link className={buttonClasses("secondary")} href={`/school/audit?school=${context.school.id}`}>Open log</Link>
      </section>

      {isOwner && sub && sub.status !== "canceled" ? (
        <section className="rounded-xl border border-line bg-surface p-5 sm:p-6">
          <h2 className="t-section">Subscription</h2>
          {sub.scheduled_action === "cancel" ? (
            <div className="mt-2 flex flex-wrap items-center justify-between gap-4">
              <p className="max-w-[60ch] text-sm leading-6 text-ink-soft">
                <span className="font-semibold text-ink">The {plan?.name} plan ends{sub.scheduled_at ? ` on ${day(sub.scheduled_at)}` : " at the end of the period"}.</span>{" "}
                Until then everything works. Keep it and nothing changes.
              </p>
              <form action={keepSubscription}>
                <input name="schoolId" type="hidden" value={context.school.id} />
                <input name="from" type="hidden" value="settings" />
                <PendingSubmitButton className={buttonClasses("primary")} pendingLabel="Keeping…">Keep the subscription</PendingSubmitButton>
              </form>
            </div>
          ) : (
            <>
              <p className="mt-1 text-sm text-ink-muted">
                {plan?.name} plan, {sub.billing_period === "annual" ? "yearly" : "monthly"}
                {sub.current_period_end ? `. Renews on ${day(sub.current_period_end)}.` : "."}
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-4">
                <Link className={buttonClasses("secondary")} href={`/school/subscription?school=${context.school.id}`}>Manage the plan</Link>
                <Link className="min-h-11 content-center text-sm text-ink-muted underline-offset-4 hover:underline" href={`/school/settings/cancel?school=${context.school.id}`}>
                  Cancel the subscription
                </Link>
              </div>
            </>
          )}
        </section>
      ) : null}
    </SchoolFrame>
  );
}
