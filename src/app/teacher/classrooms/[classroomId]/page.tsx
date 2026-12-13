import Link from "next/link";

import { ClassroomHeader } from "@/features/teacher-classroom/components/classroom-header";
import { AssignedLessons } from "@/features/teacher-classroom/components/assigned-lessons";
import { ClassroomSnapshot } from "@/features/teacher-classroom/components/classroom-snapshot";
import { ObjectiveEvidence } from "@/features/teacher-classroom/components/objective-evidence";
import { DifficultyAdaptationPanel } from "@/features/teacher-classroom/components/difficulty-adaptation-panel";
import { ClassroomShopSettingsPanel } from "@/features/economy/components/classroom-shop-settings-panel";
import { isRetryableLoadError } from "@/features/economy/economy-state";
import { PendingSubmitButton } from "@/components/ui/pending-submit-button";
import { loadClassroomStudentNames } from "@/lib/teacher/classroom-students";
import { challengeCompletion, challengeOpportunities } from "@/lib/teacher/analytics";
import { classHasFeature } from "@/lib/schools/features";
import { taughtClasses } from "@/lib/teacher/taught-classes";
import { notFound } from "next/navigation";

import { generateLearningAnalysis } from "@/app/actions/analysis";
import { assignIntervention, createIntervention } from "@/app/actions/interventions";
import { requireRole } from "@/lib/auth/require-role";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { resolveLearningAnalyst } from "@/lib/ai";
import type { LearningObservations } from "@/lib/ai";
import { buildAnalysisFacts, type AnalysisFacts, type AnswerRow, type QuestionRow } from "@/lib/learning/analysis";
import type { AssessmentKind } from "@/lib/learning/compare";
import { localizeEvidence } from "@/features/teacher-analytics/evidence-text";
import { getI18n } from "@/i18n/server";
import { teacherClassroom } from "@/i18n/messages/teacher-classroom";
import { readAllIn } from "@/lib/supabase/read-all";

type Params = Promise<{ classroomId: string }>;
type SearchParams = Promise<{ error?: string; notice?: string }>;

type StoredObservation = LearningObservations;

function firstRow<T>(value: T | T[] | null): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value;
}


export default async function ClassroomAnalyticsPage({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  await requireRole("teacher");
  const { classroomId } = await params;
  const query = await searchParams;
  const { m, fmt, locale } = await getI18n(teacherClassroom);
  const supabase = await createSupabaseServerClient();
  if (!supabase) notFound();

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) notFound();

  const { data: classroom } = await supabase
    .from("classrooms")
    .select("id, name, join_code, grade_level, subject, teacher_id")
    .eq("id", classroomId)
    .or(await taughtClasses(supabase, user.id))
    .maybeSingle();
  if (!classroom) notFound();
  // A colleague who shares the class teaches their own lessons in it. The lead runs everything else.
  const leads = classroom.teacher_id === user.id;
  const [hasAnalysis, hasPractice] = await Promise.all([classHasFeature(supabase, classroomId, "advanced_ai"), classHasFeature(supabase, classroomId, "interventions")]);

  // Read on its own: before the school migrations are applied this column is missing, and the class keeps its code.
  const { data: schoolScope } = await supabase.from("classrooms").select("school_id").eq("id", classroomId).maybeSingle();

  const { data: shopSettings, error: shopSettingsError } = await supabase
    .from("classroom_shop_settings")
    .select("shop_enabled")
    .eq("classroom_id", classroomId)
    .maybeSingle();

  const { data: assignmentRows } = await supabase
    .from("lesson_assignments")
    .select("lesson_id, lessons(id, title)")
    .eq("classroom_id", classroomId);

  const lessons = (assignmentRows ?? [])
    .map((row) => firstRow<{ id: string; title: string }>(row.lessons as { id: string; title: string } | { id: string; title: string }[] | null))
    .filter((lesson): lesson is { id: string; title: string } => Boolean(lesson));
  const lessonIds = Array.from(new Set(lessons.map((lesson) => lesson.id)));

  const { data: objectiveRows } = lessonIds.length
    ? await supabase.from("lesson_objectives").select("id, lesson_id, statement, approved").in("lesson_id", lessonIds).order("position", { ascending: true })
    : { data: [] };
  type ObjectiveRowShape = { id: string; lesson_id: string; statement: string; approved: boolean };
  const allObjectiveRows = (objectiveRows ?? []) as ObjectiveRowShape[];
  // Only approved objectives feed the measured evidence, exactly as before.
  const objectives = allObjectiveRows
    .filter((row) => row.approved)
    .map((row) => ({ id: row.id, statement: row.statement }));
  const approvedObjectivesByLesson = new Map<string, number>();
  for (const row of allObjectiveRows) {
    if (row.approved) approvedObjectivesByLesson.set(row.lesson_id, (approvedObjectivesByLesson.get(row.lesson_id) ?? 0) + 1);
  }

  const { data: assessmentRows } = lessonIds.length
    ? await supabase.from("assessments").select("id, lesson_id, kind, status").in("lesson_id", lessonIds)
    : { data: [] };
  const assessmentKind = new Map(((assessmentRows ?? []) as { id: string; kind: AssessmentKind }[]).map((row) => [row.id, row.kind]));
  const assessmentIds = Array.from(assessmentKind.keys());

  const questions: QuestionRow[] = [];
  const questionProfiles: { assessmentId: string; id: string; objectiveId: string | null; kind: string; prompt: string; difficulty: string | null }[] = [];
  const submissions: { id: string; student_id: string; assessment_id: string }[] = [];
  const answers: (AnswerRow & { submissionId: string })[] = [];

  if (assessmentIds.length > 0) {
    const { data: questionRows } = await supabase.from("questions").select("id, assessment_id, objective_id, options, prompt, kind, difficulty").in("assessment_id", assessmentIds);
    for (const row of (questionRows ?? []) as { id: string; assessment_id: string; objective_id: string | null; options: string[]; prompt: string; kind: string; difficulty: string | null }[]) {
      questions.push({ id: row.id, objectiveId: row.objective_id, options: row.options ?? [], prompt: row.prompt });
      questionProfiles.push({ assessmentId: row.assessment_id, id: row.id, objectiveId: row.objective_id, kind: row.kind, prompt: row.prompt, difficulty: row.difficulty });
    }

    // A lesson can be assigned to several classes: only this class's students count here, as in the saved analysis.
    const { data: classMembers } = await supabase.from("classroom_memberships").select("student_id").eq("classroom_id", classroomId);
    const memberIds = ((classMembers ?? []) as { student_id: string }[]).map((row) => row.student_id);
    const { data: submissionRows } = memberIds.length
      ? await readAllIn<{ id: string; student_id: string; assessment_id: string }>(assessmentIds, (batch, from, to) =>
        supabase.from("submissions").select("id, student_id, assessment_id").in("assessment_id", batch).in("student_id", memberIds).order("id").range(from, to))
      : { data: [] };
    submissions.push(...((submissionRows ?? []) as { id: string; student_id: string; assessment_id: string }[]));

    if (submissions.length > 0) {
      const { data: answerRows } = await readAllIn<{ submission_id: string; question_id: string; choice_index: number; is_correct: boolean; correct_index: number }>(
        submissions.map((submission) => submission.id),
        (batch, from, to) => supabase.from("student_answers").select("submission_id, question_id, choice_index, is_correct, correct_index").in("submission_id", batch).order("id").range(from, to),
      );

      const studentBySubmission = new Map(submissions.map((submission) => [submission.id, submission.student_id]));
      const questionById = new Map(questions.map((question) => [question.id, question]));
      for (const row of (answerRows ?? []) as { submission_id: string; question_id: string; choice_index: number; is_correct: boolean; correct_index: number }[]) {
        const question = questionById.get(row.question_id);
        const studentId = studentBySubmission.get(row.submission_id);
        if (!question || !studentId) continue;
        answers.push({
          questionId: row.question_id,
          objectiveId: question.objectiveId,
          choiceIndex: row.choice_index,
          correctIndex: row.correct_index,
          isCorrect: row.is_correct,
          options: question.options,
          studentId,
          submissionId: row.submission_id,
          submittedAt: "",
        });
      }
    }
  }

  const { data: memberRows } = await supabase
    .from("classroom_memberships")
    .select("student_id")
    .eq("classroom_id", classroomId);
  const classroomNames = await loadClassroomStudentNames(supabase, [classroomId]);
  const nameByStudentId = classroomNames.ok ? classroomNames.byStudentId : new Map<string, string>();
  const students = ((memberRows ?? []) as { student_id: string }[]).map((row) => ({
    id: row.student_id,
    displayName: nameByStudentId.get(row.student_id) ?? m.student,
  }));

  const facts: AnalysisFacts = buildAnalysisFacts({
    classroom: { id: classroom.id as string, name: classroom.name as string },
    lessons,
    objectives,
    questions,
    answers,
    students,
  });

  const { data: analysisRows } = await supabase
    .from("learning_analyses")
    .select("id, provider, model, observations, insufficient_evidence, created_at")
    .eq("classroom_id", classroomId)
    .order("created_at", { ascending: false })
    .limit(1);

  const latest = (analysisRows ?? [])[0] as
    | { id: string; provider: string; model: string; observations: StoredObservation; insufficient_evidence: boolean; created_at: string }
    | undefined;

  const analysedAt = latest ? fmt.dateTime(latest.created_at) : null;

  const { setup } = resolveLearningAnalyst();


  const { data: interventionRows } = await supabase
    .from("interventions")
    .select("id, title, rationale, status, created_at, objective_id, reviewed_at, reviewed_revision, scope")
    .eq("classroom_id", classroomId)
    .order("created_at", { ascending: false });
  const interventions = (interventionRows ?? []) as { id: string; title: string; rationale: string; status: string; created_at: string; objective_id: string | null; reviewed_at: string | null; reviewed_revision: string | null; scope: string }[];

  // Snapshot figures come from the same definitions used by /teacher/analytics, so the
  // two pages can never report different completion numbers for the same classroom.
  const assignmentRefs = ((assignmentRows ?? []) as { lesson_id: string }[]).map((row) => ({
    classroomId,
    lessonId: row.lesson_id,
  }));
  const assessmentRefs = ((assessmentRows ?? []) as { id: string; lesson_id: string; kind: AssessmentKind; status: string }[]).map((row) => ({
    id: row.id,
    lessonId: row.lesson_id,
    kind: row.kind,
    status: row.status,
  }));
  const completion = challengeCompletion(
    challengeOpportunities(
      { kind: "classroom", id: classroomId },
      students.map((student) => ({ classroomId, studentId: student.id })),
      assignmentRefs,
      assessmentRefs,
    ),
    submissions.map((submission) => ({
      studentId: submission.student_id,
      assessmentId: submission.assessment_id,
      score: 0,
      total: 0,
      submittedAt: "",
    })),
  );
  const objectivesNeedingEvidence = facts.objectives.filter((objective) => objective.attempts < 3).length; // i18n-ignore (a comparison, not text)

  // Per-lesson state for the assigned-lesson cards. Challenge state is taken from the
  // stored assessment, never inferred from what was generated.
  const challengeRank = { none: 0, draft: 1, approved: 2, published: 3 } as const;
  const challengeByLesson = new Map<string, "none" | "draft" | "approved" | "published">();
  for (const row of (assessmentRows ?? []) as { lesson_id: string; kind: string; status: string }[]) {
    if (row.kind !== "challenge") continue;
    const state = row.status === "published" ? "published" : row.status === "approved" ? "approved" : "draft";
    const previous = challengeByLesson.get(row.lesson_id) ?? "none";
    if (challengeRank[state] > challengeRank[previous]) challengeByLesson.set(row.lesson_id, state);
  }
  const lessonCards = lessons.map((lesson) => ({
    id: lesson.id,
    title: lesson.title,
    approvedObjectives: allObjectiveRows.filter((row) => row.lesson_id === lesson.id && row.approved).length,
    totalObjectives: allObjectiveRows.filter((row) => row.lesson_id === lesson.id).length,
    challenge: challengeByLesson.get(lesson.id) ?? ("none" as const),
  }));

  return (
    <section className="max-w-7xl">
      <ClassroomHeader
        classroomId={classroomId}
        gradeLevel={(classroom.grade_level as number | null) ?? null}
        leads={leads}
        name={classroom.name as string}
        subject={(classroom.subject as string | null) ?? null}
      />

      {query.error && <p className="mt-4 rounded-lg bg-danger-50 px-4 py-3 text-sm text-danger-700" role="alert">{query.error}</p>}
      {/* Known keys are translated here; other actions (shop, practice) send a sentence already in the teacher's language. */}
      {query.notice ? (
        <p className="mt-4 rounded-lg bg-mint-50 px-4 py-3 text-sm font-semibold text-leaf-700" role="status">
          {query.notice === "analysis-saved"
            ? m.notices.analysisSaved
            : query.notice === "challenges-generated"
              ? m.notices.challengesGenerated
              : query.notice === "Classroom shop setting saved." /* i18n-ignore */
                ? m.notices.shopSaved
                : query.notice.slice(0, 300)}
        </p>
      ) : null}

      <div className="scroll-mt-32" id="overview">
      <ClassroomSnapshot
        completion={completion}
        joinCode={schoolScope?.school_id ? null : (classroom.join_code as string)}
        lessonCount={lessons.length}
        objectivesNeedingEvidence={objectivesNeedingEvidence}
        objectiveTotal={objectives.length}
        studentCount={students.length}
      />
      </div>

      <nav aria-label={m.sections.label} className="sticky top-16 z-20 mt-4 border-b border-line bg-canvas lg:top-0">
        <ul className="flex overflow-x-auto">
          {[
            { href: "#lessons", label: m.sections.lessons },
            { href: "#evidence", label: m.sections.understanding },
            ...(leads ? [{ href: "#analysis", label: m.sections.analysis }, { href: "#interventions", label: m.sections.practice }, { href: "#shop-settings", label: m.sections.shop }] : []),
          ].map((item) => (
            <li className="shrink-0" key={item.href}>
              <a className="inline-flex min-h-12 items-center px-3 text-sm text-ink-muted underline-offset-8 hover:text-ink hover:underline" href={item.href}>{item.label}</a>
            </li>
          ))}
        </ul>
      </nav>

      <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <section className="scroll-mt-32 rounded-xl border border-line bg-surface p-5 sm:p-6" id="lessons">
          <h2 className="text-lg font-semibold text-ink">{m.lessons.title}</h2>
          <AssignedLessons classroomId={classroomId} lessons={lessonCards} />
        </section>

        <section className="scroll-mt-32 rounded-xl border border-line bg-surface p-5 sm:p-6" id="evidence">
          <h2 className="text-lg font-semibold text-ink">{m.evidence.title}</h2>
          <ObjectiveEvidence objectives={facts.objectives} />
        </section>
      </div>

      {leads ? <>
      {/* INTERPRETATION — clearly separated */}
      {/* GENERATION — the one place that runs the analysis on recorded answers */}
      <section className="mt-4 scroll-mt-32 rounded-xl border border-line bg-surface p-5 sm:p-6" id="analysis">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-[62ch]">
            <h2 className="text-lg font-semibold text-ink">{m.analysis.title}</h2>
            <p className="mt-1 text-sm leading-6 text-ink-muted">
              {m.analysis.intro}
            </p>
          </div>
          {hasAnalysis ? <form action={generateLearningAnalysis}>
            <input name="classroomId" type="hidden" value={classroom.id as string} />
            <PendingSubmitButton className="press inline-flex min-h-11 items-center rounded-full bg-plant-600 px-5 text-sm font-semibold text-white hover:bg-plant-700 disabled:opacity-70" pendingLabel={m.analysis.analysing}>
              {latest ? m.analysis.rerun : m.analysis.generate}
            </PendingSubmitButton>
          </form> : <p className="max-w-64 text-sm text-ink-muted">{m.analysis.notInPlan}</p>}
        </div>
        <p className="mt-3 text-sm text-ink-muted" id="interpretation">
          {fmt.fill(latest ? m.analysis.lastRun : m.analysis.notRun, { answers: fmt.plural(m.analysis.answersOnRecord, facts.totals.answers), when: analysedAt ?? "" })}
        </p>

        {latest && (
          <div className="mt-4 space-y-3">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
              <span className="text-ink-muted" dir="ltr">{latest.provider}{latest.model ? ` · ${latest.model}` : ""}</span>
              <span className="text-ink-muted">{analysedAt}</span>
              {latest.insufficient_evidence && <span className="rounded-full bg-danger-50 px-3 py-1 text-danger-700">{m.analysis.insufficient}</span>}
            </div>

            <p className="text-sm leading-6 text-ink" dir="auto">{latest.observations.summary}</p>

            <ul className="space-y-2">
              {latest.observations.observations.map((observation, index) => (
                <li className="rounded-lg border border-line bg-surface px-3 py-2" key={`${observation.objectiveId ?? "none"}-${index}`}>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`rounded-full px-3 py-1 text-xs font-medium capitalize ${observation.kind === "strength" ? "bg-leaf-50 text-plant-700" : observation.kind === "gap" ? "bg-danger-50 text-danger-700" : "bg-mint-50 text-ink-muted"}`}>
                      {m.analysis.kind[observation.kind] ?? observation.kind}
                    </span>
                    <span className="text-xs text-ink-muted">{m.analysis.confidence[observation.confidence] ?? observation.confidence}</span>
                  </div>
                  <p className="mt-1 text-sm font-semibold text-ink" dir="auto">{observation.statement}</p>
                  <p className="mt-1 text-xs italic text-ink-muted">{fmt.fill(m.analysis.evidence, { text: observation.evidence })}</p>
                </li>
              ))}
            </ul>

            {latest.observations.challengeItems.length > 0 && (
              <div className="rounded-lg border border-line bg-surface px-3 py-2">
                <p className="text-xs font-semibold text-ink-muted">{m.analysis.questionsBehaved}</p>
                <ul className="mt-1 space-y-2">
                  {latest.observations.challengeItems.map((item, index) => (
                    <li key={`${item.questionId}-${index}`}>
                      <p className="text-sm font-semibold text-ink" dir="auto">{item.statement}</p>
                      <p className="text-xs italic text-ink-muted">{fmt.fill(m.analysis.evidence, { text: item.evidence })}</p>
                      <p className="text-xs text-ink-muted">{m.analysis.confidence[item.confidence] ?? item.confidence}</p>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {latest.observations.difficultyRecommendation && (
              <p className="rounded-lg bg-mint-50 px-3 py-2 text-sm text-leaf-700">
                <span className="font-semibold">{m.analysis.direction[latest.observations.difficultyRecommendation.direction] ?? latest.observations.difficultyRecommendation.direction}</span>{" "}
                — {latest.observations.difficultyRecommendation.reason}
              </p>
            )}

            {latest.observations.limitations.length > 0 && (
              <div className="rounded-lg bg-surface-muted px-4 py-3 text-xs leading-5 text-ink-soft">
                <p className="font-semibold">{m.analysis.cannotTell}</p>
                <ul className="mt-1 list-disc ps-4">
                  {latest.observations.limitations.map((limitation) => <li key={limitation}>{localizeEvidence(limitation, locale)}</li>)}
                </ul>
              </div>
            )}
          </div>
        )}
      </section>


      <DifficultyAdaptationPanel
        classroomId={classroomId}
        lessons={lessons.map((lesson) => ({
          id: lesson.id,
          title: lesson.title,
          approvedObjectiveCount: approvedObjectivesByLesson.get(lesson.id) ?? 0,
        }))}
        objectives={facts.objectives
          .filter((objective) => objective.objectiveId && objective.attempts > 0)
          .map((objective) => ({
            objectiveId: objective.objectiveId as string,
            attempts: objective.attempts,
            studentsAttempted: objective.studentsAttempted,
          }))}
        recommendation={latest?.observations.difficultyRecommendation ?? null}
        studentsWithAnswers={facts.totals.studentsWithAnswers}
      />
      {/* INTERVENTIONS — teacher approval is mandatory before students see anything */}
      <section className="mt-4 scroll-mt-32 rounded-xl border border-line bg-surface p-5 sm:p-6" id="interventions">
        <h2 className="text-lg font-semibold text-ink">{m.practice.title}</h2>
        <p className="mt-1 max-w-[68ch] text-sm leading-6 text-ink-muted">
          {m.practice.intro}
        </p>

        {!hasPractice ? <p className="mt-4 text-sm text-ink-soft">{m.practice.notInPlan}</p> : objectiveRows ? (
          <div className="mt-4 divide-y divide-line border-y border-line">
            {facts.objectives
              .filter((objective) => objective.objectiveId && (objective.status === "gap" || objective.status === "needs-more-evidence"))
              .map((objective) => {
                const lessonId = allObjectiveRows.find((row) => row.id === objective.objectiveId)?.lesson_id;
                if (!lessonId) return null;
                return (
                  <form action={createIntervention} className="flex flex-wrap items-center gap-3 py-4" key={objective.objectiveId}>
                    <input name="classroomId" type="hidden" value={classroom.id as string} />
                    <input name="lessonId" type="hidden" value={lessonId} />
                    <input name="objectiveId" type="hidden" value={objective.objectiveId as string} />
                    <p className="min-w-0 basis-full text-sm leading-6 text-ink lg:flex-1 lg:basis-0" dir="auto">{objective.statement}</p>
                    <label><span className="sr-only">{m.practice.who}</span>
                      <select className="min-h-11 rounded-full border border-line-strong bg-surface px-4 text-sm text-ink" defaultValue="" name="studentId">
                        <option value="">{m.practice.wholeClass}</option>
                        {students.map((student) => <option key={student.id} value={student.id}>{student.displayName}</option>)}
                      </select>
                    </label>
                    <button className="press inline-flex min-h-11 items-center rounded-full border border-line-strong bg-surface px-5 text-sm font-medium text-ink hover:bg-mint-50" name="scope" type="submit" value="class">{m.practice.createClass}</button>
                    <button className="press inline-flex min-h-11 items-center rounded-full border border-line-strong bg-surface px-5 text-sm font-medium text-ink hover:bg-mint-50" name="scope" type="submit" value="student">{m.practice.createStudent}</button>
                  </form>
                );
              })}
            {facts.objectives.every((objective) => objective.status !== "gap" && objective.status !== "needs-more-evidence") && (
              <p className="py-4 text-sm text-ink-muted">{m.practice.noneFlagged}</p>
            )}
          </div>
        ) : null}

        {interventions.length > 0 && (
          <ul className="mt-4 space-y-2">
            {interventions.map((intervention) => (
              <li className="rounded-lg bg-canvas p-4" key={intervention.id}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-base font-semibold text-ink" dir="auto">{intervention.title}</p>
                  <span className={`rounded-full px-3 py-1 text-xs font-medium capitalize ${intervention.status === "assigned" ? "bg-leaf-50 text-plant-700" : intervention.status === "approved" ? "bg-turquoise-50 text-turquoise-700" : "bg-gold-100 text-ink"}`}>
                    {m.practice.status[intervention.status as keyof typeof m.practice.status] ?? intervention.status}
                  </span>
                </div>
                <p className="mt-1 max-w-[72ch] text-sm leading-6 text-ink-soft" dir="auto">{localizeEvidence(intervention.rationale, locale)}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {intervention.status === "draft" && (
                    <Link className="press inline-flex min-h-11 items-center rounded-full border border-line-strong bg-surface px-5 text-sm font-medium text-ink hover:bg-mint-50" href={`/teacher/interventions/${intervention.id}`}>
                      {intervention.reviewed_at ? m.practice.reviewApprove : m.practice.reviewQuestions}
                    </Link>
                  )}
                  {intervention.status === "approved" && (
                    <form action={assignIntervention}>
                      <input name="interventionId" type="hidden" value={intervention.id} />
                      <input name="classroomId" type="hidden" value={classroomId} />
                      <button className="press inline-flex min-h-11 items-center rounded-full bg-plant-600 px-5 text-sm font-semibold text-white hover:bg-plant-700" type="submit">{m.practice.assign}</button>
                    </form>
                  )}
                  {intervention.status === "assigned" && <Link className="press inline-flex min-h-11 items-center text-xs font-semibold text-plant-700 underline" href={`/teacher/interventions/${intervention.id}`}>{m.practice.viewEvidence}</Link>}
                </div>
              </li>
            ))}
          </ul>
        )}
        <Link className="mt-3 inline-flex min-h-11 items-center text-sm font-medium text-plant-700 underline underline-offset-4" href={"/teacher/analytics?classroom=" + classroomId}>
          {m.practice.beforeAfter}
        </Link>
      </section>

      <section className="mt-5 scroll-mt-32" id="shop-settings">
        <ClassroomShopSettingsPanel
          classroomId={classroomId}
          retryHref={isRetryableLoadError(shopSettingsError) ? `/teacher/classrooms/${classroomId}` : undefined}
          shopEnabled={shopSettings?.shop_enabled === true}
          unavailable={Boolean(shopSettingsError)}
        />
      </section>
      </> : null}
    </section>
  );
}
