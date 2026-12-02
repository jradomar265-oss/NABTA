"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { requireActionRole } from "@/lib/auth/action-role";

function back(classroomId: string, message: string, kind: "notice" | "error" = "notice"): never {
  revalidatePath(`/teacher/classrooms/${classroomId}`);
  redirect(`/teacher/classrooms/${classroomId}?${kind}=${encodeURIComponent(message)}`);
}

export async function setClassroomShopEnabled(formData: FormData) {
  const parsed = z.object({
    classroomId: z.string().uuid(),
    enabled: z.enum(["true", "false"]),
    confirm: z.literal("on"),
  }).safeParse({
    classroomId: formData.get("classroomId"),
    enabled: formData.get("enabled"),
    confirm: formData.get("confirm"),
  });

  if (!parsed.success) {
    redirect("/teacher?error=Confirm%20the%20shop%20setting%20change%20before%20continuing.");
  }

  const { supabase, user } = await requireActionRole("teacher");
  const { data: classroom } = await supabase
    .from("classrooms")
    .select("id")
    .eq("id", parsed.data.classroomId)
    .eq("teacher_id", user.id)
    .maybeSingle();

  if (!classroom) {
    back(parsed.data.classroomId, "That classroom could not be found.", "error");
  }

  const { error } = await supabase.rpc("set_classroom_shop_enabled", {
    p_classroom_id: parsed.data.classroomId,
    p_enabled: parsed.data.enabled === "true",
  });

  if (error) {
    back(parsed.data.classroomId, "The shop setting could not be updated. Nothing was changed.", "error");
  }

  back(parsed.data.classroomId, "Classroom shop setting saved.");
}
