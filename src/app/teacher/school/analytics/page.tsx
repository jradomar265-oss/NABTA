import Link from "next/link";
import type { SupabaseClient } from "@supabase/supabase-js";

import { Alert, EmptyState, buttonClasses, cx } from "@/components/ui";
import { ClassComparison } from "@/features/schools/class-comparison";
import { NoSchool, SchoolFrame } from "@/features/schools/school-frame";
import { loadSchool } from "@/lib/schools/load";
import { loadSchoolOverview } from "@/lib/schools/overview";

type SearchParams = Promise<{ school?: string; weeks?: string }>;
type Week = { week_start: string; active_students: number; lessons_studied: number; challenges_submitted: number; average_score: number | null };

const PERIODS = ["4", "8", "12", "26"];
const MEASURES = [
  { key: "active_students", label: "Active students", unit: "" },
  { key: "lessons_studied", label: "Lessons studied", unit: "" },
  { key: "challenges_submitted", label: "Challenges submitted", unit: "" },
  { key: "average_score", label: "Average score", unit: "%" },
] as const;

const short = (value: string) => new Date(value).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

export default async function SchoolAnalyticsPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const loaded = await loadSchool(params.school);
  if (!loaded?.context?.canManage) return <NoSchool managersOnly={Boolean(loaded?.context)} />;
  const { supabase, context } = loaded;
  const overview = await loadSchoolOverview(supabase, context.school.id);
  const has = (feature: string) => Boolean(overview?.plan_active && overview.features.includes(feature));
  const plans = <Link className={buttonClasses("primary")} href={`/teacher/school/subscription?school=${context.school.id}`}>Compare plans</Link>;

  return (
    <SchoolFrame context={context} title="Analytics">
      {has("school_intelligence")
        ? <Intelligence schoolId={context.school.id} supabase={supabase} weeks={PERIODS.includes(params.weeks ?? "") ? params.weeks! : "8"} />
        : null}
      {has("cross_class_reports")
        ? <ClassComparison schoolId={context.school.id} supabase={supabase} />
        : <EmptyState action={plans} description="Your school totals stay on the overview. Comparing classes is part of Growth and Scale." icon="progress" title="Compare classes with Growth" />}
      {has("cross_class_reports") && !has("school_intelligence")
        ? <EmptyState action={plans} description="See how the whole school moves week by week. Part of Scale." icon="growth" title="School Intelligence Dashboard" />
        : null}
    </SchoolFrame>
  );
}

async function Intelligence({ schoolId, supabase, weeks }: { schoolId: string; supabase: SupabaseClient; weeks: string }) {
  const { data, error } = await supabase.rpc("school_intelligence", { p_school_id: schoolId, p_weeks: Number(weeks) });
  if (error) return <Alert tone="error">School intelligence could not be loaded.</Alert>;
  const rows = (data ?? []) as Week[];

  return (
    <section aria-labelledby="intelligence" className="rounded-xl border border-line bg-surface p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="t-section" id="intelligence">School Intelligence Dashboard</h2>
          <p className="text-sm text-ink-muted">Each bar is one week. The last one is this week so far.</p>
        </div>
        <nav aria-label="Period" className="flex rounded-full border border-line p-1">
          {PERIODS.map((period) => (
            <Link
              aria-current={period === weeks ? "page" : undefined}
              className={cx("inline-flex min-h-11 items-center whitespace-nowrap rounded-full px-2 text-sm sm:px-4", period === weeks ? "bg-forest-700 font-semibold text-white" : "text-ink-muted hover:text-ink")}
              href={`?school=${schoolId}&weeks=${period}`}
              key={period}
              scroll={false}
            >
              {period} weeks
            </Link>
          ))}
        </nav>
      </div>

      <div className="mt-6 grid gap-x-8 gap-y-8 sm:grid-cols-2">
        {MEASURES.map((measure) => {
          const values = rows.map((row) => row[measure.key]);
          const top = measure.unit ? 100 : Math.max(1, ...values.map((value) => value ?? 0));
          const last = values.at(-1) ?? null;
          return (
            <figure key={measure.key}>
              <figcaption className="flex items-baseline justify-between gap-3 text-sm text-ink-soft">
                {measure.label}
                <span className="text-2xl font-medium tabular-nums text-ink">{last === null ? "–" : `${last}${measure.unit}`}</span>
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
                        {short(row.week_start)}: {value === null ? "no scores" : `${value}${measure.unit}`}
                      </span>
                    </div>
                  );
                })}
              </div>
              <div aria-hidden="true" className="mt-1 flex justify-between text-xs text-ink-muted">
                <span>{rows[0] ? short(rows[0].week_start) : ""}</span><span>This week</span>
              </div>
            </figure>
          );
        })}
      </div>

      <details className="mt-6 border-t border-line">
        <summary className="flex min-h-12 cursor-pointer items-center text-sm font-medium text-plant-700">Show the numbers</summary>
        <div className="relative overflow-x-auto" tabIndex={0}>
          <table className="w-full min-w-[34rem] border-collapse text-sm">
            <thead>
              <tr className="border-b border-line-strong text-ink-muted">
                <th className="py-2 pe-4 text-start font-medium" scope="col">Week from</th>
                {MEASURES.map((measure) => <th className="py-2 pe-4 text-start font-medium" key={measure.key} scope="col">{measure.label}</th>)}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr className="border-b border-line" key={row.week_start}>
                  <th className="py-2 pe-4 text-start font-normal" scope="row">{short(row.week_start)}</th>
                  {MEASURES.map((measure) => <td className="pe-4 tabular-nums" key={measure.key}>{row[measure.key] === null ? "–" : `${row[measure.key]}${measure.unit}`}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}
