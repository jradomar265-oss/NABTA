import {
  parseObservations,
  type LearningAnalysisRun,
  type LearningAnalyst,
  type LearningObservations,
  type Observation,
} from "./analysis";
import type { AnalysisFacts } from "@/lib/learning/analysis";
import type { EducationContext } from "../education/context";
import { pickLanguage, type Locale } from "./language";
import { AiAnalysisError } from "./types";

/**
 * Everything the mock writes, in both interface languages. English is the original
 * wording, unchanged; Arabic says the same and no more. Counted nouns in Arabic are
 * written as "label: number" so no plural form has to be guessed.
 */
const TEXT = {
  en: {
    empty: (classroom: string) => `No student has answered the challenge for ${classroom} yet, so there is nothing to interpret.`, // i18n-ignore
    noAnswers: "No answers recorded.", // i18n-ignore
    evidence: (correct: number, attempts: number, percent: number, students: number) =>
      `${correct} of ${attempts} answers correct (${percent}%) from ${students} student(s).`,
    strength: (statement: string) => `The class showed secure work on "${statement}".`,
    distractor: (text: string, count: number) =>
      ` The wrong answer chosen most often was "${text}" (${count} times), which suggests a shared misconception worth addressing.`,
    gap: (statement: string) => `"${statement}" is not yet secure for this class.`,
    needsMore: (statement: string) => `"${statement}" needs more answers before anything can be said about it.`,
    needsMoreEvidence: (attempts: number, needed: number) => `Only ${attempts} answer(s) recorded; ${needed} are needed.`,
    notAssessed: (statement: string) => `"${statement}" has not been assessed yet.`,
    notAssessedEvidence: (needed: number) => `No answers recorded for this objective (0 of ${needed} needed).`, // i18n-ignore
    optionSpread: (option: number, count: number) => `option ${option} chosen ${count} time(s)`,
    listSeparator: ", ",
    tooHard: (percent: number) =>
      `This question was answered correctly only ${percent}% of the time, so it may be testing something the lesson did not settle.`, // i18n-ignore
    tooEasy: "Almost everyone answered this question correctly, so it tells you little about who needs help.", // i18n-ignore
    itemEvidence: (correct: number, attempts: number, percent: number, spread: string) => `${correct}/${attempts} correct (${percent}%); ${spread}.`,
    easier: `Accuracy is low enough that the next set should rehearse the same objective with more scaffolding before raising demand.`, // i18n-ignore
    harder: "Every assessed objective is secure on this evidence, so the next set can add a step of difficulty.", // i18n-ignore
    keep: "The current demand looks appropriate; more evidence is needed before changing it.", // i18n-ignore
    scope: "Based on one assessment of one class; it describes these answers, not the students' ability in general.", // i18n-ignore
    summary: (classroom: string, correct: number, answers: number, percent: number, objectives: number, strengths: number, gaps: number) =>
      `${classroom}: ${correct} of ${answers} answers correct (${percent}%) across ${objectives} objectives. ${strengths} secure area(s), ${gaps} area(s) needing practice.`,
  },
  ar: {
    empty: (classroom: string) => `لم يُجب أي طالب في ${classroom} عن التحدي بعد، لذلك لا يوجد ما يمكن تفسيره.`,
    noAnswers: "لا إجابات مسجّلة.",
    evidence: (correct: number, attempts: number, percent: number, students: number) =>
      `الإجابات الصحيحة ${correct} من ${attempts} (${percent}%)، وعدد الطلاب الذين أجابوا: ${students}.`,
    strength: (statement: string) => `أظهر الفصل إتقانًا ثابتًا في «${statement}».`,
    distractor: (text: string, count: number) =>
      ` أكثر إجابة خاطئة اختيارًا هي «${text}» (عدد مرات اختيارها: ${count})، وهذا يشير إلى فهم خاطئ مشترك يستحق المعالجة.`,
    gap: (statement: string) => `لم يُتقن هذا الفصل «${statement}» بعد.`,
    needsMore: (statement: string) => `يحتاج «${statement}» إلى إجابات أكثر قبل الحكم عليه.`,
    needsMoreEvidence: (attempts: number, needed: number) => `عدد الإجابات المسجّلة ${attempts} فقط، والمطلوب ${needed}.`,
    notAssessed: (statement: string) => `لم يُقيَّم «${statement}» بعد.`,
    notAssessedEvidence: (needed: number) => `لا إجابات مسجّلة لهذا الهدف (0 من ${needed} مطلوبة).`,
    optionSpread: (option: number, count: number) => `عدد مرات اختيار الخيار ${option}: ${count}`,
    listSeparator: "، ",
    tooHard: (percent: number) =>
      `لم تتجاوز نسبة الإجابات الصحيحة عن هذا السؤال ${percent}%، لذلك قد يقيس شيئًا لم يحسمه الدرس.`,
    tooEasy: "أجاب الجميع تقريبًا عن هذا السؤال إجابة صحيحة، لذلك لا يكشف كثيرًا عمّن يحتاج إلى مساعدة.",
    itemEvidence: (correct: number, attempts: number, percent: number, spread: string) => `${correct}/${attempts} صحيحة (${percent}%)؛ ${spread}.`,
    easier: "نسبة الدقة منخفضة بما يكفي لأن تعيد المجموعة التالية تدريب الهدف نفسه مع دعم أكبر قبل رفع مستوى الصعوبة.",
    harder: "كل هدف قُيِّم متقَن وفق هذه الأدلة، لذلك يمكن أن تضيف المجموعة التالية درجة من الصعوبة.",
    keep: "مستوى الصعوبة الحالي يبدو مناسبًا، ونحتاج إلى أدلة أكثر قبل تغييره.",
    scope: "يستند هذا إلى تقييم واحد لفصل واحد؛ فهو يصف هذه الإجابات، لا قدرة الطلاب عمومًا.",
    summary: (classroom: string, correct: number, answers: number, percent: number, objectives: number, strengths: number, gaps: number) =>
      `${classroom}: الإجابات الصحيحة ${correct} من ${answers} (${percent}%)، وعدد الأهداف ${objectives}. مجالات متقنة: ${strengths}، ومجالات تحتاج إلى تدريب: ${gaps}.`,
  },
};

/**
 * Deterministic stand-in for the learning analyst.
 *
 * It reads only the computed fact sheet and writes observations straight from the
 * thresholds, so it can never say more than the numbers support. Its output goes
 * through the same validator as a live model, including the rule that thin facts
 * must be reported as insufficient.
 */
export const mockLearningAnalyst: LearningAnalyst = {
  id: "mock",
  label: "Mock analyst (deterministic, no model call)",
  isMock: true,

  async analyse(facts: AnalysisFacts, _context?: EducationContext | null, locale?: Locale): Promise<LearningAnalysisRun> {
    void _context;
    const started = Date.now();
    const t = pickLanguage(TEXT, locale);

    if (facts.totals.answers === 0) {
      const empty: LearningObservations = {
        summary: t.empty(facts.classroom.name),
        observations: [],
        challengeItems: [],
        difficultyRecommendation: null,
        limitations: [facts.insufficientReasons[0] ?? t.noAnswers],
        insufficientEvidence: true,
      };
      const parsed = parseObservations(empty, facts);
      if (!parsed.ok) throw new AiAnalysisError("The analysis failed validation.", `mock:invalid-output: ${parsed.reason}`);
      return { observations: parsed.value, provider: "mock", model: "deterministic-rules", durationMs: Date.now() - started, repaired: false };
    }

    const observations: Observation[] = [];

    for (const objective of facts.objectives) {
      const percent = objective.accuracy === null ? 0 : Math.round(objective.accuracy * 100);
      const evidence = t.evidence(objective.correct, objective.attempts, percent, objective.studentsAttempted);
      const confidence: Observation["confidence"] = objective.attempts >= 8 ? "high" : objective.attempts >= 5 ? "moderate" : "low";

      if (objective.status === "strength") {
        observations.push({
          kind: "strength",
          objectiveId: objective.objectiveId,
          statement: t.strength(objective.statement),
          evidence,
          confidence,
        });
      } else if (objective.status === "gap") {
        const distractor = objective.topDistractor ? t.distractor(objective.topDistractor.text, objective.topDistractor.count) : "";
        observations.push({
          kind: "gap",
          objectiveId: objective.objectiveId,
          statement: t.gap(objective.statement),
          evidence: `${evidence}${distractor}`,
          confidence,
        });
      } else if (objective.status === "needs-more-evidence") {
        observations.push({
          kind: "insufficient",
          objectiveId: objective.objectiveId,
          statement: t.needsMore(objective.statement),
          evidence: t.needsMoreEvidence(objective.attempts, facts.thresholds.minAttemptsForHypothesis),
          confidence: "low",
        });
      } else if (objective.status === "not-assessed") {
        observations.push({
          kind: "insufficient",
          objectiveId: objective.objectiveId,
          statement: t.notAssessed(objective.statement),
          evidence: t.notAssessedEvidence(facts.thresholds.minAttemptsForHypothesis),
          confidence: "low",
        });
      }
    }

    // Gaps and strengths are actionable; "needs more evidence" is context. Keep that
    // order so truncation never hides the findings a teacher can act on.
    const priority: Record<Observation["kind"], number> = { gap: 0, strength: 1, insufficient: 2 };
    observations.sort((left, right) => priority[left.kind] - priority[right.kind]);

    const strengths = observations.filter((observation) => observation.kind === "strength").length;
    const gaps = observations.filter((observation) => observation.kind === "gap").length;

    // Comment on how the QUESTIONS behaved, from the option counts alone.
    const challengeItems: LearningObservations["challengeItems"] = [];
    for (const question of facts.questions) {
      if (question.evidenceState !== "usable") continue;
      const percent = question.accuracy === null ? 0 : Math.round(question.accuracy * 100);
      const spread = question.optionCounts.map((count, index) => t.optionSpread(index + 1, count)).join(t.listSeparator);
      if (question.status === "too-hard") {
        challengeItems.push({
          questionId: question.questionId,
          statement: t.tooHard(percent),
          evidence: t.itemEvidence(question.correct, question.attempts, percent, spread),
          confidence: question.attempts >= 8 ? "moderate" : "low",
        });
      } else if (question.status === "too-easy") {
        challengeItems.push({
          questionId: question.questionId,
          statement: t.tooEasy,
          evidence: t.itemEvidence(question.correct, question.attempts, percent, spread),
          confidence: question.attempts >= 8 ? "moderate" : "low",
        });
      }
      if (challengeItems.length >= 5) break;
    }

    const hasGap = facts.objectives.some((objective) => objective.status === "gap");
    const allSecure = facts.objectives.every((objective) => objective.status === "strength" || objective.status === "not-assessed");
    const tooHard = facts.questions.some((question) => question.status === "too-hard");

    const difficultyRecommendation: LearningObservations["difficultyRecommendation"] =
      facts.evidenceState !== "usable"
        ? null
        : hasGap || tooHard
          ? { direction: "easier", reason: t.easier }
          : allSecure
            ? { direction: "harder", reason: t.harder }
            : { direction: "keep", reason: t.keep };

    const limitations = [
      ...facts.insufficientReasons,
      t.scope,
    ].slice(0, 4);

    const candidate: LearningObservations = {
      summary: t.summary(
        facts.classroom.name,
        facts.totals.correct,
        facts.totals.answers,
        Math.round((facts.totals.accuracy ?? 0) * 100),
        facts.objectives.length,
        strengths,
        gaps,
      ),
      observations: observations.slice(0, 6),
      challengeItems,
      difficultyRecommendation,
      limitations,
      insufficientEvidence: facts.evidenceState !== "usable",
    };

    const parsed = parseObservations(candidate, facts);
    if (!parsed.ok) {
      throw new AiAnalysisError("The analysis failed validation.", `mock:invalid-output: ${parsed.reason}`);
    }

    return {
      observations: parsed.value,
      provider: "mock",
      model: "deterministic-rules",
      durationMs: Date.now() - started,
      repaired: false,
    };
  },
};
