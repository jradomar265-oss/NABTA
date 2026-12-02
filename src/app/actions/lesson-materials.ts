"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { requireActionRole } from "@/lib/auth/action-role";
import {
  LESSON_MATERIAL_BUCKET,
  MaterialValidationError,
  extractLessonMaterial,
} from "@/lib/server/lesson-materials/extract";

const uuid = z.string().uuid();

function back(message: string, kind: "notice" | "error" = "notice"): never {
  revalidatePath("/teacher");
  redirect(`/teacher?${kind}=${encodeURIComponent(message)}`);
}

function displayName(value: string): string {
  return (value.split(/[\\/]/).pop() ?? "lesson-material").slice(0, 160) || "lesson-material";
}

export async function uploadLessonMaterial(formData: FormData): Promise<never> {
  const parsed = z.object({ lessonId: uuid }).safeParse({ lessonId: formData.get("lessonId") });
  const file = formData.get("material");
  if (!parsed.success || !(file instanceof File)) back("Choose a lesson and a TXT, PDF or DOCX file.", "error");
  if (file.size === 0) back("The selected file is empty.", "error");

  const { supabase, user } = await requireActionRole("teacher");
  const lessonId = parsed.data.lessonId;
  const { data: lesson } = await supabase
    .from("lessons")
    .select("id")
    .eq("id", lessonId)
    .eq("teacher_id", user.id)
    .maybeSingle();
  if (!lesson) back("That lesson does not belong to you.", "error");

  const bytes = Buffer.from(await file.arrayBuffer());
  let extracted;
  try {
    extracted = await extractLessonMaterial(file.name, file.type, bytes);
  } catch (error) {
    if (error instanceof MaterialValidationError) {
      console.error("[lesson-materials] extraction rejected", { stage: error.stage, reason: error.message });
      back(error.message, "error");
    }
    console.error("[lesson-materials] extraction failed", { stage: "unexpected" });
    back("The file could not be read safely. Check that it is a valid TXT, PDF or DOCX file.", "error");
  }

  const storagePath = `${lessonId}/${randomUUID()}.${extracted.extension}`;
  const originalFilename = displayName(file.name);
  const { error: uploadError } = await supabase.storage
    .from(LESSON_MATERIAL_BUCKET)
    .upload(storagePath, bytes, { contentType: extracted.mimeType, upsert: false });
  if (uploadError) back("The file could not be stored. Please try again.", "error");

  const { data: previous } = await supabase
    .from("lesson_materials")
    .select("storage_path")
    .eq("lesson_id", lessonId)
    .maybeSingle();

  const { error: metadataError } = await supabase.from("lesson_materials").upsert(
    {
      lesson_id: lessonId,
      teacher_id: user.id,
      storage_path: storagePath,
      original_filename: originalFilename,
      mime_type: extracted.mimeType,
      size_bytes: bytes.length,
      checksum: extracted.checksum,
      extraction_status: "ready",
      extracted_text: extracted.text,
      extraction_error: null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "lesson_id" },
  );

  if (metadataError) {
    await supabase.storage.from(LESSON_MATERIAL_BUCKET).remove([storagePath]);
    back("The material metadata could not be saved. The uploaded file was removed.", "error");
  }

  if (previous?.storage_path && previous.storage_path !== storagePath) {
    await supabase.storage.from(LESSON_MATERIAL_BUCKET).remove([previous.storage_path]);
  }

  back("Lesson material uploaded and extracted.");
}

export async function deleteLessonMaterial(formData: FormData): Promise<never> {
  const parsed = z.object({ materialId: uuid }).safeParse({ materialId: formData.get("materialId") });
  if (!parsed.success) back("Choose a material to remove.", "error");

  const { supabase, user } = await requireActionRole("teacher");
  const { data: material } = await supabase
    .from("lesson_materials")
    .select("id, storage_path, teacher_id")
    .eq("id", parsed.data.materialId)
    .eq("teacher_id", user.id)
    .maybeSingle();
  if (!material) back("That material does not belong to you.", "error");

  const { error: storageError } = await supabase.storage
    .from(LESSON_MATERIAL_BUCKET)
    .remove([material.storage_path]);
  if (storageError) back("The stored file could not be removed; the material was kept.", "error");

  const { error: metadataError } = await supabase
    .from("lesson_materials")
    .delete()
    .eq("id", material.id)
    .eq("teacher_id", user.id);
  if (metadataError) back("The file was removed but its metadata could not be deleted. Please retry.", "error");

  back("Lesson material removed.");
}
