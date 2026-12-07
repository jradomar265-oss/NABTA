"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { getI18n } from "@/i18n/server";
import { aiActions } from "@/i18n/messages/ai-actions";
import { requireActionRole } from "@/lib/auth/action-role";
import { AiAnalysisError, resolveLessonAnalyzer } from "@/lib/ai";
import { aiErrorMessage } from "@/lib/ai/error-text";
import { contentLanguage } from "@/lib/ai/language";


/** Only relative /teacher paths may be used as a redirect target. */
function safeReturnTo(value: unknown): string {
  const raw = typeof value === "string" ? value.trim() : "";
  if (!raw.startsWith("/teacher") || raw.startsWith("//")) return "/teacher";
  return raw;
}

function teacherError(returnTo: string, message: string, detail?: string): never {
  const query = new URLSearchParams({ error: message });
  if (detail) query.set("detail", detail.slice(0, 180));
  redirect(`${returnTo}?${query.toString()}`);
}

function teacherNotice(returnTo: string, notice: string): never {
  redirect(`${returnTo}?notice=${notice}`);
}

const uuid = z.string().uuid();

/**
 * Runs the configured analyser over one teacher-owned lesson.
 *
 * Every attempt is written to `agent_runs` — including failures — so the teacher
 * timeline and the audit trail cannot show a failed call as a success. Earlier AI
 * drafts are replaced. Everything the teacher wrote or approved is kept, because
 * questions and student results are attached to it.
 */
export async function analyzeLesson(formData: FormData) {
  const returnTo = safeReturnTo(formData.get("returnTo"));
  const parsed = z.object({ lessonId: z.string().uuid() }).safeParse({ lessonId: formData.get("lessonId") });
  const { m, locale } = await getI18n(aiActions);
  if (!parsed.success) teacherError(returnTo, m.objectives.chooseLesson);
  const { supabase, user } = await requireActionRole("teacher");

  const { data: lesson } = await supabase
    .from("lessons")
    .select("id, title, learning_objective, content")
    .eq("id", parsed.data.lessonId)
    .eq("teacher_id", user.id)
    .maybeSingle();

  if (!lesson) teacherError(returnTo, m.lessonNotFound);

  const { analyzer } = resolveLessonAnalyzer();
  const started = Date.now();
  const inputChars = (lesson.content ?? "").length;

  // The model call is isolated in its own try/catch: `redirect()` throws, so a
  // redirect placed inside the same block would be caught and misreported as an
  // analysis failure.
  let outcome: { ok: true; run: Awaited<ReturnType<typeof analyzer.analyze>> } | { ok: false; message: string; audit: string; detail?: string };
  try {
    const run = await analyzer.analyze({
      lessonId: lesson.id,
      title: lesson.title,
      learningObjectiveHint: lesson.learning_objective ?? "",
      content: lesson.content ?? "",
      // Objectives are lesson material: they are written in the lesson's own language.
      locale: contentLanguage(lesson.title, lesson.learning_objective, lesson.content),
    });
    outcome = { ok: true, run };
  } catch (error) {
    outcome = {
      ok: false,
      message: aiErrorMessage(error, locale, m.objectives.analysisFailed),
      // The audit row keeps the original English text; the teacher sees `message`.
      audit: aiErrorMessage(error, "en", aiActions.en.objectives.analysisFailed),
      detail: error instanceof AiAnalysisError ? error.detail : undefined,
    };
  }

  if (!outcome.ok) {
    await supabase.from("agent_runs").insert({
      teacher_id: user.id,
      lesson_id: lesson.id,
      kind: "lesson_analysis",
      provider: analyzer.id,
      model: analyzer.isMock ? "deterministic-rules" : "",
      status: "failed",
      duration_ms: Date.now() - started,
      input_chars: inputChars,
      objective_count: 0,
      error_message: outcome.audit.slice(0, 400),
    });
    revalidatePath("/teacher");
    teacherError(returnTo, outcome.message, outcome.detail);
  }

  const run = outcome.run;

  const { data: runRow, error: runError } = await supabase
    .from("agent_runs")
    .insert({
      teacher_id: user.id,
      lesson_id: lesson.id,
      kind: "lesson_analysis",
      provider: run.provider,
      model: run.model,
      status: "succeeded",
      duration_ms: run.durationMs,
      input_chars: inputChars,
      objective_count: run.analysis.objectives.length,
      repaired: run.repaired,
    })
    .select("id")
    .single();

  if (runError || !runRow) {
    teacherError(returnTo, m.objectives.notRecorded);
  }

  const { error: clearError } = await supabase
    .from("lesson_objectives")
    .delete()
    .eq("lesson_id", lesson.id)
    .eq("teacher_id", user.id)
    .eq("source", "ai")
    .eq("approved", false);
  if (clearError) teacherError(returnTo, m.objectives.notReplaced);

  const { data: keptRows, error: keptError } = await supabase.from("lesson_objectives").select("position, statement").eq("lesson_id", lesson.id).order("position", { ascending: false });
  if (keptError) teacherError(returnTo, m.objectives.notRead);
  const kept = (keptRows ?? []) as { position: number; statement: string }[];
  const keptStatements = new Set(kept.map((row) => row.statement.trim().toLowerCase()));
  const fresh = run.analysis.objectives.filter((objective) => !keptStatements.has(objective.statement.trim().toLowerCase()));

  const { error: insertError } = fresh.length === 0 ? { error: null } : await supabase.from("lesson_objectives").insert(
    fresh.map((objective, index) => ({
      lesson_id: lesson.id,
      teacher_id: user.id,
      position: (kept[0]?.position ?? -1) + 1 + index,
      statement: objective.statement,
      skills: objective.skills,
      evidence: objective.evidence,
      source: "ai" as const,
      approved: false,
      agent_run_id: runRow.id,
    })),
  );
  if (insertError) teacherError(returnTo, m.objectives.notSaved);

  revalidatePath("/teacher");
  teacherNotice(returnTo, run.analysis.objectives.length === 1 ? "objective-generated" : "objectives-generated");
}

/** Teacher edit of one objective. Saving also records the approval flag. */
export async function updateObjective(formData: FormData) {
  const returnTo = "/teacher";
  const { m } = await getI18n(aiActions);
  const parsed = z.object({
    objectiveId: z.string().uuid(),
    statement: z.string().trim().min(5).max(500),
    skills: z.string().trim().max(300),
    approved: z.union([z.literal("on"), z.literal("")]).optional(),
  }).safeParse({
    objectiveId: formData.get("objectiveId"),
    statement: formData.get("statement"),
    skills: formData.get("skills") ?? "",
    approved: formData.get("approved") ?? "",
  });
  if (!parsed.success) teacherError(returnTo, m.objectives.length);
  const { supabase, user } = await requireActionRole("teacher");

  const skills = parsed.data.skills
    .split(/[,،]/)
    .map((skill) => skill.trim())
    .filter(Boolean)
    .slice(0, 6);

  const { error } = await supabase
    .from("lesson_objectives")
    .update({
      statement: parsed.data.statement,
      skills,
      approved: parsed.data.approved === "on",
      source: "teacher",
      updated_at: new Date().toISOString(),
    })
    .eq("id", parsed.data.objectiveId)
    .eq("teacher_id", user.id);

  if (error) teacherError(returnTo, m.objectives.saveFailed);
  revalidatePath("/teacher");
  revalidatePath("/student");
  teacherNotice(returnTo, "objective-saved");
}

export async function deleteObjective(formData: FormData) {
  const returnTo = "/teacher";
  const { m } = await getI18n(aiActions);
  const parsed = z.object({ objectiveId: z.string().uuid() }).safeParse({ objectiveId: formData.get("objectiveId") });
  if (!parsed.success) teacherError(returnTo, m.objectives.notFound);
  const { supabase, user } = await requireActionRole("teacher");

  const { error } = await supabase
    .from("lesson_objectives")
    .delete()
    .eq("id", parsed.data.objectiveId)
    .eq("teacher_id", user.id);

  if (error) teacherError(returnTo, m.objectives.removeFailed);
  revalidatePath("/teacher");
  revalidatePath("/student");
  teacherNotice(returnTo, "objective-removed");
}

/** Teacher-authored objective, for when the analysis missed something. */
export async function addObjective(formData: FormData) {
  const returnTo = "/teacher";
  const { m } = await getI18n(aiActions);
  const parsed = z.object({
    lessonId: z.string().uuid(),
    statement: z.string().trim().min(5).max(500),
  }).safeParse({ lessonId: formData.get("lessonId"), statement: formData.get("statement") });
  if (!parsed.success) teacherError(returnTo, m.objectives.length);
  const { supabase, user } = await requireActionRole("teacher");

  const { data: lesson } = await supabase
    .from("lessons")
    .select("id")
    .eq("id", parsed.data.lessonId)
    .eq("teacher_id", user.id)
    .maybeSingle();
  if (!lesson) teacherError(returnTo, m.lessonNotFound);

  const { count } = await supabase
    .from("lesson_objectives")
    .select("id", { count: "exact", head: true })
    .eq("lesson_id", lesson.id);

  const { error } = await supabase.from("lesson_objectives").insert({
    lesson_id: lesson.id,
    teacher_id: user.id,
    position: count ?? 0,
    statement: parsed.data.statement,
    skills: [],
    evidence: "",
    source: "teacher",
    approved: false,
  });

  if (error) teacherError(returnTo, m.objectives.addFailed);
  revalidatePath("/teacher");
  teacherNotice(returnTo, "objective-added");
}

/**
 * Approves the objectives the teacher ticked after reading them, in one step.
 *
 * There is no "approve everything" path: each objective must be ticked on its own, so an
 * AI draft the teacher never looked at cannot reach students in bulk. Only ids of this
 * teacher's objectives on this lesson are approved; anything else in the form is ignored.
 */
export async function approveLessonObjectives(formData: FormData) {
  const returnTo = "/teacher";
  const { m } = await getI18n(aiActions);
  const parsed = z.object({ lessonId: uuid, objectiveIds: z.array(uuid).max(50) }).safeParse({
    lessonId: formData.get("lessonId"),
    objectiveIds: formData.getAll("objectiveId"),
  });
  if (!parsed.success) teacherError(returnTo, m.lessonNotFound);
  const ids = [...new Set(parsed.data.objectiveIds)];
  if (ids.length === 0) teacherError(returnTo, m.objectives.noneTicked);
  const { supabase, user } = await requireActionRole("teacher");

  const { data: approvedRows, error } = await supabase
    .from("lesson_objectives")
    .update({ approved: true, updated_at: new Date().toISOString() })
    .eq("lesson_id", parsed.data.lessonId)
    .eq("teacher_id", user.id)
    .in("id", ids)
    .select("id");

  if (error || !approvedRows?.length) teacherError(returnTo, m.objectives.approveFailed);
  revalidatePath("/teacher");
  revalidatePath("/student");
  teacherNotice(returnTo, approvedRows.length === 1 ? "objective-approved" : "objectives-approved");
}
