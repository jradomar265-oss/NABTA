import { CoreActionSignal } from "./signals";

import type { requireActionRole } from "@/lib/auth/action-role";
import { AiAnalysisError, resolveLearningAnalyst } from "@/lib/ai";
import { aiErrorMessage } from "@/lib/ai/error-text";
import { contentLanguage, pickLanguage, type Locale } from "@/lib/ai/language";
import { buildAnalysisFacts, type AnswerRow, type QuestionRow } from "@/lib/learning/analysis";
import { scopeEvidenceToClassroom } from "@/lib/learning/classroom-evidence";
import { contextFromClassroom } from "@/lib/education/context";
import { classHasFeature, notInPlanMessage } from "@/lib/schools/features";
import { loadClassroomStudentNames } from "@/lib/teacher/classroom-students";
import { readAllIn } from "@/lib/supabase/read-all";

/**
 * Computes the facts for one class, then asks the configured analyst to interpret
 * them.
 *
 * The numbers come from `buildAnalysisFacts` over stored answers — never from the
 * model. The model receives those numbers and returns observations that must pass
 * validation, including the rule that thin evidence cannot be presented as a
 * conclusion. Both are stored, side by side, so a report can always be audited.
 */

type CoreSupabase = Awaited<ReturnType<typeof requireActionRole>>["supabase"];
function revalidatePath(_path: string): void { void _path; }
function redirect(url: string): never { throw new CoreActionSignal(url); }

/** Teacher-facing text, in the interface language of the teacher who started the analysis. */
const TEXT = {
  en: {
    lookupFailed: (detail: string) => `The class lookup failed: ${detail}`, // i18n-ignore
    notFound: "That class could not be found. It may belong to another teacher, or it may have been deleted.", // i18n-ignore
    noLessons: "This class has no assigned lessons yet, so there is nothing to analyse.", // i18n-ignore
    noObjectives: "Approve at least one learning objective before analysing this class.", // i18n-ignore
    student: "Student",
    unsafeEvidence: "The evidence could not be safely attributed to this classroom. No analysis was saved.", // i18n-ignore
    failed: "The class could not be analysed. Nothing was saved.", // i18n-ignore
    notSaved: "The analysis ran but could not be saved, so nothing was stored.", // i18n-ignore
  },
  ar: {
    lookupFailed: (detail: string) => `تعذّر البحث عن الفصل: ${detail}`,
    notFound: "تعذّر العثور على هذا الفصل. ربما يتبع معلمًا آخر، أو ربما حُذف.",
    noLessons: "لم تُسنَد أي دروس إلى هذا الفصل بعد، لذلك لا يوجد ما يُحلَّل.",
    noObjectives: "اعتمد هدف تعلّم واحدًا على الأقل قبل تحليل هذا الفصل.",
    student: "طالب",
    unsafeEvidence: "تعذّر التأكد من أن الأدلة تخص هذا الفصل وحده، لذلك لم يُحفظ أي تحليل.",
    failed: "تعذّر تحليل الفصل، ولم يُحفظ شيء.",
    notSaved: "اكتمل التحليل لكن تعذّر حفظه، لذلك لم يُخزَّن شيء.",
  },
};

export async function runLearningAnalysis(args: { supabase: CoreSupabase; user: { id: string }; classroomId: string; locale?: Locale }): Promise<never> {
  if (typeof window !== "undefined") throw new Error("AI action cores are server-only.");
  const { supabase, user, classroomId } = args;
  const locale = args.locale ?? "en";
  const t = pickLanguage(TEXT, locale);
  const fallback = "/teacher";
  const page = `/teacher/classrooms/${classroomId}`;

  const { data: classroom, error: classroomError } = await supabase
    .from("classrooms")
    .select("id, name, grade_level, subject, curriculum")
    .eq("id", classroomId)
    .eq("teacher_id", user.id)
    .maybeSingle();

  // A query error is not the same thing as a missing row. Reporting both as "class not
  // found" is what hid an invalid-uuid bug behind what looked like an RLS problem, so
  // the two paths are now separate and neither is swallowed.
  if (classroomError) {
    console.error("[analysis] classroom lookup failed", {
      message: classroomError.message,
      code: classroomError.code,
      details: classroomError.details,
      hint: classroomError.hint,
      classroomId,
      userId: user.id,
    });
    redirect(`${fallback}?error=${encodeURIComponent(t.lookupFailed(classroomError.message))}`);
  }

  if (!classroom) {
    console.error("[analysis] classroom not found", { classroomId, userId: user.id });
    redirect(
      `${fallback}?error=${encodeURIComponent(t.notFound)}`,
    );
  }

  if (!await classHasFeature(supabase, classroomId, "advanced_ai")) redirect(`${page}?error=${encodeURIComponent(notInPlanMessage(locale))}`);

  const { data: assignmentRows } = await supabase
    .from("lesson_assignments")
    .select("lesson_id, lessons(id, title)")
    .eq("classroom_id", classroomId);

  const lessons = (assignmentRows ?? [])
    .map((row) => firstRow<{ id: string; title: string }>(row.lessons as { id: string; title: string } | { id: string; title: string }[] | null))
    .filter((lesson): lesson is { id: string; title: string } => Boolean(lesson));
  const lessonIds = Array.from(new Set(lessons.map((lesson) => lesson.id)));

  if (lessonIds.length === 0) {
    redirect(`${page}?error=${encodeURIComponent(t.noLessons)}`);
  }

  const { data: objectiveRows } = await supabase
    .from("lesson_objectives")
    .select("id, statement")
    .in("lesson_id", lessonIds)
    .eq("approved", true)
    .order("position", { ascending: true });

  const objectives = ((objectiveRows ?? []) as { id: string; statement: string }[]).map((row) => ({ id: row.id, statement: row.statement }));
  if (objectives.length === 0) {
    redirect(`${page}?error=${encodeURIComponent(t.noObjectives)}`);
  }

  const { data: memberRows } = await supabase
    .from("classroom_memberships")
    .select("student_id")
    .eq("classroom_id", classroomId);
  const classroomNames = await loadClassroomStudentNames(supabase, [classroomId]);
  const nameByStudentId = classroomNames.ok ? classroomNames.byStudentId : new Map<string, string>();
  const students = ((memberRows ?? []) as { student_id: string }[]).map((row) => ({
    id: row.student_id,
    displayName: nameByStudentId.get(row.student_id) ?? t.student,
  }));
  const memberStudentIds = students.map((student) => student.id);

  const { data: assessmentRows } = await supabase
    .from("assessments")
    .select("id, lesson_id")
    .in("lesson_id", lessonIds);
  const assessments = ((assessmentRows ?? []) as { id: string; lesson_id: string }[]).map((row) => ({
    id: row.id,
    lessonId: row.lesson_id,
  }));
  const assessmentIds = assessments.map((assessment) => assessment.id);

  const questions: QuestionRow[] = [];
  let submissions: { id: string; student_id: string }[] = [];
  const answers: AnswerRow[] = [];

  if (assessmentIds.length > 0) {
    const { data: questionRows } = await supabase
      .from("questions")
      .select("id, objective_id, options, prompt")
      .in("assessment_id", assessmentIds);
    for (const row of (questionRows ?? []) as { id: string; objective_id: string | null; options: string[]; prompt: string }[]) {
      questions.push({ id: row.id, objectiveId: row.objective_id, options: row.options ?? [], prompt: row.prompt });
    }

    const { data: submissionRows } = await readAllIn<{ id: string; student_id: string; assessment_id: string }>(assessmentIds, (batch, from, to) =>
      supabase.from("submissions").select("id, student_id, assessment_id").in("assessment_id", batch).order("id").range(from, to));
    const rawSubmissions = ((submissionRows ?? []) as { id: string; student_id: string; assessment_id: string }[]).map((row) => ({
      id: row.id,
      studentId: row.student_id,
      assessmentId: row.assessment_id,
    }));

    // C2: a submission belongs here only when its assessment is attached to a
    // classroom lesson AND its student is a member of this classroom. Shared
    // lessons therefore cannot mix another class's submissions into this snapshot.
    const scopedEvidence = scopeEvidenceToClassroom({
      classroomId,
      lessonIds,
      memberStudentIds,
      assessments,
      submissions: rawSubmissions,
    });
    if (!scopedEvidence.ok) {
      redirect(`${page}?error=${encodeURIComponent(t.unsafeEvidence)}`);
    }
    submissions = scopedEvidence.submissions.map((submission) => ({ id: submission.id, student_id: submission.studentId }));

    if (submissions.length > 0) {
      const { data: answerRows } = await readAllIn<{ submission_id: string; question_id: string; choice_index: number; is_correct: boolean; correct_index: number }>(
        submissions.map((submission) => submission.id),
        (batch, from, to) => supabase.from("student_answers").select("submission_id, question_id, choice_index, is_correct, correct_index").in("submission_id", batch).order("id").range(from, to),
      );

      const studentBySubmission = new Map(submissions.map((submission) => [submission.id, submission.student_id]));
      const questionById = new Map(questions.map((question) => [question.id, question]));

      for (const row of (answerRows ?? []) as {
        submission_id: string;
        question_id: string;
        choice_index: number;
        is_correct: boolean;
        correct_index: number;
      }[]) {
        const question = questionById.get(row.question_id);
        const studentId = studentBySubmission.get(row.submission_id);
        if (!question || !studentId) continue;
        answers.push({
          questionId: row.question_id,
          objectiveId: question.objectiveId,
          choiceIndex: row.choice_index,
          correctIndex: row.correct_index,
          isCorrect: row.is_correct,
          options: question.options,
          studentId,
          submittedAt: new Date().toISOString(),
        });
      }
    }
  }
  const computed = buildAnalysisFacts({
    classroom: { id: classroom.id as string, name: classroom.name as string },
    lessons,
    objectives,
    questions,
    answers,
    students,
  });

  const { analyst } = resolveLearningAnalyst();
  const started = Date.now();

  let outcome: { ok: true; run: Awaited<ReturnType<typeof analyst.analyse>> } | { ok: false; message: string; audit: string; detail?: string };
  try {
    // The analysis is a report on lesson material: it uses the lessons' own language (all the
    // class's lesson titles, objectives and questions together), not the interface language.
    const contentLocale = contentLanguage(
      ...lessons.map((lesson) => lesson.title),
      ...objectives.map((objective) => objective.statement),
      ...questions.map((question) => question.prompt),
    );
    outcome = { ok: true, run: await analyst.analyse(computed, contextFromClassroom(classroom), contentLocale) };
  } catch (error) {
    outcome = {
      ok: false,
      message: aiErrorMessage(error, locale, t.failed),
      // The audit row keeps the original English text; the teacher sees `message`.
      audit: aiErrorMessage(error, "en", TEXT.en.failed),
      detail: error instanceof AiAnalysisError ? error.detail : undefined,
    };
  }

  const { data: runRow } = await supabase
    .from("agent_runs")
    .insert({
      teacher_id: user.id,
      lesson_id: lessonIds[0] ?? null,
      kind: "learning_analysis",
      provider: analyst.id,
      model: analyst.isMock ? "deterministic-rules" : "",
      status: outcome.ok ? "succeeded" : "failed",
      duration_ms: outcome.ok ? outcome.run.durationMs : Date.now() - started,
      input_chars: JSON.stringify(computed).length,
      objective_count: outcome.ok ? outcome.run.observations.observations.length : 0,
      repaired: outcome.ok ? outcome.run.repaired : false,
      error_message: outcome.ok ? null : `${outcome.audit}${outcome.detail ? ` (${outcome.detail})` : ""}`.slice(0, 400),
    })
    .select("id")
    .single();

  if (!outcome.ok) {
    // Which rule the reply broke (field path and rule only): without it a failure cannot be diagnosed.
    console.error("[analysis] AI reply rejected", { classroomId, detail: outcome.detail ?? null });
    revalidatePath(page);
    redirect(`${page}?error=${encodeURIComponent(outcome.message)}`);
  }

  const { error: insertError } = await supabase.from("learning_analyses").insert({
    teacher_id: user.id,
    classroom_id: classroomId,
    lesson_id: lessonIds[0] ?? null,
    provider: outcome.run.provider,
    model: outcome.run.model,
    agent_run_id: runRow?.id ?? null,
    evidence_snapshot: computed,
    observations: outcome.run.observations,
    insufficient_evidence: outcome.run.observations.insufficientEvidence,
  });

  if (insertError) {
    redirect(`${page}?error=${encodeURIComponent(t.notSaved)}`);
  }

  revalidatePath(page);
  redirect(`${page}?notice=analysis-saved`);
}

/** Supabase embeds arrive as an object or a one-element array; normalise. */
function firstRow<T>(value: T | T[] | null): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value;
}
