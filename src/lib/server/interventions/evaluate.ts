import type { requireActionRole } from "@/lib/auth/action-role";
import { buildAnalysisFacts, type AnswerRow, type QuestionRow } from "@/lib/learning/analysis";
import { checkComparability } from "@/lib/learning/comparability";
import { compareEvidence } from "@/lib/learning/compare";
import { loadClassroomStudentNames } from "@/lib/teacher/classroom-students";

type Supabase = Awaited<ReturnType<typeof requireActionRole>>["supabase"];

type InterventionRow = {
  id: string;
  classroom_id: string;
  lesson_id: string;
  status: string;
  scope: "class" | "student";
  student_id: string | null;
  practice_assessment_id: string | null;
  follow_up_assessment_id: string | null;
};

type QuestionMeta = {
  id: string;
  assessment_id: string;
  objective_id: string | null;
  kind: string;
  prompt: string;
  options: string[];
  difficulty: string | null;
};

type SubmissionRow = {
  id: string;
  student_id: string;
  assessment_id: string;
  submitted_at: string;
};

type AnswerRowDb = {
  submission_id: string;
  question_id: string;
  is_correct: boolean;
  correct_index: number;
};

async function factsForAssessment(
  supabase: Supabase,
  intervention: InterventionRow,
  assessmentId: string,
  questions: QuestionMeta[],
  submissions: SubmissionRow[],
  answers: AnswerRowDb[],
  objectiveStatements: Map<string, string>,
  students: { id: string; displayName: string }[],
) {
  const assessmentQuestions = questions.filter((question) => question.assessment_id === assessmentId);
  const questionIds = new Set(assessmentQuestions.map((question) => question.id));
  const submissionRows = submissions.filter((submission) => submission.assessment_id === assessmentId);
  const submissionIds = new Set(submissionRows.map((submission) => submission.id));
  const byId = new Map(submissionRows.map((submission) => [submission.id, submission]));
  const questionById = new Map(assessmentQuestions.map((question) => [question.id, question]));

  const factsAnswers: AnswerRow[] = answers
    .filter((answer) => submissionIds.has(answer.submission_id) && questionIds.has(answer.question_id))
    .map((answer) => {
      const question = questionById.get(answer.question_id)!;
      return {
        questionId: answer.question_id,
        objectiveId: question.objective_id,
        choiceIndex: 0,
        correctIndex: answer.correct_index,
        isCorrect: answer.is_correct,
        options: question.options,
        studentId: byId.get(answer.submission_id)!.student_id,
        submittedAt: byId.get(answer.submission_id)!.submitted_at,
      };
    });

  const objectiveIds = [...new Set(assessmentQuestions.map((question) => question.objective_id).filter((id): id is string => Boolean(id)))];
  return buildAnalysisFacts({
    classroom: { id: intervention.classroom_id, name: "Class" },
    lessons: [{ id: intervention.lesson_id, title: "Lesson" }],
    objectives: objectiveIds.map((id) => ({ id, statement: objectiveStatements.get(id) ?? "Objective" })),
    questions: assessmentQuestions.map((question): QuestionRow => ({
      id: question.id,
      objectiveId: question.objective_id,
      options: question.options,
      prompt: question.prompt,
      difficulty: question.difficulty,
    })),
    answers: factsAnswers,
    students,
  });
}

/**
 * Deterministic FollowUpEvaluationV1. Reuses the application comparability and
 * comparison modules; no score movement is persisted unless the assessment pair
 * is comparable and both sides meet the evidence threshold.
 */
export async function evaluateInterventionComparable(args: {
  supabase: Supabase;
  user: { id: string };
  interventionId: string;
}): Promise<string> {
  const { supabase, user, interventionId } = args;
  const { data: intervention, error } = await supabase
    .from("interventions")
    .select("id, classroom_id, lesson_id, status, scope, student_id, practice_assessment_id, follow_up_assessment_id")
    .eq("id", interventionId)
    .eq("teacher_id", user.id)
    .maybeSingle();
  if (error || !intervention) throw new Error("Intervention not found.");
  const i = intervention as InterventionRow;
  if (!["assigned", "completed", "evaluated"].includes(i.status)) throw new Error("Intervention is not assigned.");
  if (!i.follow_up_assessment_id) throw new Error("Follow-up assessment missing.");

  const { data: challenge } = await supabase
    .from("assessments")
    .select("id, lesson_id, kind")
    .eq("lesson_id", i.lesson_id)
    .eq("kind", "challenge")
    .maybeSingle();
  if (!challenge) throw new Error("Baseline challenge missing.");

  const { data: assessmentRows } = await supabase
    .from("assessments")
    .select("id")
    .in("id", [challenge.id, i.follow_up_assessment_id]);
  const assessmentIds = ((assessmentRows ?? []) as { id: string }[]).map((row) => row.id);
  if (!assessmentIds.includes(i.follow_up_assessment_id)) throw new Error("Follow-up assessment not found.");

  const { data: questionRows, error: questionError } = await supabase
    .from("questions")
    .select("id, assessment_id, objective_id, kind, prompt, options, difficulty")
    .in("assessment_id", assessmentIds);
  if (questionError) throw new Error("Questions could not be loaded.");
  const questions = (questionRows ?? []) as QuestionMeta[];

  const { data: membershipRows } = await supabase
    .from("classroom_memberships")
    .select("student_id")
    .eq("classroom_id", i.classroom_id);
  const memberships = (membershipRows ?? []) as { student_id: string }[];
  const scopedMembers = i.scope === "student"
    ? memberships.filter((row) => row.student_id === i.student_id)
    : memberships;
  const studentIds = scopedMembers.map((row) => row.student_id);
  if (studentIds.length === 0) throw new Error("No students are in the intervention scope.");

  const names = await loadClassroomStudentNames(supabase, [i.classroom_id]);
  const nameById = names.ok ? names.byStudentId : new Map<string, string>();
  const students = studentIds.map((id) => ({ id, displayName: nameById.get(id) ?? "Student" }));

  const { data: submissionRows, error: submissionError } = await supabase
    .from("submissions")
    .select("id, student_id, assessment_id, submitted_at")
    .in("assessment_id", assessmentIds)
    .in("student_id", studentIds);
  if (submissionError) throw new Error("Submissions could not be loaded.");
  const submissions = (submissionRows ?? []) as SubmissionRow[];
  const submissionIds = submissions.map((submission) => submission.id);

  const { data: answerRows, error: answerError } = submissionIds.length > 0
    ? await supabase
      .from("student_answers")
      .select("submission_id, question_id, is_correct, correct_index")
      .in("submission_id", submissionIds)
    : { data: [], error: null };
  if (answerError) throw new Error("Answers could not be loaded.");
  const answers = (answerRows ?? []) as AnswerRowDb[];

  const objectiveIds = [...new Set(questions.map((question) => question.objective_id).filter((id): id is string => Boolean(id)))];
  const { data: objectiveRows } = objectiveIds.length > 0
    ? await supabase.from("lesson_objectives").select("id, statement").in("id", objectiveIds)
    : { data: [] };
  const objectiveStatements = new Map(((objectiveRows ?? []) as { id: string; statement: string }[]).map((row) => [row.id, row.statement]));

  const baselineFacts = await factsForAssessment(
    supabase, i, challenge.id, questions, submissions, answers, objectiveStatements, students,
  );
  const followupFacts = await factsForAssessment(
    supabase, i, i.follow_up_assessment_id, questions, submissions, answers, objectiveStatements, students,
  );

  const baselineQuestions = questions.filter((question) => question.assessment_id === challenge.id);
  const followupQuestions = questions.filter((question) => question.assessment_id === i.follow_up_assessment_id);
  const comparability = checkComparability(
    baselineQuestions.map((question) => ({
      id: question.id, objectiveId: question.objective_id, kind: question.kind, prompt: question.prompt, difficulty: question.difficulty,
    })),
    followupQuestions.map((question) => ({
      id: question.id, objectiveId: question.objective_id, kind: question.kind, prompt: question.prompt, difficulty: question.difficulty,
    })),
  );
  const comparison = compareEvidence(baselineFacts, followupFacts, { before: "challenge", after: "follow_up" });
  const comparable = comparability.comparable && comparison.comparable > 0;

  const baselineAttempts = baselineFacts.totals.answers;
  const followupAttempts = followupFacts.totals.answers;
  const baselineAverage = baselineFacts.totals.accuracy === null ? null : Math.round(baselineFacts.totals.accuracy * 1000) / 10;
  const followupAverage = followupFacts.totals.accuracy === null ? null : Math.round(followupFacts.totals.accuracy * 1000) / 10;
  const comparableDeltas = comparison.rows
    .map((row) => row.deltaPoints)
    .filter((delta): delta is number => delta !== null);
  const delta = comparable && comparableDeltas.length > 0
    ? Math.round((comparableDeltas.reduce((sum, value) => sum + value, 0) / comparableDeltas.length) * 10) / 10
    : null;

  const limitations = [
    ...comparability.limitations,
    ...comparability.notes,
    ...comparability.mismatches.map((mismatch) => `${mismatch.area}: ${mismatch.detail}`),
    ...(comparison.incompatibleReason ? [comparison.incompatibleReason] : []),
    ...(baselineAttempts < 3 || followupAttempts < 3 ? ["Fewer than 3 answers on at least one occasion; movement is not treated as reliable."] : []),
  ];

  const evidence = {
    version: "FollowUpEvaluationV1",
    baselineAssessmentId: challenge.id,
    followupAssessmentId: i.follow_up_assessment_id,
    snapshots: {
      baseline: { assessmentId: challenge.id, questionCount: baselineQuestions.length, attempts: baselineAttempts },
      followup: { assessmentId: i.follow_up_assessment_id, questionCount: followupQuestions.length, attempts: followupAttempts },
    },
    comparability,
    objectives: comparison.rows,
    comparison: {
      comparable: comparison.comparable,
      improved: comparison.improved,
      lower: comparison.lower,
      statement: comparison.statement,
      incompatibleReason: comparison.incompatibleReason,
      causalClaim: false,
    },
    causalClaim: false,
  };

  const { data: evaluationId, error: saveError } = await supabase.rpc("save_intervention_evaluation", {
    p_intervention: interventionId,
    p_evaluation: {
      ...evidence,
      baselineAttempts,
      followupAttempts,
      baselineAverage,
      followupAverage,
      delta,
      comparable,
      limitations,
      causalClaim: false,
    },
  });
  if (saveError || !evaluationId) throw new Error("Evaluation could not be saved.");
  return evaluationId as string;
}
