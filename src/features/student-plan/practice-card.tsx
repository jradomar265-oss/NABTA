"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState } from "react";

import { answerPracticeQuestion, type PracticeFeedback } from "@/app/actions/student-plan";
import { PendingSubmitButton } from "@/components/ui/pending-submit-button";
import type { PracticeQuestion } from "@/lib/learning/my-plan";

const LEVEL = { easy: "Easy", medium: "Medium", hard: "Hard" } as const;

/** One practice question. The answer is graded on the server; the next question is chosen by level. */
export function PracticeCard({ stepId, question }: { stepId: string; question: PracticeQuestion }) {
  const router = useRouter();
  const [feedback, action] = useActionState<PracticeFeedback, FormData>(answerPracticeQuestion, null);
  const answered = feedback?.ok ? feedback : null;

  return (
    <form action={action} className="rounded-2xl border border-line bg-surface p-5" aria-labelledby="practice-prompt">
      <input name="stepId" type="hidden" value={stepId} />
      <input name="questionId" type="hidden" value={question.questionId} />
      <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Practice · {LEVEL[question.difficulty]}</p>
      <p className="mt-1 text-base font-medium leading-7 text-ink" id="practice-prompt">{question.prompt}</p>

      <fieldset className="mt-3 grid gap-2" disabled={Boolean(answered)}>
        <legend className="sr-only">Choose one answer</legend>
        {question.options.map((option, index) => {
          const state = answered
            ? index === answered.correctIndex
              ? "border-plant-500 bg-plant-50 text-plant-700"
              : index === answered.choice
                ? "border-danger-500 bg-danger-50 text-danger-700"
                : "border-line opacity-70"
            : "border-line hover:bg-surface-muted has-[:checked]:border-plant-500 has-[:checked]:bg-plant-50";
          return (
            <label className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border px-4 py-2 text-sm ${state}`} key={index}>
              <input className="size-4 accent-plant-600" name="choice" required type="radio" value={index} />
              <span>{option}</span>
              {answered && index === answered.correctIndex ? <span className="ms-auto text-xs font-semibold">Right answer</span> : null}
              {answered && index === answered.choice && !answered.correct ? <span className="ms-auto text-xs font-semibold">Your answer</span> : null}
            </label>
          );
        })}
      </fieldset>

      {!answered ? (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <PendingSubmitButton className="inline-flex min-h-11 items-center rounded-xl bg-plant-600 px-5 text-sm font-semibold text-white hover:bg-plant-700" pendingLabel="Checking…">
            Check my answer
          </PendingSubmitButton>
          <details className="text-sm text-ink-soft">
            <summary className="inline-flex min-h-11 cursor-pointer items-center font-medium text-plant-700">Need a hint?</summary>
            <p className="mt-1 max-w-[56ch] leading-6">{question.hint}</p>
          </details>
        </div>
      ) : (
        <div aria-live="polite" className="mt-4">
          <p className={`text-base font-semibold ${answered.correct ? "text-plant-700" : "text-danger-700"}`}>
            {answered.correct ? "Right." : "Not this time."}
          </p>
          <p className="mt-1 max-w-[64ch] text-sm leading-6 text-ink-soft">{answered.explanation}</p>
          <div className="mt-4 flex flex-wrap gap-3">
            <button className="inline-flex min-h-11 items-center rounded-xl bg-plant-600 px-5 text-sm font-semibold text-white hover:bg-plant-700" onClick={() => router.refresh()} type="button">
              Next question
            </button>
            {answered.check.open ? (
              <Link className="inline-flex min-h-11 items-center rounded-xl border border-plant-600 px-5 text-sm font-semibold text-plant-700 hover:bg-plant-50" href={`/student/plan/${stepId}?check=1`}>
                Take the mastery check
              </Link>
            ) : null}
          </div>
        </div>
      )}
      {feedback && !feedback.ok ? <p className="mt-3 text-sm font-medium text-danger-700" role="alert">{feedback.message}</p> : null}
    </form>
  );
}
