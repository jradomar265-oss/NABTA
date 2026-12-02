"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { requireActionRole } from "@/lib/auth/action-role";
import {
  refreshStudentLearningRecommendations,
  type StudentLearningRecommendation,
} from "@/lib/server/learning/improvement";

export type RefreshRecommendationsResult =
  | { ok: true; recommendations: StudentLearningRecommendation[] }
  | { ok: false; error: string };

function recommendationError(message: string): never {
  redirect(`/student?recommendationError=${encodeURIComponent(message)}`);
}

const DIAGNOSTIC_MAX_LENGTH = 400;

function sanitizeDiagnostic(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;

  let text = value
    .replace(/[\u0000-\u001F\u007F]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  text = text.replace(
    /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g,
    "[redacted-jwt]",
  );
  text = text.replace(
    /[A-Za-z0-9_~+/=-]{20,}\|[0-9a-f]{32,}/gi,
    "[redacted-token]",
  );
  text = text.replace(
    /\b[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\b/gi,
    "[redacted-id]",
  );
  text = text.replace(/[A-Za-z0-9_~+/=-]{80,}/g, "[redacted-long-value]");

  if (text.length > DIAGNOSTIC_MAX_LENGTH) {
    text = text.slice(0, DIAGNOSTIC_MAX_LENGTH) + "…";
  }
  return text || undefined;
}

function diagnosticField(error: unknown, key: string): unknown {
  if (typeof error !== "object" || error === null) return undefined;
  return (error as Record<string, unknown>)[key];
}

function logRecommendationRefreshDiagnostic(error: unknown): void {
  const diagnostic = {
    code: sanitizeDiagnostic(diagnosticField(error, "code")),
    message: sanitizeDiagnostic(diagnosticField(error, "message")),
    details: sanitizeDiagnostic(diagnosticField(error, "details")),
    hint: sanitizeDiagnostic(diagnosticField(error, "hint")),
  };
  console.error("[recommendation-refresh] diagnostic", diagnostic);
}

/**
 * Browser-callable server action for a student's own recommendation refresh.
 * The browser may pass only an optional classroom scope. Identity, evidence,
 * candidates and authorization tokens are derived server-side.
 */
export async function refreshLearningRecommendations(
  classroomId?: string | null,
): Promise<RefreshRecommendationsResult> {
  const { supabase, user } = await requireActionRole("student");
  try {
    const recommendations = await refreshStudentLearningRecommendations({
      supabase,
      user,
      classroomId: classroomId ?? null,
    });
    return { ok: true, recommendations };
  } catch (error) {
    logRecommendationRefreshDiagnostic(error);
    return { ok: false, error: "Recommendations could not be refreshed." };
  }
}

/**
 * Explicit dashboard refresh. The form action awaits the whole refresh, then
 * revalidates and returns to the dashboard; it is not a fire-and-forget promise.
 */
export async function refreshStudentRecommendations(): Promise<void> {
  const { supabase, user } = await requireActionRole("student");
  try {
    await refreshStudentLearningRecommendations({ supabase, user });
  } catch (error) {
    logRecommendationRefreshDiagnostic(error);
    redirect("/student?recommendationError=" + encodeURIComponent("Practice suggestions could not be refreshed."));
  }
  revalidatePath("/student");
  redirect("/student");
}

/**
 * Start a recommendation and hand the student to the existing quest flow.
 * Only the recommendation id is accepted from the form; ownership, activity
 * publication and the assignment are re-derived from the authenticated session.
 */
export async function startLearningRecommendation(formData: FormData): Promise<never> {
  const parsed = z.object({ recommendationId: z.string().uuid() }).safeParse({
    recommendationId: formData.get("recommendationId"),
  });
  if (!parsed.success) recommendationError("That practice suggestion could not be found.");

  const { supabase } = await requireActionRole("student");
  const { data: recommendation } = await supabase
    .from("learning_recommendations")
    .select("id, status, classroom_id, lesson_id, assessment_id")
    .eq("id", parsed.data.recommendationId)
    .maybeSingle();
  if (!recommendation) recommendationError("That practice suggestion could not be found.");
  if (recommendation.status === "completed") {
    revalidatePath("/student");
    redirect("/student");
  }
  if (recommendation.status === "dismissed" || recommendation.status === "superseded") {
    recommendationError("That practice suggestion is no longer available.");
  }

  const { data: assignment } = await supabase
    .from("lesson_assignments")
    .select("id")
    .eq("lesson_id", recommendation.lesson_id)
    .eq("classroom_id", recommendation.classroom_id)
    .maybeSingle();
  if (!assignment) recommendationError("That practice is not available in your lessons right now.");

  if (recommendation.assessment_id) {
    const { data: assessment } = await supabase
      .from("assessments")
      .select("id, status")
      .eq("id", recommendation.assessment_id)
      .maybeSingle();
    if (!assessment || assessment.status !== "published") {
      recommendationError("That practice is not available right now.");
    }
  }

  if (recommendation.status === "active") {
    const { error } = await supabase.rpc("record_learning_recommendation_event", {
      p_recommendation_id: recommendation.id,
      p_event: "shown",
      p_metadata: {},
    });
    if (error) recommendationError("That practice could not be opened.");
  }
  if (recommendation.status === "active" || recommendation.status === "shown") {
    const { error } = await supabase.rpc("record_learning_recommendation_event", {
      p_recommendation_id: recommendation.id,
      p_event: "started",
      p_metadata: {},
    });
    if (error) recommendationError("That practice could not be started.");
  }

  revalidatePath("/student");
  redirect(`/student/quest/${assignment.id}`);
}
