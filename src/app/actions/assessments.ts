"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { requireActionRole } from "@/lib/auth/action-role";

/** Only relative /teacher paths may be used as a redirect target. */
function safeReturnTo(value: unknown): string {
  const raw = typeof value === "string" ? value.trim() : "";
  if (!raw.startsWith("/teacher") || raw.startsWith("//")) return "/teacher";
  return raw;
}

function teacherError(returnTo: string, message: string, detail?: string): never {
  const query = new URLSearchParams({ error: message });
  if (detail) query.set("detail", detail.slice(0, 180));
  redirect(`${returnTo}?${query.toString()}`);
}

function teacherNotice(returnTo: string, notice: string): never {
  redirect(`${returnTo}?notice=${notice}`);
}

/** Any change to questions must drop the assessment back to an unapproved draft. */
async function resetToDraft(
  supabase: Awaited<ReturnType<typeof requireActionRole>>["supabase"],
  assessmentId: string,
) {
  await supabase
    .from("assessments")
    .update({ status: "draft", approved_at: null, published_at: null, updated_at: new Date().toISOString() })
    .eq("id", assessmentId);
}

/**
 * Generates challenges from the lesson plus its *approved* objectives.
 *
 * Questions are stored without any correctness flag; the answer key goes to
 * `answer_keys`, which students cannot read. Regenerating replaces questions and
 * always returns the assessment to draft.
 */

import { isCoreActionSignal } from "@/lib/server/ai-actions/signals";
import { runChallengeGeneration } from "@/lib/server/ai-actions/assessments-core";

export async function generateChallenges(formData: FormData): Promise<never> {
  const returnTo = safeReturnTo(formData.get("returnTo"));
  const optionalUuid = z.preprocess((value) => (value === "" || value === null ? undefined : value), z.string().uuid().optional());
  const parsed = z
    .object({ lessonId: z.string().uuid(), classroomId: optionalUuid, confirmDifficulty: z.boolean() })
    .safeParse({
      lessonId: formData.get("lessonId"),
      classroomId: formData.get("classroomId"),
      confirmDifficulty: formData.get("confirmDifficulty") === "true",
    });
  if (!parsed.success) teacherError(returnTo, "Choose a lesson first.");
  const { supabase, user } = await requireActionRole("teacher");
  try {
    await runChallengeGeneration({
      supabase,
      user,
      lessonId: parsed.data.lessonId,
      returnTo,
      difficultyClassroomId: parsed.data.confirmDifficulty ? parsed.data.classroomId : undefined,
      confirmDifficulty: parsed.data.confirmDifficulty,
    });
  } catch (error) {
    if (!isCoreActionSignal(error)) throw error;
    revalidatePath(returnTo);
    redirect(error.url);
  }
  throw new Error("Challenge-generation core finished without a redirect signal.");
}
const questionInput = z.object({
  questionId: z.string().uuid(),
  prompt: z.string().trim().min(10).max(600),
  kind: z.enum(["multiple_choice", "true_false"]),
  options: z.array(z.string().trim().min(1).max(120)).min(2).max(6),
  correctIndex: z.coerce.number().int().min(0).max(5),
  explanation: z.string().trim().min(10).max(600),
});

export async function updateQuestion(formData: FormData) {
  const returnTo = "/teacher";
  const options = String(formData.get("options") ?? "")
    .split("\n")
    .map((option) => option.trim())
    .filter(Boolean);

  const parsed = questionInput.safeParse({
    questionId: formData.get("questionId"),
    prompt: formData.get("prompt"),
    kind: formData.get("kind"),
    options,
    correctIndex: formData.get("correctIndex"),
    explanation: formData.get("explanation"),
  });

  if (!parsed.success) {
    teacherError(returnTo, "Check the question: it needs a prompt, 2–6 distinct options, a valid correct answer and an explanation.");
  }

  const { supabase } = await requireActionRole("teacher");
  const data = parsed.data;

  if (data.correctIndex >= data.options.length) teacherError(returnTo, "The correct answer must be one of the listed options.");
  const normalised = data.options.map((option) => option.toLowerCase());
  if (new Set(normalised).size !== normalised.length) teacherError(returnTo, "Options must be distinct.");
  if (data.kind === "true_false" && data.options.length !== 2) teacherError(returnTo, "A true/false question needs exactly two options.");

  const { data: question } = await supabase
    .from("questions")
    .select("id, assessment_id, options")
    .eq("id", data.questionId)
    .maybeSingle();
  if (!question) teacherError(returnTo, "That question could not be found.");
  const before = (question.options ?? []) as string[];
  const { data: oldKey } = await supabase.from("answer_keys").select("correct_index").eq("question_id", question.id).maybeSingle();
  const optionsChanged =
    before.length !== data.options.length ||
    before.some((option, index) => option !== data.options[index]) ||
    oldKey?.correct_index !== data.correctIndex;

  const { error: updateError } = await supabase
    .from("questions")
    .update({ prompt: data.prompt, kind: data.kind, options: data.options })
    .eq("id", question.id);
  if (updateError) teacherError(returnTo, "That question could not be saved. Please try again.");

  const { error: keyError } = await supabase
    .from("answer_keys")
    .upsert(
      {
        question_id: question.id,
        correct_index: data.correctIndex,
        explanation: data.explanation,
        // The notes follow option positions; new options make them wrong, so they are dropped.
        ...(optionsChanged ? { option_misconceptions: null } : {}),
      },
      { onConflict: "question_id" },
    );
  if (keyError) teacherError(returnTo, "The answer key could not be saved. Please try again.");

  await resetToDraft(supabase, question.assessment_id as string);
  revalidatePath("/teacher");
  revalidatePath("/student");
  teacherNotice(returnTo, "question-saved");
}

export async function deleteQuestion(formData: FormData) {
  const returnTo = "/teacher";
  const parsed = z.object({ questionId: z.string().uuid() }).safeParse({ questionId: formData.get("questionId") });
  if (!parsed.success) teacherError(returnTo, "That question could not be found.");
  const { supabase } = await requireActionRole("teacher");

  const { data: question } = await supabase
    .from("questions")
    .select("id, assessment_id")
    .eq("id", parsed.data.questionId)
    .maybeSingle();
  if (!question) teacherError(returnTo, "That question could not be found.");

  const { error } = await supabase.from("questions").delete().eq("id", question.id);
  if (error) teacherError(returnTo, "That question could not be removed. Please try again.");

  await resetToDraft(supabase, question.assessment_id as string);
  revalidatePath("/teacher");
  revalidatePath("/student");
  teacherNotice(returnTo, "question-removed");
}

/** Teacher approval is mandatory before publishing; status transitions are enforced here, not in the UI. */
export async function approveAssessment(formData: FormData) {
  const returnTo = "/teacher";
  const parsed = z.object({ assessmentId: z.string().uuid() }).safeParse({ assessmentId: formData.get("assessmentId") });
  if (!parsed.success) teacherError(returnTo, "That challenge set could not be found.");
  const { supabase, user } = await requireActionRole("teacher");

  const { data: assessment } = await supabase
    .from("assessments")
    .select("id, teacher_id")
    .eq("id", parsed.data.assessmentId)
    .maybeSingle();
  if (!assessment || assessment.teacher_id !== user.id) teacherError(returnTo, "That challenge set could not be found.");

  const { count } = await supabase
    .from("questions")
    .select("id", { count: "exact", head: true })
    .eq("assessment_id", assessment.id);
  if (!count) teacherError(returnTo, "Add at least one question before approving.");

  const { error } = await supabase
    .from("assessments")
    .update({ status: "approved", approved_at: new Date().toISOString(), updated_at: new Date().toISOString() })
    .eq("id", assessment.id);
  if (error) teacherError(returnTo, "That challenge set could not be approved. Please try again.");

  revalidatePath("/teacher");
  teacherNotice(returnTo, "assessment-approved");
}

export async function publishAssessment(formData: FormData) {
  const returnTo = "/teacher";
  const parsed = z.object({ assessmentId: z.string().uuid() }).safeParse({ assessmentId: formData.get("assessmentId") });
  if (!parsed.success) teacherError(returnTo, "That challenge set could not be found.");
  const { supabase, user } = await requireActionRole("teacher");

  const { data: assessment } = await supabase
    .from("assessments")
    .select("id, status, teacher_id")
    .eq("id", parsed.data.assessmentId)
    .maybeSingle();
  if (!assessment || assessment.teacher_id !== user.id) teacherError(returnTo, "That challenge set could not be found.");
  if (assessment.status !== "approved") teacherError(returnTo, "Approve the challenge set before publishing it to students.");

  const { error } = await supabase
    .from("assessments")
    .update({ status: "published", published_at: new Date().toISOString(), updated_at: new Date().toISOString() })
    .eq("id", assessment.id);
  if (error) teacherError(returnTo, "That challenge set could not be published. Please try again.");

  revalidatePath("/teacher");
  revalidatePath("/student");
  teacherNotice(returnTo, "assessment-published");
}

export async function unpublishAssessment(formData: FormData) {
  const returnTo = "/teacher";
  const parsed = z.object({ assessmentId: z.string().uuid() }).safeParse({ assessmentId: formData.get("assessmentId") });
  if (!parsed.success) teacherError(returnTo, "That challenge set could not be found.");
  const { supabase, user } = await requireActionRole("teacher");

  // Only a published set goes back to "approved". Otherwise this would approve a draft nobody reviewed.
  const { data: changed, error } = await supabase
    .from("assessments")
    .update({ status: "approved", published_at: null, updated_at: new Date().toISOString() })
    .eq("id", parsed.data.assessmentId)
    .eq("teacher_id", user.id)
    .eq("kind", "challenge")
    .eq("status", "published")
    .select("id");
  if (!error && !changed?.length) teacherError(returnTo, "That challenge set is not published.");
  if (error) teacherError(returnTo, "That challenge set could not be unpublished. Please try again.");

  revalidatePath("/teacher");
  revalidatePath("/student");
  teacherNotice(returnTo, "assessment-unpublished");
}
