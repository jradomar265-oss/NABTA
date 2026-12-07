import Link from "next/link";
import type { SupabaseClient } from "@supabase/supabase-js";

import { Alert, EmptyState, buttonClasses, cx } from "@/components/ui";
import { AdoptionPanel } from "@/features/schools/adoption-panel";
import { ClassComparison } from "@/features/schools/class-comparison";
import { NoSchool, SchoolFrame } from "@/features/schools/school-frame";
import { schoolAnalytics } from "@/i18n/messages/school-analytics";
import { getI18n } from "@/i18n/server";
import { loadSchool } from "@/lib/schools/load";
import { loadSchoolOverview } from "@/lib/schools/overview";

type SearchParams = Promise<{ school?: string; weeks?: string }>;
type Week = { week_start: string; active_students: number; lessons_studied: number; challenges_submitted: number; average_score: number | null };

const PERIODS = ["4", "8", "12", "26"];
/** Labels come from the school-analytics catalogue; `percent` values are already whole percentages. */
const MEASURES = [
  { key: "active_students", percent: false },
  { key: "lessons_studied", percent: false },
  { key: "challenges_submitted", percent: false },
  { key: "average_score", percent: true },
] as const;

export default async function SchoolAnalyticsPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const loaded = await loadSchool(params.school);
  if (!loaded?.context?.canManage) return <NoSchool managersOnly={Boolean(loaded?.context)} />;
  const { supabase, context } = loaded;
  const t = (await getI18n(schoolAnalytics)).m.analytics;
  const overview = await loadSchoolOverview(supabase, context.school.id);
  const has = (feature: string) => Boolean(overview?.plan_active && overview.features.includes(feature));
  const plans = <Link className={buttonClasses("primary")} href={`/school/subscription?school=${context.school.id}`}>{t.comparePlans}</Link>;

  return (
    <SchoolFrame context={context} title={t.title}>
      {has("adoption_analytics") ? <AdoptionPanel schoolId={context.school.id} supabase={supabase} /> : null}
      {has("school_intelligence")
        ? <Intelligence schoolId={context.school.id} supabase={supabase} weeks={PERIODS.includes(params.weeks ?? "") ? params.weeks! : "8"} />
        : null}
      {has("cross_class_reports")
        ? <ClassComparison schoolId={context.school.id} supabase={supabase} />
        : <EmptyState action={plans} description={t.growthBody} icon="progress" title={t.growthTitle} />}
      {has("cross_class_reports") && !has("school_intelligence")
        ? <EmptyState action={plans} description={t.scaleBody} icon="growth" title={t.dashboard} />
        : null}
    </SchoolFrame>
  );
}

async function Intelligence({ schoolId, supabase, weeks }: { schoolId: string; supabase: SupabaseClient; weeks: string }) {
  const { m, fmt } = await getI18n(schoolAnalytics);
  const t = m.analytics;
  const short = (value: string) => fmt.date(value, { day: "numeric", month: "short", timeZone: "UTC" });
  const show = (value: number | null, percent: boolean) => (value === null ? m.dash : percent ? fmt.percent(value / 100, 2) : fmt.number(value));
  const { data, error } = await supabase.rpc("school_intelligence", { p_school_id: schoolId, p_weeks: Number(weeks) });
  if (error) return <Alert tone="error">{t.loadFailed}</Alert>;
  const rows = (data ?? []) as Week[];

  return (
    <section aria-labelledby="intelligence" className="rounded-xl border border-line bg-surface p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="t-section" id="intelligence">{t.dashboard}</h2>
          <p className="text-sm text-ink-muted">{t.eachBar}</p>
        </div>
        <nav aria-label={t.period} className="flex rounded-full border border-line p-1">
          {PERIODS.map((period) => (
            <Link
              aria-current={period === weeks ? "page" : undefined}
              className={cx("inline-flex min-h-11 items-center whitespace-nowrap rounded-full px-2 text-sm sm:px-4", period === weeks ? "bg-forest-700 font-semibold text-white" : "text-ink-muted hover:text-ink")}
              href={`?school=${schoolId}&weeks=${period}`}
              key={period}
              scroll={false}
            >
              {fmt.plural(t.weeks, Number(period))}
            </Link>
          ))}
        </nav>
      </div>

      <div className="mt-6 grid gap-x-8 gap-y-8 sm:grid-cols-2">
        {MEASURES.map((measure) => {
          const values = rows.map((row) => row[measure.key]);
          const top = measure.percent ? 100 : Math.max(1, ...values.map((value) => value ?? 0));
          const last = values.at(-1) ?? null;
          return (
            <figure key={measure.key}>
              <figcaption className="flex items-baseline justify-between gap-3 text-sm text-ink-soft">
                {t.measures[measure.key]}
                <span className="text-2xl font-medium tabular-nums text-ink">{show(last, measure.percent)}</span>
              </figcaption>
              <div aria-hidden="true" className="mt-3 flex h-28 items-end gap-0.5 border-b border-line-strong">
                {rows.map((row, index) => {
                  const value = values[index];
                  return (
                    <div className="group relative flex h-full flex-1 items-end justify-center" key={row.week_start}>
                      <div
                        className={cx("w-full max-w-6 rounded-t-sm", index === rows.length - 1 ? "bg-plant-500" : "bg-plant-300 group-hover:bg-plant-500")}
                        style={{ height: `${((value ?? 0) / top) * 100}%` }}
                      />
                      <span className="pointer-events-none absolute bottom-full z-10 hidden whitespace-nowrap rounded-md bg-charcoal px-2 py-1 text-xs text-white group-hover:block">
                        {fmt.fill(t.tooltip, { week: short(row.week_start), value: value === null ? t.noScores : show(value, measure.percent) })}
                      </span>
                    </div>
                  );
                })}
              </div>
              <div aria-hidden="true" className="mt-1 flex justify-between text-xs text-ink-muted">
                <span>{rows[0] ? short(rows[0].week_start) : ""}</span><span>{t.thisWeek}</span>
              </div>
            </figure>
          );
        })}
      </div>

      <details className="mt-6 border-t border-line">
        <summary className="flex min-h-12 cursor-pointer items-center text-sm font-medium text-plant-700">{t.showNumbers}</summary>
        <div className="relative overflow-x-auto" tabIndex={0}>
          <table className="w-full min-w-[34rem] border-collapse text-sm">
            <thead>
              <tr className="border-b border-line-strong text-ink-muted">
                <th className="py-2 pe-4 text-start font-medium" scope="col">{t.weekFrom}</th>
                {MEASURES.map((measure) => <th className="py-2 pe-4 text-start font-medium" key={measure.key} scope="col">{t.measures[measure.key]}</th>)}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr className="border-b border-line" key={row.week_start}>
                  <th className="py-2 pe-4 text-start font-normal" scope="row">{short(row.week_start)}</th>
                  {MEASURES.map((measure) => <td className="pe-4 tabular-nums" key={measure.key}>{show(row[measure.key], measure.percent)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}
