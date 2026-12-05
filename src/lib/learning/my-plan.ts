import type { SupabaseClient } from "@supabase/supabase-js";

import type { StepStatus } from "./plans";

/** A student's own plan, as public.my_plan() returns it: content, never questions or answers. */
export type CheckState = { open: boolean; round: number; answers?: number; right?: number; needed?: number; reason: "practice" | "practice_again" | "closed" };

export type MyStep = {
  stepId: string;
  classroomId: string;
  classroomName: string;
  position: number;
  status: StepStatus;
  objective: string;
  lessonId: string;
  lessonTitle: string;
  startStatus: "gap" | "developing";
  startAccuracy: number;
  misconception: string | null;
  hint: string | null;
  checkRounds: number;
  masteredAt: string | null;
  explanation: string | null;
  workedExample: { problem: string; steps: string[]; answer: string } | null;
  teacherNote: string | null;
  teacherLink: string | null;
  practiceAnswers: number;
  practiceRight: number;
  check: CheckState;
  assignmentId: string | null;
};

export type PracticeQuestion = { questionId: string; prompt: string; kind: "multiple_choice" | "true_false"; options: string[]; difficulty: "easy" | "medium" | "hard"; hint: string };
export type CheckQuestion = { questionId: string; prompt: string; kind: "multiple_choice" | "true_false"; options: string[] };

type RawStep = {
  step_id: string; classroom_id: string; classroom_name: string; position: number; status: StepStatus; objective: string;
  lesson_id: string; lesson_title: string; start_status: "gap" | "developing"; start_accuracy: number; misconception: string | null;
  hint: string | null; check_rounds: number; mastered_at: string | null; explanation: string | null;
  worked_example: { problem: string; steps: string[]; answer: string } | null; teacher_note: string | null; teacher_link: string | null;
  practice_answers: number; practice_right: number; check: CheckState; assignment_id: string | null;
};

export async function loadMyPlan(supabase: SupabaseClient): Promise<{ ok: true; steps: MyStep[] } | { ok: false }> {
  const { data, error } = await supabase.rpc("my_plan");
  if (error) return { ok: false };
  return {
    ok: true,
    steps: ((data ?? []) as RawStep[]).map((row) => ({
      stepId: row.step_id,
      classroomId: row.classroom_id,
      classroomName: row.classroom_name,
      position: row.position,
      status: row.status,
      objective: row.objective,
      lessonId: row.lesson_id,
      lessonTitle: row.lesson_title,
      startStatus: row.start_status,
      startAccuracy: row.start_accuracy,
      misconception: row.misconception,
      hint: row.hint,
      checkRounds: row.check_rounds,
      masteredAt: row.mastered_at,
      explanation: row.explanation,
      workedExample: row.worked_example,
      teacherNote: row.teacher_note,
      teacherLink: row.teacher_link,
      practiceAnswers: row.practice_answers,
      practiceRight: row.practice_right,
      check: row.check,
      assignmentId: row.assignment_id,
    })),
  };
}

export async function loadPracticeQuestion(supabase: SupabaseClient, stepId: string): Promise<PracticeQuestion | null> {
  const { data, error } = await supabase.rpc("next_practice_question", { p_step_id: stepId });
  const row = data as { question_id: string | null; prompt: string; kind: PracticeQuestion["kind"]; options: string[]; difficulty: PracticeQuestion["difficulty"]; hint: string } | null;
  if (error || !row?.question_id) return null;
  return { questionId: row.question_id, prompt: row.prompt, kind: row.kind, options: row.options, difficulty: row.difficulty, hint: row.hint };
}

export async function loadCheckQuestions(supabase: SupabaseClient, stepId: string): Promise<CheckQuestion[] | null> {
  const { data, error } = await supabase.rpc("mastery_check_questions", { p_step_id: stepId });
  if (error) return null;
  return ((data ?? []) as { question_id: string; prompt: string; kind: CheckQuestion["kind"]; options: string[] }[])
    .map((row) => ({ questionId: row.question_id, prompt: row.prompt, kind: row.kind, options: row.options }));
}
