"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState } from "react";

import { answerPracticeQuestion, type PracticeFeedback } from "@/app/actions/student-plan";
import { PendingSubmitButton } from "@/components/ui/pending-submit-button";
import type { PracticeQuestion } from "@/lib/learning/my-plan";
import { displayOption } from "@/i18n/answers";
import { optionDir, textDir } from "@/i18n/text-dir";
import { useI18n } from "@/i18n/client";
import { studentPlan } from "@/i18n/messages/student-plan";

/** One practice question. The answer is graded on the server; the next question is chosen by level. */
export function PracticeCard({ stepId, question }: { stepId: string; question: PracticeQuestion }) {
  const router = useRouter();
  const { m, locale } = useI18n(studentPlan);
  const t = m.practice;
  const keys = t.answerKeys.split(" ");
  const [feedback, action] = useActionState<PracticeFeedback, FormData>(answerPracticeQuestion, null);
  const answered = feedback?.ok ? feedback : null;

  return (
    <form action={action} className="rounded-2xl border border-line bg-surface p-5 sm:p-6" aria-labelledby="practice-prompt">
      <input name="stepId" type="hidden" value={stepId} />
      <input name="questionId" type="hidden" value={question.questionId} />
      <p className="flex items-center gap-2 text-sm">
        <span className="font-semibold text-ink">{t.label}</span>
        <span className="rounded-md bg-surface-muted px-2 py-0.5 font-medium text-ink-soft">{t.level[question.difficulty]}</span>
      </p>
      <p className="mt-3 text-lg font-medium leading-8 text-ink [text-wrap:pretty]" dir={textDir(question.prompt)} id="practice-prompt">{question.prompt}</p>

      <fieldset className="mt-5 grid gap-3" disabled={Boolean(answered)}>
        <legend className="sr-only">{t.chooseOne}</legend>
        {question.options.map((option, index) => {
          const graded = answered
            ? index === answered.correctIndex ? "right" : index === answered.choice ? "wrong" : "other"
            : undefined;
          return (
            <label className="answer" data-graded={graded} key={index}>
              <input className="sr-only" name="choice" required type="radio" value={index} />
              <span aria-hidden className="answer-key">{keys[index]}</span>
              <span dir={optionDir(displayOption(option, locale), question.prompt)}>{displayOption(option, locale)}</span>
              {graded === "right" ? <span className="ms-auto text-sm font-semibold text-plant-700">{t.rightAnswer}</span> : null}
              {graded === "wrong" && !answered?.correct ? <span className="ms-auto text-sm font-semibold text-danger-700">{t.yourAnswer}</span> : null}
            </label>
          );
        })}
      </fieldset>

      {!answered ? (
        <div className="mt-5 flex flex-wrap items-center gap-4">
          <PendingSubmitButton className="pop" pendingLabel={t.checking}>
            {t.checkAnswer}
          </PendingSubmitButton>
          <details className="text-sm text-ink-soft">
            <summary className="inline-flex min-h-11 cursor-pointer items-center font-semibold text-plant-700">{t.needHint}</summary>
            <p className="mt-1 max-w-[56ch] leading-6" dir={textDir(question.hint)}>{question.hint}</p>
          </details>
        </div>
      ) : (
        <div aria-live="polite" className={`mt-5 rounded-xl px-4 py-4 ${answered.correct ? "bg-plant-50" : "bg-danger-50"}`}>
          <p className={`text-base font-semibold ${answered.correct ? "text-plant-700" : "text-danger-700"}`}>
            {answered.correct ? t.right : t.notThisTime}
          </p>
          <p className="mt-1 max-w-[64ch] text-sm leading-6 text-ink-soft" dir={textDir(answered.explanation)}>{answered.explanation}</p>
          <div className="mt-4 flex flex-wrap gap-3">
            <button className="pop" onClick={() => router.refresh()} type="button">
              {t.next}
            </button>
            {answered.check.open ? (
              <Link className="nb-btn rounded-full border-plant-600 text-plant-700" href={`/student/plan/${stepId}?check=1`}>
                {t.takeMasteryCheck}
              </Link>
            ) : null}
          </div>
        </div>
      )}
      {feedback && !feedback.ok ? <p className="mt-3 text-sm font-medium text-danger-700" role="alert">{feedback.message}</p> : null}
    </form>
  );
}
