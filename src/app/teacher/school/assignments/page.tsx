import { archiveSchoolAssignment, createSchoolAssignment } from "@/app/actions/school-operations";
import { SchoolNav } from "@/features/schools/school-nav";
import { requireRole } from "@/lib/auth/require-role";
import { resolveSchoolContext } from "@/lib/schools/context";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type SearchParams = Promise<{ school?: string; notice?: string; error?: string }>;
type Classroom = { id: string; name: string };
type Lesson = { id: string; title: string };
type Assignment = {
  id: string;
  classroom_id: string;
  lesson_id: string;
  instructions: string | null;
  available_from: string | null;
  due_at: string | null;
  archived_at: string | null;
  lessons: { title: string } | null;
  classrooms: { name: string } | null;
};

export default async function SchoolAssignmentsPage({ searchParams }: { searchParams: SearchParams }) {
  await requireRole("teacher");
  const params = await searchParams;
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = supabase ? await supabase.auth.getUser() : { data: { user: null } };
  const context = user && supabase ? await resolveSchoolContext(supabase, user.id, params.school) : null;
  if (!context) return <main className="mx-auto max-w-3xl px-4 py-10 text-sm text-slate-600">No active school membership.</main>;

  const { data: classrooms } = await supabase!
    .from("classrooms")
    .select("id, name")
    .eq("school_id", context.school.id)
    .is("archived_at", null)
    .order("name");
  const { data: lessons } = await supabase!
    .from("lessons")
    .select("id, title")
    .eq("teacher_id", user!.id)
    .order("created_at", { ascending: false });
  const { data: assignments } = classrooms?.length
    ? await supabase!
      .from("lesson_assignments")
      .select("id, classroom_id, lesson_id, instructions, available_from, due_at, archived_at, lessons(title), classrooms(name)")
      .in("classroom_id", (classrooms as Classroom[]).map((classroom) => classroom.id))
      .order("assigned_at", { ascending: false })
    : { data: [] };

  return (
    <main className="mx-auto w-full max-w-6xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <header className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-[0.22em] text-emerald-700 dark:text-emerald-400">NABTA Axis</p>
        <h1 className="text-3xl font-semibold tracking-tight text-slate-950 dark:text-white">{context.school.name}</h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">School assignments · {context.membership.school_role}</p>
      </header>
      <SchoolNav schoolId={context.school.id} />
      {params.error ? <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{params.error}</p> : null}
      {params.notice ? <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{params.notice}</p> : null}

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-lg font-semibold text-slate-950 dark:text-white">Assigned work</h2>
        {assignments?.length ? (
          <ul className="mt-4 divide-y divide-slate-200 dark:divide-slate-800">
            {(assignments as Assignment[]).map((assignment) => (
              <li key={assignment.id} className="flex flex-wrap items-start justify-between gap-3 py-4">
                <div>
                  <p className="font-medium text-slate-900 dark:text-white">{assignment.lessons?.title ?? "Lesson"} → {assignment.classrooms?.name ?? "Class"}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{assignment.due_at ? `Due ${new Date(assignment.due_at).toLocaleDateString()}` : "No due date"}{assignment.archived_at ? " · Archived" : ""}</p>
                  {assignment.instructions ? <p className="mt-1 max-w-2xl text-sm text-slate-600 dark:text-slate-400">{assignment.instructions}</p> : null}
                </div>
                {!assignment.archived_at ? (
                  <form action={archiveSchoolAssignment}>
                    <input type="hidden" name="schoolId" value={context.school.id} />
                    <input type="hidden" name="assignmentId" value={assignment.id} />
                    <button type="submit" className="h-9 rounded-lg border border-amber-300 px-3 text-xs font-semibold text-amber-800 hover:bg-amber-50">Archive</button>
                  </form>
                ) : null}
              </li>
            ))}
          </ul>
        ) : <p className="mt-3 text-sm text-slate-600 dark:text-slate-400">No assignments yet.</p>}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-lg font-semibold text-slate-950 dark:text-white">Assign a lesson</h2>
        {!classrooms?.length ? <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">You need an assigned, non-archived school classroom first.</p> : null}
        {!lessons?.length ? <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">You need a lesson you own before assigning work.</p> : null}
        {classrooms?.length && lessons?.length ? (
          <form action={createSchoolAssignment} className="mt-4 grid gap-3 sm:grid-cols-2">
            <input type="hidden" name="schoolId" value={context.school.id} />
            <label className="grid gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">Class
              <select name="classroomId" required className="h-11 rounded-xl border border-slate-300 bg-white px-3 dark:border-slate-700 dark:bg-slate-950">
                {(classrooms as Classroom[]).map((classroom) => <option key={classroom.id} value={classroom.id}>{classroom.name}</option>)}
              </select>
            </label>
            <label className="grid gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">Lesson
              <select name="lessonId" required className="h-11 rounded-xl border border-slate-300 bg-white px-3 dark:border-slate-700 dark:bg-slate-950">
                {(lessons as Lesson[]).map((lesson) => <option key={lesson.id} value={lesson.id}>{lesson.title}</option>)}
              </select>
            </label>
            <label className="grid gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">Available from
              <input type="datetime-local" name="availableFrom" className="h-11 rounded-xl border border-slate-300 bg-white px-3 dark:border-slate-700 dark:bg-slate-950" />
            </label>
            <label className="grid gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">Due
              <input type="datetime-local" name="dueAt" className="h-11 rounded-xl border border-slate-300 bg-white px-3 dark:border-slate-700 dark:bg-slate-950" />
            </label>
            <label className="grid gap-1.5 text-sm font-medium text-slate-700 sm:col-span-2 dark:text-slate-300">Instructions
              <textarea name="instructions" rows={3} maxLength={2000} className="rounded-xl border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950" />
            </label>
            <button type="submit" className="h-11 rounded-xl bg-emerald-700 px-5 text-sm font-semibold text-white hover:bg-emerald-800 sm:col-span-2 sm:justify-self-start">Assign lesson</button>
          </form>
        ) : null}
      </section>
    </main>
  );
}
