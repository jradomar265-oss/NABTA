import { Skeleton } from "@/components/ui";
import { getI18n } from "@/i18n/server";
import { studentLeaderboards } from "@/i18n/messages/student-leaderboards";

/** Route-level loading state for the student leaderboards page. */
export default async function LeaderboardsLoading() {
  const { m } = await getI18n(studentLeaderboards);
  return (
    <div aria-busy="true" aria-live="polite">
      <div className="space-y-3">
        <Skeleton className="h-3 w-28" />
        <Skeleton className="h-10 w-64 max-w-full" />
        <Skeleton className="h-4 w-full max-w-xl" />
      </div>

      <div className="nb-card mt-5 p-5 sm:p-6">
        <div className="flex flex-wrap items-center gap-4">
          <Skeleton className="size-14 rounded-full" />
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-5 w-40 max-w-full" />
            <Skeleton className="h-3 w-20" />
          </div>
          <Skeleton className="h-8 w-16" />
        </div>
        <Skeleton className="mt-4 h-3 w-full max-w-lg" />
      </div>

      {[0, 1].map((section) => (
        <div className="mt-7" key={section}>
          <div className="flex items-baseline justify-between gap-3">
            <Skeleton className="h-5 w-48 max-w-full" />
            <Skeleton className="h-3 w-24" />
          </div>
          <div className="mt-3 space-y-2">
            {[0, 1, 2].map((row) => (
              <Skeleton className="h-14 w-full rounded-xl" key={`${section}-${row}`} />
            ))}
          </div>
        </div>
      ))}

      <span className="sr-only">{m.loading}</span>
    </div>
  );
}
