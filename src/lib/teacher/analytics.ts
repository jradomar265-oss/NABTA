/**
 * Pure analytics aggregation for the teacher dashboard.
 *
 * No React, no Supabase, no I/O — every function here is a pure transformation so
 * the arithmetic can be tested directly (see scripts/teacher/check_analytics.mjs).
 *
 * Product rules encoded here, not in components:
 *  - Challenge completion counts only published `challenge` assessments, and only
 *    (student, assessment) pairs where the student is enrolled in the classroom that
 *    the lesson is assigned to. Identical pairs are deduplicated across classrooms.
 *  - Missing evidence is never rendered as zero. An objective with no answers is
 *    "none", with fewer than the minimum is "insufficient".
 *  - Support classification is a preliminary triage rule. It is not mastery and not
 *    a diagnostic assessment.
 */

export type Scope = { kind: "all" } | { kind: "classroom"; id: string };
export type RangeKey = "7" | "30" | "all";

/**
 * Preliminary triage configuration. The single source of truth for the thresholds —
 * no other module may hardcode 3 or 0.6.
 */
export const SUPPORT_CLASSIFICATION = {
  /** Below this many answers a student is never classified. */
  minAnswers: 3,
  /** At or above minAnswers, accuracy strictly below this is flagged. */
  accuracyBelow: 0.6,
} as const;

export const TRIAGE_DISCLAIMER =
  "Preliminary triage rule — not a validated mastery or diagnostic assessment."; // i18n-ignore (English source text; shown in Arabic through localizeEvidence)

export type AssessmentKind = "challenge" | "practice" | "follow_up";

export type Membership = { classroomId: string; studentId: string };
export type Assignment = { classroomId: string; lessonId: string };
export type AssessmentRef = { id: string; lessonId: string; kind: AssessmentKind; status: string };
export type SubmissionRef = {
  studentId: string;
  assessmentId: string;
  score: number;
  total: number;
  submittedAt: string;
};

export type EvidenceState = "none" | "insufficient" | "usable";

export function evidenceStateFor(answers: number): EvidenceState {
  if (answers <= 0) return "none";
  if (answers < SUPPORT_CLASSIFICATION.minAnswers) return "insufficient";
  return "usable";
}

export function accuracyRatio(correct: number, answers: number): number | null {
  if (answers <= 0) return null;
  return correct / answers;
}

/** Percentage 0–100, rounded for display. Null when there is no evidence. */
export function accuracyPercent(correct: number, answers: number): number | null {
  const ratio = accuracyRatio(correct, answers);
  return ratio === null ? null : Math.round(ratio * 1000) / 10;
}

export function inScope(scope: Scope, classroomId: string): boolean {
  return scope.kind === "all" || scope.id === classroomId;
}

const pairKey = (studentId: string, assessmentId: string) => `${studentId}|${assessmentId}`;

/**
 * Every eligible (student, challenge assessment) pair for the scope.
 *
 * A lesson may be assigned to more than one classroom, and a student may belong to
 * more than one classroom — both are collapsed by the pair key, so one submission can
 * never count twice and one opportunity can never be created twice.
 */
export function challengeOpportunities(
  scope: Scope,
  members: Membership[],
  assignments: Assignment[],
  assessments: AssessmentRef[],
): Set<string> {
  const classrooms = new Set(
    assignments.filter((a) => inScope(scope, a.classroomId)).map((a) => a.classroomId),
  );
  if (scope.kind === "classroom") classrooms.add(scope.id);

  // lessonId -> classrooms in scope that have that lesson assigned
  const lessonClassrooms = new Map<string, Set<string>>();
  for (const assignment of assignments) {
    if (!inScope(scope, assignment.classroomId)) continue;
    const set = lessonClassrooms.get(assignment.lessonId) ?? new Set<string>();
    set.add(assignment.classroomId);
    lessonClassrooms.set(assignment.lessonId, set);
  }

  const publishedChallenges = assessments.filter(
    (a) => a.kind === "challenge" && a.status === "published" && lessonClassrooms.has(a.lessonId),
  );

  const pairs = new Set<string>();
  for (const assessment of publishedChallenges) {
    const scopedClassrooms = lessonClassrooms.get(assessment.lessonId) ?? new Set<string>();
    for (const member of members) {
      if (!scopedClassrooms.has(member.classroomId)) continue;
      pairs.add(pairKey(member.studentId, assessment.id));
    }
  }
  return pairs;
}

export type Completion = {
  numerator: number;
  denominator: number;
  /** 0–100, or null when there are no eligible opportunities. */
  percent: number | null;
};

/** Distinct completed pairs over distinct eligible pairs. Never mixes other kinds. */
export function challengeCompletion(opportunities: Set<string>, submissions: SubmissionRef[]): Completion {
  const completed = new Set<string>();
  for (const submission of submissions) {
    const key = pairKey(submission.studentId, submission.assessmentId);
    if (opportunities.has(key)) completed.add(key);
  }
  const denominator = opportunities.size;
  return {
    numerator: completed.size,
    denominator,
    percent: denominator === 0 ? null : Math.round((completed.size / denominator) * 1000) / 10,
  };
}

export type SupportState = "insufficient" | "needs-support" | "no-flag";

export function classifySupport(answers: number, correct: number): SupportState {
  if (answers < SUPPORT_CLASSIFICATION.minAnswers) return "insufficient";
  const ratio = accuracyRatio(correct, answers);
  if (ratio === null) return "insufficient";
  return ratio < SUPPORT_CLASSIFICATION.accuracyBelow ? "needs-support" : "no-flag";
}

export type ObjectiveRow = {
  objectiveId: string;
  statement: string;
  lessonId: string;
  lessonTitle: string;
  classroomNames: string[];
  answers: number;
  correct: number;
  accuracy: number | null;
  state: EvidenceState;
};

export type ObjectiveInput = { id: string; lessonId: string; statement: string };
export type ObjectiveEvidence = Map<string, { answers: number; correct: number }>;

/**
 * Left-joined objective rows: every approved objective in scope returns a row, even
 * with zero answers. Objectives are keyed by their id only — similar wording never
 * merges two rows.
 */
export function objectivePerformance(
  scope: Scope,
  objectives: ObjectiveInput[],
  assignments: Assignment[],
  classroomsById: Map<string, string>,
  lessonsById: Map<string, string>,
  evidence: ObjectiveEvidence,
): ObjectiveRow[] {
  const classroomsByLesson = new Map<string, string[]>();
  for (const assignment of assignments) {
    if (!inScope(scope, assignment.classroomId)) continue;
    const list = classroomsByLesson.get(assignment.lessonId) ?? [];
    const name = classroomsById.get(assignment.classroomId);
    if (name && !list.includes(name)) list.push(name);
    classroomsByLesson.set(assignment.lessonId, list);
  }

  return objectives
    .filter((objective) => classroomsByLesson.has(objective.lessonId))
    .map((objective) => {
      const found = evidence.get(objective.id) ?? { answers: 0, correct: 0 };
      const state = evidenceStateFor(found.answers);
      return {
        objectiveId: objective.id,
        statement: objective.statement,
        lessonId: objective.lessonId,
        lessonTitle: lessonsById.get(objective.lessonId) ?? "Lesson",
        classroomNames: classroomsByLesson.get(objective.lessonId) ?? [],
        answers: found.answers,
        correct: found.correct,
        // Only usable evidence carries a percentage. Anything thinner would be read as
        // measured performance, which is exactly what a handful of answers cannot support.
        accuracy: state === "usable" ? accuracyPercent(found.correct, found.answers) : null,
        state,
      };
    })
    .sort((a, b) => {
      // Objectives with evidence first, then by statement for a stable order.
      const rank = (row: ObjectiveRow) => (row.state === "usable" ? 0 : row.state === "insufficient" ? 1 : 2);
      const diff = rank(a) - rank(b);
      return diff !== 0 ? diff : a.statement.localeCompare(b.statement);
    });
}

export type StudentRow = {
  studentId: string;
  displayName: string;
  classroomNames: string[];
  answers: number;
  correct: number;
  accuracy: number | null;
  state: SupportState;
  lastActivity: string | null;
};

export type StudentEvidence = Map<string, { answers: number; correct: number; lastActivity: string | null }>;

export function studentInsights(
  scope: Scope,
  members: Membership[],
  classroomsById: Map<string, string>,
  profilesById: Map<string, string>,
  evidence: StudentEvidence,
): StudentRow[] {
  const perStudent = new Map<string, { classrooms: string[] }>();
  for (const member of members) {
    if (!inScope(scope, member.classroomId)) continue;
    const entry = perStudent.get(member.studentId) ?? { classrooms: [] };
    const name = classroomsById.get(member.classroomId);
    if (name && !entry.classrooms.includes(name)) entry.classrooms.push(name);
    perStudent.set(member.studentId, entry);
  }

  return [...perStudent.entries()]
    .map(([studentId, entry]) => {
      const found = evidence.get(studentId) ?? { answers: 0, correct: 0, lastActivity: null };
      const state = classifySupport(found.answers, found.correct);
      return {
        studentId,
        displayName: profilesById.get(studentId) ?? "Student",
        classroomNames: entry.classrooms,
        answers: found.answers,
        correct: found.correct,
        // Same rule as objectives: a percentage only when the evidence is usable.
        accuracy: state === "insufficient" ? null : accuracyPercent(found.correct, found.answers),
        state,
        lastActivity: found.lastActivity,
      };
    })
    .sort((a, b) => {
      const rank = (row: StudentRow) => (row.state === "needs-support" ? 0 : row.state === "no-flag" ? 1 : 2);
      const diff = rank(a) - rank(b);
      return diff !== 0 ? diff : a.displayName.localeCompare(b.displayName);
    });
}

export type ActivityDay = { date: string; studies: number; submissions: number };
export type ActivityEvent = { at: string; type: "study" | "submission" };

export const RANGE_DAYS: Record<RangeKey, number | null> = { "7": 7, "30": 30, all: null };

export function rangeStart(range: RangeKey, now: Date): Date | null {
  const days = RANGE_DAYS[range];
  if (days === null) return null;
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - (days - 1));
  return start;
}

export function filterByRange(events: ActivityEvent[], range: RangeKey, now: Date): ActivityEvent[] {
  const start = rangeStart(range, now);
  if (!start) return events;
  return events.filter((event) => new Date(event.at) >= start);
}

export function activityBuckets(events: ActivityEvent[], range: RangeKey, now: Date): ActivityDay[] {
  const filtered = filterByRange(events, range, now);
  const byDate = new Map<string, ActivityDay>();
  for (const event of filtered) {
    const date = new Date(event.at).toISOString().slice(0, 10);
    const day = byDate.get(date) ?? { date, studies: 0, submissions: 0 };
    if (event.type === "study") day.studies += 1;
    else day.submissions += 1;
    byDate.set(date, day);
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

/* ---------------------------------------------------------------- interventions */

export type InterventionRecord = {
  id: string;
  classroomId: string;
  lessonId: string;
  objectiveId: string | null;
  title: string;
  status: string;
  practiceAssessmentId: string | null;
  followUpAssessmentId: string | null;
};

export type InterventionPairing =
  | { ok: false; reason: string }
  | {
      ok: true;
      baselineAssessmentId: string;
      practiceAssessmentId: string | null;
      followUpAssessmentId: string | null;
    };

/**
 * Resolves the three assessments that belong to one intervention.
 *
 * The baseline is selected explicitly by `kind = 'challenge'` on the intervention's
 * own lesson. `unique (lesson_id, kind)` guarantees at most one, so nothing is ever
 * picked arbitrarily. Practice and follow-up come only from the intervention's own
 * foreign keys — never inferred from names or kinds.
 */
export function pairIntervention(
  intervention: InterventionRecord,
  assessments: AssessmentRef[],
): InterventionPairing {
  if (!intervention.objectiveId) {
    return { ok: false, reason: "This intervention has no target objective, so there is nothing to compare." }; // i18n-ignore (English source text; shown in Arabic through localizeEvidence)
  }

  const baselineCandidates = assessments.filter(
    (a) => a.lessonId === intervention.lessonId && a.kind === "challenge",
  );
  if (baselineCandidates.length === 0) {
    return { ok: false, reason: "Baseline unavailable — this lesson has no challenge assessment." }; // i18n-ignore (English source text; shown in Arabic through localizeEvidence)
  }
  if (baselineCandidates.length > 1) {
    // Defensive: cannot happen while unique (lesson_id, kind) holds.
    return { ok: false, reason: "Baseline unavailable — more than one challenge assessment was found for this lesson." }; // i18n-ignore (English source text; shown in Arabic through localizeEvidence)
  }

  const baseline = baselineCandidates[0];
  const practice = intervention.practiceAssessmentId
    ? assessments.find((a) => a.id === intervention.practiceAssessmentId) ?? null
    : null;
  const followUp = intervention.followUpAssessmentId
    ? assessments.find((a) => a.id === intervention.followUpAssessmentId) ?? null
    : null;

  if (intervention.practiceAssessmentId && !practice) {
    return { ok: false, reason: "Baseline unavailable — the linked practice assessment no longer exists." }; // i18n-ignore (English source text; shown in Arabic through localizeEvidence)
  }
  if (intervention.followUpAssessmentId && !followUp) {
    return { ok: false, reason: "No follow-up — the linked follow-up assessment no longer exists." }; // i18n-ignore (English source text; shown in Arabic through localizeEvidence)
  }

  return {
    ok: true,
    baselineAssessmentId: baseline.id,
    practiceAssessmentId: practice?.id ?? null,
    followUpAssessmentId: followUp?.id ?? null,
  };
}

export type SideEvidence = { attempts: number; correct: number; accuracy: number | null };

/**
 * Per-objective evidence for one assessment, restricted to questions carrying the
 * intervention's target objective. Answers whose question no longer resolves are
 * dropped rather than silently counted, so a regenerated assessment cannot produce a
 * misleading comparison.
 */
export function sideEvidence(
  questionObjective: Map<string, string>,
  answers: { questionId: string; isCorrect: boolean }[],
  assessmentQuestionIds: Set<string>,
  objectiveId: string,
): SideEvidence {
  let attempts = 0;
  let correct = 0;
  for (const answer of answers) {
    if (!assessmentQuestionIds.has(answer.questionId)) continue;
    const objective = questionObjective.get(answer.questionId);
    if (!objective) continue;
    if (objective !== objectiveId) continue;
    attempts += 1;
    if (answer.isCorrect) correct += 1;
  }
  return { attempts, correct, accuracy: accuracyPercent(correct, attempts) };
}
