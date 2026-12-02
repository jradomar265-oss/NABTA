import type { CSSProperties } from "react";

import { joinClassroom, saveStudentOnboarding } from "@/app/actions/learning";
import { getStudentLearningRecommendations } from "@/lib/server/learning/improvement";
import { requireRole } from "@/lib/auth/require-role";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { buildWorldQuests } from "@/lib/world/loader";
import { StudentRecommendations } from "@/features/learning-path/components/recommendations";
import { Icon } from "@/components/ui/icon";

type SearchParams = Promise<{ error?: string; notice?: string; recommendationError?: string }>;
type LessonRow = { title: string; learning_objective: string; content: string } | null;
type AssignmentRow = {
  id: string;
  classroom_id: string;
  lesson_id: string;
  lessons: LessonRow | LessonRow[] | null;
  classrooms: { name: string } | null | { name: string }[];
};

/** Supabase embeds arrive as an object or a one-element array; normalise. */
function firstRow<T>(value: T | T[] | null): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value;
}

export default async function StudentHomePage({ searchParams }: { searchParams: SearchParams }) {
  const profile = await requireRole("student");
  const params = await searchParams;
  const supabase = await createSupabaseServerClient();
  if (!supabase) return null;

  const recommendationPromise = getStudentLearningRecommendations({
    supabase,
    user: { id: profile.id },
  }).then(
    (recommendations) => ({ ok: true as const, recommendations }),
    () => ({ ok: false as const, error: "Recommendations could not be loaded." }),
  );

  const [
    { data: assignmentRows },
    { data: studyRows },
    { data: objectiveRows },
    { data: assessmentRows },
    { data: questionRows },
    { data: submissionRows },
    { data: locationRows },
  ] = await Promise.all([
    supabase
      .from("lesson_assignments")
      .select("id, classroom_id, lesson_id, assigned_at, lessons(title, learning_objective, content), classrooms(name)")
      .order("assigned_at", { ascending: true }),
    supabase.from("lesson_study_progress").select("assignment_id").eq("student_id", profile.id),
    supabase.from("lesson_objectives").select("id, lesson_id, statement").eq("approved", true).order("position", { ascending: true }),
    supabase.from("assessments").select("id, lesson_id").eq("status", "published").eq("kind", "challenge"),
    supabase.from("questions").select("assessment_id"),
    supabase.from("submissions").select("id, assessment_id, score, total").eq("student_id", profile.id),
    supabase.from("world_locations").select("sort_order").order("sort_order", { ascending: true }),
  ]);
  const challengeCountByLesson = new Map<string, number>();
  {
    const questionsPerAssessment = new Map<string, number>();
    for (const row of (questionRows ?? []) as { assessment_id: string }[]) {
      questionsPerAssessment.set(row.assessment_id, (questionsPerAssessment.get(row.assessment_id) ?? 0) + 1);
    }
    for (const row of (assessmentRows ?? []) as { id: string; lesson_id: string }[]) {
      challengeCountByLesson.set(row.lesson_id, questionsPerAssessment.get(row.id) ?? 0);
    }
  }

  const completedLessonIds = new Set<string>();
  {
    const submittedAssessments = new Set(((submissionRows ?? []) as { assessment_id: string }[]).map((row) => row.assessment_id));
    for (const row of (assessmentRows ?? []) as { id: string; lesson_id: string }[]) {
      if (submittedAssessments.has(row.id)) completedLessonIds.add(row.lesson_id);
    }
  }

  const approvedObjectiveByLesson = new Map<string, string>();
  for (const row of (objectiveRows ?? []) as { lesson_id: string; statement: string }[]) {
    if (!approvedObjectiveByLesson.has(row.lesson_id)) approvedObjectiveByLesson.set(row.lesson_id, row.statement);
  }

  const studied = new Set((studyRows ?? []).map((row) => row.assignment_id as string));
  const assignments = ((assignmentRows ?? []) as AssignmentRow[]).map((assignment) => ({
    id: assignment.id,
    classroomId: assignment.classroom_id,
    lessonId: assignment.lesson_id,
    lesson: firstRow<LessonRow>(assignment.lessons),
    classroom: firstRow<{ name: string }>(assignment.classrooms),
    objective: approvedObjectiveByLesson.get(assignment.lesson_id) ?? "",
  }));

  const quests = buildWorldQuests({
    locationOrder: ((locationRows ?? []) as { sort_order: number }[]).map((row) => row.sort_order),
    assignments: assignments.map((assignment) => ({
      id: assignment.id,
      classroomId: assignment.classroomId,
      lessonId: assignment.lessonId,
      title: assignment.lesson?.title ?? "Lesson",
      objective: assignment.objective || assignment.lesson?.learning_objective || "",
      classroomName: assignment.classroom?.name ?? "Class lesson",
      questions: challengeCountByLesson.get(assignment.lessonId) ?? 0,
      studied: studied.has(assignment.id),
      completed: completedLessonIds.has(assignment.lessonId),
    })),
  });

  const isOnboarded = profile.onboarding_completed;
  const displayName = profile.display_name;
  const nextQuest = quests.find((q) => q.status === "available") ?? quests.find((q) => q.status === "studied") ?? null;
  const recommendationResult = await recommendationPromise;

  return (
    <section>
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 rounded-full border border-white bg-white/90 py-1 pl-1 pr-4 shadow-sm">
          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-lime-soft text-sm font-extrabold text-forest ring-2 ring-white">
            {displayName.trim().charAt(0).toUpperCase() || "N"}
          </span>
          <span className="text-sm font-semibold tracking-[-0.01em]">Hello, {displayName}</span>
          <Icon className="text-ink-muted" name="chevron" size={16} />
        </div>
        <div className="flex items-center gap-2">
          <a aria-label="Ask the study buddy" className="grid size-11 place-items-center rounded-full bg-lime-500 text-forest-900" href="/student/buddy">
            <Icon name="spark" size={20} />
          </a>
          <a aria-label="Menu" className="grid size-11 place-items-center rounded-full border border-line bg-white text-ink-soft" href="/student/profile">
            <Icon name="more" size={20} />
          </a>
        </div>
      </div>

      <h1 className="s-title mt-6">
        Ready to grow<br />
        <em className="s-float">
          <span aria-hidden="true" className="s-sparkle s-sparkle-a">✦</span>
          <span aria-hidden="true" className="s-sparkle s-sparkle-b">✦</span>
          <span aria-hidden="true" className="s-sparkle s-sparkle-c">✧</span>
          <span className="sr-only">something</span>
          <span aria-hidden="true" className="s-float-word">
            {"something".split("").map((letter, index) => (
              <span
                aria-hidden="true"
                className="s-float-letter"
                key={`${letter}-${index}`}
                style={{ "--i": index } as CSSProperties}
              >
                {letter}
              </span>
            ))}
          </span>
        </em>{" "}
        today?
      </h1>

      {params.error ? <p className="mt-4 rounded-2xl bg-danger-50 px-4 py-3 text-sm text-danger-700" role="alert">{params.error}</p> : null}
      {params.recommendationError ? <p className="mt-4 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-700" role="alert">{params.recommendationError}</p> : null}
      {params.notice ? <p className="mt-4 rounded-2xl bg-lime-50 px-4 py-3 text-sm font-semibold text-forest-800" role="status">{params.notice === "class-joined" ? "Class joined. Your assigned lessons will appear below." : "Your learning profile is saved."}</p> : null}

      <div className="mt-5 flex items-center gap-2">
        <a className="flex h-12 flex-1 items-center rounded-full border border-line bg-white px-5 text-[15px] font-medium text-ink-muted" href="/student/buddy">Ask a question</a>
        <a aria-label="Lesson material" className="grid size-12 place-items-center rounded-full border border-line bg-white text-ink-soft" href="/student#lessons"><Icon name="layers" size={20} /></a>
        <a aria-label="Study buddy" className="grid size-12 place-items-center rounded-full border border-line bg-white text-ink-soft" href="/student/buddy"><Icon name="ask" size={20} /></a>
      </div>

      {nextQuest ? (
        <div className="s-hero mt-5 p-5">
          <div className="relative flex items-start gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-white text-forest-800 ring-1 ring-lime-500/60"><Icon name="play" size={20} /></span>
            <div className="min-w-0">
              <p className="text-lg font-extrabold leading-tight tracking-[-0.02em]">Continue your quest</p>
              <p className="mt-1 max-w-[26ch] text-sm font-semibold leading-5 text-forest-800/75">
                {nextQuest.title}{nextQuest.challengeQuestions > 0 ? " · up to " + nextQuest.challengeMaxXp + " XP" : ""}
              </p>
            </div>
          </div>
          <a className="relative mt-4 flex min-h-11 w-full items-center justify-center rounded-full bg-white text-sm font-extrabold text-forest-800 shadow-soft" href={"/student/quest/" + nextQuest.id}>
            Open quest
          </a>
        </div>
      ) : null}

      <StudentRecommendations
        error={recommendationResult.ok ? undefined : recommendationResult.error}
        recommendations={recommendationResult.ok ? recommendationResult.recommendations : []}
      />

      <div className="mt-4 grid grid-cols-3 gap-2.5">
        <a className="s-tile flex flex-col items-center gap-2 px-2 py-4 text-center" href="/student#lessons">
          <span className="grid size-10 place-items-center rounded-full bg-lavender text-forest-800"><Icon name="book" size={20} /></span>
          <span className="text-xs font-bold">Lessons</span>
        </a>
        <a className="s-tile flex flex-col items-center gap-2 bg-lime-soft px-2 py-4 text-center" href="/student/buddy">
          <span className="grid size-10 place-items-center rounded-full bg-white text-forest-800"><Icon name="spark" size={20} /></span>
          <span className="text-xs font-bold">Ask buddy</span>
        </a>
        <a className="s-tile flex flex-col items-center gap-2 px-2 py-4 text-center" href="/student/profile">
          <span className="grid size-10 place-items-center rounded-full bg-sky text-forest-800"><Icon name="trophy" size={20} /></span>
          <span className="text-xs font-bold">Progress</span>
        </a>
      </div>

      <div className="mt-6 flex items-baseline justify-between" id="lessons">
        <h2 className="text-base font-extrabold tracking-[-0.02em]">Today&apos;s learning</h2>
        <span className="text-xs font-bold text-ink-muted">View all</span>
      </div>

      {assignments.length > 0 ? (
        <ul className="mt-3 space-y-2.5">
          {assignments.map((assignment) => {
            const quest = quests.find((candidate) => candidate.id === assignment.id);
            const status = quest?.status ?? "waiting";
            const label = status === "completed" ? "Completed" : status === "studied" ? "Studied" : status === "locked" ? "Locked" : status === "waiting" ? "Waiting for your teacher" : "Ready to study";
            const tint = status === "completed" ? "bg-lavender text-forest-800" : status === "studied" ? "bg-sky text-forest-800" : status === "locked" || status === "waiting" ? "bg-mint text-ink-muted" : "bg-lime-soft text-forest-800";
            const locked = status === "locked";
            const row = (
              <>
                <span className={"grid size-11 shrink-0 place-items-center rounded-xl " + tint}><Icon name={status === "completed" ? "check" : "book"} size={20} /></span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-bold tracking-[-0.01em]">{assignment.lesson?.title ?? "Lesson"}</span>
                  <span className="block truncate text-[13px] text-ink-muted">{assignment.classroom?.name ?? "Class lesson"} · {label}</span>
                </span>
                {!locked ? <Icon className="shrink-0 text-ink-muted" name="chevron" size={20} /> : null}
              </>
            );
            return (
              <li key={assignment.id}>
                {locked ? (
                  <div aria-disabled="true" className="s-tile flex items-center gap-3 p-3 opacity-70">{row}</div>
                ) : (
                  <a className="s-tile flex items-center gap-3 p-3" href={"/student/quest/" + assignment.id}>{row}</a>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="nb-card mt-3 p-5">
          <p className="text-sm leading-6 text-ink-muted">No lessons assigned yet. Once your teacher assigns a lesson it appears here.</p>
          <form action={joinClassroom} className="mt-3 flex gap-2">
            <label className="sr-only" htmlFor="class-code">Class code</label>
            <input className="min-h-11 flex-1 rounded-2xl border border-line-strong px-3 uppercase" id="class-code" maxLength={6} name="code" placeholder="ABC123" required />
            <button className="min-h-11 shrink-0 rounded-full bg-lime-500 px-4 text-sm font-bold text-forest-900" type="submit">Join</button>
          </form>
        </div>
      )}

      {!isOnboarded ? (
        <form action={saveStudentOnboarding} className="nb-card mt-5 p-5">
          <h2 className="text-base font-extrabold">Finish your profile</h2>
          <label className="mt-3 block text-sm font-semibold">What should we call you?
            <input className="mt-2 min-h-11 w-full rounded-2xl border border-line-strong px-3 font-normal" defaultValue={profile.display_name} maxLength={80} name="displayName" required />
          </label>
          <fieldset className="mt-4">
            <legend className="text-sm font-semibold">Choose a marker</legend>
            <div className="mt-2 grid grid-cols-3 gap-2">
              {[{ v: "sprout", t: "bg-lime-soft" }, { v: "sun", t: "bg-peach" }, { v: "leaf", t: "bg-sky" }].map((marker) => (
                <label className="s-tile cursor-pointer py-3 text-center" key={marker.v}>
                  <input className="sr-only" defaultChecked={marker.v === "sprout"} name="avatarKey" type="radio" value={marker.v} />
                  <span className={"mx-auto block size-8 rounded-full ring-2 ring-white " + marker.t} aria-hidden="true" />
                  <span className="mt-1 block text-[11px] font-bold capitalize">{marker.v}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <button className="mt-4 min-h-11 w-full rounded-full bg-lime-500 text-sm font-bold text-forest-900" type="submit">Enter my learning space</button>
        </form>
      ) : null}
    </section>
  );
}
