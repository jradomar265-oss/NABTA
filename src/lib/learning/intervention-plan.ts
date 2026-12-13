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

/**
 * A row saved without a plan: the column default `{}`. Rows older than the plan column, and
 * rows inserted by SQL, hold it. It is a known state, not a damaged plan.
 */
export function isMissingPlan(value: unknown): boolean {
  return value === null || value === undefined
    || (typeof value === "object" && !Array.isArray(value) && Object.keys(value as object).length === 0);
}

/** Parse a stored plan without trusting database JSON. */
export function parseInterventionPlan(value: unknown): InterventionPlanV1 | null {
  const parsed = interventionPlanSchema.safeParse(value);
  if (!parsed.success) {
    if (isMissingPlan(value)) return null;
    // A plan that is there but wrong. Which fields failed, and why: paths and rule codes only, never the values.
    console.error("[intervention-plan] stored plan rejected", {
      type: value === null ? "null" : Array.isArray(value) ? "array" : typeof value,
      issues: parsed.error.issues.slice(0, 5).map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.code}`),
    });
    return null;
  }
  return parsed.data;
}

/** Stored with a rebuilt plan: the evidence behind the original proposal was never saved. */
export const REBUILT_PLAN_LIMITATION =
  "This plan was rebuilt from the saved practice. The evidence behind the original proposal was not stored, so treat it as a hypothesis.";

/**
 * Rebuild a v1 plan for a row saved without one, from what the database
 * still holds: the intervention's own target and the questions of its two activities.
 * Evidence counts are not invented: they are zero and the plan is marked insufficient.
 */
export function rebuildInterventionPlan(input: {
  classroomId: string;
  lessonId: string;
  objectiveId: string;
  objectiveStatement: string;
  scope: "class" | "student";
  studentId: string | null;
  rationale: string;
  practiceDifficulties: (string | null)[];
  followUpDifficulties: (string | null)[];
}): InterventionPlanV1 {
  const mix = (list: (string | null)[]) =>
    list.reduce<Record<string, number>>((acc, d) => {
      const key = d ?? "unrated";
      acc[key] = (acc[key] ?? 0) + 1;
      return acc;
    }, {});
  return buildInterventionPlan({
    classroomId: input.classroomId,
    lessonId: input.lessonId,
    objectiveId: input.objectiveId,
    objectiveStatement: input.objectiveStatement.slice(0, 500),
    scope: input.scope,
    studentId: input.scope === "student" ? input.studentId : null,
    analysisId: null,
    classStudentsWithAnswers: 0,
    objectiveAttempts: 0,
    objectiveStudentsAttempted: 0,
    insufficientEvidence: true,
    limitations: [REBUILT_PLAN_LIMITATION],
    practiceQuestionCount: input.practiceDifficulties.length,
    practiceDifficultyMix: mix(input.practiceDifficulties),
    followUpQuestionCount: input.followUpDifficulties.length,
    followUpDifficultyMix: mix(input.followUpDifficulties),
    rationale: input.rationale.slice(0, 1000),
  });
}

/** Human-readable review revision: v1 plan + generated activity shape. */
export function planRevision(plan: InterventionPlanV1): string {
  return `v1:${plan.practice.questionCount}:${plan.followUp.questionCount}`;
}
