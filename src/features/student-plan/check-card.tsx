"use client";

import Link from "next/link";
import { useActionState } from "react";

import { submitMasteryCheck, type CheckResult } from "@/app/actions/student-plan";
import { PendingSubmitButton } from "@/components/ui/pending-submit-button";
import type { CheckQuestion } from "@/lib/learning/my-plan";
import { displayOption } from "@/i18n/answers";
import { optionDir, textDir } from "@/i18n/text-dir";
import { useI18n } from "@/i18n/client";
import { studentPlan } from "@/i18n/messages/student-plan";

/** The mastery check: 3 new questions, sent together, graded on the server. */
export function CheckCard({ stepId, round, questions }: { stepId: string; round: number; questions: CheckQuestion[] }) {
  const { m, fmt, locale } = useI18n(studentPlan);
  const t = m.check;
  const keys = m.practice.answerKeys.split(" ");
  const [result, action] = useActionState<CheckResult, FormData>(submitMasteryCheck, null);
  const done = result?.ok ? result : null;

  return (
    <form action={action} className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
      <input name="stepId" type="hidden" value={stepId} />
      <p className="flex items-center gap-2 text-sm">
        <span className="font-semibold text-ink">{t.label}</span>
        <span className="rounded-md bg-surface-muted px-2 py-0.5 font-medium text-ink-soft">{fmt.fill(t.round, { round: fmt.number(round) })}</span>
      </p>
      <p className="mt-2 max-w-[60ch] text-sm leading-6 text-ink-soft">
        {t.intro}
      </p>

      <ol className="mt-6 grid gap-8">
        {questions.map((question, number) => {
          const graded = done?.results.find((item) => item.questionId === question.questionId);
          return (
            <li key={question.questionId}>
              <input name="questionId" type="hidden" value={question.questionId} />
              <fieldset disabled={Boolean(done)}>
                <legend className="w-full text-lg font-medium leading-8 text-ink" dir={textDir(question.prompt)}>{number + 1}. {question.prompt}</legend>
                <div className="mt-3 grid gap-3">
                  {question.options.map((option, index) => {
                    const state = graded
                      ? index === graded.correctIndex ? "right" : index === graded.choice ? "wrong" : "other"
                      : undefined;
                    return (
                      <label className="answer" data-graded={state} key={index}>
                        <input className="sr-only" name={`choice-${question.questionId}`} required type="radio" value={index} />
                        <span aria-hidden className="answer-key">{keys[index]}</span>
                        <span dir={optionDir(displayOption(option, locale), question.prompt)}>{displayOption(option, locale)}</span>
                      </label>
                    );
                  })}
                </div>
                {graded ? <p className="mt-3 text-sm leading-6 text-ink-soft">{graded.correct ? t.right : t.notThisOne}<span dir={textDir(graded.explanation)}>{graded.explanation}</span></p> : null}
              </fieldset>
            </li>
          );
        })}
      </ol>

      {!done ? (
        <PendingSubmitButton className="pop mt-8" pendingLabel={t.checking}>
          {t.send}
        </PendingSubmitButton>
      ) : (
        <div aria-live="polite" className={`mt-8 rounded-xl px-4 py-4 ${done.passed ? "bg-plant-50 text-plant-700" : "bg-gold-50 text-gold-700"}`}>
          <p className="text-base font-semibold">
            {done.passed
              ? t.passed
              : fmt.fill(done.status === "needs_teacher" ? t.needsTeacher : t.tryAgain, { right: fmt.number(done.right) })}
          </p>
          <Link className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4" href={done.passed || done.status === "needs_teacher" ? "/student/plan" : `/student/plan/${stepId}`}>
            {done.passed || done.status === "needs_teacher" ? t.backToPlan : t.backToPractice}
          </Link>
        </div>
      )}
      {result && !result.ok ? <p className="mt-3 text-sm font-medium text-danger-700" role="alert">{result.message}</p> : null}
    </form>
  );
}
