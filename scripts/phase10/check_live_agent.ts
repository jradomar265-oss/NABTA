import fs from "node:fs";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import { runSdkMainAgent } from "../../src/lib/agent/sdk-runtime";

function loadEnv() {
  for (const line of fs.readFileSync(".env.local", "utf8").split(/\r?\n/)) {
    if (!line || line.trim().startsWith("#")) continue;
    const index = line.indexOf("=");
    if (index <= 0) continue;
    const name = line.slice(0, index).trim();
    const value = line.slice(index + 1).trim().replace(/^"|"$/g, "");
    if (!(name in process.env)) process.env[name] = value;
  }
}

async function main() {
  loadEnv();
  assert.equal(process.env.AI_PROVIDER, "openai");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const password = process.env.NABTA_TEACHER_PASSWORD;
  if (!url || !key || !password) throw new Error("local test configuration incomplete");
  const supabase = createClient(url, key, { auth: { persistSession: false } });
  const { data: auth, error: authError } = await supabase.auth.signInWithPassword({ email: "teacher.a@example.invalid", password });
  if (authError || !auth.user) throw new Error("teacher login failed");

  const result = await runSdkMainAgent({
    supabase,
    teacherId: auth.user.id,
    goal: "Give me a concise summary of Classroom A: how many students are enrolled and what evidence or analyses already exist. Do not perform any writes.",
    classroomId: "b1000000-0000-4000-8000-000000000001",
    mode: "openai",
  });
  console.log("LIVE_AGENT_STATUS=" + result.status);
  console.log("LIVE_AGENT_TOOL_CALLS=" + result.toolCalls);
  console.log("LIVE_AGENT_TURNS=" + result.turns);
  console.log("LIVE_AGENT_COST_USD=" + result.costUsd.toFixed(6));
  console.log("LIVE_AGENT_SUMMARY_CHARS=" + result.summary.length);
}

main().catch((error) => { console.error(error); process.exit(1); });
