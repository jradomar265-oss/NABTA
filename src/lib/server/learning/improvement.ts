import type { requireActionRole } from "@/lib/auth/action-role";
import type { AssessmentKind } from "@/lib/learning/compare";
import {
  IMPROVEMENT_LIMITATION,
  normalizeObjectiveObservations,
  selectRecommendationCandidates,
  type DismissedRecommendation,
  type LearningOccasion,
  type ObjectiveDefinition,
  type RecommendationActivity,
} from "@/lib/learning/improvement";
import { createRecommendationAuthorization } from "@/lib/server/learning/recommendation-authorization";
import { readAllIn } from "@/lib/supabase/read-all";

type Supabase = Awaited<ReturnType<typeof requireActionRole>>["supabase"];

type SubmissionRow = {
  id: string;
  assessment_id: string;
  submitted_at: string;
};

type AssessmentRow = {
  id: string;
  lesson_id: string;
  title: string;
  kind: AssessmentKind;
  status: string;
};

type QuestionRow = {
  id: string;
  assessment_id: string;
  objective_id: string | null;
};

type AnswerRow = {
  submission_id: string;
  question_id: string;
  is_correct: boolean;
};

type RecommendationRow = {
  id: string;
  objective_id: string;
  classroom_id: string;
  assessment_id: string | null;
  status: "active" | "shown" | "started" | "completed" | "dismissed" | "superseded";
  completed_at: string | null;
  dismissed_at: string | null;
  created_at: string;
};

type Phase5Signal = {
  objective_id: string;
  comparable: boolean;
  verdict: "improved" | "lower" | "unchanged";
  delta_points: number | null;
  evaluated_at: string;
};

export type StudentLearningRecommendation = {
  id: string;
  objectiveId: string;
  statement: string;
  classroomId: string;
  lessonId: string;
  assessmentId: string | null;
  activityTitle: string | null;
  activityKind: AssessmentKind | null;
  status: "active" | "shown" | "started" | "completed";
  rationale: string;
  evidence: {
    answers: number;
    correct: number;
    accuracy: number;
    occasions: number;
    evidenceState: "none" | "insufficient" | "usable";
  };
  comparable: boolean;
  limitations: string[];
  createdAt: string;
  shownAt: string | null;
  startedAt: string | null;
  completedAt: string | null;
  dismissedAt: string | null;
  descriptiveOnly: true;
};

type SafeEvidence = StudentLearningRecommendation["evidence"];

function asNumber(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function safeEvidence(value: unknown): SafeEvidence {
  const record = value && typeof value === "object" ? value as Record<string, unknown> : {};
  const state = record.evidenceState;
  return {
    answers: asNumber(record.answers),
    correct: asNumber(record.correct),
    accuracy: asNumber(record.accuracy),
    occasions: asNumber(record.occasions),
    evidenceState: state === "none" || state === "insufficient" || state === "usable" ? state : "insufficient",
  };
}

async function loadSavedStudentRecommendations(args: {
  supabase: Supabase;
  userId: string;
  objectiveById?: Map<string, ObjectiveDefinition>;
}): Promise<StudentLearningRecommendation[]> {
  const { supabase, userId } = args;
  const { data: savedRows, error: savedError } = await supabase
    .from("learning_recommendations")
    .select("id, objective_id, classroom_id, lesson_id, assessment_id, status, rationale, evidence, comparable, created_at, shown_at, started_at, completed_at, dismissed_at")
    .eq("student_id", userId)
    .in("status", ["active", "shown", "started", "completed"])
    .order("created_at", { ascending: true });
  if (savedError) throw new Error("Saved recommendations could not be loaded.");

  const saved = (savedRows ?? []) as {
    id: string;
    objective_id: string;
    classroom_id: string;
    lesson_id: string;
    assessment_id: string | null;
    status: "active" | "shown" | "started" | "completed";
    rationale: string;
    evidence: unknown;
    comparable: boolean;
    created_at: string;
    shown_at: string | null;
    started_at: string | null;
    completed_at: string | null;
    dismissed_at: string | null;
  }[];
  if (saved.length === 0) return [];

  const objectiveById = args.objectiveById ?? new Map(
    (((await supabase
      .from("lesson_objectives")
      .select("id, statement, lesson_id")
      .in("id", [...new Set(saved.map((row) => row.objective_id))])).data ?? []) as {
        id: string;
        statement: string;
        lesson_id: string;
      }[]).map((row) => [row.id, { id: row.id, statement: row.statement, lessonId: row.lesson_id }] as const),
  );
  const savedAssessmentIds = [...new Set(saved.map((row) => row.assessment_id).filter((id): id is string => Boolean(id)))];
  const { data: savedAssessmentRows } = savedAssessmentIds.length > 0
    ? await supabase.from("assessments").select("id, title, kind").in("id", savedAssessmentIds)
    : { data: [] };
  const savedAssessmentById = new Map(((savedAssessmentRows ?? []) as { id: string; title: string; kind: AssessmentKind }[]).map((row) => [row.id, row]));

  return saved.map((row) => {
    const objective = objectiveById.get(row.objective_id);
    const activity = row.assessment_id ? savedAssessmentById.get(row.assessment_id) : undefined;
    return {
      id: row.id,
      objectiveId: row.objective_id,
      statement: objective?.statement ?? "",
      classroomId: row.classroom_id,
      lessonId: row.lesson_id,
      assessmentId: row.assessment_id,
      activityTitle: activity?.title ?? null,
      activityKind: activity?.kind ?? null,
      status: row.status,
      rationale: row.rationale,
      evidence: safeEvidence(row.evidence),
      comparable: Boolean(row.comparable),
      limitations: [IMPROVEMENT_LIMITATION],
      createdAt: row.created_at,
      shownAt: row.shown_at,
      startedAt: row.started_at,
      completedAt: row.completed_at,
      dismissedAt: row.dismissed_at,
      descriptiveOnly: true,
    };
  });
}

/**
 * Read-only load of already-saved recommendations. This does not calculate,
 * refresh or write recommendations and is safe to use during page rendering.
 */
export async function getStudentLearningRecommendations(args: {
  supabase: Supabase;
  user: { id: string };
}): Promise<StudentLearningRecommendation[]> {
  if (!args.user?.id) throw new Error("Authentication required.");
  return loadSavedStudentRecommendations({
    supabase: args.supabase,
    userId: args.user.id,
  });
}


/**
 * Trusted student refresh workflow.
 *
 * The caller passes only the authenticated user and an optional classroom scope.
 * Candidate generation is entirely server-side; the browser never supplies
 * student identity, evidence, rationale, assessment ownership or timestamps.
 */
export async function refreshStudentLearningRecommendations(args: {
  supabase: Supabase;
  user: { id: string };
  classroomId?: string | null;
}): Promise<StudentLearningRecommendation[]> {
  const { supabase, user } = args;
  if (!user?.id) throw new Error("Authentication required.");
  if (typeof window !== "undefined") throw new Error("The recommendation service is server-only.");

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();
  if (profileError || !profile || profile.role !== "student") {
    throw new Error("Student authorization required.");
  }

  const { data: membershipRows, error: membershipError } = await supabase
    .from("classroom_memberships")
    .select("classroom_id")
    .eq("student_id", user.id);
  if (membershipError) throw new Error("Classroom membership could not be verified.");
  const classroomIds = [...new Set(((membershipRows ?? []) as { classroom_id: string }[]).map((row) => row.classroom_id))];
  if (args.classroomId && !classroomIds.includes(args.classroomId)) {
    throw new Error("The requested classroom is not available to this student.");
  }
  const scopedClassrooms = args.classroomId ? [args.classroomId] : classroomIds;
  if (scopedClassrooms.length === 0) return [];

  const { data: assignmentRows, error: assignmentError } = await supabase
    .from("lesson_assignments")
    .select("id, classroom_id, lesson_id")
    .in("classroom_id", scopedClassrooms);
  if (assignmentError) throw new Error("Assigned lessons could not be loaded.");
  const assignments = (assignmentRows ?? []) as { id: string; classroom_id: string; lesson_id: string }[];
  const lessonIds = [...new Set(assignments.map((assignment) => assignment.lesson_id))];
  if (lessonIds.length === 0) return [];
  const classroomByLesson = new Map<string, string>();
  for (const assignment of assignments) {
    if (!classroomByLesson.has(assignment.lesson_id)) classroomByLesson.set(assignment.lesson_id, assignment.classroom_id);
  }

  const { data: objectiveRows, error: objectiveError } = await supabase
    .from("lesson_objectives")
    .select("id, lesson_id, statement, approved")
    .in("lesson_id", lessonIds)
    .eq("approved", true);
  if (objectiveError) throw new Error("Learning objectives could not be loaded.");
  const objectives: ObjectiveDefinition[] = ((objectiveRows ?? []) as { id: string; lesson_id: string; statement: string }[])
    .map((row) => ({ id: row.id, statement: row.statement, lessonId: row.lesson_id }));
  const objectiveById = new Map(objectives.map((objective) => [objective.id, objective]));
  if (objectives.length === 0) return [];
  const assignmentLessonSet = new Set(lessonIds);

  const { data: submissionRows, error: submissionError } = await supabase
    .from("submissions")
    .select("id, assessment_id, submitted_at")
    .eq("student_id", user.id);
  if (submissionError) throw new Error("Learning evidence could not be loaded.");
  const submissions = (submissionRows ?? []) as SubmissionRow[];
  const submittedAssessmentIds = new Set(submissions.map((submission) => submission.assessment_id));

  const evidenceAssessmentIds = [...new Set(submissions.map((submission) => submission.assessment_id))];
  const { data: evidenceAssessmentRows, error: evidenceAssessmentError } = evidenceAssessmentIds.length > 0
    ? await supabase.from("assessments").select("id, lesson_id, title, kind, status").in("id", evidenceAssessmentIds)
    : { data: [], error: null };
  if (evidenceAssessmentError) throw new Error("Learning activities could not be verified.");
  const evidenceAssessments = new Map(
    ((evidenceAssessmentRows ?? []) as AssessmentRow[])
      .filter((assessment) => assignmentLessonSet.has(assessment.lesson_id))
      .map((assessment) => [assessment.id, assessment]),
  );
  const visibleSubmissions = submissions.filter((submission) => evidenceAssessments.has(submission.assessment_id));
  const submissionIds = visibleSubmissions.map((submission) => submission.id);

  const { data: answerRows, error: answerError } = await readAllIn<AnswerRow>(submissionIds, (batch, from, to) =>
    supabase.from("student_answers").select("submission_id, question_id, is_correct").in("submission_id", batch).order("id").range(from, to));
  if (answerError) throw new Error("Learning evidence could not be loaded.");
  const answers = (answerRows ?? []) as AnswerRow[];
  const answerQuestionIds = [...new Set(answers.map((answer) => answer.question_id))];
  const { data: answerQuestionRows, error: answerQuestionError } = answerQuestionIds.length > 0
    ? await supabase.from("questions").select("id, assessment_id, objective_id").in("id", answerQuestionIds)
    : { data: [], error: null };
  if (answerQuestionError) throw new Error("Learning evidence could not be verified.");
  const answerQuestionById = new Map(((answerQuestionRows ?? []) as QuestionRow[]).map((question) => [question.id, question]));
  const answersBySubmission = new Map<string, AnswerRow[]>();
  for (const answer of answers) {
    answersBySubmission.set(answer.submission_id, [...(answersBySubmission.get(answer.submission_id) ?? []), answer]);
  }

  const observations: LearningOccasion[] = [];
  for (const submission of visibleSubmissions) {
    const assessment = evidenceAssessments.get(submission.assessment_id);
    if (!assessment) continue;
    const submissionAnswers = answersBySubmission.get(submission.id) ?? [];
    const learningAnswers = submissionAnswers
      .map((answer) => {
        const question = answerQuestionById.get(answer.question_id);
        if (!question?.objective_id || !objectiveById.has(question.objective_id)) return null;
        return { objectiveId: question.objective_id, isCorrect: answer.is_correct };
      })
      .filter((answer): answer is { objectiveId: string; isCorrect: boolean } => answer !== null);
    if (learningAnswers.length === 0) continue;
    observations.push({
      occasionId: submission.id,
      assessmentId: submission.assessment_id,
      assessmentKind: assessment.kind,
      submittedAt: submission.submitted_at,
      answers: learningAnswers,
    });
  }

  const { data: publishedRows, error: publishedError } = await supabase
    .from("assessments")
    .select("id, lesson_id, title, kind, status")
    .in("lesson_id", lessonIds)
    .eq("status", "published")
    .in("kind", ["practice", "challenge"]);
  if (publishedError) throw new Error("Published learning activities could not be loaded.");
  const published = (publishedRows ?? []) as AssessmentRow[];
  const publishedIds = published.map((assessment) => assessment.id);
  const { data: activityQuestionRows, error: activityQuestionError } = publishedIds.length > 0
    ? await supabase.from("questions").select("id, assessment_id, objective_id").in("assessment_id", publishedIds)
    : { data: [], error: null };
  if (activityQuestionError) throw new Error("Learning activities could not be verified.");
  const activityQuestionByAssessment = new Map<string, string[]>();
  for (const question of (activityQuestionRows ?? []) as QuestionRow[]) {
    if (!question.objective_id) continue;
    const list = activityQuestionByAssessment.get(question.assessment_id) ?? [];
    list.push(question.objective_id);
    activityQuestionByAssessment.set(question.assessment_id, list);
  }
  const activities: RecommendationActivity[] = published
    .map((assessment) => ({
      assessmentId: assessment.id,
      lessonId: assessment.lesson_id,
      title: assessment.title,
      kind: assessment.kind,
      status: assessment.status,
      objectiveIds: activityQuestionByAssessment.get(assessment.id) ?? [],
    }))
    .filter((activity) => activity.objectiveIds.length > 0)
    // A student submits an activity once, so one already submitted cannot be the next step.
    .filter((activity) => !submittedAssessmentIds.has(activity.assessmentId));

  const { data: recommendationRows, error: recommendationError } = await supabase
    .from("learning_recommendations")
    .select("id, objective_id, classroom_id, assessment_id, status, completed_at, dismissed_at, created_at")
    .eq("student_id", user.id);
  if (recommendationError) throw recommendationError;
  const dismissableRows = (recommendationRows ?? []) as RecommendationRow[];
  const startedRecommendations = dismissableRows.filter(
    (row) =>
      (row.status === "shown" || row.status === "started")
      && row.assessment_id !== null
      && (!args.classroomId || row.classroom_id === args.classroomId),
  );
  const dismissedRecommendations: DismissedRecommendation[] = dismissableRows
    .filter((row) => row.status === "dismissed" && row.dismissed_at)
    .map((row) => ({ objectiveId: row.objective_id, dismissedAt: row.dismissed_at! }));
  const recentlyCompletedObjectives = new Set(
    dismissableRows
      .filter((row) => row.status === "completed" && row.completed_at)
      .filter((row) => {
        const completed = Date.parse(row.completed_at!);
        return Number.isFinite(completed) && completed >= Date.now() - 30 * 24 * 60 * 60 * 1000;
      })
      .map((row) => row.objective_id),
  );

  // Completion is recorded only when a genuine submission already exists for the
  // recommendation's linked assessment. Opening an activity never marks completion.
  const latestSubmissionByAssessment = new Map<string, { id: string; at: number }>();
  for (const submission of [...visibleSubmissions].sort((left, right) => left.submitted_at.localeCompare(right.submitted_at))) {
    latestSubmissionByAssessment.set(submission.assessment_id, { id: submission.id, at: Date.parse(submission.submitted_at) });
  }
  for (const recommendation of startedRecommendations) {
    const latest = recommendation.assessment_id
      ? latestSubmissionByAssessment.get(recommendation.assessment_id)
      : undefined;
    // Work done before the recommendation existed does not complete it.
    if (!latest || !(latest.at >= Date.parse(recommendation.created_at))) continue;
    const submissionId = latest.id;
    const { error: completionError } = await supabase.rpc("record_learning_recommendation_completion", {
      p_recommendation_id: recommendation.id,
      p_submission_id: submissionId,
    });
    if (completionError) throw new Error("Recommendation completion could not be recorded.");
    recentlyCompletedObjectives.add(recommendation.objective_id);
  }

  const { data: signalRows, error: signalError } = await supabase.rpc("student_improvement_signals");
  if (signalError) throw new Error("Improvement evidence could not be verified.");
  const nowMs = Date.now();
  const recentImprovedObjectives = new Set(
    ((signalRows ?? []) as Phase5Signal[])
      .filter((signal) => signal.comparable && signal.verdict === "improved")
      .filter((signal) => {
        const evaluated = Date.parse(signal.evaluated_at);
        return Number.isFinite(evaluated) && evaluated >= nowMs - 30 * 24 * 60 * 60 * 1000;
      })
      .map((signal) => signal.objective_id),
  );

  const normalized = normalizeObjectiveObservations({
    now: new Date(nowMs).toISOString(),
    observations,
    objectives,
  });
  // Persistence handles existing active recommendations by updating them in
  // place. Supplying no active rows here keeps a repeated refresh from producing
  // an empty candidate set that would supersede a still-justified recommendation.
  const candidates = selectRecommendationCandidates({
    now: new Date(nowMs).toISOString(),
    observations: normalized,
    activities,
    existingRecommendations: [],
    dismissedRecommendations,
  }).filter((candidate) => !recentImprovedObjectives.has(candidate.objectiveId) && !recentlyCompletedObjectives.has(candidate.objectiveId));

  const candidatePayload = candidates
    .map((candidate) => {
      const classroomId = classroomByLesson.get(candidate.lessonId);
      if (!classroomId) return null;
      return {
        classroomId,
        lessonId: candidate.lessonId,
        objectiveId: candidate.objectiveId,
        assessmentId: candidate.assessmentId,
        source: "objective_gap",
        rationale: candidate.rationale,
        evidence: candidate.evidence,
        evidenceState: candidate.evidence.evidenceState,
        comparable: false,
      };
    })
    .filter((candidate): candidate is NonNullable<typeof candidate> => candidate !== null);

  const authorization = createRecommendationAuthorization(user.id);
  const { error: refreshError } = await supabase.rpc("refresh_learning_recommendations", {
    p_recommendations: candidatePayload,
    p_authorization: authorization.token,
    p_classroom_id: args.classroomId ?? null,
  });
  if (refreshError) throw refreshError;

  return loadSavedStudentRecommendations({
    supabase,
    userId: user.id,
    objectiveById,
  });
}
