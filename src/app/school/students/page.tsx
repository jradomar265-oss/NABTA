import Link from "next/link";

import { addSchoolStudent, endSchoolEnrollment, enrollSchoolStudent } from "@/app/actions/school-students";
import { buttonClasses, EmptyState } from "@/components/ui";
import { ListSearch, matches, paginate, Pager } from "@/features/schools/list-tools";
import { NoSchool, SchoolFrame } from "@/features/schools/school-frame";
import { schoolPeople } from "@/i18n/messages/school-people";
import { getI18n } from "@/i18n/server";
import { loadSchool } from "@/lib/schools/load";

type SearchParams = Promise<{ school?: string; notice?: string; error?: string; q?: string; class?: string; page?: string }>;
type StudentRow = { user_id: string; display_name: string; membership_status: string; enrollment_count: number; class_names: string | null };
type Enrollment = { id: string; student_id: string; classroom_id: string };

const DISCLOSURE = "inline-flex min-h-11 cursor-pointer list-none items-center gap-2 text-sm font-medium text-plant-700 underline-offset-4 hover:underline [&::-webkit-details-marker]:hidden";

export default async function SchoolStudentsPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const loaded = await loadSchool(params.school);
  if (!loaded?.context) return <NoSchool />;
  const { supabase, context } = loaded;
  const { m, fmt } = await getI18n(schoolPeople);
  const t = m.students;
  const statusLabel = (status: string) => (m.labels.status as Record<string, string>)[status] ?? status;

  const [{ data: studentRows }, { data: classroomRows }, { data: enrollmentRows }] = await Promise.all([
    supabase.rpc("list_school_students", { p_school_id: context.school.id }),
    supabase.from("classrooms").select("id, name").eq("school_id", context.school.id).is("archived_at", null).order("name"),
    supabase.from("school_enrollments").select("id, student_id, classroom_id").eq("school_id", context.school.id).eq("status", "active"),
  ]);
  const classrooms = (classroomRows ?? []) as { id: string; name: string }[];
  const classNames = new Map(classrooms.map((classroom) => [classroom.id, classroom.name]));
  const byStudent = new Map<string, Enrollment[]>();
  for (const enrollment of (enrollmentRows ?? []) as Enrollment[]) {
    if (!classNames.has(enrollment.classroom_id)) continue;
    byStudent.set(enrollment.student_id, [...(byStudent.get(enrollment.student_id) ?? []), enrollment]);
  }

  const inClass = (id: string) => {
    if (!params.class) return true;
    const enrolled = byStudent.get(id) ?? [];
    return params.class === "none" ? enrolled.length === 0 : enrolled.some((enrollment) => enrollment.classroom_id === params.class);
  };
  const found = ((studentRows ?? []) as StudentRow[]).filter((student) => matches(params.q, student.display_name) && inClass(student.user_id));
  const list = paginate(found, params.page);
  const searching = Boolean(params.q || params.class);

  return (
    <SchoolFrame
      action={context.canManage ? <Link className={buttonClasses("primary")} href={`/school/invitations?school=${context.school.id}`}>{t.invite}</Link> : null}
      context={context}
      error={params.error}
      notice={params.notice}
      title={t.title}
    >
      <section className="rounded-xl border border-line bg-surface p-5 sm:p-6">
        <ListSearch
          filter={{ name: "class", label: t.class, value: params.class ?? "", options: [{ value: "", label: t.allClasses }, { value: "none", label: t.noClass }, ...classrooms.map((classroom) => ({ value: classroom.id, label: classroom.name }))] }}
          label={t.searchByName}
          query={params.q ?? ""}
          schoolId={context.school.id}
        />
        <p aria-live="polite" className="mt-4 text-sm text-ink-muted">{fmt.plural(t.count, found.length)}</p>
        {list.rows.length ? (
          <ul className="divide-y divide-line">
            {list.rows.map((student) => {
              const enrolled = byStudent.get(student.user_id) ?? [];
              const open = classrooms.filter((classroom) => !enrolled.some((enrollment) => enrollment.classroom_id === classroom.id));
              return (
                <li className="py-4" key={student.user_id}>
                  <Link className="group flex min-h-11 items-center justify-between gap-4" href={`/school/students/${student.user_id}?school=${context.school.id}`}>
                    <span className="min-w-0">
                      <span className="block text-lg font-medium text-ink group-hover:underline">{student.display_name || t.unnamed}</span>
                      <span className="block text-sm text-ink-muted">{student.class_names || t.notInClass}{student.membership_status === "active" ? "" : fmt.fill(t.statusSuffix, { status: statusLabel(student.membership_status) })}</span>
                    </span>
                    <span className="shrink-0 text-sm font-medium text-plant-700">{t.viewRecord}</span>
                  </Link>
                  {context.canManage ? (
                    <details>
                      <summary className={DISCLOSURE}>{t.manageClasses}</summary>
                      <div className="mt-2 space-y-4 rounded-lg bg-canvas p-4 sm:p-5">
                        {enrolled.map((enrollment) => (
                          <form action={endSchoolEnrollment} className="flex flex-wrap items-center justify-between gap-2 text-sm text-ink" key={enrollment.id}>
                            {classNames.get(enrollment.classroom_id)}
                            <input name="schoolId" type="hidden" value={context.school.id} />
                            <input name="enrollmentId" type="hidden" value={enrollment.id} />
                            <button className={buttonClasses("secondary")} type="submit">{t.removeFromClass}</button>
                          </form>
                        ))}
                        {open.length > 0 ? (
                          <form action={enrollSchoolStudent} className="flex flex-wrap items-end gap-3">
                            <input name="schoolId" type="hidden" value={context.school.id} />
                            <input name="studentId" type="hidden" value={student.user_id} />
                            <label className="min-w-0 flex-1 basis-48 text-sm text-ink-soft">{t.addTo}
                              <select className="nb-input mt-1 font-normal" name="classroomId" required>
                                {open.map((classroom) => <option key={classroom.id} value={classroom.id}>{classroom.name}</option>)}
                              </select>
                            </label>
                            <button className={buttonClasses("primary")} type="submit">{t.addToClass}</button>
                          </form>
                        ) : <p className="text-sm text-ink-muted">{classrooms.length ? t.inEveryClass : t.createClassFirst}</p>}
                      </div>
                    </details>
                  ) : null}
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyState
            className="mt-4"
            description={searching ? t.tryAnother : t.inviteNote}
            icon="profile"
            title={searching ? t.noMatch : t.none}
          />
        )}
        <Pager page={list.page} pages={list.pages} params={{ school: context.school.id, q: params.q, class: params.class }} />
      </section>

      {context.canManage ? (
        <details className="rounded-xl border border-line bg-surface px-5 sm:px-6">
          <summary className="flex min-h-14 cursor-pointer items-center text-sm font-medium text-ink">{t.addById}</summary>
          <form action={addSchoolStudent} className="flex flex-wrap items-end gap-3 pb-5">
            <input name="schoolId" type="hidden" value={context.school.id} />
            <label className="min-w-0 flex-1 basis-64 text-sm text-ink-soft">{t.accountId}<input className="nb-input mt-1 font-normal" dir="ltr" name="userId" required /></label>
            <button className={buttonClasses("secondary")} type="submit">{t.addStudent}</button>
          </form>
        </details>
      ) : null}
    </SchoolFrame>
  );
}
