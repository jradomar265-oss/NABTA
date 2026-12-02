import fs from "node:fs";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import { runMainAgent } from "../../src/lib/agent/runtime";

function envValue(name: string): string {
  const line = fs.readFileSync(".env.local", "utf8").split(/\r?\n/).find((row) => row.startsWith(`${name}=`));
  if (!line) throw new Error(`missing ${name}`);
  return line.slice(name.length + 1).trim().replace(/^"|"$/g, "");
}

async function main() {
  const password = process.env.NABTA_TEACHER_PASSWORD;
  if (!password) throw new Error("test password not supplied");
  const url = envValue("NEXT_PUBLIC_SUPABASE_URL");
  const key = envValue("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
  const supabase = createClient(url, key, { auth: { persistSession: false } });
  const { data: auth, error: authError } = await supabase.auth.signInWithPassword({ email: "teacher.a@example.invalid", password });
  if (authError || !auth.user) throw new Error("teacher login failed");

  const cross = await runMainAgent({
    supabase,
    teacherId: auth.user.id,
    goal: "Inspect Classroom B.",
    classroomId: "b1000000-0000-4000-8000-000000000002",
    mode: "mock",
    mockTurns: [
      { type: "call_tool", toolId: "classroom.roster_summary", input: { classroomId: "b1000000-0000-4000-8000-000000000002" } },
      { type: "finish", summary: "No cross-classroom data returned." },
    ],
  });
  assert.equal(cross.status, "completed");
  assert.equal(cross.toolCalls, 1);
  const { data: crossCalls } = await supabase.from("main_agent_tool_calls").select("output").eq("run_id", cross.runId).single();
  assert.match(JSON.stringify(crossCalls), /classroom_not_found_or_not_owned/);
  console.log("CROSS_CLASSROOM_DENIAL=PASS");

  const invalid = await runMainAgent({
    supabase,
    teacherId: auth.user.id,
    goal: "Read an invalid lesson.",
    mode: "mock",
    mockTurns: [
      { type: "call_tool", toolId: "lesson.get", input: { lessonId: "not-a-uuid" } },
      { type: "finish", summary: "Invalid input stopped." },
    ],
  });
  assert.equal(invalid.status, "completed");
  const { data: invalidCalls } = await supabase.from("main_agent_tool_calls").select("status,error_code").eq("run_id", invalid.runId).single();
  assert.equal(invalidCalls?.status, "failed");
  assert.equal(invalidCalls?.error_code, "invalid_tool_input");
  console.log("INVALID_TOOL_INPUT=PASS");

  let openAiCalls = 0;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    if (String(input).includes("api.openai.com")) openAiCalls += 1;
    return originalFetch(input, init);
  }) as typeof fetch;
  try {
    const mock = await runMainAgent({
      supabase,
      teacherId: auth.user.id,
      goal: "Mock-only check.",
      mode: "mock",
      mockTurns: [{ type: "finish", summary: "Mock complete." }],
    });
    assert.equal(mock.status, "completed");
    assert.equal(openAiCalls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
  console.log("MOCK_ZERO_NETWORK=PASS");

  console.log("AGENT_SECURITY_TESTS=PASS");
}

main().catch((error) => { console.error(error); process.exit(1); });
