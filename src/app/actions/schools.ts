"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { schoolActions } from "@/i18n/messages/school-actions";
import { getI18n } from "@/i18n/server";
import { requireActionRole } from "@/lib/auth/action-role";
import { createSchoolProvisioningClient } from "@/lib/server/schools/provision";

function back(notice: string, kind: "notice" | "error" = "notice"): never {
  revalidatePath("/school");
  redirect(`/school?${kind}=${encodeURIComponent(notice)}`);
}

const messages = async () => (await getI18n(schoolActions)).m.provisioning;

const requestSchema = z.object({
  schoolName: z.string().trim().min(1).max(160),
  ownerUserId: z.string().uuid(),
}).strict();

export async function requestSchoolProvisioning(formData: FormData) {
  const t = await messages();
  const parsed = requestSchema.safeParse({
    schoolName: formData.get("schoolName"),
    ownerUserId: formData.get("ownerUserId"),
  });
  if (!parsed.success) back(t.enterRequest, "error");

  const { supabase } = await requireActionRole("school");
  const { error } = await supabase.rpc("request_school_provisioning", {
    p_school_name: parsed.data.schoolName,
    p_owner_user_id: parsed.data.ownerUserId,
  });
  if (error) back(t.requestRejected, "error");
  back(t.requestCreated);
}

const finalizeSchema = z.object({ requestId: z.string().uuid() }).strict();

export async function finalizeSchoolProvisioning(formData: FormData) {
  const t = await messages();
  const parsed = finalizeSchema.safeParse({ requestId: formData.get("requestId") });
  if (!parsed.success) back(t.provideRequest, "error");

  // The SQL function checks who made the request, not who is finalizing it, so
  // check the caller here before using the service client.
  const { supabase } = await requireActionRole("school");
  const { data: isOperator } = await supabase.rpc("is_school_operator");
  if (isOperator !== true) back(t.operatorCreateOnly, "error");

  const service = createSchoolProvisioningClient();
  const { error } = await service.rpc("create_school_with_owner", {
    p_request_id: parsed.data.requestId,
  });
  if (error) back(t.notConsumed, "error");
  back(t.provisioned);
}

const activateSchema = z.object({ schoolId: z.string().uuid() }).strict();

export async function activateSchool(formData: FormData) {
  const t = await messages();
  const parsed = activateSchema.safeParse({ schoolId: formData.get("schoolId") });
  if (!parsed.success) back(t.provideSchool, "error");

  // The operators table is not readable by any API role, so ask the database.
  const { supabase } = await requireActionRole("school");
  const { data: isOperator } = await supabase.rpc("is_school_operator");
  if (isOperator !== true) back(t.operatorActivateOnly, "error");

  const service = createSchoolProvisioningClient();
  const { error } = await service.rpc("activate_school_for_release", {
    p_school_id: parsed.data.schoolId,
  });
  if (error) back(t.notActivated, "error");
  back(t.activated);
}
