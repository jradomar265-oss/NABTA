import { Skeleton } from "@/components/ui";
import { getMessages } from "@/i18n/server";
import { teacherClassroom } from "@/i18n/messages/teacher-classroom";

/**
 * Route-level loading state for the classroom detail page.
 *
 * The inherited teacher skeleton is shaped like the Studio (two-column classes and
 * library grid); this page is a stack of full-width sections, so it needs its own.
 */
export default async function ClassroomLoading() {
  const m = await getMessages(teacherClassroom);
  return (
    <div aria-busy="true" aria-live="polite" className="space-y-5">
      {/* header */}
      <div className="space-y-3">
        <Skeleton className="h-6 w-32" />
        <Skeleton className="h-3 w-20" />
        <Skeleton className="h-9 w-full max-w-md" />
        <div className="flex flex-wrap gap-3">
          <Skeleton className="h-6 w-40" />
          <Skeleton className="h-6 w-24" />
          <Skeleton className="h-6 w-24" />
        </div>
      </div>

      {/* snapshot */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((card) => <Skeleton className="h-28 w-full rounded-xl" key={card} />)}
      </div>

      {/* assigned lessons */}
      <div className="rounded-xl border border-line bg-surface p-6">
        <Skeleton className="h-6 w-40" />
        <Skeleton className="mt-2 h-4 w-72" />
        <Skeleton className="mt-4 h-20 w-full rounded-xl" />
      </div>

      {/* objectives & evidence */}
      <div className="rounded-xl border border-line bg-surface p-6">
        <Skeleton className="h-6 w-48" />
        <Skeleton className="mt-2 h-4 w-full max-w-lg" />
        <div className="mt-4 space-y-3">
          {[0, 1, 2].map((row) => <Skeleton className="h-10 w-full rounded-lg" key={row} />)}
        </div>
      </div>

      {/* generate analysis */}
      <div className="rounded-xl border border-line bg-surface p-6">
        <Skeleton className="h-6 w-56" />
        <Skeleton className="mt-2 h-4 w-full max-w-xl" />
        <Skeleton className="mt-4 h-11 w-40 rounded-lg" />
      </div>

      {/* interpretation */}
      <div className="rounded-xl border border-line bg-surface p-6">
        <Skeleton className="h-6 w-32" />
        <Skeleton className="mt-2 h-4 w-full max-w-md" />
        <Skeleton className="mt-4 h-12 w-full rounded-lg" />
        <div className="mt-3 space-y-3">
          {[0, 1].map((card) => <Skeleton className="h-24 w-full rounded-lg" key={card} />)}
        </div>
      </div>

      {/* targeted practice */}
      <div className="rounded-xl border border-line bg-surface p-6">
        <Skeleton className="h-6 w-40" />
        <Skeleton className="mt-2 h-4 w-full max-w-lg" />
        <Skeleton className="mt-4 h-11 w-64 rounded-lg" />
        <Skeleton className="mt-3 h-24 w-full rounded-lg" />
      </div>

      <span className="sr-only">{m.loading}</span>
    </div>
  );
}
