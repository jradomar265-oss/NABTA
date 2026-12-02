"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { executeOrchestrationStep } from "@/lib/server/orchestration/execute";

/**
 * Teacher-facing entry point for the Phase 3 orchestration executor.
 *
 * This action performs FormData handling and teacher-safe redirects only. It does
 * not authenticate or authorize by itself: `executeOrchestrationStep` independently
 * verifies the session, role, lesson/classroom ownership, live approval state and
 * the server-recomputed plan. Exactly one step is executed per request.
 */
function safeReturnTo(value: unknown): string {
  const raw = typeof value === "string" ? value.trim() : "";
  if (!raw.startsWith("/teacher") || raw.startsWith("//")) return "/teacher";
  return raw;
}

function optional(value: FormDataEntryValue | null): string | undefined {
  const text = typeof value === "string" ? value.trim() : "";
  return text.length > 0 ? text : undefined;
}

export async function runOrchestrationStep(formData: FormData): Promise<never> {
  const returnTo = safeReturnTo(formData.get("returnTo"));
  const parsed = z
    .object({
      lessonId: z.string().uuid(),
      stepId: z.string().min(1).max(64),
      classroomId: z.string().uuid().optional(),
      objectiveId: z.string().uuid().optional(),
      includeIntervention: z.boolean(),
    })
    .safeParse({
      lessonId: formData.get("lessonId"),
      stepId: formData.get("stepId"),
      classroomId: optional(formData.get("classroomId")),
      objectiveId: optional(formData.get("objectiveId")),
      includeIntervention: formData.get("includeIntervention") === "true",
    });

  if (!parsed.success) {
    revalidatePath("/teacher");
    redirect(`${returnTo}?error=${encodeURIComponent("The workflow request is invalid.")}`);
  }

  let outcome: Awaited<ReturnType<typeof executeOrchestrationStep>>;
  try {
    outcome = await executeOrchestrationStep({
      lessonId: parsed.data.lessonId,
      stepId: parsed.data.stepId,
      classroomId: parsed.data.classroomId,
      objectiveId: parsed.data.objectiveId,
      includeIntervention: parsed.data.includeIntervention,
    });
  } catch {
    revalidatePath("/teacher");
    redirect(`${returnTo}?error=${encodeURIComponent("The workflow could not be run. Nothing was published or changed automatically.")}`);
  }

  revalidatePath("/teacher");
  if (outcome.status === "completed") {
    redirect(`${returnTo}?notice=orchestration-completed`);
  }
  if (outcome.status === "awaiting_approval") {
    redirect(`${returnTo}?notice=orchestration-awaiting`);
  }
  redirect(`${returnTo}?error=${encodeURIComponent(outcome.reason)}`);
}
