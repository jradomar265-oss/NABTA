import {
  accuracyOf,
  evidenceStateFor,
  THRESHOLDS,
  type EvidenceState,
} from "@/lib/learning/analysis";
import {
  checkCompatibility,
  type AssessmentKind,
  type ComparisonRow,
} from "@/lib/learning/compare";

/**
 * Phase 6 evidence policy. These values are deliberately centralized: they are
 * product policy, not facts about any individual student.
 */
export const IMPROVEMENT_POLICY = {
  /** Reuses the existing minimum-attempt policy (3 answers). */
  minAnswersPerObjective: THRESHOLDS.minAttemptsForHypothesis,
  /** A persistent gap needs evidence from more than one learning occasion. */
  minDistinctOccasions: 2,
  /** Only evidence inside this window can create a current recommendation. */
  evidenceWindowDays: 30,
  /** Reuses the existing class-analytics gap threshold: a gap is below 60%. */
  gapAccuracy: THRESHOLDS.gapAccuracy,
  /** Do not immediately repeat an objective the student dismissed. */
  dismissedCooldownDays: 14,
  /** Keep the student-facing recommendation list small. */
  maxRecommendations: 3,
} as const;

export const IMPROVEMENT_LIMITATION =
  "This recommendation is based on a small number of answers. It is guidance to try another activity, not a label or a claim about ability."; // i18n-ignore (English source text; shown in Arabic through localizeEvidence)

export const IMPROVEMENT_COMPARISON_LIMITATION =
  "A change between two assessments is a signal to investigate, not proof of what caused it. Matching question counts, types and difficulty labels also does not prove statistical equivalence."; // i18n-ignore (English source text; shown in Arabic through localizeEvidence)

export type ObjectiveDefinition = {
  id: string;
  statement: string;
  lessonId: string;
};

export type LearningAnswer = {
  objectiveId: string | null;
  isCorrect: boolean;
};

export type LearningOccasion = {
  /** Stable submission/attempt identifier. */
  occasionId: string;
  assessmentId: string;
  assessmentKind: AssessmentKind;
  submittedAt: string;
  answers: LearningAnswer[];
};

export type ObjectiveObservation = {
  objectiveId: string;
  statement: string;
  lessonId: string;
  answers: number;
  correct: number;
  accuracy: number | null;
  occasions: number;
  recentOccasionAt: string | null;
  evidenceState: EvidenceState;
  /** True only when usable evidence exists on at least two occasions. */
  persistent: boolean;
  /** True only when a persistent, usable observation is at/below gap accuracy. */
  persistentGap: boolean;
};

export type ImprovementComparison = {
  beforeKind: AssessmentKind;
  afterKind: AssessmentKind;
  rows: ComparisonRow[];
  comparable: number;
  incompatibleReason: string | null;
  /** Must stay false: the comparison modules never claim causation. */
  causalClaim: boolean;
};

export type ImprovementResult =
  | {
      status: "comparable-improved" | "comparable-lower" | "comparable-unchanged";
      objectiveId: string;
      statement: string;
      deltaPoints: number;
      before: ComparisonRow["before"];
      after: ComparisonRow["after"];
      limitations: string[];
    }
  | {
      status: "insufficient" | "incomparable" | "unchanged-unknown";
      objectiveId: string;
      statement: string;
      reason: string;
      limitations: string[];
    };

export type RecommendationActivity = {
  assessmentId: string;
  lessonId: string;
  title: string;
  kind: AssessmentKind;
  status: string;
  objectiveIds: string[];
};

export type ExistingRecommendation = {
  objectiveId: string;
  status: "shown" | "started" | "completed" | "dismissed" | "superseded" | "active";
};

export type DismissedRecommendation = {
  objectiveId: string;
  dismissedAt: string;
};

export type RecommendationCandidate = {
  objectiveId: string;
  statement: string;
  lessonId: string;
  assessmentId: string;
  activityTitle: string;
  activityKind: AssessmentKind;
  rationale: string;
  evidence: {
    answers: number;
    correct: number;
    accuracy: number;
    occasions: number;
    evidenceState: EvidenceState;
  };
  limitations: string[];
};

export type NormalizeInput = {
  now: string | Date;
  observations: LearningOccasion[];
  objectives: ObjectiveDefinition[];
};

export type ImprovementInput = {
  objectiveId: string;
  statement: string;
  comparison: ImprovementComparison;
};

export type RecommendationInput = {
  now: string | Date;
  observations: ObjectiveObservation[];
  activities: RecommendationActivity[];
  existingRecommendations?: ExistingRecommendation[];
  dismissedRecommendations?: DismissedRecommendation[];
};

function toTimestamp(value: string | Date): number | null {
  const time = value instanceof Date ? value.getTime() : Date.parse(value);
  return Number.isFinite(time) ? time : null;
}

function withinWindow(timestamp: number, now: number, days: number): boolean {
  return timestamp <= now && timestamp >= now - days * 24 * 60 * 60 * 1000;
}

function safeActivityKind(kind: AssessmentKind): boolean {
  return kind === "practice" || kind === "challenge";
}
/**
 * Normalizes raw answers into objective-level observations inside the policy
 * window. Malformed answers/dates and unknown objectives are ignored rather
 * than turned into claims.
 */
export function normalizeObjectiveObservations(input: NormalizeInput): ObjectiveObservation[] {
  if (!input || typeof input !== "object") return [];
  const now = toTimestamp(input.now);
  if (now === null || !Array.isArray(input.observations) || !Array.isArray(input.objectives)) {
    return [];
  }

  const objectiveById = new Map(
    input.objectives
      .filter((objective): objective is ObjectiveDefinition =>
        Boolean(objective && typeof objective.id === "string" && typeof objective.statement === "string" && typeof objective.lessonId === "string"),
      )
      .map((objective) => [objective.id, objective]),
  );
  const buckets = new Map<string, {
    answers: number;
    correct: number;
    occasions: Map<string, number>;
  }>();

  for (const occasion of input.observations) {
    if (!occasion || typeof occasion !== "object" || !occasion.occasionId || !occasion.assessmentId || !Array.isArray(occasion.answers)) continue;
    const timestamp = toTimestamp(occasion.submittedAt);
    if (timestamp === null || !withinWindow(timestamp, now, IMPROVEMENT_POLICY.evidenceWindowDays)) continue;

    for (const answer of occasion.answers) {
      if (!answer || typeof answer.objectiveId !== "string" || !objectiveById.has(answer.objectiveId)) continue;
      if (typeof answer.isCorrect !== "boolean") continue;
      const bucket = buckets.get(answer.objectiveId) ?? { answers: 0, correct: 0, occasions: new Map<string, number>() };
      bucket.answers += 1;
      if (answer.isCorrect) bucket.correct += 1;
      // A distinct occasion is a distinct assessment, not a retry of the same one.
      const key = occasion.assessmentId;
      bucket.occasions.set(key, Math.max(bucket.occasions.get(key) ?? 0, timestamp));
      buckets.set(answer.objectiveId, bucket);
    }
  }

  return Array.from(buckets.entries())
    .map(([objectiveId, bucket]) => {
      const objective = objectiveById.get(objectiveId)!;
      const accuracy = accuracyOf(bucket.correct, bucket.answers);
      const evidenceState = evidenceStateFor(bucket.answers);
      const occasionTimes = Array.from(bucket.occasions.values());
      const recent = occasionTimes.length ? Math.max(...occasionTimes) : null;
      const persistent = evidenceState === "usable" && occasionTimes.length >= IMPROVEMENT_POLICY.minDistinctOccasions;
      return {
        objectiveId,
        statement: objective.statement,
        lessonId: objective.lessonId,
        answers: bucket.answers,
        correct: bucket.correct,
        accuracy,
        occasions: occasionTimes.length,
        recentOccasionAt: recent === null ? null : new Date(recent).toISOString(),
        evidenceState,
        persistent,
        persistentGap: persistent && accuracy !== null && accuracy < IMPROVEMENT_POLICY.gapAccuracy,
      };
    })
    .sort((left, right) => left.objectiveId.localeCompare(right.objectiveId));
}

/**
 * Interprets an existing comparison result. It delegates compatibility to the
 * existing comparison module and never derives a delta from an incompatible pair.
 */
export function assessObjectiveImprovement(input: ImprovementInput): ImprovementResult {
  if (!input || !input.comparison || !Array.isArray(input.comparison.rows)) {
    return {
      status: "insufficient",
      objectiveId: input?.objectiveId ?? "",
      statement: input?.statement ?? "",
      reason: "No comparison evidence was provided.", // i18n-ignore (English source text; shown in Arabic through localizeEvidence)
      limitations: [IMPROVEMENT_COMPARISON_LIMITATION],
    };
  }
  const limitations = [IMPROVEMENT_COMPARISON_LIMITATION];
  const compatibility = checkCompatibility(input.comparison.beforeKind, input.comparison.afterKind);
  if (!compatibility.compatible) {
    return {
      status: "incomparable",
      objectiveId: input.objectiveId,
      statement: input.statement,
      reason: compatibility.reason,
      limitations,
    };
  }
  if (input.comparison.causalClaim !== false) {
    return {
      status: "incomparable",
      objectiveId: input.objectiveId,
      statement: input.statement,
      reason: "The comparison cannot make a causal claim.", // i18n-ignore (English source text; shown in Arabic through localizeEvidence)
      limitations,
    };
  }
  if (input.comparison.incompatibleReason) {
    return {
      status: "incomparable",
      objectiveId: input.objectiveId,
      statement: input.statement,
      reason: input.comparison.incompatibleReason,
      limitations,
    };
  }

  const row = input.comparison.rows.find((item) => item.objectiveId === input.objectiveId);
  if (!row) {
    return {
      status: "insufficient",
      objectiveId: input.objectiveId,
      statement: input.statement,
      reason: "No comparison row exists for this objective.", // i18n-ignore (English source text; shown in Arabic through localizeEvidence)
      limitations,
    };
  }
  if (row.verdict === "not-comparable" || row.deltaPoints === null) {
    return {
      status: "incomparable",
      objectiveId: input.objectiveId,
      statement: input.statement,
      reason: row.reason ?? "The comparison did not meet the evidence threshold.", // i18n-ignore (English source text; shown in Arabic through localizeEvidence)
      limitations,
    };
  }

  if (row.verdict === "improved" || row.verdict === "lower" || row.verdict === "unchanged") {
    return {
      status: row.verdict === "improved" ? "comparable-improved" : row.verdict === "lower" ? "comparable-lower" : "comparable-unchanged",
      objectiveId: input.objectiveId,
      statement: input.statement,
      deltaPoints: row.deltaPoints,
      before: row.before,
      after: row.after,
      limitations,
    };
  }

  return {
    status: "unchanged-unknown",
    objectiveId: input.objectiveId,
    statement: input.statement,
    reason: "The comparison returned no interpretable verdict.", // i18n-ignore (English source text; shown in Arabic through localizeEvidence)
    limitations,
  };
}

function daysBetween(now: number, timestamp: number): number {
  return (now - timestamp) / (24 * 60 * 60 * 1000);
}

/**
 * Selects at most one recommendation per objective from persistent gaps and
 * published existing activities. No content is generated here.
 */
export function selectRecommendationCandidates(input: RecommendationInput): RecommendationCandidate[] {
  if (!input || typeof input !== "object") return [];
  const now = toTimestamp(input.now);
  if (now === null || !Array.isArray(input.observations) || !Array.isArray(input.activities)) return [];

  const activeByObjective = new Set(
    (input.existingRecommendations ?? [])
      .filter((item) => item && (item.status === "active" || item.status === "shown" || item.status === "started"))
      .map((item) => item.objectiveId),
  );
  const dismissedByObjective = new Map(
    (input.dismissedRecommendations ?? [])
      .filter((item) => item && typeof item.dismissedAt === "string")
      .map((item) => [item.objectiveId, toTimestamp(item.dismissedAt)]),
  );

  const candidates: RecommendationCandidate[] = [];
  const seen = new Set<string>();
  const sortedObservations = [...input.observations]
    .filter((observation) => observation && observation.persistentGap && observation.accuracy !== null)
    .sort((left, right) => (left.accuracy ?? 1) - (right.accuracy ?? 1) || left.objectiveId.localeCompare(right.objectiveId));

  for (const observation of sortedObservations) {
    const accuracy = observation.accuracy;
    if (accuracy === null) continue;
    if (seen.has(observation.objectiveId) || activeByObjective.has(observation.objectiveId)) continue;
    const dismissedAt = dismissedByObjective.get(observation.objectiveId);
    if (dismissedAt !== undefined && dismissedAt !== null && daysBetween(now, dismissedAt) < IMPROVEMENT_POLICY.dismissedCooldownDays) continue;

    const activity = input.activities
      .filter((item) =>
        item
        && item.status === "published"
        && safeActivityKind(item.kind)
        && item.objectiveIds.includes(observation.objectiveId),
      )
      .sort((left, right) => (left.kind === "practice" ? 0 : 1) - (right.kind === "practice" ? 0 : 1) || left.assessmentId.localeCompare(right.assessmentId))[0];

    if (!activity) continue;

    seen.add(observation.objectiveId);
    candidates.push({
      objectiveId: observation.objectiveId,
      statement: observation.statement,
      lessonId: observation.lessonId,
      assessmentId: activity.assessmentId,
      activityTitle: activity.title,
      activityKind: activity.kind,
      rationale: `Short practice on “${observation.statement}” could help. This is based on recent answers, not a label or a claim about ability.`, // i18n-ignore (English source text; shown in Arabic through localizeEvidence)
      evidence: {
        answers: observation.answers,
        correct: observation.correct,
        accuracy,
        occasions: observation.occasions,
        evidenceState: observation.evidenceState,
      },
      limitations: [IMPROVEMENT_LIMITATION],
    });
    if (candidates.length >= IMPROVEMENT_POLICY.maxRecommendations) break;
  }

  return candidates;
}
