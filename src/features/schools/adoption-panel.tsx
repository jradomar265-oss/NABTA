import type { SupabaseClient } from "@supabase/supabase-js";

import { Alert, cx } from "@/components/ui";
import { schoolAnalytics } from "@/i18n/messages/school-analytics";
import { getI18n } from "@/i18n/server";

/**
 * Growth and Scale: how the school uses NABTA (migration 065).
 * School totals only, never one row per teacher, so nothing here ranks people.
 * Counts are activity, not proof that NABTA changed results.
 */
type Adoption = {
  period_days: number;
  teachers: number;
  active_teachers: number;
  classes: number;
  classes_with_lessons: number;
  lessons_assigned: number;
  analyses_run: number;
  interventions_created: number;
  interventions_approved: number;
  follow_ups_measured: number;
  follow_ups_comparable: number;
  students_waiting: number;
  flags_resolved: number;
};
type TrendRow = { classroom_id: string; class_name: string; week_start: string; enrolled: number; active: number };

const n = (value: number | string) => Number(value);

function Measure({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="border-t border-line pt-3">
      <dt className="text-sm text-ink-soft">{label}</dt>
      <dd className="mt-1 text-2xl font-medium tabular-nums text-ink">{value}</dd>
      {note ? <dd className="mt-1 text-xs text-ink-muted">{note}</dd> : null}
    </div>
  );
}

export async function AdoptionPanel({ schoolId, supabase }: { schoolId: string; supabase: SupabaseClient }) {
  const [totals, trend] = await Promise.all([
    supabase.rpc("school_adoption", { p_school_id: schoolId, p_days: 28 }),
    supabase.rpc("school_class_trend", { p_school_id: schoolId, p_weeks: 8 }),
  ]);
  const { m, fmt } = await getI18n(schoolAnalytics);
  const t = m.adoption;
  const short = (value: string) => fmt.date(value, { day: "numeric", month: "short", timeZone: "UTC" });
  const num = (value: number | string) => fmt.number(n(value));
  const ofTotal = (count: number | string, total: number | string) => fmt.fill(t.ofTotal, { count: num(count), total: num(total) });
  if (totals.error || trend.error) return <Alert tone="error">{t.loadFailed}</Alert>;
  const a = (totals.data as Adoption[] | null)?.[0];
  if (!a) return <Alert tone="error">{t.loadFailed}</Alert>;

  const rows = (trend.data ?? []) as TrendRow[];
  // Newest first, so a phone shows this week before scrolling sideways.
  const weeks = [...new Set(rows.map((row) => row.week_start))].reverse();
  const classes = [...new Map(rows.map((row) => [row.classroom_id, row.class_name])).entries()];
  const cell = (classId: string, week: string) => rows.find((row) => row.classroom_id === classId && row.week_start === week);

  return (
    <section aria-labelledby="adoption" className="rounded-xl border border-line bg-surface p-5 sm:p-6">
      <h2 className="t-section" id="adoption">{t.title}</h2>
      <p className="text-sm text-ink-muted">{fmt.plural(t.intro, n(a.period_days))}</p>

      <dl className="mt-5 grid gap-x-8 gap-y-5 sm:grid-cols-2 lg:grid-cols-4">
        <Measure
          label={t.teachersUsing}
          value={n(a.teachers) === 0 ? t.noTeachers : ofTotal(a.active_teachers, a.teachers)}
          note={t.teachersNote}
        />
        <Measure label={t.classesWithLessons} value={n(a.classes) === 0 ? t.noClasses : ofTotal(a.classes_with_lessons, a.classes)} />
        <Measure label={t.lessonsAssigned} value={num(a.lessons_assigned)} />
        <Measure label={t.analysesRun} value={num(a.analyses_run)} />
        <Measure label={t.interventions} value={num(a.interventions_created)} note={fmt.fill(t.approved, { n: num(a.interventions_approved) })} />
        <Measure
          label={t.followUps}
          value={num(a.follow_ups_measured)}
          note={n(a.follow_ups_measured) === 0 ? t.noneYet : fmt.fill(t.comparable, { n: num(a.follow_ups_comparable) })}
        />
        <Measure label={t.waiting} value={num(a.students_waiting)} note={t.waitingNote} />
        <Measure label={t.flags} value={num(a.flags_resolved)} />
      </dl>

      <p className="mt-5 text-sm text-ink-muted">{t.notMeasured}</p>

      {classes.length === 0 ? (
        <p className="mt-6 border-t border-line pt-4 text-sm text-ink-muted">{t.trendEmpty}</p>
      ) : (
        <div className="mt-6 border-t border-line pt-4">
          <h3 className="font-semibold text-ink">{t.trendTitle}</h3>
          <p className="text-sm text-ink-muted">{t.trendNote}</p>
          <div className="relative mt-3 overflow-x-auto" tabIndex={0}>
            <table className="w-full min-w-[44rem] border-collapse text-sm">
              <thead>
                <tr className="border-b border-line-strong text-ink-muted">
                  <th className="py-2 pe-4 text-start font-medium" scope="col">{t.class}</th>
                  {weeks.map((week, index) => (
                    <th className="py-2 pe-3 text-start font-medium" key={week} scope="col">{index === 0 ? t.thisWeek : short(week)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {classes.map(([classId, name]) => (
                  <tr className="border-b border-line last:border-0" key={classId}>
                    <th className="py-3 pe-4 text-start font-semibold text-ink" scope="row">{name}</th>
                    {weeks.map((week) => {
                      const c = cell(classId, week);
                      const enrolled = n(c?.enrolled ?? 0), active = n(c?.active ?? 0);
                      if (enrolled === 0) return <td className="pe-3 text-ink-muted" key={week}>{m.dash}</td>;
                      const share = Math.round((active / enrolled) * 100);
                      return (
                        <td className="pe-3" key={week}>
                          <span className="block tabular-nums text-ink">{fmt.fill(t.share, { active: fmt.number(active), enrolled: fmt.number(enrolled) })}</span>
                          <span aria-hidden="true" className="mt-1 block h-1.5 w-10 overflow-hidden rounded-full bg-mint-100">
                            <span className={cx("block h-full rounded-full", share > 0 ? "bg-plant-500" : "")} style={{ width: `${share}%` }} />
                          </span>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
