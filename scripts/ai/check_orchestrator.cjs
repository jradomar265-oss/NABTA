/* eslint-disable @typescript-eslint/no-require-imports -- Node check script loads the compiled CommonJS build */
/**
 * Phase 3 Task 1 — orchestration contract checks.
 *
 *   node scripts/ai/check_orchestrator.cjs
 *
 * Verifies the allow-list, approval checkpoints, dependency order, tamper
 * rejection, deterministic network-free Mock planning and the absence of any
 * database/credential/tool fields in a plan.
 */
const {
  ORCHESTRATOR_CAPABILITIES,
  ORCHESTRATOR_TOOL_ALLOWLIST,
  validateOrchestrationPlan,
  assertValidOrchestrationPlan,
} = require("../../.check-build/ai/orchestrator.js");
const { planOrchestrationMock } = require("../../.check-build/ai/orchestrator-mock.js");

const failures = [];
const check = (condition, message) => {
  if (!condition) failures.push(message);
};

const request = {
  lessonId: "3f2504e0-4f89-41d3-9a0c-0305e82c3301",
  teacherId: "3f2504e0-4f89-41d3-9a0c-0305e82c3302",
  approvedObjectiveCount: 2,
};

(async () => {
  const first = planOrchestrationMock(request);
  const second = planOrchestrationMock(request);
  check(JSON.stringify(first) === JSON.stringify(second), "Mock planning must be deterministic");
  check(validateOrchestrationPlan(first).ok, "the generated plan must validate");
  check(first.networkUsed === false && first.mode === "mock", "the Mock plan must declare no network use");

  check(JSON.stringify(ORCHESTRATOR_TOOL_ALLOWLIST) === JSON.stringify(ORCHESTRATOR_CAPABILITIES), "the tool allow-list must equal the reviewed capability set");
  check(first.steps.every((step) => ORCHESTRATOR_CAPABILITIES.includes(step.capability)), "every step must use an allow-listed capability");
  check(first.steps.length === 3, "two objectives must plan context, assessment and analysis");
  check(first.steps[0].capability === "lesson_context" && first.steps[0].dependsOn.length === 0, "lesson context must be the first step");
  check(first.steps[1].capability === "assessment" && first.steps[1].dependsOn[0] === first.steps[0].id, "assessment must depend on lesson context");
  check(first.steps[2].capability === "learning_analysis" && first.steps[2].dependsOn[0] === first.steps[1].id, "analysis must depend on assessment");
  check(first.approvals.some((approval) => approval.kind === "lesson_context"), "lesson context must require approval");
  check(first.approvals.some((approval) => approval.kind === "assessment"), "assessment must require approval");
  check(!first.approvals.some((approval) => approval.kind === "learning_analysis" || approval.kind === "intervention"), "read-only analysis must not require approval");

  const noObjectives = planOrchestrationMock({ ...request, approvedObjectiveCount: 0 });
  check(!noObjectives.steps.some((step) => step.capability === "assessment"), "assessment must be omitted without approved objectives");
  check(noObjectives.steps.some((step) => step.capability === "learning_analysis"), "analysis can still follow the lesson context");
  check(noObjectives.warnings.some((warning) => /objective/i.test(warning)), "missing objectives must be explained as a warning");
  check(validateOrchestrationPlan(noObjectives).ok, "the no-objective plan must still validate");

  const withIntervention = planOrchestrationMock({ ...request, includeIntervention: true });
  check(withIntervention.steps.some((step) => step.capability === "intervention_plan"), "intervention planning must be opt-in");
  check(withIntervention.approvals.some((approval) => approval.kind === "intervention"), "intervention must require approval");

  const unknownCapability = JSON.parse(JSON.stringify(first));
  unknownCapability.steps[0].capability = "database_query";
  check(!validateOrchestrationPlan(unknownCapability).ok, "an unknown capability must be rejected");

  const missingApproval = JSON.parse(JSON.stringify(first));
  missingApproval.steps[1].requiresApproval = false;
  check(!validateOrchestrationPlan(missingApproval).ok, "an artifact without approval must be rejected");

  const wrongApproval = JSON.parse(JSON.stringify(first));
  wrongApproval.approvals = wrongApproval.approvals.filter((approval) => approval.kind !== "assessment");
  check(!validateOrchestrationPlan(wrongApproval).ok, "missing approval checkpoints must be rejected");

  const wrongTeacher = JSON.parse(JSON.stringify(first));
  wrongTeacher.teacherId = "3f2504e0-4f89-41d3-9a0c-0305e82c3399";
  check(!validateOrchestrationPlan(wrongTeacher, { teacherId: request.teacherId }).ok, "teacher mismatch must be rejected");

  const networkPlan = JSON.parse(JSON.stringify(first));
  networkPlan.networkUsed = true;
  check(!validateOrchestrationPlan(networkPlan).ok, "a Mock plan claiming network use must be rejected");

  check(assertValidOrchestrationPlan(first) === first, "assert helper must return the validated plan");
  check((() => { try { assertValidOrchestrationPlan({}); return false; } catch { return true; } })(), "assert helper must fail closed on an invalid plan");

  // Plans are data only: no DB/credentials/tools anywhere in the serialized plan.
  const forbiddenKey = /(api[_-]?key|secret|password|token|credential|database|conn(ection)?|sql|url|fetch|http|function|tool(call|s)?)/i;
  const walk = (value, path) => {
    if (Array.isArray(value)) return value.forEach((item, index) => walk(item, `${path}[${index}]`));
    if (value && typeof value === "object") {
      for (const [key, child] of Object.entries(value)) {
        check(!forbiddenKey.test(key), `plan must not contain execution field ${path}.${key}`);
        walk(child, `${path}.${key}`);
      }
    }
  };
  walk(first, "plan");

  // Mock planning must not make network calls (guard around the whole harness).
  const originalFetch = globalThis.fetch;
  let fetchCalls = 0;
  globalThis.fetch = async () => { fetchCalls += 1; throw new Error("network is not allowed"); };
  try {
    planOrchestrationMock(request);
    planOrchestrationMock({ ...request, includeIntervention: true });
    check(fetchCalls === 0, "Mock orchestration planning must make zero network calls");
  } finally {
    globalThis.fetch = originalFetch;
  }

  if (failures.length) {
    console.log("FAILED");
    for (const failure of failures) console.log(" -", failure);
    process.exit(1);
  }
  console.log("PASSED: orchestration contract (allow-list, approvals, dependency order, tamper rejection, deterministic zero-network Mock)");
})();
