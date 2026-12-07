import type { Messages } from "@/i18n/define";
import type { Formatter } from "@/i18n/format";
import { teacherAnalytics } from "@/i18n/messages/teacher-analytics";
import { getI18n } from "@/i18n/server";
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

import { localizeEvidence } from "../evidence-text";
import { StatStrip } from "./stat-strip";

type M = Messages<typeof teacherAnalytics.en>;
/** Words and formatters for one render, passed down so the parts stay plain functions. */
type Text = { m: M; fmt: Formatter };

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

/** Values here are already percentages with at most one decimal (accuracyPercent). */
const percentText = (fmt: Formatter, value: number | null) => (value === null ? "—" : fmt.percent(value / 100, 1));

/* ------------------------------------------------------------------- filters */

export function AnalyticsFilters({ classrooms, scope, range, m }: Pick<DashboardProps, "classrooms" | "scope" | "range"> & { m: M }) {
  return (
    <form
      className="flex flex-wrap items-end gap-3"
      method="get"
      action="/teacher/analytics" /* i18n-ignore: a route, not text */
    >
      <label className="flex flex-col text-sm text-ink-muted">
        {m.filters.classroom}
        <select
          className="mt-1 min-h-11 rounded-full border border-line-strong bg-surface px-4 text-sm font-medium text-ink"
          defaultValue={scope.kind === "classroom" ? scope.id : "all"}
          name="classroom"
        >
          <option value="all">{m.filters.allClassrooms}</option>
          {classrooms.map((classroom) => (
            <option key={classroom.id} value={classroom.id}>
              {classroom.name}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col text-sm text-ink-muted">
        {m.filters.range}
        <select
          className="mt-1 min-h-11 rounded-full border border-line-strong bg-surface px-4 text-sm font-medium text-ink"
          defaultValue={range}
          name="range"
        >
          <option value="7">{m.filters.last7}</option>
          <option value="30">{m.filters.last30}</option>
          <option value="all">{m.filters.all}</option>
        </select>
      </label>
      <button
        className="press inline-flex min-h-11 items-center rounded-full bg-plant-600 px-5 text-sm font-semibold text-white hover:bg-plant-700"
        type="submit"
      >
        {m.filters.apply}
      </button>
    </form>
  );
}

/* ----------------------------------------------------------------------- KPIs */

function KpiRow({ completion, uniqueStudents, enrolmentPlaces, objectives, students, range, m, fmt }: DashboardProps & Text) {
  // Completion is always all-time. When a bounded range is selected the title says so,
  // so a 100% figure is never read as "last 7 days".
  const completionLabel = range === "all" ? m.kpi.challengesDone : m.kpi.challengesDoneAllTime;
  const usable = objectives.filter((row) => row.state === "usable").length;
  const needsSupport = students.filter((row) => row.state === "needs-support").length;

  return (
    <StatStrip
      stats={[
        { label: m.kpi.needsSupport, value: fmt.number(needsSupport), note: localizeEvidence(TRIAGE_DISCLAIMER, fmt.locale) },
        {
          label: completionLabel,
          value: completion.percent === null ? m.kpi.noneYet : fmt.percent(completion.percent / 100, 1),
          note: completion.denominator === 0 ? m.kpi.noChallenge : fmt.fill(m.kpi.byCurrentStudents, { done: fmt.number(completion.numerator), total: fmt.number(completion.denominator) }),
        },
        { label: m.kpi.students, value: fmt.number(uniqueStudents), note: enrolmentPlaces === uniqueStudents ? undefined : fmt.fill(m.kpi.enrollments, { n: fmt.number(enrolmentPlaces) }) },
        { label: m.kpi.objectivesWithResults, value: fmt.fill(m.kpi.ofTotal, { count: fmt.number(usable), total: fmt.number(objectives.length) }), note: fmt.fill(m.kpi.shownAfter, { n: fmt.number(SUPPORT_CLASSIFICATION.minAnswers) }) },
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

const dayLabel = (fmt: Formatter, date: string) => fmt.date(date + "T00:00:00Z", { day: "numeric", month: "short", timeZone: "UTC" });

/**
 * Days run in the reading direction: in Arabic the flex row mirrors, so the earliest day sits on the
 * right and the newest on the left, and the label positions use logical start/end to follow.
 */
function ActivityChart({ days, m, fmt }: { days: ActivityDay[] } & Text) {
  if (days.every((day) => day.studies + day.submissions === 0)) {
    return <Empty>{m.activity.empty}</Empty>;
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
              <span className="h-5 text-xs font-semibold tabular-nums text-ink">{total > 0 ? fmt.number(total) : ""}</span>
              <div className="flex h-40 w-full max-w-10 flex-col justify-end gap-0.5">
                {total === 0 ? <div className="h-1.5 rounded-full bg-mint-100" /> : null}
                {day.submissions > 0 ? <div className="rounded-full bg-violet-500" style={{ height: `${(day.submissions / max) * 100}%` }} /> : null}
                {day.studies > 0 ? <div className="rounded-full bg-plant-500" style={{ height: `${(day.studies / max) * 100}%` }} /> : null}
              </div>
              <span className="relative mt-2 h-4 w-full text-xs text-ink-muted">
                {(last - index) % step === 0 ? <span className={`absolute whitespace-nowrap ${index === last ? "end-0" : "start-1/2 -translate-x-1/2 rtl:translate-x-1/2"}`}>{dayLabel(fmt, day.date)}</span> : null}
              </span>
            </div>
          );
        })}
      </div>

      <figcaption className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-ink-soft">
        <span className="inline-flex items-center gap-2"><span aria-hidden="true" className="size-3 rounded-full bg-plant-500" />{m.activity.studied}</span>
        <span className="inline-flex items-center gap-2"><span aria-hidden="true" className="size-3 rounded-full bg-violet-500" />{m.activity.submitted}</span>
      </figcaption>

      <div className="sr-only">
        <table>
        <caption>{m.activity.caption}</caption>
        <thead>
          <tr>
            <th scope="col">{m.activity.date}</th>
            <th scope="col">{m.activity.studied}</th>
            <th scope="col">{m.activity.submitted}</th>
          </tr>
        </thead>
        <tbody>
          {days.map((day) => (
            <tr key={day.date}>
              <th scope="row">{dayLabel(fmt, day.date)}</th>
              <td>{fmt.number(day.studies)}</td>
              <td>{fmt.number(day.submissions)}</td>
            </tr>
          ))}
        </tbody>
        </table>
      </div>
    </figure>
  );
}

/* ---------------------------------------------------------------- objectives */

function ObjectiveBars({ objectives, m, fmt }: { objectives: ObjectiveRow[] } & Text) {
  if (objectives.length === 0) {
    return <Empty>{m.objectives.empty}</Empty>;
  }

  return (
    <ul className="space-y-3.5">
      {objectives.map((row) => (
        <li key={row.objectiveId}>
          <div className="flex items-start justify-between gap-3">
            <p className="text-sm leading-6 text-ink" dir="auto">{row.statement}</p>
            {row.state === "usable" ? (
              <span className="shrink-0 text-sm font-semibold tabular-nums text-ink">
                {percentText(fmt, row.accuracy)}
              </span>
            ) : null}
          </div>
          <p className="mt-0.5 text-xs text-ink-muted">
            {row.lessonTitle}
            {row.classroomNames.length > 0 ? ` · ${fmt.list(row.classroomNames)}` : ""}{row.state === "usable" ? ` · ${fmt.fill(m.objectives.answers, { n: fmt.number(row.answers) })}` : ""}
          </p>

          {row.state === "usable" ? (
            <div className="mt-2 h-3 overflow-hidden rounded-full bg-mint-100">
              <div className={`fill-in h-full rounded-full ${(row.accuracy ?? 0) < SUPPORT_CLASSIFICATION.accuracyBelow * 100 ? "bg-gold-300" : "bg-plant-500"}`} style={{ width: `${row.accuracy ?? 0}%` }} />
            </div>
          ) : (
            <p className="mt-1.5 text-xs font-semibold text-ink-muted">
              {row.state === "none"
                ? m.objectives.noEvidence
                : fmt.fill(m.objectives.needed, { n: fmt.number(row.answers), min: fmt.number(SUPPORT_CLASSIFICATION.minAnswers) })}
            </p>
          )}
        </li>
      ))}
    </ul>
  );
}

/* ------------------------------------------------------------------ students */

function StudentInsights({ students, m, fmt }: { students: StudentRow[] } & Text) {
  if (students.length === 0) {
    return <Empty>{m.students.empty}</Empty>;
  }

  return (
    <div>
      <ul className="divide-y divide-line">
        {students.map((row) => (
          <li className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2.5" key={row.studentId}>
            <div className="min-w-0">
              <p className="truncate text-base font-medium text-ink" dir="auto">{row.displayName}</p>
              <p className="text-xs text-ink-muted">
                {(row.classroomNames.length ? fmt.list(row.classroomNames) : "") || "—"} · {fmt.plural(m.students.answers, row.answers)}
                {row.accuracy !== null ? ` · ${percentText(fmt, row.accuracy)}` : ""}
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
              {m.students.state[row.state]}
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs leading-4 text-ink-muted">
        {fmt.fill(m.students.classification, {
          disclaimer: localizeEvidence(TRIAGE_DISCLAIMER, fmt.locale),
          min: fmt.number(SUPPORT_CLASSIFICATION.minAnswers),
          percent: fmt.percent(SUPPORT_CLASSIFICATION.accuracyBelow),
        })}
      </p>
    </div>
  );
}

/* ------------------------------------------------------------- interventions */

function SideLine({ label, side, m, fmt }: { label: string; side: SideEvidence | null } & Text) {
  return (
    <div className="min-w-0">
      <p className="text-xs font-semibold text-ink-muted">{label}</p>
      <p className="mt-0.5 text-2xl font-medium tabular-nums text-ink">
        {side && side.accuracy !== null ? percentText(fmt, side.accuracy) : "—"}
      </p>
      <p className="text-xs tabular-nums text-ink-muted">{side ? fmt.plural(m.interventions.sideAnswers, side.attempts) : m.interventions.notSet}</p>
    </div>
  );
}

function Verdict({ view, m, fmt }: { view: InterventionView } & Text) {
  const ev = (text: string) => localizeEvidence(text, fmt.locale);
  if (view.unavailableReason) {
    return <p className="mt-3 text-xs font-semibold text-ink-muted">{ev(view.unavailableReason)}</p>;
  }
  if (!view.followUp) {
    return <p className="mt-3 text-xs font-semibold text-ink-muted">{m.interventions.noFollowUp}</p>;
  }
  const comparison = view.comparison;
  if (!comparison) return null;
  if (comparison.incompatibleReason) {
    return <p className="mt-3 text-xs font-semibold text-ink-muted">{ev(comparison.incompatibleReason)}</p>;
  }

  const row = comparison.rows[0];
  if (!row || row.verdict === "not-comparable") {
    return (
      <p className="mt-3 text-xs font-semibold text-ink-muted">
        {fmt.fill(m.interventions.notComparable, { reason: row?.reason ? ev(row.reason) : m.interventions.oneSideThin })}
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
        {row.verdict === "improved" ? m.interventions.movedUp : row.verdict === "lower" ? m.interventions.movedDown : m.interventions.unchanged}
      </span>
      <span className="text-xs font-semibold tabular-nums text-ink-muted">
        {fmt.fill(m.interventions.delta, {
          delta: row.deltaPoints === null ? "" : fmt.number(row.deltaPoints, { signDisplay: row.deltaPoints > 0 ? "always" : "auto" }),
        })}
      </span>
    </div>
  );
}

function InterventionPanel({ interventions, m, fmt }: { interventions: InterventionView[] } & Text) {
  if (interventions.length === 0) {
    return <Empty>{m.interventions.empty}</Empty>;
  }

  return (
    <ul className="space-y-3">
      {interventions.map((view) => (
        <li className="rounded-lg bg-canvas p-4 sm:p-5" key={view.id}>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-base font-medium text-ink" dir="auto">{view.title}</p>
              <p className="mt-0.5 text-xs text-ink-muted">
                {view.classroomName} · {view.objectiveStatement}
              </p>
            </div>
            <span className="shrink-0 rounded-full bg-mint-100 px-3 py-1 text-xs font-medium capitalize text-ink">
              {m.interventions.status[view.status as keyof M["interventions"]["status"]] ?? view.status}
            </span>
          </div>
          <div className="mt-3 grid grid-cols-3 gap-3">
            <SideLine fmt={fmt} label={m.interventions.challenge} m={m} side={view.baseline} />
            <SideLine fmt={fmt} label={m.interventions.practice} m={m} side={view.practice} />
            <SideLine fmt={fmt} label={m.interventions.followUp} m={m} side={view.followUp} />
          </div>
          <Verdict fmt={fmt} m={m} view={view} />
          <p className="mt-2 text-xs leading-4 text-ink-muted">
            {m.interventions.practiceContext}
          </p>
        </li>
      ))}
    </ul>
  );
}

/* ------------------------------------------------------------------ dashboard */

export async function AnalyticsDashboard(props: DashboardProps) {
  const { m, fmt } = await getI18n(teacherAnalytics);
  return (
    <div className="space-y-4">
      <AnalyticsFilters classrooms={props.classrooms} m={m} range={props.range} scope={props.scope} />

      <KpiRow {...props} fmt={fmt} m={m} />

      <Panel
        hint={fmt.fill(m.activity.hint, { studied: fmt.number(props.studiesInRange), submitted: fmt.number(props.submissionsInRange) })}
        id="activity"
        title={m.activity.title}
      >
        <ActivityChart days={props.days} fmt={fmt} m={m} />
      </Panel>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Panel id="performance" title={m.objectives.title}>
          <ObjectiveBars fmt={fmt} m={m} objectives={props.objectives} />
          <p className="mt-3 text-xs leading-4 text-ink-muted">
            {m.objectives.footnote}
          </p>
        </Panel>
        <Panel id="students" title={m.students.title}>
          <StudentInsights fmt={fmt} m={m} students={props.students} />
        </Panel>
      </div>

      <Panel id="interventions" title={m.interventions.title}>
        <InterventionPanel fmt={fmt} interventions={props.interventions} m={m} />
      </Panel>

    </div>
  );
}
