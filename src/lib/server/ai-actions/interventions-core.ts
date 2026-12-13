import { CoreActionSignal } from "./signals";

import type { requireActionRole } from "@/lib/auth/action-role";
import { resolveChallengeGenerator, type ChallengeGenerator } from "@/lib/ai";
import { aiErrorMessage } from "@/lib/ai/error-text";
import { contentLanguage, pickLanguage, type Locale } from "@/lib/ai/language";
import type { ChallengeRequirements } from "@/lib/ai/challenge";
import { contextFromClassroom } from "@/lib/education/context";
import { classHasFeature, notInPlanMessage } from "@/lib/schools/features";
import { checkComparability } from "@/lib/learning/comparability";
import { buildInterventionPlan, planRevision } from "@/lib/learning/intervention-plan";

function back(classroomId: string, kind: "error" | "notice", message: string): never {
  redirect(`/teacher/classrooms/${classroomId}?${kind}=${encodeURIComponent(message)}`);
}

/**
 * Creates a draft intervention owned by one approved objective. The intervention
 * is created first, then its practice and follow-up assessments are created with
 * an explicit intervention_id. No other intervention's activities are overwritten.
 * Nothing is visible to students: intervention=draft, both assessments=draft.
 */
type CoreSupabase = Awaited<ReturnType<typeof requireActionRole>>["supabase"];
function redirect(url: string): never { throw new CoreActionSignal(url); }

/**
 * Teacher-facing text and the titles stored with the draft, in the interface language of
 * the teacher who asked. Objective statements and lesson titles are inserted as written.
 */
const TEXT = {
  en: {
    created: "Draft intervention created. Review and approve it before assigning; students cannot see it yet.", // i18n-ignore
    classNotFound: "That class could not be found.", // i18n-ignore
    lessonNotFound: "That lesson could not be found.", // i18n-ignore
    objectiveNotApproved: "That objective is not approved, so it cannot be the target of an intervention.", // i18n-ignore
    chooseStudent: "Choose a student for a student-scoped intervention.", // i18n-ignore
    notMember: "That student is not a member of this class.", // i18n-ignore
    generationFailed: "The practice could not be generated. Nothing was saved.", // i18n-ignore
    followUpDiffers: (detail: string) => `The follow-up differs from the first check. ${detail}`, // i18n-ignore
    rationale: (statement: string) =>
      `Target objective: ${statement}. This intervention was proposed from available class evidence; it is teacher-reviewed before students can see it.`, // i18n-ignore
    title: (statement: string) => `Practice: ${statement}`,
    notCreated: "The intervention could not be created. Nothing was assigned.", // i18n-ignore
    overLimits: "Your school is above its plan, so new work in school classes is paused. A school owner or admin can fix this on the school overview.", // i18n-ignore
    activityNotCreated: (kind: "practice" | "follow_up") => `The ${kind.replace("_", "-")} activity could not be created. Nothing was assigned.`,
    questionsNotSaved: "The practice questions could not be saved. Nothing was assigned.", // i18n-ignore
    keysNotSaved: "The answer keys could not be saved. Nothing was assigned.", // i18n-ignore
    notLinked: "The intervention activities were created but could not be linked. Nothing was assigned.", // i18n-ignore
    practiceTitle: (lesson: string) => `${lesson} — targeted practice`,
    followUpTitle: (lesson: string) => `${lesson} — follow-up check`,
  },
  ar: {
    created: "أُنشئت مسودة التدخّل العلاجي. راجعها واعتمدها قبل إسنادها؛ لا يستطيع الطلاب رؤيتها بعد.",
    classNotFound: "تعذّر العثور على هذا الفصل.",
    lessonNotFound: "تعذّر العثور على هذا الدرس.",
    objectiveNotApproved: "هذا الهدف غير معتمد، لذلك لا يمكن أن يكون هدفًا لتدخّل علاجي.",
    chooseStudent: "اختر طالبًا للتدخّل العلاجي الخاص بطالب واحد.",
    notMember: "هذا الطالب ليس عضوًا في هذا الفصل.",
    generationFailed: "تعذّر إنشاء التدريب، ولم يُحفظ شيء.",
    followUpDiffers: (detail: string) => `يختلف تحقق المتابعة عن التحقق الأول. ${detail}`,
    rationale: (statement: string) =>
      `الهدف المستهدف: ${statement}. اقتُرح هذا التدخّل العلاجي بناءً على أدلة الفصل المتاحة، ويراجعه المعلم قبل أن يراه الطلاب.`,
    title: (statement: string) => `تدريب: ${statement}`,
    notCreated: "تعذّر إنشاء التدخّل العلاجي، ولم يُسنَد شيء.",
    overLimits: "تجاوزت مدرستك حدود باقتها، لذا أُوقف بدء أي عمل جديد في فصول المدرسة. يستطيع مالك المدرسة أو مديرها معالجة ذلك من صفحة النظرة العامة للمدرسة.",
    activityNotCreated: (kind: "practice" | "follow_up") =>
      kind === "practice" ? "تعذّر إنشاء نشاط التدريب، ولم يُسنَد شيء." : "تعذّر إنشاء نشاط تحقق المتابعة، ولم يُسنَد شيء.",
    questionsNotSaved: "تعذّر حفظ أسئلة التدريب، ولم يُسنَد شيء.",
    keysNotSaved: "تعذّر حفظ مفاتيح الإجابة، ولم يُسنَد شيء.",
    notLinked: "أُنشئت أنشطة التدخّل العلاجي لكن تعذّر ربطها به، ولم يُسنَد شيء.",
    practiceTitle: (lesson: string) => `${lesson} — تدريب موجّه`,
    followUpTitle: (lesson: string) => `${lesson} — تحقق متابعة`,
  },
};

function asStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

type DraftArgs = {
  supabase: CoreSupabase;
  user: { id: string };
  classroomId: string;
  lessonId: string;
  objectiveId: string;
  scope?: "class" | "student";
  studentId?: string | null;
  /** Set by the follow-up agent: what the class results showed, and its own budgeted generator. */
  evidence?: { studentsWithAnswers: number; attempts: number; studentsAttempted: number; rationale: string; focus?: string };
  generator?: ChallengeGenerator;
  /** Interface language of the teacher; questions, titles and messages follow it. Defaults to English. */
  locale?: Locale;
};

export async function runInterventionCreation(args: DraftArgs): Promise<never> {
  await createInterventionDraft(args);
  back(args.classroomId, "notice", pickLanguage(TEXT, args.locale).created);
}

/** Creates the draft and returns its id. Every refusal is thrown as a CoreActionSignal. */
export async function createInterventionDraft(args: DraftArgs): Promise<string> {
  if (typeof window !== "undefined") throw new Error("AI action cores are server-only.");
  const { supabase, user, classroomId, lessonId, objectiveId } = args;
  const locale = args.locale ?? "en";
  const t = pickLanguage(TEXT, locale);
  const scope = args.scope === "student" ? "student" : "class";
  const studentId = scope === "student" ? args.studentId ?? null : null;

  const { data: classroom } = await supabase
    .from("classrooms")
    .select("id, name, grade_level, subject, curriculum")
    .eq("id", classroomId)
    .eq("teacher_id", user.id)
    .maybeSingle();
  if (!classroom) back(classroomId, "error", t.classNotFound);
  if (!await classHasFeature(supabase, classroomId, "interventions")) back(classroomId, "error", notInPlanMessage(locale));
  const { data: schoolOf } = await supabase.from("classrooms").select("school_id").eq("id", classroomId).maybeSingle();
  if (schoolOf?.school_id) {
    const { data: restricted } = await supabase.rpc("my_school_restrictions");
    if (((restricted ?? []) as { school_id: string }[]).some((row) => row.school_id === schoolOf.school_id)) {
      back(classroomId, "error", t.overLimits);
    }
  }

  const { data: lesson } = await supabase
    .from("lessons")
    .select("id, title, content")
    .eq("id", lessonId)
    .eq("teacher_id", user.id)
    .maybeSingle();
  if (!lesson) back(classroomId, "error", t.lessonNotFound);

  const { data: objective } = await supabase
    .from("lesson_objectives")
    .select("id, statement, skills")
    .eq("id", objectiveId)
    .eq("lesson_id", lessonId)
    .eq("teacher_id", user.id)
    .eq("approved", true)
    .maybeSingle();
  if (!objective) back(classroomId, "error", t.objectiveNotApproved);

  if (scope === "student") {
    if (!studentId) back(classroomId, "error", t.chooseStudent);
    const { data: member } = await supabase
      .from("classroom_memberships")
      .select("student_id")
      .eq("classroom_id", classroomId)
      .eq("student_id", studentId)
      .maybeSingle();
    if (!member) back(classroomId, "error", t.notMember);
  }

  const { data: analysis } = await supabase
    .from("learning_analyses")
    .select("id, insufficient_evidence, observations")
    // One analysis covers the whole class, so it is found by class, not by the lesson it was stamped with.
    .eq("classroom_id", classroomId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const observations = (analysis?.observations ?? {}) as { limitations?: unknown };
  const limitations = asStringArray(observations.limitations);

  // Questions, titles and the rationale are lesson material and are stored with the record:
  // they use the lesson's own language. Refusals and notices (`t`) follow the interface.
  const contentLocale = contentLanguage(lesson.title as string, lesson.content as string | null, objective.statement as string);
  const c = pickLanguage(TEXT, contentLocale);
  const generator = args.generator ?? resolveChallengeGenerator().generator;
  const objectives = [{
    id: objective.id as string,
    statement: objective.statement as string,
    skills: (objective.skills as string[] | null) ?? [],
  }];

  async function generate(requirements?: ChallengeRequirements) {
    try {
      const run = await generator.generate({
        title: lesson!.title as string,
        content: lesson!.content as string,
        objectives,
        context: contextFromClassroom(classroom),
        requirements,
        locale: contentLocale,
      });
      return { questions: run.challenge.questions, provider: run.provider, model: run.model, durationMs: run.durationMs };
    } catch (error) {
      back(classroomId, "error", aiErrorMessage(error, locale, t.generationFailed));
    }
  }

  // The follow-up is later compared with the first check on this objective, so it copies that check's shape.
  const { data: firstCheck } = await supabase
    .from("questions")
    .select("id, prompt, kind, difficulty, assessments!inner(lesson_id, kind)")
    .eq("objective_id", objective.id)
    .eq("assessments.lesson_id", lesson.id)
    .eq("assessments.kind", "challenge");
  const firstQuestions = ((firstCheck ?? []) as { id: string; prompt: string; kind: "multiple_choice" | "true_false"; difficulty: string | null }[]);
  const firstPrompts = firstQuestions.map((question) => question.prompt);

  const practice = await generate({ questionCount: 4, avoidPrompts: firstPrompts, focus: args.evidence?.focus });
  const practiceMix: Record<string, number> = {};
  for (const question of practice.questions) practiceMix[question.difficulty] = (practiceMix[question.difficulty] ?? 0) + 1;

  const count = <K extends string>(values: K[]) => values.reduce((mix, value) => ({ ...mix, [value]: (mix[value] ?? 0) + 1 }), {} as Partial<Record<K, number>>);
  const firstDifficulties = firstQuestions.map((question) => question.difficulty).filter((level): level is "easy" | "medium" | "hard" => Boolean(level));
  const followUp = await generate({
    questionCount: firstQuestions.length || practice.questions.length,
    difficultyMix: firstQuestions.length === 0 ? practiceMix : firstDifficulties.length === firstQuestions.length ? count(firstDifficulties) : undefined,
    kindMix: firstQuestions.length ? count(firstQuestions.map((question) => question.kind)) : undefined,
    avoidPrompts: [...firstPrompts, ...practice.questions.map((question) => question.prompt)],
  });
  const match = checkComparability(
    firstQuestions.map((question) => ({ ...question, objectiveId: objective.id as string })),
    followUp.questions.map((question, index) => ({ ...question, id: String(index) })),
  );
  if (!match.comparable) limitations.unshift(...match.mismatches.map((mismatch) => c.followUpDiffers(mismatch.detail)));
  const followUpMix: Record<string, number> = {};
  for (const question of followUp.questions) followUpMix[question.difficulty] = (followUpMix[question.difficulty] ?? 0) + 1;

  const { data: runRow } = await supabase
    .from("agent_runs")
    .insert({
      teacher_id: user.id,
      lesson_id: lesson.id,
      kind: "intervention_generation",
      provider: practice.provider,
      model: practice.model,
      status: "succeeded",
      duration_ms: practice.durationMs + followUp.durationMs,
      input_chars: (lesson.content ?? "").length,
      objective_count: practice.questions.length + followUp.questions.length,
      repaired: false,
    })
    .select("id")
    .single();

  const rationale = args.evidence?.rationale ?? c.rationale(objective.statement as string);
  const plan = buildInterventionPlan({
    classroomId,
    lessonId: lesson.id as string,
    objectiveId: objective.id as string,
    objectiveStatement: objective.statement as string,
    scope,
    studentId,
    analysisId: (analysis?.id as string | undefined) ?? null,
    classStudentsWithAnswers: args.evidence?.studentsWithAnswers ?? 0,
    objectiveAttempts: args.evidence?.attempts ?? 0,
    objectiveStudentsAttempted: args.evidence?.studentsAttempted ?? 0,
    insufficientEvidence: args.evidence ? false : analysis ? Boolean(analysis.insufficient_evidence) : true,
    limitations,
    practiceQuestionCount: practice.questions.length,
    practiceDifficultyMix: practiceMix,
    followUpQuestionCount: followUp.questions.length,
    followUpDifficultyMix: followUpMix,
    rationale,
  });

  const { data: intervention, error: interventionError } = await supabase
    .from("interventions")
    .insert({
      teacher_id: user.id,
      classroom_id: classroomId,
      lesson_id: lesson.id,
      objective_id: objective.id,
      title: c.title((objective.statement as string).slice(0, 120)),
      rationale,
      status: "draft",
      scope,
      student_id: studentId,
      plan,
      agent_run_id: runRow?.id ?? null,
    })
    .select("id")
    .single();
  if (interventionError || !intervention) back(classroomId, "error", t.notCreated);
  const interventionId = intervention.id as string;
  // Removes the half-written practice: its activities (questions and keys go with them), then the row.
  // Without this a failed write left a draft that blocked the objective and could not be assigned.
  async function undo(message: string): Promise<never> {
    await supabase.from("assessments").delete().eq("intervention_id", interventionId);
    await supabase.from("interventions").delete().eq("id", interventionId).eq("status", "draft");
    back(classroomId, "error", message);
  }

  async function writeAssessment(kind: "practice" | "follow_up", title: string, items: typeof practice.questions): Promise<string> {
    const { data: assessment, error } = await supabase
      .from("assessments")
      .insert({
        lesson_id: lesson!.id,
        teacher_id: user!.id,
        intervention_id: interventionId,
        title,
        kind,
        status: "draft",
        approved_at: null,
        published_at: null,
        agent_run_id: runRow?.id ?? null,
        updated_at: new Date().toISOString(),
      })
      .select("id")
      .single();
    if (error || !assessment) return undo(t.activityNotCreated(kind));

    for (const [index, question] of items.entries()) {
      const { data: inserted, error: questionError } = await supabase
        .from("questions")
        .insert({
          assessment_id: assessment.id,
          position: index,
          kind: question.kind,
          prompt: question.prompt,
          options: question.options,
          objective_id: objective!.id,
          difficulty: question.difficulty,
        })
        .select("id")
        .single();
      if (questionError || !inserted) return undo(t.questionsNotSaved);

      const { error: keyError } = await supabase.from("answer_keys").insert({
        question_id: inserted.id,
        correct_index: question.correctIndex,
        explanation: question.explanation,
      });
      if (keyError) return undo(t.keysNotSaved);
    }

    return assessment.id as string;
  }

  const practiceId = await writeAssessment("practice", c.practiceTitle(lesson.title as string), practice.questions);
  const followUpId = await writeAssessment("follow_up", c.followUpTitle(lesson.title as string), followUp.questions);

  const { error: linkError } = await supabase
    .from("interventions")
    .update({
      practice_assessment_id: practiceId,
      follow_up_assessment_id: followUpId,
      reviewed_revision: planRevision(plan),
    })
    .eq("id", intervention.id);
  if (linkError) await undo(t.notLinked);

  return interventionId;
}
