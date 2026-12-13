import { LocalDateTimeInput } from "@/components/ui/local-datetime-input";
import { archiveSchoolAssignment, createSchoolAssignment } from "@/app/actions/school-operations";
import { NoSchool, SchoolFrame } from "@/features/schools/school-frame";
import { schoolPeople } from "@/i18n/messages/school-people";
import { getI18n } from "@/i18n/server";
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
  await requireRole("school");
  const params = await searchParams;
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = supabase ? await supabase.auth.getUser() : { data: { user: null } };
  const context = user && supabase ? await resolveSchoolContext(supabase, user.id, params.school) : null;
  if (!context) return <NoSchool />;
  const { m, fmt } = await getI18n(schoolPeople);
  const t = m.assignments;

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
    <SchoolFrame context={context} error={params.error} notice={params.notice} title={t.title}>

      <section className="rounded-xl border border-line bg-surface p-5 sm:p-6">
        <h2 className="text-lg font-semibold text-ink">{t.assigned}</h2>
        {assignments?.length ? (
          <ul className="mt-4 divide-y divide-line">
            {(assignments as Assignment[]).map((assignment) => (
              <li key={assignment.assignment_id} className="flex flex-wrap items-start justify-between gap-3 py-4">
                <div>
                  <p className="font-medium text-ink">{fmt.fill(t.lessonToClass, { lesson: assignment.lesson_title, className: assignment.class_name })}</p>
                  <p className="text-xs text-ink-muted">{assignment.due_at ? fmt.fill(t.due, { date: fmt.date(assignment.due_at) }) : t.noDue}{assignment.archived_at ? t.archivedSuffix : ""}</p>
                  {assignment.instructions ? <p className="mt-1 max-w-2xl text-sm text-ink-soft">{assignment.instructions}</p> : null}
                </div>
                {!assignment.archived_at && assignment.can_archive ? (
                  <form action={archiveSchoolAssignment}>
                    <input type="hidden" name="schoolId" value={context.school.id} />
                    <input type="hidden" name="assignmentId" value={assignment.assignment_id} />
                    <button type="submit" className="press inline-flex min-h-11 items-center justify-center rounded-full border border-line-strong bg-surface px-5 text-sm font-medium text-ink hover:bg-mint-50">{t.archive}</button>
                  </form>
                ) : null}
              </li>
            ))}
          </ul>
        ) : <p className="mt-3 text-sm text-ink-soft">{t.none}</p>}
      </section>

      <section className="rounded-xl border border-line bg-surface p-5 sm:p-6">
        <h2 className="text-lg font-semibold text-ink">{t.assignTitle}</h2>
        {!classrooms?.length ? <p className="mt-2 text-sm text-ink-soft">{t.needClass}</p> : null}
        {!lessons?.length ? <p className="mt-2 text-sm text-ink-soft">{t.needLesson}</p> : null}
        {classrooms?.length && lessons?.length ? (
          <form action={createSchoolAssignment} className="mt-4 grid gap-3 sm:grid-cols-2">
            <input type="hidden" name="schoolId" value={context.school.id} />
            <label className="grid gap-1.5 text-sm font-medium text-ink-soft">{t.class}
              <select name="classroomId" required className="nb-input font-normal">
                {(classrooms as Classroom[]).map((classroom) => <option key={classroom.id} value={classroom.id}>{classroom.name}</option>)}
              </select>
            </label>
            <label className="grid gap-1.5 text-sm font-medium text-ink-soft">{t.lesson}
              <select name="lessonId" required className="nb-input font-normal">
                {(lessons as Lesson[]).map((lesson) => <option key={lesson.id} value={lesson.id}>{lesson.title}</option>)}
              </select>
            </label>
            <label className="grid gap-1.5 text-sm font-medium text-ink-soft">{t.availableFrom}
              <LocalDateTimeInput name="availableFrom" className="nb-input font-normal" />
            </label>
            <label className="grid gap-1.5 text-sm font-medium text-ink-soft">{t.dueLabel}
              <LocalDateTimeInput name="dueAt" className="nb-input font-normal" />
            </label>
            <label className="grid gap-1.5 text-sm font-medium text-ink-soft sm:col-span-2">{t.instructions}
              <textarea name="instructions" rows={3} maxLength={2000} className="rounded-xl border border-line-strong bg-surface px-3 py-2" />
            </label>
            <button type="submit" className="press inline-flex min-h-11 items-center justify-center rounded-full bg-plant-600 px-5 text-sm font-semibold text-white hover:bg-plant-700 sm:col-span-2 sm:justify-self-start">{t.assign}</button>
          </form>
        ) : null}
      </section>
    </SchoolFrame>
  );
}
