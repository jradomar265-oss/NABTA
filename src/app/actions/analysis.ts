"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { getI18n } from "@/i18n/server";
import { aiActions } from "@/i18n/messages/ai-actions";
import { requireActionRole } from "@/lib/auth/action-role";

/**
 * Computes the facts for one class, then asks the configured analyst to interpret
 * them.
 *
 * The numbers come from `buildAnalysisFacts` over stored answers — never from the
 * model. The model receives those numbers and returns observations that must pass
 * validation, including the rule that thin evidence cannot be presented as a
 * conclusion. Both are stored, side by side, so a report can always be audited.
 */

import { isCoreActionSignal } from "@/lib/server/ai-actions/signals";
import { runLearningAnalysis } from "@/lib/server/ai-actions/analysis-core";

export async function generateLearningAnalysis(formData: FormData) {
  const parsed = z.object({ classroomId: z.string().uuid() }).safeParse({ classroomId: formData.get("classroomId") });
  const fallback = "/teacher";
  const { m, locale } = await getI18n(aiActions);
  if (!parsed.success) redirect(`${fallback}?error=${encodeURIComponent(m.chooseClass)}`);
  const classroomId = parsed.data.classroomId;
  const page = `/teacher/classrooms/${classroomId}`;
  const { supabase, user } = await requireActionRole("teacher");
  try {
    await runLearningAnalysis({ supabase, user, classroomId, locale });
  } catch (error) {
    if (!isCoreActionSignal(error)) throw error;
    revalidatePath(page);
    redirect(error.url);
  }
}
