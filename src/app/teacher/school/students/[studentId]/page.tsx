import Link from "next/link";
import { notFound } from "next/navigation";

import { endSchoolEnrollment } from "@/app/actions/school-students";
import { NoSchool, SchoolFrame } from "@/features/schools/school-frame";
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

const day = (value: string) => new Date(value).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

export default async function SchoolStudentDetailPage({ params, searchParams }: Props) {
  await requireRole("teacher");
  const { studentId } = await params;
  const query = await searchParams;
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = supabase ? await supabase.auth.getUser() : { data: { user: null } };
  const context = user && supabase ? await resolveSchoolContext(supabase, user.id, query.school) : null;
  if (!context) return <NoSchool />;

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
    <SchoolFrame context={context} error={query.error} notice={query.notice} title={student.display_name || "Student"}>
      <Link href={`/teacher/school/students?school=${context.school.id}`} className="text-sm font-semibold text-plant-700 hover:underline">← Student directory</Link>

      <section className="rounded-xl border border-line bg-surface p-5 sm:p-6">
        <h2 className="text-lg font-semibold text-ink">Enrollment history</h2>
        {enrollments?.length ? (
          <ul className="mt-4 divide-y divide-line">
            {(enrollments as unknown as Enrollment[]).map((enrollment) => (
              <li key={enrollment.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                <div>
                  <p className="font-medium text-ink">{enrollment.classrooms?.name ?? "Class"}</p>
                  <p className="text-xs text-ink-muted">{enrollment.status} · started {day(enrollment.started_at)}{enrollment.ended_at ? ` · ended ${day(enrollment.ended_at)}` : ""}</p>
                </div>
                {enrollment.status === "active" && context.canManage ? (
                  <form action={endSchoolEnrollment}>
                    <input type="hidden" name="schoolId" value={context.school.id} />
                    <input type="hidden" name="enrollmentId" value={enrollment.id} />
                    <button type="submit" className="press inline-flex min-h-11 items-center justify-center rounded-full border border-line-strong bg-surface px-5 text-sm font-medium text-ink hover:bg-mint-50">End enrollment</button>
                  </form>
                ) : null}
              </li>
            ))}
          </ul>
        ) : <p className="mt-3 text-sm text-ink-soft">No enrollment history.</p>}
      </section>

      <section className="rounded-xl border border-line bg-surface p-5 sm:p-6">
        <h2 className="text-lg font-semibold text-ink">Academic record</h2>
        {recordError ? <p className="mt-3 text-sm text-danger-700" role="alert">The academic record could not be loaded.</p> : record.length === 0 ? (
          <p className="mt-3 text-sm text-ink-soft">No assigned lessons in the classes you can see.</p>
        ) : (
          <ul className="mt-4 divide-y divide-line">
            {record.map((row, index) => (
              <li className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm" key={`${row.classroom_id}-${index}`}>
                <div className="min-w-0">
                  <p className="font-medium text-ink">{row.lesson_title}</p>
                  <p className="text-xs text-ink-muted">{row.class_name}{row.due_at ? ` · due ${day(row.due_at)}` : ""}</p>
                </div>
                <p className="text-ink-soft">
                  {row.studied_at ? "Studied" : "Not studied yet"}
                  {row.best_percent === null ? "" : ` · best score ${row.best_percent}% in ${row.attempts} attempt${row.attempts === 1 ? "" : "s"}`}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </SchoolFrame>
  );
}
