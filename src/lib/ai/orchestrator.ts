/**
 * NABTA Phase 3 — server-only AI orchestration contract.
 *
 * A plan is data only: capability ids, dependencies and human-approval checkpoints.
 * The AI model is never given a database handle, credentials or tools, and this
 * module performs no provider calls, database access or artifact writes. Execution
 * remains with the existing server actions/capabilities under their RLS, approval
 * and provenance rules.
 */

if (typeof window !== "undefined") {
  throw new Error("The AI orchestrator contract is server-only.");
}

export const ORCHESTRATOR_PLAN_VERSION = "orchestrator.v1";

/** Capabilities the orchestrator may schedule. No other tool is addressable. */
export const ORCHESTRATOR_CAPABILITIES = [
  "lesson_context",
  "assessment",
  "learning_analysis",
  "intervention_plan",
] as const;

export type OrchestrationCapability = (typeof ORCHESTRATOR_CAPABILITIES)[number];

export type OrchestrationApprovalKind = "lesson_context" | "assessment" | "intervention";
export type OrchestrationSideEffect = "artifact" | "read_only";

export type OrchestrationCapabilitySpec = {
  id: OrchestrationCapability;
  description: string;
  sideEffect: OrchestrationSideEffect;
  /** Human checkpoint required before the artifact may be used/published. */
  approval: OrchestrationApprovalKind | null;
};

/**
 * Explicit allow-list. Adding a capability requires a contract change here, so the
 * orchestrator cannot silently call an AI feature that has not been reviewed.
 */
export const ORCHESTRATOR_CAPABILITY_SPECS: Readonly<
  Record<OrchestrationCapability, OrchestrationCapabilitySpec>
> = Object.freeze({
  lesson_context: Object.freeze({
    id: "lesson_context",
    description: "Generate a private, teacher-reviewed lesson context.",
    sideEffect: "artifact",
    approval: "lesson_context",
  }),
  assessment: Object.freeze({
    id: "assessment",
    description: "Generate draft challenge questions from approved objectives.",
    sideEffect: "artifact",
    approval: "assessment",
  }),
  learning_analysis: Object.freeze({
    id: "learning_analysis",
    description: "Interpret existing classroom evidence; read-only for students.",
    sideEffect: "read_only",
    approval: null,
  }),
  intervention_plan: Object.freeze({
    id: "intervention_plan",
    description: "Propose a teacher-reviewed intervention plan from analysis.",
    sideEffect: "artifact",
    approval: "intervention",
  }),
});

export const ORCHESTRATOR_TOOL_ALLOWLIST: readonly OrchestrationCapability[] = Object.freeze([
  ...ORCHESTRATOR_CAPABILITIES,
]);

export type OrchestrationRequest = {
  lessonId: string;
  teacherId: string;
  /** Approved objective count supplied by the caller from the authoritative DB read. */
  approvedObjectiveCount: number;
  /** Whether an approved private lesson context already exists. */
  hasApprovedLessonContext?: boolean;
  /** Include the intervention proposal step (requires analysis). */
  includeIntervention?: boolean;
};

export type OrchestrationStep = {
  id: string;
  capability: OrchestrationCapability;
  dependsOn: string[];
  requiresApproval: boolean;
  approvalKind: OrchestrationApprovalKind | null;
};

export type OrchestrationApproval = {
  stepId: string;
  kind: OrchestrationApprovalKind;
};

export type OrchestrationPlan = {
  planVersion: typeof ORCHESTRATOR_PLAN_VERSION;
  mode: "mock";
  lessonId: string;
  teacherId: string;
  steps: OrchestrationStep[];
  approvals: OrchestrationApproval[];
  warnings: string[];
  /** The Mock planner never performs network/model calls. */
  networkUsed: false;
};

export type OrchestrationPlanValidation =
  | { ok: true; plan: OrchestrationPlan }
  | { ok: false; reason: string };

function isCapability(value: unknown): value is OrchestrationCapability {
  return typeof value === "string" && (ORCHESTRATOR_CAPABILITIES as readonly string[]).includes(value);
}

/**
 * Validates a plan against the allow-list, dependency order and approval contract.
 * It rejects plans produced by a tampered client and plans missing a required
 * human checkpoint. It does not execute anything.
 */
export function validateOrchestrationPlan(
  raw: unknown,
  expected?: { lessonId?: string; teacherId?: string },
): OrchestrationPlanValidation {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, reason: "the plan must be an object" };
  }
  const plan = raw as Partial<OrchestrationPlan>;
  if (plan.planVersion !== ORCHESTRATOR_PLAN_VERSION) return { ok: false, reason: "unsupported plan version" };
  if (plan.mode !== "mock") return { ok: false, reason: "only the deterministic mock planner is supported in Phase 3 Task 1" };
  if (plan.networkUsed !== false) return { ok: false, reason: "the mock plan must not use the network" };
  if (typeof plan.lessonId !== "string" || plan.lessonId.length === 0) return { ok: false, reason: "missing lesson id" };
  if (typeof plan.teacherId !== "string" || plan.teacherId.length === 0) return { ok: false, reason: "missing teacher id" };
  if (expected?.lessonId && plan.lessonId !== expected.lessonId) return { ok: false, reason: "lesson mismatch" };
  if (expected?.teacherId && plan.teacherId !== expected.teacherId) return { ok: false, reason: "teacher mismatch" };
  if (!Array.isArray(plan.steps) || plan.steps.length === 0) return { ok: false, reason: "the plan needs at least one step" };
  if (!Array.isArray(plan.approvals) || !Array.isArray(plan.warnings)) {
    return { ok: false, reason: "the plan must include approvals and warnings arrays" };
  }

  const seen = new Set<string>();
  for (const step of plan.steps) {
    if (!step || typeof step !== "object") return { ok: false, reason: "invalid step" };
    if (typeof step.id !== "string" || step.id.length === 0) return { ok: false, reason: "step id is required" };
    if (seen.has(step.id)) return { ok: false, reason: `duplicate step id: ${step.id}` };
    if (!isCapability(step.capability)) return { ok: false, reason: `capability is not allow-listed: ${String(step.capability)}` };
    const spec = ORCHESTRATOR_CAPABILITY_SPECS[step.capability];
    if (!Array.isArray(step.dependsOn)) return { ok: false, reason: `step ${step.id} has no dependency list` };
    for (const dependency of step.dependsOn) {
      if (!seen.has(dependency)) {
        return { ok: false, reason: `step ${step.id} depends on an earlier, unknown step: ${String(dependency)}` };
      }
    }
    if (spec.sideEffect === "artifact" && !step.requiresApproval) {
      return { ok: false, reason: `artifact step ${step.id} must require human approval` };
    }
    if (step.approvalKind !== spec.approval) {
      return { ok: false, reason: `step ${step.id} approval checkpoint does not match the capability contract` };
    }
    if (step.requiresApproval !== (spec.approval !== null)) {
      return { ok: false, reason: `step ${step.id} approval flag is inconsistent` };
    }
    seen.add(step.id);
  }

  for (const approval of plan.approvals) {
    if (!approval || typeof approval !== "object") return { ok: false, reason: "invalid approval" };
    const step = plan.steps.find((candidate) => candidate.id === approval.stepId);
    if (!step || !step.requiresApproval || step.approvalKind !== approval.kind) {
      return { ok: false, reason: `approval does not match a required checkpoint: ${String(approval.stepId)}` };
    }
  }
  const requiredApprovals = plan.steps.filter((step) => step.requiresApproval);
  if (plan.approvals.length !== requiredApprovals.length) {
    return { ok: false, reason: "every required approval checkpoint must be present exactly once" };
  }

  return { ok: true, plan: plan as OrchestrationPlan };
}

/** Convenience assertion for callers that must not continue with an invalid plan. */
export function assertValidOrchestrationPlan(raw: unknown): OrchestrationPlan {
  const result = validateOrchestrationPlan(raw);
  if (!result.ok) throw new Error(`Invalid orchestration plan: ${result.reason}`);
  return result.plan;
}
