import assert from "node:assert/strict";
import { Usage } from "@openai/agents";
import { assistantMessage, functionCall, modelResponse, ScriptedModel } from "@openai/agents/testing";

import type { RunAgentInput } from "../../src/lib/agent/runtime";
import { runSdkMainAgent, type SdkAgentStore } from "../../src/lib/agent/sdk-runtime";
import { testBudgetService } from "./test-budget";

type ToolCall = {
  toolId: string;
  status: string;
  output: unknown;
  idempotencyKey: string;
};

class MemoryStore implements SdkAgentStore {
  toolCalls: ToolCall[] = [];
  events: Array<{ type: string; payload: unknown }> = [];
  usage: Array<{ costUsd: number }> = [];
  runPatch: Record<string, unknown> = {};

  async createRun() { return "sdk-test-run"; }
  async event(_runId: string, type: string, payload: unknown) { this.events.push({ type, payload }); }
  async updateRun(_runId: string, patch: Record<string, unknown>) { this.runPatch = patch; }
  async recordToolCall(input: ToolCall & { runId: string }) { this.toolCalls.push(input); }
  async recordPlan() {}
  async recordUsage(input: { costUsd: number }) { this.usage.push(input); }
  async readSpentUsd() { return 0; }
}

function input(overrides: Partial<RunAgentInput> = {}): RunAgentInput {
  return {
    supabase: {} as never,
    teacherId: "teacher-a",
    goal: "Summarize the classroom.",
    classroomId: "b1000000-0000-4000-8000-000000000001",
    lessonId: null,
    mode: "openai",
    ...overrides,
  };
}

async function normalRun() {
  const store = new MemoryStore();
  const model = new ScriptedModel([
    modelResponse({
      output: [functionCall("classroom__roster_summary", {
        classroomId: "b1000000-0000-4000-8000-000000000001",
      }, { callId: "call-1" })],
      usage: new Usage({ requests: 1, input_tokens: 1, output_tokens: 1, total_tokens: 2 }),
    }),
    modelResponse({ output: [assistantMessage("Classroom has four students.")], usage: new Usage({ requests: 1, input_tokens: 1, output_tokens: 1, total_tokens: 2 }) }),
  ]);
  const result = await runSdkMainAgent(input(), {
    model,
    store,
    budget: testBudgetService(),
    executor: async () => ({ students: 4 }),
  });
  assert.equal(result.status, "completed");
  assert.equal(result.toolCalls, 1);
  assert.equal(store.toolCalls.length, 1);
  assert.equal(store.toolCalls[0].status, "succeeded");
  assert.match(JSON.stringify(store.toolCalls[0].output), /students/);
  assert.ok(store.events.some((event) => event.type === "observation"));
  assert.ok(store.events.some((event) => event.type === "finished"));
  assert.equal(store.usage.length, 0);
  console.log("SDK_NORMAL_RUN=PASS");
}

async function finishRun() {
  const store = new MemoryStore();
  const model = new ScriptedModel([
    modelResponse({
      output: [functionCall("agent__finish", { summary: "Done safely." }, { callId: "finish-1" })],
      usage: new Usage({ requests: 1, input_tokens: 1, output_tokens: 1, total_tokens: 2 }),
    }),
  ]);
  const result = await runSdkMainAgent(input(), { model, store, budget: testBudgetService(), executor: async () => ({ ok: true }) });
  assert.equal(result.status, "completed");
  assert.equal(result.summary, "Done safely.");
  assert.equal(store.toolCalls.length, 0);
  console.log("SDK_FINISH_TOOL=PASS");
}

async function redactionRun() {
  const store = new MemoryStore();
  const model = new ScriptedModel([
    modelResponse({
      output: [functionCall("classroom__roster_summary", {
        classroomId: "b1000000-0000-4000-8000-000000000001",
      }, { callId: "call-redact" })],
      usage: new Usage({ requests: 1, input_tokens: 1, output_tokens: 1, total_tokens: 2 }),
    }),
    modelResponse({ output: [assistantMessage("Done.")], usage: new Usage({ requests: 1, input_tokens: 1, output_tokens: 1, total_tokens: 2 }) }),
  ]);
  const result = await runSdkMainAgent(input(), {
    model,
    store,
    budget: testBudgetService(),
    executor: async () => ({ content: "SECRET_LESSON_TEXT", students: 4 }),
  });
  assert.equal(result.status, "completed");
  assert.equal(JSON.stringify(store.toolCalls).includes("SECRET_LESSON_TEXT"), false);
  assert.equal(JSON.stringify(store.events).includes("SECRET_LESSON_TEXT"), false);
  console.log("SDK_TRACE_REDACTION=PASS");
}

async function authorizationDenial() {
  const store = new MemoryStore();
  const model = new ScriptedModel([
    modelResponse({
      output: [functionCall("classroom__roster_summary", {
        classroomId: "b1000000-0000-4000-8000-000000000002",
      }, { callId: "call-denied" })],
      usage: new Usage({ requests: 1, input_tokens: 1, output_tokens: 1, total_tokens: 2 }),
    }),
    modelResponse({ output: [assistantMessage("I could not access that classroom.")], usage: new Usage({ requests: 1, input_tokens: 1, output_tokens: 1, total_tokens: 2 }) }),
  ]);
  const result = await runSdkMainAgent(input(), {
    model,
    store,
    budget: testBudgetService(),
    executor: async () => ({ error: "classroom_not_found_or_not_owned" }),
  });
  assert.equal(result.status, "completed");
  assert.match(JSON.stringify(store.toolCalls), /classroom_not_found_or_not_owned/);
  console.log("SDK_AUTHORIZATION_DENIAL_TRACE=PASS");
}

async function main() {
  await normalRun();
  await finishRun();
  await redactionRun();
  await authorizationDenial();
  console.log("SDK_ADAPTER_TESTS=PASS");
}

main().catch((error) => { console.error(error); process.exit(1); });






