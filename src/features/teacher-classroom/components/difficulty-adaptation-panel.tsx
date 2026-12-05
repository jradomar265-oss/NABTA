import { generateChallenges } from "@/app/actions/assessments";
import { PendingSubmitButton } from "@/components/ui/pending-submit-button";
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
export function DifficultyAdaptationPanel({
  classroomId,
  recommendation,
  studentsWithAnswers,
  objectives,
  lessons,
}: DifficultyAdaptationPanelProps) {
  if (!recommendation) {
    return (
      <section className="mt-4 rounded-xl border border-line bg-surface p-5 sm:p-6" id="difficulty">
        <h2 className="text-lg font-semibold text-ink">Difficulty</h2>
        <p className="mt-1 text-sm leading-6 text-ink-muted">
          Run the learning analysis first. A difficulty recommendation appears only when the class-level evidence supports one.
        </p>
      </section>
    );
  }

  const proposals = lessons.map((lesson) => {
    // Same count the generator uses: 3 questions per approved objective.
    const questionCount = lesson.approvedObjectiveCount * 3;
    if (lesson.approvedObjectiveCount === 0) {
      return { lesson, result: { ok: false as const, reason: "Approve at least one objective for this lesson first." } };
    }
    if (lesson.approvedObjectiveCount > 8) {
      return { lesson, result: { ok: false as const, reason: "More than 8 approved objectives cannot be covered in one challenge." } };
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
          <h2 className="text-lg font-semibold text-ink">Difficulty</h2>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-ink-muted">
            The analysis recommends <span className="font-semibold text-forest-800">{recommendation.direction}</span>: {recommendation.reason}
          </p>
        </div>
        <span className="rounded-md bg-mint-50 px-2 py-1 text-xs font-semibold text-forest-800">
          {studentsWithAnswers} students · {objectives.length} objectives
        </span>
      </div>

      <div className="mt-3 space-y-3">
        {proposals.map(({ lesson, result }) => (
          <div className="rounded-xl border border-line bg-mint-50/40 p-3" key={lesson.id}>
            <p className="text-xs font-semibold text-forest-800">{lesson.title}</p>
            {result.ok ? (
              <>
                <p className="mt-1 text-xs text-ink-soft">
                  Proposed mix for {result.questionCount} questions:{" "}
                  <span className="font-semibold text-forest-800">
                    {result.mix.easy} easy · {result.mix.medium} medium · {result.mix.hard} hard
                  </span>
                </p>
                <ul className="mt-1 list-disc pl-4 text-xs leading-5 text-ink-muted">
                  {result.limitations.map((limitation) => <li key={limitation}>{limitation}</li>)}
                </ul>
                <form action={generateChallenges} className="mt-2">
                  <input name="lessonId" type="hidden" value={lesson.id} />
                  <input name="classroomId" type="hidden" value={classroomId} />
                  <input name="confirmDifficulty" type="hidden" value="true" />
                  <input name="returnTo" type="hidden" value={`/teacher/classrooms/${classroomId}`} />
                  <PendingSubmitButton
                    className="press min-h-11 rounded-full bg-plant-600 px-4 text-xs font-semibold text-white hover:bg-plant-700 disabled:opacity-70"
                    pendingLabel="Generating draft…"
                  >
                    Confirm mix and generate draft
                  </PendingSubmitButton>
                </form>
                <p className="mt-1 text-xs text-ink-muted">
                  Applies only to the next eligible draft. Published or attempted assessments remain protected, and approval/publishing stay manual.
                </p>
              </>
            ) : (
              <p className="mt-1 rounded-lg bg-surface-muted px-3 py-2 text-xs leading-5 text-ink-soft">
                Not enough evidence to adapt difficulty: {result.reason}
              </p>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
