import Link from "next/link";
import type { SupabaseClient } from "@supabase/supabase-js";

import { Alert, buttonClasses, EmptyState } from "@/components/ui";
import type { Formatter } from "@/i18n/format";
import { schoolAnalytics } from "@/i18n/messages/school-analytics";
import { getI18n } from "@/i18n/server";

type ClassRow = {
  classroom_id: string;
  class_name: string;
  teacher_name: string;
  student_count: number;
  active_students: number;
  assignment_count: number;
  study_rate: number | null;
  average_score: number | null;
  last_activity: string | null;
};

/** No value means nothing to measure yet. It is not drawn as an empty 0% bar. The bar fills from the reading start. */
function Bar({ value, empty, fmt }: { value: number | null; empty: string; fmt: Formatter }) {
  if (value === null) return <span className="text-ink-muted">{empty}</span>;
  return (
    <span className="flex items-center gap-3">
      <span aria-hidden="true" className="h-2 w-20 overflow-hidden rounded-full bg-mint-100">
        <span className="fill-in block h-full rounded-full bg-plant-500" style={{ width: `${value}%` }} />
      </span>
      <span className="tabular-nums">{fmt.percent(value / 100, 2)}</span>
    </span>
  );
}

/** Every open class the viewer may see. The database decides which ones. */
export async function ClassComparison({ schoolId, supabase }: { schoolId: string; supabase: SupabaseClient }) {
  const { m, fmt } = await getI18n(schoolAnalytics);
  const t = m.comparison;
  const { data, error } = await supabase.rpc("school_class_analytics", { p_school_id: schoolId });
  if (error) return <Alert tone="error">{t.loadFailed}</Alert>;
  const classes = (data ?? []) as ClassRow[];
  if (classes.length === 0) {
    return (
      <EmptyState
        action={<Link className={buttonClasses("primary")} href={`/school/classes?school=${schoolId}`}>{t.openClasses}</Link>}
        description={t.emptyBody}
        icon="school"
        title={t.emptyTitle}
      />
    );
  }
  const columns = [t.columns.class, t.columns.students, t.columns.active, t.columns.studied, t.columns.score, t.columns.last];

  return (
    <section aria-labelledby="class-insights" className="rounded-xl border border-line bg-surface p-5 sm:p-6">
      <h2 className="t-section" id="class-insights">{t.title}</h2>
      <div className="relative mt-3 overflow-x-auto" tabIndex={0}>
        <table className="w-full min-w-[46rem] border-collapse text-sm">
          <thead>
            <tr className="border-b border-line-strong text-ink-muted">
              {columns.map((label) => (
                <th className="py-3 pe-4 text-start font-medium" key={label} scope="col">{label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {classes.map((row) => (
              <tr className="border-b border-line last:border-0" key={row.classroom_id}>
                <th className="py-4 pe-4 text-start font-normal" scope="row">
                  <span className="block font-semibold text-ink">{row.class_name}</span>
                  <span className="block text-ink-muted">{row.teacher_name}</span>
                </th>
                <td className="pe-4 tabular-nums">{fmt.number(row.student_count)}</td>
                <td className="pe-4 tabular-nums">{fmt.number(row.active_students)}</td>
                <td className="pe-4"><Bar empty={t.noData} fmt={fmt} value={row.study_rate} /></td>
                <td className="pe-4"><Bar empty={t.noData} fmt={fmt} value={row.average_score} /></td>
                <td className="text-ink-muted">{row.last_activity ? fmt.date(row.last_activity) : t.noneYet}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
