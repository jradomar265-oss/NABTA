import type { ReactNode } from "react";

import { Alert, EmptyState } from "@/components/ui";
import { PlanOverageNotice } from "@/features/schools/plan-overage";
import { schoolOverview } from "@/i18n/messages/school-overview";
import { getMessages } from "@/i18n/server";
import type { SchoolContext } from "@/lib/schools/context";

/** Shared header and messages for every school portal page. Navigation lives in the portal shell. */
export function SchoolFrame({
  context,
  title,
  notice,
  error,
  action,
  children,
}: {
  context: SchoolContext;
  title: string;
  notice?: string;
  error?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-5">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-plant-600">{context.school.name}</p>
          <h1 className="mt-1 text-3xl font-medium leading-tight text-ink sm:text-4xl">{title}</h1>
        </div>
        {action}
      </header>
      {error ? <Alert tone="error">{error}</Alert> : null}
      {notice ? <Alert tone="success">{notice}</Alert> : null}
      {context.canManage ? <PlanOverageNotice schoolId={context.school.id} /> : null}
      {children}
    </div>
  );
}

export async function NoSchool({ managersOnly = false }: { managersOnly?: boolean }) {
  const t = (await getMessages(schoolOverview)).frame;
  if (managersOnly) {
    return <EmptyState description={t.managersOnlyBody} icon="lock" title={t.managersOnlyTitle} />;
  }
  return (
    <EmptyState
      description={t.noSchoolBody}
      title={t.noSchoolTitle}
    />
  );
}
