import Link from "next/link";
import type { SupabaseClient } from "@supabase/supabase-js";

import { Alert, buttonClasses, EmptyState } from "@/components/ui";
import { Icon } from "@/components/ui/icon";
import { NoSchool, SchoolFrame } from "@/features/schools/school-frame";
import { schoolAnalytics } from "@/i18n/messages/school-analytics";
import { getI18n } from "@/i18n/server";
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
  const { m, fmt } = await getI18n(schoolAnalytics);
  const t = m.axis;

  return (
    <SchoolFrame context={context} title={t.title}>
      {full ? <Classes schoolId={context.school.id} supabase={supabase} /> : null}
      <section aria-labelledby="levels" className="rounded-xl border border-line bg-surface p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="t-section" id="levels">{full ? t.includes : t.levels}</h2>
          {full ? null : <Link className={buttonClasses("primary")} href={`/school/subscription?school=${context.school.id}`}>{t.comparePlans}</Link>}
        </div>
        <ul className="mt-2 divide-y divide-line">
          {AXIS_LEVELS.map((level) => (
            <li className="flex gap-3 py-4" key={level.id}>
              <Icon className={`mt-0.5 shrink-0 ${has(level.feature) ? "text-plant-600" : "text-ink-muted"}`} name={has(level.feature) ? "check" : "lock"} size={20} />
              <div>
                <p className="font-medium text-ink">
                  {fmt.rich(
                    t.levelLine,
                    { muted: (chunk) => <span className="font-normal text-ink-muted">{chunk}</span> },
                    { name: t.level[level.id].name, status: has(level.feature) ? t.included : fmt.fill(t.fromPlan, { plan: level.plan }) },
                  )}
                </p>
                <p className="text-sm leading-6 text-ink-soft">{t.level[level.id].does}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </SchoolFrame>
  );
}

async function Classes({ schoolId, supabase }: { schoolId: string; supabase: SupabaseClient }) {
  const { m, fmt } = await getI18n(schoolAnalytics);
  const t = m.axis;
  const pct = (value: number) => fmt.percent(value / 100, 2);
  const { data, error } = await supabase.rpc("school_axis", { p_school_id: schoolId });
  if (error) return <Alert tone="error">{t.loadFailed}</Alert>;
  // Not a ranking: classes with a weak objective come first, each group in name order.
  const byName = (a: ClassRow, b: ClassRow) => a.class_name.localeCompare(b.class_name);
  const all = (data ?? []) as ClassRow[];
  const rows = [...all.filter((row) => row.weakest_objective).sort(byName), ...all.filter((row) => !row.weakest_objective).sort(byName)];
  if (!rows.length) return <EmptyState description={t.emptyBody} icon="school" title={t.emptyTitle} />;

  return (
    <section aria-labelledby="classes" className="rounded-xl border border-line bg-surface p-5 sm:p-6">
      <h2 className="t-section" id="classes">{t.needHelp}</h2>
      <p className="text-sm text-ink-muted">{t.honesty}</p>
      <ul className="mt-2 divide-y divide-line">
        {rows.map((row) => (
          <li className="grid gap-x-8 gap-y-3 py-5 lg:grid-cols-[2fr_3fr_2fr]" key={row.classroom_id}>
            <div>
              <p className="text-lg font-medium text-ink">{row.class_name}</p>
              <p className="text-sm text-ink-muted">{fmt.plural(t.teacherStudents, row.students, { teacher: row.teacher_name })}</p>
            </div>
            {row.weakest_objective ? (
              <div className="flex gap-4">
                <span className="text-3xl font-medium tabular-nums text-ink">{row.weakest_percent === null ? m.dash : pct(row.weakest_percent)}</span>
                <p className="text-sm leading-6 text-ink-soft" dir="auto">
                  {row.weakest_objective}
                  {row.weak_objectives > 1 ? <span className="block text-ink-muted">{fmt.fill(t.weakInAll, { n: fmt.number(row.weak_objectives) })}</span> : null}
                </p>
              </div>
            ) : <p className="text-sm leading-6 text-ink-soft">{row.objectives_checked ? t.noWeak : t.notEnough}</p>}
            <ul className="text-sm leading-6 text-ink-soft">
              {row.practice_waiting ? <li>{fmt.fill(t.practiceWaiting, { n: fmt.number(row.practice_waiting) })}</li> : null}
              {row.practice_with_students ? <li>{fmt.fill(t.practiceWithStudents, { n: fmt.number(row.practice_with_students) })}</li> : null}
              {row.last_before !== null && row.last_after !== null ? <li>{fmt.fill(t.lastFollowUp, { before: pct(row.last_before), after: pct(row.last_after) })}</li> : null}
              {!row.practice_waiting && !row.practice_with_students && row.last_before === null ? <li className="text-ink-muted">{t.noPractice}</li> : null}
            </ul>
          </li>
        ))}
      </ul>
    </section>
  );
}