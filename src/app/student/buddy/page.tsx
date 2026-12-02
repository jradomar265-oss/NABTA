import Link from "next/link";
import { redirect } from "next/navigation";

import { askCompanion } from "@/app/actions/companion";
import { requireRole } from "@/lib/auth/require-role";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { Icon } from "@/components/icons";
import { StudyBuddyComposer } from "@/features/learning-path/components/study-buddy-composer";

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
  const profile = await requireRole("student");
  const query = await searchParams;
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
    title: first(row.lessons)?.title ?? "Lesson",
    classroom: first(row.classrooms)?.name ?? "Class lesson",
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
    <section>
      <div className="grid grid-cols-[2.75rem_1fr_2.75rem] items-center gap-3">
        <Link aria-label="Back" className="grid size-11 place-items-center rounded-full border border-line bg-white text-ink-soft" href="/student">
          <Icon name="chevron-left" size={20} />
        </Link>
        <h1 className="truncate text-center text-base font-bold tracking-[-0.01em]">Study buddy</h1>
        <span />
      </div>

      <div className="mt-5 flex items-start gap-3 rounded-2xl bg-lime-50 p-4 ring-1 ring-lime-500/25">
        <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-full bg-white text-forest-800 shadow-sm">
          <Icon name="sparkles" size={22} />
        </span>
        <div className="min-w-0">
          <h2 className="text-[1.35rem] font-extrabold leading-tight tracking-[-0.03em]">How can I help you learn?</h2>
          <p className="mt-1 text-[13px] leading-6 text-forest-800/75">
            Ask about a lesson, type <span className="font-bold">@Lesson title</span>, or use the microphone. I explain and give hints — never challenge answers. Your teacher can see what you ask.
          </p>
        </div>
      </div>

      {query.askError ? (
        <p className="mt-4 rounded-xl bg-amber-50 px-4 py-3 text-[13px] font-semibold leading-5 text-amber-800" role="alert">
          {query.askError}
        </p>
      ) : null}

      {messages.length > 0 ? (
        <div className="mt-5 space-y-3" id="study-buddy-history">
          {messages.map((message) => (
            <article className="rounded-2xl border border-line bg-white p-4 shadow-soft" key={`${message.created_at}-${message.question}`}>
              <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.08em] text-ink-muted">
                <Icon name="book" size={14} />
                {titleByAssignment.get(message.assignment_id) ?? "Lesson"}
              </div>
              <p className="mt-2 text-sm font-bold leading-6 text-ink">{message.question}</p>
              <p className="mt-2 whitespace-pre-wrap text-sm leading-7 text-ink-soft">{message.answer}</p>
              {message.refused ? (
                <p className="mt-2 text-[11px] font-bold uppercase tracking-wide text-amber-700">Outside this lesson</p>
              ) : null}
            </article>
          ))}
        </div>
      ) : (
        <div className="mt-5 rounded-2xl border border-dashed border-line-strong bg-surface-muted p-5 text-center">
          <p className="text-sm font-bold text-ink">Your lesson questions will appear here.</p>
          <p className="mt-1 text-[13px] leading-6 text-ink-muted">Start with a question like “Help me understand @Energy pyramids”.</p>
        </div>
      )}

      {lessons.length > 0 ? (
        <div className="mt-5">
          <StudyBuddyComposer action={askCompanion} defaultAssignmentId={lessons[0].id} lessons={lessons} />
        </div>
      ) : (
        <div className="mt-5 rounded-2xl border border-dashed border-line-strong bg-surface-muted p-5 text-sm leading-6 text-ink-muted">
          You have no lessons yet. Once your teacher assigns one, you can ask about it here.
        </div>
      )}

      <div className="mt-5 flex flex-wrap gap-2">
        {lessons.slice(0, 6).map((lesson) => (
          <Link className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-line bg-white px-3 text-xs font-semibold text-ink-soft" href={`/student/quest/${lesson.id}#ask`} key={lesson.id}>
            <Icon name="book" size={14} />
            {lesson.title}
          </Link>
        ))}
      </div>

      <p className="mt-5 px-1 text-center text-[11px] font-semibold text-ink-muted">
        Signed in as {profile.display_name}
      </p>
    </section>
  );
}
