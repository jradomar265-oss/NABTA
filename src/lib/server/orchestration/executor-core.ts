/**
 * Pure decision core for the Phase 3 orchestration executor.
 *
 * No authentication, database, provider or tool access lives here: the executor
 * supplies a session snapshot, live artifact/approval state and validated plan, and
 * this module decides whether a step may run. Keeping these decisions pure makes
 * the refusal/approval matrix testable without a database.
 *
 * Reasons stay English here (they are also log text). The teacher action localizes them by
 * matching this exact text in the teacher-studio-orchestration catalogue ("i18n-ignore" lines).
 */

import {
  ORCHESTRATOR_CAPABILITY_SPECS,
  type OrchestrationApprovalKind,
  type OrchestrationCapability,
  type OrchestrationPlan,
  type OrchestrationStep,
} from "../../ai/orchestrator";

if (typeof window !== "undefined") throw new Error("The orchestration executor is server-only.");

export type OrchestratorSessionSnapshot = {
  supabaseAvailable: boolean;
  userId: string | null;
  role: string | null;
};

export type SessionDecision = { ok: true } | { ok: false; reason: string };

/** Redirect-free equivalent of the action role gate. */
export function authorizeOrchestratorSession(snapshot: OrchestratorSessionSnapshot): SessionDecision {
  if (!snapshot.supabaseAvailable) return { ok: false, reason: "Server authentication is not configured." }; // i18n-ignore
  if (!snapshot.userId) return { ok: false, reason: "Sign in as a teacher to run orchestration." }; // i18n-ignore
  if (snapshot.role !== "teacher") return { ok: false, reason: "Only a teacher may run orchestration." }; // i18n-ignore
  return { ok: true };
}

export type LessonOwnership = { ok: true } | { ok: false; reason: string };

/** Cross-teacher and deleted/missing lessons are indistinguishable to the caller. */
export function authorizeLessonOwnership(
  lesson: { teacherId: string | null } | null,
  userId: string,
): LessonOwnership {
  if (!lesson || lesson.teacherId !== userId) {
    return { ok: false, reason: "That lesson could not be found for this teacher." }; // i18n-ignore
  }
  return { ok: true };
}

export type OrchestrationArtifact = { id: string; status: string } | null;

export type OrchestrationLiveState = {
  approvedObjectiveIds: string[];
  context: OrchestrationArtifact;
  assessment: OrchestrationArtifact;
  analysis: { id: string } | null;
  intervention: OrchestrationArtifact;
};

export type OrchestrationStepResources = {
  classroomId?: string;
  classroomOwned?: boolean;
  lessonAssigned?: boolean;
  objectiveId?: string;
  selectedObjectiveApproved?: boolean;
};

export type StepEvaluation =
  | { action: "completed"; step: OrchestrationStep; artifactId: string; message: string }
  | {
      action: "awaiting_approval";
      step: OrchestrationStep;
      approvalStepId: string;
      approvalKind: OrchestrationApprovalKind;
      message: string;
    }
  | { action: "blocked"; step: OrchestrationStep | null; reason: string }
  | { action: "execute"; step: OrchestrationStep };

function artifactForStep(step: OrchestrationStep, state: OrchestrationLiveState): OrchestrationArtifact {
  switch (step.capability) {
    case "lesson_context":
      return state.context;
    case "assessment":
      return state.assessment;
    case "learning_analysis":
      return state.analysis ? { id: state.analysis.id, status: "stored" } : null;
    case "intervention_plan":
      return state.intervention;
  }
}

export function completedStepIds(plan: OrchestrationPlan, state: OrchestrationLiveState): string[] {
  return plan.steps.filter((step) => artifactForStep(step, state) !== null).map((step) => step.id);
}

function approvalStepFor(plan: OrchestrationPlan, capability: OrchestrationCapability): OrchestrationStep | null {
  return plan.steps.find((step) => step.capability === capability) ?? null;
}

function awaiting(step: OrchestrationStep, approvalStep: OrchestrationStep, message: string): StepEvaluation {
  const kind = ORCHESTRATOR_CAPABILITY_SPECS[approvalStep.capability].approval;
  if (approvalStep.requiresApproval && kind) {
    return {
      action: "awaiting_approval",
      step,
      approvalStepId: approvalStep.id,
      approvalKind: kind,
      message,
    };
  }
  return { action: "blocked", step, reason: message };
}

/**
 * Deterministic readiness decision for one step. Artifacts count as "completed"
 * even while draft, but a dependent step may not run until the teacher approval
 * checkpoint is live.
 */
export function evaluateOrchestrationStep(
  plan: OrchestrationPlan,
  stepId: string,
  state: OrchestrationLiveState,
  resources: OrchestrationStepResources = {},
): StepEvaluation {
  const step = plan.steps.find((candidate) => candidate.id === stepId);
  if (!step) return { action: "blocked", step: null, reason: "That orchestration step is not part of the server plan." }; // i18n-ignore

  const ownArtifact = artifactForStep(step, state);
  if (ownArtifact) {
    if (ownArtifact.status === "draft") {
      const kind = ORCHESTRATOR_CAPABILITY_SPECS[step.capability].approval;
      if (kind && step.requiresApproval) {
        return {
          action: "awaiting_approval",
          step,
          approvalStepId: step.id,
          approvalKind: kind,
          message: "The artifact exists as a draft; the teacher must approve it before this workflow continues.", // i18n-ignore
        };
      }
    }
    return {
      action: "completed",
      step,
      artifactId: ownArtifact.id,
      message: "This step already has an artifact; it was not regenerated.", // i18n-ignore
    };
  }

  if (step.capability === "assessment") {
    const contextStep = approvalStepFor(plan, "lesson_context");
    if (!state.context || !contextStep) {
      return { action: "blocked", step, reason: "Generate the lesson context before the assessment step." }; // i18n-ignore
    }
    if (state.context.status !== "approved") {
      return awaiting(step, contextStep, "The lesson context needs teacher approval before assessment generation."); // i18n-ignore
    }
  }

  if (step.capability === "learning_analysis") {
    const assessmentStep = approvalStepFor(plan, "assessment");
    if (!state.assessment || !assessmentStep) {
      return { action: "blocked", step, reason: "Generate the assessment before the analysis step." }; // i18n-ignore
    }
    if (state.assessment.status !== "approved" && state.assessment.status !== "published") {
      return awaiting(step, assessmentStep, "The assessment needs teacher approval before analysis."); // i18n-ignore
    }
    if (!resources.classroomId) return { action: "blocked", step, reason: "Choose a classroom for the analysis." }; // i18n-ignore
    if (!resources.classroomOwned) return { action: "blocked", step, reason: "That classroom does not belong to this teacher." }; // i18n-ignore
    if (!resources.lessonAssigned) return { action: "blocked", step, reason: "That lesson is not assigned to the selected classroom." }; // i18n-ignore
  }

  if (step.capability === "intervention_plan") {
    const analysisStep = approvalStepFor(plan, "learning_analysis");
    if (!state.analysis || !analysisStep) {
      return { action: "blocked", step, reason: "Run the learning analysis before planning an intervention." }; // i18n-ignore
    }
    if (!resources.classroomId) return { action: "blocked", step, reason: "Choose a classroom for the intervention." }; // i18n-ignore
    if (!resources.classroomOwned) return { action: "blocked", step, reason: "That classroom does not belong to this teacher." }; // i18n-ignore
    if (!resources.lessonAssigned) return { action: "blocked", step, reason: "That lesson is not assigned to the selected classroom." }; // i18n-ignore
    if (!resources.objectiveId) return { action: "blocked", step, reason: "Choose an approved objective for the intervention." }; // i18n-ignore
    if (!resources.selectedObjectiveApproved) {
      return { action: "blocked", step, reason: "That objective is not approved for this lesson." }; // i18n-ignore
    }
  }

  return { action: "execute", step };
}

export type CoreSignalOutcome =
  | { kind: "success"; message: string }
  | { kind: "failure"; message: string };

/**
 * Core functions communicate through their old redirect target. A `notice` is only
 * a candidate success; the executor must still verify the persisted artifact.
 */
export function classifyCoreSignalUrl(url: string): CoreSignalOutcome {
  try {
    const parsed = new URL(url, "http://orchestrator.invalid");
    const error = parsed.searchParams.get("error");
    if (error) return { kind: "failure", message: error };
    const notice = parsed.searchParams.get("notice");
    if (notice) return { kind: "success", message: notice };
    return { kind: "failure", message: "The capability returned an unrecognized outcome, so it was not treated as success." }; // i18n-ignore
  } catch {
    return { kind: "failure", message: "The capability returned an invalid outcome, so it was not treated as success." }; // i18n-ignore
  }
}
