import { Skeleton } from "@/components/ui";
import { teacherAnalytics } from "@/i18n/messages/teacher-analytics";
import { getMessages } from "@/i18n/server";

/** Route-level loading state for Teacher Analytics. */
export default async function AnalyticsLoading() {
  const m = await getMessages(teacherAnalytics);
  return (
    <div aria-busy="true" aria-live="polite" className="space-y-6">
      <div className="space-y-3">
        <Skeleton className="h-3 w-28" />
        <Skeleton className="h-9 w-72" />
        <Skeleton className="h-4 w-full max-w-lg" />
      </div>
      <Skeleton className="h-12 w-full max-w-xl rounded-xl" />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((card) => <Skeleton className="h-28 w-full rounded-xl" key={card} />)}
      </div>
      <Skeleton className="h-72 w-full rounded-xl" />
      <div className="grid gap-4 lg:grid-cols-2">
        <Skeleton className="h-64 w-full rounded-xl" />
        <Skeleton className="h-64 w-full rounded-xl" />
      </div>
      <span className="sr-only">{m.loading}</span>
    </div>
  );
}
