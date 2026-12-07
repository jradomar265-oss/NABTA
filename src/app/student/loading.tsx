import { Skeleton } from "@/components/ui";
import { getI18n } from "@/i18n/server";
import { studentHome } from "@/i18n/messages/student-home";

/** Route-level loading state for the student workspace. */
export default async function StudentLoading() {
  const { m } = await getI18n(studentHome);
  return (
    <div aria-busy="true" aria-live="polite" className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-6">
        <div className="space-y-3">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-9 w-56" />
          <Skeleton className="h-4 w-80" />
        </div>
        <Skeleton className="h-16 w-72 rounded-xl" />
      </div>
      <Skeleton className="h-56 w-full rounded-xl" />
      <div className="space-y-3">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-28 w-full rounded-xl" />
      </div>
      <div className="space-y-3 border-t border-line pt-5">
        <Skeleton className="h-4 w-32" />
        {[0, 1, 2].map((row) => <Skeleton className="mx-auto h-20 w-full max-w-md rounded-xl" key={row} />)}
      </div>
      <span className="sr-only">{m.loading}</span>
    </div>
  );
}
