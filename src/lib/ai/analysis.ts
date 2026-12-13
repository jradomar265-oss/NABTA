import { z } from "zod";

import { promptContextBlock, type EducationContext } from "../education/context";
import { DEFAULT_OUTPUT_LOCALE, outputLanguageInstruction, pickLanguage, type Locale } from "./language";

import type { AnalysisFacts, EvidenceState } from "@/lib/learning/analysis";

/** An interpretation, never a measurement. Every one must carry its numbers. */
export type Observation = {
  kind: "strength" | "gap" | "insufficient";
  objectiveId: string | null;
  statement: string;
  evidence: string;
  confidence: "high" | "moderate" | "low";
};

export type ChallengeItemObservation = {
  questionId: string;
  statement: string;
  evidence: string;
  confidence: "high" | "moderate" | "low";
};

export type DifficultyRecommendation = {
  direction: "easier" | "harder" | "keep";
  reason: string;
};
export type LearningObservations = {
  summary: string;
  observations: Observation[];
  challengeItems: ChallengeItemObservation[];
  difficultyRecommendation: DifficultyRecommendation | null;
  limitations: string[];
  insufficientEvidence: boolean;
};

export type LearningAnalysisRun = {
  observations: LearningObservations;
  provider: string;
  model: string;
  durationMs: number;
  repaired: boolean;
};

export interface LearningAnalyst {
  readonly id: string;
  readonly label: string;
  readonly isMock: boolean;
  /** `locale` is the interface language of the teacher who asked; observations are written in it (default English). */
  analyse(facts: AnalysisFacts, context?: EducationContext | null, locale?: Locale): Promise<LearningAnalysisRun>;
}

const observationSchema = z.object({
  kind: z.enum(["strength", "gap", "insufficient"]),
  objectiveId: z.string().uuid().nullable(),
  statement: z.string().trim().min(10, "observation is too short").max(400),
  evidence: z.string().trim().min(5, "observation must cite the numbers it is based on").max(400),
  confidence: z.enum(["high", "moderate", "low"]),
});

const itemSchema = z.object({
  // Membership in the fact sheet is the real guard (see parseObservations); a format
  // check here would only reject ids that the sheet itself already carries.
  questionId: z.string().trim().min(1),
  statement: z.string().trim().min(10).max(400),
  evidence: z.string().trim().min(5).max(400),
  confidence: z.enum(["high", "moderate", "low"]),
});

export const observationsSchema = z.object({
  summary: z.string().trim().min(10).max(1200),
  observations: z.array(observationSchema).max(8),
  challengeItems: z.array(itemSchema).max(8).default([]),
  difficultyRecommendation: z
    .object({ direction: z.enum(["easier", "harder", "keep"]), reason: z.string().trim().min(5).max(300) })
    .nullable()
    .default(null),
  limitations: z.array(z.string().trim().min(5).max(300)).max(6),
  insufficientEvidence: z.boolean(),
});

export type ParseResult =
  | { ok: true; value: LearningObservations }
  | { ok: false; reason: string };

/**
 * Validates a model's observations against the facts they claim to describe.
 *
 * Two rules beyond the schema:
 * - every `objectiveId` must exist in the fact sheet, so a hypothesis cannot be
 *   attached to an objective that was never assessed;
 * - when the facts are not usable, `insufficientEvidence` must be true, so a model
 *   cannot sound certain about one answer.
 */
export function parseObservations(
  raw: unknown,
  facts: Pick<AnalysisFacts, "objectives" | "questions" | "evidenceState">,
): ParseResult {
  let candidate: unknown = raw;

  if (typeof raw === "string") {
    const text = raw.trim().replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
    try {
      candidate = JSON.parse(text);
    } catch {
      return { ok: false, reason: "the response was not valid JSON" };
    }
  }

  if (!candidate || typeof candidate !== "object") {
    return { ok: false, reason: "the response was not a JSON object" };
  }

  const parsed = observationsSchema.safeParse(candidate);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return { ok: false, reason: `${first?.path.join(".") || "response"}: ${first?.message ?? "did not match the schema"}` };
  }

  const allowed = new Set(facts.objectives.map((objective) => objective.objectiveId).filter(Boolean) as string[]);
  const stray = parsed.data.observations.find((observation) => observation.objectiveId && !allowed.has(observation.objectiveId));
  if (stray) {
    return { ok: false, reason: "an observation referenced an objective that is not in the fact sheet" };
  }

  const allowedQuestions = new Set(facts.questions.map((question) => question.questionId));
  const strayQuestion = parsed.data.challengeItems.find((item) => !allowedQuestions.has(item.questionId));
  if (strayQuestion) {
    return { ok: false, reason: "a challenge-item comment referenced a question that is not in the fact sheet" };
  }

  if (facts.evidenceState !== "usable" && !parsed.data.insufficientEvidence) {
    return { ok: false, reason: "the facts are not strong enough to support conclusions, so insufficientEvidence must be true" };
  }

  return { ok: true, value: parsed.data };
}

const BLANK_ID = new Set(["", "null", "none", "unassigned", "n/a", "general"]);

/**
 * Brings a model's observations within the contract before validation, without changing what it
 * says: a blank-like objective id ("", "null", "unassigned") becomes null, an objective given by
 * its list number ("2") becomes that objective's id, lists are cut to their maximum and empty
 * limitation lines are dropped. An id that names nothing in the fact sheet is still rejected.
 */
export function fitObservations(raw: unknown, facts: Pick<AnalysisFacts, "objectives"> & Partial<Pick<AnalysisFacts, "questions">>): unknown {
  let candidate: unknown = raw;
  if (typeof raw === "string") {
    const text = raw.trim().replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
    try { candidate = JSON.parse(text); } catch { return raw; }
  }
  if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) return raw;
  const value = { ...(candidate as Record<string, unknown>) };
  const ids = facts.objectives.map((objective) => objective.objectiveId);
  if (Array.isArray(value.observations)) {
    value.observations = value.observations.slice(0, 8).map((item) => {
      if (!item || typeof item !== "object") return item;
      const observation = { ...(item as Record<string, unknown>) };
      const id = observation.objectiveId;
      const text = typeof id === "string" ? id.trim() : "";
      // "2", "2.", "Objective 2" or a number name the objective by its place in the list;
      // a place that holds an unassigned objective means the whole class (null).
      const place = typeof id === "number" ? id : Number(text.match(/^(?:objective\s*)?#?(\d{1,2})\.?$/i)?.[1] ?? NaN);
      const inside = text ? ids.find((known) => known && text.includes(known)) : undefined;
      if (id === undefined || id === null || BLANK_ID.has(text.toLowerCase())) observation.objectiveId = null;
      else if (inside) observation.objectiveId = inside;
      else if (Number.isInteger(place) && place >= 1 && place <= ids.length) observation.objectiveId = ids[place - 1] ?? null;
      else if (typeof id === "string") observation.objectiveId = text;
      if (observation.confidence === "medium") observation.confidence = "moderate";
      return observation;
    });
  }
  if (Array.isArray(value.challengeItems)) {
    value.challengeItems = (value.challengeItems as unknown[]).map((item) =>
      item && typeof item === "object" && (item as Record<string, unknown>).confidence === "medium" ? { ...(item as Record<string, unknown>), confidence: "moderate" } : item);
    // The sheet labels questions "Q1 (id)": a model often answers with the label, the bare number,
    // the id wrapped in the label, or the prompt text. Each is matched to its id; a comment that
    // still names no question in the sheet is left out (it is an optional note, never stored alone).
    const questions = facts.questions ?? [];
    const byPrompt = new Map(questions.map((question) => [question.prompt.trim(), question.questionId]));
    const known = new Set(questions.map((question) => question.questionId));
    const resolve = (id: unknown): string | null => {
      if (typeof id === "number") return questions[id - 1]?.questionId ?? null;
      if (typeof id !== "string") return null;
      const text = id.trim();
      if (known.has(text)) return text;
      const inside = questions.find((question) => text.includes(question.questionId));
      if (inside) return inside.questionId;
      const label = text.match(/^(?:q(?:uestion)?\s*)?#?(\d{1,2})\.?$/i);
      if (label) return questions[Number(label[1]) - 1]?.questionId ?? null;
      return byPrompt.get(text.replace(/^"|"$/g, "")) ?? null;
    };
    value.challengeItems = (value.challengeItems as unknown[])
      .map((item) => {
        if (!item || typeof item !== "object") return null;
        const questionId = resolve((item as Record<string, unknown>).questionId);
        return questionId ? { ...(item as Record<string, unknown>), questionId } : null;
      })
      .filter(Boolean)
      .slice(0, 8);
  }
  if (Array.isArray(value.limitations)) {
    value.limitations = value.limitations.filter((line) => typeof line === "string" && line.trim().length >= 5 && line.trim().length <= 300).slice(0, 6);
  }
  // A recommendation with no usable direction or reason is "nothing to change".
  const recommendation = value.difficultyRecommendation as Record<string, unknown> | null | undefined;
  if (
    recommendation === undefined ||
    (recommendation !== null && (typeof recommendation !== "object" ||
      !["easier", "harder", "keep"].includes(String(recommendation.direction)) ||
      typeof recommendation.reason !== "string" || recommendation.reason.trim().length < 5))
  ) value.difficultyRecommendation = null;
  return value;
}

export class AnalysisSanitisationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AnalysisSanitisationError";
  }
}

export type ProviderAnalysisFacts = {
  classroomName: string;
  lessonTitles: string[];
  totals: { answers: number; correct: number; accuracy: number | null; studentsWithAnswers: number };
  evidenceState: EvidenceState;
  objectives: {
    objectiveId: string | null;
    statement: string;
    attempts: number;
    correct: number;
    accuracy: number | null;
    studentsAttempted: number;
    evidenceState: EvidenceState;
    status: string;
  }[];
  questions: {
    questionId: string;
    prompt: string;
    attempts: number;
    correct: number;
    accuracy: number | null;
    difficulty: string | null;
    status: string;
  }[];
  insufficientReasons: string[];
};

/**
 * Whitelists exactly what may be sent to a provider. Student records/names/ids,
 * correct indices, option counts and answer-key-derived distractors are never
 * copied. Malformed facts fail closed rather than falling back to raw records.
 */
export function sanitiseAnalysisFactsForProvider(facts: AnalysisFacts): ProviderAnalysisFacts {
  if (
    !facts ||
    typeof facts !== "object" ||
    !facts.totals ||
    typeof facts.totals !== "object" ||
    !facts.classroom ||
    typeof facts.classroom.name !== "string" ||
    !Array.isArray(facts.objectives) ||
    !Array.isArray(facts.questions) ||
    !Array.isArray(facts.insufficientReasons)
  ) {
    throw new AnalysisSanitisationError("Analysis facts could not be safely reduced to a provider payload.");
  }

  const safe: ProviderAnalysisFacts = {
    classroomName: facts.classroom.name,
    lessonTitles: (facts.lessons ?? []).map((lesson) => lesson.title).filter((title): title is string => typeof title === "string"),
    totals: {
      answers: facts.totals.answers,
      correct: facts.totals.correct,
      accuracy: facts.totals.accuracy,
      studentsWithAnswers: facts.totals.studentsWithAnswers,
    },
    evidenceState: facts.evidenceState,
    objectives: facts.objectives.map((objective) => ({
      objectiveId: objective.objectiveId,
      statement: objective.statement,
      attempts: objective.attempts,
      correct: objective.correct,
      accuracy: objective.accuracy,
      studentsAttempted: objective.studentsAttempted,
      evidenceState: objective.evidenceState,
      status: objective.status,
    })),
    questions: facts.questions.map((question) => ({
      questionId: question.questionId,
      prompt: question.prompt,
      attempts: question.attempts,
      correct: question.correct,
      accuracy: question.accuracy,
      difficulty: question.difficulty ?? null,
      status: question.status,
    })),
    insufficientReasons: facts.insufficientReasons.filter((reason): reason is string => typeof reason === "string"),
  };

  if (
    !Number.isFinite(safe.totals.answers) ||
    !Number.isFinite(safe.totals.correct) ||
    !Number.isFinite(safe.totals.studentsWithAnswers) ||
    safe.objectives.some((objective) => typeof objective.statement !== "string" || !Number.isFinite(objective.attempts)) ||
    safe.questions.some((question) => typeof question.prompt !== "string" || !Number.isFinite(question.attempts))
  ) {
    throw new AnalysisSanitisationError("Analysis facts contained values that cannot be safely rendered.");
  }
  return safe;
}

function percentage(value: number | null): string {
  return value === null ? "n/a" : `${Math.round(value * 100)}%`;
}

function renderProviderFacts(facts: ProviderAnalysisFacts): string {
  const objectives = facts.objectives
    .map((objective, index) => {
      return `${index + 1}. "${objective.statement}" — answered ${objective.attempts} times by ${objective.studentsAttempted} student(s), ${objective.correct} correct (${percentage(objective.accuracy)}), evidence: ${objective.evidenceState}, computed status: ${objective.status}.`;
    })
    .join("\n");

  return [
    `Class: ${facts.classroomName}`,
    `Lessons: ${facts.lessonTitles.join(", ") || "none"}`,
    `Totals: ${facts.totals.answers} answers, ${facts.totals.correct} correct, ${percentage(facts.totals.accuracy)}, from ${facts.totals.studentsWithAnswers} student(s).`,
    `Overall evidence state: ${facts.evidenceState}.`,
    "Objectives:",
    objectives || "none",
    "Questions:",
    facts.questions
      .map((question, index) => {
        return `Q${index + 1} (${question.questionId}) "${question.prompt}" — answered ${question.attempts}, ${question.correct} correct (${percentage(question.accuracy)}), difficulty ${question.difficulty ?? "none"}, status ${question.status}`;
      })
      .join("\n") || "none",
    facts.insufficientReasons.length > 0 ? `Known evidence limits:\n- ${facts.insufficientReasons.join("\n- ")}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

/** Renders the fact sheet as provider input — aggregate numbers only. */
export function factsForPrompt(facts: AnalysisFacts): string {
  return renderProviderFacts(sanitiseAnalysisFactsForProvider(facts));
}
export function analysisSystemPrompt(context?: EducationContext | null, locale: Locale = DEFAULT_OUTPUT_LOCALE): string { return [
  "You help a teacher interpret assessment numbers for one class.",
  promptContextBlock(context),
  "You are given a fact sheet that was computed from stored answers. You do not calculate anything yourself.",
  "Rules:",
  "- Every observation MUST cite the numbers it is based on, copied from the fact sheet (attempts, correct count, percentage, number of students).",
  "- Never describe a student's ability, personality, effort or potential. Describe only the evidence from this assessment.",
  "- Do not claim causation. Say what the answers show, not why.",
  "- If an objective's evidence state is not 'usable', you may only report it as needing more evidence.",
  "- If the overall evidence state is not 'usable', set insufficientEvidence to true.",
  "- Keep 'limitations' to honest scope statements (small sample, single assessment, one class).",
  "- objectiveId must be one of the ids supplied in the input list; questionId must be one of the supplied question ids.",
  "- 'challengeItems' comments on how a QUESTION behaved (accuracy, difficulty, not attempted). Cite the supplied numbers; never infer or request answer keys.",
  "- 'difficultyRecommendation' is one of easier/harder/keep with a reason, or null when there is nothing to change.",
  'Return JSON only: {"summary": string, "observations": [{"kind": "strength"|"gap"|"insufficient", "objectiveId": string|null, "statement": string, "evidence": string, "confidence": "high"|"moderate"|"low"}], "challengeItems": [{"questionId": string, "statement": string, "evidence": string, "confidence": "high"|"moderate"|"low"}], "difficultyRecommendation": {"direction": "easier"|"harder"|"keep", "reason": string}|null, "limitations": string[], "insufficientEvidence": boolean}',
  outputLanguageInstruction(locale),
  "- When you quote an objective statement or a question prompt, keep it exactly as written. Copy every number exactly as the fact sheet gives it.",
].join("\n"); }

export function analysisUserPrompt(facts: AnalysisFacts, objectiveIds: string[], repairReason?: string): string {
  const ids = facts.objectives
    .map((objective, index) => `${index + 1}. ${objective.objectiveId ?? "unassigned"} — "${objective.statement}"`)
    .join("\n");

  const parts = [
    "Objective ids (use these exact values in objectiveId):",
    ids || "none",
    "Question ids (use these exact values in challengeItems[].questionId):",
    facts.questions.map((question, index) => `Q${index + 1}. ${question.questionId}`).join("\n") || "none",
    "Fact sheet:",
    factsForPrompt(facts),
    "Write at most 6 observations, at most 5 challenge-item comments, at most 6 limitations, and at most one difficulty recommendation.",
    "Use objectiveId null for an observation about the whole class, never a word such as \"unassigned\".",
    "Lengths: statement 10-400 characters, evidence 5-400, each limitation 5-300, summary under 1200. Confidence is high, moderate or low.",
    "In challengeItems, questionId is the long id after the label (for Q1 it is the value shown after \"Q1.\"), never the label itself.",
    "Prefer fewer, well-evidenced statements.",
  ];
  if (repairReason) {
    parts.push(`Your previous answer could not be used because ${repairReason}. Return corrected JSON only.`);
  }
  return parts.join("\n\n");
}

/** Honest fallback wording when the facts cannot support conclusions. */
export function evidenceLimitNote(state: EvidenceState, locale: Locale = DEFAULT_OUTPUT_LOCALE): string {
  const notes = pickLanguage(EVIDENCE_LIMIT_NOTES, locale);
  if (state === "none") return notes.none;
  if (state === "insufficient") return notes.insufficient;
  return notes.usable;
}

const EVIDENCE_LIMIT_NOTES = {
  en: {
    none: "No answers have been recorded for this class yet.", // i18n-ignore
    insufficient: "There is not enough evidence yet to draw conclusions about this class.", // i18n-ignore
    usable: "These observations describe one assessment of one class, not the students' overall ability.", // i18n-ignore
  },
  ar: {
    none: "لم تُسجَّل أي إجابات لهذا الفصل بعد.",
    insufficient: "لا توجد أدلة كافية بعد لاستخلاص استنتاجات عن هذا الفصل.",
    usable: "تصف هذه الملاحظات تقييمًا واحدًا لفصل واحد، لا القدرة العامة للطلاب.",
  },
};
