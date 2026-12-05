import Link from "next/link";
import type { ReactNode } from "react";

import { Alert, EmptyState } from "@/components/ui";
import { SchoolNav } from "@/features/schools/school-nav";
import type { SchoolContext } from "@/lib/schools/context";

/** Shared header, navigation and messages for every school page. */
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
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-3xl font-medium leading-tight text-ink sm:text-4xl">{title}</h1>
          <p className="mt-1 text-base text-ink-muted">{context.school.name}, {context.membership.school_role}</p>
          {context.memberships.length > 1 ? (
            <p className="mt-1 flex flex-wrap items-center gap-x-4 text-sm text-ink-muted">
              Switch to
              {context.memberships.filter((membership) => membership.school_id !== context.school.id).map((membership) => (
                <Link className="inline-flex min-h-11 items-center font-semibold text-plant-600 hover:underline" href={`/teacher/school?school=${membership.school_id}`} key={membership.id}>
                  {membership.school_name}
                </Link>
              ))}
            </p>
          ) : null}
        </div>
        {action}
      </header>
      <SchoolNav canManage={context.canManage} schoolId={context.school.id} />
      {error ? <Alert tone="error">{error}</Alert> : null}
      {notice ? <Alert tone="success">{notice}</Alert> : null}
      {children}
    </div>
  );
}

export function NoSchool({ managersOnly = false }: { managersOnly?: boolean }) {
  if (managersOnly) {
    return <EmptyState description="Ask a school owner or admin if you need something from here." icon="lock" title="This page is for school owners and admins" />;
  }
  return (
    <EmptyState
      description="You are not an active member of a school. Your own classes are unaffected."
      title="No school workspace"
    />
  );
}
