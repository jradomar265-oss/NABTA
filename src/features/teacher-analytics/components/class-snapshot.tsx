import Link from "next/link";

import { SUPPORT_CLASSIFICATION, type ObjectiveRow, type StudentRow } from "@/lib/teacher/analytics";

const SHOWN = 5;
const STATE = {
  "needs-support": { label: "Needs support", tone: "rounded-full bg-gold-300 px-3 py-1 font-medium text-charcoal" },
  "no-flag": { label: "On track", tone: "text-lime-300" },
  insufficient: { label: "Few answers", tone: "text-white/80" },
} as const;

/** Who needs help, and which objective is weakest. Counted from recorded answers only. */
export function ClassSnapshot({ students, objectives }: { students: StudentRow[]; objectives: ObjectiveRow[] }) {
  const weakestFirst = [...objectives].sort((a, b) => (a.accuracy ?? 101) - (b.accuracy ?? 101));
  return (
    <div className="mt-6 grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <section aria-labelledby="students-title" className="rounded-xl bg-forest-700 p-5 text-white sm:p-6">
        <h2 className="text-lg font-semibold" id="students-title">Students</h2>
        <ul className="mt-3 divide-y divide-white/15">
          {students.slice(0, SHOWN).map((student) => (
            <li className="flex min-h-12 items-center gap-3 text-sm" key={student.studentId}>
              <span className="min-w-0 flex-1 truncate text-base font-medium">{student.displayName}</span>
              <span className="tabular-nums">{student.accuracy === null ? "" : `${Math.round(student.accuracy)}%`}</span>
              <span className={`text-xs ${STATE[student.state].tone}`}>{STATE[student.state].label}</span>
            </li>
          ))}
        </ul>
        {students.length === 0 ? <p className="mt-3 text-sm text-white/80">No students yet. Share a class code to bring them in.</p> : null}
        {students.length > SHOWN ? <Link className="mt-2 inline-flex min-h-11 items-center text-sm underline underline-offset-4" href="/teacher/analytics">See all {students.length}</Link> : null}
      </section>

      <section aria-labelledby="understanding-title" className="flex flex-col rounded-xl border border-line bg-surface p-5 sm:p-6">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-ink" id="understanding-title">Understanding by objective</h2>
          <Link className="inline-flex min-h-11 items-center text-sm font-medium text-plant-700 underline-offset-4 hover:underline" href="/teacher/analytics">All analytics</Link>
        </div>
        <ul className="mt-2 space-y-4">
          {weakestFirst.slice(0, SHOWN).map((objective) => (
            <li key={objective.objectiveId}>
              <p className="flex items-baseline justify-between gap-4 text-sm">
                <span className="text-ink">{objective.statement}</span>
                <span className="shrink-0 font-semibold tabular-nums text-ink">
                  {objective.accuracy === null ? <span className="font-normal text-ink-muted">{objective.answers} answer{objective.answers === 1 ? "" : "s"} so far</span> : `${Math.round(objective.accuracy)}%`}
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
        {objectives.length === 0 ? <p className="mt-3 text-sm text-ink-muted">Approve objectives and assign the lesson to see results here.</p> : null}
        <p className="mt-auto pt-5 text-xs leading-5 text-ink-muted">
          Last 30 days. A student is marked after {SUPPORT_CLASSIFICATION.minAnswers} answers with under {SUPPORT_CLASSIFICATION.accuracyBelow * 100}% correct. It is an early signal, not a diagnosis.
        </p>
      </section>
    </div>
  );
}
