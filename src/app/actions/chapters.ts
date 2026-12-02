"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { requireActionRole } from "@/lib/auth/action-role";

function back(notice: string, kind: "notice" | "error" = "notice"): never {
  revalidatePath("/teacher/chapters");
  redirect(`/teacher/chapters?${kind}=${encodeURIComponent(notice)}`);
}

export async function createChapter(formData: FormData) {
  const parsed = z.object({
    title: z.string().trim().min(1).max(120),
    description: z.string().trim().max(1000),
    xpTarget: z.coerce.number().int().min(50).max(500),
  }).safeParse({
    title: formData.get("title"),
    description: formData.get("description") ?? "",
    xpTarget: formData.get("xpTarget"),
  });
  if (!parsed.success) back("Add a chapter title, a short description, and a target from 50 to 500 XP.", "error");

  const { supabase, user } = await requireActionRole("teacher");
  const { data: last } = await supabase
    .from("chapters")
    .select("position")
    .eq("teacher_id", user.id)
    .order("position", { ascending: false })
    .limit(1)
    .maybeSingle();
  const position = ((last?.position as number | undefined) ?? -1) + 1;
  const { error } = await supabase.from("chapters").insert({
    teacher_id: user.id,
    title: parsed.data.title,
    description: parsed.data.description,
    xp_target: parsed.data.xpTarget,
    position,
  });
  if (error) back("That chapter could not be created. Please try again.", "error");
  back("Chapter created.");
}

export async function updateChapter(formData: FormData) {
  const parsed = z.object({
    chapterId: z.string().uuid(),
    title: z.string().trim().min(1).max(120),
    description: z.string().trim().max(1000),
    xpTarget: z.coerce.number().int().min(50).max(500),
  }).safeParse({
    chapterId: formData.get("chapterId"),
    title: formData.get("title"),
    description: formData.get("description") ?? "",
    xpTarget: formData.get("xpTarget"),
  });
  if (!parsed.success) back("Check the chapter title, description and 50–500 XP target.", "error");
  const { supabase, user } = await requireActionRole("teacher");
  const { error } = await supabase
    .from("chapters")
    .update({
      title: parsed.data.title,
      description: parsed.data.description,
      xp_target: parsed.data.xpTarget,
      updated_at: new Date().toISOString(),
    })
    .eq("id", parsed.data.chapterId)
    .eq("teacher_id", user.id);
  if (error) back("That chapter could not be updated.", "error");
  back("Chapter updated.");
}

export async function deleteChapter(formData: FormData) {
  const chapterId = z.string().uuid().safeParse(formData.get("chapterId"));
  if (!chapterId.success) back("That chapter could not be found.", "error");
  const { supabase, user } = await requireActionRole("teacher");
  const { error } = await supabase.from("chapters").delete().eq("id", chapterId.data).eq("teacher_id", user.id);
  if (error) back("That chapter could not be deleted.", "error");
  back("Chapter deleted. Lessons were kept.");
}

export async function moveChapter(formData: FormData) {
  const parsed = z.object({
    chapterId: z.string().uuid(),
    direction: z.enum(["up", "down"]),
  }).safeParse({ chapterId: formData.get("chapterId"), direction: formData.get("direction") });
  if (!parsed.success) back("That chapter could not be moved.", "error");
  const { supabase, user } = await requireActionRole("teacher");
  const { data: rows } = await supabase
    .from("chapters")
    .select("id, position")
    .eq("teacher_id", user.id)
    .order("position", { ascending: true })
    .order("created_at", { ascending: true });
  const list = (rows ?? []) as { id: string; position: number }[];
  const index = list.findIndex((row) => row.id === parsed.data.chapterId);
  const swapIndex = parsed.data.direction === "up" ? index - 1 : index + 1;
  if (index < 0 || swapIndex < 0 || swapIndex >= list.length) back("That chapter is already at the edge.");
  const current = list[index];
  const swap = list[swapIndex];
  const { error } = await supabase.from("chapters").update({ position: swap.position, updated_at: new Date().toISOString() }).eq("id", current.id).eq("teacher_id", user.id);
  if (error) back("The chapter order could not be saved.", "error");
  const { error: secondError } = await supabase.from("chapters").update({ position: current.position, updated_at: new Date().toISOString() }).eq("id", swap.id).eq("teacher_id", user.id);
  if (secondError) back("The chapter order could not be saved.", "error");
  back("Chapter order updated.");
}

export async function addLessonToChapter(formData: FormData) {
  const parsed = z.object({ chapterId: z.string().uuid(), lessonId: z.string().uuid() }).safeParse({
    chapterId: formData.get("chapterId"),
    lessonId: formData.get("lessonId"),
  });
  if (!parsed.success) back("Choose a chapter and one of your lessons.", "error");
  const { supabase, user } = await requireActionRole("teacher");
  const { data: chapter } = await supabase.from("chapters").select("id").eq("id", parsed.data.chapterId).eq("teacher_id", user.id).maybeSingle();
  const { data: lesson } = await supabase.from("lessons").select("id").eq("id", parsed.data.lessonId).eq("teacher_id", user.id).maybeSingle();
  if (!chapter || !lesson) back("That chapter or lesson is not yours to edit.", "error");
  const { data: existing } = await supabase.from("chapter_lessons").select("chapter_id").eq("lesson_id", parsed.data.lessonId).maybeSingle();
  if (existing?.chapter_id === parsed.data.chapterId) back("That lesson is already in this chapter.", "error");
  if (existing) back("That lesson is already in another chapter. Use Move to this chapter instead.", "error");
  const { data: last } = await supabase.from("chapter_lessons").select("position").eq("chapter_id", parsed.data.chapterId).order("position", { ascending: false }).limit(1).maybeSingle();
  const position = ((last?.position as number | undefined) ?? -1) + 1;
  const { error } = await supabase.from("chapter_lessons").insert({ chapter_id: parsed.data.chapterId, lesson_id: parsed.data.lessonId, position });
  if (error?.code === "23505") back("That lesson is already organized in another chapter. Use Move to this chapter.", "error");
  if (error) back("The lesson could not be added.", "error");
  back("Lesson added to chapter.");
}

export async function moveLessonToChapter(formData: FormData) {
  const parsed = z.object({ chapterId: z.string().uuid(), lessonId: z.string().uuid() }).safeParse({
    chapterId: formData.get("chapterId"),
    lessonId: formData.get("lessonId"),
  });
  if (!parsed.success) back("Choose a lesson to move.", "error");
  const { supabase } = await requireActionRole("teacher");
  const { error } = await supabase.rpc("move_lesson_to_chapter", {
    p_chapter_id: parsed.data.chapterId,
    p_lesson_id: parsed.data.lessonId,
  });
  if (error) back("That lesson could not be moved. The original chapter relationship was left intact.", "error");
  back("Lesson moved to this chapter.");
}

export async function removeLessonFromChapter(formData: FormData) {
  const parsed = z.object({ chapterId: z.string().uuid(), lessonId: z.string().uuid() }).safeParse({
    chapterId: formData.get("chapterId"),
    lessonId: formData.get("lessonId"),
  });
  if (!parsed.success) back("That chapter lesson could not be found.", "error");
  const { supabase, user } = await requireActionRole("teacher");
  const { data: chapter } = await supabase.from("chapters").select("id").eq("id", parsed.data.chapterId).eq("teacher_id", user.id).maybeSingle();
  if (!chapter) back("That chapter is not yours to edit.", "error");
  const { error } = await supabase.from("chapter_lessons").delete().eq("chapter_id", parsed.data.chapterId).eq("lesson_id", parsed.data.lessonId);
  if (error) back("The lesson could not be removed from the chapter.", "error");
  back("Lesson removed from chapter. The lesson itself was kept.");
}
