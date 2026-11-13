import { joinClassroom, saveStudentOnboarding } from "@/app/actions/learning";
import { requireRole } from "@/lib/auth/require-role";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { buildWorldQuests } from "@/lib/world/loader";
import { KnowledgeStem } from "@/features/learning-path/components/lesson-stem";
import { Icon } from "@/components/ui/icon";
import { Alert, Avatar, Button, Card, Field, Input, ProgressBar } from "@/components/ui";

type SearchParams = Promise<{ error?: string; notice?: string }>;
type Membership = { classroom_id: string; classrooms: { name: string } | null };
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
  const { data: { user } } = supabase ? await supabase.auth.getUser() : { data: { user: null } };
  const { data: student } = user && supabase
    ? await supabase.from("profiles").select("display_name, xp, level, avatar_key, onboarding_completed").eq("id", user.id).maybeSingle()
    : { data: null };
  const { data: memberships } = user && supabase
    ? await supabase.from("classroom_memberships").select("classroom_id, classrooms(name)").eq("student_id", user.id)
    : { data: [] };
  const { data: assignmentRows } = user && supabase
    ? await supabase
      .from("lesson_assignments")
      .select("id, classroom_id, lesson_id, assigned_at, lessons(title, learning_objective, content), classrooms(name)")
      .order("assigned_at", { ascending: true })
    : { data: [] };
  const { data: studyRows } = user && supabase
    ? await supabase.from("lesson_study_progress").select("assignment_id").eq("student_id", user.id)
    : { data: [] };
  const { data: objectiveRows } = user && supabase
    ? await supabase.from("lesson_objectives").select("id, lesson_id, statement").eq("approved", true).order("position", { ascending: true })
    : { data: [] };
  const { data: assessmentRows } = user && supabase
    ? await supabase.from("assessments").select("id, lesson_id").eq("status", "published").eq("kind", "challenge")
    : { data: [] };
  const { data: questionRows } = user && supabase
    ? await supabase.from("questions").select("assessment_id")
    : { data: [] };
  const { data: submissionRows } = user && supabase
    ? await supabase.from("submissions").select("id, assessment_id, score, total").eq("student_id", user.id)
    : { data: [] };
  const { data: achievementRows } = user && supabase
    ? await supabase.from("achievements").select("code, earned_at").eq("student_id", user.id).order("earned_at", { ascending: true })
    : { data: [] };

  const submissionIds = ((submissionRows ?? []) as { id: string }[]).map((row) => row.id);
  const { data: ownAnswerRows } = submissionIds.length && supabase
    ? await supabase.from("student_answers").select("question_id, is_correct").in("submission_id", submissionIds)
    : { data: [] };
  const ownQuestionIds = Array.from(new Set(((ownAnswerRows ?? []) as { question_id: string }[]).map((row) => row.question_id)));
  const { data: ownQuestionRows } = ownQuestionIds.length && supabase
    ? await supabase.from("questions").select("id, objective_id").in("id", ownQuestionIds)
    : { data: [] };
  const objectiveIdByQuestion = new Map(((ownQuestionRows ?? []) as { id: string; objective_id: string | null }[]).map((row) => [row.id, row.objective_id]));
  const statementByObjectiveId = new Map(((objectiveRows ?? []) as { id: string; statement: string }[]).map((row) => [row.id, row.statement]));

  const objectiveProgress = new Map<string, { correct: number; total: number }>();
  for (const answer of (ownAnswerRows ?? []) as { question_id: string; is_correct: boolean }[]) {
    const objectiveId = objectiveIdByQuestion.get(answer.question_id);
    if (!objectiveId) continue;
    const bucket = objectiveProgress.get(objectiveId) ?? { correct: 0, total: 0 };
    bucket.total += 1;
    if (answer.is_correct) bucket.correct += 1;
    objectiveProgress.set(objectiveId, bucket);
  }
  const objectiveSummary = Array.from(objectiveProgress.entries())
    .map(([objectiveId, counts]) => ({ statement: statementByObjectiveId.get(objectiveId) ?? "", ...counts }))
    .filter((entry) => entry.statement && entry.total > 0)
    .slice(0, 4);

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

  const { data: locationRows } = supabase
    ? await supabase.from("world_locations").select("sort_order").order("sort_order", { ascending: true })
    : { data: null };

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

  const isOnboarded = Boolean(student?.onboarding_completed);
  const level = student?.level ?? 1;
  const xp = student?.xp ?? 0;
  const displayName = student?.display_name ?? profile.display_name;
  const completedCount = quests.filter((quest) => quest.status === "completed").length;
  const activeQuest =
      quests.find((quest) => quest.status === "studied") ??
      quests.find((quest) => quest.status === "available") ??
      quests.find((quest) => quest.status === "waiting");
  const achievements = (achievementRows ?? []) as { code: string; earned_at: string }[];
  const pct = quests.length ? Math.round((completedCount / quests.length) * 100) : 0;

  return (
    <div className="space-y-8">
      {/* ---------- header ---------- */}
      <header>
        {/* quiet line — deliberately small so the headline below owns the page */}
        <div className="flex min-w-0 items-center gap-2">
          <Avatar className="shadow-[0_0_0_2px_var(--color-lime-600)]" name={displayName} size={30} tone="lime" />
          <p className="truncate text-[12.5px] font-semibold text-ink-muted">Hello, {displayName}</p>
          <Icon className="shrink-0 text-ink-muted" name="chevron" size={16} />
        </div>

        <div className="relative mt-5 w-fit max-w-full">
          {/* soft green glow marking the headline — decorative only */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -top-8 -end-6 size-16 rounded-full bg-[radial-gradient(circle_at_38%_32%,#f2ffc9_0%,var(--color-lime-400)_36%,var(--color-lime-600)_66%,rgba(143,206,45,0)_82%)] opacity-90 shadow-[0_0_34px_10px_rgba(199,240,74,.45)] sm:-top-12 sm:-end-10 sm:size-24"
          />
          <h1 className="max-w-[13ch] text-balance text-[36px] font-extrabold leading-[1.02] tracking-[-0.045em] text-ink sm:text-[54px] lg:text-[62px]">
            What are we growing today?
          </h1>
        </div>

        <p className="mt-4 max-w-[46ch] text-[13.5px] leading-6 text-ink-muted">
          {quests.length === 0
            ? "Nothing is assigned yet — your first lesson will appear here."
            : activeQuest
              ? `You are building ${quests.length === 1 ? "one lesson" : `${quests.length} lessons`}. Pick up where you left off.`
              : "Every assigned lesson is complete."}
        </p>

        <nav aria-label="Quick actions" className="flex flex-wrap items-center gap-2">
          <a className="press inline-flex min-h-11 items-center gap-2 rounded-full bg-lime-500 px-4 text-[13px] font-extrabold text-forest-900 hover:bg-lime-600" href={activeQuest ? `/student/quest/${activeQuest.id}#ask` : "#stem"}>
            <Icon name="ask" size={16} />
            Ask NABTA
          </a>
          <a aria-label="Lesson material" className="press grid size-11 place-items-center rounded-full border border-line bg-surface text-forest-800 hover:border-lime-500" href="#material">
            <Icon name="layers" size={20} />
          </a>
          <a aria-label="Your stem" className="press grid size-11 place-items-center rounded-full border border-line bg-surface text-forest-800 hover:border-lime-500" href="#stem">
            <Icon name="progress" size={20} />
          </a>
        </nav>
      </header>

      {params.error ? <Alert tone="error">{params.error}</Alert> : null}
      {params.notice ? (
        <Alert tone="success">{params.notice === "class-joined" ? "Class joined. Your lessons are on your stem." : "Your learning profile is saved."}</Alert>
      ) : null}

      {!isOnboarded ? (
        <Card className="max-w-xl p-6">
          <h2 className="t-section">Set up your learner profile</h2>
          <p className="t-body mt-1.5">Choose a learner marker and the name your teacher will see.</p>
          <form action={saveStudentOnboarding} className="mt-5 space-y-5">
            <Field htmlFor="displayName" label="What should we call you?">
              <Input defaultValue={profile.display_name} id="displayName" maxLength={80} name="displayName" required />
            </Field>
            <fieldset>
              <legend className="text-sm font-semibold text-ink">Choose a marker</legend>
              <div className="mt-2 flex flex-wrap gap-3">
                {[
                  { value: "sprout", label: "Sprout", icon: "leaf" as const },
                  { value: "sun", label: "Sun", icon: "star" as const },
                  { value: "stone", label: "Stone", icon: "layers" as const },
                ].map((avatar) => (
                  <label className="cursor-pointer rounded-xl border border-line-strong px-4 py-3 text-center has-[:checked]:border-plant-600 has-[:checked]:bg-plant-50" key={avatar.value}>
                    <input className="sr-only" defaultChecked={avatar.value === "sprout"} name="avatarKey" type="radio" value={avatar.value} />
                    <Icon className="mx-auto text-plant-700" name={avatar.icon} size={24} />
                    <span className="mt-1 block text-xs font-bold text-ink">{avatar.label}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            <Button size="lg" type="submit">Enter my learning space</Button>
          </form>
        </Card>
      ) : (
        <>
          {/* ---------- focus band: the one action that matters ---------- */}
          {activeQuest ? (
            <><section aria-label="Continue learning" className="relative overflow-hidden rounded-2xl bg-[linear-gradient(135deg,var(--color-lime-500)_0%,var(--color-lime-600)_100%)] xl:grid xl:grid-cols-[minmax(0,30rem)_1fr] xl:gap-8">
              <svg aria-hidden="true" className="pointer-events-none absolute -bottom-24 -right-20 hidden sm:block xl:static xl:col-start-2 xl:row-start-1 xl:block xl:h-auto xl:w-full xl:max-w-[22rem] xl:justify-self-end xl:self-center" fill="none" height="300" viewBox="0 0 240 240" width="300">
                <circle cx="170" cy="170" r="150" stroke="rgba(20,53,42,.10)" strokeWidth="30" />
                <circle cx="170" cy="170" r="100" stroke="rgba(20,53,42,.09)" strokeWidth="30" />
                <circle cx="170" cy="170" r="52" stroke="rgba(20,53,42,.07)" strokeWidth="30" />
              </svg>
              <div className="relative max-w-[54ch] p-6 sm:p-8 xl:col-start-1 xl:row-start-1 xl:max-w-none">
                <div className="flex items-start gap-3.5">
                  <span className="grid size-11 shrink-0 place-items-center rounded-full bg-white text-forest-900"><Icon name="book" size={20} /></span>
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-forest-900/70">{activeQuest.classroomName}</p>
                    <h2 className="mt-1 text-[19px] font-extrabold leading-tight tracking-[-0.025em] text-forest-900 sm:text-[21px]" id="focus-title">{activeQuest.title}</h2>
                    {activeQuest.objective ? <p className="mt-1.5 max-w-[46ch] text-[12.5px] leading-5 text-forest-900/80 sm:text-[13px]">{activeQuest.objective}</p> : null}
                    <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-[12px] font-semibold text-forest-900/75">
                      <span>{activeQuest.challengeQuestions > 0 ? `${activeQuest.challengeQuestions} questions` : "Lesson"}</span>
                      {activeQuest.challengeMaxXp > 0 ? <span className="text-forest-900/80">{activeQuest.challengeMaxXp} XP</span> : null}
                      <span>
                        {activeQuest.status === "studied"
                          ? "In progress"
                          : activeQuest.status === "waiting"
                            ? "Waiting for your teacher"
                            : "Ready to start"}
                      </span>
                    </div>
                    {activeQuest.status === "waiting" ? (
                      <span
                        aria-disabled="true"
                        className="mt-5 inline-flex min-h-11 cursor-not-allowed items-center gap-1.5 rounded-full bg-white/70 px-5 text-[13px] font-extrabold text-forest-900/50"
                      >
                        Not available yet
                      </span>
                    ) : (
                      <a className="press mt-5 inline-flex min-h-11 items-center gap-1.5 rounded-full bg-white px-5 text-[13px] font-extrabold text-forest-900 hover:bg-forest-900 hover:text-white" href={`/student/quest/${activeQuest.id}`}>
                        {activeQuest.status === "studied" ? "Continue lesson" : "Start lesson"}
                        <Icon name="chevron" size={16} />
                      </a>
                    )}
                  </div>
                </div>
              </div>
            </section>

            <nav aria-label="Jump to section" className="grid grid-cols-3 gap-2.5">
              <a className="press flex min-h-[88px] flex-col items-center justify-center gap-1.5 rounded-2xl border border-line/70 bg-surface px-2 py-3 text-center shadow-soft hover:border-lime-500" href="#stem">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-mint-100 text-forest-800"><Icon name="progress" size={20} /></span>
                <span className="min-w-0">
                  <span className="block text-[11.5px] font-bold leading-tight">Your stem</span>
                  <span className="block text-[11px] text-ink-muted">{completedCount} of {quests.length} complete</span>
                </span>
              </a>
              <a className="press flex min-h-[88px] flex-col items-center justify-center gap-1.5 rounded-2xl border border-line bg-surface px-2 py-3 text-center hover:border-lime-500" href="#material">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-water-50 text-water-700"><Icon name="layers" size={20} /></span>
                <span className="min-w-0">
                  <span className="block text-[11.5px] font-bold leading-tight">Material</span>
                  <span className="block text-[10px] text-ink-muted">{assignments.length} to read</span>
                </span>
              </a>
              <a className="press flex min-h-[88px] flex-col items-center justify-center gap-1.5 rounded-2xl border border-line bg-surface px-2 py-3 text-center hover:border-lime-500" href="#profile">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-gold-100 text-gold-700"><Icon name="trophy" size={20} /></span>
                <span className="min-w-0">
                  <span className="block text-[11.5px] font-bold leading-tight">Achievements</span>
                  <span className="block text-[10px] text-ink-muted">{achievements.length} earned</span>
                </span>
              </a>
            </nav></>
          ) : (
            <section className="rounded-2xl border border-leaf-100 bg-leaf-50 p-7">
              <h2 className="t-section text-leaf-700">Every assigned lesson is complete</h2>
              <p className="t-body mt-1.5 max-w-[52ch]">Well done. New lessons from your teacher will appear on your stem.</p>
            </section>
          )}

          {/* ---------- stem ---------- */}
          <section aria-labelledby="stem-title" id="stem" className="mx-auto max-w-3xl scroll-mt-6">
            <div className="flex items-baseline justify-between gap-4 border-b border-line pb-3">
              <h2 className="t-section" id="stem-title">Your stem</h2>
              <p className="t-meta">{completedCount} of {quests.length} complete</p>
            </div>
            {quests.length > 0 ? <KnowledgeStem activeId={activeQuest?.id} quests={quests} /> : <EmptyStem />}
          </section>

          {/* ---------- supporting ---------- */}
          <section aria-labelledby="support-title" className="scroll-mt-6 grid gap-6 border-t border-line pt-6 sm:grid-cols-2 lg:grid-cols-4" id="profile">
            <h2 className="sr-only" id="support-title">Supporting information</h2>

            <div>
              <h3 className="t-micro">Level {level}</h3>
              <p className="mt-1.5 text-[26px] font-extrabold leading-none tabular-nums text-forest-800">{xp} <span className="text-[12px] font-bold text-ink-muted">XP</span></p>
              <div className="mt-2.5"><ProgressBar label="" tone="brand" value={pct} /></div>
              <p className="mt-1.5 text-[11px] text-ink-muted">{completedCount} of {quests.length} lessons complete</p>
            </div>

            <div>
              <h3 className="t-micro">Achievements</h3>
              {achievements.length > 0 ? (
                <ul className="mt-3 space-y-3">
                  {achievements.map((achievement) => {
                    const meta = ACHIEVEMENTS[achievement.code] ?? { title: achievement.code, description: "" };
                    return (
                      <li className="flex items-start gap-2.5" key={achievement.code}>
                        <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full bg-gold-100 text-gold-700"><Icon name="trophy" size={16} /></span>
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-ink">{meta.title}</p>
                          <p className="text-xs text-ink-muted">{meta.description}</p>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              ) : <p className="mt-3 text-sm text-ink-muted">No badges yet — complete a challenge to earn one.</p>}
            </div>

            <div>
              <h3 className="t-micro">What your answers show</h3>
              {objectiveSummary.length > 0 ? (
                <ul className="mt-3 space-y-2.5">
                  {objectiveSummary.map((entry) => (
                    <li key={entry.statement}>
                      <div className="flex items-start justify-between gap-3">
                        <span className="min-w-0 text-xs leading-5 text-ink-soft">{entry.statement}</span>
                        <span className="shrink-0 text-xs font-bold tabular-nums text-ink">{entry.correct}/{entry.total}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : <p className="mt-3 text-sm text-ink-muted">Answer a challenge and your evidence appears here.</p>}
            </div>

            <div>
              <h3 className="t-micro">Your classes</h3>
              {memberships && memberships.length > 0 ? (
                <ul className="mt-3 space-y-1.5 text-sm text-ink-soft">
                  {(memberships as Membership[]).map((membership) => (
                    <li className="truncate" key={membership.classroom_id}>{membership.classrooms?.name}</li>
                  ))}
                </ul>
              ) : (
                <form action={joinClassroom} className="mt-3 space-y-3">
                  <Field htmlFor="classCode" label="Join a class">
                    <Input className="uppercase" id="classCode" maxLength={6} name="code" placeholder="ABC123" required />
                  </Field>
                  <Button size="sm" type="submit" variant="secondary">Join class</Button>
                </form>
              )}
            </div>
          </section>

          {/* ---------- lesson material (secondary) ---------- */}
          {assignments.length > 0 ? (
            <details className="group rounded-xl border border-line bg-surface" id="material">
              <summary className="flex cursor-pointer items-center justify-between gap-3 px-5 py-4 text-sm font-bold text-ink">
                Lesson material
                <span className="t-meta font-normal">{assignments.length} {assignments.length === 1 ? "lesson" : "lessons"}</span>
              </summary>
              <div className="space-y-5 border-t border-line px-5 py-5">
                {assignments.map((assignment) => (
                  <div key={assignment.id}>
                    <p className="t-micro text-plant-600">{assignment.classroom?.name ?? "Class lesson"}</p>
                    <h4 className="t-section mt-1">{assignment.lesson?.title}</h4>
                    {assignment.lesson?.content ? (
                      <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-ink-soft">{assignment.lesson.content}</p>
                    ) : null}
                  </div>
                ))}
              </div>
            </details>
          ) : null}
        </>
      )}
    </div>
  );
}

function EmptyStem() {
  return (
    <div className="mt-6 flex flex-col items-center rounded-2xl border border-dashed border-line-strong px-6 py-12 text-center">
      <span className="grid size-12 place-items-center rounded-full bg-plant-50 text-plant-600"><Icon name="path" size={24} /></span>
      <h3 className="t-section mt-4">Your stem is waiting</h3>
      <p className="t-body mt-1.5 max-w-sm">When your teacher assigns a lesson it becomes the first node on your stem.</p>
    </div>
  );
}

const ACHIEVEMENTS: Record<string, { title: string; description: string }> = {
  first_quest: { title: "First Quest", description: "Submitted your first challenge." },
  perfect_score: { title: "Perfect Score", description: "Every answer correct on a challenge." },
  steady_learner: { title: "Steady Learner", description: "Completed three different challenges." },
};
