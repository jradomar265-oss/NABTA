import Link from "next/link";

import { archiveSchoolClass, createSchoolClass, updateSchoolClass } from "@/app/actions/school-operations";
import { SchoolNav } from "@/features/schools/school-nav";
import { requireRole } from "@/lib/auth/require-role";
import { resolveSchoolContext } from "@/lib/schools/context";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type SearchParams = Promise<{ school?: string; notice?: string; error?: string }>;
type Classroom = {
  id: string;
  name: string;
  teacher_id: string;
  grade_level: number | null;
  subject: string | null;
  description: string | null;
  archived_at: string | null;
  join_code: string;
};
type TeacherOption = { user_id: string; display_name: string };

export default async function SchoolClassesPage({ searchParams }: { searchParams: SearchParams }) {
  await requireRole("teacher");
  const params = await searchParams;
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = supabase ? await supabase.auth.getUser() : { data: { user: null } };
  const context = user && supabase ? await resolveSchoolContext(supabase, user.id, params.school) : null;
  if (!context) return <main className="mx-auto max-w-3xl px-4 py-10 text-sm text-slate-600">No active school membership.</main>;

  const { data: classrooms } = await supabase!
    .from("classrooms")
    .select("id, name, teacher_id, grade_level, subject, description, archived_at, join_code")
    .eq("school_id", context.school.id)
    .order("archived_at", { ascending: true, nullsFirst: true })
    .order("created_at", { ascending: false });

  let teacherOptions: TeacherOption[] = [];
  if (context.canManage) {
    const { data } = await supabase!.rpc("list_school_teachers", { p_school_id: context.school.id });
    teacherOptions = ((data ?? []) as TeacherOption[]).filter((teacher) => teacher);
  }

  return (
    <main className="mx-auto w-full max-w-6xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <header className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-[0.22em] text-emerald-700 dark:text-emerald-400">NABTA Axis</p>
        <h1 className="text-3xl font-semibold tracking-tight text-slate-950 dark:text-white">{context.school.name}</h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">School classes · {context.membership.school_role}</p>
      </header>
      <SchoolNav schoolId={context.school.id} />
      {params.error ? <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{params.error}</p> : null}
      {params.notice ? <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{params.notice}</p> : null}

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-lg font-semibold text-slate-950 dark:text-white">Classes</h2>
        {classrooms?.length ? (
          <ul className="mt-4 divide-y divide-slate-200 dark:divide-slate-800">
            {(classrooms as Classroom[]).map((classroom) => (
              <li key={classroom.id} className="grid gap-4 py-4 lg:grid-cols-[1fr_auto] lg:items-start">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-medium text-slate-900 dark:text-white">{classroom.name}</p>
                    {classroom.archived_at ? <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300">Archived</span> : null}
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{[classroom.grade_level, classroom.subject].filter(Boolean).join(" · ") || "No grade or subject set"} · code {classroom.join_code}</p>
                  {classroom.description ? <p className="max-w-2xl text-sm text-slate-600 dark:text-slate-400">{classroom.description}</p> : null}
                  <form action={updateSchoolClass} className="grid gap-2 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end">
                    <input type="hidden" name="schoolId" value={context.school.id} />
                    <input type="hidden" name="classroomId" value={classroom.id} />
                    <input name="name" defaultValue={classroom.name} required aria-label="Class name" className="h-9 rounded-lg border border-slate-300 bg-white px-2 text-sm dark:border-slate-700 dark:bg-slate-950" />
                    <input name="gradeLevel" type="number" min={1} max={12} defaultValue={classroom.grade_level ?? ""} placeholder="Grade 1–12" aria-label="Grade" className="h-9 rounded-lg border border-slate-300 bg-white px-2 text-sm dark:border-slate-700 dark:bg-slate-950" />
                    <input name="subject" defaultValue={classroom.subject ?? ""} placeholder="Subject" aria-label="Subject" className="h-9 rounded-lg border border-slate-300 bg-white px-2 text-sm dark:border-slate-700 dark:bg-slate-950" />
                    <button type="submit" className="h-9 rounded-lg border border-slate-300 px-3 text-xs font-semibold dark:border-slate-700">Save</button>
                    {context.canManage ? (
                      <select name="teacherId" defaultValue={classroom.teacher_id} aria-label="Responsible teacher" className="h-9 rounded-lg border border-slate-300 bg-white px-2 text-sm sm:col-span-4 dark:border-slate-700 dark:bg-slate-950">
                        {teacherOptions.map((teacher) => <option key={teacher.user_id} value={teacher.user_id}>{teacher.display_name || teacher.user_id}</option>)}
                      </select>
                    ) : <input type="hidden" name="teacherId" value={classroom.teacher_id} />}
                    <input name="description" defaultValue={classroom.description ?? ""} placeholder="Description" aria-label="Description" className="h-9 rounded-lg border border-slate-300 bg-white px-2 text-sm sm:col-span-4 dark:border-slate-700 dark:bg-slate-950" />
                  </form>
                </div>
                <div className="flex flex-wrap gap-2">
                  {!classroom.archived_at ? (
                    <form action={archiveSchoolClass}>
                      <input type="hidden" name="schoolId" value={context.school.id} />
                      <input type="hidden" name="classroomId" value={classroom.id} />
                      <button type="submit" className="h-9 rounded-lg border border-amber-300 px-3 text-xs font-semibold text-amber-800 hover:bg-amber-50">Archive</button>
                    </form>
                  ) : null}
                  <Link href={`/teacher/classrooms/${classroom.id}`} className="inline-flex h-9 items-center rounded-lg border border-slate-300 px-3 text-xs font-semibold dark:border-slate-700">Open class</Link>
                </div>
              </li>
            ))}
          </ul>
        ) : <p className="mt-3 text-sm text-slate-600 dark:text-slate-400">No school classes yet. Standalone classes remain available in the teacher dashboard.</p>}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-lg font-semibold text-slate-950 dark:text-white">Create a school class</h2>
        <form action={createSchoolClass} className="mt-4 grid gap-3 sm:grid-cols-2">
          <input type="hidden" name="schoolId" value={context.school.id} />
          <label className="grid gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">Class name
            <input name="name" required maxLength={80} className="h-11 rounded-xl border border-slate-300 bg-white px-3 dark:border-slate-700 dark:bg-slate-950" />
          </label>
          <label className="grid gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">Responsible teacher
            {context.canManage ? (
              <select name="teacherId" required className="h-11 rounded-xl border border-slate-300 bg-white px-3 dark:border-slate-700 dark:bg-slate-950">
                {teacherOptions.map((teacher) => <option key={teacher.user_id} value={teacher.user_id}>{teacher.display_name || teacher.user_id}</option>)}
              </select>
            ) : (
              <input type="hidden" name="teacherId" value={user!.id} />
            )}
            {!context.canManage ? <span className="text-xs font-normal text-slate-500">You will be the responsible teacher.</span> : null}
          </label>
          <label className="grid gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">Grade
            <input name="gradeLevel" type="number" min={1} max={12} className="h-11 rounded-xl border border-slate-300 bg-white px-3 dark:border-slate-700 dark:bg-slate-950" />
          </label>
          <label className="grid gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">Subject
            <input name="subject" maxLength={60} className="h-11 rounded-xl border border-slate-300 bg-white px-3 dark:border-slate-700 dark:bg-slate-950" />
          </label>
          <label className="grid gap-1.5 text-sm font-medium text-slate-700 sm:col-span-2 dark:text-slate-300">Description
            <textarea name="description" maxLength={1000} rows={3} className="rounded-xl border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950" />
          </label>
          <button type="submit" className="h-11 rounded-xl bg-emerald-700 px-5 text-sm font-semibold text-white hover:bg-emerald-800 sm:col-span-2 sm:justify-self-start">Create class</button>
        </form>
      </section>
    </main>
  );
}

