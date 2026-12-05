import { redirect } from "next/navigation";

import { addLessonToChapter, createChapter, deleteChapter, moveChapter, moveLessonToChapter, removeLessonFromChapter, updateChapter } from "@/app/actions/chapters";
import { requireRole } from "@/lib/auth/require-role";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type Chapter = { id: string; title: string; description: string; xp_target: number; position: number };
type Lesson = { id: string; title: string };
type LinkRow = { chapter_id: string; lesson_id: string; position: number; lessons: Lesson | Lesson[] | null };

function one<T>(value: T | T[] | null): T | null {
  return Array.isArray(value) ? value[0] ?? null : value;
}

export default async function TeacherChaptersPage({ searchParams }: { searchParams: Promise<{ notice?: string; error?: string }> }) {
  const params = await searchParams;
  const profile = await requireRole("teacher");
  const supabase = await createSupabaseServerClient();
  if (!supabase) redirect("/login");

  const [{ data: chapterRows }, { data: lessonRows }] = await Promise.all([
    supabase.from("chapters").select("id,title,description,xp_target,position").eq("teacher_id", profile.id).order("position").order("created_at"),
    supabase.from("lessons").select("id,title").eq("teacher_id", profile.id).order("created_at", { ascending: false }),
  ]);
  const chapters = (chapterRows ?? []) as Chapter[];
  const lessons = (lessonRows ?? []) as Lesson[];
  const { data: linkRows } = chapters.length
    ? await supabase.from("chapter_lessons").select("chapter_id,lesson_id,position,lessons(id,title)").in("chapter_id", chapters.map((chapter) => chapter.id)).order("position").order("created_at")
    : { data: [] };
  const links = (linkRows ?? []) as LinkRow[];
  const chapterTitleById = new Map(chapters.map((chapter) => [chapter.id, chapter.title]));
  const chapterByLesson = new Map(links.map((link) => [link.lesson_id, link.chapter_id]));

  return (
    <section>
      <h1 className="text-3xl font-medium leading-tight text-ink sm:text-4xl">Chapters</h1>
      <p className="mt-1 max-w-[62ch] text-base leading-7 text-ink-muted">Put your lessons in the order students should meet them. Their progress stays as it is.</p>

      {params.notice ? <p className="mt-4 rounded-xl bg-lime-100 px-4 py-3 text-sm font-semibold text-forest-800" role="status">{params.notice}</p> : null}
      {params.error ? <p className="mt-4 rounded-xl bg-danger-50 px-4 py-3 text-sm font-semibold text-ink" role="alert">{params.error}</p> : null}

      <form action={createChapter} className="rounded-xl border border-line bg-surface p-5 sm:p-6 mt-6">
        <h2 className="text-lg font-semibold text-ink">New chapter</h2>
        <div className="mt-4 grid gap-4 md:grid-cols-[1fr_10rem]">
          <label className="text-sm text-ink-soft">Title<input className="nb-input mt-1" maxLength={120} name="title" required /></label>
          <label className="text-sm text-ink-soft">XP goal<input className="nb-input mt-1" defaultValue={100} max={500} min={50} name="xpTarget" type="number" /></label>
        </div>
        <label className="mt-4 block text-sm text-ink-soft">Description for students (optional)<textarea className="nb-input mt-1" maxLength={1000} name="description" rows={2} /></label>
        <button className="mt-3 press inline-flex min-h-11 items-center justify-center rounded-full bg-plant-600 px-5 text-sm font-semibold text-white hover:bg-plant-700" type="submit">Create chapter</button>
      </form>

      {chapters.length === 0 ? (
        <div className="rounded-xl border border-line bg-surface p-5 sm:p-6 mt-6">
          <p className="text-base font-semibold">No chapters yet</p>
          <p className="mt-1 text-sm leading-6 text-ink-muted">Create your first chapter, then attach existing lessons. Nothing is deleted or moved automatically.</p>
        </div>
      ) : (
        <div className="mt-6 space-y-4">
          {chapters.map((chapter, index) => {
            const chapterLinks = links.filter((link) => link.chapter_id === chapter.id);
            const available = lessons.filter((lesson) => !chapterByLesson.has(lesson.id));
            const elsewhere = lessons.filter((lesson) => {
              const otherChapter = chapterByLesson.get(lesson.id);
              return Boolean(otherChapter && otherChapter !== chapter.id);
            });
            return (
              <article className="rounded-xl border border-line bg-surface p-5 sm:p-6" key={chapter.id}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-forest-700 px-3 py-1 text-xs font-medium text-white">Chapter {index + 1}</span>
                      <span className="text-xs font-semibold text-ink-muted">{chapter.xp_target} XP goal</span>
                    </div>
                    <h2 className="mt-3 text-2xl font-medium text-ink">{chapter.title}</h2>
                    {chapter.description ? <p className="mt-1 text-sm leading-6 text-ink-muted">{chapter.description}</p> : null}
                    <p className="mt-1 text-sm text-ink-muted">{chapterLinks.length} lesson{chapterLinks.length === 1 ? "" : "s"}</p>
                  </div>
                  <div className="flex gap-1">
                    <form action={moveChapter}>
                      <input name="chapterId" type="hidden" value={chapter.id} />
                      <input name="direction" type="hidden" value="up" />
                      <button aria-label="Move chapter up" className="grid size-11 place-items-center rounded-full border border-line-strong text-ink-soft disabled:opacity-40" disabled={index === 0} type="submit">↑</button>
                    </form>
                    <form action={moveChapter}>
                      <input name="chapterId" type="hidden" value={chapter.id} />
                      <input name="direction" type="hidden" value="down" />
                      <button aria-label="Move chapter down" className="grid size-11 place-items-center rounded-full border border-line-strong text-ink-soft disabled:opacity-40" disabled={index === chapters.length - 1} type="submit">↓</button>
                    </form>
                  </div>
                </div>

                <div className="mt-4 divide-y divide-line border-y border-line">
                  {chapterLinks.length === 0 ? <p className="rounded-xl bg-surface-muted px-3 py-2 text-sm text-ink-muted">No lessons in this chapter yet.</p> : chapterLinks.map((link) => {
                    const lesson = one(link.lessons);
                    return (
                      <div className="flex items-center justify-between gap-3 py-2" key={link.lesson_id}>
                        <span className="min-w-0 text-base text-ink">{lesson?.title ?? "Lesson"}</span>
                        <form action={removeLessonFromChapter}>
                          <input name="chapterId" type="hidden" value={chapter.id} />
                          <input name="lessonId" type="hidden" value={link.lesson_id} />
                          <button className="inline-flex min-h-11 items-center justify-center rounded-full px-2 py-1 text-xs font-semibold text-danger-700 hover:bg-danger-50" type="submit">Remove</button>
                        </form>
                      </div>
                    );
                  })}
                </div>

                {available.length > 0 ? (
                  <form action={addLessonToChapter} className="mt-4 flex flex-col gap-2 sm:flex-row">
                    <input name="chapterId" type="hidden" value={chapter.id} />
                    <select className="nb-input min-h-11 flex-1" name="lessonId" required>
                      <option value="">Add an existing lesson…</option>
                      {available.map((lesson) => <option key={lesson.id} value={lesson.id}>{lesson.title}</option>)}
                    </select>
                    <button className="press inline-flex min-h-11 items-center justify-center rounded-full border border-line-strong bg-surface px-5 text-sm font-medium text-ink hover:bg-mint-50" type="submit">Add lesson</button>
                  </form>
                ) : <p className="mt-4 text-xs text-ink-muted">All available lessons are already organized.</p>}
                {elsewhere.length > 0 ? (
                  <form action={moveLessonToChapter} className="mt-2 flex flex-col gap-2 rounded-xl bg-surface-muted p-3 sm:flex-row sm:items-center">
                    <input name="chapterId" type="hidden" value={chapter.id} />
                    <select className="nb-input min-h-11 flex-1" name="lessonId" required>
                      <option value="">Move a lesson from another chapter…</option>
                      {elsewhere.map((lesson) => <option key={lesson.id} value={lesson.id}>{lesson.title} — {chapterTitleById.get(chapterByLesson.get(lesson.id) ?? "") ?? "another chapter"}</option>)}
                    </select>
                    <button className="press inline-flex min-h-11 items-center justify-center rounded-full border border-line-strong bg-surface px-5 text-sm font-medium text-ink hover:bg-mint-50" type="submit">Move here</button>
                  </form>
                ) : null}

                <details className="mt-4">
                  <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium text-plant-700">Edit chapter</summary>
                  <form action={updateChapter} className="mt-3 grid gap-2 md:grid-cols-[1fr_140px]">
                    <input name="chapterId" type="hidden" value={chapter.id} />
                    <input className="nb-input" defaultValue={chapter.title} maxLength={120} name="title" required />
                    <input className="nb-input" defaultValue={chapter.xp_target} max={500} min={50} name="xpTarget" type="number" aria-label="Chapter XP target" />
                    <textarea className="nb-input md:col-span-2" defaultValue={chapter.description} maxLength={1000} name="description" placeholder="Description" />
                    <button className="press inline-flex min-h-11 items-center justify-center rounded-full bg-plant-600 px-5 text-sm font-semibold text-white hover:bg-plant-700 md:col-span-2" type="submit">Save chapter</button>
                  </form>
                  <form action={deleteChapter} className="mt-3 border-t border-line pt-3">
                    <input name="chapterId" type="hidden" value={chapter.id} />
                    <p className="text-xs text-ink-muted">Deleting a chapter removes its organization links, not its lessons.</p>
                    <button className="mt-2 inline-flex min-h-11 items-center justify-center rounded-full border border-line-strong px-4 py-2 text-xs font-semibold text-danger-700" type="submit">Delete chapter</button>
                  </form>
                </details>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
