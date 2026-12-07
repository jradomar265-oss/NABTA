import Link from "next/link";

import { resolvePlanStep } from "@/app/actions/plans";
import { buttonClasses } from "@/components/ui";
import { PendingSubmitButton } from "@/components/ui/pending-submit-button";
import type { TeacherFlag } from "@/lib/learning/plans";
import { getI18n } from "@/i18n/server";
import { studentPlan } from "@/i18n/messages/student-plan";

/** Objectives students could not master in two checks, waiting for their teacher. Oldest first. */
export async function TeacherFlags({ flags, nameOf }: { flags: TeacherFlag[]; nameOf: (studentId: string) => string }) {
  if (flags.length === 0) return null;
  const { m, fmt } = await getI18n(studentPlan);
  const t = m.flags;
  const sinceDate = (iso: string) => fmt.date(iso, { day: "numeric", month: "short" });
  const students = new Set(flags.map((flag) => flag.studentId)).size;
  return (
    <section aria-labelledby="flags-title" className="mt-6 rounded-2xl border border-danger-500/40 border-s-4 border-s-danger-500 bg-surface p-5 sm:p-6" id="flags">
      <h2 className="text-lg font-semibold text-danger-700" id="flags-title">{t.title}</h2>
      <p className="mt-1 max-w-[68ch] text-sm leading-6 text-ink-soft">
        {fmt.fill(t.body, { students: fmt.plural(t.students, students), objectives: fmt.plural(t.objectives, flags.length) })}
      </p>
      <ul className="mt-4 divide-y divide-line">
        {flags.map((flag) => (
          <li className="flex flex-wrap items-center justify-between gap-3 py-3" key={flag.stepId}>
            <div className="min-w-0 flex-1 basis-72">
              <p className="flex flex-wrap items-baseline gap-x-3 text-sm">
                <span className="text-base font-semibold text-ink">{nameOf(flag.studentId)}</span>
                <span className="text-ink-muted">{flag.classroomName}</span>
              </p>
              <p className="mt-1 text-sm leading-6 text-ink">{flag.objectiveStatement}</p>
              <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm tabular-nums text-ink-muted">
                {flag.lessonTitle ? <span>{flag.lessonTitle}</span> : null}
                <span>{fmt.fill(t.practice, { right: fmt.number(flag.practiceRight), answers: fmt.number(flag.practiceAnswers) })}</span>
                {flag.flaggedAt ? <span>{fmt.fill(t.since, { date: sinceDate(flag.flaggedAt) })}</span> : null}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Link className={buttonClasses("ghost", "sm")} href={`/teacher/classrooms/${flag.classroomId}/plans`}>{t.openPlans}</Link>
              <form action={resolvePlanStep}>
                <input name="stepId" type="hidden" value={flag.stepId} />
                <input name="classroomId" type="hidden" value={flag.classroomId} />
                <input name="returnTo" type="hidden" value="overview" />
                <PendingSubmitButton className={buttonClasses("secondary", "sm")} pendingLabel={t.saving}>
                  {t.resolve}
                </PendingSubmitButton>
              </form>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
