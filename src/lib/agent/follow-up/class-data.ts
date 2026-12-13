import type { SupabaseClient } from "@supabase/supabase-js";

import { THRESHOLDS } from "@/lib/learning/analysis";
import { loadClassPlans, summarisePlans } from "@/lib/learning/plans";

import { objectiveResult, type AnswerFact, type ClassResults, type Practice, type QuestionFact } from "./policy";
import { readAllIn } from "@/lib/supabase/read-all";

type AssessmentRow = { id: string; lesson_id: string; kind: "challenge" | "practice" | "follow_up"; intervention_id: string | null; created_at: string };
type QuestionRow = QuestionFact & { assessment_id: string; objective_id: string | null };
type PracticeRow = { id: string; objective_id: string | null; title: string; status: string; follow_up_assessment_id: string | null };

/** Stops the run instead of treating a failed read as "no answers". */
function rows<T>({ data, error }: { data: unknown; error: { message: string } | null }): T[] {
  if (error) throw new Error(`class_data_unavailable: ${error.message}`);
  return (data ?? []) as T[];
}

/**
 * Results and existing practice for one class the teacher leads. Only approved objectives
 * in this teacher's lessons, only this class's students, and only first attempts, because
 * the answers are shown after the first one. No student name or id leaves this function.
 */
export async function loadClassData(
  supabase: SupabaseClient,
  teacherId: string,
  classroomId: string,
): Promise<{ results: ClassResults; practices: Practice[] }> {
  const [assigned, members, practiceRows] = await Promise.all([
    supabase.from("lesson_assignments").select("lessons!inner(id, title)").eq("classroom_id", classroomId).eq("lessons.teacher_id", teacherId),
    supabase.from("classroom_memberships").select("student_id").eq("classroom_id", classroomId),
    supabase.from("interventions").select("id, objective_id, title, status, follow_up_assessment_id")
      .eq("classroom_id", classroomId).eq("teacher_id", teacherId).eq("scope", "class").order("created_at", { ascending: false }),
  ]);
  const lessons = new Map(rows<{ lessons: { id: string; title: string } }>(assigned).map((row) => [row.lessons.id, row.lessons.title]));
  const students = rows<{ student_id: string }>(members).map((row) => row.student_id);
  const interventions = rows<PracticeRow>(practiceRows);
  const lessonIds = [...lessons.keys()];

  const [objectiveRows, assessmentRows, declinedRows] = await Promise.all([
    lessonIds.length ? supabase.from("lesson_objectives").select("id, lesson_id, statement").in("lesson_id", lessonIds).eq("approved", true).order("position") : { data: [], error: null },
    lessonIds.length ? supabase.from("assessments").select("id, lesson_id, kind, intervention_id, created_at").in("lesson_id", lessonIds).order("created_at", { ascending: false }) : { data: [], error: null },
    interventions.length ? supabase.from("main_agent_approvals").select("step_id").or(`status.eq.rejected,and(status.eq.pending,expires_at.lt.${new Date().toISOString()})`).in("step_id", interventions.map((row) => row.id)) : { data: [], error: null },
  ]);
  const objectives = rows<{ id: string; lesson_id: string; statement: string }>(objectiveRows);
  const own = new Set(interventions.map((row) => row.id));
  const assessments = rows<AssessmentRow>(assessmentRows).filter((row) => row.kind === "challenge" || (row.kind === "follow_up" && own.has(row.intervention_id ?? "")));
  const declined = new Set(rows<{ step_id: string }>(declinedRows).map((row) => row.step_id));

  const ids = assessments.map((row) => row.id);
  const questions = ids.length ? rows<QuestionRow>(await supabase.from("questions").select("id, assessment_id, objective_id, prompt, options").in("assessment_id", ids)) : [];
  const submissions = ids.length && students.length
    ? rows<{ id: string; student_id: string }>(await readAllIn(students, (batch, from, to) =>
      supabase.from("submissions").select("id, student_id").in("assessment_id", ids).in("student_id", batch).eq("attempt_no", 1).order("id").range(from, to))) : [];
  const answerRows = rows<{ submission_id: string; question_id: string; choice_index: number; is_correct: boolean }>(
    await readAllIn(submissions.map((row) => row.id), (batch, from, to) =>
      supabase.from("student_answers").select("submission_id, question_id, choice_index, is_correct").in("submission_id", batch).order("id").range(from, to)));

  const studentOf = new Map(submissions.map((row) => [row.id, row.student_id]));
  const questionById = new Map(questions.map((question) => [question.id, question]));
  const answersIn = (assessmentId: string, objectiveId: string | null): AnswerFact[] => answerRows
    .filter((row) => {
      const question = questionById.get(row.question_id);
      return question?.assessment_id === assessmentId && question.objective_id === objectiveId;
    })
    .map((row) => ({ questionId: row.question_id, studentId: studentOf.get(row.submission_id)!, choiceIndex: row.choice_index, isCorrect: row.is_correct }));

  const results = objectives.map((objective, index) => {
    const inLesson = assessments.filter((row) => row.lesson_id === objective.lesson_id);
    return objectiveResult(
      { ref: `objective-${index + 1}`, objectiveId: objective.id, lessonId: objective.lesson_id, lesson: lessons.get(objective.lesson_id) ?? "", objective: objective.statement },
      questions,
      inLesson.filter((row) => row.kind === "challenge").flatMap((row) => answersIn(row.id, objective.id)),
      inLesson.filter((row) => row.kind === "follow_up").map((row) => answersIn(row.id, objective.id)),
    );
  });

  const practices = interventions.map((row, index): Practice => {
    const objective = results.find((item) => item.objectiveId === row.objective_id);
    const answers = row.follow_up_assessment_id ? answersIn(row.follow_up_assessment_id, row.objective_id) : [];
    const followUpStudents = new Set(answers.map((answer) => answer.studentId)).size;
    const withStudents = row.status === "assigned" || row.status === "completed";
    return {
      ref: `practice-${index + 1}`,
      practiceId: row.id,
      objectiveRef: objective?.ref ?? null,
      objective: objective?.objective ?? row.title,
      state: declined.has(row.id) && !withStudents && row.status !== "evaluated" ? "declined" : withStudents ? "with students" : row.status === "evaluated" ? "closed" : "waiting for teacher",
      followUpStudents,
      readyToCompare: withStudents && answers.length >= THRESHOLDS.minAttemptsForHypothesis && followUpStudents >= THRESHOLDS.minStudentsForClassJudgement,
    };
  });

  // Plans are extra context: a failed read leaves them out instead of stopping the run.
  const plans = await loadClassPlans(supabase, classroomId);
  return {
    results: {
      students: students.length,
      studentsWithAnswers: new Set(submissions.map((row) => row.student_id)).size,
      objectives: results,
      plans: plans.ok ? summarisePlans(plans.plans) : null,
    },
    practices,
  };
}