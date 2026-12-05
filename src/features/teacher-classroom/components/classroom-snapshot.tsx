import { StatStrip } from "@/features/teacher-analytics/components/stat-strip";
import type { Completion } from "@/lib/teacher/analytics";

import { CopyJoinCode } from "./copy-join-code";

/**
 * Four compact facts about this classroom, and the code students join with. The
 * completion figure reuses the exact definition from the shared analytics library so
 * the two pages can never disagree.
 */
export function ClassroomSnapshot({
  completion,
  joinCode,
  lessonCount,
  objectivesNeedingEvidence,
  objectiveTotal,
  studentCount,
}: {
  completion: Completion;
  /** Null for a school class: the school enrolls its students, so the code would be refused. */
  joinCode: string | null;
  lessonCount: number;
  objectivesNeedingEvidence: number;
  objectiveTotal: number;
  studentCount: number;
}) {
  return (
    <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,1fr)]">
      <StatStrip
        stats={[
          { label: "Students", value: studentCount },
          { label: "Lessons", value: lessonCount },
          {
            label: "Challenges done",
            value: completion.percent === null ? "None yet" : `${completion.percent}%`,
            note: completion.denominator === 0 ? "No challenge is published." : `${completion.numerator} of ${completion.denominator} by current students`,
          },
          { label: "Objectives to watch", value: `${objectivesNeedingEvidence} of ${objectiveTotal}`, note: "Fewer than 3 answers so far" },
        ]}
      />
      {joinCode === null ? (
        <div className="rounded-xl bg-gold-300 p-5 text-charcoal sm:p-6">
          <p className="text-lg font-medium">School class</p>
          <p className="mt-1 text-sm leading-6">Your school adds students to this class.</p>
        </div>
      ) : (
        <div className="flex flex-wrap items-end justify-between gap-3 rounded-xl bg-gold-300 p-5 text-charcoal sm:p-6">
          <div>
            <p className="text-sm">Class code</p>
            <p className="mt-1 text-3xl font-medium"><code className="font-sans">{joinCode}</code></p>
          </div>
          <CopyJoinCode value={joinCode} />
        </div>
      )}
    </div>
  );
}
