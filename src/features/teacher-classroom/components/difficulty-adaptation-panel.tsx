import { generateChallenges } from "@/app/actions/assessments";
import { PendingSubmitButton } from "@/components/ui/pending-submit-button";
import { localizeEvidence } from "@/features/teacher-analytics/evidence-text";
import { getI18n } from "@/i18n/server";
import { teacherClassroom } from "@/i18n/messages/teacher-classroom";
import { directDifficulty, type DifficultyDirection } from "@/lib/learning/difficulty-director";

export type DifficultyAdaptationPanelProps = {
  classroomId: string;
  recommendation: { direction: DifficultyDirection; reason: string } | null;
  studentsWithAnswers: number;
  objectives: { objectiveId: string; attempts: number; studentsAttempted: number }[];
  lessons: { id: string; title: string; approvedObjectiveCount: number }[];
};

/**
 * Teacher-controlled difficulty adaptation. The Director computes a proposed mix
 * from existing class-level analysis evidence; the teacher must submit one explicit
 * form to generate the next draft. No mix or evidence is accepted from the client.
 */
export async function DifficultyAdaptationPanel({
  classroomId,
  recommendation,
  studentsWithAnswers,
  objectives,
  lessons,
}: DifficultyAdaptationPanelProps) {
  const { m, fmt, locale } = await getI18n(teacherClassroom);
  const t = m.difficulty;

  if (!recommendation) {
    return (
      <section className="mt-4 rounded-xl border border-line bg-surface p-5 sm:p-6" id="difficulty">
        <h2 className="text-lg font-semibold text-ink">{t.title}</h2>
        <p className="mt-1 text-sm leading-6 text-ink-muted">
          {t.runFirst}
        </p>
      </section>
    );
  }

  const proposals = lessons.map((lesson) => {
    // Same count the generator uses: 3 questions per approved objective.
    const questionCount = lesson.approvedObjectiveCount * 3;
    if (lesson.approvedObjectiveCount === 0) {
      return { lesson, result: { ok: false as const, reason: t.approveFirst } };
    }
    if (lesson.approvedObjectiveCount > 8) {
      return { lesson, result: { ok: false as const, reason: t.tooMany } };
    }
    return {
      lesson,
      result: directDifficulty({
        direction: recommendation.direction,
        reason: recommendation.reason,
        questionCount,
        evidence: { studentsWithAnswers, objectives },
      }),
    };
  });

  return (
    <section className="mt-4 scroll-mt-32 rounded-xl border border-line bg-surface p-5 sm:p-6" id="difficulty">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-ink">{t.title}</h2>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-ink-muted">
            {fmt.rich(
              t.recommends,
              { b: (chunk) => <span className="font-semibold text-forest-800">{chunk}</span> },
              { direction: m.analysis.direction[recommendation.direction] ?? recommendation.direction, reason: recommendation.reason },
            )}
          </p>
        </div>
        <span className="rounded-md bg-mint-50 px-2 py-1 text-xs font-semibold text-forest-800">
          {fmt.plural(t.students, studentsWithAnswers)} · {fmt.plural(t.objectives, objectives.length)}
        </span>
      </div>

      <div className="mt-3 space-y-3">
        {proposals.map(({ lesson, result }) => (
          <div className="rounded-xl border border-line bg-mint-50/40 p-3" key={lesson.id}>
            <p className="text-xs font-semibold text-forest-800" dir="auto">{lesson.title}</p>
            {result.ok ? (
              <>
                <p className="mt-1 text-xs text-ink-soft">
                  {fmt.plural(t.proposedMix, result.questionCount)}{" "}
                  <span className="font-semibold text-forest-800">
                    {fmt.fill(t.mix, { easy: fmt.number(result.mix.easy), medium: fmt.number(result.mix.medium), hard: fmt.number(result.mix.hard) })}
                  </span>
                </p>
                <ul className="mt-1 list-disc ps-4 text-xs leading-5 text-ink-muted">
                  {result.limitations.map((limitation) => <li key={limitation}>{localizeEvidence(limitation, locale)}</li>)}
                </ul>
                <form action={generateChallenges} className="mt-2">
                  <input name="lessonId" type="hidden" value={lesson.id} />
                  <input name="classroomId" type="hidden" value={classroomId} />
                  <input name="confirmDifficulty" type="hidden" value="true" />
                  <input name="returnTo" type="hidden" value={`/teacher/classrooms/${classroomId}`} />
                  <PendingSubmitButton
                    className="press min-h-11 rounded-full bg-plant-600 px-4 text-xs font-semibold text-white hover:bg-plant-700 disabled:opacity-70"
                    pendingLabel={t.generating}
                  >
                    {t.confirm}
                  </PendingSubmitButton>
                </form>
                <p className="mt-1 text-xs text-ink-muted">
                  {t.appliesNext}
                </p>
              </>
            ) : (
              <p className="mt-1 rounded-lg bg-surface-muted px-3 py-2 text-xs leading-5 text-ink-soft">
                {fmt.fill(t.notEnough, { reason: localizeEvidence(result.reason, locale) })}
              </p>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
