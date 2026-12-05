import Link from "next/link";
import type { SupabaseClient } from "@supabase/supabase-js";

import { Alert, buttonClasses, EmptyState } from "@/components/ui";
import { Icon } from "@/components/ui/icon";
import { NoSchool, SchoolFrame } from "@/features/schools/school-frame";
import { AXIS_LEVELS } from "@/lib/schools/axis";
import { loadSchool } from "@/lib/schools/load";
import { loadSchoolOverview } from "@/lib/schools/overview";

type SearchParams = Promise<{ school?: string }>;
type ClassRow = {
  classroom_id: string;
  class_name: string;
  teacher_name: string;
  students: number;
  objectives_checked: number;
  weak_objectives: number;
  weakest_objective: string | null;
  weakest_percent: number | null;
  practice_waiting: number;
  practice_with_students: number;
  last_before: number | null;
  last_after: number | null;
};

export default async function SchoolAxisPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const loaded = await loadSchool(params.school);
  if (!loaded?.context?.canManage) return <NoSchool managersOnly={Boolean(loaded?.context)} />;
  const { supabase, context } = loaded;
  const overview = await loadSchoolOverview(supabase, context.school.id);
  const has = (feature: string) => Boolean(overview?.plan_active && overview.features.includes(feature));
  const full = has("axis_advanced");

  return (
    <SchoolFrame context={context} title="NABTA Axis">
      {full ? <Classes schoolId={context.school.id} supabase={supabase} /> : null}
      <section aria-labelledby="levels" className="rounded-xl border border-line bg-surface p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="t-section" id="levels">{full ? "What your plan includes" : "Axis levels"}</h2>
          {full ? null : <Link className={buttonClasses("primary")} href={`/teacher/school/subscription?school=${context.school.id}`}>Compare plans</Link>}
        </div>
        <ul className="mt-2 divide-y divide-line">
          {AXIS_LEVELS.map((level) => (
            <li className="flex gap-3 py-4" key={level.id}>
              <Icon className={`mt-0.5 shrink-0 ${has(level.feature) ? "text-plant-600" : "text-ink-muted"}`} name={has(level.feature) ? "check" : "lock"} size={20} />
              <div>
                <p className="font-medium text-ink">{level.name}<span className="font-normal text-ink-muted">, {has(level.feature) ? "included" : `from the ${level.plan} plan`}</span></p>
                <p className="text-sm leading-6 text-ink-soft">{level.does}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </SchoolFrame>
  );
}

async function Classes({ schoolId, supabase }: { schoolId: string; supabase: SupabaseClient }) {
  const { data, error } = await supabase.rpc("school_axis", { p_school_id: schoolId });
  if (error) return <Alert tone="error">The class view could not be loaded.</Alert>;
  const rows = (data ?? []) as ClassRow[];
  if (!rows.length) return <EmptyState description="Classes appear here once the school has some." icon="school" title="No classes yet" />;

  return (
    <section aria-labelledby="classes" className="rounded-xl border border-line bg-surface p-5 sm:p-6">
      <h2 className="t-section" id="classes">Where classes need help</h2>
      <p className="text-sm text-ink-muted">The weakest class comes first. Totals only, without student names.</p>
      <ul className="mt-2 divide-y divide-line">
        {rows.map((row) => (
          <li className="grid gap-x-8 gap-y-3 py-5 lg:grid-cols-[2fr_3fr_2fr]" key={row.classroom_id}>
            <div>
              <p className="text-lg font-medium text-ink">{row.class_name}</p>
              <p className="text-sm text-ink-muted">{row.teacher_name}, {row.students} student{row.students === 1 ? "" : "s"}</p>
            </div>
            {row.weakest_objective ? (
              <div className="flex gap-4">
                <span className="text-3xl font-medium tabular-nums text-ink">{row.weakest_percent}%</span>
                <p className="text-sm leading-6 text-ink-soft" dir="auto">
                  {row.weakest_objective}
                  {row.weak_objectives > 1 ? <span className="block text-ink-muted">{row.weak_objectives} weak objectives in all</span> : null}
                </p>
              </div>
            ) : <p className="text-sm leading-6 text-ink-soft">{row.objectives_checked ? "No weak objective." : "Not enough answers yet."}</p>}
            <ul className="text-sm leading-6 text-ink-soft">
              {row.practice_waiting ? <li>{row.practice_waiting} practice waiting for the teacher</li> : null}
              {row.practice_with_students ? <li>{row.practice_with_students} practice with students</li> : null}
              {row.last_before !== null && row.last_after !== null ? <li>Last follow-up: {row.last_before}% before, {row.last_after}% after</li> : null}
              {!row.practice_waiting && !row.practice_with_students && row.last_before === null ? <li className="text-ink-muted">No practice yet</li> : null}
            </ul>
          </li>
        ))}
      </ul>
    </section>
  );
}