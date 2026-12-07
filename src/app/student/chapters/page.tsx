import Link from "next/link";
import { redirect } from "next/navigation";

import { requireRole } from "@/lib/auth/require-role";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { Icon } from "@/components/icons";
import { getI18n } from "@/i18n/server";
import { studentChapters } from "@/i18n/messages/student-chapters";

type Chapter = { id: string; title: string; description: string; xp_target: number; position: number };
type LessonLink = { chapter_id: string; lesson_id: string; position: number; lessons: { id: string; title: string } | { id: string; title: string }[] | null };
type Assignment = { id: string; lesson_id: string; classrooms: { name: string } | { name: string }[] | null; lessons: { title: string } | { title: string }[] | null };

const CHAPTER_TONES = ["bg-forest-700 text-white", "bg-lime-500 text-charcoal", "bg-gold-300 text-charcoal", "bg-turquoise-50 text-charcoal"];

function one<T>(value: T | T[] | null): T | null {
  return Array.isArray(value) ? value[0] ?? null : value;
}

export default async function StudentChaptersPage() {
  const profile = await requireRole("student");
  const { m, fmt } = await getI18n(studentChapters);
  const supabase = await createSupabaseServerClient();
  if (!supabase) redirect("/login");

  const [{ data: chapterRows }, { data: linkRows }, { data: assignmentRows }, { data: progressRows }, { data: studentRow }] = await Promise.all([
    supabase.from("chapters").select("id,title,description,xp_target,position").order("position").order("created_at"),
    supabase.from("chapter_lessons").select("chapter_id,lesson_id,position,lessons(id,title)").order("position").order("created_at"),
    supabase.from("lesson_assignments").select("id,lesson_id,classrooms(name),lessons(title)"),
    supabase.from("lesson_study_progress").select("assignment_id").eq("student_id", profile.id),
    supabase.from("profiles").select("xp").eq("id", profile.id).maybeSingle(),
  ]);
  const totalXp = Number((studentRow as { xp?: number } | null)?.xp ?? 0);
  const chapters = (chapterRows ?? []) as Chapter[];
  const links = (linkRows ?? []) as LessonLink[];
  const assignments = (assignmentRows ?? []) as Assignment[];
  const studied = new Set(((progressRows ?? []) as { assignment_id: string }[]).map((row) => row.assignment_id));
  const assignmentByLesson = new Map<string, Assignment>();
  for (const assignment of assignments) {
    if (!assignmentByLesson.has(assignment.lesson_id)) assignmentByLesson.set(assignment.lesson_id, assignment);
  }
  const linkedLessonIds = new Set(links.map((link) => link.lesson_id));
  const uncategorized = assignments.filter((assignment) => !linkedLessonIds.has(assignment.lesson_id));

  return (
    <section>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="s-title">{m.title}</h1>
          <p className="mt-2 text-base text-ink-muted">{m.intro}</p>
        </div>
        <span className="rounded-full bg-gold-300 px-4 py-2 text-sm font-semibold text-charcoal">{fmt.fill(m.xp, { xp: fmt.number(totalXp) })}</span>
      </div>

      {chapters.length === 0 ? (
        <div className="nb-card mt-6 p-6 text-center">
          <span className="mx-auto grid size-12 place-items-center rounded-full bg-lime-100 text-forest-800"><Icon name="book" size={24} /></span>
          <p className="mt-3 text-lg font-semibold">{m.emptyTitle}</p>
          <p className="mx-auto mt-1 max-w-lg text-sm leading-6 text-ink-muted">{m.emptyBody}</p>
          <Link className="mt-4 inline-flex min-h-11 items-center rounded-full bg-forest-800 px-5 text-sm font-semibold text-white" href="/student#lessons">{m.seeLessons}</Link>
        </div>
      ) : (
        <div className="mt-6 space-y-5">
          {chapters.map((chapter, chapterIndex) => {
            const chapterLinks = links.filter((link) => link.chapter_id === chapter.id);
            const done = chapterLinks.filter((link) => {
              const assignment = assignmentByLesson.get(link.lesson_id);
              return assignment ? studied.has(assignment.id) : false;
            }).length;
            return (
              <article className="grid overflow-hidden rounded-xl border border-line bg-surface lg:grid-cols-[20rem_minmax(0,1fr)]" key={chapter.id}>
                <div className={`flex flex-col p-5 sm:p-6 ${CHAPTER_TONES[chapterIndex % CHAPTER_TONES.length]}`}>
                  <p className="text-sm">{fmt.fill(m.chapterN, { n: fmt.number(chapterIndex + 1) })}</p>
                  <h2 className="mt-1 text-balance text-2xl font-semibold leading-tight">{chapter.title}</h2>
                  {chapter.description ? <p className="mt-2 text-sm leading-6">{chapter.description}</p> : null}
                  <div className="mt-auto pt-6">
                    <div aria-hidden="true" className="flex gap-1.5">
                      {chapterLinks.map((link, index) => <span className={`h-2.5 flex-1 rounded-full ${index < done ? "bg-current" : "bg-current opacity-25"}`} key={link.lesson_id} />)}
                    </div>
                    <p className="mt-2 flex justify-between gap-3 text-sm"><span>{fmt.plural(m.studiedOf, chapterLinks.length, { done: fmt.number(done) })}</span><span>{fmt.fill(m.goal, { xp: fmt.number(chapter.xp_target) })}</span></p>
                  </div>
                </div>
                {chapterLinks.length === 0 ? (
                  <p className="px-5 py-4 text-sm text-ink-muted">{m.noLessons}</p>
                ) : (
                  <ul className="divide-y divide-line">
                    {chapterLinks.map((link) => {
                      const lesson = one(link.lessons);
                      const assignment = assignmentByLesson.get(link.lesson_id);
                      const isDone = assignment ? studied.has(assignment.id) : false;
                      const classroom = assignment ? one(assignment.classrooms) : null;
                      return (
                        <li key={link.lesson_id}>
                          {assignment ? (
                            <Link className="flex min-h-20 items-center gap-4 px-5 py-3 hover:bg-mint-50" href={`/student/quest/${assignment.id}`}>
                              <span className={`grid size-11 shrink-0 place-items-center rounded-full ${isDone ? "bg-lime-500 text-forest-700" : "bg-gold-300 text-charcoal"}`}><Icon name={isDone ? "check" : "book"} size={20} /></span>
                              <span className="min-w-0 flex-1">
                                <span className="block text-base font-medium text-ink">{lesson?.title ?? m.fallbackLesson}</span>
                                <span className="block text-sm text-ink-muted">{fmt.fill(m.row, { classroom: classroom?.name ?? m.fallbackAssigned, status: isDone ? m.studied : m.notStudied })}</span>
                              </span>
                              <Icon className="shrink-0 text-ink-muted" data-dir="" name="chevron-right" size={20} />
                            </Link>
                          ) : (
                            <div className="flex min-h-20 items-center gap-4 px-5 py-3">
                              <span className="grid size-11 shrink-0 place-items-center rounded-full bg-mint-100 text-ink-muted"><Icon name="lock" size={20} /></span>
                              <span className="min-w-0 flex-1">
                                <span className="block text-base font-medium text-ink">{lesson?.title ?? m.fallbackLesson}</span>
                                <span className="block text-sm text-ink-muted">{m.notAssigned}</span>
                              </span>
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </article>
            );
          })}
        </div>
      )}

      {uncategorized.length > 0 ? (
        <section className="mt-8">
          <h2 className="text-lg font-semibold">{m.moreTitle}</h2>
          <p className="mt-1 text-sm text-ink-muted">{m.moreBody}</p>
          <ul className="mt-3 space-y-2">
            {uncategorized.map((assignment) => {
              const lesson = one(assignment.lessons);
              return (
                <li className="s-tile flex items-center gap-3 p-3" key={assignment.id}>
                  <span className="grid size-10 place-items-center rounded-full bg-turquoise-50 text-forest-800"><Icon name="book" size={20} /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold">{lesson?.title ?? m.fallbackLesson}</span>
                    <span className="block text-xs text-ink-muted">{fmt.fill(m.moreRow, { classroom: one(assignment.classrooms)?.name ?? m.fallbackClass, status: studied.has(assignment.id) ? m.moreStudied : m.moreReady })}</span>
                  </span>
                  <Link className="grid size-11 shrink-0 place-items-center rounded-full border border-line-strong text-ink-soft" href={`/student/quest/${assignment.id}`} aria-label={m.openLesson}><Icon data-dir="" name="chevron-right" size={16} /></Link>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
    </section>
  );
}
