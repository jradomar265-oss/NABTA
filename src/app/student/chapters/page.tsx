import Link from "next/link";
import { redirect } from "next/navigation";

import { requireRole } from "@/lib/auth/require-role";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { Icon } from "@/components/icons";

type Chapter = { id: string; title: string; description: string; xp_target: number; position: number };
type LessonLink = { chapter_id: string; lesson_id: string; position: number; lessons: { id: string; title: string } | { id: string; title: string }[] | null };
type Assignment = { id: string; lesson_id: string; classrooms: { name: string } | { name: string }[] | null; lessons: { title: string } | { title: string }[] | null };

function one<T>(value: T | T[] | null): T | null {
  return Array.isArray(value) ? value[0] ?? null : value;
}

export default async function StudentChaptersPage() {
  const profile = await requireRole("student");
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
      <p className="text-xs font-bold uppercase tracking-[0.16em] text-forest-700">Your learning path</p>
      <div className="mt-1 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-extrabold tracking-[-0.04em]">Chapters</h1>
          <p className="mt-1 text-sm leading-6 text-ink-muted">Move through each chapter one lesson at a time. Your progress and XP are kept across every class.</p>
        </div>
        <span className="rounded-full bg-lime-soft px-3 py-1.5 text-xs font-extrabold text-forest-800">{totalXp} XP total</span>
      </div>

      {chapters.length === 0 ? (
        <div className="nb-card mt-6 p-6 text-center">
          <span className="mx-auto grid size-12 place-items-center rounded-full bg-lime-soft text-forest-800"><Icon name="book" size={22} /></span>
          <p className="mt-3 text-lg font-extrabold">Chapters are coming together</p>
          <p className="mx-auto mt-1 max-w-lg text-sm leading-6 text-ink-muted">Your teacher has not organized lessons into chapters yet. All assigned lessons are still available from your dashboard.</p>
          <Link className="mt-4 inline-flex min-h-11 items-center rounded-full bg-forest-800 px-5 text-sm font-bold text-white" href="/student#lessons">See assigned lessons</Link>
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
              <article className="nb-card overflow-hidden" key={chapter.id}>
                <div className="border-b border-line bg-lime-soft/60 px-5 py-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-forest-700">Chapter {chapterIndex + 1}</span>
                    <span className="text-[11px] font-bold text-ink-muted">{done}/{chapterLinks.length} studied · {chapter.xp_target} XP target</span>
                  </div>
                  <h2 className="mt-1 text-xl font-extrabold tracking-[-0.02em]">{chapter.title}</h2>
                  {chapter.description ? <p className="mt-1 text-sm leading-6 text-ink-muted">{chapter.description}</p> : null}
                </div>
                {chapterLinks.length === 0 ? (
                  <p className="px-5 py-4 text-sm text-ink-muted">This chapter has no lessons yet.</p>
                ) : (
                  <ul className="divide-y divide-line">
                    {chapterLinks.map((link) => {
                      const lesson = one(link.lessons);
                      const assignment = assignmentByLesson.get(link.lesson_id);
                      const isDone = assignment ? studied.has(assignment.id) : false;
                      const classroom = assignment ? one(assignment.classrooms) : null;
                      return (
                        <li className="flex items-center gap-3 px-5 py-3" key={link.lesson_id}>
                          <span className={isDone ? "grid size-9 shrink-0 place-items-center rounded-full bg-lime-soft text-forest-800" : "grid size-9 shrink-0 place-items-center rounded-full bg-surface-muted text-ink-muted"}>
                            <Icon name={isDone ? "check" : "book"} size={17} />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-bold">{lesson?.title ?? "Lesson"}</span>
                            <span className="block text-[11px] text-ink-muted">{classroom?.name ?? "Assigned lesson"} · {isDone ? "Studied" : "Ready to study"}</span>
                          </span>
                          {assignment ? (
                            <Link aria-label={`Open ${lesson?.title ?? "lesson"}`} className="grid size-9 place-items-center rounded-full border border-line-strong text-ink-soft" href={`/student/quest/${assignment.id}`}>
                              <Icon name="chevron-right" size={17} />
                            </Link>
                          ) : <span className="text-[11px] text-ink-muted">Not assigned</span>}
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
          <h2 className="text-lg font-extrabold">More lessons</h2>
          <p className="mt-1 text-sm text-ink-muted">Assigned lessons that are not in a chapter yet.</p>
          <ul className="mt-3 space-y-2">
            {uncategorized.map((assignment) => {
              const lesson = one(assignment.lessons);
              return (
                <li className="s-tile flex items-center gap-3 p-3" key={assignment.id}>
                  <span className="grid size-10 place-items-center rounded-xl bg-sky text-forest-800"><Icon name="book" size={18} /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold">{lesson?.title ?? "Lesson"}</span>
                    <span className="block text-[11px] text-ink-muted">{one(assignment.classrooms)?.name ?? "Class"} · {studied.has(assignment.id) ? "Studied" : "Ready to study"}</span>
                  </span>
                  <Link className="grid size-9 place-items-center rounded-full border border-line-strong text-ink-soft" href={`/student/quest/${assignment.id}`} aria-label="Open lesson"><Icon name="chevron-right" size={17} /></Link>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
    </section>
  );
}
