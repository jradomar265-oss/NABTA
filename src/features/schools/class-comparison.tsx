import Link from "next/link";
import type { SupabaseClient } from "@supabase/supabase-js";

import { Alert, buttonClasses, EmptyState } from "@/components/ui";
import { day, percent } from "@/lib/schools/overview";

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

function Bar({ value }: { value: number | null }) {
  return (
    <span className="flex items-center gap-3">
      <span aria-hidden="true" className="h-2 w-20 overflow-hidden rounded-full bg-mint-100">
        <span className="fill-in block h-full rounded-full bg-plant-500" style={{ width: `${value ?? 0}%` }} />
      </span>
      <span className="tabular-nums">{percent(value)}</span>
    </span>
  );
}

/** Every open class the viewer may see. The database decides which ones. */
export async function ClassComparison({ schoolId, supabase }: { schoolId: string; supabase: SupabaseClient }) {
  const { data, error } = await supabase.rpc("school_class_analytics", { p_school_id: schoolId });
  if (error) return <Alert tone="error">Class results could not be loaded.</Alert>;
  const classes = (data ?? []) as ClassRow[];
  if (classes.length === 0) {
    return (
      <EmptyState
        action={<Link className={buttonClasses("primary")} href={`/teacher/school/classes?school=${schoolId}`}>Open classes</Link>}
        description="Results appear once a class has students and assigned lessons."
        icon="school"
        title="No classes yet"
      />
    );
  }

  return (
    <section aria-labelledby="class-insights" className="rounded-xl border border-line bg-surface p-5 sm:p-6">
      <h2 className="t-section" id="class-insights">Learning by class</h2>
      <div className="relative mt-3 overflow-x-auto" tabIndex={0}>
        <table className="w-full min-w-[46rem] border-collapse text-sm">
          <thead>
            <tr className="border-b border-line-strong text-ink-muted">
              {["Class", "Students", "Active, 7 days", "Lessons studied", "Average best score", "Last activity"].map((label) => (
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
                <td className="pe-4 tabular-nums">{row.student_count}</td>
                <td className="pe-4 tabular-nums">{row.active_students}</td>
                <td className="pe-4"><Bar value={row.study_rate} /></td>
                <td className="pe-4"><Bar value={row.average_score} /></td>
                <td className="text-ink-muted">{row.last_activity ? day(row.last_activity) : "None yet"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
