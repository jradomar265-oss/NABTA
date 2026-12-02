import assert from "node:assert/strict";
import { Usage, type Model, type ModelRequest, type StreamEvent } from "@openai/agents";
import { assistantMessage, functionCall, modelResponse, ScriptedModel } from "@openai/agents/testing";

import {
  CONTROL_TOOLS,
  PLAN_RATIONALE_BY_TOOL,
  PLAN_RATIONALES,
  parseAgentPlan,
  persistedPlan,
} from "../../src/lib/agent/contracts";
import type { RunAgentInput } from "../../src/lib/agent/runtime";
import { runSdkMainAgent, type SdkAgentStore } from "../../src/lib/agent/sdk-runtime";
import { testBudgetService } from "./test-budget";

const CLASSROOM_ID = "b1000000-0000-4000-8000-000000000001";
const LESSON_ID = "e1000000-0000-4000-8000-000000000001";
const SAFE_RATIONALE = PLAN_RATIONALE_BY_TOOL["classroom.roster_summary"];
const PRIVATE_REASONING = "I privately considered several hidden alternatives before choosing this step.";

class MemoryStore implements SdkAgentStore {
  plans: unknown[] = [];
  events: Array<{ type: string; payload: unknown }> = [];

  async createRun() { return "plan-rationale-run"; }
  async event(_runId: string, type: string, payload: unknown) { this.events.push({ type, payload }); }
  async updateRun() {}
  async recordToolCall() {}
  async recordPlan(_runId: string, plan: unknown) { this.plans.push(plan); }
  async recordUsage() {}
  async readSpentUsd() { return 0; }
}

class RecordingModel implements Model {
  readonly requests: ModelRequest[] = [];
  private readonly scripted: ScriptedModel;

  constructor(steps: ConstructorParameters<typeof ScriptedModel>[0]) {
    this.scripted = new ScriptedModel(steps);
  }

  getResponse(request: ModelRequest) {
    this.requests.push(request);
    return this.scripted.getResponse(request);
  }

  getStreamedResponse(): AsyncIterable<StreamEvent> {
    throw new Error("Streaming is not used by this test.");
  }
}

function input(): RunAgentInput {
  return {
    supabase: {} as never,
    teacherId: "teacher-a",
    goal: "Summarize the classroom.",
    classroomId: CLASSROOM_ID,
    lessonId: null,
    mode: "mock",
  };
}

function plan(rationale: string) {
  return {
    summary: "Review classroom information.",
    steps: [{
      id: "roster",
      title: "Check the classroom roster",
      toolId: "classroom.roster_summary",
      input: { classroomId: CLASSROOM_ID },
      rationale,
    }],
  };
}

function planFor(toolId: keyof typeof PLAN_RATIONALE_BY_TOOL, input: Record<string, unknown>) {
  return {
    summary: "Review information.",
    steps: [{
      id: "step-1",
      title: "Review the requested evidence",
      toolId,
      input,
      rationale: PLAN_RATIONALE_BY_TOOL[toolId],
    }],
  };
}

function allPlanableReadInputsRemainValid() {
  const cases: Array<[keyof typeof PLAN_RATIONALE_BY_TOOL, Record<string, unknown>]> = [
    ["lesson.get", { lessonId: LESSON_ID }],
    ["lesson.list_objectives", { lessonId: LESSON_ID }],
    ["lesson.list_materials", { lessonId: LESSON_ID }],
    ["assessment.list", { lessonId: LESSON_ID }],
    ["evidence.submission_summary", { lessonId: LESSON_ID }],
    ["evidence.submission_summary", { classroomId: CLASSROOM_ID }],
    ["classroom.roster_summary", { classroomId: CLASSROOM_ID }],
    ["analytics.classroom_summary", { classroomId: CLASSROOM_ID }],
  ];
  for (const [toolId, input] of cases) {
    assert.doesNotThrow(() => parseAgentPlan(planFor(toolId, input)), `${toolId} valid input was rejected`);
  }
  assert.throws(() => parseAgentPlan(planFor("lesson.get", {})), /required input/);
  assert.throws(() => parseAgentPlan(planFor("lesson.get", { classroomId: CLASSROOM_ID })), /required input/);
  assert.throws(() => parseAgentPlan(planFor("evidence.submission_summary", {})), /required input/);
  console.log("PLAN_RATIONALE_ALL_TOOL_INPUTS=PASS");
}

async function withNoNetwork<T>(run: () => Promise<T>): Promise<T> {
  const originalFetch = globalThis.fetch;
  let requests = 0;
  globalThis.fetch = (async () => {
    requests += 1;
    throw new Error("Network access is forbidden in plan-rationale tests.");
  }) as typeof fetch;
  try {
    return await run();
  } finally {
    globalThis.fetch = originalFetch;
    assert.equal(requests, 0);
  }
}

function assertLegacyToolContractIsRestricted() {
  const planTool = CONTROL_TOOLS.find((item) => item.function.name === "agent__plan");
  assert.ok(planTool);
  const properties = planTool.function.parameters.properties as Record<string, unknown>;
  const steps = properties.steps as { items: { properties: Record<string, unknown> } };
  const rationale = steps.items.properties.rationale as { enum?: unknown };
  assert.deepEqual(rationale.enum, PLAN_RATIONALES);
  assert.equal(JSON.stringify(planTool).includes("private reasoning"), true);
  console.log("PLAN_RATIONALE_LEGACY_CONTRACT=PASS");
}

function unsafeRationaleIsRejectedAtPersistenceBoundary() {
  assert.throws(() => parseAgentPlan(plan(PRIVATE_REASONING)));
  assert.throws(() => parseAgentPlan(plan(PLAN_RATIONALE_BY_TOOL["lesson.get"])), /approved user-safe label/);
  assert.throws(() => parseAgentPlan({
    ...plan(SAFE_RATIONALE),
    steps: [{ ...plan(SAFE_RATIONALE).steps[0], toolId: "assessment.publish" }],
  }));
  console.log("PLAN_RATIONALE_PERSISTENCE_VALIDATION=PASS");
}

async function safeRationalePersistsThroughSdkPlanTool() {
  const store = new MemoryStore();
  const model = new RecordingModel([
    modelResponse({
      output: [functionCall("agent__plan", plan(SAFE_RATIONALE), { callId: "plan-safe" })],
      usage: new Usage({ requests: 1, input_tokens: 1, output_tokens: 1, total_tokens: 2 }),
    }),
    modelResponse({
      output: [functionCall("agent__finish", { summary: "Done." }, { callId: "finish-safe" })],
      usage: new Usage({ requests: 1, input_tokens: 1, output_tokens: 1, total_tokens: 2 }),
    }),
  ]);
  const result = await withNoNetwork(() => runSdkMainAgent(input(), { model, store, budget: testBudgetService() }));

  assert.equal(result.status, "completed");
  assert.deepEqual(store.plans, [persistedPlan(parseAgentPlan(plan(SAFE_RATIONALE)))]);
  assert.equal(JSON.stringify(model.requests[0]).includes("never include private reasoning"), true);
  console.log("PLAN_RATIONALE_SDK_SAFE_PERSISTENCE=PASS");
}

async function sdkPlanToolAcceptsLessonInput() {
  const store = new MemoryStore();
  const safeLessonPlan = planFor("lesson.get", { lessonId: LESSON_ID });
  const model = new RecordingModel([
    modelResponse({
      output: [functionCall("agent__plan", safeLessonPlan, { callId: "plan-lesson" })],
      usage: new Usage({ requests: 1, input_tokens: 1, output_tokens: 1, total_tokens: 2 }),
    }),
    modelResponse({
      output: [functionCall("agent__finish", { summary: "Done." }, { callId: "finish-lesson" })],
      usage: new Usage({ requests: 1, input_tokens: 1, output_tokens: 1, total_tokens: 2 }),
    }),
  ]);
  const result = await withNoNetwork(() => runSdkMainAgent(input(), { model, store, budget: testBudgetService() }));
  assert.equal(result.status, "completed");
  assert.deepEqual(store.plans, [persistedPlan(parseAgentPlan(safeLessonPlan))]);
  console.log("PLAN_RATIONALE_SDK_LESSON_INPUT=PASS");
}

async function privateReasoningNeverReachesSdkPersistence() {
  const store = new MemoryStore();
  const model = new RecordingModel([
    modelResponse({
      output: [functionCall("agent__plan", plan(PRIVATE_REASONING), { callId: "plan-private" })],
      usage: new Usage({ requests: 1, input_tokens: 1, output_tokens: 1, total_tokens: 2 }),
    }),
    modelResponse({
      output: [assistantMessage("No plan was recorded.")],
      usage: new Usage({ requests: 1, input_tokens: 1, output_tokens: 1, total_tokens: 2 }),
    }),
  ]);
  const result = await withNoNetwork(() => runSdkMainAgent(input(), { model, store, budget: testBudgetService() }));

  assert.equal(result.status, "completed");
  assert.equal(store.plans.length, 0);
  assert.equal(JSON.stringify(store.events).includes(PRIVATE_REASONING), false);
  console.log("PLAN_RATIONALE_SDK_PRIVATE_REASONING_REJECTED=PASS");
}

async function privateFreeTextNeverReachesSdkPersistence() {
  const store = new MemoryStore();
  const unsafePlan = {
    summary: PRIVATE_REASONING,
    steps: [{
      id: "roster",
      title: PRIVATE_REASONING,
      toolId: "classroom.roster_summary",
      input: { classroomId: CLASSROOM_ID },
      rationale: SAFE_RATIONALE,
    }],
  };
  const model = new RecordingModel([
    modelResponse({
      output: [functionCall("agent__plan", unsafePlan, { callId: "plan-free-text" })],
      usage: new Usage({ requests: 1, input_tokens: 1, output_tokens: 1, total_tokens: 2 }),
    }),
    modelResponse({
      output: [functionCall("agent__finish", { summary: "Done." }, { callId: "finish-free-text" })],
      usage: new Usage({ requests: 1, input_tokens: 1, output_tokens: 1, total_tokens: 2 }),
    }),
  ]);
  const result = await withNoNetwork(() => runSdkMainAgent(input(), { model, store, budget: testBudgetService() }));
  assert.equal(result.status, "completed");
  assert.equal(store.plans.length, 1);
  assert.equal(JSON.stringify(store.plans).includes(PRIVATE_REASONING), false);
  assert.equal(JSON.stringify(store.events).includes(PRIVATE_REASONING), false);
  console.log("PLAN_FREE_TEXT_REDACTION=PASS");
}

async function main() {
  assertLegacyToolContractIsRestricted();
  allPlanableReadInputsRemainValid();
  unsafeRationaleIsRejectedAtPersistenceBoundary();
  await safeRationalePersistsThroughSdkPlanTool();
  await sdkPlanToolAcceptsLessonInput();
  await privateReasoningNeverReachesSdkPersistence();
  await privateFreeTextNeverReachesSdkPersistence();
  console.log("PLAN_RATIONALE_TESTS=PASS");
}

main().catch((error) => { console.error(error); process.exit(1); });


