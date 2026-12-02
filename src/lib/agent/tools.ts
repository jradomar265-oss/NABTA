import type { SupabaseClient } from "@supabase/supabase-js";

import { readTool } from "./contracts";

export type ToolContext = { supabase: SupabaseClient; teacherId: string };

function bounded(text: string | null | undefined, max = 4000): string {
  const value = (text ?? "").trim();
  return value.length > max ? `${value.slice(0, max)}…` : value;
}

async function ownedLesson(ctx: ToolContext, lessonId: string) {
  const { data } = await ctx.supabase
    .from("lessons")
    .select("id, title, learning_objective, content")
    .eq("id", lessonId)
    .eq("teacher_id", ctx.teacherId)
    .maybeSingle();
  return data;
}

async function ownedClassroom(ctx: ToolContext, classroomId: string) {
  const { data } = await ctx.supabase
    .from("classrooms")
    .select("id, name, teacher_id")
    .eq("id", classroomId)
    .eq("teacher_id", ctx.teacherId)
    .maybeSingle();
  return data;
}

export async function executeReadTool(ctx: ToolContext, toolId: string, rawInput: unknown): Promise<unknown> {
  const tool = readTool(toolId);
  if (!tool) throw new Error("tool_not_allowlisted");
  const parsed = tool.inputSchema.safeParse(rawInput);
  if (!parsed.success) throw new Error("invalid_tool_input");
  const input = parsed.data as Record<string, string | undefined>;

  if (toolId === "lesson.get") {
    const lesson = await ownedLesson(ctx, input.lessonId!);
    if (!lesson) return { error: "lesson_not_found_or_not_owned" };
    return { id: lesson.id, title: lesson.title, learningObjective: bounded(lesson.learning_objective, 1000), content: bounded(lesson.content, 4000) };
  }

  if (toolId === "lesson.list_objectives") {
    if (!(await ownedLesson(ctx, input.lessonId!))) return { error: "lesson_not_found_or_not_owned" };
    const { data } = await ctx.supabase.from("lesson_objectives").select("position, statement, skills, approved").eq("lesson_id", input.lessonId).order("position");
    return { objectives: (data ?? []).slice(0, 40) };
  }

  if (toolId === "lesson.list_materials") {
    if (!(await ownedLesson(ctx, input.lessonId!))) return { error: "lesson_not_found_or_not_owned" };
    const { data } = await ctx.supabase.from("lesson_materials").select("original_filename, mime_type, size_bytes, extraction_status, extraction_error, updated_at").eq("lesson_id", input.lessonId).maybeSingle();
    return { material: data ? { filename: data.original_filename, mimeType: data.mime_type, sizeBytes: data.size_bytes, extractionStatus: data.extraction_status, extractionError: bounded(data.extraction_error, 300) } : null };
  }

  if (toolId === "assessment.list") {
    if (!(await ownedLesson(ctx, input.lessonId!))) return { error: "lesson_not_found_or_not_owned" };
    const { data } = await ctx.supabase.from("assessments").select("id, title, kind, status").eq("lesson_id", input.lessonId).eq("teacher_id", ctx.teacherId);
    return { assessments: (data ?? []).slice(0, 20) };
  }

  if (toolId === "evidence.submission_summary") {
    let assessmentIds: string[] = [];
    if (input.lessonId) {
      if (!(await ownedLesson(ctx, input.lessonId))) return { error: "lesson_not_found_or_not_owned" };
      const { data } = await ctx.supabase.from("assessments").select("id").eq("lesson_id", input.lessonId).eq("teacher_id", ctx.teacherId);
      assessmentIds = (data ?? []).map((row) => row.id as string);
    } else if (input.classroomId) {
      if (!(await ownedClassroom(ctx, input.classroomId))) return { error: "classroom_not_found_or_not_owned" };
      const { data } = await ctx.supabase.from("lesson_assignments").select("lesson_id").eq("classroom_id", input.classroomId);
      const lessonIds = (data ?? []).map((row) => row.lesson_id as string);
      if (lessonIds.length) {
        const { data: assessments } = await ctx.supabase.from("assessments").select("id").in("lesson_id", lessonIds).eq("teacher_id", ctx.teacherId);
        assessmentIds = (assessments ?? []).map((row) => row.id as string);
      }
    } else {
      return { error: "lesson_or_classroom_required" };
    }
    if (!assessmentIds.length) return { submissions: 0, answers: 0, note: "No assessments found for the requested scope." };
    const { count: submissions } = await ctx.supabase.from("submissions").select("id", { count: "exact", head: true }).in("assessment_id", assessmentIds);
    const { data: submissionRows } = await ctx.supabase.from("submissions").select("id").in("assessment_id", assessmentIds);
    const ids = (submissionRows ?? []).map((row) => row.id as string);
    const { count: answers } = ids.length ? await ctx.supabase.from("student_answers").select("id", { count: "exact", head: true }).in("submission_id", ids) : { count: 0 };
    return { submissions: submissions ?? 0, answers: answers ?? 0, assessments: assessmentIds.length };
  }

  if (toolId === "classroom.roster_summary") {
    if (!(await ownedClassroom(ctx, input.classroomId!))) return { error: "classroom_not_found_or_not_owned" };
    const { count } = await ctx.supabase.from("classroom_memberships").select("student_id", { count: "exact", head: true }).eq("classroom_id", input.classroomId);
    return { students: count ?? 0 };
  }

  if (toolId === "analytics.classroom_summary") {
    if (!(await ownedClassroom(ctx, input.classroomId!))) return { error: "classroom_not_found_or_not_owned" };
    const { count: lessons } = await ctx.supabase.from("lesson_assignments").select("id", { count: "exact", head: true }).eq("classroom_id", input.classroomId);
    const { count: analyses } = await ctx.supabase.from("learning_analyses").select("id", { count: "exact", head: true }).eq("classroom_id", input.classroomId).eq("teacher_id", ctx.teacherId);
    const { count: interventions } = await ctx.supabase.from("interventions").select("id", { count: "exact", head: true }).eq("classroom_id", input.classroomId).eq("teacher_id", ctx.teacherId);
    return { assignedLessons: lessons ?? 0, analyses: analyses ?? 0, interventions: interventions ?? 0 };
  }

  if (toolId === "recommendation.list_for_student") return { error: "student_tool_unavailable_to_teacher" };
  throw new Error("tool_not_implemented");
}
