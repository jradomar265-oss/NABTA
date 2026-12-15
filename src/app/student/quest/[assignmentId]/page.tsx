import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { submitChallenge } from "@/app/actions/challenges";
import { askCompanion } from "@/app/actions/companion";
import { markLessonStudiedFromForm } from "@/app/actions/learning";
import { Icon } from "@/components/ui/icon";
import { ChallengeForm } from "@/features/learning-path/components/challenge-form";
import { LessonText } from "@/features/learning-path/components/lesson-text";
import { CompanionJump } from "@/features/learning-path/components/companion-jump";
import { ScrollToHash } from "@/features/learning-path/components/scroll-to-hash";
import { requireRole } from "@/lib/auth/require-role";
import { decideLessonAccess } from "@/lib/world/progression";
import { createSupabaseServerClient } from "@/lib/supabase/server";

import { xpForQuestions } from "@/lib/learning/xp";
import { getI18n } from "@/i18n/server";
import { optionDir, textDir } from "@/i18n/text-dir";
import { studentLesson } from "@/i18n/messages/student-lesson";

type Params = Promise<{ assignmentId: string }>;
type SearchParams = Promise<{ error?: string; submitted?: string; askError?: string }>;

type LessonRow = { title: string; content: string; learning_objective: string } | null;
type Question = { id: string; assessment_id: string; position: number; kind: "multiple_choice" | "true_false"; prompt: string; options: string[] };
type AnswerRow = { submission_id: string; question_id: string; choice_index: number; is_correct: boolean; correct_index: number; explanation: string };
type Assessment = { id: string; title: string; kind: "challenge" | "practice" | "follow_up" };
type Submission = { id: string; assessment_id: string; score: number; total: number; xp_awarded: number; submitted_at: string };


function firstRow<T>(value: T | T[] | null): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value;
}

export default async function QuestPage({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  await requireRole("student");
  const { assignmentId } = await params;
  const query = await searchParams;
  const { m, fmt } = await getI18n(studentLesson);
  const kindLabel: Record<Assessment["kind"], { heading: string; hint: string }> = {
    challenge: { heading: "", hint: m.kinds.challengeHint },
    practice: { heading: m.kinds.practiceHeading, hint: m.kinds.practiceHint },
    follow_up: { heading: m.kinds.followUpHeading, hint: m.kinds.followUpHint },
  };
  const supabase = await createSupabaseServerClient();
  if (!supabase) notFound();

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) notFound();

  const { data: assignment } = await supabase
    .from("lesson_assignments")
    .select("id, lesson_id, lessons(title, content, learning_objective), classrooms(name)")
    .eq("id", assignmentId)
    .maybeSingle();
  if (!assignment) notFound();

  // Sequential progression guard. Lessons unlock strictly in assignment order, so a
  // direct URL to a future lesson is redirected rather than merely hidden. Completed
  // lessons stay reviewable.
  {
    const { data: progressRows } = await supabase
      .from("lesson_assignments")
      .select("id, lesson_id, assigned_at")
      .order("assigned_at", { ascending: true });

    const { data: mySubmissions } = await supabase
      .from("submissions")
      .select("assessment_id")
      .eq("student_id", user.id);

    const submitted = new Set(((mySubmissions ?? []) as { assessment_id: string }[]).map((row) => row.assessment_id));

    const { data: publishedRows } = await supabase
      .from("assessments")
      .select("id, lesson_id")
      .eq("status", "published")
      .eq("kind", "challenge");

    const completedLessons = new Set(
      ((publishedRows ?? []) as { id: string; lesson_id: string }[])
        .filter((row) => submitted.has(row.id))
        .map((row) => row.lesson_id),
    );

    const sequence = (progressRows ?? []) as { id: string; lesson_id: string }[];
    const publishedLessons = new Set(
      ((publishedRows ?? []) as { id: string; lesson_id: string }[]).map((row) => row.lesson_id),
    );

    const decision = decideLessonAccess(
      sequence.map((row) => ({
        id: row.id,
        completed: completedLessons.has(row.lesson_id),
        // Study state does not affect access: available, studied and waiting are all
        // open. Only completion gates the lessons that follow.
        studied: false,
        hasPublishedAssessment: publishedLessons.has(row.lesson_id),
      })),
      assignment.id,
    );

    if (!decision.allowed) redirect(`/student/quest/${decision.redirectTo}`);
  }

  const lesson = firstRow<LessonRow>(assignment.lessons as LessonRow | LessonRow[] | null);
  const classroom = firstRow<{ name: string }>(assignment.classrooms as { name: string } | { name: string }[] | null);

  const { data: objectiveRows } = await supabase
    .from("lesson_objectives")
    .select("statement")
    .eq("lesson_id", assignment.lesson_id)
    .eq("approved", true)
    .order("position", { ascending: true });

  const { data: studyRow } = await supabase
    .from("lesson_study_progress")
    .select("assignment_id")
    .eq("student_id", user.id)
    .eq("assignment_id", assignment.id)
    .maybeSingle();

  // Every published activity for this lesson: the initial challenge, any targeted
  // practice, and the follow-up check. Each has its own questions and its own result.
  const { data: assessmentRows } = await supabase
    .from("assessments")
    .select("id, title, kind")
    .eq("lesson_id", assignment.lesson_id)
    .eq("status", "published");
  const assessments = ((assessmentRows ?? []) as Assessment[]).sort((left, right) => {
    const order = { challenge: 0, practice: 1, follow_up: 2 };
    return order[left.kind] - order[right.kind];
  });
  const assessmentIds = assessments.map((assessment) => assessment.id);

  const { data: questionRows } = assessmentIds.length
    ? await supabase.from("questions").select("id, assessment_id, position, kind, prompt, options").in("assessment_id", assessmentIds).order("position", { ascending: true })
    : { data: [] };
  const questions = (questionRows ?? []) as Question[];
  const questionsByAssessment = new Map<string, Question[]>();
  for (const question of questions) {
    questionsByAssessment.set(question.assessment_id, [...(questionsByAssessment.get(question.assessment_id) ?? []), question]);
  }

  const { data: submissionRows } = assessmentIds.length
    ? await supabase
      .from("submissions")
      .select("id, assessment_id, score, total, xp_awarded, submitted_at")
      .in("assessment_id", assessmentIds)
      .eq("student_id", user.id)
      .order("submitted_at", { ascending: false })
    : { data: [] };
  const latestByAssessment = new Map<string, Submission>();
  for (const submission of (submissionRows ?? []) as Submission[]) {
    if (!latestByAssessment.has(submission.assessment_id)) latestByAssessment.set(submission.assessment_id, submission);
  }

  const submissionIds = Array.from(latestByAssessment.values()).map((submission) => submission.id);
  const { data: answerRows } = submissionIds.length
    ? await supabase
      .from("student_answers")
      .select("submission_id, question_id, choice_index, is_correct, correct_index, explanation")
      .in("submission_id", submissionIds)
    : { data: [] };
  const answersBySubmission = new Map<string, Map<string, AnswerRow>>();
  for (const answer of (answerRows ?? []) as AnswerRow[]) {
    const bucket = answersBySubmission.get(answer.submission_id) ?? new Map<string, AnswerRow>();
    bucket.set(answer.question_id, answer);
    answersBySubmission.set(answer.submission_id, bucket);
  }

  const { data: companionRows } = await supabase
    .from("companion_messages")
    .select("question, answer, refused, created_at")
    .eq("student_id", user.id)
    .eq("assignment_id", assignment.id)
    .order("created_at", { ascending: false })
    .limit(4);
  const companionTurns = ((companionRows ?? []) as { question: string; answer: string; refused: boolean; created_at: string }[]).reverse();


  const studied = Boolean(studyRow);
  const challenge = assessments.find((assessment) => assessment.kind === "challenge");
  const challengeSubmitted = challenge ? latestByAssessment.has(challenge.id) : false;

  return <section className="mx-auto w-full">
    <header>
    <Link className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-ink-soft underline-offset-4 hover:underline" href="/student"><Icon name="arrow-left" size={16} />{m.home}</Link>
    <p className="mt-2 text-sm text-ink-muted">{classroom?.name ?? m.fallbackClass}</p>
    <h1 className="s-title">{lesson?.title ?? m.fallbackTitle}</h1>

    {query.error && <p className="mt-4 rounded-lg bg-danger-50 px-4 py-3 text-sm text-danger-700" role="alert">{query.error}</p>}
    {query.submitted && (
      <p className="mt-4 rounded-lg bg-leaf-50 px-4 py-3 text-sm font-semibold text-plant-700" role="status">
        {m.submitted}
      </p>
    )}

    </header>

    <div className="mt-5 grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
      <div className="min-w-0 space-y-5 lg:col-start-1 lg:row-start-1">

    <article className="rounded-xl border border-line bg-surface p-5 sm:p-7">
      <h2 className="text-xl font-semibold text-ink">{m.lessonHeading}</h2>
      {lesson?.content?.trim() ? (
        <LessonText className="mt-4" content={lesson.content} />
      ) : (
        <p className="mt-4 rounded-xl border border-dashed border-line-strong p-4 text-sm leading-6 text-ink-muted">
          {m.noContent}
        </p>
      )}
      {!studied && (
        <form action={markLessonStudiedFromForm} className="mt-5">
          <input name="assignmentId" type="hidden" value={assignment.id} />
          <button className="pop" type="submit">
            {m.markStudied}
          </button>
          <p className="mt-2 text-xs leading-5 text-ink-muted">
            {challengeSubmitted
              ? m.studiedAfterChallenge
              : m.studySeparate}
          </p>
        </form>
      )}
      {studied && <p className="mt-5 inline-flex items-center gap-2 rounded-full bg-lime-100 px-4 py-2 text-sm font-medium text-forest-700"><Icon name="check" size={16} />{m.studied}</p>}
    </article>

    {/* Learning Companion — grounded in this lesson, never in the answer key */}
    <CompanionJump />


    {assessments.length === 0 && (
      <p className="mt-5 rounded-lg border border-dashed border-line-strong p-6 text-sm leading-6 text-ink-muted">
        {m.noActivity}
      </p>
    )}

    {assessments.map((assessment) => {
      const items = questionsByAssessment.get(assessment.id) ?? [];
      const submission = latestByAssessment.get(assessment.id);
      const answers = submission ? answersBySubmission.get(submission.id) : undefined;
      const label = kindLabel[assessment.kind];
      const maxXp = xpForQuestions(items.length, items.length);
      // A published activity can legitimately have no readable questions yet (the
      // teacher is still writing them, or the bank was emptied). The card must still
      // render so the student sees the activity and any existing submission.
      const awaitingQuestions = items.length === 0;

      return <section className="rounded-xl border border-line bg-surface p-5 sm:p-7" key={assessment.id}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-xl font-semibold text-ink">{label.heading || assessment.title}</h2>
          <p className="text-xs font-semibold text-ink-muted">
            {fmt.plural(m.questions, items.length)}{assessment.kind === "challenge" ? fmt.fill(m.upToXp, { xp: fmt.number(maxXp) }) : ""}
          </p>
        </div>

        {awaitingQuestions && (
          <p className="mt-2 rounded-xl border border-dashed border-line-strong p-4 text-sm leading-6 text-ink-muted">
            {submission
              ? m.awaitingSaved
              : m.awaitingNotYet}
          </p>
        )}

        {!submission && !awaitingQuestions && (
          <>
            <p className="mt-1 text-xs leading-5 text-ink-muted">{label.hint}</p>
            <ChallengeForm action={submitChallenge} assessmentId={assessment.id} assignmentId={assignment.id} questions={items.map(({ id, prompt, options }) => ({ id, prompt, options }))} />
            <a className="mt-4 inline-flex min-h-11 items-center gap-2 text-sm font-medium text-plant-700 underline underline-offset-4 lg:hidden" href="#ask"><Icon name="ask" size={20} />{m.stuck}</a>
          </>
        )}

        {submission && (
          <>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-4 rounded-lg bg-forest-700 p-5 text-white">
              <div>
                <p className="text-2xl font-semibold">{fmt.fill(m.score, { score: fmt.number(submission.score), total: fmt.number(submission.total) })}</p>
                <p className="mt-1 text-sm text-white">{fmt.fill(m.submittedAt, { date: fmt.date(submission.submitted_at, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) })}</p>
              </div>
              {submission.xp_awarded > 0 ? <p className="rounded-full bg-gold-300 px-4 py-2 text-base font-semibold text-charcoal">+{fmt.number(submission.xp_awarded)} XP</p> : null}
            </div>
            <ol className="mt-4 space-y-4">
              {items.map((question, index) => {
                const answer = answers?.get(question.id);
                return <li className="rounded-xl border border-line p-4" key={question.id}>
                  <div className="flex items-start justify-between gap-3">
                    <p className="text-sm font-semibold text-ink" dir={textDir(question.prompt)}>
                      {index + 1}. {question.prompt}
                    </p>
                    <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium ${answer?.is_correct ? "bg-lime-100 text-forest-700" : "bg-gold-100 text-ink"}`}>
                      {answer?.is_correct ? m.correct : m.notYet}
                    </span>
                  </div>
                  <p className="mt-2 text-sm text-ink-soft">{m.yourAnswer} <span className="font-semibold" dir={optionDir(answer ? question.options[answer.choice_index] : null, question.prompt)}>{answer ? question.options[answer.choice_index] : "—"}</span></p>
                  {answer && !answer.is_correct && (
                    <p className="mt-1 text-sm text-ink-soft">{m.correctAnswer} <span className="font-semibold" dir={optionDir(question.options[answer.correct_index], question.prompt)}>{question.options[answer.correct_index] ?? "—"}</span></p>
                  )}
                  {answer?.explanation && <p className="mt-2 rounded-lg bg-surface-muted px-3 py-2 text-sm leading-6 text-ink-muted" dir={textDir(answer.explanation)}>{answer.explanation}</p>}
                </li>;
              })}
            </ol>
          </>
        )}
      </section>;
    })}
    </div>
      <aside className="min-w-0 space-y-4 lg:col-start-2 lg:row-start-1">
      {objectiveRows && objectiveRows.length > 0 && (
        <div className="rounded-xl bg-lime-500 p-5 text-charcoal">
          <h2 className="text-lg font-semibold">{m.objectives}</h2>
          <ul className="mt-2 list-disc space-y-1 ps-5 text-sm leading-6">
            {(objectiveRows as { statement: string }[]).map((objective) => <li key={objective.statement}>{objective.statement}</li>)}
          </ul>
        </div>
      )}

        <div className="rounded-xl border border-line bg-surface p-5">
          <h2 className="text-lg font-semibold text-ink">{m.progress.title}</h2>
          <ul className="mt-3 space-y-2">
            <li className={studied ? "flex items-center gap-2.5 rounded-xl border border-leaf-100 bg-leaf-50 px-3 py-2.5 text-sm font-semibold text-leaf-700" : "flex items-center gap-2.5 rounded-xl border border-line bg-canvas px-3 py-2.5 text-sm font-semibold text-ink-muted"}>
              <span aria-hidden="true" className={studied ? "grid size-5 shrink-0 place-items-center rounded-full bg-leaf-600 text-white" : "size-2.5 shrink-0 rounded-full border-2 border-line-strong"}>
                {studied ? <Icon name="check" size={16} /> : null}
              </span>
              {studied ? m.progress.studied : m.progress.notStudied}
            </li>
            <li className={challengeSubmitted ? "flex items-center gap-2.5 rounded-xl border border-leaf-100 bg-leaf-50 px-3 py-2.5 text-sm font-semibold text-leaf-700" : "flex items-center gap-2.5 rounded-xl border border-line bg-canvas px-3 py-2.5 text-sm font-semibold text-ink-muted"}>
              <span aria-hidden="true" className={challengeSubmitted ? "grid size-5 shrink-0 place-items-center rounded-full bg-leaf-600 text-white" : "size-2.5 shrink-0 rounded-full border-2 border-line-strong"}>
                {challengeSubmitted ? <Icon name="check" size={16} /> : null}
              </span>
              {challengeSubmitted ? m.progress.submitted : m.progress.notSubmitted}
            </li>
          </ul>
        </div>


          <ScrollToHash id="ask" />
      <section className="scroll-mt-6 rounded-xl bg-violet-100 p-5 text-ink" id="ask">
        <h2 className="text-lg font-semibold">{m.stuck}</h2>
        <p className="mt-1 text-sm leading-6 text-ink-soft">{m.ask.body}</p>

        {query.askError && <p className="mt-4 rounded-xl bg-danger-50 px-3 py-2 text-xs text-danger-700" role="alert">{query.askError}</p>}

        <form action={askCompanion} className="mt-4">
          <input name="assignmentId" type="hidden" value={assignment.id} />
          <label className="block">
            <span className="sr-only">{m.ask.label}</span>
            <textarea className="min-h-24 w-full resize-none rounded-lg border border-line-strong bg-surface px-4 py-3 text-base text-ink placeholder:text-ink-muted focus:outline-3 focus:outline-violet-500" maxLength={600} name="question" placeholder={m.ask.placeholder} required />
          </label>
          <div className="mt-2 flex items-center justify-between gap-2">
            <span className="text-xs text-ink-soft">{m.ask.mentionHint}</span>
            <button className="press inline-flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-full bg-violet-500 px-4 text-sm font-semibold text-charcoal" type="submit">
              {m.ask.submit}
              <Icon name="arrow-right" size={16} />
            </button>
          </div>
        </form>

      {companionTurns.length > 0 && (
        <ol className="mt-4 space-y-3">
          {companionTurns.map((turn) => (
            <li className={`rounded-xl border bg-surface p-3 ${turn.refused ? "border-gold-100 bg-surface" : "border-line"}`} key={`${turn.created_at}-${turn.question}`}>
              <p className="text-sm font-semibold text-ink">{turn.question}</p>
              <LessonText className="mt-1.5 text-sm leading-6 text-ink-soft" content={turn.answer} />
              {turn.refused && <p className="mt-1 text-xs font-semibold text-gold-700">{m.ask.outside}</p>}
            </li>
          ))}
        </ol>
      )}
    </section>
        </aside>
    </div>
  </section>;
}
