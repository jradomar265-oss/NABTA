import Link from "next/link";

import { teacherAnalytics } from "@/i18n/messages/teacher-analytics";
import { getI18n } from "@/i18n/server";
import { SUPPORT_CLASSIFICATION, type ObjectiveRow, type StudentRow } from "@/lib/teacher/analytics";

const SHOWN = 5;
const STATE_TONE = {
  "needs-support": "rounded-full bg-gold-300 px-3 py-1 font-medium text-charcoal",
  "no-flag": "text-lime-300",
  insufficient: "text-white/80",
} as const;

/** Who needs help, and which objective is weakest. Counted from recorded answers only. */
export async function ClassSnapshot({ students, objectives }: { students: StudentRow[]; objectives: ObjectiveRow[] }) {
  const { m, fmt } = await getI18n(teacherAnalytics);
  const t = m.snapshot;
  const percent = (value: number) => fmt.percent(Math.round(value) / 100);
  const hasMore = students.length > SHOWN;
  const weakestFirst = [...objectives].sort((a, b) => (a.accuracy ?? 101) - (b.accuracy ?? 101));
  return (
    <div className="mt-6 grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <section aria-labelledby="students-title" className="rounded-xl bg-forest-700 p-5 text-white sm:p-6">
        <h2 className="text-lg font-semibold" id="students-title">{t.students}</h2>
        <ul className="mt-3 divide-y divide-white/15">
          {students.slice(0, SHOWN).map((student) => (
            <li className="flex min-h-12 items-center gap-3 text-sm" key={student.studentId}>
              <span className="min-w-0 flex-1 truncate text-base font-medium" dir="auto">{student.displayName}</span>
              <span className="tabular-nums">{student.accuracy === null ? "" : percent(student.accuracy)}</span>
              <span className={`text-xs ${STATE_TONE[student.state]}`}>{t.state[student.state]}</span>
            </li>
          ))}
        </ul>
        {students.length === 0 ? <p className="mt-3 text-sm text-white/80">{t.noStudents}</p> : null}
        {hasMore ? <Link className="mt-2 inline-flex min-h-11 items-center text-sm underline underline-offset-4" href="/teacher/analytics">{fmt.fill(t.seeAll, { n: fmt.number(students.length) })}</Link> : null}
      </section>

      <section aria-labelledby="understanding-title" className="flex flex-col rounded-xl border border-line bg-surface p-5 sm:p-6">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-ink" id="understanding-title">{t.understanding}</h2>
          <Link className="inline-flex min-h-11 items-center text-sm font-medium text-plant-700 underline-offset-4 hover:underline" href="/teacher/analytics">{t.allAnalytics}</Link>
        </div>
        <ul className="mt-2 space-y-4">
          {weakestFirst.slice(0, SHOWN).map((objective) => (
            <li key={objective.objectiveId}>
              <p className="flex items-baseline justify-between gap-4 text-sm">
                <span className="text-ink" dir="auto">{objective.statement}</span>
                <span className="shrink-0 font-semibold tabular-nums text-ink">
                  {objective.accuracy === null ? <span className="font-normal text-ink-muted">{fmt.plural(t.soFar, objective.answers)}</span> : percent(objective.accuracy)}
                </span>
              </p>
              <div aria-hidden="true" className="mt-2 h-3 overflow-hidden rounded-full bg-mint-100">
                {objective.accuracy === null ? null : (
                  <div className={`fill-in h-full rounded-full ${objective.accuracy < SUPPORT_CLASSIFICATION.accuracyBelow * 100 ? "bg-gold-300" : "bg-plant-500"}`} style={{ width: `${objective.accuracy}%` }} />
                )}
              </div>
            </li>
          ))}
        </ul>
        {objectives.length === 0 ? <p className="mt-3 text-sm text-ink-muted">{t.noObjectives}</p> : null}
        <p className="mt-auto pt-5 text-xs leading-5 text-ink-muted">
          {fmt.fill(t.footnote, { min: fmt.number(SUPPORT_CLASSIFICATION.minAnswers), percent: fmt.percent(SUPPORT_CLASSIFICATION.accuracyBelow) })}
        </p>
      </section>
    </div>
  );
}
