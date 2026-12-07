import { StatStrip } from "@/features/teacher-analytics/components/stat-strip";
import { getI18n } from "@/i18n/server";
import { teacherClassroom } from "@/i18n/messages/teacher-classroom";
import type { Completion } from "@/lib/teacher/analytics";

import { CopyJoinCode } from "./copy-join-code";

/**
 * Four compact facts about this classroom, and the code students join with. The
 * completion figure reuses the exact definition from the shared analytics library so
 * the two pages can never disagree.
 */
export async function ClassroomSnapshot({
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
  const { m, fmt } = await getI18n(teacherClassroom);
  const t = m.snapshot;
  return (
    <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,1fr)]">
      <StatStrip
        stats={[
          { label: t.students, value: fmt.number(studentCount) },
          { label: t.lessons, value: fmt.number(lessonCount) },
          {
            label: t.challengesDone,
            value: completion.percent === null ? t.noneYet : fmt.percent(completion.percent / 100, 1),
            note: completion.denominator === 0 ? t.noChallenge : fmt.fill(t.byCurrentStudents, { done: fmt.number(completion.numerator), total: fmt.number(completion.denominator) }),
          },
          { label: t.objectivesToWatch, value: fmt.fill(t.ofTotal, { count: fmt.number(objectivesNeedingEvidence), total: fmt.number(objectiveTotal) }), note: t.fewAnswers },
        ]}
      />
      {joinCode === null ? (
        <div className="rounded-xl bg-gold-300 p-5 text-charcoal sm:p-6">
          <p className="text-lg font-medium">{t.schoolClass}</p>
          <p className="mt-1 text-sm leading-6">{t.schoolAdds}</p>
        </div>
      ) : (
        <div className="flex flex-wrap items-end justify-between gap-3 rounded-xl bg-gold-300 p-5 text-charcoal sm:p-6">
          <div>
            <p className="text-sm">{t.classCode}</p>
            <p className="mt-1 text-3xl font-medium"><code className="ltr-value font-sans" dir="ltr">{joinCode}</code></p>
          </div>
          <CopyJoinCode value={joinCode} />
        </div>
      )}
    </div>
  );
}
