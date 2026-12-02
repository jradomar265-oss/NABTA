import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { submitChallenge } from "@/app/actions/challenges";
import { askCompanion } from "@/app/actions/companion";import { markLessonStudiedFromForm } from "@/app/actions/learning";
import { Icon } from "@/components/ui/icon";
import { LessonText } from "@/features/learning-path/components/lesson-text";
import { CompanionJump } from "@/features/learning-path/components/companion-jump";
import { ScrollToHash } from "@/features/learning-path/components/scroll-to-hash";
import { requireRole } from "@/lib/auth/require-role";
import { decideLessonAccess } from "@/lib/world/progression";
import { createSupabaseServerClient } from "@/lib/supabase/server";

import { xpForQuestions } from "@/lib/learning/xp";

type Params = Promise<{ assignmentId: string }>;
type SearchParams = Promise<{ error?: string; submitted?: string; askError?: string }>;

type LessonRow = { title: string; content: string; learning_objective: string } | null;
type Question = { id: string; assessment_id: string; position: number; kind: "multiple_choice" | "true_false"; prompt: string; options: string[] };
type AnswerRow = { submission_id: string; question_id: string; choice_index: number; is_correct: boolean; correct_index: number; explanation: string };
type Assessment = { id: string; title: string; kind: "challenge" | "practice" | "follow_up" };
type Submission = { id: string; assessment_id: string; score: number; total: number; xp_awarded: number; submitted_at: string };

const KIND_LABEL: Record<Assessment["kind"], { heading: string; hint: string }> = {
  challenge: { heading: "", hint: "Answer every question. Grading happens on the server." },
  practice: { heading: "Practice assigned by your teacher", hint: "This practice is not graded as mastery — it is here to help the idea settle." },
  follow_up: { heading: "Follow-up check", hint: "This check shows what has changed since your first attempt." },
};

function firstRow<T>(value: T | T[] | null): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value;
}

export default async function QuestPage({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  await requireRole("student");
  const { assignmentId } = await params;
  const query = await searchParams;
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
      .eq("status", "published");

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

  return <section className="surface-gradient mx-auto w-full">
    <header className="space-y-3">
    <Link className="press inline-flex min-h-9 items-center gap-1.5 rounded-full border border-line bg-surface px-3.5 text-[13px] font-semibold text-ink-soft hover:border-plant-300" href="/student">Back to Learn</Link>
    <p className="t-micro text-forest-800">{classroom?.name ?? "Class lesson"}</p>
    <h1 className="mt-2 t-page">{lesson?.title ?? "Quest"}</h1>

    {query.error && <p className="mt-4 rounded-lg bg-danger-50 px-4 py-3 text-sm text-danger-700" role="alert">{query.error}</p>}
    {query.submitted && (
      <p className="mt-4 rounded-lg bg-fresh-50 px-4 py-3 text-sm font-semibold text-fresh-600" role="status">
        Your answers were graded on the server. XP is awarded once per activity.
      </p>
    )}

    </header>

    <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,660px)_23rem] lg:items-start lg:justify-center">
      <aside className="min-w-0 space-y-4 rounded-2xl border border-lime-400/50 bg-lime-50/50 p-4 lg:sticky lg:top-6 lg:col-start-2 lg:row-start-1">
      {objectiveRows && objectiveRows.length > 0 && (
        <div className="rounded-2xl border border-line bg-surface p-5">
          <h2 className="t-micro text-forest-800">What you are learning</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-6 text-ink-soft">
            {(objectiveRows as { statement: string }[]).map((objective) => <li key={objective.statement}>{objective.statement}</li>)}
          </ul>
        </div>
      )}

        <div className="rounded-2xl border border-line bg-surface p-5">
          <h2 className="t-micro text-forest-800">Your progress</h2>
          <ul className="mt-3 space-y-2">
            <li className={studied ? "flex items-center gap-2.5 rounded-xl border border-leaf-100 bg-leaf-50 px-3 py-2.5 text-[13px] font-semibold text-leaf-700" : "flex items-center gap-2.5 rounded-xl border border-line bg-canvas px-3 py-2.5 text-[13px] font-semibold text-ink-muted"}>
              <span aria-hidden="true" className={studied ? "grid size-5 shrink-0 place-items-center rounded-full bg-leaf-600 text-white" : "size-2.5 shrink-0 rounded-full border-2 border-line-strong"}>
                {studied ? <Icon name="check" size={16} /> : null}
              </span>
              {studied ? "Lesson studied" : "Lesson not studied yet"}
            </li>
            <li className={challengeSubmitted ? "flex items-center gap-2.5 rounded-xl border border-leaf-100 bg-leaf-50 px-3 py-2.5 text-[13px] font-semibold text-leaf-700" : "flex items-center gap-2.5 rounded-xl border border-line bg-canvas px-3 py-2.5 text-[13px] font-semibold text-ink-muted"}>
              <span aria-hidden="true" className={challengeSubmitted ? "grid size-5 shrink-0 place-items-center rounded-full bg-leaf-600 text-white" : "size-2.5 shrink-0 rounded-full border-2 border-line-strong"}>
                {challengeSubmitted ? <Icon name="check" size={16} /> : null}
              </span>
              {challengeSubmitted ? "Challenge submitted" : "Challenge not submitted"}
            </li>
          </ul>
        </div>


          <ScrollToHash id="ask" />
      <section className="relative scroll-mt-6 overflow-hidden rounded-[1.75rem] border border-white bg-white/90 p-5 shadow-[0_18px_40px_-30px_rgba(13,26,19,.35)] backdrop-blur" id="ask">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-[0.14em] text-forest-700">
            <Icon name="spark" size={16} />
            Study buddy
          </span>
          <span className="rounded-full bg-lime-soft px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-[0.08em] text-forest-800">
            Study Buddy
          </span>
        </div>

        <div className="mt-4 flex flex-col items-center text-center">
          <div className="relative grid size-28 place-items-center">
            <span aria-hidden="true" className="absolute inset-0 rounded-full border border-lime-400/50 bg-lime-400/25" />
            <span aria-hidden="true" className="absolute inset-5 rounded-full border border-lime-400/60 bg-lime-400/35" />
            <span aria-hidden="true" className="relative grid size-14 place-items-center rounded-full bg-white text-forest-800 ring-1 ring-lime-500/60 shadow-[0_14px_28px_-16px_rgba(150,220,79,.85)]">
              <Icon name="spark" size={24} />
            </span>
          </div>
          <h2 className="mt-4 max-w-[20ch] text-balance text-[1.6rem] font-semibold leading-[1.1] tracking-[-0.03em]">
            How can NABTA help you today?
          </h2>
          <p className="mt-2 max-w-[42ch] text-[13px] leading-6 text-ink-muted">
            It explains this lesson and gives hints. It never hands over challenge answers, and your teacher can see what you ask.
          </p>
          {objectiveRows && objectiveRows.length > 0 ? (
            <ul aria-label="This lesson covers" className="mt-4 flex flex-wrap justify-center gap-1.5">
              {(objectiveRows as { statement: string }[]).slice(0, 3).map((objective) => (
                <li className="inline-flex h-8 max-w-[16rem] items-center gap-1.5 rounded-full border border-line bg-white px-3 text-[11px] font-bold text-ink-soft" key={objective.statement}>
                  <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-lime-500" />
                  <span className="truncate">{objective.statement}</span>
                </li>
              ))}
            </ul>
          ) : null}
        </div>

        {query.askError && <p className="mt-4 rounded-2xl bg-danger-50 px-3 py-2 text-xs text-danger-700" role="alert">{query.askError}</p>}

        <form action={askCompanion} className="mt-5 rounded-[1.25rem] border border-line bg-white p-3">
          <input name="assignmentId" type="hidden" value={assignment.id} />
          <label className="block">
            <span className="sr-only">Your question</span>
            <textarea className="min-h-20 w-full resize-none rounded-xl bg-mint-50/70 px-3 py-2 text-sm font-normal outline-none focus:ring-4 focus:ring-lime-500/25" maxLength={600} name="question" placeholder="Ask a question… or reference a lesson with @Lesson title" required />
          </label>
          <div className="mt-2 flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-ink-muted">Hints only · use @Lesson title</span>
            <button className="press inline-flex min-h-11 items-center gap-2 rounded-full bg-lime-500 px-4 text-[13px] font-extrabold text-forest-900 hover:bg-lime-600" type="submit">
              Ask NABTA
              <Icon name="arrow-right" size={16} />
            </button>
          </div>
        </form>

      {companionTurns.length > 0 && (
        <ol className="mt-4 space-y-3">
          {companionTurns.map((turn) => (
            <li className={`rounded-xl border bg-surface p-3 ${turn.refused ? "border-amber-100 bg-surface" : "border-line"}`} key={`${turn.created_at}-${turn.question}`}>
              <p className="text-sm font-semibold text-ink">{turn.question}</p>
              <LessonText className="mt-1.5 text-sm leading-6 text-ink-soft" content={turn.answer} />
              {turn.refused && <p className="mt-1 text-[11px] font-bold uppercase tracking-wide text-amber-700">Outside this lesson</p>}
            </li>
          ))}
        </ol>
      )}
    </section>
        </aside>

      <div className="min-w-0 space-y-5 lg:col-start-1 lg:row-start-1">

    <article className="rounded-2xl border border-lime-400/40 bg-surface p-6 shadow-soft">
      <h2 className="t-section">The lesson</h2>
      {lesson?.content?.trim() ? (
        <LessonText className="mt-4" content={lesson.content} />
      ) : (
        <p className="mt-4 rounded-xl border border-dashed border-line-strong p-4 text-[13px] leading-6 text-ink-muted">
          This lesson has no written material yet. You can still ask NABTA about the topic below.
        </p>
      )}
      {!studied && (
        <form action={markLessonStudiedFromForm} className="mt-5">
          <input name="assignmentId" type="hidden" value={assignment.id} />
          <button className="press min-h-11 rounded-xl border border-brand-600 px-4 text-sm font-bold text-brand-700 hover:bg-fresh-50" type="submit">
            Mark this lesson studied
          </button>
          <p className="mt-2 text-xs leading-5 text-ink-muted">
            {challengeSubmitted
              ? "You already submitted the challenge — you can still mark the lesson studied."
              : "Study progress is separate from the challenge. Marking it studied never scores the challenge for you."}
          </p>
        </form>
      )}
      {studied && <p className="mt-4 text-xs font-semibold text-fresh-600">Studied ✓</p>}
    </article>

    {/* Learning Companion — grounded in this lesson, never in the answer key */}
    <CompanionJump />


    {assessments.length === 0 && (
      <p className="mt-5 rounded-lg border border-dashed border-line-strong p-6 text-sm leading-6 text-ink-muted">
        Your teacher has not published an activity for this lesson yet. Studying it still moves your path forward.
      </p>
    )}

    {assessments.map((assessment) => {
      const items = questionsByAssessment.get(assessment.id) ?? [];
      const submission = latestByAssessment.get(assessment.id);
      const answers = submission ? answersBySubmission.get(submission.id) : undefined;
      const label = KIND_LABEL[assessment.kind];
      const maxXp = xpForQuestions(items.length, items.length);
      // A published activity can legitimately have no readable questions yet (the
      // teacher is still writing them, or the bank was emptied). The card must still
      // render so the student sees the activity and any existing submission.
      const awaitingQuestions = items.length === 0;

      return <section className="rounded-2xl border border-line bg-surface p-6 shadow-soft" key={assessment.id}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="t-section">{label.heading || assessment.title}</h2>
          <p className="text-xs font-semibold text-ink-muted">
            {items.length} questions{assessment.kind === "challenge" ? ` · up to ${maxXp} XP` : ""}
          </p>
        </div>

        {awaitingQuestions && (
          <p className="mt-2 rounded-xl border border-dashed border-line-strong p-4 text-[13px] leading-6 text-ink-muted">
            {submission
              ? "Your submission is saved. This activity has no reviewable questions right now."
              : "This activity is published, but its questions are not available yet. Check back soon."}
          </p>
        )}

        {!submission && !awaitingQuestions && (
          <>
            <p className="mt-1 text-xs leading-5 text-ink-muted">{label.hint}</p>
            <form action={submitChallenge} className="mt-4">
              <input name="assignmentId" type="hidden" value={assignment.id} />
              <input name="assessmentId" type="hidden" value={assessment.id} />
              <ol className="mt-5 space-y-6">
                {items.map((question, index) => (
                  <li className="border-t border-line pt-6 first:border-t-0 first:pt-0" key={question.id}>
                    <fieldset>
                      <legend className="flex items-start gap-2.5 text-[15px] font-semibold leading-6 text-ink">
                        <span aria-hidden="true" className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-lime-50 text-[11px] font-extrabold text-forest-800">{index + 1}</span>
                        <span>{question.prompt}</span>
                      </legend>
                      <div className="mt-3 space-y-2">
                        {question.options.map((option, optionIndex) => (
                          <label className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm has-[:checked]:border-plant-600 has-[:checked]:bg-lime-50 has-[:checked]:shadow-[inset_0_0_0_1px_var(--color-plant-600)]" key={`${question.id}-${optionIndex}`}>
                            <input className="size-4" name={`choice_${question.id}`} required type="radio" value={optionIndex} />
                            <span>{option}</span>
                          </label>
                        ))}
                      </div>
                    </fieldset>
                  </li>
                ))}
              </ol>
              <button className="press mt-6 min-h-12 rounded-xl bg-brand-600 px-6 text-sm font-bold text-white hover:bg-brand-700" type="submit">Submit answers</button>
            </form>
          </>
        )}

        {submission && (
          <>
            <p className="mt-1 text-sm font-bold text-brand-700">
              {submission.score} / {submission.total} correct{submission.xp_awarded > 0 ? ` · ${submission.xp_awarded} XP` : ""}
            </p>
            <p className="text-xs text-ink-muted">Submitted {new Date(submission.submitted_at).toLocaleString()}</p>
            <ol className="mt-4 space-y-4">
              {items.map((question, index) => {
                const answer = answers?.get(question.id);
                return <li className="rounded-xl border border-line p-4" key={question.id}>
                  <div className="flex items-start justify-between gap-3">
                    <p className="text-sm font-semibold text-ink">
                      <span className="mr-2 rounded bg-surface-muted px-1.5 py-0.5 text-[11px] font-bold text-ink-soft">Q{index + 1}</span>
                      {question.prompt}
                    </p>
                    <span className={`shrink-0 rounded px-2 py-0.5 text-[11px] font-bold uppercase ${answer?.is_correct ? "bg-fresh-50 text-fresh-600" : "bg-danger-50 text-danger-700"}`}>
                      {answer?.is_correct ? "Correct" : "Not yet"}
                    </span>
                  </div>
                  <p className="mt-2 text-sm text-ink-soft">Your answer: <span className="font-semibold">{answer ? question.options[answer.choice_index] : "—"}</span></p>
                  {answer && !answer.is_correct && (
                    <p className="mt-1 text-sm text-ink-soft">Correct answer: <span className="font-semibold">{question.options[answer.correct_index] ?? "—"}</span></p>
                  )}
                  {answer?.explanation && <p className="mt-2 rounded-lg bg-surface-muted px-3 py-2 text-sm leading-6 text-ink-muted">{answer.explanation}</p>}
                </li>;
              })}
            </ol>
          </>
        )}
      </section>;
    })}
    </div>
    </div>
  </section>;
}
