"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { getI18n } from "@/i18n/server";
import { aiActions } from "@/i18n/messages/ai-actions";
import { requireActionRole } from "@/lib/auth/action-role";
import { parseInterventionPlan, planRevision, rebuildInterventionPlan } from "@/lib/learning/intervention-plan";
import { runInterventionCreation } from "@/lib/server/ai-actions/interventions-core";
import { isCoreActionSignal } from "@/lib/server/ai-actions/signals";
import { evaluateInterventionComparable } from "@/lib/server/interventions/evaluate";

function back(classroomId: string, kind: "error" | "notice", message: string): never {
  redirect(`/teacher/classrooms/${classroomId}?${kind}=${encodeURIComponent(message)}`);
}

/** Create a draft intervention owned by one approved objective. */
export async function createIntervention(formData: FormData) {
  const { m, locale } = await getI18n(aiActions);
  const parsed = z.object({
    classroomId: z.string().uuid(),
    lessonId: z.string().uuid(),
    objectiveId: z.string().uuid(),
    scope: z.enum(["class", "student"]).default("class"),
    studentId: z.string().uuid().optional(),
  }).safeParse({
    classroomId: formData.get("classroomId"),
    lessonId: formData.get("lessonId"),
    objectiveId: formData.get("objectiveId"),
    scope: formData.get("scope") ?? "class",
    studentId: formData.get("studentId") || undefined,
  });
  if (!parsed.success) redirect("/teacher?error=" + encodeURIComponent(m.interventions.chooseObjective));
  const { classroomId, lessonId, objectiveId, scope, studentId } = parsed.data;
  const { supabase, user } = await requireActionRole("teacher");
  try {
    await runInterventionCreation({
      supabase, user, classroomId, lessonId, objectiveId,
      scope, studentId: studentId ?? null, locale,
    });
  } catch (error) {
    if (!isCoreActionSignal(error)) throw error;
    revalidatePath(`/teacher/classrooms/${classroomId}`);
    redirect(error.url);
  }
}

/** Save teacher review text and review marker. Any edit invalidates an earlier approval. */
export async function reviewIntervention(formData: FormData) {
  const { m } = await getI18n(aiActions);
  const parsed = z.object({
    interventionId: z.string().uuid(),
    classroomId: z.string().uuid(),
    title: z.string().trim().min(1).max(160),
    rationale: z.string().trim().max(1000),
  }).safeParse({
    interventionId: formData.get("interventionId"),
    classroomId: formData.get("classroomId"),
    title: formData.get("title"),
    rationale: formData.get("rationale"),
  });
  if (!parsed.success) redirect("/teacher?error=" + encodeURIComponent(m.interventions.notReviewed));
  const { supabase, user } = await requireActionRole("teacher");
  const { data: intervention } = await supabase
    .from("interventions")
    .select("id, classroom_id, status, plan")
    .eq("id", parsed.data.interventionId)
    .eq("teacher_id", user.id)
    .maybeSingle();
  if (!intervention || intervention.classroom_id !== parsed.data.classroomId) {
    redirect("/teacher?error=" + encodeURIComponent(m.interventions.notFound));
  }
  if (intervention.status !== "draft") {
    redirect(`/teacher/interventions/${intervention.id}?error=${encodeURIComponent(m.interventions.onlyDraftReview)}`);
  }
  const plan = parseInterventionPlan(intervention.plan);
  if (!plan) {
    redirect(`/teacher/interventions/${intervention.id}?error=${encodeURIComponent(m.interventions.planInvalid)}`);
  }

  const { error } = await supabase
    .from("interventions")
    .update({
      title: parsed.data.title,
      rationale: parsed.data.rationale,
      reviewed_at: new Date().toISOString(),
      reviewed_by: user.id,
      reviewed_revision: planRevision(plan),
    })
    .eq("id", intervention.id);
  if (error) redirect(`/teacher/interventions/${intervention.id}?error=${encodeURIComponent(m.interventions.reviewNotSaved)}`);

  revalidatePath(`/teacher/classrooms/${parsed.data.classroomId}`);
  revalidatePath(`/teacher/interventions/${intervention.id}`);
  redirect(`/teacher/interventions/${intervention.id}?notice=${encodeURIComponent(m.interventions.reviewSaved)}`);
}

/**
 * Older drafts were saved with an empty plan, which blocks review and approval. Rebuild it
 * from the intervention's own target and saved questions; evidence stays marked insufficient.
 * Only for the owning teacher's draft whose stored plan does not parse.
 */
export async function rebuildPlan(formData: FormData) {
  const { m } = await getI18n(aiActions);
  const interventionId = z.string().uuid().safeParse(formData.get("interventionId"));
  if (!interventionId.success) redirect("/teacher?error=" + encodeURIComponent(m.interventions.notFound));
  const id = interventionId.data;
  const fail = (): never => redirect(`/teacher/interventions/${id}?error=${encodeURIComponent(m.interventions.planNotRebuilt)}`);
  const { supabase, user } = await requireActionRole("teacher");
  const { data: intervention } = await supabase
    .from("interventions")
    .select("id, classroom_id, lesson_id, objective_id, title, rationale, status, scope, student_id, plan, practice_assessment_id, follow_up_assessment_id")
    .eq("id", id)
    .eq("teacher_id", user.id)
    .maybeSingle();
  if (!intervention) redirect("/teacher?error=" + encodeURIComponent(m.interventions.notFound));
  if (intervention.status !== "draft") {
    redirect(`/teacher/interventions/${id}?error=${encodeURIComponent(m.interventions.onlyDraftReview)}`);
  }
  if (parseInterventionPlan(intervention.plan)) redirect(`/teacher/interventions/${id}`);
  if (!intervention.objective_id || !intervention.practice_assessment_id || !intervention.follow_up_assessment_id) fail();

  const [{ data: objective }, { data: questions, error: questionsError }] = await Promise.all([
    supabase.from("lesson_objectives").select("statement").eq("id", intervention.objective_id).eq("lesson_id", intervention.lesson_id).maybeSingle(),
    supabase.from("questions").select("assessment_id, difficulty").in("assessment_id", [intervention.practice_assessment_id, intervention.follow_up_assessment_id]),
  ]);
  if (!objective?.statement || questionsError || !questions) fail();
  const rows = questions as { assessment_id: string; difficulty: string | null }[];
  const practice = rows.filter((q) => q.assessment_id === intervention.practice_assessment_id).map((q) => q.difficulty);
  const followUp = rows.filter((q) => q.assessment_id === intervention.follow_up_assessment_id).map((q) => q.difficulty);
  if (practice.length === 0 || followUp.length === 0) fail();

  let plan;
  try {
    plan = rebuildInterventionPlan({
      classroomId: intervention.classroom_id as string,
      lessonId: intervention.lesson_id as string,
      objectiveId: intervention.objective_id as string,
      objectiveStatement: objective!.statement as string,
      scope: intervention.scope === "student" ? "student" : "class",
      studentId: (intervention.student_id as string | null) ?? null,
      rationale: ((intervention.rationale as string | null)?.trim() || (intervention.title as string)),
      practiceDifficulties: practice,
      followUpDifficulties: followUp,
    });
  } catch {
    fail();
  }

  // A rebuilt plan is a change: any earlier review no longer counts.
  const { error } = await supabase
    .from("interventions")
    .update({ plan, reviewed_at: null, reviewed_by: null, reviewed_revision: null })
    .eq("id", id)
    .eq("status", "draft");
  if (error) fail();

  revalidatePath(`/teacher/classrooms/${intervention.classroom_id}`);
  revalidatePath(`/teacher/interventions/${id}`);
  redirect(`/teacher/interventions/${id}?notice=${encodeURIComponent(m.interventions.planRebuilt)}`);
}

/** Save teacher-edited intervention questions. The RPC invalidates review/approval. */
export async function saveInterventionQuestions(formData: FormData) {
  const { m } = await getI18n(aiActions);
  const parsed = z.object({
    interventionId: z.string().uuid(),
    classroomId: z.string().uuid(),
  }).safeParse({
    interventionId: formData.get("interventionId"),
    classroomId: formData.get("classroomId"),
  });
  if (!parsed.success) redirect("/teacher?error=" + encodeURIComponent(m.interventions.notFound));

  const questionIds = formData.getAll("questionId").filter((value): value is string => typeof value === "string" && value.length > 0);
  if (questionIds.length === 0 || questionIds.length > 50 || new Set(questionIds).size !== questionIds.length) {
    redirect(`/teacher/interventions/${parsed.data.interventionId}?error=${encodeURIComponent(m.interventions.questionSetInvalid)}`);
  }

  const questions = questionIds.map((id) => {
    const options = String(formData.get(`options_${id}`) ?? "")
      .split(/\r?\n/)
      .map((option) => option.trim());
    return {
      id,
      prompt: String(formData.get(`prompt_${id}`) ?? ""),
      options,
      correctIndex: Number(formData.get(`correct_${id}`)),
      position: Number(formData.get(`position_${id}`)),
      explanation: String(formData.get(`explanation_${id}`) ?? ""),
    };
  });

  const { supabase } = await requireActionRole("teacher");
  const { error } = await supabase.rpc("save_intervention_questions", {
    p_intervention: parsed.data.interventionId,
    p_questions: questions,
  });
  if (error) {
    redirect(`/teacher/interventions/${parsed.data.interventionId}?error=${encodeURIComponent(m.interventions.questionsNotSaved)}`);
  }

  revalidatePath(`/teacher/interventions/${parsed.data.interventionId}`);
  revalidatePath(`/teacher/classrooms/${parsed.data.classroomId}`);
  redirect(`/teacher/interventions/${parsed.data.interventionId}?notice=${encodeURIComponent(m.interventions.questionsSaved)}`);
}

/** Teacher approval after review. Enforced again by the database transition guard. */
export async function approveIntervention(formData: FormData) {
  const { m } = await getI18n(aiActions);
  const parsed = z.object({ interventionId: z.string().uuid(), classroomId: z.string().uuid() }).safeParse({
    interventionId: formData.get("interventionId"),
    classroomId: formData.get("classroomId"),
  });
  if (!parsed.success) redirect("/teacher?error=" + encodeURIComponent(m.interventions.notFound));
  const { supabase, user } = await requireActionRole("teacher");
  const { data: intervention } = await supabase
    .from("interventions")
    .select("id, status, reviewed_at, reviewed_by, reviewed_revision")
    .eq("id", parsed.data.interventionId)
    .eq("teacher_id", user.id)
    .maybeSingle();
  if (!intervention) back(parsed.data.classroomId, "error", m.interventions.notFound);
  if (intervention.status !== "draft") back(parsed.data.classroomId, "error", m.interventions.onlyDraftApprove);
  if (!intervention.reviewed_at || intervention.reviewed_by !== user.id || !intervention.reviewed_revision) {
    back(parsed.data.classroomId, "error", m.interventions.reviewFirst);
  }

  const { error } = await supabase
    .from("interventions")
    .update({ status: "approved", approved_at: new Date().toISOString() })
    .eq("id", intervention.id);
  if (error) back(parsed.data.classroomId, "error", m.interventions.approveFailed);

  revalidatePath(`/teacher/classrooms/${parsed.data.classroomId}`);
  revalidatePath(`/teacher/interventions/${intervention.id}`);
  back(parsed.data.classroomId, "notice", m.interventions.approved);
}

/** Atomic assignment: verify review/ownership then publish both activities. */
export async function assignIntervention(formData: FormData) {
  const { m } = await getI18n(aiActions);
  const parsed = z.object({ interventionId: z.string().uuid(), classroomId: z.string().uuid() }).safeParse({
    interventionId: formData.get("interventionId"),
    classroomId: formData.get("classroomId"),
  });
  if (!parsed.success) redirect("/teacher?error=" + encodeURIComponent(m.interventions.notFound));
  const { supabase, user } = await requireActionRole("teacher");
  const { data: intervention } = await supabase
    .from("interventions")
    .select("id, status, classroom_id")
    .eq("id", parsed.data.interventionId)
    .eq("teacher_id", user.id)
    .maybeSingle();
  if (!intervention || intervention.classroom_id !== parsed.data.classroomId) {
    back(parsed.data.classroomId, "error", m.interventions.notFound);
  }
  if (intervention.status !== "approved") back(parsed.data.classroomId, "error", m.interventions.approveFirst);
  const { error } = await supabase.rpc("assign_intervention", { p_intervention: intervention.id });
  if (error) back(parsed.data.classroomId, "error", m.interventions.assignFailed);
  revalidatePath(`/teacher/classrooms/${parsed.data.classroomId}`);
  revalidatePath(`/teacher/interventions/${intervention.id}`);
  revalidatePath("/student");
  back(parsed.data.classroomId, "notice", m.interventions.assigned);
}

/** Persist descriptive before/after evidence after follow-up submissions arrive. */
export async function evaluateIntervention(formData: FormData) {
  const { m } = await getI18n(aiActions);
  const parsed = z.object({ interventionId: z.string().uuid() }).safeParse({
    interventionId: formData.get("interventionId"),
  });
  if (!parsed.success) redirect("/teacher?error=" + encodeURIComponent(m.interventions.notFound));
  const { supabase, user } = await requireActionRole("teacher");
  try {
    await evaluateInterventionComparable({ supabase, user, interventionId: parsed.data.interventionId });
  } catch {
    redirect(`/teacher/interventions/${parsed.data.interventionId}?error=${encodeURIComponent(m.interventions.evaluationFailed)}`);
  }
  revalidatePath(`/teacher/interventions/${parsed.data.interventionId}`);
  redirect(`/teacher/interventions/${parsed.data.interventionId}?notice=${encodeURIComponent(m.interventions.evaluationSaved)}`);
}
