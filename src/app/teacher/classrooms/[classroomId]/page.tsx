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
import { notFound } from "next/navigation";

import { generateLearningAnalysis } from "@/app/actions/analysis";
import { assignIntervention, createIntervention } from "@/app/actions/interventions";
import { requireRole } from "@/lib/auth/require-role";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { resolveLearningAnalyst } from "@/lib/ai";
import type { LearningObservations } from "@/lib/ai";
import { buildAnalysisFacts, type AnalysisFacts, type AnswerRow, type QuestionRow } from "@/lib/learning/analysis";
import type { AssessmentKind } from "@/lib/learning/compare";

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
  const supabase = await createSupabaseServerClient();
  if (!supabase) notFound();

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) notFound();

  const { data: classroom } = await supabase
    .from("classrooms")
    .select("id, name, join_code, grade_level, subject")
    .eq("id", classroomId)
    .eq("teacher_id", user.id)
    .maybeSingle();
  if (!classroom) notFound();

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

    const { data: submissionRows } = await supabase.from("submissions").select("id, student_id, assessment_id").in("assessment_id", assessmentIds);
    submissions.push(...((submissionRows ?? []) as { id: string; student_id: string; assessment_id: string }[]));

    if (submissions.length > 0) {
      const { data: answerRows } = await supabase
        .from("student_answers")
        .select("submission_id, question_id, choice_index, is_correct, correct_index")
        .in("submission_id", submissions.map((submission) => submission.id));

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
    displayName: nameByStudentId.get(row.student_id) ?? "Student",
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

  const analysedAt = latest
    ? new Date(latest.created_at).toLocaleString(undefined, {
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : null;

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
  const objectivesNeedingEvidence = facts.objectives.filter((objective) => objective.attempts < 3).length;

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
        joinCode={classroom.join_code as string}
        lessonCount={lessons.length}
        name={classroom.name as string}
        studentCount={students.length}
        subject={(classroom.subject as string | null) ?? null}
      />

      {query.error && <p className="mt-4 rounded-lg bg-danger-50 px-4 py-3 text-sm text-danger-700" role="alert">{query.error}</p>}
      {query.notice === "analysis-saved" && <p className="mt-4 rounded-lg bg-mint-50 px-4 py-3 text-sm font-semibold text-leaf-700" role="status">Analysis saved. The numbers below were computed from stored answers; the observations are interpretations.</p>}
      {query.notice === "challenges-generated" && <p className="mt-4 rounded-lg bg-mint-50 px-4 py-3 text-sm font-semibold text-leaf-700" role="status">Adapted challenge draft generated. The approved difficulty mix was applied to the next draft only; review and approve it from the teacher studio.</p>}
      {query.notice === "Classroom shop setting saved." && <p className="mt-4 rounded-lg bg-mint-50 px-4 py-3 text-sm font-semibold text-leaf-700" role="status">Classroom shop setting saved.</p>}

      <section className="scroll-mt-28" id="shop-settings">
        <ClassroomShopSettingsPanel
          classroomId={classroomId}
          retryHref={isRetryableLoadError(shopSettingsError) ? `/teacher/classrooms/${classroomId}` : undefined}
          shopEnabled={shopSettings?.shop_enabled === true}
          unavailable={Boolean(shopSettingsError)}
        />
      </section>

      <div className="scroll-mt-28" id="overview">
      <ClassroomSnapshot
        completion={completion}
        lessonCount={lessons.length}
        objectivesNeedingEvidence={objectivesNeedingEvidence}
        objectiveTotal={objectives.length}
        studentCount={students.length}
      />
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Link className="nb-btn nb-btn-light !min-h-10" href={`/teacher/classrooms/${classroomId}/competitions`}>
          Competitions
        </Link>
        <span className="text-[11.5px] font-semibold text-ink-muted">One published challenge per competition · XP and marks from the closed snapshot</span>
      </div>
      <nav aria-label="Classroom sections" className="sticky top-[4.5rem] z-20 mt-4 rounded-full border border-line bg-white/95 px-1.5 py-1.5 shadow-soft backdrop-blur">
        <ul className="flex items-center gap-1 overflow-x-auto">
          {[
            { href: "#overview", label: "Overview" },
            { href: "#lessons", label: "Lessons" },
            { href: "#evidence", label: "Evidence" },
            { href: "#analysis", label: "Analysis" },
            { href: "#interventions", label: "Practice" },
            { href: "#shop-settings", label: "Shop" },
          ].map((item) => (
            <li className="shrink-0" key={item.href}>
              <a className="inline-flex min-h-11 items-center rounded-full px-3.5 text-[12.5px] font-bold text-ink-soft hover:bg-mint-50 hover:text-forest-800" href={item.href}>{item.label}</a>
            </li>
          ))}
        </ul>
      </nav>


      <section className="mt-5 scroll-mt-28 rounded-2xl border border-line bg-white p-6 shadow-soft" id="lessons">
        <p className="t-micro">Section 1</p>
        <h2 className="mt-1 text-xl font-extrabold tracking-[-0.02em]">Assigned lessons</h2>
        <p className="mt-1 text-xs leading-5 text-ink-muted">
          Each lesson shows its objective and challenge state, plus the next step for this class.
        </p>
        <div className="mt-4">
          <AssignedLessons classroomId={classroomId} lessons={lessonCards} />
        </div>
      </section>

      <section className="mt-5 scroll-mt-28 rounded-2xl border border-line bg-white p-6 shadow-soft" id="evidence">
        <p className="t-micro">Section 2</p>
        <h2 className="mt-1 text-xl font-extrabold tracking-[-0.02em]">Objectives &amp; evidence</h2>
        <p className="mt-1 text-xs leading-5 text-ink-muted">
          Accuracy appears only once an objective has three or more recorded answers. Detailed per-student
          performance lives in analytics.
        </p>
        <div className="mt-3">
          <ObjectiveEvidence objectives={facts.objectives} />
        </div>
      </section>

      {/* INTERPRETATION — clearly separated */}
      {/* GENERATION — the one place that runs the analysis on recorded answers */}
      <section className="mt-5 scroll-mt-28 rounded-2xl border border-line bg-white p-5" id="analysis">
        <h2 className="text-base font-extrabold tracking-[-0.01em]">Generate learning analysis</h2>
        <p className="mt-1 max-w-[72ch] text-xs leading-5 text-ink-muted">
          Runs on the answers already recorded for this class and writes observations about them. It never changes
          grades, XP or assignments. Objectives and challenges are generated from each lesson card above.
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
          <form action={generateLearningAnalysis}>
            <input name="classroomId" type="hidden" value={classroom.id as string} />
            <PendingSubmitButton
              className="press inline-flex min-h-11 items-center rounded-lg bg-lime-500 px-4 text-[13px] font-bold text-forest-900 hover:bg-lime-600 disabled:opacity-70"
              pendingLabel="Analysing…"
            >
              {latest ? "Re-run analysis" : "Generate analysis"}
            </PendingSubmitButton>
          </form>
          <p className="text-[11px] font-semibold text-ink-muted">
            {facts.totals.answers} answer{facts.totals.answers === 1 ? "" : "s"} on record
            {latest ? " · last run " + analysedAt : " · not run yet"}
          </p>
        </div>
      </section>
      <section className="mt-3 scroll-mt-28 rounded-2xl border border-line bg-white p-5" id="interpretation">
        <h2 className="text-base font-extrabold tracking-[-0.01em]">Interpretation</h2>
        <p className="mt-1 text-xs leading-5 text-ink-muted">
          Generated observations about the recorded answers. They are hypotheses about this class, not measurements.
        </p>

        <p className="mt-3 rounded-lg bg-mint-50 px-3 py-2 text-xs leading-5 text-leaf-700">
          AI-assisted interpretation. Review the measured evidence before drawing conclusions.
        </p>

        {!latest && <p className="mt-4 text-sm text-ink-muted">No interpretation yet. The measured numbers above are complete without one.</p>}

        {latest && (
          <div className="mt-4 space-y-3">
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
              <span className="text-ink-muted">{latest.provider}{latest.model ? ` · ${latest.model}` : ""}</span>
              <span className="text-ink-muted">{analysedAt}</span>
              {latest.insufficient_evidence && <span className="rounded bg-danger-50 px-2 py-0.5 uppercase text-danger-700">Insufficient evidence</span>}
            </div>

            <p className="text-sm leading-6 text-ink">{latest.observations.summary}</p>

            <ul className="space-y-2">
              {latest.observations.observations.map((observation, index) => (
                <li className="rounded-lg border border-line bg-white px-3 py-2" key={`${observation.objectiveId ?? "none"}-${index}`}>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`rounded px-2 py-0.5 text-[11px] font-bold uppercase ${observation.kind === "strength" ? "bg-leaf-50 text-plant-700" : observation.kind === "gap" ? "bg-danger-50 text-danger-700" : "bg-mint-50 text-ink-muted"}`}>
                      {observation.kind}
                    </span>
                    <span className="text-[11px] font-bold uppercase text-ink-muted">{observation.confidence} confidence</span>
                  </div>
                  <p className="mt-1 text-sm font-semibold text-ink">{observation.statement}</p>
                  <p className="mt-1 text-xs italic text-ink-muted">Evidence: {observation.evidence}</p>
                </li>
              ))}
            </ul>

            {latest.observations.challengeItems.length > 0 && (
              <div className="rounded-lg border border-line bg-white px-3 py-2">
                <p className="text-xs font-bold uppercase tracking-wide text-ink-muted">How the questions behaved</p>
                <ul className="mt-1 space-y-2">
                  {latest.observations.challengeItems.map((item, index) => (
                    <li key={`${item.questionId}-${index}`}>
                      <p className="text-sm font-semibold text-ink">{item.statement}</p>
                      <p className="text-xs italic text-ink-muted">Evidence: {item.evidence}</p>
                      <p className="text-[11px] font-bold uppercase text-ink-muted">{item.confidence} confidence</p>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {latest.observations.difficultyRecommendation && (
              <p className="rounded-lg bg-mint-50 px-3 py-2 text-sm text-leaf-700">
                <span className="font-bold uppercase tracking-wide">{latest.observations.difficultyRecommendation.direction}</span>{" "}
                — {latest.observations.difficultyRecommendation.reason}
              </p>
            )}

            {latest.observations.limitations.length > 0 && (
              <div className="rounded-lg bg-surface-muted px-4 py-3 text-xs leading-5 text-ink-soft">
                <p className="font-bold uppercase tracking-wide">What this analysis cannot tell you</p>
                <ul className="mt-1 list-disc pl-4">
                  {latest.observations.limitations.map((limitation) => <li key={limitation}>{limitation}</li>)}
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
      <section className="mt-3 scroll-mt-28 rounded-2xl border border-line bg-white p-5" id="interventions">
        <h2 className="text-base font-extrabold tracking-[-0.01em]">Targeted practice</h2>
        <p className="mt-1 text-xs text-ink-muted">
          Practice is generated for one objective, then a separate follow-up check measures movement. Nothing is visible to students until you
          approve the intervention and assign it.
        </p>

        {objectiveRows ? (
          <div className="mt-4 flex flex-wrap gap-2">
            {facts.objectives
              .filter((objective) => objective.objectiveId && (objective.status === "gap" || objective.status === "needs-more-evidence"))
              .map((objective) => {
                const lessonForObjective = lessons[0];
                if (!lessonForObjective) return null;
                return (
                  <form action={createIntervention} className="flex flex-wrap items-end gap-2 rounded-lg border border-line p-2" key={objective.objectiveId}>
                    <input name="classroomId" type="hidden" value={classroom.id as string} />
                    <input name="lessonId" type="hidden" value={lessonForObjective.id} />
                    <input name="objectiveId" type="hidden" value={objective.objectiveId as string} />
                    <p className="w-full text-[11px] font-bold text-ink-soft">“{objective.statement.slice(0, 60)}{objective.statement.length > 60 ? "…" : ""}”</p>
                    <label className="text-[10px] font-bold uppercase tracking-wide text-ink-muted">Student scope
                      <select className="mt-1 block min-h-9 rounded-lg border border-line bg-white px-2 text-[12px] font-normal" defaultValue="" name="studentId">
                        <option value="">Whole class</option>
                        {students.map((student) => <option key={student.id} value={student.id}>{student.displayName}</option>)}
                      </select>
                    </label>
                    <button className="press inline-flex min-h-9 items-center rounded-lg border border-plant-600 px-3 text-[11px] font-bold text-plant-700" name="scope" type="submit" value="class">Create class practice</button>
                    <button className="press inline-flex min-h-9 items-center rounded-lg border border-plant-600 px-3 text-[11px] font-bold text-plant-700" name="scope" type="submit" value="student">Create for student</button>
                  </form>
                );
              })}
            {facts.objectives.every((objective) => objective.status !== "gap" && objective.status !== "needs-more-evidence") && (
              <p className="text-xs text-ink-muted">No objective is currently flagged for practice. Generate a learning analysis after more answers arrive.</p>
            )}
          </div>
        ) : null}

        {interventions.length > 0 && (
          <ul className="mt-4 space-y-2">
            {interventions.map((intervention) => (
              <li className="rounded-lg border border-line px-3 py-2" key={intervention.id}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-forest-800">{intervention.title}</p>
                  <span className={`rounded px-2 py-0.5 text-[11px] font-bold uppercase ${intervention.status === "assigned" ? "bg-leaf-50 text-plant-700" : intervention.status === "approved" ? "bg-water-50 text-water-700" : "bg-amber-50 text-amber-700"}`}>
                    {intervention.status}
                  </span>
                </div>
                <p className="mt-1 text-xs text-ink-muted">{intervention.rationale}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {intervention.status === "draft" && (
                    <Link className="press inline-flex min-h-11 items-center rounded-lg border border-plant-600 px-3 text-[12px] font-bold text-plant-700 hover:bg-mint-50" href={`/teacher/interventions/${intervention.id}`}>
                      {intervention.reviewed_at ? "Review and approve" : "Review questions"}
                    </Link>
                  )}
                  {intervention.status === "approved" && (
                    <form action={assignIntervention}>
                      <input name="interventionId" type="hidden" value={intervention.id} />
                      <input name="classroomId" type="hidden" value={classroomId} />
                      <button className="press inline-flex min-h-11 items-center rounded-lg bg-lime-500 px-3 text-[12px] font-bold text-forest-900 hover:bg-lime-600" type="submit">Assign to class</button>
                    </form>
                  )}
                  {intervention.status === "assigned" && <Link className="press inline-flex min-h-11 items-center text-[12px] font-bold text-plant-700 underline" href={`/teacher/interventions/${intervention.id}`}>View evidence / evaluate</Link>}
                </div>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-4 text-[11px] leading-5 text-ink-muted">
          Detailed before-and-after evidence for practice and follow-up lives in Teacher Analytics.
        </p>
        <a
          className="press mt-1 inline-flex min-h-11 items-center font-bold text-[12px] text-plant-700 underline"
          href={"/teacher/analytics?classroom=" + classroomId}
        >
          Open Teacher Analytics
        </a>
      </section>
    </section>
  );
}
