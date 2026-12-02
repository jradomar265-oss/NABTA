import Link from "next/link";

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
    <section aria-labelledby={`${id ?? title}-title`} className="rounded-2xl border border-line bg-surface p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="t-section" id={`${id ?? title}-title`}>
          {title}
        </h2>
        {hint ? <p className="text-[11px] font-semibold text-ink-muted">{hint}</p> : null}
      </div>
      <div className="mt-4">{children}</div>
    </section>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return (
    <p className="rounded-xl border border-dashed border-line-strong px-4 py-6 text-center text-[12.5px] text-ink-muted">
      {children}
    </p>
  );
}

const percentText = (value: number | null) => (value === null ? "—" : `${value}%`);

/* ------------------------------------------------------------------- filters */

export function AnalyticsFilters({ classrooms, scope, range }: Pick<DashboardProps, "classrooms" | "scope" | "range">) {
  return (
    <form
      className="flex flex-wrap items-end gap-3 rounded-2xl border border-line bg-surface p-4"
      method="get"
      action="/teacher/analytics"
    >
      <label className="flex min-h-11 flex-col justify-center text-[11px] font-bold text-ink-muted">
        Classroom
        <select
          className="mt-1 min-h-11 rounded-lg border border-line-strong bg-white px-3 text-[13px] font-semibold text-ink"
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
      <label className="flex min-h-11 flex-col justify-center text-[11px] font-bold text-ink-muted">
        Range
        <select
          className="mt-1 min-h-11 rounded-lg border border-line-strong bg-white px-3 text-[13px] font-semibold text-ink"
          defaultValue={range}
          name="range"
        >
          <option value="7">Last 7 days</option>
          <option value="30">Last 30 days</option>
          <option value="all">All history</option>
        </select>
      </label>
      <button
        className="press min-h-11 rounded-xl bg-lime-500 px-5 text-sm font-bold text-forest-900 hover:bg-lime-600"
        type="submit"
      >
        Apply filters
      </button>
    </form>
  );
}

/* ----------------------------------------------------------------------- KPIs */

function KpiRow({ completion, uniqueStudents, enrolmentPlaces, objectives, students, range }: DashboardProps) {
  // Completion is always all-time. When a bounded range is selected the title says so,
  // so a 100% figure is never read as "last 7 days".
  const completionLabel = range === "all" ? "Challenge completion" : "All-time challenge completion";
  const usable = objectives.filter((row) => row.state === "usable").length;
  const needsSupport = students.filter((row) => row.state === "needs-support").length;

  return (
    <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <div className="rounded-2xl border border-line bg-surface p-4">
        <dt className="t-micro">{completionLabel}</dt>
        <dd className="mt-1.5 text-[26px] font-extrabold leading-none tabular-nums text-forest-800">
          {completion.percent === null ? "No challenges yet" : `${completion.percent}%`}
        </dd>
        <p className="mt-1.5 text-[10.5px] leading-4 text-ink-muted">
          {completion.denominator === 0 ? (
            "No published challenges are assigned to these students yet."
          ) : (
            <>
              Published challenges completed by currently enrolled students.
              <span className="mt-0.5 block tabular-nums">
                {completion.numerator} of {completion.denominator} opportunities
              </span>
            </>
          )}
        </p>
      </div>

      <div className="rounded-2xl border border-line bg-surface p-4">
        <dt className="t-micro">Students</dt>
        <dd className="mt-1.5 text-[26px] font-extrabold leading-none tabular-nums text-forest-800">{uniqueStudents}</dd>
        <p className="mt-1.5 text-[10.5px] leading-4 text-ink-muted">
          {enrolmentPlaces} enrolment place{enrolmentPlaces === 1 ? "" : "s"} — a student in two classes counts once.
        </p>
      </div>

      <div className="rounded-2xl border border-line bg-surface p-4">
        <dt className="t-micro">Objectives with usable evidence</dt>
        <dd className="mt-1.5 text-[26px] font-extrabold leading-none tabular-nums text-forest-800">
          {usable}
          <span className="text-[15px] font-bold text-ink-muted"> / {objectives.length}</span>
        </dd>
        <p className="mt-1.5 text-[10.5px] leading-4 text-ink-muted">
          Needs at least {SUPPORT_CLASSIFICATION.minAnswers} answers before any accuracy is shown.
        </p>
      </div>

      <div className="rounded-2xl border border-line bg-surface p-4">
        <dt className="t-micro">Needs support</dt>
        <dd className="mt-1.5 text-[26px] font-extrabold leading-none tabular-nums text-forest-800">{needsSupport}</dd>
        <p className="mt-1.5 text-[10.5px] leading-4 text-ink-muted">{TRIAGE_DISCLAIMER}</p>
      </div>
    </dl>
  );
}

/* ------------------------------------------------------------------- activity */

function ActivityChart({ days }: { days: ActivityDay[] }) {
  if (days.length === 0) {
    return <Empty>No learning activity was recorded in this range.</Empty>;
  }

  const width = 760;
  const height = 240;
  const padLeft = 34;
  const padRight = 8;
  const padTop = 12;
  const padBottom = 30;
  const plotWidth = width - padLeft - padRight;
  const plotHeight = height - padTop - padBottom;
  const max = Math.max(1, ...days.map((day) => Math.max(day.studies, day.submissions)));
  const slot = plotWidth / days.length;
  const barWidth = Math.max(5, Math.min(16, slot * 0.28));
  const yFor = (value: number) => padTop + plotHeight - (value / max) * plotHeight;
  const ticks = [0, Math.ceil(max / 2), max];

  return (
    <figure className="m-0">
      <svg aria-hidden="true" className="h-auto w-full" role="presentation" viewBox={`0 0 ${width} ${height}`}>
        {ticks.map((tick) => (
          <g key={tick}>
            <line
              stroke="var(--color-line)"
              strokeDasharray={tick === 0 ? undefined : "3 5"}
              x1={padLeft}
              x2={width - padRight}
              y1={yFor(tick)}
              y2={yFor(tick)}
            />
            <text
              fill="var(--color-ink-muted)"
              fontSize="10"
              textAnchor="end"
              x={padLeft - 6}
              y={yFor(tick) + 3}
            >
              {tick}
            </text>
          </g>
        ))}
        {days.map((day, index) => {
          const x = padLeft + index * slot + slot / 2;
          const gap = 2;
          return (
            <g key={day.date}>
              <rect
                fill="var(--color-plant-500)"
                height={Math.max(2, padTop + plotHeight - yFor(day.studies))}
                rx="3"
                width={barWidth}
                x={x - barWidth - gap / 2}
                y={yFor(day.studies)}
              />
              <rect
                fill="var(--color-forest-800)"
                height={Math.max(2, padTop + plotHeight - yFor(day.submissions))}
                rx="3"
                width={barWidth}
                x={x + gap / 2}
                y={yFor(day.submissions)}
              />
            </g>
          );
        })}
        {days.map((day, index) => {
          const showLabel = days.length <= 8 || index % Math.ceil(days.length / 8) === 0;
          if (!showLabel) return null;
          const x = padLeft + index * slot + slot / 2;
          return (
            <text
              fill="var(--color-ink-muted)"
              fontSize="10"
              key={`label-${day.date}`}
              textAnchor="middle"
              x={x}
              y={height - 10}
            >
              {day.date.slice(5)}
            </text>
          );
        })}
      </svg>

      <figcaption className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-[11px] font-semibold text-ink-muted">
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="size-2.5 rounded-sm bg-plant-500" /> Lessons studied
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="size-2.5 rounded-sm bg-lime-500" /> Challenges submitted
        </span>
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
            <p className="text-[12.5px] font-semibold leading-5 text-ink">{row.statement}</p>
            {row.state === "usable" ? (
              <span className="shrink-0 text-[12px] font-extrabold tabular-nums text-forest-800">
                {percentText(row.accuracy)}
              </span>
            ) : null}
          </div>
          <p className="mt-0.5 text-[10.5px] text-ink-muted">
            {row.lessonTitle}
            {row.classroomNames.length > 0 ? ` · ${row.classroomNames.join(", ")}` : ""}
          </p>

          {row.state === "usable" ? (
            <div className="mt-1.5 flex items-center gap-2">
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-mint-100">
                <div className="h-full rounded-full bg-plant-500" style={{ width: `${row.accuracy ?? 0}%` }} />
              </div>
              <span className="shrink-0 text-[10px] font-semibold tabular-nums text-ink-muted">n={row.answers}</span>
            </div>
          ) : (
            <p className="mt-1.5 text-[11px] font-semibold text-ink-muted">
              {row.state === "none"
                ? "No evidence yet"
                : `Insufficient evidence — ${row.answers} of ${SUPPORT_CLASSIFICATION.minAnswers} answers needed`}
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
  "no-flag": "No support flag",
  insufficient: "Insufficient evidence",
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
              <p className="truncate text-[12.5px] font-bold text-ink">{row.displayName}</p>
              <p className="text-[10.5px] text-ink-muted">
                {row.classroomNames.join(", ") || "—"} · {row.answers} answer{row.answers === 1 ? "" : "s"}
                {row.accuracy !== null ? ` · ${percentText(row.accuracy)}` : ""}
              </p>
            </div>
            <span
              className={
                row.state === "needs-support"
                  ? "shrink-0 rounded-full bg-danger-50 px-2.5 py-1 text-[10px] font-extrabold text-danger-700"
                  : row.state === "no-flag"
                    ? "shrink-0 rounded-full bg-lime-50 px-2.5 py-1 text-[10px] font-extrabold text-forest-800"
                    : "shrink-0 rounded-full bg-mint-50 px-2.5 py-1 text-[10px] font-extrabold text-ink-muted"
              }
            >
              {STATE_LABEL[row.state]}
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-[10px] leading-4 text-ink-muted">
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
      <p className="text-[10px] font-bold uppercase tracking-wide text-ink-muted">{label}</p>
      <p className="mt-0.5 text-[15px] font-extrabold tabular-nums text-forest-800">
        {side && side.accuracy !== null ? percentText(side.accuracy) : "—"}
      </p>
      <p className="text-[10px] tabular-nums text-ink-muted">{side ? `n=${side.attempts}` : "not set"}</p>
    </div>
  );
}

function Verdict({ view }: { view: InterventionView }) {
  if (view.unavailableReason) {
    return <p className="mt-3 text-[11px] font-semibold text-ink-muted">{view.unavailableReason}</p>;
  }
  if (!view.followUp) {
    return <p className="mt-3 text-[11px] font-semibold text-ink-muted">No follow-up assigned yet.</p>;
  }
  const comparison = view.comparison;
  if (!comparison) return null;
  if (comparison.incompatibleReason) {
    return <p className="mt-3 text-[11px] font-semibold text-ink-muted">{comparison.incompatibleReason}</p>;
  }

  const row = comparison.rows[0];
  if (!row || row.verdict === "not-comparable") {
    return (
      <p className="mt-3 text-[11px] font-semibold text-ink-muted">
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
      <span className={`rounded-full px-2.5 py-1 text-[10px] font-extrabold ${tone}`}>
        {row.verdict === "improved" ? "Moved up" : row.verdict === "lower" ? "Moved down" : "Unchanged"}
      </span>
      <span className="text-[11px] font-semibold tabular-nums text-ink-muted">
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
        <li className="rounded-xl border border-line p-4" key={view.id}>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[12.5px] font-bold text-ink">{view.title}</p>
              <p className="mt-0.5 text-[10.5px] text-ink-muted">
                {view.classroomName} · {view.objectiveStatement}
              </p>
            </div>
            <span className="shrink-0 rounded-full bg-mint-50 px-2.5 py-1 text-[10px] font-extrabold text-ink-soft">
              {view.status}
            </span>
          </div>
          <div className="mt-3 grid grid-cols-3 gap-3">
            <SideLine label="Challenge" side={view.baseline} />
            <SideLine label="Practice" side={view.practice} />
            <SideLine label="Follow-up" side={view.followUp} />
          </div>
          <Verdict view={view} />
          <p className="mt-2 text-[10px] leading-4 text-ink-muted">
            Practice is shown for context only and never decides the outcome.
          </p>
        </li>
      ))}
    </ul>
  );
}

/* ------------------------------------------------------------------ dashboard */

export function AnalyticsDashboard(props: DashboardProps) {
  const hasAnyActivity = props.days.length > 0;

  return (
    <div className="space-y-5">
      <AnalyticsFilters classrooms={props.classrooms} range={props.range} scope={props.scope} />

      <KpiRow {...props} />

      <Panel
        hint={`${props.studiesInRange} study event${props.studiesInRange === 1 ? "" : "s"} · ${props.submissionsInRange} submission${props.submissionsInRange === 1 ? "" : "s"} in range`}
        id="activity"
        title="Learning activity"
      >
        <ActivityChart days={props.days} />
        {!hasAnyActivity ? null : (
          <p className="mt-2 text-[10px] text-ink-muted">
            Counts are per recorded event. Study events come from lessons students opened; submissions only exist for
            published challenges.
          </p>
        )}
      </Panel>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel hint="Keyed by objective id" id="performance" title="Learning performance">
          <ObjectiveBars objectives={props.objectives} />
          <p className="mt-3 text-[10px] leading-4 text-ink-muted">
            Accuracy combines every recorded challenge, practice and follow-up answer for the objective.
          </p>
        </Panel>
        <Panel hint={TRIAGE_DISCLAIMER} id="students" title="Student insights">
          <StudentInsights students={props.students} />
        </Panel>
      </div>

      <Panel id="interventions" title="Intervention effectiveness">
        <InterventionPanel interventions={props.interventions} />
      </Panel>

      <p className="text-[10.5px] leading-5 text-ink-muted">
        All figures are computed from this classroom&rsquo;s recorded answers and submissions; no value is sampled or
        estimated.{" "}
        <Link className="inline-flex min-h-11 items-center font-semibold text-plant-700 underline" href="/teacher">
          Back to studio
        </Link>
      </p>
    </div>
  );
}
