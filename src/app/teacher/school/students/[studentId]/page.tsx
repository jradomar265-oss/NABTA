import Link from "next/link";
import { notFound } from "next/navigation";

import { endSchoolEnrollment } from "@/app/actions/school-students";
import { SchoolNav } from "@/features/schools/school-nav";
import { requireRole } from "@/lib/auth/require-role";
import { resolveSchoolContext } from "@/lib/schools/context";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type Props = { params: Promise<{ studentId: string }>; searchParams: Promise<{ school?: string; notice?: string; error?: string }> };
type StudentRow = { user_id: string; display_name: string; membership_status: string; enrollment_count: number; class_names: string | null };
type Enrollment = { id: string; classroom_id: string; status: string; started_at: string; ended_at: string | null; classrooms: { name: string }[] };

export default async function SchoolStudentDetailPage({ params, searchParams }: Props) {
  await requireRole("teacher");
  const { studentId } = await params;
  const query = await searchParams;
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = supabase ? await supabase.auth.getUser() : { data: { user: null } };
  const context = user && supabase ? await resolveSchoolContext(supabase, user.id, query.school) : null;
  if (!context) return <main className="mx-auto max-w-3xl px-4 py-10 text-sm text-slate-600">No active school membership.</main>;

  const { data: directory } = await supabase!.rpc("list_school_students", { p_school_id: context.school.id });
  const student = ((directory ?? []) as StudentRow[]).find((row) => row.user_id === studentId);
  if (!student) notFound();

  const { data: enrollments } = await supabase!
    .from("school_enrollments")
    .select("id, classroom_id, status, started_at, ended_at, classrooms(name)")
    .eq("school_id", context.school.id)
    .eq("student_id", studentId)
    .order("started_at", { ascending: false });

  return (
    <main className="mx-auto w-full max-w-5xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <header className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-[0.22em] text-emerald-700 dark:text-emerald-400">NABTA Axis</p>
        <h1 className="text-3xl font-semibold tracking-tight text-slate-950 dark:text-white">{student.display_name || "Student"}</h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">School membership: {student.membership_status} · {student.class_names || "No active classroom enrollment"}</p>
      </header>
      <SchoolNav schoolId={context.school.id} />
      {query.error ? <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{query.error}</p> : null}
      {query.notice ? <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{query.notice}</p> : null}
      <Link href={`/teacher/school/students?school=${context.school.id}`} className="text-sm font-semibold text-emerald-700 hover:underline">← Student directory</Link>

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-lg font-semibold text-slate-950 dark:text-white">Enrollment history</h2>
        {enrollments?.length ? (
          <ul className="mt-4 divide-y divide-slate-200 dark:divide-slate-800">
            {(enrollments as unknown as Enrollment[]).map((enrollment) => (
              <li key={enrollment.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                <div>
                  <p className="font-medium text-slate-900 dark:text-white">{enrollment.classrooms?.[0]?.name ?? "Class"}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{enrollment.status} · started {new Date(enrollment.started_at).toLocaleDateString()}{enrollment.ended_at ? ` · ended ${new Date(enrollment.ended_at).toLocaleDateString()}` : ""}</p>
                </div>
                {enrollment.status === "active" && context.canManage ? (
                  <form action={endSchoolEnrollment}>
                    <input type="hidden" name="schoolId" value={context.school.id} />
                    <input type="hidden" name="enrollmentId" value={enrollment.id} />
                    <button type="submit" className="rounded-lg border border-amber-300 px-3 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-50">End enrollment</button>
                  </form>
                ) : null}
              </li>
            ))}
          </ul>
        ) : <p className="mt-3 text-sm text-slate-600 dark:text-slate-400">No enrollment history.</p>}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-lg font-semibold text-slate-950 dark:text-white">Academic records</h2>
        <p className="mt-2 text-sm leading-6 text-slate-600 dark:text-slate-400">
          Learning activity, assessment attempts, XP and progress remain in the existing classroom and learning views. This directory does not create a parallel academic ledger. Access is limited to the verified school/class context.
        </p>
        <Link href={`/teacher/classrooms/${(enrollments as Enrollment[] | null)?.find((row) => row.status === "active")?.classroom_id ?? ""}`} className="mt-4 inline-flex min-h-10 items-center rounded-lg border border-slate-300 px-4 text-sm font-semibold dark:border-slate-700">
          Open active classroom
        </Link>
      </section>
    </main>
  );
}
