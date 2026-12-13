"use server";

import type { SupabaseClient, User } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { schoolActions } from "@/i18n/messages/school-actions";
import { getI18n } from "@/i18n/server";
import { requireActionRole } from "@/lib/auth/action-role";
import { createdByThisInvite, isActivated, resendWaitMs } from "@/lib/auth/invite-state";
import { schoolError } from "@/lib/schools/errors";
import { loadSchoolOverview } from "@/lib/schools/overview";
import { createSchoolProvisioningClient } from "@/lib/server/schools/provision";
import { siteOrigin } from "@/lib/server/site-url";

const schema = z.object({
  schoolId: z.string().uuid(),
  displayName: z.string().trim().min(1).max(80),
  email: z.string().trim().toLowerCase().email().max(254),
  schoolRole: z.enum(["teacher", "admin"]),
  classroomIds: z.array(z.string().uuid()).max(30),
}).strict();

const CURRENT = ["active", "suspended"];

function back(schoolId: string, message: string, kind: "notice" | "error" = "notice"): never {
  revalidatePath("/school", "layout");
  redirect(`/school/teachers?school=${encodeURIComponent(schoolId)}&${kind}=${encodeURIComponent(message)}`);
}

function logAccountEvent(event: string, detail: Record<string, string | number | boolean | null>) {
  // Ids and codes only: never an email address, token or key.
  console.info("[school-accounts]", event, detail);
}

const isRateLimited = (error: { code?: string; status?: number } | null | undefined) =>
  error?.code === "over_email_send_rate_limit" || error?.status === 429;
const isEmailExists = (error: { code?: string; status?: number } | null | undefined) =>
  error?.code === "email_exists" || error?.status === 422;

type Membership = { membership_id: string; user_id: string; school_role: string; status: string };

/**
 * The user's current (active or suspended) membership in one school. Read with the CALLER's session
 * through list_school_teachers (security definer; it re-checks that the caller manages the school).
 * The service role has no access to school_memberships by design (migration 044).
 * Returns "unreadable" when the list cannot be read, so callers can stop instead of guessing.
 */
async function currentMembership(supabase: SupabaseClient, schoolId: string, userId: string): Promise<Membership | null | "unreadable"> {
  const { data, error } = await supabase.rpc("list_school_teachers", { p_school_id: schoolId });
  if (error || !Array.isArray(data)) return "unreadable";
  return ((data as Membership[]).find((row) => row.user_id === userId && CURRENT.includes(row.status))) ?? null;
}

/**
 * Rollback for an account this request created. It deletes the Auth user only when every check
 * still holds at the moment of deleting: re-read from Supabase, created by this invite, never
 * activated, and not a member of this school (a double-submitted form can make the other request
 * add it first). Anything else is kept and logged.
 */
async function undoNewAccount(admin: SupabaseClient, supabase: SupabaseClient, schoolId: string, userId: string): Promise<boolean> {
  const { data: fresh } = await admin.auth.admin.getUserById(userId);
  const user = fresh?.user;
  if (!user || isActivated(user) || !createdByThisInvite(user)) {
    logAccountEvent("rollback_skipped", { userId, reason: "not_a_fresh_account" });
    return false;
  }
  const membership = await currentMembership(supabase, schoolId, userId);
  if (membership !== null) {
    logAccountEvent("rollback_skipped", { userId, reason: membership === "unreadable" ? "membership_unreadable" : "has_membership" });
    return false;
  }
  const { error: deleteError } = await admin.auth.admin.deleteUser(userId);
  logAccountEvent("rollback", { userId, deleted: !deleteError });
  return !deleteError;
}

/** Audit row for the school log. Needs migration 070; before it is applied the call fails quietly. */
async function auditInvitation(supabase: SupabaseClient, schoolId: string, userId: string, event: "invitation_resent" | "existing_pending_reinvited") {
  const { error } = await supabase.rpc("log_teacher_invitation_event", { p_school_id: schoolId, p_user_id: userId, p_event: event });
  if (error) logAccountEvent("audit_unavailable", { schoolId, userId, event, code: error.code ?? null });
}

/**
 * A school Owner or Admin creates a teacher account. NABTA emails the teacher a
 * link to choose their own password; the school never sees or sets it.
 *
 * Order matters so that nothing half-made survives, and no existing account is ever changed:
 * 1. the caller's school role and the plan's free teacher places are checked;
 * 2. the invitation is sent (service role, server only). Supabase answers in one of three ways:
 *    - a confirmed account: refused (email_exists). The school invitation is used instead;
 *    - an EXISTING unconfirmed account: Supabase re-sends its invitation and returns that account.
 *      It is never promoted, never added, never deleted here (see createdByThisInvite);
 *    - a new account: steps 3 to 5 run;
 * 3. the new account, and only that one, becomes a teacher profile;
 * 4. the membership is created with the caller's own session, so the database
 *    re-checks the role, the plan limit and writes the audit event;
 * 5. if step 3 or 4 fails, the account made in step 2 is deleted again, after re-checking that it
 *    is still fresh and belongs to no school (undoNewAccount).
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
  const { m, fmt, locale } = await getI18n(schoolActions);
  const t = m.accounts;
  if (!parsed.success) return back(schoolId, t.invalid, "error");
  const input = parsed.data;

  const { supabase } = await requireActionRole("school");
  const { data: role } = await supabase.rpc("current_school_role", { p_school_id: input.schoolId });
  if (role !== "owner" && role !== "admin") return back(input.schoolId, t.managersOnly, "error");
  if (input.schoolRole === "admin" && role !== "owner") return back(input.schoolId, t.ownerForAdmin, "error");

  const overview = await loadSchoolOverview(supabase, input.schoolId);
  if (!overview?.plan_active) return back(input.schoolId, t.needsPlan, "error");
  // Admins have school accounts, which never teach, so they do not use a teacher place.
  if (input.schoolRole === "teacher" && overview.max_teachers !== null && overview.teachers >= overview.max_teachers) {
    return back(input.schoolId, fmt.fill(t.placesUsed, { max: fmt.number(overview.max_teachers) }), "error");
  }

  let admin;
  let origin;
  try {
    admin = createSchoolProvisioningClient();
    origin = await siteOrigin();
  } catch {
    return back(input.schoolId, t.notConfigured, "error");
  }

  const { data: invited, error: inviteError } = await admin.auth.admin.inviteUserByEmail(input.email, {
    data: { display_name: input.displayName },
    redirectTo: `${origin}/auth/set-password`,
  });

  if (inviteError || !invited?.user) {
    if (isRateLimited(inviteError)) return back(input.schoolId, t.emailLimit, "error");
    if (isEmailExists(inviteError) && input.schoolRole === "admin") {
      return back(input.schoolId, t.adminExists, "error");
    }
    if (isEmailExists(inviteError)) return inviteExistingAccount(supabase, input.schoolId, input.email);
    logAccountEvent("invite_failed", { code: inviteError?.code ?? null, status: inviteError?.status ?? null });
    return back(input.schoolId, t.notCreated, "error");
  }

  const user: User = invited.user;
  if (!createdByThisInvite(user)) {
    // An existing, not yet activated account. Supabase has just re-sent its own invitation email.
    // Nothing about the account is changed here, and it is never deleted.
    const membership = await currentMembership(supabase, input.schoolId, user.id);
    logAccountEvent("existing_unconfirmed", { userId: user.id, memberHere: membership !== null && membership !== "unreadable" });
    if (membership === "unreadable") return back(input.schoolId, t.notCreated, "error");
    if (membership) {
      await auditInvitation(supabase, input.schoolId, user.id, "existing_pending_reinvited");
      return back(input.schoolId, fmt.fill(t.alreadyPending, { email: input.email }));
    }
    if (input.schoolRole === "admin") return back(input.schoolId, t.adminExists, "error");
    return inviteExistingAccount(supabase, input.schoolId, input.email);
  }

  const userId = user.id;

  // The account was created by this request (checked above), so promoting it cannot touch anyone else's account.
  // An Admin gets a school manager account (school portal only); a Teacher a teacher account.
  const accountType = input.schoolRole === "admin" ? "school" : "teacher";
  const { error: promoteError } = await admin.from("profiles").update({ role: accountType, display_name: input.displayName }).eq("id", userId);
  if (promoteError) {
    await undoNewAccount(admin, supabase, input.schoolId, userId);
    return back(input.schoolId, t.notSetUp, "error");
  }

  const { error: membershipError } = await supabase.rpc("create_school_membership", {
    p_school_id: input.schoolId,
    p_user_id: userId,
    p_school_role: input.schoolRole,
  });
  if (membershipError) {
    await undoNewAccount(admin, supabase, input.schoolId, userId);
    return back(input.schoolId, schoolError(membershipError, t.notAdded, locale), "error");
  }

  const failed: string[] = [];
  // Admins manage the school; only teachers are given classes.
  for (const classroomId of input.schoolRole === "teacher" ? input.classroomIds : []) {
    const { error } = await supabase.rpc("add_class_teacher", { p_classroom_id: classroomId, p_user_id: userId });
    if (error) failed.push(schoolError(error, t.classNotAssigned, locale));
  }

  const who = { name: input.displayName, email: input.email };
  if (failed.length) return back(input.schoolId, fmt.fill(t.doneWithFailures, { ...who, failed: failed.join(m.listSeparator) }), "error");
  return back(input.schoolId, fmt.fill(t.done, who));
}

/** Invitations are for the Teacher role only and never carry a class (database rule). */
async function inviteExistingAccount(supabase: SupabaseClient, schoolId: string, email: string): Promise<never> {
  const { m, locale } = await getI18n(schoolActions);
  const { error } = await supabase.rpc("create_school_invitations", {
    p_school_id: schoolId,
    p_emails: [email],
    p_school_role: "teacher",
    p_classroom_id: null,
  });
  if (error) return back(schoolId, schoolError(error, m.accounts.inviteFailed, locale), "error");
  return back(schoolId, m.accounts.invitedInstead);
}

const resendSchema = z.object({ schoolId: z.string().uuid(), userId: z.string().uuid() }).strict();

/**
 * Sends a lost or expired invitation again, to the SAME account. It never creates an account,
 * never adds or changes a membership, and never deletes anything. Checks, in order:
 * the caller is an Owner or Admin of this school; the person is a current member of this same school
 * (an Admin account only by the Owner, as at creation); the account has not been activated;
 * the last invitation is more than a minute old (Supabase itself has no per-user limit on invites).
 * Each new invitation replaces the previous link, so an old or already-used link stops working.
 */
export async function resendTeacherInvitation(formData: FormData) {
  const parsed = resendSchema.safeParse({ schoolId: formData.get("schoolId"), userId: formData.get("userId") });
  const schoolId = String(formData.get("schoolId") ?? "");
  const { m, fmt } = await getI18n(schoolActions);
  const t = m.accounts;
  if (!parsed.success) return back(schoolId, t.resendFailed, "error");
  const input = parsed.data;

  const { supabase, user: caller } = await requireActionRole("school");
  const { data: role } = await supabase.rpc("current_school_role", { p_school_id: input.schoolId });
  if (role !== "owner" && role !== "admin") return back(input.schoolId, t.managersOnly, "error");
  if (caller.id === input.userId) return back(input.schoolId, t.resendFailed, "error");

  let admin;
  let origin;
  try {
    admin = createSchoolProvisioningClient();
    origin = await siteOrigin();
  } catch {
    return back(input.schoolId, t.notConfigured, "error");
  }

  const membership = await currentMembership(supabase, input.schoolId, input.userId);
  if (membership === "unreadable") return back(input.schoolId, t.resendFailed, "error");
  if (!membership) return back(input.schoolId, t.resendNotMember, "error");
  if (membership.school_role === "owner") return back(input.schoolId, t.resendFailed, "error");
  if (membership.school_role === "admin" && role !== "owner") return back(input.schoolId, t.ownerForAdmin, "error");

  const { data: found } = await admin.auth.admin.getUserById(input.userId);
  const target = found?.user;
  if (!target?.email) return back(input.schoolId, t.resendFailed, "error");
  if (isActivated(target)) return back(input.schoolId, t.resendActive);
  const wait = resendWaitMs(target, Date.now());
  if (wait > 0) return back(input.schoolId, fmt.fill(t.resendTooSoon, { seconds: fmt.number(Math.ceil(wait / 1000)) }), "error");

  const { data: again, error } = await admin.auth.admin.inviteUserByEmail(target.email, {
    redirectTo: `${origin}/auth/set-password`,
  });
  if (isEmailExists(error)) return back(input.schoolId, t.resendActive); // activated in the meantime
  if (isRateLimited(error)) return back(input.schoolId, t.emailLimit, "error");
  if (error || !again?.user) {
    logAccountEvent("resend_failed", { userId: input.userId, code: error?.code ?? null, status: error?.status ?? null });
    return back(input.schoolId, t.resendFailed, "error");
  }
  if (again.user.id !== input.userId) {
    // Cannot happen with a unique email; refuse loudly rather than touch another account.
    logAccountEvent("resend_mismatch", { userId: input.userId });
    return back(input.schoolId, t.resendFailed, "error");
  }
  await auditInvitation(supabase, input.schoolId, input.userId, "invitation_resent");
  logAccountEvent("resent", { schoolId: input.schoolId, userId: input.userId });
  return back(input.schoolId, fmt.fill(t.resent, { email: target.email }));
}
