"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { AiAnalysisError } from "@/lib/ai";
import { resolveBankGenerator, type BankRun } from "@/lib/ai/objective-bank";
import { requireActionRole } from "@/lib/auth/action-role";
import { contextFromClassroom } from "@/lib/education/context";

/** Individual plans, phase B: practice banks per objective and plans per student. */

const uuid = z.string().uuid();

function bankPath(objectiveId: string, from: string | null): string {
  return `/teacher/banks/${objectiveId}${from ? `?from=${from}` : ""}`;
}

function back(path: string, kind: "error" | "notice", value: string): never {
  const url = new URL(path, "http://x");
  url.searchParams.set(kind, value);
  redirect(`${url.pathname}${url.search}`);
}

function readTarget(formData: FormData) {
  const objectiveId = uuid.safeParse(formData.get("objectiveId"));
  const from = uuid.safeParse(formData.get("from"));
  if (!objectiveId.success) redirect("/teacher");
  return { objectiveId: objectiveId.data, from: from.success ? from.data : null, path: bankPath(objectiveId.data, from.success ? from.data : null) };
}

/** Writes (or rewrites, while it is a draft) the practice bank of one objective. One model request, retried once. */
export async function generateObjectiveBank(formData: FormData): Promise<never> {
  const { objectiveId, path } = readTarget(formData);
  const { supabase, user } = await requireActionRole("teacher");

  const { data: objective } = await supabase
    .from("lesson_objectives")
    .select("id, statement, approved, lesson_id, lessons!inner(id, title, content, teacher_id)")
    .eq("id", objectiveId)
    .maybeSingle();
  const lesson = objective ? (Array.isArray(objective.lessons) ? objective.lessons[0] : objective.lessons) as { id: string; title: string; content: string | null; teacher_id: string } : null;
  if (!objective || !lesson) back(path, "error", "That objective could not be found.");
  if (lesson.teacher_id !== user.id) back(path, "error", "Only the teacher who wrote this lesson can write its practice bank.");
  if (!objective.approved) back(path, "error", "Approve this objective before writing its practice bank.");

  // Checked before any AI spend: if banks cannot be read, nothing could be saved either.
  const { data: existing, error: bankReadError } = await supabase.from("objective_banks").select("id, status").eq("objective_id", objectiveId).maybeSingle();
  if (bankReadError) back(path, "error", "Practice banks are not available on this server yet. Nothing was written.");
  if (existing?.status === "approved") back(path, "error", "This practice bank is approved. Return it to draft before writing it again.");

  const resolved = resolveBankGenerator();
  if (!resolved.generator) back(path, "error", resolved.reason);
  const generator = resolved.generator;

  // What the diagnostic found on this objective: the prompts students saw and the mistakes behind wrong options.
  const { data: questionRows } = await supabase
    .from("questions")
    .select("prompt, answer_keys(option_misconceptions)")
    .eq("objective_id", objectiveId);
  const rows = (questionRows ?? []) as { prompt: string; answer_keys: { option_misconceptions: string[] | null } | { option_misconceptions: string[] | null }[] | null }[];
  const notes = rows.flatMap((row) => {
    const keys = Array.isArray(row.answer_keys) ? row.answer_keys : row.answer_keys ? [row.answer_keys] : [];
    return keys.flatMap((k) => k.option_misconceptions ?? []);
  });
  const misconceptions = [...new Set(notes.map((note) => note.trim()).filter((note) => note.length >= 5))].slice(0, 6);
  const avoidPrompts = rows.map((row) => row.prompt).slice(0, 30);

  const { data: assignment } = await supabase
    .from("lesson_assignments")
    .select("classrooms(grade_level, subject, curriculum)")
    .eq("lesson_id", lesson.id)
    .limit(1)
    .maybeSingle();
  const classroom = assignment ? (Array.isArray(assignment.classrooms) ? assignment.classrooms[0] : assignment.classrooms) : null;

  let run: BankRun;
  try {
    run = await generator.generate({
      lessonTitle: lesson.title,
      lessonContent: lesson.content ?? "",
      objective: { id: objectiveId, statement: objective.statement },
      context: contextFromClassroom(classroom as { grade_level?: number | null; subject?: string | null; curriculum?: string | null } | null),
      misconceptions,
      avoidPrompts,
    });
  } catch (error) {
    const message = error instanceof AiAnalysisError ? error.message : "The practice bank could not be written. Nothing was saved.";
    await supabase.from("agent_runs").insert({
      teacher_id: user.id, lesson_id: lesson.id, kind: "objective_bank_generation", provider: generator.id, model: generator.model,
      status: "failed", duration_ms: 0, input_chars: (lesson.content ?? "").length, objective_count: 0, error_message: message.slice(0, 400),
    });
    back(path, "error", message);
  }

  const { data: runRow } = await supabase
    .from("agent_runs")
    .insert({
      teacher_id: user.id, lesson_id: lesson.id, kind: "objective_bank_generation", provider: run.provider, model: run.model,
      status: "succeeded", duration_ms: run.durationMs, input_chars: (lesson.content ?? "").length,
      objective_count: run.bank.questions.length, repaired: run.repaired,
    })
    .select("id")
    .single();

  const content = {
    explanation: run.bank.explanation,
    worked_example: run.bank.workedExample,
    remedies: run.bank.remedies,
    agent_run_id: runRow?.id ?? null,
  };
  let bankId: string;
  if (existing) {
    const { error } = await supabase.from("objective_banks").update(content).eq("id", existing.id).eq("status", "draft");
    if (error) back(path, "error", "The practice bank changed while it was being written. Nothing was replaced.");
    const { error: clearError } = await supabase.from("bank_questions").delete().eq("bank_id", existing.id);
    if (clearError) back(path, "error", "The old questions could not be replaced. Try again.");
    bankId = existing.id;
  } else {
    const { data: created, error } = await supabase
      .from("objective_banks")
      .insert({ ...content, objective_id: objectiveId, lesson_id: lesson.id, teacher_id: user.id })
      .select("id")
      .single();
    if (error || !created) back(path, "error", "The practice bank could not be saved. Try again.");
    bankId = created.id;
  }

  const order = { practice: 0, check: 1 } as const;
  const level = { easy: 0, medium: 1, hard: 2 } as const;
  const questions = [...run.bank.questions].sort((a, b) => order[a.purpose] - order[b.purpose] || level[a.difficulty] - level[b.difficulty]);
  const { error: questionError } = await supabase.from("bank_questions").insert(
    questions.map((question, position) => ({
      bank_id: bankId,
      position,
      purpose: question.purpose,
      difficulty: question.difficulty,
      kind: question.kind,
      prompt: question.prompt,
      options: question.options,
      correct_index: question.correctIndex,
      explanation: question.explanation,
      hint: question.hint,
      option_misconceptions: question.misconceptions?.length === question.options.length ? question.misconceptions : null,
    })),
  );
  if (questionError) back(path, "error", "The questions could not be saved. Write the bank again.");

  revalidatePath(path);
  back(path, "notice", "written");
}

const BANK_ERRORS: [RegExp, string][] = [
  [/needs 2 easy/, "The bank needs 2 easy, 2 medium and 2 hard practice questions and 6 check questions before it can be approved."],
  [/students are working/, "Students are working on this bank in their plans, so it stays approved."],
];

async function setBankStatus(formData: FormData, status: "approved" | "draft"): Promise<never> {
  const { path } = readTarget(formData);
  const bankId = uuid.safeParse(formData.get("bankId"));
  if (!bankId.success) back(path, "error", "That practice bank could not be found.");
  const { supabase } = await requireActionRole("teacher");
  const { data, error } = await supabase.from("objective_banks").update({ status }).eq("id", bankId.data).select("id");
  if (error) back(path, "error", BANK_ERRORS.find(([pattern]) => pattern.test(error.message))?.[1] ?? "The practice bank could not be updated.");
  if (!data?.length) back(path, "error", "Only the teacher who wrote this lesson can change its practice bank.");
  revalidatePath(path);
  back(path, "notice", status === "approved" ? "approved" : "draft");
}

export async function approveObjectiveBank(formData: FormData): Promise<never> {
  return setBankStatus(formData, "approved");
}

export async function returnObjectiveBankToDraft(formData: FormData): Promise<never> {
  return setBankStatus(formData, "draft");
}

/** The teacher's own material: a note and a link students will see with the bank. */
export async function saveBankMaterials(formData: FormData): Promise<never> {
  const { path } = readTarget(formData);
  const parsed = z
    .object({
      bankId: uuid,
      note: z.string().trim().max(600),
      link: z.union([z.literal(""), z.string().trim().max(500).url().refine((value) => value.startsWith("https://"), "https only")]),
    })
    .safeParse({ bankId: formData.get("bankId"), note: formData.get("note") ?? "", link: String(formData.get("link") ?? "").trim() });
  if (!parsed.success) back(path, "error", "The note can be up to 600 characters, and the link must start with https://.");
  const { supabase } = await requireActionRole("teacher");
  const { data, error } = await supabase
    .from("objective_banks")
    .update({ teacher_note: parsed.data.note || null, teacher_link: parsed.data.link || null })
    .eq("id", parsed.data.bankId)
    .select("id");
  if (error || !data?.length) back(path, "error", "Your materials could not be saved.");
  revalidatePath(path);
  back(path, "notice", "materials");
}

/** Adds each student's missing plan steps from the mastery map and the approved banks. No AI call. */
export async function buildClassPlans(formData: FormData): Promise<never> {
  const classroomId = uuid.safeParse(formData.get("classroomId"));
  if (!classroomId.success) redirect("/teacher");
  const path = `/teacher/classrooms/${classroomId.data}/plans`;
  const { supabase } = await requireActionRole("teacher");
  const { data, error } = await supabase.rpc("build_class_plans", { p_classroom_id: classroomId.data });
  if (error) back(path, "error", "The plans could not be built. Only a teacher of this class can build them.");
  const row = (Array.isArray(data) ? data[0] : data) as { plans_created: number; steps_added: number } | null;
  revalidatePath(path);
  redirect(`${path}?built=${row?.plans_created ?? 0}.${row?.steps_added ?? 0}`);
}

/** The teacher went through a flagged objective with the student: it becomes mastered and the next one starts. */
export async function resolvePlanStep(formData: FormData): Promise<never> {
  const stepId = uuid.safeParse(formData.get("stepId"));
  const classroomId = uuid.safeParse(formData.get("classroomId"));
  if (!stepId.success || !classroomId.success) redirect("/teacher");
  const path = formData.get("returnTo") === "overview" ? "/teacher" : `/teacher/classrooms/${classroomId.data}/plans`;
  const { supabase } = await requireActionRole("teacher");
  const { error } = await supabase.rpc("resolve_plan_step", { p_step: stepId.data });
  if (error) {
    back(path, "error", error.message.includes("not waiting")
      ? "This objective is no longer waiting for you."
      : "This could not be saved. Only a teacher of this class can do it.");
  }
  revalidatePath("/teacher");
  revalidatePath(`/teacher/classrooms/${classroomId.data}/plans`);
  back(path, "notice", "flag-resolved");
}
