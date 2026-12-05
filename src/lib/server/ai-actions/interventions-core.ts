import { CoreActionSignal } from "./signals";

import type { requireActionRole } from "@/lib/auth/action-role";
import { AiAnalysisError, resolveChallengeGenerator, type ChallengeGenerator } from "@/lib/ai";
import type { ChallengeRequirements } from "@/lib/ai/challenge";
import { contextFromClassroom } from "@/lib/education/context";
import { classHasFeature, NOT_IN_PLAN } from "@/lib/schools/features";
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
};

export async function runInterventionCreation(args: DraftArgs): Promise<never> {
  await createInterventionDraft(args);
  back(args.classroomId, "notice", "Draft intervention created. Review and approve it before assigning; students cannot see it yet.");
}

/** Creates the draft and returns its id. Every refusal is thrown as a CoreActionSignal. */
export async function createInterventionDraft(args: DraftArgs): Promise<string> {
  if (typeof window !== "undefined") throw new Error("AI action cores are server-only.");
  const { supabase, user, classroomId, lessonId, objectiveId } = args;
  const scope = args.scope === "student" ? "student" : "class";
  const studentId = scope === "student" ? args.studentId ?? null : null;

  const { data: classroom } = await supabase
    .from("classrooms")
    .select("id, name, grade_level, subject, curriculum")
    .eq("id", classroomId)
    .eq("teacher_id", user.id)
    .maybeSingle();
  if (!classroom) back(classroomId, "error", "That class could not be found.");
  if (!await classHasFeature(supabase, classroomId, "interventions")) back(classroomId, "error", NOT_IN_PLAN);

  const { data: lesson } = await supabase
    .from("lessons")
    .select("id, title, content")
    .eq("id", lessonId)
    .eq("teacher_id", user.id)
    .maybeSingle();
  if (!lesson) back(classroomId, "error", "That lesson could not be found.");

  const { data: objective } = await supabase
    .from("lesson_objectives")
    .select("id, statement, skills")
    .eq("id", objectiveId)
    .eq("teacher_id", user.id)
    .eq("approved", true)
    .maybeSingle();
  if (!objective) back(classroomId, "error", "That objective is not approved, so it cannot be the target of an intervention.");

  if (scope === "student") {
    if (!studentId) back(classroomId, "error", "Choose a student for a student-scoped intervention.");
    const { data: member } = await supabase
      .from("classroom_memberships")
      .select("student_id")
      .eq("classroom_id", classroomId)
      .eq("student_id", studentId)
      .maybeSingle();
    if (!member) back(classroomId, "error", "That student is not a member of this class.");
  }

  const { data: analysis } = await supabase
    .from("learning_analyses")
    .select("id, insufficient_evidence, observations")
    .eq("classroom_id", classroomId)
    .eq("lesson_id", lessonId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const observations = (analysis?.observations ?? {}) as { limitations?: unknown };
  const limitations = asStringArray(observations.limitations);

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
      });
      return { questions: run.challenge.questions, provider: run.provider, model: run.model, durationMs: run.durationMs };
    } catch (error) {
      const message = error instanceof AiAnalysisError ? error.message : "The practice could not be generated. Nothing was saved.";
      back(classroomId, "error", message);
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
  if (!match.comparable) limitations.unshift(...match.mismatches.map((mismatch) => `The follow-up differs from the first check. ${mismatch.detail}`));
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

  const rationale = args.evidence?.rationale ?? `Target objective: ${objective.statement as string}. This intervention was proposed from available class evidence; it is teacher-reviewed before students can see it.`;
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
    insufficientEvidence: args.evidence ? false : Boolean(analysis?.insufficient_evidence),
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
      title: `Practice: ${(objective.statement as string).slice(0, 120)}`,
      rationale,
      status: "draft",
      scope,
      student_id: studentId,
      plan,
      agent_run_id: runRow?.id ?? null,
    })
    .select("id")
    .single();
  if (interventionError || !intervention) back(classroomId, "error", "The intervention could not be created. Nothing was assigned.");
  const interventionId = intervention.id as string;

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
    if (error || !assessment) back(classroomId, "error", `The ${kind.replace("_", "-")} activity could not be created. Nothing was assigned.`);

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
      if (questionError || !inserted) back(classroomId, "error", "The practice questions could not be saved. Nothing was assigned.");

      const { error: keyError } = await supabase.from("answer_keys").insert({
        question_id: inserted.id,
        correct_index: question.correctIndex,
        explanation: question.explanation,
      });
      if (keyError) back(classroomId, "error", "The answer keys could not be saved. Nothing was assigned.");
    }

    return assessment.id as string;
  }

  const practiceId = await writeAssessment("practice", `${lesson.title} — targeted practice`, practice.questions);
  const followUpId = await writeAssessment("follow_up", `${lesson.title} — follow-up check`, followUp.questions);

  const { error: linkError } = await supabase
    .from("interventions")
    .update({
      practice_assessment_id: practiceId,
      follow_up_assessment_id: followUpId,
      reviewed_revision: planRevision(plan),
    })
    .eq("id", intervention.id);
  if (linkError) back(classroomId, "error", "The intervention activities were created but could not be linked. Nothing was assigned.");

  return interventionId;
}
