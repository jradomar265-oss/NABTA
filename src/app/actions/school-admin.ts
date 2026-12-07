"use server";

import { redirect } from "next/navigation";
import { z } from "zod";

import { schoolActions } from "@/i18n/messages/school-actions";
import { getI18n } from "@/i18n/server";
import { requireActionRole } from "@/lib/auth/action-role";
import { schoolError } from "@/lib/schools/errors";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const uuid = z.string().uuid();
const MAX_IMPORT_BYTES = 200_000;

function go(path: string, params: Record<string, string>): never {
  redirect(`${path}?${new URLSearchParams(params)}`);
}

const inviteSchema = z.object({
  schoolId: uuid,
  schoolRole: z.enum(["teacher", "student"]),
  classroomId: uuid.optional(),
});

/** Accepts pasted addresses, a CSV file, or both. Only the addresses are kept. */
export async function inviteSchoolMembers(formData: FormData) {
  const { supabase } = await requireActionRole("school");
  const { m, fmt, locale } = await getI18n(schoolActions);
  const t = m.admin;
  const path = "/school/invitations";
  const school = String(formData.get("schoolId") ?? "");
  const parsed = inviteSchema.safeParse({
    schoolId: school,
    schoolRole: formData.get("schoolRole"),
    classroomId: formData.get("classroomId") || undefined,
  });
  if (!parsed.success) go(path, { school, error: t.chooseWho });

  const file = formData.get("file");
  if (file instanceof File && file.size > MAX_IMPORT_BYTES) go(path, { school, error: t.fileTooLarge });
  const text = `${formData.get("emails") ?? ""}\n${file instanceof File ? await file.text() : ""}`;
  const emails = [...new Set(text.split(/[\s,;"'<>]+/).filter((part) => part.includes("@")).map((part) => part.toLowerCase()))];
  if (emails.length === 0) go(path, { school, error: t.noEmails });
  if (emails.length > 500) go(path, { school, error: t.tooMany });

  const { data, error } = await supabase.rpc("create_school_invitations", {
    p_school_id: parsed.data.schoolId,
    p_emails: emails,
    p_school_role: parsed.data.schoolRole,
    p_classroom_id: parsed.data.schoolRole === "student" ? parsed.data.classroomId ?? null : null,
  });
  if (error) go(path, { school, error: schoolError(error, t.invitationsNotCreated, locale) });

  const created = Number(data ?? 0);
  const skipped = emails.length - created;
  go(path, {
    school,
    notice: `${fmt.plural(t.invitationsCreated, created)}${skipped ? ` ${fmt.fill(t.skipped, { n: fmt.number(skipped) })}` : ""}`,
  });
}

export async function cancelSchoolInvitation(formData: FormData) {
  const { supabase } = await requireActionRole("school");
  const t = (await getI18n(schoolActions)).m.admin;
  const school = String(formData.get("schoolId") ?? "");
  const { error } = await supabase.rpc("cancel_school_invitation", { p_invitation_id: String(formData.get("invitationId") ?? "") });
  go("/school/invitations", error ? { school, error: t.notCancelled } : { school, notice: t.cancelled });
}

/** Used by both students and teachers; the database checks who the invitation is for. */
export async function respondSchoolInvitation(formData: FormData) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = supabase ? await supabase.auth.getUser() : { data: { user: null } };
  if (!supabase || !user) redirect("/login");
  const t = (await getI18n(schoolActions)).m.admin;

  const accept = formData.get("answer") === "accept";
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
  const { error } = await supabase.rpc("respond_school_invitation", {
    p_invitation_id: String(formData.get("invitationId") ?? ""),
    p_accept: accept,
  });

  // A student without a class cannot open /student yet, so send them where they
  // can read the result. Joining a school replaces the class-code step.
  let home = profile?.role === "school" ? "/school" : "/teacher";
  if (profile?.role === "student") {
    if (!error && accept) await supabase.from("profiles").update({ onboarding_completed: true }).eq("id", user.id);
    const { data: membership } = await supabase.from("classroom_memberships").select("classroom_id").eq("student_id", user.id).limit(1).maybeSingle();
    home = membership ? "/student" : "/onboarding";
  }
  if (error) {
    go(home, {
      error: error.message.includes("plan") || error.message.includes("archived")
        ? t.cannotAdd
        : t.noLongerAvailable,
    });
  }
  go(home, { notice: accept ? "school-joined" : "invitation-declined" });
}

const planSchema = z.object({
  schoolId: uuid,
  plan: z.enum(["core", "growth", "scale"]),
  billingPeriod: z.enum(["monthly", "annual"]),
  validUntil: z.string().date().optional(),
});

/** Records the plan agreed with a school. No payment is taken here. */
export async function setSchoolPlan(formData: FormData) {
  const { supabase } = await requireActionRole("school");
  const t = (await getI18n(schoolActions)).m.admin;
  const parsed = planSchema.safeParse({
    schoolId: formData.get("schoolId"),
    plan: formData.get("plan"),
    billingPeriod: formData.get("billingPeriod"),
    validUntil: formData.get("validUntil") || undefined,
  });
  if (!parsed.success) go("/school", { error: t.checkPlan });

  const { error } = await supabase.rpc("set_school_plan", {
    p_school_id: parsed.data.schoolId,
    p_plan: parsed.data.plan,
    p_billing_period: parsed.data.billingPeriod,
    p_valid_until: parsed.data.validUntil ? `${parsed.data.validUntil}T23:59:59Z` : null,
  });
  go("/school", error ? { error: t.planNotSaved } : { notice: t.planSaved });
}

const renameSchema = z.object({ schoolId: uuid, name: z.string().trim().min(1).max(160) });

export async function renameSchool(formData: FormData) {
  const { supabase } = await requireActionRole("school");
  const t = (await getI18n(schoolActions)).m.admin;
  const path = "/school/settings";
  const school = String(formData.get("schoolId") ?? "");
  const parsed = renameSchema.safeParse({ schoolId: school, name: formData.get("name") });
  if (!parsed.success) go(path, { school, error: t.nameInvalid });

  const { error } = await supabase.rpc("rename_school", { p_school_id: parsed.data.schoolId, p_name: parsed.data.name });
  go(path, error ? { school, error: t.ownerRenameOnly } : { school, notice: t.nameSaved });
}