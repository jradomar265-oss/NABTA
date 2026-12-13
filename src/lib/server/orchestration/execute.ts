/**
 * Phase 3 Task 2B — server-only orchestration executor.
 *
 * The executor authenticates the teacher from the request session, recomputes and
 * validates the workflow plan from live data, checks ownership and approval state,
 * and runs exactly one existing core capability. It never accepts a caller-supplied
 * user, Supabase client or plan, and never approves, publishes, assigns or makes an
 * academic decision.
 *
 * Reasons stay English here; the teacher action localizes them through the
 * teacher-studio-orchestration catalogue (lines marked i18n-ignore).
 */

import { z } from "zod";

import { planOrchestrationMock } from "@/lib/ai/orchestrator-mock";
import { validateOrchestrationPlan, type OrchestrationCapability, type OrchestrationStep } from "@/lib/ai/orchestrator";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isCoreActionSignal } from "@/lib/server/ai-actions/signals";
import { runChallengeGeneration } from "@/lib/server/ai-actions/assessments-core";
import { runInterventionCreation } from "@/lib/server/ai-actions/interventions-core";
import { runLearningAnalysis } from "@/lib/server/ai-actions/analysis-core";
import { runLessonContextGeneration } from "@/lib/server/ai-actions/lesson-context-core";
import {
  authorizeLessonOwnership,
  authorizeOrchestratorSession,
  classifyCoreSignalUrl,
  completedStepIds,
  evaluateOrchestrationStep,
  type OrchestrationLiveState,
  type OrchestrationStepResources,
} from "./executor-core";

if (typeof window !== "undefined") throw new Error("The orchestration executor is server-only.");

export type ExecuteOrchestrationInput = {
  lessonId: string;
  stepId: string;
  classroomId?: string;
  objectiveId?: string;
  includeIntervention?: boolean;
};

export type OrchestrationStepOutcome =
  | {
      status: "completed";
      stepId: string;
      capability: OrchestrationCapability;
      artifactId: string;
      message: string;
      completedSteps: string[];
    }
  | {
      status: "awaiting_approval";
      stepId: string;
      capability: OrchestrationCapability;
      approvalStepId: string;
      approvalKind: string;
      message: string;
      completedSteps: string[];
    }
  | {
      status: "failed";
      stepId: string;
      capability: OrchestrationCapability;
      reason: string;
      completedSteps: string[];
    }
  | {
      status: "blocked";
      stepId: string | null;
      capability?: OrchestrationCapability;
      reason: string;
      completedSteps: string[];
    };

type SupabaseServerClient = NonNullable<Awaited<ReturnType<typeof createSupabaseServerClient>>>;

type Auth =
  | {
      ok: true;
      supabase: SupabaseServerClient;
      userId: string;
    }
  | { ok: false; reason: string };

async function authenticateTeacher(): Promise<Auth> {
  let supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>;
  try {
    supabase = await createSupabaseServerClient();
  } catch {
    return { ok: false, reason: "Server authentication is not configured." }; // i18n-ignore
  }
  if (!supabase) return { ok: false, reason: "Server authentication is not configured." }; // i18n-ignore

  let userId: string | null = null;
  let role: string | null = null;
  try {
    const { data: { user } } = await supabase.auth.getUser();
    userId = user?.id ?? null;
    if (userId) {
      const { data: profile } = await supabase.from("profiles").select("role").eq("id", userId).maybeSingle();
      role = (profile as { role?: string } | null)?.role ?? null;
    }
  } catch {
    return { ok: false, reason: "The session could not be verified." }; // i18n-ignore
  }

  const decision = authorizeOrchestratorSession({ supabaseAvailable: true, userId, role });
  if (!decision.ok) return { ok: false, reason: decision.reason };
  return { ok: true, supabase, userId: userId as string };
}

function blocked(stepId: string | null, reason: string, completedSteps: string[] = [], capability?: OrchestrationCapability): OrchestrationStepOutcome {
  return { status: "blocked", stepId, reason, completedSteps, ...(capability ? { capability } : {}) };
}

function failed(
  step: OrchestrationStep,
  reason: string,
  completedSteps: string[],
): OrchestrationStepOutcome {
  return { status: "failed", stepId: step.id, capability: step.capability, reason, completedSteps };
}

async function loadState(
  supabase: SupabaseServerClient,
  userId: string,
  lessonId: string,
  classroomId?: string,
  objectiveId?: string,
): Promise<
  | { ok: true; state: OrchestrationLiveState; resources: OrchestrationStepResources }
  | { ok: false; reason: string }
> {
  const contextQuery = supabase
    .from("lesson_contexts")
    .select("id, status")
    .eq("lesson_id", lessonId)
    .eq("teacher_id", userId)
    .in("status", ["draft", "approved"])
    .order("version", { ascending: false })
    .limit(1)
    .maybeSingle();
  const assessmentQuery = supabase
    .from("assessments")
    .select("id, status")
    .eq("lesson_id", lessonId)
    .eq("teacher_id", userId)
    .eq("kind", "challenge")
    .maybeSingle();
  const objectivesQuery = supabase
    .from("lesson_objectives")
    .select("id")
    .eq("lesson_id", lessonId)
    .eq("approved", true)
    .order("position", { ascending: true });

  const [contextResult, assessmentResult, objectivesResult] = await Promise.all([
    contextQuery,
    assessmentQuery,
    objectivesQuery,
  ]);
  if (contextResult.error || assessmentResult.error || objectivesResult.error) {
    return { ok: false, reason: "The workflow state could not be verified." }; // i18n-ignore
  }

  const approvedObjectiveIds = ((objectivesResult.data ?? []) as { id: string }[]).map((row) => row.id);
  let analysis: { id: string } | null = null;
  let intervention: OrchestrationLiveState["intervention"] = null;
  const resources: OrchestrationStepResources = { classroomId };

  if (classroomId) {
    const [classroomResult, assignmentResult, analysisResult, interventionResult] = await Promise.all([
      supabase.from("classrooms").select("id").eq("id", classroomId).eq("teacher_id", userId).maybeSingle(),
      supabase
        .from("lesson_assignments")
        .select("lesson_id")
        .eq("classroom_id", classroomId)
        .eq("lesson_id", lessonId)
        .maybeSingle(),
      supabase
        .from("learning_analyses")
        .select("id")
        .eq("teacher_id", userId)
        // One analysis covers the whole class (all its lessons), so it is found by class.
        .eq("classroom_id", classroomId)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      objectiveId
        ? supabase
            .from("interventions")
            .select("id, status")
            .eq("teacher_id", userId)
            .eq("lesson_id", lessonId)
            .eq("classroom_id", classroomId)
            .eq("objective_id", objectiveId)
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle()
        : Promise.resolve({ data: null, error: null }),
    ]);
    if (classroomResult.error || assignmentResult.error || analysisResult.error || interventionResult.error) {
      return { ok: false, reason: "The workflow state could not be verified." }; // i18n-ignore
    }
    resources.classroomOwned = Boolean(classroomResult.data);
    resources.lessonAssigned = Boolean(assignmentResult.data);
    analysis = (analysisResult.data as { id: string } | null) ?? null;
    intervention = (interventionResult.data as { id: string; status: string } | null) ?? null;
    resources.objectiveId = objectiveId;
    resources.selectedObjectiveApproved = objectiveId ? approvedObjectiveIds.includes(objectiveId) : false;
  }

  return {
    ok: true,
    state: {
      approvedObjectiveIds,
      context: (contextResult.data as { id: string; status: string } | null) ?? null,
      assessment: (assessmentResult.data as { id: string; status: string } | null) ?? null,
      analysis,
      intervention,
    },
    resources,
  };
}

async function artifactIdFor(
  supabase: SupabaseServerClient,
  userId: string,
  lessonId: string,
  capability: OrchestrationCapability,
  classroomId?: string,
  objectiveId?: string,
): Promise<string | null> {
  if (capability === "lesson_context") {
    const { data } = await supabase
      .from("lesson_contexts")
      .select("id")
      .eq("lesson_id", lessonId)
      .eq("teacher_id", userId)
      .in("status", ["draft", "approved"])
      .order("version", { ascending: false })
      .limit(1)
      .maybeSingle();
    return (data as { id: string } | null)?.id ?? null;
  }
  if (capability === "assessment") {
    const { data } = await supabase
      .from("assessments")
      .select("id")
      .eq("lesson_id", lessonId)
      .eq("teacher_id", userId)
      .eq("kind", "challenge")
      .maybeSingle();
    return (data as { id: string } | null)?.id ?? null;
  }
  if (!classroomId) return null;
  if (capability === "learning_analysis") {
    const { data } = await supabase
      .from("learning_analyses")
      .select("id")
      .eq("teacher_id", userId)
      .eq("classroom_id", classroomId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    return (data as { id: string } | null)?.id ?? null;
  }
  if (!objectiveId) return null;
  const { data } = await supabase
    .from("interventions")
    .select("id")
    .eq("teacher_id", userId)
    .eq("lesson_id", lessonId)
    .eq("classroom_id", classroomId)
    .eq("objective_id", objectiveId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return (data as { id: string } | null)?.id ?? null;
}

/**
 * Executes at most one workflow step. Returns a structured outcome; a core redirect
 * signal is never treated as success unless the matching artifact is verified in
 * the database.
 */
export async function executeOrchestrationStep(input: ExecuteOrchestrationInput): Promise<OrchestrationStepOutcome> {
  const parsed = z
    .object({
      lessonId: z.string().uuid(),
      stepId: z.string().min(1).max(64),
      classroomId: z.string().uuid().optional(),
      objectiveId: z.string().uuid().optional(),
      includeIntervention: z.boolean().optional(),
    })
    .safeParse(input);
  if (!parsed.success) return blocked(null, "The orchestration request is invalid."); // i18n-ignore

  const auth = await authenticateTeacher();
  if (!auth.ok) return blocked(null, auth.reason);

  const { lessonId, stepId, classroomId, objectiveId, includeIntervention } = parsed.data;
  const lessonResult = await auth.supabase
    .from("lessons")
    .select("id, teacher_id")
    .eq("id", lessonId)
    .eq("teacher_id", auth.userId)
    .maybeSingle();
  if (lessonResult.error) return blocked(stepId, "The lesson could not be verified."); // i18n-ignore
  const ownership = authorizeLessonOwnership(
    lessonResult.data as { teacher_id: string | null } | null
      ? { teacherId: (lessonResult.data as { teacher_id: string | null }).teacher_id }
      : null,
    auth.userId,
  );
  if (!ownership.ok) return blocked(stepId, ownership.reason);

  const loaded = await loadState(auth.supabase, auth.userId, lessonId, classroomId, objectiveId);
  if (!loaded.ok) return blocked(stepId, loaded.reason);
  const { state, resources } = loaded;

  const plan = planOrchestrationMock({
    lessonId,
    teacherId: auth.userId,
    approvedObjectiveCount: state.approvedObjectiveIds.length,
    hasApprovedLessonContext: state.context?.status === "approved",
    includeIntervention: includeIntervention === true,
  });
  const validated = validateOrchestrationPlan(plan, { lessonId, teacherId: auth.userId });
  if (!validated.ok) return blocked(stepId, "The server workflow plan could not be validated."); // i18n-ignore
  const serverPlan = validated.plan;

  const beforeCompleted = completedStepIds(serverPlan, state);
  const evaluation = evaluateOrchestrationStep(serverPlan, stepId, state, resources);

  if (evaluation.action === "blocked") {
    return blocked(stepId, evaluation.reason, beforeCompleted, evaluation.step?.capability);
  }
  if (evaluation.action === "awaiting_approval") {
    return {
      status: "awaiting_approval",
      stepId: evaluation.step.id,
      capability: evaluation.step.capability,
      approvalStepId: evaluation.approvalStepId,
      approvalKind: evaluation.approvalKind,
      message: evaluation.message,
      completedSteps: beforeCompleted,
    };
  }
  if (evaluation.action === "completed") {
    return {
      status: "completed",
      stepId: evaluation.step.id,
      capability: evaluation.step.capability,
      artifactId: evaluation.artifactId,
      message: evaluation.message,
      completedSteps: beforeCompleted,
    };
  }

  const step = evaluation.step;
  let signalUrl: string | null = null;
  try {
    switch (step.capability) {
      case "lesson_context":
        await runLessonContextGeneration({ supabase: auth.supabase, user: { id: auth.userId }, lessonId, returnTo: "/teacher" });
        break;
      case "assessment":
        await runChallengeGeneration({ supabase: auth.supabase, user: { id: auth.userId }, lessonId, returnTo: "/teacher" });
        break;
      case "learning_analysis":
        if (!classroomId) return blocked(step.id, "Choose a classroom for the analysis.", beforeCompleted, step.capability); // i18n-ignore
        await runLearningAnalysis({ supabase: auth.supabase, user: { id: auth.userId }, classroomId });
        break;
      case "intervention_plan":
        if (!classroomId || !objectiveId) {
          return blocked(step.id, "Choose a classroom and approved objective for the intervention.", beforeCompleted, step.capability); // i18n-ignore
        }
        await runInterventionCreation({
          supabase: auth.supabase,
          user: { id: auth.userId },
          classroomId,
          lessonId,
          objectiveId,
        });
        break;
    }
  } catch (error) {
    if (!isCoreActionSignal(error)) {
      return failed(step, "The capability failed before returning an outcome; nothing else was run.", beforeCompleted); // i18n-ignore
    }
    signalUrl = error.url;
  }

  if (!signalUrl) {
    return failed(step, "The capability returned no outcome; it was not treated as success.", beforeCompleted); // i18n-ignore
  }
  const classification = classifyCoreSignalUrl(signalUrl);
  if (classification.kind === "failure") {
    return failed(step, classification.message, beforeCompleted);
  }

  // A redirect notice is only a candidate success. Verify the persisted artifact.
  const artifactId = await artifactIdFor(
    auth.supabase,
    auth.userId,
    lessonId,
    step.capability,
    classroomId,
    objectiveId,
  );
  if (!artifactId) {
    return failed(step, "The capability reported success but no artifact was persisted, so it was treated as failed.", beforeCompleted); // i18n-ignore
  }

  const refreshed = await loadState(auth.supabase, auth.userId, lessonId, classroomId, objectiveId);
  const afterCompleted = refreshed.ok ? completedStepIds(serverPlan, refreshed.state) : beforeCompleted;
  return {
    status: "completed",
    stepId: step.id,
    capability: step.capability,
    artifactId,
    message: "Step completed and verified. The artifact remains a draft until the teacher approves it.", // i18n-ignore
    completedSteps: afterCompleted,
  };
}
