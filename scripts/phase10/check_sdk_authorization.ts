import assert from "node:assert/strict";
import {
  Usage,
  type Model,
  type ModelRequest,
  type StreamEvent,
} from "@openai/agents";
import { assistantMessage, functionCall, modelResponse, ScriptedModel } from "@openai/agents/testing";

import type { RunAgentInput } from "../../src/lib/agent/runtime";
import { runSdkMainAgent, type SdkAgentStore } from "../../src/lib/agent/sdk-runtime";
import { testBudgetService } from "./test-budget";

const TEACHER_A = "teacher-a";
const OWNED_CLASSROOM = "b1000000-0000-4000-8000-000000000001";
const OTHER_CLASSROOM = "b1000000-0000-4000-8000-000000000002";
const OWNED_LESSON = "e1000000-0000-4000-8000-000000000001";
const OTHER_LESSON = "e1000000-0000-4000-8000-000000000002";

type Filter = { column: string; value: unknown };
type QueryRecord = { table: string; filters: Filter[] };

class MemoryStore implements SdkAgentStore {
  toolCalls: Array<{ toolId: string; status: string; errorCode: string | null; output: unknown }> = [];
  events: Array<{ type: string; payload: unknown }> = [];

  async createRun() { return "sdk-authorization-run"; }
  async event(_runId: string, type: string, payload: unknown) { this.events.push({ type, payload }); }
  async updateRun() {}
  async recordToolCall(input: { toolId: string; status: string; errorCode: string | null; output: unknown }) {
    this.toolCalls.push(input);
  }
  async recordPlan() {}
  async recordUsage() {}
  async readSpentUsd() { return 0; }
}

class FakeQuery implements PromiseLike<{ data: unknown; error: null; count?: number }> {
  readonly filters: Filter[] = [];

  constructor(
    private readonly client: FakeSupabase,
    private readonly table: string,
  ) {}

  select() { return this; }
  eq(column: string, value: unknown) { this.filters.push({ column, value }); return this; }
  in(column: string, value: unknown) { this.filters.push({ column, value }); return this; }
  order() { return this; }
  limit() { return this; }
  async single() { return this.result(); }
  async maybeSingle() { return this.result(); }
  then<TResult1 = { data: unknown; error: null; count?: number }, TResult2 = never>(
    onfulfilled?: ((value: { data: unknown; error: null; count?: number }) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): Promise<TResult1 | TResult2> {
    return Promise.resolve(this.result()).then(onfulfilled, onrejected);
  }

  private result(): { data: unknown; error: null; count?: number } {
    this.client.queries.push({ table: this.table, filters: [...this.filters] });
    const filter = (column: string) => this.filters.find((item) => item.column === column)?.value;
    if (this.table === "classrooms") {
      const id = filter("id");
      const teacherId = filter("teacher_id");
      const classroom = this.client.classrooms.find((row) => row.id === id && row.teacher_id === teacherId) ?? null;
      return { data: classroom, error: null };
    }
    if (this.table === "lessons") {
      const id = filter("id");
      const teacherId = filter("teacher_id");
      const lesson = this.client.lessons.find((row) => row.id === id && row.teacher_id === teacherId) ?? null;
      return { data: lesson, error: null };
    }
    if (this.table === "classroom_memberships") {
      const classroomId = filter("classroom_id");
      const count = this.client.memberships.filter((row) => row.classroom_id === classroomId).length;
      return { data: null, error: null, count };
    }
    throw new Error(`Unexpected fake table: ${this.table}`);
  }
}

class FakeSupabase {
  readonly queries: QueryRecord[] = [];
  readonly classrooms = [
    { id: OWNED_CLASSROOM, name: "Owned classroom", teacher_id: TEACHER_A },
    { id: OTHER_CLASSROOM, name: "Other classroom", teacher_id: "teacher-b" },
  ];
  readonly lessons = [
    {
      id: OWNED_LESSON,
      teacher_id: TEACHER_A,
      title: "Fractions",
      learning_objective: "Compare fractions.",
      content: "SENSITIVE_LESSON_MARKER",
    },
    {
      id: OTHER_LESSON,
      teacher_id: "teacher-b",
      title: "Other lesson",
      learning_objective: "Private.",
      content: "OTHER_TEACHER_SECRET",
    },
  ];
  readonly memberships = [
    { classroom_id: OWNED_CLASSROOM, student_id: "student-1" },
    { classroom_id: OWNED_CLASSROOM, student_id: "student-2" },
  ];

  from(table: string) { return new FakeQuery(this, table); }
}

class RecordingModel implements Model {
  readonly requests: ModelRequest[] = [];
  private readonly scripted: ScriptedModel;

  constructor(responses: ConstructorParameters<typeof ScriptedModel>[0]) {
    this.scripted = new ScriptedModel(responses);
  }

  getResponse(request: ModelRequest) {
    this.requests.push(request);
    return this.scripted.getResponse(request);
  }

  getStreamedResponse(): AsyncIterable<StreamEvent> {
    throw new Error("Streaming is not used by these tests.");
  }
}

function agentInput(supabase: FakeSupabase, overrides: Partial<RunAgentInput> = {}): RunAgentInput {
  return {
    supabase: supabase as never,
    teacherId: TEACHER_A,
    goal: "Inspect permitted learning evidence.",
    classroomId: OWNED_CLASSROOM,
    lessonId: OWNED_LESSON,
    mode: "mock",
    ...overrides,
  };
}

function toolModel(name: string, arguments_: Record<string, unknown>, final = "Inspection complete.") {
  return new RecordingModel([
    modelResponse({
      output: [functionCall(name, arguments_, { callId: `${name}-call` })],
      usage: new Usage({ requests: 1, input_tokens: 1, output_tokens: 1, total_tokens: 2 }),
    }),
    modelResponse({
      output: [assistantMessage(final)],
      usage: new Usage({ requests: 1, input_tokens: 1, output_tokens: 1, total_tokens: 2 }),
    }),
  ]);
}

async function withNoNetwork<T>(run: () => Promise<T>): Promise<T> {
  const originalFetch = globalThis.fetch;
  let requests = 0;
  globalThis.fetch = (async () => {
    requests += 1;
    throw new Error("Network access is forbidden in SDK authorization tests.");
  }) as typeof fetch;
  try {
    return await run();
  } finally {
    globalThis.fetch = originalFetch;
    assert.equal(requests, 0, "database-free SDK tests must not make network requests");
  }
}

function assertOwnershipFilter(query: QueryRecord, teacherId: string) {
  assert.ok(query.filters.some((filter) => filter.column === "teacher_id" && filter.value === teacherId));
}

async function authorizedAccessUsesDeterministicLayer() {
  const supabase = new FakeSupabase();
  const store = new MemoryStore();
  const model = toolModel("classroom__roster_summary", { classroomId: OWNED_CLASSROOM });
  const result = await withNoNetwork(() => runSdkMainAgent(agentInput(supabase), { model, store, budget: testBudgetService() }));

  assert.equal(result.status, "completed");
  assert.equal(store.toolCalls[0]?.status, "succeeded");
  assert.match(JSON.stringify(store.toolCalls[0]?.output), /students/);
  const ownershipQuery = supabase.queries.find((query) => query.table === "classrooms");
  assert.ok(ownershipQuery, "the SDK callback must query classroom ownership through executeReadTool");
  assertOwnershipFilter(ownershipQuery, TEACHER_A);
  console.log("SDK_AUTHORIZED_CLASSROOM=PASS");
}

async function crossScopeIsDeniedByOwnershipQuery() {
  const supabase = new FakeSupabase();
  const store = new MemoryStore();
  const model = toolModel("lesson__get", { lessonId: OTHER_LESSON });
  const result = await withNoNetwork(() => runSdkMainAgent(agentInput(supabase), { model, store, budget: testBudgetService() }));

  assert.equal(result.status, "completed");
  assert.match(JSON.stringify(store.toolCalls[0]?.output), /lesson_not_found_or_not_owned/);
  const ownershipQuery = supabase.queries.find((query) => query.table === "lessons");
  assert.ok(ownershipQuery);
  assertOwnershipFilter(ownershipQuery, TEACHER_A);
  console.log("SDK_CROSS_SCOPE_DENIAL=PASS");
}

async function invalidArgumentsNeverReachDataLayer() {
  const supabase = new FakeSupabase();
  const store = new MemoryStore();
  const model = toolModel("lesson__get", { lessonId: "not-a-uuid" });
  await withNoNetwork(() => runSdkMainAgent(agentInput(supabase), { model, store, budget: testBudgetService() }));

  assert.equal(supabase.queries.length, 0, "invalid SDK tool arguments must not reach executeReadTool queries");
  assert.equal(store.toolCalls.length, 0, "the SDK schema must reject invalid arguments before the callback executes");
  console.log("SDK_INVALID_TOOL_ARGUMENTS=PASS");
}

async function missingTeacherContextCannotReadOwnedLesson() {
  const supabase = new FakeSupabase();
  const store = new MemoryStore();
  const model = toolModel("lesson__get", { lessonId: OWNED_LESSON });
  const result = await withNoNetwork(() => runSdkMainAgent(agentInput(supabase, { teacherId: "" }), { model, store, budget: testBudgetService() }));

  assert.equal(result.status, "completed");
  assert.match(JSON.stringify(store.toolCalls[0]?.output), /lesson_not_found_or_not_owned/);
  const ownershipQuery = supabase.queries.find((query) => query.table === "lessons");
  assert.ok(ownershipQuery);
  assertOwnershipFilter(ownershipQuery, "");
  console.log("SDK_MISSING_TEACHER_CONTEXT_DENIAL=PASS");
}

async function sensitiveLessonContentIsNotPersistedInTrace() {
  const supabase = new FakeSupabase();
  const store = new MemoryStore();
  const model = toolModel("lesson__get", { lessonId: OWNED_LESSON });
  const result = await withNoNetwork(() => runSdkMainAgent(agentInput(supabase), { model, store, budget: testBudgetService() }));

  assert.equal(result.status, "completed");
  const trace = JSON.stringify({ toolCalls: store.toolCalls, events: store.events });
  assert.equal(trace.includes("SENSITIVE_LESSON_MARKER"), false);
  console.log("SDK_SENSITIVE_TRACE_REDACTION=PASS");
}

async function excludedToolsAreNotGivenToTheSdk() {
  const supabase = new FakeSupabase();
  const store = new MemoryStore();
  const model = new RecordingModel([
    modelResponse({
      output: [assistantMessage("No tool needed.")],
      usage: new Usage({ requests: 1, input_tokens: 1, output_tokens: 1, total_tokens: 2 }),
    }),
  ]);
  await withNoNetwork(() => runSdkMainAgent(agentInput(supabase), { model, store, budget: testBudgetService() }));

  const catalog = JSON.stringify(model.requests[0]);
  assert.equal(catalog.includes("recommendation__list_for_student"), false);
  assert.equal(catalog.includes("assessment__publish"), false);
  assert.equal(supabase.queries.length, 0);
  console.log("SDK_STUDENT_AND_CONSEQUENTIAL_TOOLS_EXCLUDED=PASS");
}

async function main() {
  await authorizedAccessUsesDeterministicLayer();
  await crossScopeIsDeniedByOwnershipQuery();
  await invalidArgumentsNeverReachDataLayer();
  await missingTeacherContextCannotReadOwnedLesson();
  await sensitiveLessonContentIsNotPersistedInTrace();
  await excludedToolsAreNotGivenToTheSdk();
  console.log("SDK_AUTHORIZATION_TESTS=PASS");
}

main().catch((error) => { console.error(error); process.exit(1); });

