import assert from "node:assert/strict";
import fs from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { runMainAgent } from "../../src/lib/agent/runtime";

function envValue(name: string): string {
  const line = fs.readFileSync(".env.local", "utf8").split(/\r?\n/).find((row) => row.startsWith(`${name}=`));
  if (!line) throw new Error(`missing ${name}`);
  return line.slice(name.length + 1).trim().replace(/^"|"$/g, "");
}

async function main() {
  const url = envValue("NEXT_PUBLIC_SUPABASE_URL");
  const key = envValue("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
  const password = process.env.NABTA_TEACHER_PASSWORD;
  if (!password) throw new Error("test password not supplied");
  const supabase = createClient(url, key, { auth: { persistSession: false } });
  const { data: auth, error: authError } = await supabase.auth.signInWithPassword({ email: "teacher.a@example.invalid", password });
  if (authError || !auth.user) throw new Error("teacher login failed");
  const teacherId = auth.user.id;

  const base = { supabase, teacherId, goal: "Summarize my Classroom A evidence and roster.", classroomId: "b1000000-0000-4000-8000-000000000001" };

  const normal = await runMainAgent({
    ...base,
    mode: "mock",
    mockTurns: [
      { type: "call_tool", toolId: "classroom.roster_summary", input: { classroomId: base.classroomId } },
      { type: "finish", summary: "Classroom summary complete." },
    ],
  });
  assert.equal(normal.status, "completed");
  assert.equal(normal.toolCalls, 1);

  const replan = await runMainAgent({
    ...base,
    mode: "mock",
    mockTurns: [
      { type: "call_tool", toolId: "lesson.get", input: { lessonId: "00000000-0000-4000-8000-000000000000" } },
      { type: "call_tool", toolId: "classroom.roster_summary", input: { classroomId: base.classroomId } },
      { type: "finish", summary: "Recovered from the missing lesson." },
    ],
  });
  assert.equal(replan.status, "completed");
  assert.equal(replan.toolCalls, 2);

  const denied = await runMainAgent({
    ...base,
    mode: "mock",
    mockTurns: [
      { type: "call_tool", toolId: "recommendation.list_for_student", input: {} },
      { type: "finish", summary: "Correctly stopped after a denied tool." },
    ],
  });
  assert.equal(denied.status, "completed");
  assert.equal(denied.toolCalls, 1);

  const { data: calls } = await supabase.from("main_agent_tool_calls").select("status, tool_id").in("run_id", [normal.runId, replan.runId, denied.runId]);
  assert.ok((calls ?? []).some((row) => row.status === "denied"));
  console.log("AGENT_MOCK_NORMAL=PASS");
  console.log("AGENT_MOCK_REPLAN=PASS");
  console.log("AGENT_TOOL_DENIAL=PASS");
  console.log("AGENT_MOCK_TESTS=PASS");
}

main().catch((error) => { console.error(error); process.exit(1); });
