import { z } from "zod";

export const interventionScopeSchema = z.enum(["class", "student"]);

export const interventionPlanSchema = z.object({
  version: z.literal("v1"),
  target: z.object({
    classroomId: z.string().uuid(),
    lessonId: z.string().uuid(),
    objectiveId: z.string().uuid(),
    objectiveStatement: z.string().min(1).max(500),
    scope: interventionScopeSchema,
    studentId: z.string().uuid().nullable(),
  }),
  evidence: z.object({
    analysisId: z.string().uuid().nullable(),
    classStudentsWithAnswers: z.number().int().nonnegative(),
    objectiveAttempts: z.number().int().nonnegative(),
    objectiveStudentsAttempted: z.number().int().nonnegative(),
    insufficientEvidence: z.boolean(),
    limitations: z.array(z.string()).max(12),
  }),
  practice: z.object({
    questionCount: z.number().int().nonnegative(),
    difficultyMix: z.record(z.string(), z.number().int().nonnegative()),
  }),
  followUp: z.object({
    questionCount: z.number().int().nonnegative(),
    difficultyMix: z.record(z.string(), z.number().int().nonnegative()),
  }),
  rationale: z.string().min(1).max(1000),
});

export type InterventionPlanV1 = z.infer<typeof interventionPlanSchema>;

export function buildInterventionPlan(input: {
  classroomId: string;
  lessonId: string;
  objectiveId: string;
  objectiveStatement: string;
  scope: "class" | "student";
  studentId: string | null;
  analysisId: string | null;
  classStudentsWithAnswers: number;
  objectiveAttempts: number;
  objectiveStudentsAttempted: number;
  insufficientEvidence: boolean;
  limitations: string[];
  practiceQuestionCount: number;
  practiceDifficultyMix: Record<string, number>;
  followUpQuestionCount: number;
  followUpDifficultyMix: Record<string, number>;
  rationale: string;
}): InterventionPlanV1 {
  return interventionPlanSchema.parse({
    version: "v1",
    target: {
      classroomId: input.classroomId,
      lessonId: input.lessonId,
      objectiveId: input.objectiveId,
      objectiveStatement: input.objectiveStatement,
      scope: input.scope,
      studentId: input.studentId,
    },
    evidence: {
      analysisId: input.analysisId,
      classStudentsWithAnswers: input.classStudentsWithAnswers,
      objectiveAttempts: input.objectiveAttempts,
      objectiveStudentsAttempted: input.objectiveStudentsAttempted,
      insufficientEvidence: input.insufficientEvidence,
      limitations: input.limitations.slice(0, 12),
    },
    practice: {
      questionCount: input.practiceQuestionCount,
      difficultyMix: input.practiceDifficultyMix,
    },
    followUp: {
      questionCount: input.followUpQuestionCount,
      difficultyMix: input.followUpDifficultyMix,
    },
    rationale: input.rationale,
  });
}

/** Parse a stored plan without trusting database JSON. */
export function parseInterventionPlan(value: unknown): InterventionPlanV1 | null {
  const parsed = interventionPlanSchema.safeParse(value);
  if (!parsed.success) {
    // Which fields failed, and why, for the server log: paths and rule codes only, never the values.
    console.error("[intervention-plan] stored plan rejected", {
      type: value === null ? "null" : Array.isArray(value) ? "array" : typeof value,
      issues: parsed.error.issues.slice(0, 5).map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.code}`),
    });
    return null;
  }
  return parsed.data;
}

/** Human-readable review revision: v1 plan + generated activity shape. */
export function planRevision(plan: InterventionPlanV1): string {
  return `v1:${plan.practice.questionCount}:${plan.followUp.questionCount}`;
}
