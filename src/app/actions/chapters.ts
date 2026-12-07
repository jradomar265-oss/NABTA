"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { teacherStudioChapters } from "@/i18n/messages/teacher-studio-chapters";
import { getMessages } from "@/i18n/server";
import { requireActionRole } from "@/lib/auth/action-role";

const chapterMessages = async () => (await getMessages(teacherStudioChapters)).actions;

function back(notice: string, kind: "notice" | "error" = "notice"): never {
  revalidatePath("/teacher/chapters");
  redirect(`/teacher/chapters?${kind}=${encodeURIComponent(notice)}`);
}

export async function createChapter(formData: FormData) {
  const m = await chapterMessages();
  const parsed = z.object({
    title: z.string().trim().min(1).max(120),
    description: z.string().trim().max(1000),
    xpTarget: z.coerce.number().int().min(50).max(500),
  }).safeParse({
    title: formData.get("title"),
    description: formData.get("description") ?? "",
    xpTarget: formData.get("xpTarget"),
  });
  if (!parsed.success) back(m.createInvalid, "error");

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
  if (error) back(m.createFailed, "error");
  back(m.created);
}

export async function updateChapter(formData: FormData) {
  const m = await chapterMessages();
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
  if (!parsed.success) back(m.updateInvalid, "error");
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
  if (error) back(m.updateFailed, "error");
  back(m.updated);
}

export async function deleteChapter(formData: FormData) {
  const m = await chapterMessages();
  const chapterId = z.string().uuid().safeParse(formData.get("chapterId"));
  if (!chapterId.success) back(m.notFound, "error");
  const { supabase, user } = await requireActionRole("teacher");
  const { error } = await supabase.from("chapters").delete().eq("id", chapterId.data).eq("teacher_id", user.id);
  if (error) back(m.deleteFailed, "error");
  back(m.deleted);
}

export async function moveChapter(formData: FormData) {
  const m = await chapterMessages();
  const parsed = z.object({
    chapterId: z.string().uuid(),
    direction: z.enum(["up", "down"]),
  }).safeParse({ chapterId: formData.get("chapterId"), direction: formData.get("direction") });
  if (!parsed.success) back(m.moveInvalid, "error");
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
  if (index < 0 || swapIndex < 0 || swapIndex >= list.length) back(m.atEdge);
  const current = list[index];
  const swap = list[swapIndex];
  const { error } = await supabase.from("chapters").update({ position: swap.position, updated_at: new Date().toISOString() }).eq("id", current.id).eq("teacher_id", user.id);
  if (error) back(m.orderFailed, "error");
  const { error: secondError } = await supabase.from("chapters").update({ position: current.position, updated_at: new Date().toISOString() }).eq("id", swap.id).eq("teacher_id", user.id);
  if (secondError) back(m.orderFailed, "error");
  back(m.orderUpdated);
}

export async function addLessonToChapter(formData: FormData) {
  const m = await chapterMessages();
  const parsed = z.object({ chapterId: z.string().uuid(), lessonId: z.string().uuid() }).safeParse({
    chapterId: formData.get("chapterId"),
    lessonId: formData.get("lessonId"),
  });
  if (!parsed.success) back(m.addInvalid, "error");
  const { supabase, user } = await requireActionRole("teacher");
  const { data: chapter } = await supabase.from("chapters").select("id").eq("id", parsed.data.chapterId).eq("teacher_id", user.id).maybeSingle();
  const { data: lesson } = await supabase.from("lessons").select("id").eq("id", parsed.data.lessonId).eq("teacher_id", user.id).maybeSingle();
  if (!chapter || !lesson) back(m.notYours, "error");
  const { data: existing } = await supabase.from("chapter_lessons").select("chapter_id").eq("lesson_id", parsed.data.lessonId).maybeSingle();
  if (existing?.chapter_id === parsed.data.chapterId) back(m.alreadyHere, "error");
  if (existing) back(m.inAnother, "error");
  const { data: last } = await supabase.from("chapter_lessons").select("position").eq("chapter_id", parsed.data.chapterId).order("position", { ascending: false }).limit(1).maybeSingle();
  const position = ((last?.position as number | undefined) ?? -1) + 1;
  const { error } = await supabase.from("chapter_lessons").insert({ chapter_id: parsed.data.chapterId, lesson_id: parsed.data.lessonId, position });
  if (error?.code === "23505") back(m.organizedElsewhere, "error");
  if (error) back(m.addFailed, "error");
  back(m.added);
}

export async function moveLessonToChapter(formData: FormData) {
  const m = await chapterMessages();
  const parsed = z.object({ chapterId: z.string().uuid(), lessonId: z.string().uuid() }).safeParse({
    chapterId: formData.get("chapterId"),
    lessonId: formData.get("lessonId"),
  });
  if (!parsed.success) back(m.moveLessonInvalid, "error");
  const { supabase } = await requireActionRole("teacher");
  const { error } = await supabase.rpc("move_lesson_to_chapter", {
    p_chapter_id: parsed.data.chapterId,
    p_lesson_id: parsed.data.lessonId,
  });
  if (error) back(m.moveLessonFailed, "error");
  back(m.moved);
}

export async function removeLessonFromChapter(formData: FormData) {
  const m = await chapterMessages();
  const parsed = z.object({ chapterId: z.string().uuid(), lessonId: z.string().uuid() }).safeParse({
    chapterId: formData.get("chapterId"),
    lessonId: formData.get("lessonId"),
  });
  if (!parsed.success) back(m.linkNotFound, "error");
  const { supabase, user } = await requireActionRole("teacher");
  const { data: chapter } = await supabase.from("chapters").select("id").eq("id", parsed.data.chapterId).eq("teacher_id", user.id).maybeSingle();
  if (!chapter) back(m.chapterNotYours, "error");
  const { error } = await supabase.from("chapter_lessons").delete().eq("chapter_id", parsed.data.chapterId).eq("lesson_id", parsed.data.lessonId);
  if (error) back(m.removeFailed, "error");
  back(m.removed);
}
