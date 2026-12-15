import {
  approveAssessment,
  deleteQuestion,
  generateChallenges,
  publishAssessment,
  unpublishAssessment,
} from "@/app/actions/assessments";
import { PendingSubmitButton } from "@/components/ui/pending-submit-button";
import { QuestionEditor } from "./QuestionEditor";
import type { AiSetup } from "@/lib/ai/types";
import { teacherStudioChallenges } from "@/i18n/messages/teacher-studio-challenges";
import { getI18n } from "@/i18n/server";
import { displayOption } from "@/i18n/answers";
import { optionDir, textDir } from "@/i18n/text-dir";

export type QuestionView = {
  id: string;
  position: number;
  kind: "multiple_choice" | "true_false";
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  objectiveId: string | null;
  difficulty?: "easy" | "medium" | "hard" | null;
  /** Per option, what choosing it reveals; "" for the correct one. Teacher-only. */
  misconceptions?: string[] | null;
};

export type AssessmentView = {
  id: string;
  title: string;
  status: "draft" | "approved" | "published";
  questions: QuestionView[];
};

const STATUS_STYLE: Record<AssessmentView["status"], string> = {
  draft: "bg-gold-100 text-ink",
  approved: "bg-mint-100 text-forest-700",
  published: "bg-forest-700 text-white",
};


/**
 * Teacher review surface for generated challenges.
 *
 * The answer key is shown here (teachers only) and is never sent to the student
 * bundle: it lives in its own table with no student policy.
 */
export async function AssessmentPanel({
  lessonId,
  assessment,
  approvedObjectiveCount,
  setup,
  objectiveStatements,
}: {
  lessonId: string;
  assessment: AssessmentView | null;
  approvedObjectiveCount: number;
  setup: AiSetup;
  objectiveStatements: Map<string, string>;
}) {
  const { m, fmt } = await getI18n(teacherStudioChallenges);
  return (
    <div className="mt-4 space-y-4 rounded-xl border border-line bg-surface p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h4 className="text-base font-semibold text-ink">{m.title}</h4>
          <p className="text-xs text-ink-soft">
            {assessment
              ? fmt.fill(m.summary, { questions: fmt.plural(m.questionCount, assessment.questions.length), status: m.statusLabel[assessment.status] })
              : m.none}
          </p>
        </div>
        <form action={generateChallenges}>
          <input name="lessonId" type="hidden" value={lessonId} />
          <PendingSubmitButton
            className="min-h-11 press rounded-full bg-plant-600 px-4 text-sm font-semibold text-white hover:bg-plant-700 disabled:opacity-60"
            disabled={approvedObjectiveCount === 0}
            pendingLabel={m.generating}
            title={approvedObjectiveCount === 0 ? m.approveObjectiveFirst : undefined}
          >
            {assessment ? m.regenerate : m.generate}
          </PendingSubmitButton>
        </form>
      </div>

      <p className="rounded-lg bg-surface-muted px-3 py-2 text-xs leading-5 text-ink-soft">{m.aiDraft}</p>
      {approvedObjectiveCount === 0 && (
        <p className="rounded-lg bg-surface-muted px-3 py-2 text-xs leading-5 text-ink-soft">
          {m.needObjective}
        </p>
      )}
      <p className="text-xs leading-5 text-ink-soft">
        {m.answerKeys}
      </p>

      {assessment && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <span className={`rounded-full px-3 py-1 text-xs font-medium capitalize ${STATUS_STYLE[assessment.status]}`}>{m.statusChip[assessment.status] ?? assessment.status}</span>
            {assessment.status === "draft" && (
              <form action={approveAssessment}>
                <input name="assessmentId" type="hidden" value={assessment.id} />
                <PendingSubmitButton className="min-h-11 press rounded-full border border-line-strong bg-surface px-4 text-sm font-medium text-ink hover:bg-mint-50 disabled:opacity-70" pendingLabel={m.approving}>
                  {m.approve}
                </PendingSubmitButton>
              </form>
            )}
            {assessment.status === "approved" && (
              <form action={publishAssessment}>
                <input name="assessmentId" type="hidden" value={assessment.id} />
                <PendingSubmitButton className="min-h-11 press rounded-full bg-plant-600 px-4 text-sm font-semibold text-white hover:bg-plant-700 disabled:opacity-70" pendingLabel={m.publishing}>
                  {m.publish}
                </PendingSubmitButton>
              </form>
            )}
            {assessment.status === "published" && (
              <form action={unpublishAssessment}>
                <input name="assessmentId" type="hidden" value={assessment.id} />
                <PendingSubmitButton className="min-h-11 press rounded-full border border-line-strong bg-surface px-4 text-sm font-medium text-ink hover:bg-mint-50 disabled:opacity-70" pendingLabel={m.unpublishing}>
                  {m.unpublish}
                </PendingSubmitButton>
              </form>
            )}
          </div>

          <div className="space-y-3">
            {assessment.questions.map((question, index) => (
              <div className="rounded-lg border border-line bg-surface p-3" key={question.id}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded bg-surface-muted px-2 py-0.5 text-xs font-semibold text-ink-soft">{fmt.fill(m.questionNumber, { n: fmt.number(index + 1) })}</span>
                  <span className="rounded bg-surface-muted px-2 py-0.5 text-xs font-semibold text-ink-soft">
                    {question.kind === "true_false" ? m.kind.trueFalse : m.kind.multipleChoice}
                  </span>
                  {question.difficulty ? (
                    <span className="rounded bg-surface-muted px-2 py-0.5 text-xs font-semibold capitalize text-ink-soft">{m.difficulty[question.difficulty] ?? question.difficulty}</span>
                  ) : null}
                  {question.objectiveId && objectiveStatements.get(question.objectiveId) && (
                    <span className="text-xs text-ink-soft">{fmt.fill(m.objectiveLink, { statement: objectiveStatements.get(question.objectiveId) ?? "" })}</span>
                  )}
                </div>

                {question.misconceptions?.some(Boolean) ? (
                  <details className="mt-2 rounded-lg bg-surface-muted px-3 py-2 text-xs leading-5 text-ink-soft">
                    <summary className="min-h-11 cursor-pointer content-center font-semibold text-ink">{m.misconceptionsTitle}</summary>
                    <ul className="space-y-1 pb-1">
                      {question.options.map((option, optionIndex) =>
                        question.misconceptions?.[optionIndex] ? (
                          <li key={`${question.id}-${optionIndex}`}>
                            <span className="font-medium text-ink"><span dir={optionDir(displayOption(option, fmt.locale), question.prompt)}>{displayOption(option, fmt.locale)}</span>:</span> <span dir={textDir(question.misconceptions[optionIndex])}>{question.misconceptions[optionIndex]}</span>
                          </li>
                        ) : null,
                      )}
                    </ul>
                    <p className="pb-1">{m.misconceptionsNote}</p>
                  </details>
                ) : null}

                <QuestionEditor
                  correctIndex={question.correctIndex}
                  explanation={question.explanation}
                  kind={question.kind}
                  options={question.options}
                  prompt={question.prompt}
                  questionId={question.id}
                />

                <form action={deleteQuestion} className="mt-2">
                  <input name="questionId" type="hidden" value={question.id} />
                  <button className="inline-flex min-h-11 items-center text-xs font-semibold text-ink-soft underline" type="submit">
                    {m.remove}
                  </button>
                </form>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
