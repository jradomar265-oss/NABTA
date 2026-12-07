import Link from "next/link";

import { archiveSchoolClass, changeClassTeacher, createSchoolClass, updateSchoolClass } from "@/app/actions/school-operations";
import { Badge, buttonClasses, EmptyState } from "@/components/ui";
import { ListSearch, matches, paginate, Pager } from "@/features/schools/list-tools";
import { NoSchool, SchoolFrame } from "@/features/schools/school-frame";
import { schoolPeople } from "@/i18n/messages/school-people";
import { getI18n } from "@/i18n/server";
import { loadSchool } from "@/lib/schools/load";

type SearchParams = Promise<{ school?: string; notice?: string; error?: string; q?: string; show?: string; page?: string }>;
type Classroom = {
  id: string;
  name: string;
  teacher_id: string;
  grade_level: number | null;
  subject: string | null;
  description: string | null;
  archived_at: string | null;
};
type TeacherOption = { user_id: string; display_name: string; status: string; school_role: string };

const DISCLOSURE = "inline-flex min-h-11 cursor-pointer list-none items-center gap-2 text-sm font-medium text-plant-700 underline-offset-4 hover:underline [&::-webkit-details-marker]:hidden";

export default async function SchoolClassesPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const loaded = await loadSchool(params.school);
  if (!loaded?.context) return <NoSchool />;
  const { supabase, context, userId } = loaded;
  const { m, fmt } = await getI18n(schoolPeople);
  const t = m.classes;

  const [{ data: classroomRows }, { data: sharedRows }, { data: teacherRows }] = await Promise.all([
    supabase
      .from("classrooms")
      .select("id, name, teacher_id, grade_level, subject, description, archived_at")
      .eq("school_id", context.school.id)
      .order("name"),
    supabase.from("school_class_teachers").select("classroom_id, user_id"),
    context.canManage ? supabase.rpc("list_school_teachers", { p_school_id: context.school.id }) : Promise.resolve({ data: [] }),
  ]);
  const classrooms = (classroomRows ?? []) as Classroom[];
  const shared = (sharedRows ?? []) as { classroom_id: string; user_id: string }[];
  // Only teacher accounts lead or teach classes; Owners and Admins manage the school.
  const teachers = ((teacherRows ?? []) as TeacherOption[]).filter((teacher) => teacher.status === "active" && teacher.school_role === "teacher");
  const nameOf = (id: string) => (id === userId ? m.you : ((teacherRows ?? []) as TeacherOption[]).find((teacher) => teacher.user_id === id)?.display_name ?? t.noActiveTeacher);

  const archived = params.show === "archived";
  const found = classrooms.filter((room) => Boolean(room.archived_at) === archived && matches(params.q, room.name, room.subject, context.canManage ? nameOf(room.teacher_id) : null));
  const list = paginate(found, params.page);

  return (
    <SchoolFrame context={context} error={params.error} notice={params.notice} title={t.title}>
      <section className="rounded-xl border border-line bg-surface p-5 sm:p-6">
        <ListSearch
          filter={{ name: "show", label: t.show, value: archived ? "archived" : "open", options: [{ value: "open", label: t.open }, { value: "archived", label: t.archived }] }}
          label={context.canManage ? t.searchManager : t.searchTeacher}
          query={params.q ?? ""}
          schoolId={context.school.id}
        />
        {list.rows.length ? (
          <ul className="mt-4 divide-y divide-line">
            {list.rows.map((classroom) => {
              const colleagues = shared.filter((row) => row.classroom_id === classroom.id).map((row) => row.user_id);
              const leads = classroom.teacher_id === userId;
              const teaches = leads || colleagues.includes(userId);
              const free = teachers.filter((teacher) => teacher.user_id !== classroom.teacher_id && !colleagues.includes(teacher.user_id));
              return (
                <li className="py-5" key={classroom.id}>
                  <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-2 text-lg font-medium text-ink">
                        {classroom.name}
                        {classroom.archived_at ? <Badge>{t.archivedBadge}</Badge> : null}
                      </p>
                      <p className="mt-0.5 text-sm text-ink-muted">
                        {[classroom.grade_level ? fmt.fill(t.grade, { n: fmt.number(classroom.grade_level) }) : null, classroom.subject].filter(Boolean).join(m.nameSeparator) || t.noGradeSubject}
                      </p>
                      {context.canManage || leads ? (
                        <p className="mt-0.5 text-sm text-ink-soft">
                          {context.canManage && colleagues.length > 0
                            ? fmt.fill(t.ledByWith, { name: nameOf(classroom.teacher_id), others: colleagues.map(nameOf).join(m.nameSeparator) })
                            : fmt.fill(t.ledBy, { name: nameOf(classroom.teacher_id) })}
                        </p>
                      ) : null}
                      {classroom.description ? <p className="mt-1 max-w-2xl text-sm leading-6 text-ink-soft">{classroom.description}</p> : null}
                    </div>
                    {teaches ? <Link className={buttonClasses("secondary")} href={`/teacher/classrooms/${classroom.id}`}>{t.openClass}</Link> : null}
                  </div>

                  {context.canManage && !classroom.archived_at ? (
                    <details>
                      <summary className={DISCLOSURE}>{t.teachersInClass}</summary>
                      <div className="mt-2 space-y-4 rounded-lg bg-canvas p-4 sm:p-5">
                        <p className="text-sm text-ink-muted">{t.colleaguesNote}</p>
                        {colleagues.map((colleague) => (
                          <form action={changeClassTeacher} className="flex flex-wrap items-center justify-between gap-2 text-sm text-ink" key={colleague}>
                            <input name="schoolId" type="hidden" value={context.school.id} />
                            <input name="classroomId" type="hidden" value={classroom.id} />
                            <input name="userId" type="hidden" value={colleague} />
                            {nameOf(colleague)}
                            <button className={buttonClasses("secondary")} name="change" type="submit" value="remove">{t.remove}</button>
                          </form>
                        ))}
                        {free.length > 0 ? (
                          <form action={changeClassTeacher} className="flex flex-wrap items-end gap-3">
                            <input name="schoolId" type="hidden" value={context.school.id} />
                            <input name="classroomId" type="hidden" value={classroom.id} />
                            <label className="min-w-0 flex-1 basis-48 text-sm text-ink-soft">
                              {t.addTeacher}
                              <select className="nb-input mt-1 font-normal" name="userId" required>
                                {free.map((teacher) => <option key={teacher.user_id} value={teacher.user_id}>{teacher.display_name || m.unnamedAccount}</option>)}
                              </select>
                            </label>
                            <button className={buttonClasses("primary")} name="change" type="submit" value="add">{t.addToClass}</button>
                          </form>
                        ) : <p className="text-sm text-ink-muted">{t.everyTeacherIn}</p>}
                      </div>
                    </details>
                  ) : null}

                  {context.canManage || leads ? (
                    <details>
                      <summary className={DISCLOSURE}>{t.edit}</summary>
                      <div className="mt-2 rounded-lg bg-canvas p-4 sm:p-5">
                        <form action={updateSchoolClass} className="grid gap-4 sm:grid-cols-2">
                          <input name="schoolId" type="hidden" value={context.school.id} />
                          <input name="classroomId" type="hidden" value={classroom.id} />
                          <label className="text-sm text-ink-soft">{t.className}<input className="nb-input mt-1 font-normal" defaultValue={classroom.name} maxLength={80} name="name" required /></label>
                          <label className="text-sm text-ink-soft">{t.subject}<input className="nb-input mt-1 font-normal" defaultValue={classroom.subject ?? ""} maxLength={80} name="subject" /></label>
                          <label className="text-sm text-ink-soft">{t.gradeLabel}<input className="nb-input mt-1 font-normal" defaultValue={classroom.grade_level ?? ""} max={12} min={1} name="gradeLevel" type="number" /></label>
                          {context.canManage ? (
                            <label className="text-sm text-ink-soft">{t.leadTeacher}
                              <select className="nb-input mt-1 font-normal" defaultValue={teachers.some((teacher) => teacher.user_id === classroom.teacher_id) ? classroom.teacher_id : ""} name="teacherId" required>
                                <option disabled value="">{t.chooseTeacher}</option>
                                {teachers.map((teacher) => <option key={teacher.user_id} value={teacher.user_id}>{teacher.display_name || m.unnamedAccount}</option>)}
                              </select>
                            </label>
                          ) : <input name="teacherId" type="hidden" value={classroom.teacher_id} />}
                          <label className="text-sm text-ink-soft sm:col-span-2">{t.description}<input className="nb-input mt-1 font-normal" defaultValue={classroom.description ?? ""} maxLength={1000} name="description" /></label>
                          <button className={buttonClasses("primary", "md", "sm:justify-self-start")} type="submit">{t.save}</button>
                        </form>
                        <form action={archiveSchoolClass} className="mt-4 border-t border-line pt-4">
                          <input name="schoolId" type="hidden" value={context.school.id} />
                          <input name="classroomId" type="hidden" value={classroom.id} />
                          {classroom.archived_at
                            ? <button className={buttonClasses("secondary")} name="change" type="submit" value="reopen">{t.reopen}</button>
                            : <button className={buttonClasses("secondary")} name="change" type="submit" value="archive">{t.archive}</button>}
                        </form>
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
            description={params.q ? t.tryAnother : archived ? undefined : t.createFirst}
            icon="school"
            title={params.q ? t.noMatch : archived ? t.noArchived : t.none}
          />
        )}
        <Pager page={list.page} pages={list.pages} params={{ school: context.school.id, q: params.q, show: params.show }} />
      </section>

      <section className="rounded-xl border border-line bg-surface p-5 sm:p-6" id="create">
        <h2 className="text-lg font-semibold text-ink">{t.createTitle}</h2>
        <form action={createSchoolClass} className="mt-4 grid gap-4 sm:grid-cols-2">
          <input name="schoolId" type="hidden" value={context.school.id} />
          <label className="text-sm text-ink-soft">{t.className}<input className="nb-input mt-1 font-normal" maxLength={80} name="name" required /></label>
          {context.canManage ? (
            <label className="text-sm text-ink-soft">{t.leadTeacher}
              <select className="nb-input mt-1 font-normal" name="teacherId" required>
                {teachers.map((teacher) => <option key={teacher.user_id} value={teacher.user_id}>{teacher.display_name || m.unnamedAccount}</option>)}
              </select>
            </label>
          ) : <><input name="teacherId" type="hidden" value={userId} /><p className="self-end pb-3 text-sm text-ink-muted">{t.youLead}</p></>}
          <label className="text-sm text-ink-soft">{t.gradeLabel}<input className="nb-input mt-1 font-normal" max={12} min={1} name="gradeLevel" type="number" /></label>
          <label className="text-sm text-ink-soft">{t.subject}<input className="nb-input mt-1 font-normal" maxLength={80} name="subject" /></label>
          <label className="text-sm text-ink-soft sm:col-span-2">{t.description}<textarea className="nb-input mt-1 font-normal" maxLength={1000} name="description" rows={3} /></label>
          <button className={buttonClasses("primary", "md", "sm:justify-self-start")} type="submit">{t.create}</button>
        </form>
      </section>
    </SchoolFrame>
  );
}
