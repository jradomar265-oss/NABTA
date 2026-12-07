import { CoreActionSignal } from "./signals";

import type { requireActionRole } from "@/lib/auth/action-role";
import { AiAnalysisError, parseLessonContext, resolveChallengeGenerator } from "@/lib/ai";
import { aiErrorMessage } from "@/lib/ai/error-text";
import { contentLanguage, pickLanguage, type Locale } from "@/lib/ai/language";
import type { ChallengeLessonContext } from "@/lib/ai/challenge";
import { missingObjectiveIds } from "@/lib/ai/challenge";
import { loadTrustedDifficultyMix } from "./difficulty-context";
import { contextFromClassroom } from "@/lib/education/context";
import {
  regenerationBlockReason,
  type AssessmentRegenerationState,
} from "@/lib/learning/assessment-protection";

type AssessmentActionClient = Awaited<ReturnType<typeof requireActionRole>>["supabase"];

async function countAssessmentSubmissions(
  supabase: AssessmentActionClient,
  assessmentId: string,
): Promise<number | null> {
  const { count, error } = await supabase
    .from("submissions")
    .select("id", { count: "exact", head: true })
    .eq("assessment_id", assessmentId);
  if (error) return null;
  return count ?? 0;
}

/**
 * Reads the safety state used to decide whether regeneration may replace the
 * existing challenge assessment. RLS restricts all reads to the owning teacher.
 */
async function loadRegenerationState(
  supabase: AssessmentActionClient,
  lessonId: string,
  teacherId: string,
): Promise<AssessmentRegenerationState> {
  const { data: assessment, error } = await supabase
    .from("assessments")
    .select("id, status")
    .eq("lesson_id", lessonId)
    .eq("teacher_id", teacherId)
    .eq("kind", "challenge")
    .maybeSingle();
  if (error) return { assessmentId: null, status: null, submissionCount: null, verified: false };
  if (!assessment) return { assessmentId: null, status: null, submissionCount: 0, verified: true };

  const submissionCount = await countAssessmentSubmissions(supabase, assessment.id);
  return {
    assessmentId: assessment.id,
    status: assessment.status,
    submissionCount,
    verified: submissionCount !== null,
  };
}


/** Only relative /teacher paths may be used as a redirect target. */

function teacherError(returnTo: string, message: string, detail?: string): never {
  const query = new URLSearchParams({ error: message });
  if (detail) query.set("detail", detail.slice(0, 180));
  redirect(`${returnTo}?${query.toString()}`);
}

function teacherNotice(returnTo: string, notice: string): never {
  redirect(`${returnTo}?notice=${notice}`);
}

/**
 * Generates challenges from the lesson plus its *approved* objectives.
 *
 * Questions are stored without any correctness flag; the answer key goes to
 * `answer_keys`, which students cannot read. Regenerating replaces questions and
 * always returns the assessment to draft.
 */

type CoreSupabase = Awaited<ReturnType<typeof requireActionRole>>["supabase"];
function revalidatePath(_path: string): void { void _path; }
function redirect(url: string): never { throw new CoreActionSignal(url); }

/** Teacher-facing text, in the interface language of the teacher who asked. */
const TEXT = {
  en: {
    lessonNotFound: "That lesson could not be found.", // i18n-ignore
    noObjectives: "Approve at least one learning objective before generating challenges.", // i18n-ignore
    tooManyObjectives: (count: number) =>
      `This lesson has ${count} approved objectives, but a challenge can cover at most 8. Merge or unapprove objectives before generating, so every objective can be covered.`, // i18n-ignore
    chooseClassroom: "Choose the classroom whose analysis should guide this difficulty mix.", // i18n-ignore
    failed: "Challenges could not be generated. Nothing was saved.", // i18n-ignore
    missingObjectives: (count: number) =>
      `The generated challenge did not include a question for ${count} approved objective${count === 1 ? "" : "s"}. Nothing was saved; try again or approve fewer objectives.`,
    changed: "This challenge changed while it was being generated (it may have been approved or published). Nothing was replaced; reload and try again.", // i18n-ignore
    attemptsAppeared: "Student attempts appeared while the challenge was being generated. Nothing was replaced; reload and try again.", // i18n-ignore
    notCreated: "The challenge set could not be created. Please try again.", // i18n-ignore
    notReplaced: "Previous questions could not be replaced. Please try again.", // i18n-ignore
    questionsNotSaved: "The questions could not be saved. Please try again.", // i18n-ignore
    keyNotSaved: "The answer key could not be saved. Nothing was published.", // i18n-ignore
    challengeTitle: (lesson: string) => `${lesson} — challenge`, // i18n-ignore
  },
  ar: {
    lessonNotFound: "تعذّر العثور على هذا الدرس.",
    noObjectives: "اعتمد هدف تعلّم واحدًا على الأقل قبل إنشاء التحديات.",
    tooManyObjectives: (count: number) =>
      `عدد الأهداف المعتمدة لهذا الدرس ${count}، لكن التحدي يغطي 8 أهداف على الأكثر. ادمج بعض الأهداف أو ألغِ اعتمادها قبل الإنشاء، حتى يُغطّى كل هدف.`,
    chooseClassroom: "اختر الفصل الذي يوجّه تحليلُه مزيجَ الصعوبة هذا.",
    failed: "تعذّر إنشاء التحديات، ولم يُحفظ شيء.",
    missingObjectives: (count: number) =>
      `لم يتضمّن التحدي المُنشأ سؤالًا لبعض الأهداف المعتمدة (عددها: ${count}). لم يُحفظ شيء؛ حاول مرة أخرى أو اعتمد أهدافًا أقل.`,
    changed: "تغيّر هذا التحدي في أثناء إنشائه (ربما اعتُمد أو نُشر). لم يُستبدل شيء؛ أعد تحميل الصفحة وحاول مرة أخرى.",
    attemptsAppeared: "ظهرت محاولات للطلاب في أثناء إنشاء التحدي. لم يُستبدل شيء؛ أعد تحميل الصفحة وحاول مرة أخرى.",
    notCreated: "تعذّر إنشاء مجموعة التحدي. حاول مرة أخرى.",
    notReplaced: "تعذّر استبدال الأسئلة السابقة. حاول مرة أخرى.",
    questionsNotSaved: "تعذّر حفظ الأسئلة. حاول مرة أخرى.",
    keyNotSaved: "تعذّر حفظ مفتاح الإجابة، ولم يُنشر شيء.",
    challengeTitle: (lesson: string) => `${lesson} — تحدٍّ`,
  },
};

export async function runChallengeGeneration(args: {
  supabase: CoreSupabase;
  user: { id: string };
  lessonId: string;
  returnTo: string;
  difficultyClassroomId?: string;
  confirmDifficulty?: boolean;
  /** Interface language of the teacher, for messages. Questions follow the lesson's own language. Defaults to English. */
  locale?: Locale;
}): Promise<never> {
  if (typeof window !== "undefined") throw new Error("AI action cores are server-only.");
  const { supabase, user, lessonId, returnTo, difficultyClassroomId, confirmDifficulty } = args;
  const locale = args.locale ?? "en";
  const t = pickLanguage(TEXT, locale);

  const { data: lesson } = await supabase
    .from("lessons")
    .select("id, title, content")
    .eq("id", lessonId)
    .eq("teacher_id", user.id)
    .maybeSingle();
  if (!lesson) teacherError(returnTo, t.lessonNotFound);

  const { data: objectiveRows } = await supabase
    .from("lesson_objectives")
    .select("id, statement, skills, approved")
    .eq("lesson_id", lesson.id)
    .eq("teacher_id", user.id)
    .eq("approved", true)
    .order("position", { ascending: true });

  const objectives = (objectiveRows ?? []) as { id: string; statement: string; skills: string[] | null }[];
  // Questions and the challenge title are lesson material: they use the lesson's own language.
  const contentLocale = contentLanguage(lesson.title as string, lesson.content as string | null, ...objectives.map((objective) => objective.statement));
  if (objectives.length === 0) {
    teacherError(returnTo, t.noObjectives);
  }
  if (objectives.length > 8) {
    teacherError(returnTo, t.tooManyObjectives(objectives.length));
  }
  // The challenge is the class's diagnostic: 3 questions per objective (owner decision,
  // 2026-12-05), so each student's mastery of each objective rests on 3 answers.
  const QUESTIONS_PER_OBJECTIVE = 3;
  const requiredQuestionCount = objectives.length * QUESTIONS_PER_OBJECTIVE;

  // Safety gate BEFORE any AI spend or mutation: an approved/published assessment
  // or one with student submissions must never be overwritten by regeneration.
  const regenerationBefore = await loadRegenerationState(supabase, lesson.id, user.id);
  const earlyBlock = regenerationBlockReason(regenerationBefore);
  if (earlyBlock) teacherError(returnTo, earlyBlock);

  // Optional teacher-confirmed difficulty adaptation. Evidence and recommendation
  // are loaded from the trusted analysis snapshot; the form only supplies the
  // classroom id and an explicit confirmation flag.
  let difficultyMix: { easy: number; medium: number; hard: number } | undefined;
  if (confirmDifficulty) {
    if (!difficultyClassroomId) {
      teacherError(returnTo, t.chooseClassroom);
    }
    const trusted = await loadTrustedDifficultyMix({
      supabase,
      userId: user.id,
      classroomId: difficultyClassroomId,
      lessonId: lesson.id,
      questionCount: requiredQuestionCount,
      locale,
    });
    if (!trusted.ok) teacherError(returnTo, trusted.message);
    difficultyMix = trusted.mix;
  }
  // Optional grounding: the latest teacher-approved private lesson context for this
  // lesson. The user-scoped client + RLS restrict this to the owning teacher, and the
  // explicit filters keep the status/ownership checks server-side. Invalid or legacy
  // context is ignored so generation falls back to the current behaviour.
  const { data: contextRow } = await supabase
    .from("lesson_contexts")
    .select("id, version, status, context")
    .eq("lesson_id", lesson.id)
    .eq("teacher_id", user.id)
    .eq("status", "approved")
    .order("version", { ascending: false })
    .limit(1)
    .maybeSingle();
  let lessonContext: ChallengeLessonContext | null = null;
  const contextValue = (contextRow as { context?: unknown } | null)?.context;
  if (contextValue !== undefined && contextValue !== null) {
    const parsed = parseLessonContext(contextValue);
    if (parsed.ok) {
      lessonContext = {
        overview: parsed.value.overview,
        concepts: parsed.value.concepts,
        facts: parsed.value.facts,
        misconceptions: parsed.value.misconceptions,
        assessableConcepts: parsed.value.assessableConcepts,
      };
    }
  }

  // A lesson may be assigned to several classes; use the first assignment to infer
  // the grade and subject. Absent context means neutral wording, never Grade 6.
  const { data: assignment } = await supabase
    .from("lesson_assignments")
    .select("classroom_id, classrooms(grade_level, subject, curriculum)")
    .eq("lesson_id", lesson.id)
    .limit(1)
    .maybeSingle();
  const classroomRow = assignment ? (Array.isArray(assignment.classrooms) ? assignment.classrooms[0] : assignment.classrooms) : null;
  const context = contextFromClassroom(classroomRow as { grade_level?: number | null; subject?: string | null; curriculum?: string | null } | null);

  const { generator } = resolveChallengeGenerator();
  const started = Date.now();

  let outcome: { ok: true; run: Awaited<ReturnType<typeof generator.generate>> } | { ok: false; message: string; audit: string; detail?: string };
  try {
    const run = await generator.generate({
      title: lesson.title,
      content: lesson.content ?? "",
      context,
      lessonContext,
      locale: contentLocale,
      requirements: { questionCount: requiredQuestionCount, perObjective: QUESTIONS_PER_OBJECTIVE, ...(difficultyMix ? { difficultyMix } : {}) },
      objectives: objectives.map((objective) => ({ id: objective.id, statement: objective.statement, skills: objective.skills ?? [] })),
    });
    outcome = { ok: true, run };
  } catch (error) {
    outcome = {
      ok: false,
      message: aiErrorMessage(error, locale, t.failed),
      // The audit row keeps the original English text; the teacher sees `message`.
      audit: aiErrorMessage(error, "en", TEXT.en.failed),
      detail: error instanceof AiAnalysisError ? error.detail : undefined,
    };
  }

  if (!outcome.ok) {
    await supabase.from("agent_runs").insert({
      teacher_id: user.id,
      lesson_id: lesson.id,
      kind: "challenge_generation",
      provider: generator.id,
      model: generator.isMock ? "deterministic-templates" : "",
      status: "failed",
      duration_ms: Date.now() - started,
      input_chars: (lesson.content ?? "").length,
      objective_count: 0,
      error_message: outcome.audit.slice(0, 400),
    });
    revalidatePath("/teacher");
    teacherError(returnTo, outcome.message, outcome.detail);
  }

  const run = outcome.run;

  // Re-check after the AI call: the assessment may have been approved/published or
  // attempted while generation was running. Checks happen before any audit/mutation.
  const regenerationAfter = await loadRegenerationState(supabase, lesson.id, user.id);
  const lateBlock = regenerationBlockReason(regenerationAfter);
  if (lateBlock) teacherError(returnTo, lateBlock);

  // Final coverage guard BEFORE the success audit or any assessment/question write.
  const missingObjectives = missingObjectiveIds(
    run.challenge.questions,
    objectives.map((objective) => objective.id),
  );
  if (missingObjectives.length > 0) {
    teacherError(returnTo, t.missingObjectives(missingObjectives.length));
  }

  const { data: runRow } = await supabase
    .from("agent_runs")
    .insert({
      teacher_id: user.id,
      lesson_id: lesson.id,
      kind: "challenge_generation",
      provider: run.provider,
      model: run.model,
      status: "succeeded",
      duration_ms: run.durationMs,
      input_chars: (lesson.content ?? "").length,
      objective_count: run.challenge.questions.length,
      repaired: run.repaired,
    })
    .select("id")
    .single();

  // One assessment per lesson. For an existing draft we update conditionally on
  // status='draft' so an approval/publish that raced the generation cannot be
  // silently overwritten. First-time generation uses the existing unique upsert.
  let assessment: { id: string } | null = null;
  if (regenerationBefore.assessmentId) {
    const { data: updated, error: updateError } = await supabase
      .from("assessments")
      .update({
        title: pickLanguage(TEXT, contentLocale).challengeTitle(lesson.title as string),
        kind: "challenge" as const,
        status: "draft",
        approved_at: null,
        published_at: null,
        agent_run_id: runRow?.id ?? null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", regenerationBefore.assessmentId)
      .eq("teacher_id", user.id)
      .eq("status", "draft")
      .select("id")
      .maybeSingle();
    if (updateError || !updated) {
      teacherError(returnTo, t.changed);
    }
    assessment = updated as { id: string };

    // Final practical guard immediately before destructive replacement: a student
    // attempt may have appeared while generation/the status update was running.
    const attemptsNow = await countAssessmentSubmissions(supabase, assessment.id);
    if (attemptsNow === null || attemptsNow > 0) {
      teacherError(returnTo, t.attemptsAppeared);
    }
  } else {
    // No challenge exists for this lesson (checked above), so this is a plain insert. The
    // database allows one challenge per lesson (partial unique index, migration 021): a
    // challenge created meanwhile makes this insert fail rather than overwrite it.
    const { data: created, error: assessmentError } = await supabase
      .from("assessments")
      .insert({
        lesson_id: lesson.id,
        teacher_id: user.id,
        title: pickLanguage(TEXT, contentLocale).challengeTitle(lesson.title as string),
        kind: "challenge" as const,
        status: "draft",
        approved_at: null,
        published_at: null,
        agent_run_id: runRow?.id ?? null,
        updated_at: new Date().toISOString(),
      })
      .select("id")
      .single();
    if (assessmentError || !created) teacherError(returnTo, t.notCreated);
    assessment = created as { id: string };
  }

  const { error: clearError } = await supabase.from("questions").delete().eq("assessment_id", assessment.id);
  if (clearError) teacherError(returnTo, t.notReplaced);

  for (const [index, question] of run.challenge.questions.entries()) {
    const { data: inserted, error: questionError } = await supabase
      .from("questions")
      .insert({
        assessment_id: assessment.id,
        position: index,
        kind: question.kind,
        prompt: question.prompt,
        options: question.options,
        objective_id: question.objectiveId,
        difficulty: question.difficulty,
      })
      .select("id")
      .single();

    if (questionError || !inserted) teacherError(returnTo, t.questionsNotSaved);

    const { error: keyError } = await supabase.from("answer_keys").insert({
      question_id: inserted.id,
      correct_index: question.correctIndex,
      explanation: question.explanation,
      option_misconceptions: question.misconceptions?.length === question.options.length ? question.misconceptions : null,
    });
    if (keyError) teacherError(returnTo, t.keyNotSaved);
  }

  revalidatePath("/teacher");
  teacherNotice(returnTo, "challenges-generated");
}

