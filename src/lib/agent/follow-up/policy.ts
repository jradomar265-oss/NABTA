import { accuracyOf, objectiveStatus, THRESHOLDS, type ObjectiveFact } from "@/lib/learning/analysis";
import type { PlanSummary } from "@/lib/learning/plans";

/**
 * What the learning follow-up agent may see and what it may conclude.
 * Pure functions: the same rules guard the live model, drive offline mode and are tested.
 */

export type ObjectiveResult = {
  /** Short name the model uses instead of a database id. */
  ref: string;
  objectiveId: string;
  lessonId: string;
  lesson: string;
  objective: string;
  /** Where the newest usable answers come from. */
  source: "first check" | "follow-up";
  answers: number;
  students: number;
  correctPercent: number | null;
  status: ObjectiveFact["status"];
  commonMistake: { question: string; chosen: string; times: number } | null;
};

export type Practice = {
  ref: string;
  practiceId: string;
  objectiveRef: string | null;
  objective: string;
  state: "waiting for teacher" | "with students" | "closed" | "declined";
  followUpStudents: number;
  readyToCompare: boolean;
};

export type ClassResults = {
  students: number;
  studentsWithAnswers: number;
  objectives: ObjectiveResult[];
  /** Counts from the students' own plans, no names. Null when the plans could not be read. */
  plans?: PlanSummary | null;
};

export type Comparison = {
  practiceId: string;
  objective: string;
  comparable: boolean;
  beforePercent: number | null;
  afterPercent: number | null;
  beforeAnswers: number;
  afterAnswers: number;
  /** Students who did both checks. Only their answers are compared. */
  students: number;
  changePoints: number | null;
  notes: string[];
};

export const DECISIONS = ["practice_ready", "gap_found", "result_ready", "need_more_answers", "no_gap", "cannot_continue"] as const;
export type Decision = (typeof DECISIONS)[number];

/** Everything the agent has learned so far in one run. */
export type RunState = {
  /** False when the class's plan covers reading results only. */
  canPractise: boolean;
  results: ClassResults | null;
  practices: Practice[] | null;
  draftedId: string | null;
  draftedRef: string | null;
  draftRefusal: string | null;
  comparison: Comparison | null;
};

export const emptyState = (canPractise = true): RunState => ({ canPractise, results: null, practices: null, draftedId: null, draftedRef: null, draftRefusal: null, comparison: null });

export type AnswerFact = { questionId: string; studentId: string; choiceIndex: number; isCorrect: boolean };
export type QuestionFact = { id: string; prompt: string; options: string[] };

const enough = (answers: AnswerFact[]) =>
  answers.length >= THRESHOLDS.minAttemptsForHypothesis && new Set(answers.map((answer) => answer.studentId)).size >= THRESHOLDS.minStudentsForClassJudgement;

/** Numbers for one objective. `followUps` is newest first; a follow-up replaces the first check once it has enough answers. */
export function objectiveResult(
  objective: Pick<ObjectiveResult, "ref" | "objectiveId" | "lessonId" | "lesson" | "objective">,
  questions: QuestionFact[],
  firstCheck: AnswerFact[],
  followUps: AnswerFact[][],
): ObjectiveResult {
  const newest = followUps.find(enough);
  const answers = newest ?? firstCheck;
  const correct = answers.filter((answer) => answer.isCorrect).length;
  const accuracy = accuracyOf(correct, answers.length);
  const students = new Set(answers.map((answer) => answer.studentId)).size;
  const status = answers.length > 0 && students < THRESHOLDS.minStudentsForClassJudgement ? "needs-more-evidence" : objectiveStatus(answers.length, accuracy);

  const wrong = new Map<string, { question: string; chosen: string; times: number }>();
  for (const answer of answers) {
    const question = questions.find((item) => item.id === answer.questionId);
    const chosen = question?.options[answer.choiceIndex];
    if (answer.isCorrect || !question || !chosen) continue;
    const key = `${question.id}:${answer.choiceIndex}`;
    wrong.set(key, { question: question.prompt, chosen, times: (wrong.get(key)?.times ?? 0) + 1 });
  }
  const worst = [...wrong.values()].sort((a, b) => b.times - a.times)[0];
  return {
    ...objective,
    source: newest ? "follow-up" : "first check",
    answers: answers.length,
    students,
    correctPercent: accuracy === null ? null : Math.round(accuracy * 100),
    status,
    // One wrong answer is a slip, and could point at one student.
    commonMistake: worst && worst.times >= 2 ? worst : null,
  };
}

export const isOpen = (practice: Practice) => practice.state === "waiting for teacher" || practice.state === "with students";

/** Weak objectives with enough answers and no open practice, weakest first. */
export function untreatedGaps(state: RunState): ObjectiveResult[] {
  const open = new Set((state.practices ?? []).filter(isOpen).map((practice) => practice.objectiveRef));
  return (state.results?.objectives ?? [])
    .filter((item) => item.status === "gap" && !open.has(item.ref))
    .sort((a, b) => (a.correctPercent ?? 0) - (b.correctPercent ?? 0) || b.answers - a.answers);
}

/** Why a draft is refused, or null. The model cannot override this. */
export function draftRefusal(state: RunState, ref: string): string | null {
  if (!state.results || !state.practices) return "Read the class results and the existing practice first.";
  if (!state.canPractise) return "The plan of this class does not include practice.";
  if (state.draftedId) return "Only one practice can be prepared in a run.";
  if (state.draftRefusal) return "The practice could not be saved in this run.";
  const objective = state.results.objectives.find((item) => item.ref === ref);
  if (!objective) return "That objective is not in this class.";
  if (objective.status === "not-assessed" || objective.status === "needs-more-evidence") {
    return `There are not enough answers on this objective: ${objective.answers} from ${objective.students} student${objective.students === 1 ? "" : "s"}. At least ${THRESHOLDS.minAttemptsForHypothesis} answers from ${THRESHOLDS.minStudentsForClassJudgement} students are needed.`;
  }
  if (objective.status !== "gap") return `The class answered ${objective.correctPercent}% correctly on this objective, so it is not a gap.`;
  if (state.practices.some((practice) => practice.objectiveRef === ref && isOpen(practice))) return "There is already open practice for this objective.";
  return null;
}

/** What the agent can still do, added to every refusal so that it does not guess. */
export function allowedNow(state: RunState): string {
  if (!state.results || !state.practices) return "";
  const gap = !state.canPractise || state.draftedId || state.draftRefusal ? undefined : untreatedGaps(state)[0];
  const ready = !state.canPractise || state.comparison ? undefined : state.practices.find((practice) => practice.readyToCompare);
  const options = [
    ready && `compare_result for ${ready.ref}`,
    gap && `draft_practice for ${gap.ref}`,
    ...DECISIONS.filter((decision) => decisionRefusal(state, decision) === null).map((decision) => `finish with ${decision}`),
  ].filter(Boolean);
  return ` You can now: ${options.join(", or ")}.`;
}

/** Why a conclusion does not match what the tools returned, or null. */
export function decisionRefusal(state: RunState, decision: Decision): string | null {
  if (!state.results || !state.practices) return "Read the class results and the existing practice before deciding.";
  if (decision === "cannot_continue") return state.draftRefusal ? null : "Nothing is blocking you. Choose the decision that matches the class data.";
  const objectives = state.results.objectives;
  const thin = objectives.some((item) => item.status === "not-assessed" || item.status === "needs-more-evidence");
  if (decision === "practice_ready") {
    return state.draftedId || state.practices.some((practice) => practice.state === "waiting for teacher") ? null : "No practice is waiting for the teacher.";
  }
  if (decision === "gap_found") {
    if (state.canPractise) return "Prepare practice for the gap instead of only naming it.";
    return untreatedGaps(state).length ? null : "No objective is weak without open practice.";
  }
  if (decision === "result_ready") return state.comparison ? null : "No comparison was made in this run.";
  if (decision === "need_more_answers") {
    return thin || objectives.length === 0 || state.practices.some((practice) => practice.state === "with students" && !practice.readyToCompare)
      ? null : "Every objective has enough answers.";
  }
  return untreatedGaps(state).length > 0 ? "At least one objective is weak and has no open practice." : thin ? "Some objectives do not have enough answers yet, so this cannot be said." : null;
}

/** The result in words. Code writes it, so it never claims a cause or compares checks that differ. */
export function comparisonMessage({ beforePercent, afterPercent, comparable, notes }: Comparison): string {
  return comparable
    ? `Correct answers went from ${beforePercent}% to ${afterPercent}% on this objective. This is a change between two checks, not proof of its cause.`
    : `The two checks cannot be compared fairly. ${notes[0] ?? ""}`.trim();
}

/** The most common wrong answer, as counted. The model never describes mistakes itself, because it invents them. */
export const mistakeFocus = ({ commonMistake }: ObjectiveResult): string =>
  commonMistake ? `Many chose "${commonMistake.chosen}" for "${commonMistake.question}"` : "";

const topic = (item: ObjectiveResult, arabic: boolean) =>
  `${item.objective.replace(/\.\s*$/, "")} (${arabic ? `${item.correctPercent}% من ${item.answers} إجابة صحيحة` : `${item.correctPercent}% of ${item.answers} answers were correct`})`;

/** What the class needs help with, in words. Code writes it, so it says only what was measured. */
export function gapMessage(state: RunState, decision: "practice_ready" | "gap_found", arabic: boolean): string {
  if (decision === "gap_found") {
    const gaps = untreatedGaps(state).slice(0, 3).map((item) => topic(item, arabic)).join("; ");
    return arabic ? `يحتاج الصف إلى مساعدة في: ${gaps}.` : `This class needs help with: ${gaps}.`;
  }
  const drafted = state.results?.objectives.find((item) => item.ref === state.draftedRef);
  if (!drafted) return arabic ? "يوجد تدريب ينتظر مراجعتك، لذلك لم يُعدّ تدريب جديد." : "Practice is already waiting for your review, so nothing new was prepared.";
  return arabic
    ? `يحتاج الصف إلى مساعدة في: ${topic(drafted, true)}. التدريب جاهز لمراجعتك، ولا يراه الطلاب بعد.`
    : `This class needs help with: ${topic(drafted, false)}. Practice is ready for your review. Students cannot see it yet.`;
}

export type NextStep =
  | { tool: "class_results" | "practice_list"; input: Record<string, never> }
  | { tool: "draft_practice"; input: { objective: string } }
  | { tool: "compare_result"; input: { practice: string } }
  | { tool: "finish"; input: { decision: Decision; message: string } };

/** The fixed rules used when no live model is configured. */
export function nextStep(state: RunState): NextStep {
  const finish = (decision: Decision, message: string): NextStep => ({ tool: "finish", input: { decision, message } });
  if (!state.results) return { tool: "class_results", input: {} };
  if (!state.practices) return { tool: "practice_list", input: {} };
  if (state.comparison) return finish("result_ready", comparisonMessage(state.comparison));
  const ready = state.canPractise && state.practices.find((practice) => practice.readyToCompare);
  if (ready) return { tool: "compare_result", input: { practice: ready.ref } };
  if (state.draftedId) return finish("practice_ready", gapMessage(state, "practice_ready", false));
  if (state.draftRefusal) return finish("cannot_continue", state.draftRefusal);
  if (state.practices.some((practice) => practice.state === "waiting for teacher")) return finish("practice_ready", gapMessage(state, "practice_ready", false));
  const gap = untreatedGaps(state)[0];
  if (gap && !state.canPractise) return finish("gap_found", gapMessage(state, "gap_found", false));
  if (gap) return { tool: "draft_practice", input: { objective: gap.ref } };
  if (decisionRefusal(state, "need_more_answers") === null) return finish("need_more_answers", "There are not enough answers yet to say where the class needs help.");
  return finish("no_gap", "No objective is weak enough to need practice now.");
}