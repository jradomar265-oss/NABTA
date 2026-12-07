"use server";

import { z } from "zod";

import { contentLanguage } from "@/lib/ai/language";
import { requireActionRole } from "@/lib/auth/action-role";
import { runMainAgent, type RunAgentResult } from "@/lib/agent/runtime";
import { runSdkMainAgent } from "@/lib/agent/sdk-runtime";

const inputSchema = z.object({
  goal: z.string().trim().min(3).max(4000),
  classroomId: z.string().uuid().nullable().optional(),
  lessonId: z.string().uuid().nullable().optional(),
}).strict();

/**
 * Teacher-only server entry point for the Main Agent. It deliberately accepts
 * only a goal and optional scope IDs; identity, budgets, tools and permissions
 * are derived server-side.
 */
export async function runTeacherMainAgent(input: unknown): Promise<RunAgentResult> {
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) throw new Error("Invalid Main Agent request.");
  const { supabase, user } = await requireActionRole("teacher");

  if (parsed.data.classroomId) {
    const { data } = await supabase.from("classrooms").select("id").eq("id", parsed.data.classroomId).eq("teacher_id", user.id).maybeSingle();
    if (!data) throw new Error("That classroom does not belong to you.");
  }
  // The agent's text is about lesson material: the lesson's own language when a lesson is
  // named, otherwise the language of the teacher's request.
  let contentLocale = contentLanguage(parsed.data.goal);
  if (parsed.data.lessonId) {
    const { data } = await supabase.from("lessons").select("id, title, content").eq("id", parsed.data.lessonId).eq("teacher_id", user.id).maybeSingle();
    if (!data) throw new Error("That lesson does not belong to you.");
    contentLocale = contentLanguage(data.title as string, data.content as string | null);
  }

  const mode = process.env.AI_PROVIDER === "openai" ? "openai" : "mock";
  // Temporary parity flag: SDK is the default for OpenAI; AGENT_RUNTIME=custom
  // keeps the working legacy loop available for parity verification.
  const agentInput = {
    supabase,
    teacherId: user.id,
    goal: parsed.data.goal,
    classroomId: parsed.data.classroomId ?? null,
    lessonId: parsed.data.lessonId ?? null,
    mode,
    locale: contentLocale,
  } as const;

  if (mode !== "openai" || process.env.AGENT_RUNTIME === "custom") {
    return runMainAgent(agentInput);
  }
  return runSdkMainAgent(agentInput);
}

