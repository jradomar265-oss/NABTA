/* eslint-disable @typescript-eslint/no-require-imports -- compiled CommonJS check */
const path = require("path");
const Module = require("module");
const root = process.cwd();
const originalResolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, isMain, options) {
  if (request.startsWith("@/lib/")) request = path.join(root, ".check-build", request.slice(6));
  else if (request.startsWith("@/")) request = path.join(root, ".check-build", request.slice(2));
  return originalResolve.call(this, request, parent, isMain, options);
};
const {
  IMPROVEMENT_POLICY,
  IMPROVEMENT_LIMITATION,
  normalizeObjectiveObservations,
  assessObjectiveImprovement,
  selectRecommendationCandidates,
} = require("../../.check-build/learning/improvement.js");

let checks = 0;
const failures = [];
function check(ok, message) {
  checks += 1;
  if (!ok) failures.push(message);
}

const NOW = "2026-11-19T12:00:00.000Z";
const objectives = [
  { id: "objective-a", statement: "Compare fractions with unlike denominators.", lessonId: "lesson-a" },
  { id: "objective-b", statement: "Explain equivalent fractions.", lessonId: "lesson-b" },
];
function answer(objectiveId, correct) {
  return { objectiveId, isCorrect: correct };
}
function occasion(id, assessmentId, kind, daysAgo, answers) {
  return {
    occasionId: id,
    assessmentId,
    assessmentKind: kind,
    submittedAt: new Date(Date.parse(NOW) - daysAgo * 24 * 60 * 60 * 1000).toISOString(),
    answers,
  };
}
function observation(objectiveId, accuracy) {
  return {
    objectiveId,
    statement: objectives.find((objective) => objective.id === objectiveId).statement,
    lessonId: objectives.find((objective) => objective.id === objectiveId).lessonId,
    answers: 6,
    correct: Math.round(accuracy * 6),
    accuracy,
    occasions: 2,
    recentOccasionAt: NOW,
    evidenceState: "usable",
    persistent: true,
    persistentGap: accuracy <= IMPROVEMENT_POLICY.gapAccuracy,
  };
}
function activity(assessmentId, kind, objectiveId, status = "published", title = "Practice") {
  return { assessmentId, lessonId: "lesson-a", title, kind, status, objectiveIds: [objectiveId] };
}
function comparison(overrides = {}) {
  return {
    beforeKind: "challenge",
    afterKind: "follow_up",
    rows: [{
      objectiveId: "objective-a",
      statement: objectives[0].statement,
      before: { attempts: 3, correct: 1, accuracy: 0.333 },
      after: { attempts: 3, correct: 2, accuracy: 0.667 },
      deltaPoints: 33.4,
      verdict: "improved",
      reason: null,
    }],
    comparable: 1,
    incompatibleReason: null,
    causalClaim: false,
    ...overrides,
  };
}

/* Policy and normalization */
check(IMPROVEMENT_POLICY.minAnswersPerObjective === 3, "minimum answers must be 3");
check(IMPROVEMENT_POLICY.minDistinctOccasions === 2, "persistent gap needs two occasions");
check(IMPROVEMENT_POLICY.evidenceWindowDays === 30, "evidence window must be 30 days");
check(IMPROVEMENT_POLICY.gapAccuracy === 0.6, "gap threshold must reuse 0.6");
check(normalizeObjectiveObservations({ now: NOW, observations: [], objectives }).length === 0, "empty evidence has no observations");

let rows = normalizeObjectiveObservations({
  now: NOW,
  objectives,
  observations: [occasion("1", "assessment-1", "challenge", 1, [answer("objective-a", false), answer("objective-a", true)])],
});
check(rows.length === 1 && rows[0].evidenceState === "insufficient", "two answers are insufficient");
check(rows[0].persistent === false && rows[0].persistentGap === false, "insufficient evidence cannot be persistent");

rows = normalizeObjectiveObservations({
  now: NOW,
  objectives,
  observations: [occasion("1", "assessment-1", "challenge", 1, [answer("objective-a", false), answer("objective-a", false), answer("objective-a", false)])],
});
check(rows[0].evidenceState === "usable", "three answers are usable");
check(rows[0].occasions === 1 && rows[0].persistent === false, "three answers on one occasion are not persistent");
check(rows[0].persistentGap === false, "one occasion cannot justify a persistent gap");

rows = normalizeObjectiveObservations({
  now: NOW,
  objectives,
  observations: [
    occasion("1", "assessment-1", "challenge", 5, [answer("objective-a", false), answer("objective-a", false), answer("objective-a", false)]),
    occasion("2", "assessment-2", "challenge", 2, [answer("objective-a", false), answer("objective-a", true), answer("objective-a", false)]),
  ],
});
check(rows[0].occasions === 2 && rows[0].persistent === true, "two occasions make evidence persistent");
check(rows[0].persistentGap === true, "low accuracy on two occasions is a persistent gap");

rows = normalizeObjectiveObservations({
  now: NOW,
  objectives,
  observations: [
    occasion("1", "assessment-1", "challenge", 5, [answer("objective-a", false), answer("objective-a", false), answer("objective-a", false)]),
    occasion("2", "assessment-1", "challenge", 2, [answer("objective-a", false), answer("objective-a", false), answer("objective-a", false)]),
  ],
});
check(rows[0].occasions === 1 && rows[0].persistent === false, "a retry of the same assessment is not a second learning occasion");

rows = normalizeObjectiveObservations({
  now: NOW,
  objectives,
  observations: [
    occasion("1", "assessment-1", "challenge", 31, [answer("objective-a", false), answer("objective-a", false), answer("objective-a", false)]),
    occasion("2", "assessment-2", "challenge", 35, [answer("objective-a", false), answer("objective-a", false), answer("objective-a", false)]),
  ],
});
check(rows.length === 0, "evidence older than 30 days is excluded");

rows = normalizeObjectiveObservations({
  now: NOW,
  objectives,
  observations: [
    occasion("1", "assessment-1", "challenge", 30, [answer("objective-a", false), answer("objective-a", false), answer("objective-a", false)]),
  ],
});
check(rows.length === 1, "evidence exactly at the window boundary is accepted");

let malformedOk = true;
try {
  check(normalizeObjectiveObservations({ now: NOW, objectives, observations: [null, { occasionId: "", answers: null }] }).length === 0, "malformed observations are ignored");
  check(normalizeObjectiveObservations({ now: "not-a-date", objectives, observations: [] }).length === 0, "invalid now is rejected");
  check(normalizeObjectiveObservations({ now: NOW, objectives: [null], observations: [] }).length === 0, "malformed objectives are ignored");
  check(normalizeObjectiveObservations(null).length === 0, "null input is rejected");
} catch {
  malformedOk = false;
}
check(malformedOk, "malformed evidence must never throw");

/* Improvement */
let result = assessObjectiveImprovement({ objectiveId: "objective-a", statement: objectives[0].statement, comparison: comparison() });
check(result.status === "comparable-improved", "comparable improvement is recognized");
check(result.deltaPoints === 33.4 && result.limitations.length === 1, "improvement keeps descriptive delta and limitation");

result = assessObjectiveImprovement({
  objectiveId: "objective-a",
  statement: objectives[0].statement,
  comparison: comparison({ incompatibleReason: "Question count drift" }),
});
check(result.status === "incomparable" && result.limitations.length === 1, "incomparable comparison yields no improvement conclusion");

result = assessObjectiveImprovement({
  objectiveId: "objective-a",
  statement: objectives[0].statement,
  comparison: comparison({ beforeKind: "practice", afterKind: "follow_up" }),
});
check(result.status === "incomparable", "practice and follow-up are not a comparable pair");

result = assessObjectiveImprovement({
  objectiveId: "objective-a",
  statement: objectives[0].statement,
  comparison: comparison({ causalClaim: true }),
});
check(result.status === "incomparable", "causal comparison is rejected");

result = assessObjectiveImprovement({
  objectiveId: "objective-a",
  statement: objectives[0].statement,
  comparison: comparison({
    rows: [{
      objectiveId: "objective-a", statement: objectives[0].statement,
      before: { attempts: 2, correct: 1, accuracy: 0.5 },
      after: { attempts: 2, correct: 1, accuracy: 0.5 },
      deltaPoints: null, verdict: "not-comparable", reason: "Only 2 answers",
    }],
  }),
});
check(result.status === "incomparable", "not-comparable row yields no conclusion");

result = assessObjectiveImprovement({
  objectiveId: "objective-b",
  statement: objectives[1].statement,
  comparison: comparison(),
});
check(result.status === "insufficient", "missing comparison row yields insufficient");

result = assessObjectiveImprovement(null);
check(result.status === "insufficient", "malformed comparison input is handled");

/* Recommendation selection */
let candidates = selectRecommendationCandidates({
  now: NOW,
  observations: [observation("objective-a", 0.33)],
  activities: [activity("assessment-practice", "practice", "objective-a")],
});
check(candidates.length === 1, "persistent gap with published practice yields one candidate");
check(candidates[0].activityKind === "practice" && candidates[0].evidence.answers === 6, "candidate uses aggregate evidence only");
check(candidates[0].limitations.includes(IMPROVEMENT_LIMITATION), "candidate carries limitation");
check(/could help|guidance/i.test(candidates[0].rationale) && !/behind|failed|caused|because of/i.test(candidates[0].rationale), "rationale is neutral and non-causal");

candidates = selectRecommendationCandidates({
  now: NOW,
  observations: [observation("objective-a", 0.33)],
  activities: [{
    assessmentId: "assessment-practice",
    lessonId: "lesson-a",
    title: "Practice",
    kind: "practice",
    status: "published",
    objectiveIds: ["objective-a"],
  }, {
    assessmentId: "assessment-challenge",
    lessonId: "lesson-a",
    title: "Challenge",
    kind: "challenge",
    status: "published",
    objectiveIds: ["objective-a"],
  }],
});
check(candidates.length === 1 && candidates[0].activityKind === "practice", "published practice is preferred over challenge");

candidates = selectRecommendationCandidates({
  now: NOW,
  observations: [observation("objective-a", 0.33)],
  activities: [activity("assessment-followup", "follow_up", "objective-a")],
});
check(candidates.length === 0, "follow-up-only activity is never recommended first");

candidates = selectRecommendationCandidates({
  now: NOW,
  observations: [observation("objective-a", 0.33)],
  activities: [activity("assessment-practice", "practice", "objective-a", "draft")],
});
check(candidates.length === 0, "unpublished activity yields no recommendation");

candidates = selectRecommendationCandidates({
  now: NOW,
  observations: [observation("objective-a", 0.33)],
  activities: [],
});
check(candidates.length === 0, "missing activity yields no recommendation");

candidates = selectRecommendationCandidates({
  now: NOW,
  observations: [observation("objective-a", 0.33)],
  activities: [activity("assessment-practice", "practice", "objective-a")],
  existingRecommendations: [{ objectiveId: "objective-a", status: "active" }],
});
check(candidates.length === 0, "active duplicate recommendation is suppressed");

candidates = selectRecommendationCandidates({
  now: NOW,
  observations: [observation("objective-a", 0.33)],
  activities: [activity("assessment-practice", "practice", "objective-a")],
  dismissedRecommendations: [{ objectiveId: "objective-a", dismissedAt: new Date(Date.parse(NOW) - 2 * 24 * 60 * 60 * 1000).toISOString() }],
});
check(candidates.length === 0, "recently dismissed recommendation is suppressed");

candidates = selectRecommendationCandidates({
  now: NOW,
  observations: [observation("objective-a", 0.33)],
  activities: [activity("assessment-practice", "practice", "objective-a")],
  dismissedRecommendations: [{ objectiveId: "objective-a", dismissedAt: new Date(Date.parse(NOW) - 20 * 24 * 60 * 60 * 1000).toISOString() }],
});
check(candidates.length === 1, "old dismissal cooldown allows a new recommendation");

candidates = selectRecommendationCandidates({
  now: NOW,
  observations: [
    observation("objective-a", 0.33),
    observation("objective-a", 0.32),
    observation("objective-b", 0.4),
  ],
  activities: [activity("assessment-a", "practice", "objective-a"), activity("assessment-b", "practice", "objective-b")],
});
check(candidates.length <= IMPROVEMENT_POLICY.maxRecommendations, "recommendation cap is enforced");
check(new Set(candidates.map((candidate) => candidate.objectiveId)).size === candidates.length, "at most one recommendation per objective");

let malformedSelectOk = true;
try {
  check(selectRecommendationCandidates(null).length === 0, "null recommendation input is rejected");
  check(selectRecommendationCandidates({ now: NOW, observations: [observation("objective-a", 0.33)], activities: [null] }).length === 0, "malformed activities are ignored");
} catch {
  malformedSelectOk = false;
}
check(malformedSelectOk, "malformed recommendation input must never throw");

if (failures.length) {
  console.log("FAILED");
  for (const failure of failures) console.log(" -", failure);
  process.exit(1);
}
console.log(`PASSED: ${checks} learning-improvement checks (evidence policy, improvement, recommendation safety)`);
