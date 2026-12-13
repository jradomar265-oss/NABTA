import Link from "next/link";
import { redirect } from "next/navigation";

import { askCompanion } from "@/app/actions/companion";
import { requireRole } from "@/lib/auth/require-role";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { Icon } from "@/components/icons";
import { StudyBuddyComposer } from "@/features/learning-path/components/study-buddy-composer";
import { getI18n } from "@/i18n/server";
import { studentBuddy } from "@/i18n/messages/student-buddy";

type AssignmentRow = {
  id: string;
  lessons: { title: string } | { title: string }[] | null;
  classrooms: { name: string } | { name: string }[] | null;
};

type MessageRow = {
  assignment_id: string;
  question: string;
  answer: string;
  refused: boolean;
  created_at: string;
};

type SearchParams = Promise<{ askError?: string }>;

function first<T>(value: T | T[] | null): T | null {
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

export default async function StudyBuddyPage({ searchParams }: { searchParams: SearchParams }) {
  await requireRole("student");
  const query = await searchParams;
  const { m, fmt } = await getI18n(studentBuddy);
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = supabase ? await supabase.auth.getUser() : { data: { user: null } };
  const { data: student } = user && supabase
    ? await supabase.from("profiles").select("onboarding_completed").eq("id", user.id).maybeSingle()
    : { data: null };
  if (student && !student.onboarding_completed) redirect("/student");

  const { data: assignmentRows } = user && supabase
    ? await supabase
      .from("lesson_assignments")
      .select("id, lessons(title), classrooms(name)")
      .order("assigned_at", { ascending: true })
    : { data: [] };

  const lessons = ((assignmentRows ?? []) as AssignmentRow[]).map((row) => ({
    id: row.id,
    title: first(row.lessons)?.title ?? m.fallbackLesson,
    classroom: first(row.classrooms)?.name ?? m.fallbackClass,
  }));
  const titleByAssignment = new Map(lessons.map((lesson) => [lesson.id, lesson.title]));

  const { data: messageRows } = user && supabase
    ? await supabase
      .from("companion_messages")
      .select("assignment_id, question, answer, refused, created_at")
      .eq("student_id", user.id)
      .order("created_at", { ascending: false })
      .limit(8)
    : { data: [] };
  const messages = ((messageRows ?? []) as MessageRow[]).reverse();

  return (
    <section className="mx-auto max-w-3xl">
      <div className="flex items-center gap-4">
        <span aria-hidden="true" className="grid size-16 shrink-0 place-items-center rounded-full bg-lime-500 text-forest-700"><Icon name="bot" size={28} /></span>
        <div>
          <h1 className="s-title">{m.title}</h1>
          <p className="mt-1 text-sm text-ink-muted">{m.intro}</p>
        </div>
      </div>

      {query.askError ? <p className="mt-5 rounded-lg bg-gold-50 px-4 py-3 text-sm text-gold-700" role="alert">{query.askError}</p> : null}

      {messages.length > 0 ? (
        <ol className="mt-6 space-y-4" id="study-buddy-history">
          {messages.map((message) => (
            <li className="space-y-2" key={`${message.created_at}-${message.question}`}>
              <p className="ms-auto w-fit max-w-[85%] rounded-xl rounded-ee-sm bg-forest-700 px-4 py-3 text-base text-white">{message.question}</p>
              <div className="w-fit max-w-[85%] rounded-xl rounded-es-sm border border-line bg-surface px-4 py-3">
                <p className="text-xs text-ink-muted">{message.refused ? fmt.fill(m.outsideLesson, { lesson: titleByAssignment.get(message.assignment_id) ?? m.fallbackLesson }) : titleByAssignment.get(message.assignment_id) ?? m.fallbackLesson}</p>
                <p className="mt-1 whitespace-pre-wrap text-base leading-7 text-ink">{message.answer}</p>
              </div>
            </li>
          ))}
        </ol>
      ) : null}

      <div className="mt-6">
        {lessons.length > 0 ? (
          <StudyBuddyComposer key={messages.at(-1)?.created_at ?? "none"} action={askCompanion} defaultAssignmentId={lessons[0].id} lessons={lessons} />
        ) : (
          <p className="rounded-xl border border-line bg-surface p-5 text-sm text-ink-muted">{m.noLessons}</p>
        )}
      </div>

      {lessons.length > 0 ? (
        <>
          <h2 className="mt-6 text-sm font-medium text-ink-soft">{m.askInside}</h2>
          <div className="mt-2 flex flex-wrap gap-2">
            {lessons.slice(0, 6).map((lesson) => (
              <Link className="press inline-flex min-h-11 items-center rounded-full border border-line-strong bg-surface px-4 text-sm text-ink" href={`/student/quest/${lesson.id}#ask`} key={lesson.id}>{lesson.title}</Link>
            ))}
          </div>
        </>
      ) : null}
    </section>
  );
}
