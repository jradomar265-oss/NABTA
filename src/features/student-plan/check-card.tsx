"use client";

import Link from "next/link";
import { useActionState } from "react";

import { submitMasteryCheck, type CheckResult } from "@/app/actions/student-plan";
import { PendingSubmitButton } from "@/components/ui/pending-submit-button";
import type { CheckQuestion } from "@/lib/learning/my-plan";

/** The mastery check: 3 new questions, sent together, graded on the server. */
export function CheckCard({ stepId, round, questions }: { stepId: string; round: number; questions: CheckQuestion[] }) {
  const [result, action] = useActionState<CheckResult, FormData>(submitMasteryCheck, null);
  const done = result?.ok ? result : null;

  return (
    <form action={action} className="rounded-2xl border border-line bg-surface p-5">
      <input name="stepId" type="hidden" value={stepId} />
      <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Mastery check · round {round} of 2</p>
      <p className="mt-1 text-sm leading-6 text-ink-soft">
        3 questions you have not seen. Get all 3 right and this objective is mastered. No hints here: show what you can do.
      </p>

      <ol className="mt-4 space-y-5">
        {questions.map((question, number) => {
          const graded = done?.results.find((item) => item.questionId === question.questionId);
          return (
            <li key={question.questionId}>
              <input name="questionId" type="hidden" value={question.questionId} />
              <fieldset disabled={Boolean(done)}>
                <legend className="text-base font-medium leading-7 text-ink">{number + 1}. {question.prompt}</legend>
                <div className="mt-2 grid gap-2">
                  {question.options.map((option, index) => {
                    const state = graded
                      ? index === graded.correctIndex
                        ? "border-plant-500 bg-plant-50 text-plant-700"
                        : index === graded.choice
                          ? "border-danger-500 bg-danger-50 text-danger-700"
                          : "border-line opacity-70"
                      : "border-line hover:bg-surface-muted has-[:checked]:border-plant-500 has-[:checked]:bg-plant-50";
                    return (
                      <label className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border px-4 py-2 text-sm ${state}`} key={index}>
                        <input className="size-4 accent-plant-600" name={`choice-${question.questionId}`} required type="radio" value={index} />
                        <span>{option}</span>
                      </label>
                    );
                  })}
                </div>
                {graded ? <p className="mt-2 text-sm leading-6 text-ink-soft">{graded.correct ? "Right. " : "Not this one. "}{graded.explanation}</p> : null}
              </fieldset>
            </li>
          );
        })}
      </ol>

      {!done ? (
        <PendingSubmitButton className="mt-5 inline-flex min-h-11 items-center rounded-xl bg-plant-600 px-5 text-sm font-semibold text-white hover:bg-plant-700" pendingLabel="Checking…">
          Send my answers
        </PendingSubmitButton>
      ) : (
        <div aria-live="polite" className={`mt-5 rounded-xl px-4 py-3 ${done.passed ? "bg-plant-50 text-plant-700" : "bg-gold-50 text-gold-700"}`}>
          <p className="text-base font-semibold">
            {done.passed
              ? "Mastered. Well done."
              : done.status === "needs_teacher"
                ? `${done.right} of 3. Your teacher will go through this with you.`
                : `${done.right} of 3. Not yet: practise a little more, then try round 2.`}
          </p>
          <Link className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4" href={done.passed || done.status === "needs_teacher" ? "/student/plan" : `/student/plan/${stepId}`}>
            {done.passed || done.status === "needs_teacher" ? "Back to my plan" : "Back to practice"}
          </Link>
        </div>
      )}
      {result && !result.ok ? <p className="mt-3 text-sm font-medium text-danger-700" role="alert">{result.message}</p> : null}
    </form>
  );
}
