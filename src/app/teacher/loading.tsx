import { Skeleton } from "@/components/ui";
import { teacherStudioHome } from "@/i18n/messages/teacher-studio-home";
import { getI18n } from "@/i18n/server";

/** Route-level loading state for the Teacher Studio. */
export default async function TeacherLoading() {
  const { m } = await getI18n(teacherStudioHome);
  return (
    <div aria-busy="true" aria-live="polite" className="space-y-8">
      <div className="space-y-3">
        <Skeleton className="h-3 w-24" />
        <Skeleton className="h-10 w-80" />
        <Skeleton className="h-4 w-full max-w-xl" />
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((card) => <Skeleton className="h-24 w-full rounded-xl" key={card} />)}
      </div>
      <div className="grid gap-8 lg:grid-cols-[0.7fr_1.3fr]">
        <div className="space-y-3">
          <Skeleton className="h-6 w-32" />
          {[0, 1].map((row) => <Skeleton className="h-32 w-full rounded-xl" key={row} />)}
        </div>
        <div className="space-y-3">
          <Skeleton className="h-6 w-40" />
          {[0, 1].map((row) => <Skeleton className="h-40 w-full rounded-xl" key={row} />)}
        </div>
      </div>
      <span className="sr-only">{m.loading}</span>
    </div>
  );
}
