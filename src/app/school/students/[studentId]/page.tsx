import Link from "next/link";
import { notFound } from "next/navigation";

import { endSchoolEnrollment } from "@/app/actions/school-students";
import { NoSchool, SchoolFrame } from "@/features/schools/school-frame";
import { schoolPeople } from "@/i18n/messages/school-people";
import { getI18n } from "@/i18n/server";
import { requireRole } from "@/lib/auth/require-role";
import { resolveSchoolContext } from "@/lib/schools/context";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type Props = { params: Promise<{ studentId: string }>; searchParams: Promise<{ school?: string; notice?: string; error?: string }> };
type StudentRow = { user_id: string; display_name: string; membership_status: string; enrollment_count: number; class_names: string | null };
type Enrollment = { id: string; classroom_id: string; status: string; started_at: string; ended_at: string | null; classrooms: { name: string } | null };
type RecordRow = {
  classroom_id: string;
  class_name: string;
  lesson_title: string;
  due_at: string | null;
  studied_at: string | null;
  attempts: number;
  best_percent: number | null;
};

export default async function SchoolStudentDetailPage({ params, searchParams }: Props) {
  await requireRole("school");
  const { studentId } = await params;
  const query = await searchParams;
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = supabase ? await supabase.auth.getUser() : { data: { user: null } };
  const context = user && supabase ? await resolveSchoolContext(supabase, user.id, query.school) : null;
  if (!context) return <NoSchool />;
  const { m, fmt } = await getI18n(schoolPeople);
  const t = m.student;
  const statusLabel = (status: string) => (m.labels.status as Record<string, string>)[status] ?? status;

  const { data: directory } = await supabase!.rpc("list_school_students", { p_school_id: context.school.id });
  const student = ((directory ?? []) as StudentRow[]).find((row) => row.user_id === studentId);
  if (!student) notFound();

  const { data: enrollments } = await supabase!
    .from("school_enrollments")
    .select("id, classroom_id, status, started_at, ended_at, classrooms(name)")
    .eq("school_id", context.school.id)
    .eq("student_id", studentId)
    .order("started_at", { ascending: false });

  const { data: recordRows, error: recordError } = await supabase!.rpc("school_student_record", {
    p_school_id: context.school.id,
    p_student_id: studentId,
  });
  const record = (recordRows ?? []) as RecordRow[];

  return (
    <SchoolFrame context={context} error={query.error} notice={query.notice} title={student.display_name || t.fallbackTitle}>
      <Link href={`/school/students?school=${context.school.id}`} className="text-sm font-semibold text-plant-700 hover:underline"><span aria-hidden="true" className="inline-block rtl:-scale-x-100">←</span> {t.directory}</Link>

      <section className="rounded-xl border border-line bg-surface p-5 sm:p-6">
        <h2 className="text-lg font-semibold text-ink">{t.enrollmentHistory}</h2>
        {enrollments?.length ? (
          <ul className="mt-4 divide-y divide-line">
            {(enrollments as unknown as Enrollment[]).map((enrollment) => (
              <li key={enrollment.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                <div>
                  <p className="font-medium text-ink">{enrollment.classrooms?.name ?? t.classFallback}</p>
                  <p className="text-xs text-ink-muted">{enrollment.ended_at
                    ? fmt.fill(t.startedEnded, { status: statusLabel(enrollment.status), date: fmt.date(enrollment.started_at), ended: fmt.date(enrollment.ended_at) })
                    : fmt.fill(t.started, { status: statusLabel(enrollment.status), date: fmt.date(enrollment.started_at) })}</p>
                </div>
                {enrollment.status === "active" && context.canManage ? (
                  <form action={endSchoolEnrollment}>
                    <input type="hidden" name="schoolId" value={context.school.id} />
                    <input type="hidden" name="enrollmentId" value={enrollment.id} />
                    <button type="submit" className="press inline-flex min-h-11 items-center justify-center rounded-full border border-line-strong bg-surface px-5 text-sm font-medium text-ink hover:bg-mint-50">{t.endEnrollment}</button>
                  </form>
                ) : null}
              </li>
            ))}
          </ul>
        ) : <p className="mt-3 text-sm text-ink-soft">{t.noHistory}</p>}
      </section>

      <section className="rounded-xl border border-line bg-surface p-5 sm:p-6">
        <h2 className="text-lg font-semibold text-ink">{t.record}</h2>
        {recordError ? <p className="mt-3 text-sm text-danger-700" role="alert">{t.recordFailed}</p> : record.length === 0 ? (
          <p className="mt-3 text-sm text-ink-soft">{t.noRecord}</p>
        ) : (
          <ul className="mt-4 divide-y divide-line">
            {record.map((row, index) => (
              <li className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm" key={`${row.classroom_id}-${index}`}>
                <div className="min-w-0">
                  <p className="font-medium text-ink">{row.lesson_title}</p>
                  <p className="text-xs text-ink-muted">{row.due_at ? fmt.fill(t.due, { className: row.class_name, date: fmt.date(row.due_at) }) : row.class_name}</p>
                </div>
                <p className="text-ink-soft">
                  {row.studied_at ? t.studied : t.notStudied}
                  {row.best_percent === null ? "" : fmt.plural(t.best, row.attempts, { score: fmt.percent(row.best_percent / 100, 2) })}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </SchoolFrame>
  );
}
