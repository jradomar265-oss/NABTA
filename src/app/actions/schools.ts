"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { requireActionRole } from "@/lib/auth/action-role";
import { createSchoolProvisioningClient } from "@/lib/server/schools/provision";

function back(notice: string, kind: "notice" | "error" = "notice"): never {
  revalidatePath("/teacher/school");
  redirect(`/teacher/school?${kind}=${encodeURIComponent(notice)}`);
}

const requestSchema = z.object({
  schoolName: z.string().trim().min(1).max(160),
  ownerUserId: z.string().uuid(),
}).strict();

export async function requestSchoolProvisioning(formData: FormData) {
  const parsed = requestSchema.safeParse({
    schoolName: formData.get("schoolName"),
    ownerUserId: formData.get("ownerUserId"),
  });
  if (!parsed.success) back("Enter a school name and a valid Owner account ID.", "error");

  const { supabase } = await requireActionRole("teacher");
  const { error } = await supabase.rpc("request_school_provisioning", {
    p_school_name: parsed.data.schoolName,
    p_owner_user_id: parsed.data.ownerUserId,
  });
  if (error) back("The provisioning request was rejected. Only active operators may request schools.", "error");
  back("Provisioning request created. A trusted consumer must finalize it.");
}

const finalizeSchema = z.object({ requestId: z.string().uuid() }).strict();

export async function finalizeSchoolProvisioning(formData: FormData) {
  const parsed = finalizeSchema.safeParse({ requestId: formData.get("requestId") });
  if (!parsed.success) back("Provide a valid provisioning request ID.", "error");

  // The operator identity is checked by the SQL function against the original
  // request and allowlist. The service client is used only on the server.
  await requireActionRole("teacher");
  const service = createSchoolProvisioningClient();
  const { error } = await service.rpc("create_school_with_owner", {
    p_request_id: parsed.data.requestId,
  });
  if (error) back("That provisioning request could not be consumed.", "error");
  back("School provisioned. It remains in provisioning state until release activation.");
}

const activateSchema = z.object({ schoolId: z.string().uuid() }).strict();

export async function activateSchool(formData: FormData) {
  const parsed = activateSchema.safeParse({ schoolId: formData.get("schoolId") });
  if (!parsed.success) back("Provide a valid school ID.", "error");

  const { user } = await requireActionRole("teacher");
  const service = createSchoolProvisioningClient();
  const { data: operator, error: operatorError } = await service
    .from("school_provisioning_operators")
    .select("is_active")
    .eq("user_id", user.id)
    .maybeSingle();
  if (operatorError || !operator?.is_active) back("Only an active provisioning operator may activate a school.", "error");

  const { error } = await service.rpc("activate_school_for_release", {
    p_school_id: parsed.data.schoolId,
  });
  if (error) back("The school could not be activated.", "error");
  back("School activated.");
}
