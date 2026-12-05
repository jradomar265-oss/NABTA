import type { Comparison } from "@/lib/learning/compare";
import {
  SUPPORT_CLASSIFICATION,
  TRIAGE_DISCLAIMER,
  type ActivityDay,
  type Completion,
  type ObjectiveRow,
  type RangeKey,
  type Scope,
  type SideEvidence,
  type StudentRow,
} from "@/lib/teacher/analytics";

import { StatStrip } from "./stat-strip";

export type InterventionView = {
  id: string;
  title: string;
  status: string;
  classroomName: string;
  objectiveStatement: string;
  baseline: SideEvidence | null;
  practice: SideEvidence | null;
  followUp: SideEvidence | null;
  comparison: Comparison | null;
  unavailableReason: string | null;
};

export type DashboardProps = {
  classrooms: { id: string; name: string }[];
  scope: Scope;
  range: RangeKey;
  completion: Completion;
  students: StudentRow[];
  uniqueStudents: number;
  enrolmentPlaces: number;
  objectives: ObjectiveRow[];
  days: ActivityDay[];
  studiesInRange: number;
  submissionsInRange: number;
  interventions: InterventionView[];
};

/* ------------------------------------------------------------------ helpers */

function Panel({
  children,
  title,
  hint,
  id,
}: {
  children: React.ReactNode;
  title: string;
  hint?: string;
  id?: string;
}) {
  return (
    <section aria-labelledby={`${id ?? title}-title`} className="rounded-xl border border-line bg-surface p-5 sm:p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-semibold text-ink" id={`${id ?? title}-title`}>
          {title}
        </h2>
        {hint ? <p className="text-sm text-ink-muted">{hint}</p> : null}
      </div>
      <div className="mt-4">{children}</div>
    </section>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-sm leading-6 text-ink-muted">
      {children}
    </p>
  );
}

const percentText = (value: number | null) => (value === null ? "—" : `${value}%`);

/* ------------------------------------------------------------------- filters */

export function AnalyticsFilters({ classrooms, scope, range }: Pick<DashboardProps, "classrooms" | "scope" | "range">) {
  return (
    <form
      className="flex flex-wrap items-end gap-3"
      method="get"
      action="/teacher/analytics"
    >
      <label className="flex flex-col text-sm text-ink-muted">
        Classroom
        <select
          className="mt-1 min-h-11 rounded-full border border-line-strong bg-surface px-4 text-sm font-medium text-ink"
          defaultValue={scope.kind === "classroom" ? scope.id : "all"}
          name="classroom"
        >
          <option value="all">All classrooms</option>
          {classrooms.map((classroom) => (
            <option key={classroom.id} value={classroom.id}>
              {classroom.name}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col text-sm text-ink-muted">
        Range
        <select
          className="mt-1 min-h-11 rounded-full border border-line-strong bg-surface px-4 text-sm font-medium text-ink"
          defaultValue={range}
          name="range"
        >
          <option value="7">Last 7 days</option>
          <option value="30">Last 30 days</option>
          <option value="all">All history</option>
        </select>
      </label>
      <button
        className="press inline-flex min-h-11 items-center rounded-full bg-plant-600 px-5 text-sm font-semibold text-white hover:bg-plant-700"
        type="submit"
      >
        Apply
      </button>
    </form>
  );
}

/* ----------------------------------------------------------------------- KPIs */

function KpiRow({ completion, uniqueStudents, enrolmentPlaces, objectives, students, range }: DashboardProps) {
  // Completion is always all-time. When a bounded range is selected the title says so,
  // so a 100% figure is never read as "last 7 days".
  const completionLabel = range === "all" ? "Challenges done" : "Challenges done, all time";
  const usable = objectives.filter((row) => row.state === "usable").length;
  const needsSupport = students.filter((row) => row.state === "needs-support").length;

  return (
    <StatStrip
      stats={[
        { label: "Needs support", value: needsSupport, note: TRIAGE_DISCLAIMER },
        {
          label: completionLabel,
          value: completion.percent === null ? "None yet" : `${completion.percent}%`,
          note: completion.denominator === 0 ? "No published challenge is assigned yet." : `${completion.numerator} of ${completion.denominator} by current students`,
        },
        { label: "Students", value: uniqueStudents, note: enrolmentPlaces === uniqueStudents ? undefined : `${enrolmentPlaces} enrollments. A student in two classes counts once.` },
        { label: "Objectives with results", value: `${usable} of ${objectives.length}`, note: `Shown after ${SUPPORT_CLASSIFICATION.minAnswers} answers` },
      ]}
    />
  );
}

/* ------------------------------------------------------------------- activity */

/** Adds the quiet days of a bounded range, so the chart keeps its real spacing. */
export function withQuietDays(days: ActivityDay[], range: RangeKey, now: Date): ActivityDay[] {
  if (range === "all") return days;
  const byDate = new Map(days.map((day) => [day.date, day]));
  for (let back = Number(range) - 1; back >= 0; back -= 1) {
    const date = new Date(now.getTime() - back * 86_400_000).toISOString().slice(0, 10);
    if (!byDate.has(date)) byDate.set(date, { date, studies: 0, submissions: 0 });
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

const dayLabel = (date: string) => new Date(date + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

function ActivityChart({ days }: { days: ActivityDay[] }) {
  if (days.every((day) => day.studies + day.submissions === 0)) {
    return <Empty>No learning activity was recorded in this range.</Empty>;
  }

  const max = Math.max(...days.map((day) => day.studies + day.submissions));
  const last = days.length - 1;
  const step = Math.max(1, Math.ceil(days.length / 5));

  return (
    <figure className="m-0">
      <div aria-hidden="true" className="flex items-end gap-0.5 sm:gap-1.5">
        {days.map((day, index) => {
          const total = day.studies + day.submissions;
          return (
            <div className="flex min-w-0 flex-1 flex-col items-center" key={day.date}>
              <span className="h-5 text-xs font-semibold tabular-nums text-ink">{total > 0 ? total : ""}</span>
              <div className="flex h-40 w-full max-w-10 flex-col justify-end gap-0.5">
                {total === 0 ? <div className="h-1.5 rounded-full bg-mint-100" /> : null}
                {day.submissions > 0 ? <div className="rounded-full bg-violet-500" style={{ height: `${(day.submissions / max) * 100}%` }} /> : null}
                {day.studies > 0 ? <div className="rounded-full bg-plant-500" style={{ height: `${(day.studies / max) * 100}%` }} /> : null}
              </div>
              <span className="relative mt-2 h-4 w-full text-xs text-ink-muted">
                {(last - index) % step === 0 ? <span className={`absolute whitespace-nowrap ${index === last ? "end-0" : "start-1/2 -translate-x-1/2 rtl:translate-x-1/2"}`}>{dayLabel(day.date)}</span> : null}
              </span>
            </div>
          );
        })}
      </div>

      <figcaption className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-ink-soft">
        <span className="inline-flex items-center gap-2"><span aria-hidden="true" className="size-3 rounded-full bg-plant-500" />Lessons studied</span>
        <span className="inline-flex items-center gap-2"><span aria-hidden="true" className="size-3 rounded-full bg-violet-500" />Challenges submitted</span>
      </figcaption>

      <div className="sr-only">
        <table>
        <caption>Learning activity per day</caption>
        <thead>
          <tr>
            <th scope="col">Date</th>
            <th scope="col">Lessons studied</th>
            <th scope="col">Challenges submitted</th>
          </tr>
        </thead>
        <tbody>
          {days.map((day) => (
            <tr key={day.date}>
              <th scope="row">{day.date}</th>
              <td>{day.studies}</td>
              <td>{day.submissions}</td>
            </tr>
          ))}
        </tbody>
        </table>
      </div>
    </figure>
  );
}

/* ---------------------------------------------------------------- objectives */

function ObjectiveBars({ objectives }: { objectives: ObjectiveRow[] }) {
  if (objectives.length === 0) {
    return <Empty>No approved objectives for the lessons in this scope yet.</Empty>;
  }

  return (
    <ul className="space-y-3.5">
      {objectives.map((row) => (
        <li key={row.objectiveId}>
          <div className="flex items-start justify-between gap-3">
            <p className="text-sm leading-6 text-ink">{row.statement}</p>
            {row.state === "usable" ? (
              <span className="shrink-0 text-sm font-semibold tabular-nums text-ink">
                {percentText(row.accuracy)}
              </span>
            ) : null}
          </div>
          <p className="mt-0.5 text-xs text-ink-muted">
            {row.lessonTitle}
            {row.classroomNames.length > 0 ? ` · ${row.classroomNames.join(", ")}` : ""}{row.state === "usable" ? ` · ${row.answers} answers` : ""}
          </p>

          {row.state === "usable" ? (
            <div className="mt-2 h-3 overflow-hidden rounded-full bg-mint-100">
              <div className={`fill-in h-full rounded-full ${(row.accuracy ?? 0) < SUPPORT_CLASSIFICATION.accuracyBelow * 100 ? "bg-gold-300" : "bg-plant-500"}`} style={{ width: `${row.accuracy ?? 0}%` }} />
            </div>
          ) : (
            <p className="mt-1.5 text-xs font-semibold text-ink-muted">
              {row.state === "none"
                ? "No evidence yet"
                : `${row.answers} of ${SUPPORT_CLASSIFICATION.minAnswers} answers needed`}
            </p>
          )}
        </li>
      ))}
    </ul>
  );
}

/* ------------------------------------------------------------------ students */

const STATE_LABEL: Record<StudentRow["state"], string> = {
  "needs-support": "Needs support",
  "no-flag": "On track",
  insufficient: "Few answers",
};

function StudentInsights({ students }: { students: StudentRow[] }) {
  if (students.length === 0) {
    return <Empty>No students are enrolled in this scope yet.</Empty>;
  }

  return (
    <div>
      <ul className="divide-y divide-line">
        {students.map((row) => (
          <li className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2.5" key={row.studentId}>
            <div className="min-w-0">
              <p className="truncate text-base font-medium text-ink">{row.displayName}</p>
              <p className="text-xs text-ink-muted">
                {row.classroomNames.join(", ") || "—"} · {row.answers} answer{row.answers === 1 ? "" : "s"}
                {row.accuracy !== null ? ` · ${percentText(row.accuracy)}` : ""}
              </p>
            </div>
            <span
              className={
                row.state === "needs-support"
                  ? "shrink-0 rounded-full bg-gold-300 px-3 py-1 text-xs font-medium text-charcoal"
                  : row.state === "no-flag"
                    ? "shrink-0 rounded-full bg-lime-50 px-2.5 py-1 text-xs font-semibold text-forest-800"
                    : "shrink-0 rounded-full bg-mint-50 px-2.5 py-1 text-xs font-semibold text-ink-muted"
              }
            >
              {STATE_LABEL[row.state]}
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs leading-4 text-ink-muted">
        {TRIAGE_DISCLAIMER} Classification uses {SUPPORT_CLASSIFICATION.minAnswers}+ answers and a{" "}
        {SUPPORT_CLASSIFICATION.accuracyBelow * 100}% accuracy line.
      </p>
    </div>
  );
}

/* ------------------------------------------------------------- interventions */

function SideLine({ label, side }: { label: string; side: SideEvidence | null }) {
  return (
    <div className="min-w-0">
      <p className="text-xs font-semibold text-ink-muted">{label}</p>
      <p className="mt-0.5 text-2xl font-medium tabular-nums text-ink">
        {side && side.accuracy !== null ? percentText(side.accuracy) : "—"}
      </p>
      <p className="text-xs tabular-nums text-ink-muted">{side ? `${side.attempts} answer${side.attempts === 1 ? "" : "s"}` : "not set"}</p>
    </div>
  );
}

function Verdict({ view }: { view: InterventionView }) {
  if (view.unavailableReason) {
    return <p className="mt-3 text-xs font-semibold text-ink-muted">{view.unavailableReason}</p>;
  }
  if (!view.followUp) {
    return <p className="mt-3 text-xs font-semibold text-ink-muted">No follow-up assigned yet.</p>;
  }
  const comparison = view.comparison;
  if (!comparison) return null;
  if (comparison.incompatibleReason) {
    return <p className="mt-3 text-xs font-semibold text-ink-muted">{comparison.incompatibleReason}</p>;
  }

  const row = comparison.rows[0];
  if (!row || row.verdict === "not-comparable") {
    return (
      <p className="mt-3 text-xs font-semibold text-ink-muted">
        Not comparable yet — {row?.reason ?? "one side has too little evidence."}
      </p>
    );
  }

  const tone =
    row.verdict === "improved"
      ? "bg-lime-50 text-forest-800"
      : row.verdict === "lower"
        ? "bg-danger-50 text-danger-700"
        : "bg-mint-50 text-ink-soft";

  return (
    <div className="mt-3 flex flex-wrap items-center gap-2">
      <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${tone}`}>
        {row.verdict === "improved" ? "Moved up" : row.verdict === "lower" ? "Moved down" : "Unchanged"}
      </span>
      <span className="text-xs font-semibold tabular-nums text-ink-muted">
        {row.deltaPoints !== null && row.deltaPoints > 0 ? "+" : ""}
        {row.deltaPoints} pts · change between two assessments, not proof of cause
      </span>
    </div>
  );
}

function InterventionPanel({ interventions }: { interventions: InterventionView[] }) {
  if (interventions.length === 0) {
    return <Empty>No interventions have been created for this scope yet.</Empty>;
  }

  return (
    <ul className="space-y-3">
      {interventions.map((view) => (
        <li className="rounded-lg bg-canvas p-4 sm:p-5" key={view.id}>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-base font-medium text-ink">{view.title}</p>
              <p className="mt-0.5 text-xs text-ink-muted">
                {view.classroomName} · {view.objectiveStatement}
              </p>
            </div>
            <span className="shrink-0 rounded-full bg-mint-100 px-3 py-1 text-xs font-medium capitalize text-ink">
              {view.status}
            </span>
          </div>
          <div className="mt-3 grid grid-cols-3 gap-3">
            <SideLine label="Challenge" side={view.baseline} />
            <SideLine label="Practice" side={view.practice} />
            <SideLine label="Follow-up" side={view.followUp} />
          </div>
          <Verdict view={view} />
          <p className="mt-2 text-xs leading-4 text-ink-muted">
            Practice is shown for context only and never decides the outcome.
          </p>
        </li>
      ))}
    </ul>
  );
}

/* ------------------------------------------------------------------ dashboard */

export function AnalyticsDashboard(props: DashboardProps) {
  return (
    <div className="space-y-4">
      <AnalyticsFilters classrooms={props.classrooms} range={props.range} scope={props.scope} />

      <KpiRow {...props} />

      <Panel
        hint={`${props.studiesInRange} studied, ${props.submissionsInRange} submitted`}
        id="activity"
        title="Learning activity"
      >
        <ActivityChart days={props.days} />
      </Panel>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Panel id="performance" title="Understanding by objective">
          <ObjectiveBars objectives={props.objectives} />
          <p className="mt-3 text-xs leading-4 text-ink-muted">
            Accuracy combines every recorded challenge, practice and follow-up answer for the objective.
          </p>
        </Panel>
        <Panel id="students" title="Students">
          <StudentInsights students={props.students} />
        </Panel>
      </div>

      <Panel id="interventions" title="Did the practice help?">
        <InterventionPanel interventions={props.interventions} />
      </Panel>

    </div>
  );
}
