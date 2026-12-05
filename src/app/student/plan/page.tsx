import Link from "next/link";

import { Icon } from "@/components/ui/icon";
import { StageTrack } from "@/features/student-plan/stage-track";
import { requireRole } from "@/lib/auth/require-role";
import { loadMyPlan, type MyStep } from "@/lib/learning/my-plan";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const STATUS: Record<MyStep["status"], { label: string; style: string }> = {
  active: { label: "Working on it", style: "bg-turquoise-100 text-turquoise-700" },
  queued: { label: "Next", style: "bg-surface-muted text-ink-muted" },
  mastered: { label: "Mastered", style: "bg-plant-100 text-plant-700" },
  needs_teacher: { label: "With your teacher", style: "bg-gold-100 text-gold-700" },
};

function progressLine(step: MyStep) {
  if (step.status === "needs_teacher") return "Your teacher will help you with this one.";
  if (step.check.open) return "The mastery check is open.";
  return `${step.practiceAnswers} practice answer${step.practiceAnswers === 1 ? "" : "s"} so far.`;
}

/** The student's own plan: the objectives they are working on, a few at a time. */
export default async function MyPlanPage() {
  await requireRole("student");
  const supabase = await createSupabaseServerClient();
  const plan = supabase ? await loadMyPlan(supabase) : { ok: false as const };
  const steps = plan.ok ? plan.steps : [];
  const working = steps.filter((step) => step.status === "active" || step.status === "needs_teacher");
  const next = steps.filter((step) => step.status === "queued");
  const done = steps.filter((step) => step.status === "mastered");
  const side = next.length > 0 || done.length > 0;

  return (
    <section className="mx-auto max-w-5xl">
      <h1 className="s-title">My plan</h1>
      <p className="mt-2 max-w-[60ch] text-base leading-7 text-ink-soft">
        Built from your own answers. Each part is something you are close to: read the other way in, practise, then show you have it in a short check.
      </p>

      {!plan.ok ? (
        <p className="mt-6 rounded-xl bg-danger-50 px-4 py-3 text-sm text-danger-700" role="alert">Your plan could not be loaded. Try again in a moment.</p>
      ) : steps.length === 0 ? (
        <div className="mt-8 rounded-2xl border border-line bg-surface p-6">
          <h2 className="text-lg font-semibold text-ink">Nothing to work on right now</h2>
          <p className="mt-1 text-sm leading-6 text-ink-muted">When a challenge shows something you have not mastered yet, your teacher can add it here with practice made for it.</p>
        </div>
      ) : (
        <div className={`mt-8 grid gap-8 ${side && working.length ? "lg:grid-cols-[minmax(0,1fr)_18rem]" : "max-w-3xl"}`}>
          {working.length ? (
            <ol className="grid content-start gap-4">
              {working.map((step) => (
                <li key={step.stepId}>
                  <Link className="plan-step group block rounded-2xl border border-line bg-surface p-5 sm:p-6" href={`/student/plan/${step.stepId}`}>
                    <span className="flex flex-wrap items-center gap-x-3 gap-y-2">
                      <span className={`rounded-md px-2 py-0.5 text-sm font-semibold ${STATUS[step.status].style}`}>{STATUS[step.status].label}</span>
                      <span className="text-sm text-ink-muted">{step.lessonTitle}</span>
                    </span>
                    <span className="mt-3 block text-xl font-medium leading-8 text-ink [text-wrap:balance]">{step.objective}</span>
                    <StageTrack className="mt-5" step={step} />
                    <span className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
                      <span className="text-sm text-ink-muted">{progressLine(step)}</span>
                      <span className="inline-flex min-h-11 items-center gap-2 rounded-full bg-plant-600 px-5 text-sm font-semibold text-white group-hover:bg-plant-700">
                        {step.status === "needs_teacher" ? "Open" : step.check.open ? "Take the check" : "Continue"}
                        <Icon name="arrow-right" size={16} />
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ol>
          ) : null}

          {side ? (
            <aside className="grid content-start gap-8">
              {next.length ? (
                <section aria-labelledby="next">
                  <h2 className="text-base font-semibold text-ink" id="next">Coming next</h2>
                  <ul className="mt-3 grid gap-2">
                    {next.map((step) => (
                      <li className="rounded-xl bg-surface-muted px-4 py-3 text-sm leading-6 text-ink-soft" key={step.stepId}>{step.objective}</li>
                    ))}
                  </ul>
                </section>
              ) : null}
              {done.length ? (
                <section aria-labelledby="done">
                  <h2 className="text-base font-semibold text-ink" id="done">Mastered</h2>
                  <ul className="mt-3 grid gap-2">
                    {done.map((step) => (
                      <li className="flex gap-3 rounded-xl bg-plant-50 px-4 py-3 text-sm leading-6 text-plant-700" key={step.stepId}>
                        <Icon className="mt-1 shrink-0" name="check" size={16} />
                        {step.objective}
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}
            </aside>
          ) : null}
        </div>
      )}
    </section>
  );
}
