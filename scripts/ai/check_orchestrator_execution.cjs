/* eslint-disable @typescript-eslint/no-require-imports -- Node check script loads the compiled CommonJS build */
/**
 * Phase 3 Task 2B — orchestration executor checks.
 *
 *   node scripts/ai/check_orchestrator_execution.cjs
 *
 * Tests the pure security/approval decisions used by the executor, plus static
 * contracts proving the server executor recomputes plans, authenticates itself and
 * never approves/publishes/assigns.
 */
const fs = require("node:fs");
const path = require("node:path");
const {
  authorizeLessonOwnership,
  authorizeOrchestratorSession,
  classifyCoreSignalUrl,
  completedStepIds,
  evaluateOrchestrationStep,
} = require("../../.check-build/server/orchestration/executor-core.js");
const { planOrchestrationMock } = require("../../.check-build/ai/orchestrator-mock.js");
const { validateOrchestrationPlan } = require("../../.check-build/ai/orchestrator.js");

const failures = [];
const check = (condition, message) => { if (!condition) failures.push(message); };

const LESSON = "3f2504e0-4f89-41d3-9a0c-0305e82c3301";
const TEACHER = "3f2504e0-4f89-41d3-9a0c-0305e82c3302";
const OBJECTIVE_A = "3f2504e0-4f89-41d3-9a0c-0305e82c3310";
const OBJECTIVE_B = "3f2504e0-4f89-41d3-9a0c-0305e82c3311";
const CLASSROOM = "3f2504e0-4f89-41d3-9a0c-0305e82c3320";

const plan = planOrchestrationMock({
  lessonId: LESSON,
  teacherId: TEACHER,
  approvedObjectiveCount: 2,
  includeIntervention: true,
});
check(validateOrchestrationPlan(plan).ok, "test plan must be valid");

const emptyState = {
  approvedObjectiveIds: [OBJECTIVE_A, OBJECTIVE_B],
  context: null,
  assessment: null,
  analysis: null,
  intervention: null,
};
const approvedContextState = { ...emptyState, context: { id: "ctx-1", status: "approved" } };
const draftContextState = { ...emptyState, context: { id: "ctx-1", status: "draft" } };
const approvedAssessmentState = { ...approvedContextState, assessment: { id: "as-1", status: "approved" } };
const draftAssessmentState = { ...approvedContextState, assessment: { id: "as-1", status: "draft" } };
const analysisState = { ...approvedAssessmentState, analysis: { id: "an-1" } };
const readyResources = {
  classroomId: CLASSROOM,
  classroomOwned: true,
  lessonAssigned: true,
  objectiveId: OBJECTIVE_A,
  selectedObjectiveApproved: true,
};

// Authentication: no client, anonymous, student, teacher.
check(!authorizeOrchestratorSession({ supabaseAvailable: false, userId: null, role: null }).ok, "missing Supabase must block");
check(!authorizeOrchestratorSession({ supabaseAvailable: true, userId: null, role: null }).ok, "anonymous must be blocked");
check(!authorizeOrchestratorSession({ supabaseAvailable: true, userId: "u", role: "student" }).ok, "students must be blocked");
check(!authorizeOrchestratorSession({ supabaseAvailable: true, userId: "u", role: "admin" }).ok, "non-teacher roles must be blocked");
check(authorizeOrchestratorSession({ supabaseAvailable: true, userId: "u", role: "teacher" }).ok, "teachers must pass");

// Ownership: direct and cross-teacher denial.
check(authorizeLessonOwnership({ teacherId: TEACHER }, TEACHER).ok, "owning teacher must pass");
check(!authorizeLessonOwnership({ teacherId: "3f2504e0-4f89-41d3-9a0c-0305e82c3399" }, TEACHER).ok, "cross-teacher access must be blocked");
check(!authorizeLessonOwnership(null, TEACHER).ok, "missing lesson must be blocked");

// Execution order / dependencies.
let e = evaluateOrchestrationStep(plan, "step-1", emptyState);
check(e.action === "execute", "empty state may execute lesson context");
e = evaluateOrchestrationStep(plan, "step-2", emptyState);
check(e.action === "blocked", "assessment must be blocked without context");
e = evaluateOrchestrationStep(plan, "step-2", draftContextState);
check(e.action === "awaiting_approval" && e.approvalStepId === "step-1" && e.approvalKind === "lesson_context", "assessment must wait for context approval");
e = evaluateOrchestrationStep(plan, "step-2", approvedContextState);
check(e.action === "execute", "approved context unlocks assessment");
e = evaluateOrchestrationStep(plan, "step-2", draftAssessmentState);
check(e.action === "awaiting_approval" && e.approvalStepId === "step-2", "draft assessment awaits its own approval");
e = evaluateOrchestrationStep(plan, "step-3", draftAssessmentState);
check(e.action === "awaiting_approval" && e.approvalStepId === "step-2", "analysis must wait for assessment approval");
e = evaluateOrchestrationStep(plan, "step-3", approvedAssessmentState, readyResources);
check(e.action === "execute", "approved assessment plus classroom unlocks analysis");
e = evaluateOrchestrationStep(plan, "step-3", analysisState, readyResources);
check(e.action === "completed", "existing analysis must not be regenerated");
e = evaluateOrchestrationStep(plan, "step-4", analysisState, readyResources);
check(e.action === "execute", "analysis plus approved objective unlocks intervention planning");
e = evaluateOrchestrationStep(plan, "step-4", analysisState, { ...readyResources, selectedObjectiveApproved: false });
check(e.action === "blocked", "unapproved objective must block intervention planning");
e = evaluateOrchestrationStep(plan, "step-4", analysisState, { ...readyResources, classroomOwned: false });
check(e.action === "blocked", "cross-teacher classroom must block");
e = evaluateOrchestrationStep(plan, "step-4", analysisState, { ...readyResources, lessonAssigned: false });
check(e.action === "blocked", "unassigned lesson must block");
e = evaluateOrchestrationStep(plan, "step-99", emptyState);
check(e.action === "blocked", "unknown/tampered step must be blocked");

// Partial progress reporting.
check(JSON.stringify(completedStepIds(plan, draftContextState)) === JSON.stringify(["step-1"]), "draft context counts as completed progress");
check(JSON.stringify(completedStepIds(plan, draftAssessmentState)) === JSON.stringify(["step-1", "step-2"]), "draft assessment counts as completed progress");

// Redirect signals are classified; only a notice is a *candidate* success.
check(classifyCoreSignalUrl("/teacher?notice=challenges-generated").kind === "success", "notice is a candidate success");
check(classifyCoreSignalUrl("/teacher?error=Nothing%20was%20saved").kind === "failure", "error signal must be a failure");
check(classifyCoreSignalUrl("/teacher?notice=x&error=y").kind === "failure", "error wins over notice");
check(classifyCoreSignalUrl("/teacher").kind === "failure", "unrecognized signal is never success");

// Static executor contracts.
const executorSource = fs.readFileSync(path.join(__dirname, "..", "..", "src", "lib", "server", "orchestration", "execute.ts"), "utf8");
check(executorSource.includes("createSupabaseServerClient"), "executor must create its own session client");
check(executorSource.includes("planOrchestrationMock"), "executor must recompute the plan server-side");
check(executorSource.includes("validateOrchestrationPlan"), "executor must validate the recomputed plan");
check(!/input\.(userId|user|supabase|plan)/.test(executorSource), "executor input must not accept identity, client or plan");
check(!/approveIntervention|approveAssessment|assignIntervention/.test(executorSource), "executor must not call approval/assignment actions");
check(!/\.update\(\{[^}]*status:\s*["'](published|assigned|approved)["']/.test(executorSource), "executor must not publish/assign/approve");
check(!/service[_-]?role/i.test(executorSource), "executor must not use a service role");

// No DB/credential/tool fields leak into plans or outcomes; no network in pure decisions.
const forbiddenKey = /(api[_-]?key|secret|password|token|credential|database|connection|sql|url|fetch|http|function|tool(call|s)?)/i;
const walk = (value) => {
  if (Array.isArray(value)) return value.forEach(walk);
  if (value && typeof value === "object") {
    for (const [key, child] of Object.entries(value)) {
      check(!forbiddenKey.test(key), `forbidden execution field: ${key}`);
      walk(child);
    }
  }
};
walk(plan);
walk(evaluateOrchestrationStep(plan, "step-1", emptyState));

const originalFetch = globalThis.fetch;
let calls = 0;
globalThis.fetch = async () => { calls += 1; throw new Error("network is not allowed"); };
try {
  const localPlan = planOrchestrationMock({ lessonId: LESSON, teacherId: TEACHER, approvedObjectiveCount: 2 });
  evaluateOrchestrationStep(localPlan, "step-1", emptyState);
  check(calls === 0, "pure orchestration decisions must make zero network calls");
} finally {
  globalThis.fetch = originalFetch;
}

if (failures.length) {
  console.log("FAILED");
  for (const failure of failures) console.log(" -", failure);
  process.exit(1);
}
console.log("PASSED: orchestration executor (auth/ownership denials, plan ordering, approval gates, partial progress, safe signals, no approval/publish/assign, zero network)");
