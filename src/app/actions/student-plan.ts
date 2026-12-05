"use server";

import { z } from "zod";

import { requireActionRole } from "@/lib/auth/action-role";
import type { CheckState } from "@/lib/learning/my-plan";

/** Individual plans, phase C: a student's practice answers and mastery checks. Grading happens in the database. */

export type PracticeFeedback =
  | { ok: true; questionId: string; choice: number; correct: boolean; correctIndex: number; explanation: string; check: CheckState }
  | { ok: false; message: string }
  | null;

export async function answerPracticeQuestion(_previous: PracticeFeedback, formData: FormData): Promise<PracticeFeedback> {
  const parsed = z
    .object({ stepId: z.string().uuid(), questionId: z.string().uuid(), choice: z.coerce.number().int().min(0).max(5) })
    .safeParse({ stepId: formData.get("stepId"), questionId: formData.get("questionId"), choice: formData.get("choice") });
  if (!parsed.success) return { ok: false, message: "Choose an answer first." };
  const { supabase } = await requireActionRole("student");
  const { data, error } = await supabase.rpc("answer_practice", {
    p_step_id: parsed.data.stepId,
    p_question_id: parsed.data.questionId,
    p_choice: parsed.data.choice,
  });
  if (error || !data) return { ok: false, message: "That answer could not be saved. Reload the page and try again." };
  const row = data as { correct: boolean; correct_index: number; explanation: string; check: CheckState };
  return { ok: true, questionId: parsed.data.questionId, choice: parsed.data.choice, correct: row.correct, correctIndex: row.correct_index, explanation: row.explanation, check: row.check };
}

export type CheckResult =
  | {
    ok: true;
    passed: boolean;
    right: number;
    total: number;
    round: number;
    status: "active" | "mastered" | "needs_teacher";
    results: { questionId: string; correct: boolean; correctIndex: number; explanation: string; choice: number }[];
  }
  | { ok: false; message: string }
  | null;

export async function submitMasteryCheck(_previous: CheckResult, formData: FormData): Promise<CheckResult> {
  const stepId = z.string().uuid().safeParse(formData.get("stepId"));
  const ids = formData.getAll("questionId").map(String);
  if (!stepId.success || ids.length !== 3 || ids.some((id) => !z.string().uuid().safeParse(id).success)) {
    return { ok: false, message: "Reload the page and try again." };
  }
  const answers: Record<string, number> = {};
  for (const id of ids) {
    const choice = Number(formData.get(`choice-${id}`));
    if (!Number.isInteger(choice) || choice < 0 || choice > 5 || formData.get(`choice-${id}`) === null) {
      return { ok: false, message: "Answer all 3 questions before you check." };
    }
    answers[id] = choice;
  }
  const { supabase } = await requireActionRole("student");
  const { data, error } = await supabase.rpc("submit_mastery_check", { p_step_id: stepId.data, p_answers: answers });
  if (error || !data) return { ok: false, message: "Your check could not be saved. It may already have been sent; reload the page." };
  const row = data as {
    passed: boolean; right: number; total: number; round: number; status: "active" | "mastered" | "needs_teacher";
    results: { question_id: string; correct: boolean; correct_index: number; explanation: string }[];
  };
  return {
    ok: true,
    passed: row.passed,
    right: row.right,
    total: row.total,
    round: row.round,
    status: row.status,
    results: row.results.map((result) => ({
      questionId: result.question_id,
      correct: result.correct,
      correctIndex: result.correct_index,
      explanation: result.explanation,
      choice: answers[result.question_id],
    })),
  };
}
