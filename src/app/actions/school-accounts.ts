"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";

import { requireActionRole } from "@/lib/auth/action-role";
import { schoolError } from "@/lib/schools/errors";
import { loadSchoolOverview } from "@/lib/schools/overview";
import { createSchoolProvisioningClient } from "@/lib/server/schools/provision";

const schema = z.object({
  schoolId: z.string().uuid(),
  displayName: z.string().trim().min(1).max(80),
  email: z.string().trim().toLowerCase().email().max(254),
  schoolRole: z.enum(["teacher", "admin"]),
  classroomIds: z.array(z.string().uuid()).max(30),
}).strict();

function back(schoolId: string, message: string, kind: "notice" | "error" = "notice"): never {
  revalidatePath("/school", "layout");
  redirect(`/school/teachers?school=${encodeURIComponent(schoolId)}&${kind}=${encodeURIComponent(message)}`);
}

async function siteOrigin(): Promise<string> {
  const configured = (process.env.NEXT_PUBLIC_SITE_URL ?? "").trim().replace(/\/$/, "");
  if (configured) return configured;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
  return `${proto}://${host}`;
}

/**
 * A school Owner or Admin creates a teacher account. NABTA emails the teacher a
 * link to choose their own password; the school never sees or sets it.
 *
 * Order matters so that nothing half-made survives:
 * 1. the caller's school role and the plan's free teacher places are checked;
 * 2. the account is created and the invitation email is sent (service role, server only);
 * 3. the new account, and only that one, becomes a teacher profile;
 * 4. the membership is created with the caller's own session, so the database
 *    re-checks the role, the plan limit and writes the audit event;
 * 5. if step 3 or 4 fails, the account made in step 2 is deleted again.
 * An address that already has an account gets the existing invitation instead,
 * so no existing account is ever changed here.
 */
export async function createSchoolTeacherAccount(formData: FormData) {
  const parsed = schema.safeParse({
    schoolId: formData.get("schoolId"),
    displayName: formData.get("displayName"),
    email: formData.get("email"),
    schoolRole: formData.get("schoolRole") ?? "teacher",
    classroomIds: formData.getAll("classroomIds").map(String),
  });
  const schoolId = String(formData.get("schoolId") ?? "");
  if (!parsed.success) return back(schoolId, "Enter the teacher's name and a valid email address.", "error");
  const input = parsed.data;

  const { supabase } = await requireActionRole("school");
  const { data: role } = await supabase.rpc("current_school_role", { p_school_id: input.schoolId });
  if (role !== "owner" && role !== "admin") return back(input.schoolId, "Only a school owner or admin can create teacher accounts.", "error");
  if (input.schoolRole === "admin" && role !== "owner") return back(input.schoolId, "Only an owner can create an admin account.", "error");

  const overview = await loadSchoolOverview(supabase, input.schoolId);
  if (!overview?.plan_active) return back(input.schoolId, "The school needs an active plan before adding teachers.", "error");
  if (overview.max_teachers !== null && overview.teachers >= overview.max_teachers) {
    return back(input.schoolId, `Every teacher place in the plan is used (${overview.max_teachers}).`, "error");
  }

  let admin;
  try {
    admin = createSchoolProvisioningClient();
  } catch {
    return back(input.schoolId, "Account creation is not configured on this server.", "error");
  }

  const origin = await siteOrigin();
  const { data: invited, error: inviteError } = await admin.auth.admin.inviteUserByEmail(input.email, {
    data: { display_name: input.displayName },
    redirectTo: `${origin}/auth/set-password`,
  });

  if (inviteError || !invited?.user) {
    if ((inviteError?.code === "email_exists" || inviteError?.status === 422) && input.schoolRole === "admin") {
      return back(input.schoolId, "That address already has a NABTA account. An Admin needs a new school manager account: use another address.", "error");
    }
    if (inviteError?.code === "email_exists" || inviteError?.status === 422) {
      // Invitations are for the Teacher role only and never carry a class (database rule);
      // the school promotes or assigns classes after the invitation is accepted.
      const { error } = await supabase.rpc("create_school_invitations", {
        p_school_id: input.schoolId,
        p_emails: [input.email],
        p_school_role: "teacher",
        p_classroom_id: null,
      });
      if (error) return back(input.schoolId, schoolError(error, "That address already has an account, and the invitation could not be created."), "error");
      return back(input.schoolId, "That address already has a NABTA account, so it was sent a school invitation as a teacher instead. Once it is accepted, assign classes or change the role here.");
    }
    return back(input.schoolId, "The account could not be created. Check the address and try again.", "error");
  }

  const userId = invited.user.id;
  const undo = async () => {
    await admin.auth.admin.deleteUser(userId);
  };

  // The account was created a moment ago by this request, so promoting it cannot touch anyone else's account.
  // An Admin gets a school manager account (school portal only); a Teacher a teacher account.
  const accountType = input.schoolRole === "admin" ? "school" : "teacher";
  const { error: promoteError } = await admin.from("profiles").update({ role: accountType, display_name: input.displayName }).eq("id", userId);
  if (promoteError) {
    await undo();
    return back(input.schoolId, "The account could not be set up. Nothing was kept.", "error");
  }

  const { error: membershipError } = await supabase.rpc("create_school_membership", {
    p_school_id: input.schoolId,
    p_user_id: userId,
    p_school_role: input.schoolRole,
  });
  if (membershipError) {
    await undo();
    return back(input.schoolId, schoolError(membershipError, "The teacher could not be added to the school. Nothing was kept."), "error");
  }

  const failed: string[] = [];
  // Admins manage the school; only teachers are given classes.
  for (const classroomId of input.schoolRole === "teacher" ? input.classroomIds : []) {
    const { error } = await supabase.rpc("add_class_teacher", { p_classroom_id: classroomId, p_user_id: userId });
    if (error) failed.push(schoolError(error, "a class could not be assigned"));
  }

  const done = `Account created for ${input.displayName}. An email was sent to ${input.email} to choose a password.`;
  if (failed.length) return back(input.schoolId, `${done} Some classes were not assigned: ${failed.join("; ")}.`, "error");
  return back(input.schoolId, done);
}
