"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { requireActionRole } from "@/lib/auth/action-role";
import { teacherCompetitions } from "@/i18n/messages/teacher-competitions";
import { getI18n } from "@/i18n/server";
import { RPC, competitionErrorMessage } from "@/lib/competitions/contract";

/**
 * Server actions for competitions.
 *
 * Rules enforced here (in addition to the database):
 *  - the caller's role is re-checked with requireActionRole("teacher");
 *  - the caller must own the classroom (explicit check before any RPC);
 *  - the database remains the final authority for every rule (ownership,
 *    assessment eligibility, lifecycle transitions, marks caps, award locking).
 * Client-supplied identity, XP, rankings or status are never trusted: only the
 * ids needed to address a row are read from the form, and they are validated.
 */

type Supabase = Awaited<ReturnType<typeof requireActionRole>>["supabase"];

function competitionsPath(classroomId: string): string {
  return `/teacher/classrooms/${classroomId}/competitions`;
}

function actionError(classroomId: string, message: string): never {
  redirect(`${competitionsPath(classroomId)}?error=${encodeURIComponent(message)}`);
}

function actionNotice(classroomId: string, notice: string): never {
  redirect(`${competitionsPath(classroomId)}?notice=${encodeURIComponent(notice)}`);
}

/** Re-check ownership in the action even though RLS/RPCs enforce it too. */
async function ownsClassroom(
  supabase: Supabase,
  classroomId: string,
  userId: string,
): Promise<boolean> {
  const { data } = await supabase
    .from("classrooms")
    .select("id, teacher_id")
    .eq("id", classroomId)
    .maybeSingle();
  return Boolean(data && data.teacher_id === userId);
}

function parseDate(value: FormDataEntryValue | null): Date | null {
  if (typeof value !== "string" || value.trim() === "") return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

const uuid = z.string().uuid();
const shortText = z.string().trim().min(3).max(160);
const reasonText = z.string().trim().min(5).max(200);
const rewardInt = (max: number) => z.coerce.number().int().min(0).max(max);

const createSchema = z.object({
  classroomId: uuid,
  assessmentId: uuid,
  title: shortText,
});

const updateSchema = z.object({
  classroomId: uuid,
  competitionId: uuid,
  title: shortText,
});

export async function createCompetition(formData: FormData): Promise<never> {
  const { m: { errors: e }, locale } = await getI18n(teacherCompetitions);
  const parsed = createSchema.safeParse({
    classroomId: formData.get("classroomId"),
    assessmentId: formData.get("assessmentId"),
    title: formData.get("title"),
  });
  if (!parsed.success) redirect("/teacher?error=" + encodeURIComponent(e.checkFields));
  const { classroomId, assessmentId, title } = parsed.data;

  const opensAt = parseDate(formData.get("opensAt"));
  const closesAt = parseDate(formData.get("closesAt"));
  if (!opensAt || !closesAt) actionError(classroomId, e.datesRequired);
  if (closesAt.getTime() <= opensAt.getTime()) {
    actionError(classroomId, e.closesAfterOpens);
  }

  const rewards = z.object({
    xpReward: rewardInt(500),
    participationXp: rewardInt(500),
    marksReward: z.coerce.number().min(0).max(100),
    winnerCount: z.coerce.number().int().min(1).max(50),
  });
  const rewardParsed = rewards.safeParse({
    xpReward: formData.get("xpReward") ?? 0,
    participationXp: formData.get("participationXp") ?? 0,
    marksReward: formData.get("marksReward") ?? 0,
    winnerCount: formData.get("winnerCount") ?? 3,
  });
  if (!rewardParsed.success) actionError(classroomId, e.rewardRange);

  const { supabase, user } = await requireActionRole("teacher");
  if (!(await ownsClassroom(supabase, classroomId, user.id))) {
    actionError(classroomId, e.noAccess);
  }

  const { error } = await supabase.rpc(RPC.createDraft, {
    p_classroom_id: classroomId,
    p_assessment_id: assessmentId,
    p_title: title,
    p_opens_at: opensAt.toISOString(),
    p_closes_at: closesAt.toISOString(),
    p_xp_reward: rewardParsed.data.xpReward,
    p_participation_xp: rewardParsed.data.participationXp,
    p_marks_reward: rewardParsed.data.marksReward,
    p_winner_count: rewardParsed.data.winnerCount,
  });
  if (error) actionError(classroomId, competitionErrorMessage(error.message, locale));

  revalidatePath(competitionsPath(classroomId));
  actionNotice(classroomId, "competition-created");
}

export async function updateCompetitionDraft(formData: FormData): Promise<never> {
  const { m: { errors: e }, locale } = await getI18n(teacherCompetitions);
  const parsed = updateSchema.safeParse({
    classroomId: formData.get("classroomId"),
    competitionId: formData.get("competitionId"),
    title: formData.get("title"),
  });
  if (!parsed.success) actionError(String(formData.get("classroomId") ?? ""), e.checkFields);
  const { classroomId, competitionId, title } = parsed.data;

  const opensAt = parseDate(formData.get("opensAt"));
  const closesAt = parseDate(formData.get("closesAt"));
  if (!opensAt || !closesAt) actionError(classroomId, e.datesRequired);
  if (closesAt.getTime() <= opensAt.getTime()) {
    actionError(classroomId, e.closesAfterOpens);
  }

  const rewards = z.object({
    xpReward: rewardInt(500),
    participationXp: rewardInt(500),
    marksReward: z.coerce.number().min(0).max(100),
    winnerCount: z.coerce.number().int().min(1).max(50),
  });
  const rewardParsed = rewards.safeParse({
    xpReward: formData.get("xpReward") ?? 0,
    participationXp: formData.get("participationXp") ?? 0,
    marksReward: formData.get("marksReward") ?? 0,
    winnerCount: formData.get("winnerCount") ?? 3,
  });
  if (!rewardParsed.success) actionError(classroomId, e.rewardRange);

  const { supabase, user } = await requireActionRole("teacher");
  if (!(await ownsClassroom(supabase, classroomId, user.id))) {
    actionError(classroomId, e.noAccess);
  }

  const { error } = await supabase.rpc(RPC.updateDraft, {
    p_competition_id: competitionId,
    p_title: title,
    p_opens_at: opensAt.toISOString(),
    p_closes_at: closesAt.toISOString(),
    p_xp_reward: rewardParsed.data.xpReward,
    p_participation_xp: rewardParsed.data.participationXp,
    p_marks_reward: rewardParsed.data.marksReward,
    p_winner_count: rewardParsed.data.winnerCount,
  });
  if (error) actionError(classroomId, competitionErrorMessage(error.message, locale));

  revalidatePath(competitionsPath(classroomId));
  actionNotice(classroomId, "competition-updated");
}

const idSchema = z.object({ classroomId: uuid, competitionId: uuid });

export async function publishCompetition(formData: FormData): Promise<never> {
  const { m: { errors: e }, locale } = await getI18n(teacherCompetitions);
  const parsed = idSchema.safeParse({
    classroomId: formData.get("classroomId"),
    competitionId: formData.get("competitionId"),
  });
  if (!parsed.success) redirect("/teacher?error=" + encodeURIComponent(e.competitionNotFound));
  const { classroomId, competitionId } = parsed.data;

  const { supabase, user } = await requireActionRole("teacher");
  if (!(await ownsClassroom(supabase, classroomId, user.id))) {
    actionError(classroomId, e.noAccess);
  }

  const { error } = await supabase.rpc(RPC.publish, { p_competition_id: competitionId });
  if (error) actionError(classroomId, competitionErrorMessage(error.message, locale));

  revalidatePath(competitionsPath(classroomId));
  actionNotice(classroomId, "competition-published");
}

export async function closeCompetition(formData: FormData): Promise<never> {
  const { m: { errors: e }, locale } = await getI18n(teacherCompetitions);
  const parsed = idSchema.safeParse({
    classroomId: formData.get("classroomId"),
    competitionId: formData.get("competitionId"),
  });
  if (!parsed.success) redirect("/teacher?error=" + encodeURIComponent(e.competitionNotFound));
  const { classroomId, competitionId } = parsed.data;

  const rawReason = formData.get("reason");
  // Only a string is accepted; the database decides whether the closure is early
  // (and therefore whether >= 10 characters are mandatory).
  const reason =
    typeof rawReason === "string" && rawReason.trim() !== "" ? rawReason.trim().slice(0, 300) : null;

  const { supabase, user } = await requireActionRole("teacher");
  if (!(await ownsClassroom(supabase, classroomId, user.id))) {
    actionError(classroomId, e.noAccess);
  }

  const { error } = await supabase.rpc(RPC.close, {
    p_competition_id: competitionId,
    p_reason: reason,
  });
  if (error) actionError(classroomId, competitionErrorMessage(error.message, locale));

  revalidatePath(competitionsPath(classroomId));
  actionNotice(classroomId, "competition-closed");
}

export async function rebuildCompetitionResults(formData: FormData): Promise<never> {
  const { m: { errors: e }, locale } = await getI18n(teacherCompetitions);
  const parsed = idSchema.safeParse({
    classroomId: formData.get("classroomId"),
    competitionId: formData.get("competitionId"),
  });
  if (!parsed.success) redirect("/teacher?error=" + encodeURIComponent(e.competitionNotFound));
  const { classroomId, competitionId } = parsed.data;

  const reason = reasonText.safeParse(formData.get("reason"));
  if (!reason.success) actionError(classroomId, e.reasonFive);

  const { supabase, user } = await requireActionRole("teacher");
  if (!(await ownsClassroom(supabase, classroomId, user.id))) {
    actionError(classroomId, e.noAccess);
  }

  const { data, error } = await supabase.rpc(RPC.rebuild, {
    p_competition_id: competitionId,
    p_reason: reason.data,
  });
  if (error) actionError(classroomId, competitionErrorMessage(error.message, locale));

  revalidatePath(competitionsPath(classroomId));
  actionNotice(classroomId, data === "unchanged" ? "results-unchanged" : "results-rebuilt");
}

export async function awardCompetitionXp(formData: FormData): Promise<never> {
  const { m: { errors: e }, locale } = await getI18n(teacherCompetitions);
  const parsed = idSchema.safeParse({
    classroomId: formData.get("classroomId"),
    competitionId: formData.get("competitionId"),
  });
  if (!parsed.success) redirect("/teacher?error=" + encodeURIComponent(e.competitionNotFound));
  const { classroomId, competitionId } = parsed.data;

  const { supabase, user } = await requireActionRole("teacher");
  if (!(await ownsClassroom(supabase, classroomId, user.id))) {
    actionError(classroomId, e.noAccess);
  }

  // The database decides eligibility (closed + scheduled closing time reached)
  // and is idempotent: a second call inserts nothing new.
  const { error } = await supabase.rpc(RPC.awardXp, { p_competition_id: competitionId });
  if (error) actionError(classroomId, competitionErrorMessage(error.message, locale));

  revalidatePath(competitionsPath(classroomId));
  actionNotice(classroomId, "xp-awarded");
}

export async function settleCompetitionXp(formData: FormData): Promise<never> {
  const { m: { errors: e }, locale } = await getI18n(teacherCompetitions);
  const parsed = idSchema.safeParse({
    classroomId: formData.get("classroomId"),
    competitionId: formData.get("competitionId"),
  });
  if (!parsed.success) redirect("/teacher?error=" + encodeURIComponent(e.competitionNotFound));
  const { classroomId, competitionId } = parsed.data;

  const { supabase, user } = await requireActionRole("teacher");
  if (!(await ownsClassroom(supabase, classroomId, user.id))) {
    actionError(classroomId, e.noAccess);
  }

  // Explicit teacher action. The RPC preflights every award before writing any
  // ledger row or profile balance, and retries are semantically idempotent.
  const { data, error } = await supabase.rpc(RPC.settleXp, {
    p_competition_id: competitionId,
  });
  if (error) actionError(classroomId, competitionErrorMessage(error.message, locale));

  revalidatePath(competitionsPath(classroomId));
  actionNotice(
    classroomId,
    data && typeof data === "object" && "settled" in data && Number(data.settled) > 0
      ? "xp-settled"
      : "xp-already-settled",
  );
}

const marksSchema = z.object({
  classroomId: uuid,
  competitionId: uuid,
  studentId: uuid,
  amount: z.coerce.number().positive().max(100),
});

export async function approveCompetitionMarks(formData: FormData): Promise<never> {
  const { m: { errors: e }, locale } = await getI18n(teacherCompetitions);
  const parsed = marksSchema.safeParse({
    classroomId: formData.get("classroomId"),
    competitionId: formData.get("competitionId"),
    studentId: formData.get("studentId"),
    amount: formData.get("amount"),
  });
  if (!parsed.success) {
    redirect("/teacher?error=" + encodeURIComponent(e.checkMarks));
  }
  const { classroomId, competitionId, studentId, amount } = parsed.data;

  const { supabase, user } = await requireActionRole("teacher");
  if (!(await ownsClassroom(supabase, classroomId, user.id))) {
    actionError(classroomId, e.noAccess);
  }

  // `studentId` only addresses a row; the database verifies the student is in the
  // active result snapshot and enforces the configured marks maximum.
  const { error } = await supabase.rpc(RPC.approveMarks, {
    p_competition_id: competitionId,
    p_student_id: studentId,
    p_amount: amount,
  });
  if (error) actionError(classroomId, competitionErrorMessage(error.message, locale));

  revalidatePath(competitionsPath(classroomId));
  actionNotice(classroomId, "marks-approved");
}
