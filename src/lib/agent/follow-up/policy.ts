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

/**
 * Refusal text. The model reads it, and the teacher sees it on the run page as the step's
 * detail, so it follows the teacher's interface language. Tool names and decision values
 * are identifiers and stay in English.
 */
const REFUSALS = {
  en: {
    readFirst: "Read the class results and the existing practice first.", // i18n-ignore
    noPractice: "The plan of this class does not include practice.", // i18n-ignore
    onlyOne: "Only one practice can be prepared in a run.", // i18n-ignore
    notSaved: "The practice could not be saved in this run.", // i18n-ignore
    notInClass: "That objective is not in this class.", // i18n-ignore
    notEnough: (answers: number, students: number) =>
      `There are not enough answers on this objective: ${answers} from ${students} student${students === 1 ? "" : "s"}. At least ${THRESHOLDS.minAttemptsForHypothesis} answers from ${THRESHOLDS.minStudentsForClassJudgement} students are needed.`,
    notAGap: (percent: number | null) => `The class answered ${percent}% correctly on this objective, so it is not a gap.`, // i18n-ignore
    alreadyOpen: "There is already open practice for this objective.", // i18n-ignore
    readBeforeDeciding: "Read the class results and the existing practice before deciding.", // i18n-ignore
    nothingBlocking: "Nothing is blocking you. Choose the decision that matches the class data.", // i18n-ignore
    noneWaiting: "No practice is waiting for the teacher.", // i18n-ignore
    prepareInstead: "Prepare practice for the gap instead of only naming it.", // i18n-ignore
    noWeak: "No objective is weak without open practice.", // i18n-ignore
    noComparison: "No comparison was made in this run.", // i18n-ignore
    allEnough: "Every objective has enough answers.", // i18n-ignore
    weakUntreated: "At least one objective is weak and has no open practice.", // i18n-ignore
    someThin: "Some objectives do not have enough answers yet, so this cannot be said.", // i18n-ignore
  },
  ar: {
    readFirst: "اقرأ نتائج الفصل والتدريب الموجود أولًا.",
    noPractice: "لا تشمل خطة هذا الفصل التدريب.",
    onlyOne: "لا يُعَدّ في التشغيل الواحد إلا تدريب واحد.",
    notSaved: "تعذّر حفظ التدريب في هذا التشغيل.",
    notInClass: "هذا الهدف ليس في هذا الفصل.",
    notEnough: (answers: number, students: number) =>
      `لا توجد إجابات كافية عن هذا الهدف: الإجابات ${answers}، والطلاب ${students}. المطلوب ${THRESHOLDS.minAttemptsForHypothesis} إجابات على الأقل من ${THRESHOLDS.minStudentsForClassJudgement} طلاب.`,
    notAGap: (percent: number | null) => `أجاب الفصل إجابة صحيحة بنسبة ${percent}% عن هذا الهدف، فهو ليس موضع ضعف.`,
    alreadyOpen: "يوجد تدريب مفتوح لهذا الهدف.",
    readBeforeDeciding: "اقرأ نتائج الفصل والتدريب الموجود قبل اتخاذ القرار.",
    nothingBlocking: "لا شيء يمنعك من المتابعة. اختر القرار الذي يوافق بيانات الفصل.",
    noneWaiting: "لا يوجد تدريب ينتظر المعلم.",
    prepareInstead: "جهّز تدريبًا لموضع الضعف بدل الاكتفاء بذكره.",
    noWeak: "لا يوجد هدف ضعيف بلا تدريب مفتوح.",
    noComparison: "لم تُجرَ أي مقارنة في هذا التشغيل.",
    allEnough: "لكل هدف إجابات كافية.",
    weakUntreated: "يوجد هدف ضعيف واحد على الأقل بلا تدريب مفتوح.",
    someThin: "بعض الأهداف ليس لها إجابات كافية بعد، لذلك لا يمكن قول ذلك.",
  },
};

/** Why a draft is refused, or null. The model cannot override this. */
export function draftRefusal(state: RunState, ref: string, arabic = false): string | null {
  const t = arabic ? REFUSALS.ar : REFUSALS.en;
  if (!state.results || !state.practices) return t.readFirst;
  if (!state.canPractise) return t.noPractice;
  if (state.draftedId) return t.onlyOne;
  if (state.draftRefusal) return t.notSaved;
  const objective = state.results.objectives.find((item) => item.ref === ref);
  if (!objective) return t.notInClass;
  if (objective.status === "not-assessed" || objective.status === "needs-more-evidence") {
    return t.notEnough(objective.answers, objective.students);
  }
  if (objective.status !== "gap") return t.notAGap(objective.correctPercent);
  if (state.practices.some((practice) => practice.objectiveRef === ref && isOpen(practice))) return t.alreadyOpen;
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
export function decisionRefusal(state: RunState, decision: Decision, arabic = false): string | null {
  const t = arabic ? REFUSALS.ar : REFUSALS.en;
  if (!state.results || !state.practices) return t.readBeforeDeciding;
  if (decision === "cannot_continue") return state.draftRefusal ? null : t.nothingBlocking;
  const objectives = state.results.objectives;
  const thin = objectives.some((item) => item.status === "not-assessed" || item.status === "needs-more-evidence");
  if (decision === "practice_ready") {
    return state.draftedId || state.practices.some((practice) => practice.state === "waiting for teacher") ? null : t.noneWaiting;
  }
  if (decision === "gap_found") {
    if (state.canPractise) return t.prepareInstead;
    return untreatedGaps(state).length ? null : t.noWeak;
  }
  if (decision === "result_ready") return state.comparison ? null : t.noComparison;
  if (decision === "need_more_answers") {
    return thin || objectives.length === 0 || state.practices.some((practice) => practice.state === "with students" && !practice.readyToCompare)
      ? null : t.allEnough;
  }
  return untreatedGaps(state).length > 0 ? t.weakUntreated : thin ? t.someThin : null;
}
/**
 * The result in words. Code writes it, so it never claims a cause or compares checks that differ.
 * `arabic` follows the interface language of the teacher who started the run.
 */
export function comparisonMessage({ beforePercent, afterPercent, comparable, notes }: Comparison, arabic = false): string {
  if (arabic) {
    return comparable
      ? `تغيّرت نسبة الإجابات الصحيحة عن هذا الهدف من ${beforePercent}% إلى ${afterPercent}%. هذا تغيّر بين تحققين، وليس دليلًا على سببه.`
      : `لا يمكن المقارنة بين التحققين مقارنة عادلة. ${notes[0] ?? ""}`.trim();
  }
  return comparable
    ? `Correct answers went from ${beforePercent}% to ${afterPercent}% on this objective. This is a change between two checks, not proof of its cause.` // i18n-ignore
    : `The two checks cannot be compared fairly. ${notes[0] ?? ""}`.trim(); // i18n-ignore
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
    return arabic ? `يحتاج الفصل إلى مساعدة في: ${gaps}.` : `This class needs help with: ${gaps}.`; // i18n-ignore
  }
  const drafted = state.results?.objectives.find((item) => item.ref === state.draftedRef);
  if (!drafted) return arabic ? "يوجد تدريب ينتظر مراجعتك، لذلك لم يُعدّ تدريب جديد." : "Practice is already waiting for your review, so nothing new was prepared."; // i18n-ignore
  return arabic
    ? `يحتاج الفصل إلى مساعدة في: ${topic(drafted, true)}. التدريب جاهز لمراجعتك، ولا يراه الطلاب بعد.`
    : `This class needs help with: ${topic(drafted, false)}. Practice is ready for your review. Students cannot see it yet.`; // i18n-ignore
}

export type NextStep =
  | { tool: "class_results" | "practice_list"; input: Record<string, never> }
  | { tool: "draft_practice"; input: { objective: string } }
  | { tool: "compare_result"; input: { practice: string } }
  | { tool: "finish"; input: { decision: Decision; message: string } };

/** The fixed rules used when no live model is configured. `arabic` sets the language of the finish message. */
export function nextStep(state: RunState, arabic = false): NextStep {
  const finish = (decision: Decision, message: string): NextStep => ({ tool: "finish", input: { decision, message } });
  if (!state.results) return { tool: "class_results", input: {} };
  if (!state.practices) return { tool: "practice_list", input: {} };
  if (state.comparison) return finish("result_ready", comparisonMessage(state.comparison, arabic));
  const ready = state.canPractise && state.practices.find((practice) => practice.readyToCompare);
  if (ready) return { tool: "compare_result", input: { practice: ready.ref } };
  if (state.draftedId) return finish("practice_ready", gapMessage(state, "practice_ready", arabic));
  if (state.draftRefusal) return finish("cannot_continue", state.draftRefusal);
  if (state.practices.some((practice) => practice.state === "waiting for teacher")) return finish("practice_ready", gapMessage(state, "practice_ready", arabic));
  const gap = untreatedGaps(state)[0];
  if (gap && !state.canPractise) return finish("gap_found", gapMessage(state, "gap_found", arabic));
  if (gap) return { tool: "draft_practice", input: { objective: gap.ref } };
  if (decisionRefusal(state, "need_more_answers") === null) return finish("need_more_answers", arabic
    ? "لا توجد إجابات كافية بعد لتحديد ما يحتاج الفصل إلى المساعدة فيه."
    : "There are not enough answers yet to say where the class needs help."); // i18n-ignore
  return finish("no_gap", arabic ? "لا يوجد هدف ضعيف إلى حدّ يستدعي التدريب الآن." : "No objective is weak enough to need practice now."); // i18n-ignore
}