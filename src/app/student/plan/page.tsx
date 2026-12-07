import Link from "next/link";

import { Icon } from "@/components/ui/icon";
import { StageTrack } from "@/features/student-plan/stage-track";
import { requireRole } from "@/lib/auth/require-role";
import { loadMyPlan, type MyStep } from "@/lib/learning/my-plan";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Messages } from "@/i18n/define";
import type { Formatter } from "@/i18n/format";
import { getI18n } from "@/i18n/server";
import { studentPlan } from "@/i18n/messages/student-plan";

export const dynamic = "force-dynamic";

const STATUS: Record<MyStep["status"], { style: string }> = {
  active: { style: "bg-turquoise-100 text-turquoise-700" },
  queued: { style: "bg-surface-muted text-ink-muted" },
  mastered: { style: "bg-plant-100 text-plant-700" },
  needs_teacher: { style: "bg-gold-100 text-gold-700" },
};

function progressLine(t: Messages<typeof studentPlan.en>, fmt: Formatter, step: MyStep) {
  if (step.status === "needs_teacher") return t.progress.teacher;
  if (step.check.open) return t.progress.checkOpen;
  return fmt.plural(t.progress.answers, step.practiceAnswers);
}

/** The student's own plan: the objectives they are working on, a few at a time. */
export default async function MyPlanPage() {
  await requireRole("student");
  const { m: t, fmt } = await getI18n(studentPlan);
  const supabase = await createSupabaseServerClient();
  const plan = supabase ? await loadMyPlan(supabase) : { ok: false as const };
  const steps = plan.ok ? plan.steps : [];
  const working = steps.filter((step) => step.status === "active" || step.status === "needs_teacher");
  const next = steps.filter((step) => step.status === "queued");
  const done = steps.filter((step) => step.status === "mastered");
  const side = next.length > 0 || done.length > 0;

  return (
    <section className="mx-auto max-w-5xl">
      <h1 className="s-title">{t.title}</h1>
      <p className="mt-2 max-w-[60ch] text-base leading-7 text-ink-soft">
        {t.intro}
      </p>

      {!plan.ok ? (
        <p className="mt-6 rounded-xl bg-danger-50 px-4 py-3 text-sm text-danger-700" role="alert">{t.loadFailed}</p>
      ) : steps.length === 0 ? (
        <div className="mt-8 rounded-2xl border border-line bg-surface p-6">
          <h2 className="text-lg font-semibold text-ink">{t.emptyTitle}</h2>
          <p className="mt-1 text-sm leading-6 text-ink-muted">{t.emptyBody}</p>
        </div>
      ) : (
        <div className={`mt-8 grid gap-8 ${side && working.length ? "lg:grid-cols-[minmax(0,1fr)_18rem]" : "max-w-3xl"}`}>
          {working.length ? (
            <ol className="grid content-start gap-4">
              {working.map((step) => (
                <li key={step.stepId}>
                  <Link className="plan-step group block rounded-2xl border border-line bg-surface p-5 sm:p-6" href={`/student/plan/${step.stepId}`}>
                    <span className="flex flex-wrap items-center gap-x-3 gap-y-2">
                      <span className={`rounded-md px-2 py-0.5 text-sm font-semibold ${STATUS[step.status].style}`}>{t.status[step.status]}</span>
                      <span className="text-sm text-ink-muted">{step.lessonTitle}</span>
                    </span>
                    <span className="mt-3 block text-xl font-medium leading-8 text-ink [text-wrap:balance]">{step.objective}</span>
                    <StageTrack className="mt-5" step={step} />
                    <span className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
                      <span className="text-sm text-ink-muted">{progressLine(t, fmt, step)}</span>
                      <span className="inline-flex min-h-11 items-center gap-2 rounded-full bg-plant-600 px-5 text-sm font-semibold text-white group-hover:bg-plant-700">
                        {step.status === "needs_teacher" ? t.open : step.check.open ? t.takeCheck : t.continue}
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
                  <h2 className="text-base font-semibold text-ink" id="next">{t.comingNext}</h2>
                  <ul className="mt-3 grid gap-2">
                    {next.map((step) => (
                      <li className="rounded-xl bg-surface-muted px-4 py-3 text-sm leading-6 text-ink-soft" key={step.stepId}>{step.objective}</li>
                    ))}
                  </ul>
                </section>
              ) : null}
              {done.length ? (
                <section aria-labelledby="done">
                  <h2 className="text-base font-semibold text-ink" id="done">{t.mastered}</h2>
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
