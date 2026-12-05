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

const STATUS_LABEL: Record<AssessmentView["status"], string> = {
  draft: "Draft — hidden from students",
  approved: "Approved — not published",
  published: "Published to assigned classes",
};

/**
 * Teacher review surface for generated challenges.
 *
 * The answer key is shown here (teachers only) and is never sent to the student
 * bundle: it lives in its own table with no student policy.
 */
export function AssessmentPanel({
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
  return (
    <div className="mt-4 space-y-4 rounded-xl border border-line bg-surface p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h4 className="text-base font-semibold text-ink">Challenges</h4>
          <p className="text-xs text-ink-soft">
            {assessment
              ? `${assessment.questions.length} question${assessment.questions.length === 1 ? "" : "s"} · ${STATUS_LABEL[assessment.status]}`
              : "No challenge set yet."}
          </p>
        </div>
        <form action={generateChallenges}>
          <input name="lessonId" type="hidden" value={lessonId} />
          <PendingSubmitButton
            className="min-h-11 press rounded-full bg-plant-600 px-4 text-sm font-semibold text-white hover:bg-plant-700 disabled:opacity-60"
            disabled={approvedObjectiveCount === 0}
            pendingLabel="Generating…"
            title={approvedObjectiveCount === 0 ? "Approve a learning objective first" : undefined}
          >
            {assessment ? "Regenerate challenges" : "Generate challenges"}
          </PendingSubmitButton>
        </form>
      </div>

      <p className="rounded-lg bg-surface-muted px-3 py-2 text-xs leading-5 text-ink-soft">AI-assisted draft. Review before approval.</p>
      {approvedObjectiveCount === 0 && (
        <p className="rounded-lg bg-surface-muted px-3 py-2 text-xs leading-5 text-ink-soft">
          Every question must point at an approved objective, so approve at least one objective above before generating.
        </p>
      )}
      <p className="text-xs leading-5 text-ink-soft">
        Answer keys are stored separately from questions and are never sent to students. Editing any question returns the set to
        draft and hides it from students.
      </p>

      {assessment && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <span className={`rounded-full px-3 py-1 text-xs font-medium capitalize ${STATUS_STYLE[assessment.status]}`}>{assessment.status}</span>
            {assessment.status === "draft" && (
              <form action={approveAssessment}>
                <input name="assessmentId" type="hidden" value={assessment.id} />
                <PendingSubmitButton className="min-h-11 press rounded-full border border-line-strong bg-surface px-4 text-sm font-medium text-ink hover:bg-mint-50 disabled:opacity-70" pendingLabel="Approving…">
                  Approve this challenge set
                </PendingSubmitButton>
              </form>
            )}
            {assessment.status === "approved" && (
              <form action={publishAssessment}>
                <input name="assessmentId" type="hidden" value={assessment.id} />
                <PendingSubmitButton className="min-h-11 press rounded-full bg-plant-600 px-4 text-sm font-semibold text-white hover:bg-plant-700 disabled:opacity-70" pendingLabel="Publishing…">
                  Publish to students
                </PendingSubmitButton>
              </form>
            )}
            {assessment.status === "published" && (
              <form action={unpublishAssessment}>
                <input name="assessmentId" type="hidden" value={assessment.id} />
                <PendingSubmitButton className="min-h-11 press rounded-full border border-line-strong bg-surface px-4 text-sm font-medium text-ink hover:bg-mint-50 disabled:opacity-70" pendingLabel="Unpublishing…">
                  Unpublish
                </PendingSubmitButton>
              </form>
            )}
          </div>

          <div className="space-y-3">
            {assessment.questions.map((question, index) => (
              <div className="rounded-lg border border-line bg-surface p-3" key={question.id}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded bg-surface-muted px-2 py-0.5 text-xs font-semibold text-ink-soft">Q{index + 1}</span>
                  <span className="rounded bg-surface-muted px-2 py-0.5 text-xs font-semibold text-ink-soft">
                    {question.kind === "true_false" ? "True / false" : "Multiple choice"}
                  </span>
                  {question.difficulty ? (
                    <span className="rounded bg-surface-muted px-2 py-0.5 text-xs font-semibold capitalize text-ink-soft">{question.difficulty}</span>
                  ) : null}
                  {question.objectiveId && objectiveStatements.get(question.objectiveId) && (
                    <span className="text-xs text-ink-soft">→ {objectiveStatements.get(question.objectiveId)}</span>
                  )}
                </div>

                {question.misconceptions?.some(Boolean) ? (
                  <details className="mt-2 rounded-lg bg-surface-muted px-3 py-2 text-xs leading-5 text-ink-soft">
                    <summary className="min-h-11 cursor-pointer content-center font-semibold text-ink">What each wrong answer reveals</summary>
                    <ul className="space-y-1 pb-1">
                      {question.options.map((option, optionIndex) =>
                        question.misconceptions?.[optionIndex] ? (
                          <li key={`${question.id}-${optionIndex}`}>
                            <span className="font-medium text-ink">{option}:</span> {question.misconceptions[optionIndex]}
                          </li>
                        ) : null,
                      )}
                    </ul>
                    <p className="pb-1">Used to build each student&apos;s plan. Changing the options or the correct answer clears these notes.</p>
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
                    Remove this question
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
