"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { requireActionRole } from "@/lib/auth/action-role";

/**
 * Server actions for the private (teacher-only) AI lesson context.
 *
 * Security invariants:
 *  - identity always comes from the session (`requireActionRole("teacher")`),
 *  - every read/write is constrained to lessons the caller owns,
 *  - the AI layer receives lesson material only (never student data, answer keys
 *    or correct-option indices),
 *  - generation persistence is HMAC-signed and atomic: this action never inserts
 *    into `agent_runs`/`lesson_contexts` directly; a SECURITY DEFINER RPC
 *    verifies the signed provenance before writing the audit row + draft version
 *    together, and if server-side signing is missing the action fails closed
 *    before any provider call,
 *  - new versions are immutable; approval only flips a draft to approved and
 *    supersedes the previous approved version (history is never destroyed),
 *  - provider selection is explicit (`AI_PROVIDER=mock|openai`) with no silent
 *    fallback; failures are audited (signed) and never create an approvable context.
 */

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

const uuid = z.string().uuid();

import { isCoreActionSignal } from "@/lib/server/ai-actions/signals";
import { runLessonContextGeneration } from "@/lib/server/ai-actions/lesson-context-core";

export async function generateLessonContext(formData: FormData): Promise<never> {
  const returnTo = safeReturnTo(formData.get("returnTo"));
  const parsed = z.object({ lessonId: uuid }).safeParse({ lessonId: formData.get("lessonId") });
  if (!parsed.success) teacherError(returnTo, "Choose a lesson first.");
  const { supabase, user } = await requireActionRole("teacher");
  try {
    await runLessonContextGeneration({ supabase, user, lessonId: parsed.data.lessonId, returnTo });
  } catch (error) {
    if (!isCoreActionSignal(error)) throw error;
    revalidatePath("/teacher");
    redirect(error.url);
  }
  throw new Error("Lesson-context core finished without a redirect signal.");
}
/**
 * Approves one valid draft version. Supersedes the previously approved version
 * first (the partial unique index allows one approved row per lesson) while
 * preserving the old version's approved_by/approved_at history.
 */
export async function approveLessonContext(formData: FormData): Promise<never> {
  const returnTo = safeReturnTo(formData.get("returnTo"));
  const parsed = z
    .object({ lessonId: uuid, contextId: uuid })
    .safeParse({ lessonId: formData.get("lessonId"), contextId: formData.get("contextId") });
  if (!parsed.success) teacherError(returnTo, "Choose a context version to approve.");

  const { supabase, user } = await requireActionRole("teacher");

  const { data: lesson } = await supabase
    .from("lessons")
    .select("id")
    .eq("id", parsed.data.lessonId)
    .eq("teacher_id", user.id)
    .maybeSingle();
  if (!lesson) teacherError(returnTo, "That lesson could not be found.");

  const { data: context } = await supabase
    .from("lesson_contexts")
    .select("id, lesson_id, teacher_id, version, status, generation_status")
    .eq("id", parsed.data.contextId)
    .eq("lesson_id", lesson.id)
    .eq("teacher_id", user.id)
    .maybeSingle();
  if (!context) teacherError(returnTo, "That context version could not be found.");
  if (context.generation_status !== "succeeded") teacherError(returnTo, "A failed generation cannot be approved.");
  if (context.status !== "draft") teacherError(returnTo, "Only a draft context can be approved.");

  // A single statement on purpose: the migration-019 update guard supersedes the
  // previously approved version inside the same BEFORE UPDATE trigger transaction,
  // so the one-approved-per-lesson index is satisfied atomically. The trigger owns
  // approved_by/approved_at (clients may not write them), which is why only the
  // status transition is sent here.
  const { data: approved, error: approveError } = await supabase
    .from("lesson_contexts")
    .update({ status: "approved" })
    .eq("id", context.id)
    .eq("teacher_id", user.id)
    .eq("status", "draft")
    .select("id, status, approved_at")
    .maybeSingle();
  if (approveError) {
    const message = approveError.message ?? "";
    if (/already approved|supersede/i.test(message)) {
      teacherError(returnTo, "Another context version is already approved. Reload and try again.");
    }
    teacherError(returnTo, "The context version could not be approved.");
  }
  if (!approved) teacherError(returnTo, "That context version is no longer a draft. Reload and try again.");

  revalidatePath("/teacher");
  teacherNotice(returnTo, "context-approved");
}
