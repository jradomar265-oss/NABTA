import { archiveSchoolAssignment, createSchoolAssignment } from "@/app/actions/school-operations";
import { NoSchool, SchoolFrame } from "@/features/schools/school-frame";
import { requireRole } from "@/lib/auth/require-role";
import { resolveSchoolContext } from "@/lib/schools/context";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type SearchParams = Promise<{ school?: string; notice?: string; error?: string }>;
type Classroom = { id: string; name: string };
type Lesson = { id: string; title: string };
type Assignment = {
  assignment_id: string;
  lesson_title: string;
  class_name: string;
  instructions: string | null;
  due_at: string | null;
  archived_at: string | null;
  can_archive: boolean;
};

export default async function SchoolAssignmentsPage({ searchParams }: { searchParams: SearchParams }) {
  await requireRole("teacher");
  const params = await searchParams;
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = supabase ? await supabase.auth.getUser() : { data: { user: null } };
  const context = user && supabase ? await resolveSchoolContext(supabase, user.id, params.school) : null;
  if (!context) return <NoSchool />;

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
  const { data: assignments } = await supabase!.rpc("school_assignments", { p_school_id: context.school.id });

  return (
    <SchoolFrame context={context} error={params.error} notice={params.notice} title="Assignments">

      <section className="rounded-xl border border-line bg-surface p-5 sm:p-6">
        <h2 className="text-lg font-semibold text-ink">Assigned work</h2>
        {assignments?.length ? (
          <ul className="mt-4 divide-y divide-line">
            {(assignments as Assignment[]).map((assignment) => (
              <li key={assignment.assignment_id} className="flex flex-wrap items-start justify-between gap-3 py-4">
                <div>
                  <p className="font-medium text-ink">{assignment.lesson_title} → {assignment.class_name}</p>
                  <p className="text-xs text-ink-muted">{assignment.due_at ? `Due ${new Date(assignment.due_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}` : "No due date"}{assignment.archived_at ? " · Archived" : ""}</p>
                  {assignment.instructions ? <p className="mt-1 max-w-2xl text-sm text-ink-soft">{assignment.instructions}</p> : null}
                </div>
                {!assignment.archived_at && assignment.can_archive ? (
                  <form action={archiveSchoolAssignment}>
                    <input type="hidden" name="schoolId" value={context.school.id} />
                    <input type="hidden" name="assignmentId" value={assignment.assignment_id} />
                    <button type="submit" className="press inline-flex min-h-11 items-center justify-center rounded-full border border-line-strong bg-surface px-5 text-sm font-medium text-ink hover:bg-mint-50">Archive</button>
                  </form>
                ) : null}
              </li>
            ))}
          </ul>
        ) : <p className="mt-3 text-sm text-ink-soft">No assignments yet.</p>}
      </section>

      <section className="rounded-xl border border-line bg-surface p-5 sm:p-6">
        <h2 className="text-lg font-semibold text-ink">Assign a lesson</h2>
        {!classrooms?.length ? <p className="mt-2 text-sm text-ink-soft">You need an assigned, non-archived school classroom first.</p> : null}
        {!lessons?.length ? <p className="mt-2 text-sm text-ink-soft">You need a lesson you own before assigning work.</p> : null}
        {classrooms?.length && lessons?.length ? (
          <form action={createSchoolAssignment} className="mt-4 grid gap-3 sm:grid-cols-2">
            <input type="hidden" name="schoolId" value={context.school.id} />
            <label className="grid gap-1.5 text-sm font-medium text-ink-soft">Class
              <select name="classroomId" required className="nb-input font-normal">
                {(classrooms as Classroom[]).map((classroom) => <option key={classroom.id} value={classroom.id}>{classroom.name}</option>)}
              </select>
            </label>
            <label className="grid gap-1.5 text-sm font-medium text-ink-soft">Lesson
              <select name="lessonId" required className="nb-input font-normal">
                {(lessons as Lesson[]).map((lesson) => <option key={lesson.id} value={lesson.id}>{lesson.title}</option>)}
              </select>
            </label>
            <label className="grid gap-1.5 text-sm font-medium text-ink-soft">Available from
              <input type="datetime-local" name="availableFrom" className="nb-input font-normal" />
            </label>
            <label className="grid gap-1.5 text-sm font-medium text-ink-soft">Due
              <input type="datetime-local" name="dueAt" className="nb-input font-normal" />
            </label>
            <label className="grid gap-1.5 text-sm font-medium text-ink-soft sm:col-span-2">Instructions
              <textarea name="instructions" rows={3} maxLength={2000} className="rounded-xl border border-line-strong bg-surface px-3 py-2" />
            </label>
            <button type="submit" className="press inline-flex min-h-11 items-center justify-center rounded-full bg-plant-600 px-5 text-sm font-semibold text-white hover:bg-plant-700 sm:col-span-2 sm:justify-self-start">Assign lesson</button>
          </form>
        ) : null}
      </section>
    </SchoolFrame>
  );
}
