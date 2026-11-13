import { Icon } from "@/components/ui/icon";
import type { Completion } from "@/lib/teacher/analytics";

/**
 * Four compact facts about this classroom. The completion figure reuses the exact
 * definition from the shared analytics library so the two pages can never disagree.
 */
export function ClassroomSnapshot({
  completion,
  lessonCount,
  objectivesNeedingEvidence,
  objectiveTotal,
  studentCount,
}: {
  completion: Completion;
  lessonCount: number;
  objectivesNeedingEvidence: number;
  objectiveTotal: number;
  studentCount: number;
}) {
  return (
    <dl className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <div className="rounded-2xl border border-line bg-surface p-4">
        <dt className="t-micro flex items-center gap-1.5">
          <Icon className="text-ink-muted" name="profile" size={16} />
          Students
        </dt>
        <dd className="mt-1.5 text-[26px] font-extrabold leading-none tabular-nums text-forest-800">{studentCount}</dd>
        <p className="mt-1.5 text-[10.5px] leading-4 text-ink-muted">Enrolled in this classroom.</p>
      </div>

      <div className="rounded-2xl border border-line bg-surface p-4">
        <dt className="t-micro flex items-center gap-1.5">
          <Icon className="text-ink-muted" name="book" size={16} />
          Assigned lessons
        </dt>
        <dd className="mt-1.5 text-[26px] font-extrabold leading-none tabular-nums text-forest-800">{lessonCount}</dd>
        <p className="mt-1.5 text-[10.5px] leading-4 text-ink-muted">Lessons this class can study.</p>
      </div>

      <div className="rounded-2xl border border-line bg-surface p-4">
        <dt className="t-micro flex items-center gap-1.5">
          <Icon className="text-ink-muted" name="progress" size={16} />
          Challenge completion
        </dt>
        <dd className="mt-1.5 text-[26px] font-extrabold leading-none tabular-nums text-forest-800">
          {completion.percent === null ? "No challenges yet" : completion.percent + "%"}
        </dd>
        <p className="mt-1.5 text-[10.5px] leading-4 text-ink-muted">
          {completion.denominator === 0
            ? "No published challenge is assigned to this class yet."
            : "Published challenges completed by currently enrolled students (" + completion.numerator + " of " + completion.denominator + ")."}
        </p>
      </div>

      <div className="rounded-2xl border border-line bg-surface p-4">
        <dt className="t-micro flex items-center gap-1.5">
          <Icon className="text-ink-muted" name="spark" size={16} />
          Objectives needing evidence
        </dt>
        <dd className="mt-1.5 text-[26px] font-extrabold leading-none tabular-nums text-forest-800">
          {objectivesNeedingEvidence}
          <span className="text-[15px] font-bold text-ink-muted"> / {objectiveTotal}</span>
        </dd>
        <p className="mt-1.5 text-[10.5px] leading-4 text-ink-muted">Approved objectives with fewer than 3 answers.</p>
      </div>
    </dl>
  );
}
