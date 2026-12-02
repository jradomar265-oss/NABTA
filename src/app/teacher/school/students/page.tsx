import Link from "next/link";

import { addSchoolStudent, endSchoolEnrollment, enrollSchoolStudent } from "@/app/actions/school-students";
import { SchoolNav } from "@/features/schools/school-nav";
import { requireRole } from "@/lib/auth/require-role";
import { resolveSchoolContext } from "@/lib/schools/context";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type SearchParams = Promise<{ school?: string; notice?: string; error?: string }>;
type StudentRow = { user_id: string; display_name: string; membership_status: string; enrollment_count: number; class_names: string | null };
type Enrollment = { id: string; student_id: string; classroom_id: string; classrooms: { name: string }[] };

export default async function SchoolStudentsPage({ searchParams }: { searchParams: SearchParams }) {
  await requireRole("teacher");
  const params = await searchParams;
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = supabase ? await supabase.auth.getUser() : { data: { user: null } };
  const context = user && supabase ? await resolveSchoolContext(supabase, user.id, params.school) : null;
  if (!context) return <main className="mx-auto max-w-3xl px-4 py-10 text-sm text-slate-600">No active school membership.</main>;

  const { data: students } = await supabase!.rpc("list_school_students", { p_school_id: context.school.id });
  const { data: classrooms } = await supabase!
    .from("classrooms")
    .select("id, name")
    .eq("school_id", context.school.id)
    .is("archived_at", null)
    .order("name");
  const classroomIds = (classrooms ?? []).map((classroom) => classroom.id as string);
  const { data: enrollments } = classroomIds.length
    ? await supabase!
      .from("school_enrollments")
      .select("id, student_id, classroom_id, classrooms(name)")
      .eq("school_id", context.school.id)
      .eq("status", "active")
      .in("classroom_id", classroomIds)
    : { data: [] };
  const activeByStudent = new Map<string, Enrollment[]>();
  for (const enrollment of (enrollments ?? []) as unknown as Enrollment[]) {
    activeByStudent.set(enrollment.student_id, [...(activeByStudent.get(enrollment.student_id) ?? []), enrollment]);
  }

  return (
    <main className="mx-auto w-full max-w-6xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <header className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-[0.22em] text-emerald-700 dark:text-emerald-400">NABTA Axis</p>
        <h1 className="text-3xl font-semibold tracking-tight text-slate-950 dark:text-white">{context.school.name}</h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">Students Â· {context.membership.school_role}</p>
      </header>
      <SchoolNav schoolId={context.school.id} />
      <nav aria-label="Student operations" className="flex flex-wrap gap-2 text-sm">
        <span className="rounded-full bg-emerald-700 px-4 py-2 font-semibold text-white">Directory</span>
        <Link href={`/teacher/school/teachers?school=${context.school.id}`} className="rounded-full border border-slate-200 px-4 py-2 font-semibold text-slate-700">Teachers</Link>
        <Link href={`/teacher/school/classes?school=${context.school.id}`} className="rounded-full border border-slate-200 px-4 py-2 font-semibold text-slate-700">Classes</Link>
        <Link href={`/teacher/school/assignments?school=${context.school.id}`} className="rounded-full border border-slate-200 px-4 py-2 font-semibold text-slate-700">Assignments</Link>
      </nav>
      {params.error ? <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{params.error}</p> : null}
      {params.notice ? <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{params.notice}</p> : null}

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-lg font-semibold text-slate-950 dark:text-white">Student directory</h2>
        {students?.length ? (
          <ul className="mt-4 divide-y divide-slate-200 dark:divide-slate-800">
            {(students as StudentRow[]).map((student) => {
              const studentEnrollments = activeByStudent.get(student.user_id) ?? [];
              return (
                <li key={student.user_id} className="grid gap-4 py-4 lg:grid-cols-[1fr_auto] lg:items-start">
                  <div>
                    <Link href={`/teacher/school/students/${student.user_id}?school=${context.school.id}`} className="font-medium text-slate-900 hover:underline dark:text-white">{student.display_name || "Unnamed student"}</Link>
                    <p className="text-xs text-slate-500 dark:text-slate-400">{student.membership_status} membership Â· {student.enrollment_count} active enrollment{student.enrollment_count === 1 ? "" : "s"}</p>
                    <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{student.class_names || "Not enrolled in a classroom"}</p>
                    {studentEnrollments.length ? (
                      <ul className="mt-2 space-y-1 text-xs text-slate-500 dark:text-slate-400">
                        {studentEnrollments.map((enrollment) => (
                          <li key={enrollment.id} className="flex flex-wrap items-center gap-2">
                            <span>{enrollment.classrooms?.[0]?.name ?? "Class"}</span>
                            <form action={endSchoolEnrollment}>
                              <input type="hidden" name="schoolId" value={context.school.id} />
                              <input type="hidden" name="enrollmentId" value={enrollment.id} />
                              <button type="submit" className="rounded border border-amber-300 px-2 py-0.5 font-semibold text-amber-800 hover:bg-amber-50">End enrollment</button>
                            </form>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </div>
                  {context.canManage ? (
                    <form action={enrollSchoolStudent} className="flex flex-wrap items-end gap-2">
                      <input type="hidden" name="schoolId" value={context.school.id} />
                      <input type="hidden" name="studentId" value={student.user_id} />
                      <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">Enroll in
                        <select name="classroomId" required className="mt-1 block h-9 rounded-lg border border-slate-300 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-950">
                          {(classrooms ?? []).map((classroom) => <option key={classroom.id as string} value={classroom.id as string}>{classroom.name as string}</option>)}
                        </select>
                      </label>
                      <button type="submit" disabled={!classrooms?.length} className="h-9 rounded-lg bg-emerald-700 px-3 text-xs font-semibold text-white disabled:opacity-50">Enroll</button>
                    </form>
                  ) : null}
                </li>
              );
            })}
          </ul>
        ) : <p className="mt-3 text-sm text-slate-600 dark:text-slate-400">No students associated with this school yet.</p>}
      </section>

      {context.canManage ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-lg font-semibold text-slate-950 dark:text-white">Add an existing student</h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">School membership is separate from classroom enrollment. The account must already be a student.</p>
          <form action={addSchoolStudent} className="mt-4 flex flex-wrap items-end gap-3">
            <input type="hidden" name="schoolId" value={context.school.id} />
            <label className="grid gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">Student user ID
              <input name="userId" required placeholder="Existing student UUID" className="h-11 w-80 rounded-xl border border-slate-300 bg-white px-3 font-mono text-sm dark:border-slate-700 dark:bg-slate-950" />
            </label>
            <button type="submit" className="h-11 rounded-xl bg-emerald-700 px-5 text-sm font-semibold text-white">Add student</button>
          </form>
        </section>
      ) : null}
    </main>
  );
}

