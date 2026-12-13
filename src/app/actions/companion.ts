"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { getI18n } from "@/i18n/server";
import { aiActions } from "@/i18n/messages/ai-actions";
import { requireActionRole } from "@/lib/auth/action-role";
import { AiAnalysisError, resolveCompanion, type Companion } from "@/lib/ai";
import { aiErrorMessage } from "@/lib/ai/error-text";
import { contentLanguage } from "@/lib/ai/language";
import { contextFromClassroom } from "@/lib/education/context";
import { resolveLessonReference, questionWithReferencedLesson, type ReferenceLesson } from "@/lib/learning/lesson-reference";

const MAX_QUESTION = 600;
const MAX_QUESTIONS_PER_DAY = 30;

function back(assignmentId: string, key: "error" | "askError", message: string): never {
  redirect(`/student/quest/${assignmentId}?${key}=${encodeURIComponent(message)}`);
}

/**
 * Answers one student question about one lesson.
 *
 * The companion receives the lesson text and its approved objectives — never the
 * assessment, never an answer key — and the result is stored so the teacher can see
 * what was discussed. Nothing here writes XP or completion.
 */
export async function askCompanion(formData: FormData) {
  const { m, fmt, locale } = await getI18n(aiActions);
  const parsed = z.object({
    assignmentId: z.string().uuid(),
    question: z.string().trim().min(3, m.companion.questionLength).max(MAX_QUESTION),
  }).safeParse({ assignmentId: formData.get("assignmentId"), question: formData.get("question") });

  const rawAssignmentId = typeof formData.get("assignmentId") === "string" ? String(formData.get("assignmentId")) : "unknown";
  if (!parsed.success) {
    back(rawAssignmentId, "askError", m.companion.questionLength);
  }

  const returnToBuddy = formData.get("returnTo") === "buddy";
  // From a step of the student's own plan: the buddy focuses on that objective.
  const stepId = z.string().uuid().safeParse(formData.get("stepId"));
  const planStep = formData.get("returnTo") === "plan" && stepId.success ? stepId.data : null;
  const { supabase, user } = await requireActionRole("student");
  const fail = (key: "error" | "askError", message: string): never =>
    redirect(
      planStep
        ? `/student/plan/${planStep}?${key}=${encodeURIComponent(message)}#buddy`
        : returnToBuddy
        ? `/student/buddy?${key}=${encodeURIComponent(message)}`
        : `/student/quest/${parsed.data.assignmentId}?${key}=${encodeURIComponent(message)}`,
    );

  const { count: askedToday } = await supabase
    .from("companion_messages")
    .select("id", { count: "exact", head: true })
    .eq("student_id", user.id)
    .gt("created_at", new Date(Date.now() - 86_400_000).toISOString());
  if ((askedToday ?? 0) >= MAX_QUESTIONS_PER_DAY) {
    fail("askError", fmt.plural(m.companion.dailyLimit, MAX_QUESTIONS_PER_DAY));
  }

  // RLS already scopes this to the student's own assignments.
  const { data: assignment } = await supabase
    .from("lesson_assignments")
    .select("id, lesson_id, lessons(title, content), classrooms(name, grade_level, subject, curriculum)")
    .eq("id", parsed.data.assignmentId)
    .maybeSingle();
  if (!assignment) {
    fail("askError", m.companion.lessonNotFound);
    return;
  }

  let targetAssignmentId = parsed.data.assignmentId;
  let targetLesson = Array.isArray(assignment.lessons) ? assignment.lessons[0] : assignment.lessons;
  let targetLessonId = assignment.lesson_id;
  let targetClassroom: {
    name: string;
    grade_level: number | null;
    subject: string | null;
    curriculum: string | null;
  } | null = (Array.isArray(assignment.classrooms) ? assignment.classrooms[0] : assignment.classrooms) as {
    name: string;
    grade_level: number | null;
    subject: string | null;
    curriculum: string | null;
  } | null;
  let targetQuestion = parsed.data.question;
  // The student's own words, without an @lesson reference, decide the answer's language.
  let askedText = parsed.data.question;

  if (parsed.data.question.includes("@")) {
    // Only the signed-in student's RLS-visible assignments are candidates. A title
    // from another classroom can therefore never resolve.
    const { data: referenceRows } = await supabase
      .from("lesson_assignments")
      .select("id, lesson_id, lessons(title, content), classrooms(name, grade_level, subject, curriculum)")
      .order("assigned_at", { ascending: true });
    const rows = (referenceRows ?? []) as Array<{
      id: string;
      lesson_id: string;
      lessons: { title: string; content: string } | { title: string; content: string }[] | null;
      classrooms: { name: string; grade_level: number | null; subject: string | null; curriculum: string | null } | Array<{
        name: string;
        grade_level: number | null;
        subject: string | null;
        curriculum: string | null;
      }> | null;
    }>;
    const lessonTitleOf = (row: (typeof rows)[number]) => {
      const lessonRow = Array.isArray(row.lessons) ? row.lessons[0] : row.lessons;
      return lessonRow?.title ?? "";
    };
    const references: ReferenceLesson[] = rows
      .filter((row) => lessonTitleOf(row))
      .map((row) => ({ assignmentId: row.id, lessonId: row.lesson_id, title: lessonTitleOf(row) }));
    const resolved = resolveLessonReference(parsed.data.question, references);

    if (resolved.status === "ambiguous") {
      fail("askError", m.companion.ambiguous);
    }
    if (resolved.status === "not_found") {
      fail("askError", m.companion.referenceNotFound);
    }
    if (resolved.status === "resolved") {
      const target = rows.find((row) => row.id === resolved.lesson.assignmentId);
      const targetLessonRow = target ? (Array.isArray(target.lessons) ? target.lessons[0] : target.lessons) : null;
      const targetClassroomRow = target
        ? (Array.isArray(target.classrooms) ? target.classrooms[0] : target.classrooms)
        : null;
      if (!target || !targetLessonRow) {
        fail("askError", m.companion.unavailable);
        return;
      }
      targetAssignmentId = target.id;
      targetLessonId = target.lesson_id;
      targetLesson = targetLessonRow;
      targetClassroom = targetClassroomRow;
      const cleanedQuestion = resolved.question.trim();
      askedText = cleanedQuestion;
      targetQuestion = questionWithReferencedLesson(cleanedQuestion, resolved.referencedTitle);
    }
  }

  const lessonTitle = (targetLesson?.title as string | undefined) ?? m.companion.thisLesson;
  const lessonContent = (targetLesson?.content as string | undefined) ?? "";
  const page = `/student/quest/${targetAssignmentId}#ask`;

  const { data: objectiveRows } = await supabase
    .from("lesson_objectives")
    .select("statement")
    .eq("lesson_id", targetLessonId)
    .eq("approved", true)
    .order("position", { ascending: true });
  const objectives = ((objectiveRows ?? []) as { statement: string }[]).map((row) => row.statement);

  const { data: recentRows } = await supabase
    .from("companion_messages")
    .select("question, answer")
    .eq("student_id", user.id)
    .eq("assignment_id", targetAssignmentId)
    .order("created_at", { ascending: false })
    .limit(3);
  const recentTurns = ((recentRows ?? []) as { question: string; answer: string }[]).reverse();

  const context = contextFromClassroom(targetClassroom as { grade_level?: number | null; subject?: string | null; curriculum?: string | null } | null);

  // RLS lets a student read only their own plan steps. The focus applies only while the
  // question stays on that step's lesson.
  let focus: { objective: string; mistake: string | null } | null = null;
  if (planStep) {
    const { data: stepRow } = await supabase
      .from("student_plan_steps")
      .select("misconception, lesson_objectives(statement, lesson_id)")
      .eq("id", planStep)
      .maybeSingle();
    const objective = stepRow ? (Array.isArray(stepRow.lesson_objectives) ? stepRow.lesson_objectives[0] : stepRow.lesson_objectives) as { statement: string; lesson_id: string } | null : null;
    if (!stepRow || !objective) return fail("askError", m.companion.stepNotFound);
    if (objective.lesson_id === targetLessonId) focus = { objective: objective.statement, mistake: stepRow.misconception };
  }

  let outcome: { ok: true; run: Awaited<ReturnType<Companion["answer"]>> } | { ok: false; message: string };
  try {
    // Inside the try: a missing or conflicting AI setting must give the student a message,
    // not an error page.
    const { companion } = resolveCompanion();
    outcome = {
      ok: true,
      run: await companion.answer({
        lessonTitle,
        lessonContent,
        objectives,
        question: targetQuestion,
        recentTurns,
        context,
        focus,
        // The buddy answers in the language the student asked in; a question with no letters
        // (only numbers or symbols) gets the lesson's own language. Lesson quotes stay verbatim.
        locale: /[A-Za-zء-ي]/.test(askedText) ? contentLanguage(askedText) : contentLanguage(lessonTitle, lessonContent),
      }),
    };
  } catch (error) {
    // The server log is the only place an operator can see why the buddy failed in
    // production. Codes and provider wording only: the key never reaches these messages.
    console.error("[study-buddy] AI call failed", {
      provider: (process.env.AI_PROVIDER ?? "").trim() || "(unset)",
      error: error instanceof AiAnalysisError ? error.message : error instanceof Error ? error.name : "unknown",
      detail: error instanceof AiAnalysisError ? error.detail : undefined,
    });
    outcome = {
      ok: false,
      message: aiErrorMessage(error, locale, m.companion.failed),
    };
  }

  if (!outcome.ok) {
    fail("askError", outcome.message);
    return;
  }

  const { error: insertError } = await supabase.from("companion_messages").insert({
    student_id: user.id,
    lesson_id: targetLessonId,
    assignment_id: targetAssignmentId,
    question: parsed.data.question,
    answer: outcome.run.result.answer,
    refused: outcome.run.result.refused,
    provider: outcome.run.provider,
    model: outcome.run.model,
    context_missing: outcome.run.contextMissing,
  });

  if (insertError) fail("askError", m.companion.notSaved);

  revalidatePath(page.replace(/#.*$/, ""));
  revalidatePath("/student/buddy");
  if (planStep) redirect(`/student/plan/${planStep}#buddy`);
  if (returnToBuddy) redirect("/student/buddy#study-buddy");
  redirect(page);
}
