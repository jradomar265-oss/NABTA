import Link from "next/link";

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

/** The student's own plan: the objectives they are working on, a few at a time. */
export default async function MyPlanPage() {
  await requireRole("student");
  const supabase = await createSupabaseServerClient();
  const plan = supabase ? await loadMyPlan(supabase) : { ok: false as const };
  const steps = plan.ok ? plan.steps : [];
  const working = steps.filter((step) => step.status === "active" || step.status === "needs_teacher");
  const next = steps.filter((step) => step.status === "queued");
  const done = steps.filter((step) => step.status === "mastered");

  return (
    <section className="mx-auto max-w-3xl">
      <h1 className="s-title">My plan</h1>
      <p className="mt-1 max-w-[60ch] text-sm leading-6 text-ink-muted">
        Built from your own answers. Each part is something you are close to: read the other way in, practise, then show you have it in a short check.
      </p>

      {!plan.ok ? (
        <p className="mt-6 rounded-xl bg-danger-50 px-4 py-3 text-sm text-danger-700" role="alert">Your plan could not be loaded. Try again in a moment.</p>
      ) : steps.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-line bg-surface p-6">
          <h2 className="text-lg font-semibold text-ink">Nothing to work on right now</h2>
          <p className="mt-1 text-sm leading-6 text-ink-muted">When a challenge shows something you have not mastered yet, your teacher can add it here with practice made for it.</p>
        </div>
      ) : (
        <>
          {working.length ? (
            <ol className="mt-6 space-y-3">
              {working.map((step) => (
                <li key={step.stepId}>
                  <Link className="block rounded-2xl border border-line bg-surface p-5 hover:border-plant-500" href={`/student/plan/${step.stepId}`}>
                    <span className="flex flex-wrap items-center gap-2">
                      <span className={`rounded px-2 py-0.5 text-xs font-semibold ${STATUS[step.status].style}`}>{STATUS[step.status].label}</span>
                      <span className="text-xs text-ink-muted">{step.lessonTitle}</span>
                    </span>
                    <span className="mt-2 block text-base font-medium leading-7 text-ink">{step.objective}</span>
                    <span className="mt-1 block text-sm text-ink-muted">
                      {step.status === "needs_teacher"
                        ? "Your teacher will help you with this one."
                        : step.check.open
                          ? "The mastery check is open."
                          : `${step.practiceAnswers} practice answer${step.practiceAnswers === 1 ? "" : "s"} so far.`}
                    </span>
                  </Link>
                </li>
              ))}
            </ol>
          ) : null}

          {next.length ? (
            <section aria-labelledby="next" className="mt-8">
              <h2 className="text-lg font-semibold text-ink" id="next">Coming next</h2>
              <ul className="mt-2 space-y-2">
                {next.map((step) => (
                  <li className="rounded-xl bg-surface-muted px-4 py-3 text-sm leading-6 text-ink-soft" key={step.stepId}>{step.objective}</li>
                ))}
              </ul>
            </section>
          ) : null}

          {done.length ? (
            <section aria-labelledby="done" className="mt-8">
              <h2 className="text-lg font-semibold text-ink" id="done">Mastered</h2>
              <ul className="mt-2 space-y-2">
                {done.map((step) => (
                  <li className="rounded-xl bg-plant-50 px-4 py-3 text-sm leading-6 text-plant-700" key={step.stepId}>{step.objective}</li>
                ))}
              </ul>
            </section>
          ) : null}
        </>
      )}
    </section>
  );
}
