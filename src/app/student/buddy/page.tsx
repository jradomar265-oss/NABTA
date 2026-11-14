import Link from "next/link";
import { redirect } from "next/navigation";

import { requireRole } from "@/lib/auth/require-role";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { Icon } from "@/components/icons";

type AssignmentRow = {
  id: string;
  lessons: { title: string } | { title: string }[] | null;
  classrooms: { name: string } | { name: string }[] | null;
};

function first<T>(value: T | T[] | null): T | null {
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

export default async function StudyBuddyPage() {
  const profile = await requireRole("student");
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

  return (
    <section>
      <div className="grid grid-cols-[2.75rem_1fr_2.75rem] items-center gap-3">
        <Link aria-label="Back" className="grid size-11 place-items-center rounded-full border border-line bg-white text-ink-soft" href="/student">
          <Icon name="chevron-left" size={20} />
        </Link>
        <h1 className="truncate text-center text-base font-bold tracking-[-0.01em]">Study buddy</h1>
        <span />
      </div>

      <div className="mt-6 flex flex-col items-center text-center">
        <div className="relative grid size-44 place-items-center">
          <span aria-hidden="true" className="absolute inset-0 rounded-full border border-lime-400/50 bg-lime-400/30" />
          <span aria-hidden="true" className="absolute inset-6 rounded-full border border-lime-400/60 bg-lime-400/40" />
          <span aria-hidden="true" className="relative grid size-20 place-items-center rounded-full bg-white text-forest-800 ring-1 ring-lime-500/60 shadow-[0_20px_36px_-18px_rgba(16,36,26,.9)]">
            <Icon name="sparkles" size={28} />
          </span>
        </div>
        <h2 className="mt-6 text-[2rem] font-semibold leading-[1.1] tracking-[-0.03em]">How can I help<br />you today?</h2>
        <p className="mt-3 max-w-xs text-sm leading-6 text-ink-muted">
          I explain your lessons and give hints. I never hand over challenge answers, and your teacher can see what you ask.
        </p>
      </div>

      <div className="nb-card mt-7 p-4">
        <p className="text-sm font-extrabold tracking-[-0.01em]">Which lesson do you need help with?</p>
        {lessons.length > 0 ? (
          <ul className="mt-3 space-y-2">
            {lessons.map((lesson) => (
              <li key={lesson.id}>
                <Link className="s-tile flex items-center gap-3 p-3" href={"/student/quest/" + lesson.id + "#ask"}>
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-lime-soft text-forest-800"><Icon name="book" size={20} /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold">{lesson.title}</span>
                    <span className="block truncate text-xs text-ink-muted">{lesson.classroom}</span>
                  </span>
                  <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full bg-lime-500 text-forest-900">
                    <Icon name="chevron-right" size={16} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm leading-6 text-ink-muted">
            You have no lessons yet. Once your teacher assigns one, you can ask about it here.
          </p>
        )}
      </div>

      <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
        {["Science", "Maths", "English", "History"].map((topic) => (
          <span className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line bg-white px-3 text-xs font-bold text-ink-soft" key={topic}>
            <span aria-hidden="true" className="size-2 rounded-full bg-lime-500" />
            {topic}
          </span>
        ))}
      </div>

      <div className="nb-card mt-4 p-3">
        <p className="px-2 pt-1 text-[13px] font-semibold text-ink-muted">Ask a question…</p>
        <div className="mt-2 flex items-center gap-2">
          <span aria-hidden="true" className="grid size-9 place-items-center rounded-full border border-line text-ink-soft">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14" /></svg>
          </span>
          <span className="text-[12px] font-bold text-ink-soft">Think deeper</span>
          <span aria-hidden="true" className="ml-auto grid size-9 place-items-center rounded-full border border-line text-ink-soft">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="3.4" width="6" height="10.4" rx="3" /><path d="M6 11.4a6 6 0 0 0 12 0M12 17.6v2.6" /></svg>
          </span>
          <span aria-hidden="true" className="grid size-9 place-items-center rounded-full bg-lime-500 text-forest-900">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 3 10 14" /><path d="m21 3-7 18-4-7-7-4 18-7Z" /></svg>
          </span>
        </div>
      </div>

      <p className="mt-4 px-1 text-center text-[11px] font-semibold text-ink-muted">
        Signed in as {profile.display_name}
      </p>
    </section>
  );
}
