/**
 * NABTA Phase 4 — deterministic Difficulty Director (isolated policy).
 *
 * Converts an existing class-level analysis recommendation (`easier | harder |
 * keep`) plus aggregate evidence into a validated difficulty mix for one requested
 * question count. It performs no AI/network/database access and never applies the
 * mix; the teacher must confirm it before any later generation uses it.
 *
 * Safety:
 *  - input is aggregate only (no student ids/names, no correct indices/answer keys);
 *  - minimum evidence is enforced (>=3 answers per objective and >=2 students);
 *  - direction/reason come from the existing teacher-reviewed analysis, not from a
 *    new inference about individual ability;
 *  - output is class-level and explainable; XP is deliberately not an input.
 */

export type DifficultyDirection = "easier" | "harder" | "keep";
export type DifficultyLevel = "easy" | "medium" | "hard";
export type DifficultyMix = Record<DifficultyLevel, number>;

export type ObjectiveDifficultyEvidence = {
  objectiveId: string;
  attempts: number;
  studentsAttempted: number;
};

export type DifficultyDirectorInput = {
  direction: DifficultyDirection;
  /** Explanation supplied by the existing learning analysis. */
  reason: string;
  /** 1–8, matching the existing challenge question schema. */
  questionCount: number;
  evidence: {
    studentsWithAnswers: number;
    objectives: ObjectiveDifficultyEvidence[];
  };
};

export type DifficultyDirectorResult =
  | {
      ok: true;
      direction: DifficultyDirection;
      reason: string;
      questionCount: number;
      mix: DifficultyMix;
      evidence: {
        studentsWithAnswers: number;
        objectives: ObjectiveDifficultyEvidence[];
      };
      limitations: string[];
      requiresTeacherApproval: true;
      applied: false;
    }
  | {
      ok: false;
      reason: string;
      limitations: string[];
    };

export const MIN_ANSWERS_PER_OBJECTIVE = 3;
export const MIN_STUDENTS = 2;
export const MIN_QUESTIONS = 1;
export const MAX_QUESTIONS = 8;

const DIRECTIONS: readonly DifficultyDirection[] = ["easier", "harder", "keep"];
const LEVELS: readonly DifficultyLevel[] = ["easy", "medium", "hard"];

/**
 * Policy weights out of 100 (each direction sums to 100). Integer arithmetic keeps
 * allocation deterministic and avoids floating-point remainder drift.
 * easier shifts weight toward easy items, harder toward hard items, and keep
 * retains a balanced mix. These are policy, not a claim about any student.
 */
const TARGET_WEIGHTS: Record<DifficultyDirection, DifficultyMix> = {
  easier: { easy: 60, medium: 30, hard: 10 },
  keep: { easy: 25, medium: 50, hard: 25 },
  harder: { easy: 15, medium: 35, hard: 50 },
};

/** Deterministic tie order when two levels have the same fractional remainder. */
const TIE_ORDER: Record<DifficultyDirection, readonly DifficultyLevel[]> = {
  easier: ["easy", "medium", "hard"],
  keep: ["medium", "easy", "hard"],
  harder: ["hard", "medium", "easy"],
};

const SCOPE_LIMITATIONS = [
  "Class-level evidence from one assessment; this does not describe any individual student's ability.", // i18n-ignore (English source text; shown in Arabic through localizeEvidence)
  "No difficulty change is applied automatically; teacher confirmation is required before generation.", // i18n-ignore (English source text; shown in Arabic through localizeEvidence)
];

function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

function allocate(questionCount: number, direction: DifficultyDirection): DifficultyMix {
  const weights = TARGET_WEIGHTS[direction];
  const entries = LEVELS.map((level) => {
    const scaled = questionCount * weights[level];
    const base = Math.floor(scaled / 100);
    return { level, base, remainder: scaled - base * 100 };
  });
  const mix: DifficultyMix = { easy: 0, medium: 0, hard: 0 };
  for (const entry of entries) mix[entry.level] = entry.base;

  const remaining = questionCount - (mix.easy + mix.medium + mix.hard);
  const tieOrder = TIE_ORDER[direction];
  const ranked = [...entries].sort((a, b) => {
    if (b.remainder !== a.remainder) return b.remainder - a.remainder;
    return tieOrder.indexOf(a.level) - tieOrder.indexOf(b.level);
  });
  for (let index = 0; index < remaining; index += 1) {
    mix[ranked[index % ranked.length].level] += 1;
  }
  return mix;
}

function invalid(reason: string): DifficultyDirectorResult {
  return { ok: false, reason, limitations: SCOPE_LIMITATIONS };
}

/**
 * Returns a validated integer mix that sums exactly to `questionCount`, or a
 * refusal when the recommendation/evidence/question count is invalid or below the
 * minimum evidence thresholds.
 */
export function directDifficulty(input: DifficultyDirectorInput): DifficultyDirectorResult {
  if (!input || typeof input !== "object") {
    return invalid("The difficulty recommendation is invalid."); // i18n-ignore (English source text; shown in Arabic through localizeEvidence)
  }
  if (!DIRECTIONS.includes(input.direction)) {
    return invalid("The difficulty recommendation direction is not recognized."); // i18n-ignore (English source text; shown in Arabic through localizeEvidence)
  }
  if (typeof input.reason !== "string" || input.reason.trim().length === 0) {
    return invalid("A teacher-facing reason is required for a difficulty recommendation."); // i18n-ignore (English source text; shown in Arabic through localizeEvidence)
  }
  if (!Number.isInteger(input.questionCount) || input.questionCount < MIN_QUESTIONS || input.questionCount > MAX_QUESTIONS) {
    return invalid(`Question count must be an integer from ${MIN_QUESTIONS} to ${MAX_QUESTIONS}.`); // i18n-ignore (English source text; shown in Arabic through localizeEvidence)
  }

  const evidence = input.evidence;
  if (!evidence || typeof evidence !== "object") {
    return invalid("Aggregate evidence is required before difficulty can be adapted."); // i18n-ignore (English source text; shown in Arabic through localizeEvidence)
  }
  if (!isNonNegativeInteger(evidence.studentsWithAnswers) || evidence.studentsWithAnswers < MIN_STUDENTS) {
    return invalid(`At least ${MIN_STUDENTS} students with answers are required before changing difficulty.`); // i18n-ignore (English source text; shown in Arabic through localizeEvidence)
  }
  if (!Array.isArray(evidence.objectives) || evidence.objectives.length === 0) {
    return invalid("At least one assessed objective with aggregate evidence is required."); // i18n-ignore (English source text; shown in Arabic through localizeEvidence)
  }

  for (const objective of evidence.objectives) {
    if (!objective || typeof objective !== "object" || typeof objective.objectiveId !== "string" || objective.objectiveId.trim().length === 0) {
      return invalid("Every evidence row must reference an assessed objective."); // i18n-ignore (English source text; shown in Arabic through localizeEvidence)
    }
    if (!isNonNegativeInteger(objective.attempts)) {
      return invalid("Objective attempts must be a non-negative integer."); // i18n-ignore (English source text; shown in Arabic through localizeEvidence)
    }
    if (!isNonNegativeInteger(objective.studentsAttempted)) {
      return invalid("Objective student counts must be a non-negative integer."); // i18n-ignore (English source text; shown in Arabic through localizeEvidence)
    }
    if (objective.attempts < MIN_ANSWERS_PER_OBJECTIVE) {
      return invalid(`Each objective needs at least ${MIN_ANSWERS_PER_OBJECTIVE} answers before difficulty can be adapted.`); // i18n-ignore (English source text; shown in Arabic through localizeEvidence)
    }
    if (objective.studentsAttempted < MIN_STUDENTS) {
      return invalid(`Each objective needs answers from at least ${MIN_STUDENTS} students.`); // i18n-ignore (English source text; shown in Arabic through localizeEvidence)
    }
    if (objective.studentsAttempted > objective.attempts) {
      return invalid("Objective student counts cannot exceed the number of answers."); // i18n-ignore (English source text; shown in Arabic through localizeEvidence)
    }
    if (objective.studentsAttempted > evidence.studentsWithAnswers) {
      return invalid("Objective student counts cannot exceed the class total."); // i18n-ignore (English source text; shown in Arabic through localizeEvidence)
    }
  }

  const mix = allocate(input.questionCount, input.direction);
  if (mix.easy + mix.medium + mix.hard !== input.questionCount) {
    // Defensive: a policy bug must refuse rather than return a malformed mix.
    return invalid("The computed difficulty mix did not match the requested question count."); // i18n-ignore (English source text; shown in Arabic through localizeEvidence)
  }

  const limitations = [...SCOPE_LIMITATIONS];
  if (input.direction === "keep") limitations.push("Evidence supports keeping the current difficulty; no change is proposed."); // i18n-ignore (English source text; shown in Arabic through localizeEvidence)
  if (evidence.studentsWithAnswers === MIN_STUDENTS) {
    limitations.push("Evidence is at the minimum student threshold; review the analysis before applying."); // i18n-ignore (English source text; shown in Arabic through localizeEvidence)
  }

  return {
    ok: true,
    direction: input.direction,
    reason: input.reason.trim(),
    questionCount: input.questionCount,
    mix,
    evidence: {
      studentsWithAnswers: evidence.studentsWithAnswers,
      objectives: evidence.objectives.map((objective) => ({
        objectiveId: objective.objectiveId,
        attempts: objective.attempts,
        studentsAttempted: objective.studentsAttempted,
      })),
    },
    limitations,
    requiresTeacherApproval: true,
    applied: false,
  };
}
