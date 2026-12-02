/**
 * Deterministic, network-free Mock planner for the Phase 3 orchestration contract.
 *
 * The planner only arranges allow-listed capabilities into a dependency-ordered,
 * approval-aware plan. It performs no provider calls, database access or writes and
 * contains no timestamps/randomness, so identical requests produce identical plans.
 */

import {
  ORCHESTRATOR_CAPABILITY_SPECS,
  ORCHESTRATOR_PLAN_VERSION,
  validateOrchestrationPlan,
  type OrchestrationApproval,
  type OrchestrationCapability,
  type OrchestrationPlan,
  type OrchestrationRequest,
  type OrchestrationStep,
} from "./orchestrator";

function step(
  id: string,
  capability: OrchestrationCapability,
  dependsOn: string[],
): OrchestrationStep {
  const spec = ORCHESTRATOR_CAPABILITY_SPECS[capability];
  return {
    id,
    capability,
    dependsOn,
    requiresApproval: spec.approval !== null,
    approvalKind: spec.approval,
  };
}

/**
 * Plans the standard lesson workflow:
 *   lesson context -> assessment -> learning analysis -> (optional) intervention plan.
 *
 * Missing prerequisites are expressed as warnings, and dependent steps are omitted
 * rather than fabricated. Nothing here executes a step.
 */
export function planOrchestrationMock(request: OrchestrationRequest): OrchestrationPlan {
  const warnings: string[] = [];
  const steps: OrchestrationStep[] = [];

  const lessonContextStep = step("step-1", "lesson_context", []);
  steps.push(lessonContextStep);

  const hasObjectives = Number.isInteger(request.approvedObjectiveCount) && request.approvedObjectiveCount > 0;
  if (!hasObjectives) {
    warnings.push("No approved objectives: the assessment step is omitted until at least one objective is approved.");
  }

  let assessmentStep: OrchestrationStep | null = null;
  if (hasObjectives) {
    assessmentStep = step("step-2", "assessment", [lessonContextStep.id]);
    steps.push(assessmentStep);
  }

  const analysisDependency = assessmentStep ? [assessmentStep.id] : [lessonContextStep.id];
  const analysisStep = step("step-3", "learning_analysis", analysisDependency);
  steps.push(analysisStep);

  if (request.includeIntervention) {
    steps.push(step("step-4", "intervention_plan", [analysisStep.id]));
  } else {
    warnings.push("Intervention planning is opt-in and was not requested.");
  }

  const approvals: OrchestrationApproval[] = steps
    .filter((candidate) => candidate.requiresApproval && candidate.approvalKind !== null)
    .map((candidate) => ({ stepId: candidate.id, kind: candidate.approvalKind as OrchestrationApproval["kind"] }));

  const plan: OrchestrationPlan = {
    planVersion: ORCHESTRATOR_PLAN_VERSION,
    mode: "mock",
    lessonId: request.lessonId,
    teacherId: request.teacherId,
    steps,
    approvals,
    warnings,
    networkUsed: false,
  };

  // Defensive self-check: a planner bug must fail closed, never return an invalid plan.
  const validated = validateOrchestrationPlan(plan, {
    lessonId: request.lessonId,
    teacherId: request.teacherId,
  });
  if (!validated.ok) throw new Error(`Mock orchestration planner produced an invalid plan: ${validated.reason}`);
  return validated.plan;
}
