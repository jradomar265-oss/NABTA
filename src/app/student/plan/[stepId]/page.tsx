import Link from "next/link";
import { notFound } from "next/navigation";

import { askCompanion } from "@/app/actions/companion";
import { Icon } from "@/components/ui/icon";
import { PendingSubmitButton } from "@/components/ui/pending-submit-button";
import { CheckCard } from "@/features/student-plan/check-card";
import { PracticeCard } from "@/features/student-plan/practice-card";
import { StageTrack } from "@/features/student-plan/stage-track";
import { requireRole } from "@/lib/auth/require-role";
import { loadCheckQuestions, loadMyPlan, loadPracticeQuestion } from "@/lib/learning/my-plan";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

type Params = Promise<{ stepId: string }>;
type SearchParams = Promise<{ check?: string; askError?: string }>;

/** One step of the student's plan: another way in, practice by level, the mastery check and the buddy. */
export default async function PlanStepPage({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  const profile = await requireRole("student");
  const { stepId } = await params;
  const query = await searchParams;
  const supabase = await createSupabaseServerClient();
  if (!supabase) notFound();
  const plan = await loadMyPlan(supabase);
  const step = plan.ok ? plan.steps.find((item) => item.stepId === stepId) : undefined;
  if (!step || step.status === "queued") notFound();

  const checking = query.check === "1" && step.status === "active" && step.check.open;
  const [practice, checkQuestions] = await Promise.all([
    step.status === "active" && !checking ? loadPracticeQuestion(supabase, step.stepId) : null,
    checking ? loadCheckQuestions(supabase, step.stepId) : null,
  ]);

  const { data: messageRows } = step.assignmentId
    ? await supabase
      .from("companion_messages")
      .select("question, answer, refused, created_at")
      .eq("student_id", profile.id)
      .eq("assignment_id", step.assignmentId)
      .order("created_at", { ascending: false })
      .limit(3)
    : { data: [] };
  const messages = ((messageRows ?? []) as { question: string; answer: string; refused: boolean; created_at: string }[]).reverse();

  const opensWhen = step.check.round === 1
    ? "The mastery check opens once you get a medium or hard question right (after at least 4 answers), or after 8 answers."
    : "Round 2 opens after 3 more answers with 2 right, or after 6 more answers.";

  // The help column only sits beside practice; the mastery check takes the full width on its own.
  const support = !checking && Boolean(step.explanation || step.hint || step.workedExample || step.teacherNote || step.teacherLink);

  return (
    <section className="mx-auto max-w-6xl">
      <Link className="inline-flex min-h-11 items-center gap-2 text-sm text-ink-muted underline-offset-4 hover:underline" href="/student/plan">
        <Icon name="arrow-left" size={16} />
        My plan
      </Link>
      <header className="max-w-3xl">
        <p className="mt-1 text-sm text-ink-muted">{step.lessonTitle}</p>
        <h1 className="s-title mt-1">{step.objective}</h1>
        <StageTrack className="mt-6 max-w-xl" step={step} />
      </header>

      {step.status === "mastered" ? (
        <p className="mt-6 max-w-3xl rounded-xl bg-plant-50 px-4 py-3 text-sm font-medium text-plant-700">You mastered this. Well done.</p>
      ) : null}
      {step.status === "needs_teacher" ? (
        <p className="mt-6 max-w-3xl rounded-xl bg-gold-50 px-4 py-3 text-sm text-gold-700">
          This one is tricky, and that is fine. Your teacher can see your answers and will go through it with you.
        </p>
      ) : null}

      <div className={`mt-8 grid items-start gap-6 ${support ? "lg:grid-cols-[minmax(0,1fr)_22rem]" : checking ? "" : "max-w-3xl"}`}>
        <div className="grid min-w-0 gap-8">
          {step.status === "active" ? (
            <section aria-label={checking ? "Mastery check" : "Practice"} className={checking ? "max-w-3xl" : ""}>
              {checking ? (
                checkQuestions && checkQuestions.length === 3 ? (
                  <CheckCard key={checkQuestions.map((question) => question.questionId).join()} questions={checkQuestions} round={step.check.round} stepId={step.stepId} />
                ) : (
                  <p className="rounded-xl bg-danger-50 px-4 py-3 text-sm text-danger-700" role="alert">The check could not be loaded. Go back and try again.</p>
                )
              ) : (
                <>
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                    <h2 className="text-lg font-semibold text-ink">Practice</h2>
                    {step.check.open ? (
                      <Link className="nb-btn rounded-full border-plant-600 text-plant-700" href={`/student/plan/${step.stepId}?check=1`}>
                        Take the mastery check
                      </Link>
                    ) : (
                      <p className="max-w-[44ch] text-sm leading-6 text-ink-muted">{opensWhen}</p>
                    )}
                  </div>
                  {practice ? (
                    <PracticeCard key={practice.questionId} question={practice} stepId={step.stepId} />
                  ) : (
                    <p className="rounded-xl bg-danger-50 px-4 py-3 text-sm text-danger-700" role="alert">The next question could not be loaded. Reload the page.</p>
                  )}
                </>
              )}
            </section>
          ) : null}

          {step.assignmentId && step.status !== "mastered" ? (
            <section aria-labelledby="buddy-title" className={`${checking ? "max-w-3xl " : ""}rounded-2xl bg-surface-muted p-5 sm:p-6`} id="buddy">
              <h2 className="text-lg font-semibold text-ink" id="buddy-title">Ask your study buddy</h2>
              <p className="mt-1 max-w-[64ch] text-sm leading-6 text-ink-muted">It knows this is the part you are working on. It explains and gives hints, never the answers. Your teacher can see what you ask.</p>
              {query.askError ? <p className="mt-3 rounded-lg bg-gold-50 px-4 py-3 text-sm text-gold-700" role="alert">{query.askError}</p> : null}
              {messages.length ? (
                <ol className="mt-4 space-y-3">
                  {messages.map((message) => (
                    <li className="space-y-2" key={message.created_at}>
                      <p className="ms-auto w-fit max-w-[85%] rounded-xl rounded-ee-sm bg-forest-700 px-4 py-2.5 text-sm text-white">{message.question}</p>
                      <p className="w-fit max-w-[90%] rounded-xl rounded-es-sm bg-surface px-4 py-2.5 text-sm leading-6 text-ink">{message.answer}</p>
                    </li>
                  ))}
                </ol>
              ) : null}
              <form action={askCompanion} className="mt-4 grid gap-2">
                <input name="assignmentId" type="hidden" value={step.assignmentId} />
                <input name="stepId" type="hidden" value={step.stepId} />
                <input name="returnTo" type="hidden" value="plan" />
                <label className="text-sm font-semibold text-ink" htmlFor="buddy-question">Your question</label>
                <textarea className="min-h-20 w-full rounded-xl border border-line-strong bg-surface px-3 py-2 text-sm text-ink focus:border-turquoise-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-turquoise-500/40" id="buddy-question" maxLength={600} minLength={3} name="question" placeholder="What part is confusing?" required />
                <div>
                  <PendingSubmitButton className="pop" pendingLabel="Thinking…">
                    Ask
                  </PendingSubmitButton>
                </div>
              </form>
            </section>
          ) : null}
        </div>

        {support ? (
          <aside aria-label="Help with this part" className="order-first grid gap-4 lg:order-none lg:sticky lg:top-6">
            {step.explanation ? (
              <article className="rounded-2xl border border-line bg-surface p-5">
                <h2 className="text-lg font-semibold text-ink">Another way to see it</h2>
                <p className="mt-2 text-sm leading-7 text-ink-soft">{step.explanation}</p>
              </article>
            ) : null}
            {step.hint ? (
              <article className="rounded-2xl border border-gold-300 bg-gold-50 p-5">
                <h2 className="text-lg font-semibold text-ink">A tip for you</h2>
                <p className="mt-2 text-sm leading-7 text-ink-soft">{step.hint}</p>
              </article>
            ) : null}
            {step.workedExample ? (
              <details className="rounded-2xl border border-line bg-surface p-5">
                <summary className="cursor-pointer text-lg font-semibold text-ink">Worked example</summary>
                <p className="mt-2 text-sm font-medium leading-7 text-ink">{step.workedExample.problem}</p>
                <ol className="mt-2 list-decimal space-y-1 ps-5 text-sm leading-6 text-ink-soft">
                  {step.workedExample.steps.map((line, index) => <li key={index}>{line}</li>)}
                </ol>
                <p className="mt-2 text-sm leading-6 text-ink"><span className="font-semibold">Answer:</span> {step.workedExample.answer}</p>
              </details>
            ) : null}
            {step.teacherNote || step.teacherLink ? (
              <article className="rounded-2xl border border-line bg-surface p-5">
                <h2 className="text-lg font-semibold text-ink">From your teacher</h2>
                {step.teacherNote ? <p className="mt-2 text-sm leading-7 text-ink-soft">{step.teacherNote}</p> : null}
                {step.teacherLink ? (
                  <a className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold text-plant-700 underline underline-offset-4" href={step.teacherLink} rel="noreferrer" target="_blank">
                    Open the link from your teacher
                  </a>
                ) : null}
              </article>
            ) : null}
          </aside>
        ) : null}
      </div>
    </section>
  );
}
