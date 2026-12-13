import { teacherAnalytics } from "@/i18n/messages/teacher-analytics";
import { getI18n } from "@/i18n/server";
import { requireRole } from "@/lib/auth/require-role";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { compareEvidence } from "@/lib/learning/compare";
import {
  THRESHOLDS,
  evidenceStateFor as factEvidenceState,
  type AnalysisFacts,
  type ObjectiveFact,
} from "@/lib/learning/analysis";
import {
  activityBuckets,
  challengeCompletion,
  challengeOpportunities,
  filterByRange,
  inScope,
  objectivePerformance,
  pairIntervention,
  sideEvidence,
  studentInsights,
  type ActivityEvent,
  type AssessmentRef,
  type Assignment,
  type Membership,
  type ObjectiveInput,
  type RangeKey,
  type Scope,
  type SubmissionRef,
} from "@/lib/teacher/analytics";
import { withQuietDays, AnalyticsDashboard, type InterventionView } from "@/features/teacher-analytics/components/dashboard";
import { taughtClasses } from "@/lib/teacher/taught-classes";
import { loadClassroomStudentNames } from "@/lib/teacher/classroom-students";
import { readAllIn } from "@/lib/supabase/read-all";

type SearchParams = Promise<{ classroom?: string; range?: string }>;

export const dynamic = "force-dynamic";

export default async function TeacherAnalyticsPage({ searchParams }: { searchParams: SearchParams }) {
  await requireRole("teacher");
  const params = await searchParams;
  const { m } = await getI18n(teacherAnalytics);
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = supabase ? await supabase.auth.getUser() : { data: { user: null } };

  /* --------------------------------------------------------------- reference */

  const { data: classroomRows } = user && supabase
    ? await supabase.from("classrooms").select("id, name").or(await taughtClasses(supabase, user.id)).order("created_at", { ascending: false })
    : { data: [] };
  const classrooms = (classroomRows ?? []) as { id: string; name: string }[];
  const classroomIds = classrooms.map((classroom) => classroom.id);
  const classroomsById = new Map(classrooms.map((classroom) => [classroom.id, classroom.name]));

  // Filters are validated against the teacher's own classrooms — an unknown id falls back to "all".
  const scope: Scope =
    params.classroom && params.classroom !== "all" && classroomsById.has(params.classroom)
      ? { kind: "classroom", id: params.classroom }
      : { kind: "all" };
  const range: RangeKey = params.range === "7" || params.range === "all" ? params.range : "30";
  const now = new Date();

  const scopedClassroomIds = scope.kind === "all" ? classroomIds : [scope.id];

  const { data: memberRows } = scopedClassroomIds.length > 0 && supabase
    ? await supabase.from("classroom_memberships").select("classroom_id, student_id").in("classroom_id", scopedClassroomIds)
    : { data: [] };
  const members: Membership[] = ((memberRows ?? []) as { classroom_id: string; student_id: string }[]).map((row) => ({
    classroomId: row.classroom_id,
    studentId: row.student_id,
  }));
  const studentIds = [...new Set(members.map((member) => member.studentId))];

  const classroomNames = supabase
    ? await loadClassroomStudentNames(supabase, scopedClassroomIds)
    : { ok: false as const, reason: "Server client unavailable." /* i18n-ignore: internal reason, never shown */ };
  const profilesById = classroomNames.ok ? classroomNames.byStudentId : new Map<string, string>();

  // Assignments across the teacher's classrooms, so an objective can be attributed to its class.
  const { data: assignmentRows } = user && supabase
    ? await supabase
      .from("lesson_assignments")
      .select("lesson_id, classroom_id, lessons (id, title)")
      .in("classroom_id", classroomIds.length > 0 ? classroomIds : ["00000000-0000-0000-0000-000000000000"])
    : { data: [] };
  type AssignmentRow = { lesson_id: string; classroom_id: string; lessons: { id: string; title: string } | { id: string; title: string }[] | null };
  const assignmentData = (assignmentRows ?? []) as unknown as AssignmentRow[];
  const assignments: Assignment[] = assignmentData.map((row) => ({ classroomId: row.classroom_id, lessonId: row.lesson_id }));
  const lessonsById = new Map<string, string>();
  for (const row of assignmentData) {
    const lesson = Array.isArray(row.lessons) ? row.lessons[0] : row.lessons;
    if (lesson) lessonsById.set(lesson.id, lesson.title);
  }

  const { data: approvedObjectiveRows } = user && supabase
    ? await supabase
      .from("lesson_objectives")
      .select("id, lesson_id, statement, approved")
      .eq("teacher_id", user.id)
      .eq("approved", true)
    : { data: [] };
  const objectives = ((approvedObjectiveRows ?? []) as { id: string; lesson_id: string; statement: string; approved: boolean }[])
    .map<ObjectiveInput>((row) => ({ id: row.id, lessonId: row.lesson_id, statement: row.statement }));

  const { data: assessmentRows } = user && supabase
    ? await supabase.from("assessments").select("id, lesson_id, kind, status").eq("teacher_id", user.id)
    : { data: [] };
  const assessments: AssessmentRef[] = ((assessmentRows ?? []) as {
    id: string;
    lesson_id: string;
    kind: AssessmentRef["kind"];
    status: string;
  }[]).map((row) => ({ id: row.id, lessonId: row.lesson_id, kind: row.kind, status: row.status }));

  const { data: questionRows } = user && supabase
    ? await supabase.from("questions").select("id, assessment_id, objective_id")
    : { data: [] };
  type QuestionRow = { id: string; assessment_id: string; objective_id: string | null };
  const questions = (questionRows ?? []) as QuestionRow[];
  const questionObjective = new Map<string, string>();
  const assessmentQuestions = new Map<string, Set<string>>();
  for (const question of questions) {
    if (question.objective_id) questionObjective.set(question.id, question.objective_id);
    const set = assessmentQuestions.get(question.assessment_id) ?? new Set<string>();
    set.add(question.id);
    assessmentQuestions.set(question.assessment_id, set);
  }

  /* ------------------------------------------------------------- submissions */

  const db = supabase;
  const { data: submissionRows } = db
    ? await readAllIn(studentIds, (batch, from, to) =>
      db.from("submissions").select("id, student_id, assessment_id, score, total, submitted_at").in("student_id", batch).order("id").range(from, to))
    : { data: [] };
  type SubmissionRow = {
    id: string;
    student_id: string;
    assessment_id: string;
    score: number;
    total: number;
    submitted_at: string;
  };
  const submissionData = (submissionRows ?? []) as SubmissionRow[];
  const submissions: SubmissionRef[] = submissionData.map((row) => ({
    studentId: row.student_id,
    assessmentId: row.assessment_id,
    score: row.score,
    total: row.total,
    submittedAt: row.submitted_at,
  }));

  const submissionById = new Map(submissionData.map((row) => [row.id, row]));
  const submissionIds = submissionData.map((row) => row.id);

  const { data: answerRows } = submissionIds.length > 0 && db
    ? await readAllIn(submissionIds, (batch, from, to) =>
      db.from("student_answers").select("submission_id, question_id, is_correct").in("submission_id", batch).order("id").range(from, to))
    : { data: [] };
  const answers = (answerRows ?? []) as { submission_id: string; question_id: string; is_correct: boolean }[];

  /* ------------------------------------------------------------------ study */

  const { data: studyRows } = supabase && scopedClassroomIds.length > 0
    ? await supabase
      .from("lesson_study_progress")
      .select("student_id, assignment_id, studied_at, lesson_assignments!inner (classroom_id)")
      .in("lesson_assignments.classroom_id", scopedClassroomIds)
    : { data: [] };
  const studies = ((studyRows ?? []) as unknown as {
    student_id: string;
    assignment_id: string;
    studied_at: string;
    lesson_assignments: { classroom_id: string }[] | null;
  }[]).map((row) => ({ ...row, lesson_assignments: row.lesson_assignments?.[0] ?? null }));

  /* ------------------------------------------------------------------ events */

  const submissionEvents: ActivityEvent[] = submissions
    .filter((submission) => {
      const row = submissionData.find((item) => item.student_id === submission.studentId && item.assessment_id === submission.assessmentId);
      return Boolean(row);
    })
    .map((submission) => ({ at: submission.submittedAt, type: "submission" as const }));

  const studyEvents: ActivityEvent[] = studies.map((study) => ({ at: study.studied_at, type: "study" as const }));
  const allEvents = [...studyEvents, ...submissionEvents];

  const inRangeEvents = filterByRange(allEvents, range, now);
  const days = activityBuckets(allEvents, range, now);
  const studiesInRange = inRangeEvents.filter((event) => event.type === "study").length;
  const submissionsInRange = inRangeEvents.filter((event) => event.type === "submission").length;

  /* ------------------------------------------------------------- aggregation */

  const opportunities = challengeOpportunities(scope, members, assignments, assessments);
  const completion = challengeCompletion(opportunities, submissions);

  // Evidence is date-filtered at the submission level; questions and objectives are reference data.
  const rangedSubmissionIds = new Set(
    submissionData
      .filter((row) => (range === "all" ? true : inRange(row.submitted_at, range, now)))
      .map((row) => row.id),
  );

  const objectiveEvidence = new Map<string, { answers: number; correct: number }>();
  const studentEvidence = new Map<string, { answers: number; correct: number; lastActivity: string | null }>();

  for (const answer of answers) {
    if (!rangedSubmissionIds.has(answer.submission_id)) continue;
    const submission = submissionById.get(answer.submission_id);
    if (!submission) continue;

    const objectiveId = questionObjective.get(answer.question_id);
    if (objectiveId) {
      const entry = objectiveEvidence.get(objectiveId) ?? { answers: 0, correct: 0 };
      entry.answers += 1;
      if (answer.is_correct) entry.correct += 1;
      objectiveEvidence.set(objectiveId, entry);
    }

    const student = studentEvidence.get(submission.student_id) ?? { answers: 0, correct: 0, lastActivity: null };
    student.answers += 1;
    if (answer.is_correct) student.correct += 1;
    if (!student.lastActivity || submission.submitted_at > student.lastActivity) {
      student.lastActivity = submission.submitted_at;
    }
    studentEvidence.set(submission.student_id, student);
  }

  // Study activity also counts as "last activity" for a student who has not submitted.
  for (const study of studies) {
    if (!inRange(study.studied_at, range, now) && range !== "all") continue;
    const student = studentEvidence.get(study.student_id) ?? { answers: 0, correct: 0, lastActivity: null };
    if (!student.lastActivity || study.studied_at > student.lastActivity) student.lastActivity = study.studied_at;
    studentEvidence.set(study.student_id, student);
  }

  const objectiveRows = objectivePerformance(scope, objectives, assignments, classroomsById, lessonsById, objectiveEvidence);
  const studentRows = studentInsights(scope, members, classroomsById, profilesById, studentEvidence);

  const uniqueStudents = new Set(members.map((member) => member.studentId)).size;
  const enrolmentPlaces = members.length;

  /* ------------------------------------------------------------ interventions */

  const { data: interventionRows } = supabase
    ? await supabase
      .from("interventions")
      .select("id, classroom_id, lesson_id, objective_id, title, status, practice_assessment_id, follow_up_assessment_id")
      .in("classroom_id", classroomIds.length > 0 ? classroomIds : ["00000000-0000-0000-0000-000000000000"])
      .order("created_at", { ascending: false })
    : { data: [] };
  type InterventionRow = {
    id: string;
    classroom_id: string;
    lesson_id: string;
    objective_id: string | null;
    title: string;
    status: string;
    practice_assessment_id: string | null;
    follow_up_assessment_id: string | null;
  };

  const scopedInterventions = ((interventionRows ?? []) as InterventionRow[]).filter((row) => inScope(scope, row.classroom_id));

  const interventionViews: InterventionView[] = scopedInterventions.map((row) => {
    const objectiveStatement = objectives.find((objective) => objective.id === row.objective_id)?.statement ?? m.fallback.objective;
    const classroomName = classroomsById.get(row.classroom_id) ?? m.fallback.classroom;
    const memberIds = new Set(members.filter((member) => member.classroomId === row.classroom_id).map((member) => member.studentId));

    const pairing = pairIntervention(
      {
        id: row.id,
        classroomId: row.classroom_id,
        lessonId: row.lesson_id,
        objectiveId: row.objective_id,
        title: row.title,
        status: row.status,
        practiceAssessmentId: row.practice_assessment_id,
        followUpAssessmentId: row.follow_up_assessment_id,
      },
      assessments,
    );

    if (!pairing.ok) {
      return {
        id: row.id,
        title: row.title,
        status: row.status,
        classroomName,
        objectiveStatement,
        baseline: null,
        practice: null,
        followUp: null,
        comparison: null,
        unavailableReason: pairing.reason,
      };
    }

    const evidenceFor = (assessmentId: string | null) => {
      if (!assessmentId) return null;
      const questionIds = assessmentQuestions.get(assessmentId) ?? new Set<string>();
      const scopedAnswers = answers
        .filter((answer) => {
          const submission = submissionById.get(answer.submission_id);
          return Boolean(submission) && memberIds.has(submission!.student_id) && submission!.assessment_id === assessmentId;
        })
        .map((answer) => ({ questionId: answer.question_id, isCorrect: answer.is_correct }));
      return sideEvidence(questionObjective, scopedAnswers, questionIds, row.objective_id!);
    };

    const baseline = evidenceFor(pairing.baselineAssessmentId);
    const practice = evidenceFor(pairing.practiceAssessmentId);
    const followUp = evidenceFor(pairing.followUpAssessmentId);

    const lesson = { id: row.lesson_id, title: lessonsById.get(row.lesson_id) ?? m.fallback.lesson };
    const comparison = followUp && baseline
      ? compareEvidence(
          factsForObjective({ objectiveId: row.objective_id!, statement: objectiveStatement, side: baseline, classroom: { id: row.classroom_id, name: classroomName }, lesson }),
          factsForObjective({ objectiveId: row.objective_id!, statement: objectiveStatement, side: followUp, classroom: { id: row.classroom_id, name: classroomName }, lesson }),
          { before: "challenge", after: "follow_up" },
        )
      : null;

    return {
      id: row.id,
      title: row.title,
      status: row.status,
      classroomName,
      objectiveStatement,
      baseline,
      practice,
      followUp,
      comparison,
      unavailableReason: null,
    };
  });

  /* ---------------------------------------------------------------- render */

  return (
    <section className="max-w-7xl">
      <h1 className="text-balance text-3xl font-medium leading-tight text-ink sm:text-4xl">{m.title}</h1>
      <p className="mt-1 max-w-2xl text-base text-ink-muted">{m.intro}</p>

      <div className="mt-6">
        <AnalyticsDashboard
          classrooms={classrooms}
          completion={completion}
          days={withQuietDays(days, range, now)}
          enrolmentPlaces={enrolmentPlaces}
          interventions={interventionViews}
          objectives={objectiveRows}
          range={range}
          scope={scope}
          students={studentRows}
          submissionsInRange={submissionsInRange}
          studiesInRange={studiesInRange}
          uniqueStudents={uniqueStudents}
        />
      </div>
    </section>
  );
}

/** True when the ISO timestamp falls inside the selected rolling window. */
function inRange(value: string, range: RangeKey, now: Date): boolean {
  if (range === "all") return true;
  const days = range === "7" ? 7 : 30;
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - (days - 1));
  return new Date(value) >= start;
}

/**
 * Bridges a computed evidence side into the AnalysisFacts shape that
 * compareEvidence() expects. Accuracy here is a RATIO (0–1), matching analysis.ts.
 */
function factsForObjective(args: {
  objectiveId: string;
  statement: string;
  side: { attempts: number; correct: number; accuracy: number | null };
  classroom: { id: string; name: string };
  lesson: { id: string; title: string };
}): AnalysisFacts {
  const { side } = args;
  const ratio = side.attempts > 0 ? Math.round((side.correct / side.attempts) * 1000) / 1000 : null;
  const objective: ObjectiveFact = {
    objectiveId: args.objectiveId,
    statement: args.statement,
    questions: 0,
    attempts: side.attempts,
    correct: side.correct,
    accuracy: ratio,
    studentsAttempted: 0,
    evidenceState: factEvidenceState(side.attempts),
    topDistractor: null,
    status: side.attempts < THRESHOLDS.minAttemptsForHypothesis ? "needs-more-evidence" : "on-track",
  };
  return {
    classroom: args.classroom,
    lessons: [args.lesson],
    totals: {
      answers: side.attempts,
      correct: side.correct,
      accuracy: ratio,
      studentsWithAnswers: 0,
      questionsAnswered: 0,
    },
    objectives: [objective],
    students: [],
    questions: [],
    evidenceState: factEvidenceState(side.attempts),
    insufficientReasons: [],
    thresholds: THRESHOLDS,
  };
}
