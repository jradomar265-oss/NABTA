"use client";

import { useRef, useState } from "react";

import { PendingSubmitButton } from "@/components/ui/pending-submit-button";
import { displayOption } from "@/i18n/answers";
import { optionDir, textDir } from "@/i18n/text-dir";
import { useI18n } from "@/i18n/client";
import { studentLesson } from "@/i18n/messages/student-lesson";

type Question = { id: string; prompt: string; options: string[] };

/** One question at a time. Every answer stays in the same form and is graded on the server. */
export function ChallengeForm({
  action,
  assignmentId,
  assessmentId,
  questions,
}: {
  action: (formData: FormData) => void | Promise<void>;
  assignmentId: string;
  assessmentId: string;
  questions: Question[];
}) {
  const { m, fmt, locale } = useI18n(studentLesson);
  const t = m.form;
  const keys = t.answerKeys.split(" ");
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const headings = useRef<(HTMLLegendElement | null)[]>([]);
  const last = step === questions.length - 1;
  const answered = answers[questions[step].id] !== undefined;
  const complete = questions.every((question) => answers[question.id] !== undefined);

  function go(next: number) {
    setStep(next);
    requestAnimationFrame(() => headings.current[next]?.focus());
  }

  return (
    <form
      action={action}
      className="mt-5"
      onSubmit={(event) => {
        // Enter on an answer must not send a half-finished challenge.
        if (!complete) event.preventDefault();
      }}
    >
      <input name="assignmentId" type="hidden" value={assignmentId} />
      <input name="assessmentId" type="hidden" value={assessmentId} />

      <ol aria-label={t.questionsLabel} className="flex gap-1.5">
        {questions.map((question, index) => (
          <li className="flex-1" key={question.id}>
            <button
              aria-current={index === step ? "step" : undefined}
              aria-label={fmt.fill(answers[question.id] !== undefined ? t.questionNAnswered : t.questionN, { n: fmt.number(index + 1) })}
              className="group flex min-h-11 w-full items-center"
              onClick={() => go(index)}
              type="button"
            >
              <span className={`h-2.5 w-full rounded-full transition-colors group-aria-[current=step]:ring-2 group-aria-[current=step]:ring-forest-700 group-aria-[current=step]:ring-offset-2 ${answers[question.id] !== undefined ? "bg-plant-600" : "bg-mint-200"}`} />
            </button>
          </li>
        ))}
      </ol>

      {questions.map((question, index) => (
        <fieldset className="mt-3" hidden={index !== step} key={question.id}>
          <legend className="text-balance text-xl font-semibold leading-snug text-ink outline-none" ref={(node) => { headings.current[index] = node; }} tabIndex={-1}>
            <span className="mb-1 block text-sm font-normal text-ink-muted">{fmt.fill(t.questionOf, { n: fmt.number(index + 1), total: fmt.number(questions.length) })}</span>
            <span className="block" dir={textDir(question.prompt)}>{question.prompt}</span>
          </legend>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {question.options.map((option, optionIndex) => (
              <label className="answer" key={`${question.id}-${optionIndex}`}>
                <input
                  checked={answers[question.id] === optionIndex}
                  className="sr-only"
                  name={`choice_${question.id}`}
                  onChange={() => setAnswers((current) => ({ ...current, [question.id]: optionIndex }))}
                  type="radio"
                  value={optionIndex}
                />
                <span aria-hidden="true" className="answer-key">{keys[optionIndex] ?? String.fromCharCode(65 + optionIndex)}</span>
                <span className="min-w-0" dir={optionDir(displayOption(option, locale), question.prompt)}>{displayOption(option, locale)}</span>
              </label>
            ))}
          </div>
        </fieldset>
      ))}

      <div className="mt-6 flex items-center justify-between gap-3">
        <button className="min-h-12 rounded-full px-4 text-sm font-medium text-ink-soft disabled:invisible" disabled={step === 0} onClick={() => go(step - 1)} type="button">
          {t.previous}
        </button>
        {last ? (
          <PendingSubmitButton className="pop disabled:opacity-50" disabled={!complete} pendingLabel={t.checking}>{t.submit}</PendingSubmitButton>
        ) : (
          <button className="pop disabled:opacity-50" disabled={!answered} onClick={() => go(step + 1)} type="button">{t.next}</button>
        )}
      </div>
      {last && answered && !complete ? <p className="mt-3 text-end text-sm text-ink-muted" role="status">{t.incomplete}</p> : null}
    </form>
  );
}
