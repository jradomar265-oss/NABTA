import Link from "next/link";

import { joinClassroom } from "@/app/actions/learning";
import { getStudentLearningRecommendations } from "@/lib/server/learning/improvement";
import { requireRole } from "@/lib/auth/require-role";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { xpIntoLevel } from "@/lib/learning/xp";
import { buildWorldQuests } from "@/lib/world/loader";
import { LessonPlant } from "@/features/learning-path/components/lesson-plant";
import { StudentRecommendations } from "@/features/learning-path/components/recommendations";
import { WeekProgress, type LearningEvent } from "@/features/learning-path/components/week-progress";
import { SchoolInvitations } from "@/features/schools/school-invitations";
import { Icon } from "@/components/ui/icon";
import { getI18n } from "@/i18n/server";
import { studentHome } from "@/i18n/messages/student-home";

type SearchParams = Promise<{ error?: string; notice?: string; recommendationError?: string }>;
type LessonRow = { title: string; learning_objective: string; content: string } | null;
type AssignmentRow = {
  id: string;
  classroom_id: string;
  lesson_id: string;
  lessons: LessonRow | LessonRow[] | null;
  classrooms: { name: string } | null | { name: string }[];
};

const NOTICES = {
  "class-joined": "classJoined",
  "school-joined": "schoolJoined",
  "invitation-declined": "invitationDeclined",
} as const;

const LESSON_ROW = {
  completed: { icon: "check", tint: "bg-lime-500 text-forest-700" },
  studied: { icon: "star", tint: "bg-lime-100 text-forest-700" },
  available: { icon: "play", tint: "bg-gold-300 text-charcoal" },
  waiting: { icon: "book", tint: "bg-mint-100 text-ink-soft" },
  locked: { icon: "lock", tint: "bg-mint-100 text-ink-muted" },
} as const;

/** Supabase embeds arrive as an object or a one-element array; normalise. */
function firstRow<T>(value: T | T[] | null): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value;
}

export default async function StudentHomePage({ searchParams }: { searchParams: SearchParams }) {
  const profile = await requireRole("student");
  const params = await searchParams;
  const { m, fmt } = await getI18n(studentHome);
  const supabase = await createSupabaseServerClient();
  if (!supabase) return null;

  const recommendationPromise = getStudentLearningRecommendations({
    supabase,
    user: { id: profile.id },
  }).then(
    (recommendations) => ({ ok: true as const, recommendations }),
    () => ({ ok: false as const, error: m.recommendationsFailed }),
  );

  const [
    { data: assignmentRows },
    { data: studyRows },
    { data: objectiveRows },
    { data: assessmentRows },
    { data: questionRows },
    { data: submissionRows },
    { data: locationRows },
    { data: competitionRows },
  ] = await Promise.all([
    supabase
      .from("lesson_assignments")
      .select("id, classroom_id, lesson_id, assigned_at, lessons(title, learning_objective, content), classrooms(name)")
      .order("assigned_at", { ascending: true }),
    supabase.from("lesson_study_progress").select("assignment_id, studied_at").eq("student_id", profile.id),
    supabase.from("lesson_objectives").select("id, lesson_id, statement").eq("approved", true).order("position", { ascending: true }),
    supabase.from("assessments").select("id, lesson_id").eq("status", "published").eq("kind", "challenge"),
    supabase.from("questions").select("assessment_id"),
    supabase.from("submissions").select("id, assessment_id, score, total, submitted_at").eq("student_id", profile.id),
    supabase.from("world_locations").select("sort_order").order("sort_order", { ascending: true }),
    supabase.from("competitions").select("id, title, opens_at, closes_at").eq("status", "published").order("closes_at", { ascending: true }),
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
      title: assignment.lesson?.title ?? m.fallback.lesson,
      objective: assignment.objective || assignment.lesson?.learning_objective || "",
      classroomName: assignment.classroom?.name ?? m.fallback.classLesson,
      questions: challengeCountByLesson.get(assignment.lessonId) ?? 0,
      studied: studied.has(assignment.id),
      completed: completedLessonIds.has(assignment.lessonId),
    })),
  });

  const nextQuest = quests.find((q) => q.status === "available") ?? quests.find((q) => q.status === "studied") ?? null;
  const recommendationResult = await recommendationPromise;

  const lessonTitle = new Map(assignments.map((assignment) => [assignment.lessonId, assignment.lesson?.title ?? m.fallback.lesson]));
  const lessonByAssessment = new Map(((assessmentRows ?? []) as { id: string; lesson_id: string }[]).map((row) => [row.id, row.lesson_id]));
  const events: LearningEvent[] = [
    ...((studyRows ?? []) as { assignment_id: string; studied_at: string }[]).map((row) => ({
      at: row.studied_at,
      kind: "lesson" as const,
      title: assignments.find((assignment) => assignment.id === row.assignment_id)?.lesson?.title ?? m.fallback.lesson,
    })),
    ...((submissionRows ?? []) as { assessment_id: string; submitted_at: string }[]).map((row) => ({
      at: row.submitted_at,
      kind: "challenge" as const,
      title: lessonTitle.get(lessonByAssessment.get(row.assessment_id) ?? "") ?? m.fallback.challenge,
    })),
  ];
  const now = new Date().toISOString();
  const competition = ((competitionRows ?? []) as { id: string; title: string; opens_at: string; closes_at: string }[])
    .find((row) => new Date(row.opens_at).toISOString() <= now && new Date(row.closes_at).toISOString() > now);
  const progress = xpIntoLevel(profile.xp);

  return (
    <section>
      <h1 className="s-title">{fmt.fill(m.title, { name: profile.display_name })}</h1>

      {params.error ? <p className="mt-4 rounded-lg bg-danger-50 px-4 py-3 text-sm text-danger-700" role="alert">{params.error}</p> : null}
      {params.recommendationError ? <p className="mt-4 rounded-lg bg-gold-50 px-4 py-3 text-sm text-gold-700" role="alert">{params.recommendationError}</p> : null}
      {params.notice ? <p className="mt-4 rounded-lg bg-lime-100 px-4 py-3 text-sm font-semibold text-forest-700" role="status">{params.notice in NOTICES ? m.notices[NOTICES[params.notice as keyof typeof NOTICES]] : m.notices.fallback}</p> : null}
      <SchoolInvitations supabase={supabase} />

      <div className="mt-5 grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-4">
          {quests.length > 0 ? (
            <LessonPlant nextId={nextQuest?.id ?? null} quests={quests} />
          ) : (
            <div className="rounded-xl bg-forest-700 p-6 text-white">
              <h2 className="text-2xl font-semibold">{m.empty.title}</h2>
              <p className="mt-2 text-sm text-white">{m.empty.body}</p>
          <form action={joinClassroom} className="mt-4 flex max-w-md gap-2">
            <label className="sr-only" htmlFor="class-code">{m.empty.codeLabel}</label>
            <input className="min-h-11 flex-1 min-w-0 rounded-full border border-line-strong bg-surface px-4 uppercase text-ink" dir="ltr" id="class-code" maxLength={6} name="code" placeholder="ABC123" required />
            <button className="pop pop-gold shrink-0" type="submit">{m.empty.join}</button>
          </form>
            </div>
          )}
          <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2">
            <WeekProgress events={events} />
            {quests.length > 0 ? (
              <section aria-labelledby="lessons" className="rounded-2xl border border-line bg-surface p-5">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="text-lg font-semibold text-ink" id="lessons">{m.lessons.title}</h2>
                  <Link className="inline-flex min-h-11 items-center text-sm font-medium text-plant-700 underline-offset-4 hover:underline" href="/student/chapters">{m.lessons.seeChapters}</Link>
                </div>
                <ul className="mt-1 divide-y divide-line">
                  {quests.map((quest) => {
                    const look = LESSON_ROW[quest.status];
                    const row = (
                      <>
                        <span className={`grid size-11 shrink-0 place-items-center rounded-full ${look.tint}`}><Icon name={look.icon} size={20} /></span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-base font-medium text-ink">{quest.title}</span>
                          <span className="block truncate text-sm text-ink-muted">{fmt.fill(m.lessons.row, { classroom: quest.classroomName, status: m.lessons.status[quest.status] })}</span>
                        </span>
                      </>
                    );
                    return (
                      <li key={quest.id}>
                        {quest.status === "locked" ? (
                          <div className="flex min-h-16 items-center gap-3 py-2">{row}</div>
                        ) : (
                          <Link className="flex min-h-16 items-center gap-3 py-2" href={`/student/quest/${quest.id}`}>
                            {row}
                            <Icon className="shrink-0 text-ink-muted" name="chevron" size={20} />
                          </Link>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </section>
            ) : null}
          </div>
        </div>

        <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-1">
          <Link className="press block rounded-2xl border border-line bg-surface p-5" href="/student/profile">
            <p className="flex items-baseline justify-between gap-3">
              <span className="text-lg font-semibold text-ink">{fmt.fill(m.level.title, { level: fmt.number(profile.level) })}</span>
              <span className="text-sm text-ink-muted">{fmt.fill(m.level.toGo, { xp: fmt.number(progress.needed - progress.current) })}</span>
            </p>
            <div aria-label={m.level.progressLabel} aria-valuemax={progress.needed} aria-valuemin={0} aria-valuenow={progress.current} className="mt-3 h-4 overflow-hidden rounded-full bg-mint-100" role="progressbar">
              <div className="fill-in h-full rounded-full bg-gold-300" style={{ width: `${progress.current}%` }} />
            </div>
            <p className="mt-3 text-sm text-ink-muted">{m.level.note}</p>
          </Link>

          {competition ? (
            <Link className="press block rounded-2xl border border-line border-s-4 border-s-coral-500 bg-surface p-5 text-ink" href="/student/competitions">
              <p className="text-sm text-ink-muted">{m.competition.open}</p>
              <p className="mt-1 text-xl font-semibold">{competition.title}</p>
              <p className="mt-4 flex items-center justify-between gap-3 text-sm text-ink-soft">
                <span>{fmt.fill(m.competition.closes, { date: fmt.date(competition.closes_at, { weekday: "long", day: "numeric", month: "short" }) })}</span>
                <Icon name="arrow-right" size={20} />
              </p>
            </Link>
          ) : null}

          <div className="rounded-2xl border border-line bg-surface p-5 text-ink">
            <h2 className="text-lg font-semibold">{m.buddy.title}</h2>
            <p className="mt-1 text-sm text-ink-soft">{m.buddy.body}</p>
            <Link className="press mt-4 flex min-h-12 items-center justify-between gap-3 rounded-full bg-surface-muted ps-5 pe-1 text-sm text-ink-soft" href="/student/buddy">
              {m.buddy.ask}
              <span className="grid size-10 place-items-center rounded-full bg-violet-500 text-charcoal"><Icon name="arrow-right" size={20} /></span>
            </Link>
          </div>

          <StudentRecommendations
            error={recommendationResult.ok ? undefined : recommendationResult.error}
            recommendations={recommendationResult.ok ? recommendationResult.recommendations : []}
          />

          {quests.length > 0 ? (
            <section aria-labelledby="join-another" className="rounded-2xl border border-line bg-surface p-5 text-ink">
              <h2 className="text-lg font-semibold" id="join-another">{m.joinAnother.title}</h2>
              <p className="mt-1 text-sm text-ink-soft">{m.joinAnother.body}</p>
              <form action={joinClassroom} className="mt-4 flex gap-2">
                <label className="sr-only" htmlFor="another-class-code">{m.empty.codeLabel}</label>
                <input className="min-h-11 flex-1 min-w-0 rounded-full border border-line-strong bg-surface px-4 uppercase text-ink" dir="ltr" id="another-class-code" maxLength={6} name="code" placeholder="ABC123" required />
                <button className="pop pop-gold shrink-0" type="submit">{m.empty.join}</button>
              </form>
            </section>
          ) : null}
        </div>
      </div>
    </section>
  );
}
